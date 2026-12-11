// A Microlink page capture goes into the cost ledger after the service has
// answered, outside the timeout window, without making the capture wait, and
// never into ai_spend.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), addSpend: vi.fn() }));
// A database that never answers: if the capture waited for the ledger it would hang.
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc: (...a: unknown[]) => { h.rpc(...a); return new Promise(() => undefined); } }) }));
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); } }));
vi.mock("@/lib/aiSpend", () => ({ addSpend: h.addSpend }));

import { pageCapture } from "./pageCapture";
import { RESERVE_TIMEOUT_MS, resetLedgerState } from "@/lib/costLedger/store";

const OWNER = "11111111-2222-4333-8444-555555555555";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

beforeEach(() => { resetLedgerState(); h.rpc.mockClear(); h.addSpend.mockClear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

// The recorder's guarantees hold with the guard in shadow (the default; here a database that never answers, so the
// reservation gives up after its budget and the capture is recorded as before) and with it off.
const records = () => h.rpc.mock.calls.filter((c) => c[0] === "socia_cost_record");
describe.each(["shadow", "off"])("Microlink in the cost ledger, guard %s", (mode) => {
  beforeEach(() => { vi.stubEnv("COST_GUARD_MODE", mode); });

  it("records an answered capture for the owner without waiting for the ledger", async () => {
    vi.stubEnv("MICROLINK_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } })));
    const shot = await pageCapture("https://example.com/pricing", OWNER);
    expect(shot?.host).toBe("example.com");
    await vi.waitFor(() => expect(records()).toHaveLength(1));
    const [fn, args] = records()[0] as [string, Record<string, unknown>];
    expect(fn).toBe("socia_cost_record");
    expect(args).toMatchObject({ p_user: OWNER, p_provider: "microlink", p_feature: "page_capture", p_units: { requests: 1, estimated: true, tier: "pro" } });
    expect(args.p_micros).toBeGreaterThan(0);
    expect(h.addSpend).not.toHaveBeenCalled();
  }, 10_000);

  it("records a capture the service answered with an error too, and nothing when it never answered", async () => {
    vi.stubEnv("MICROLINK_API_KEY", "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    expect(await pageCapture("https://example.com", OWNER)).toBeNull();
    await vi.waitFor(() => expect(records()).toHaveLength(1));
    expect((records()[0][1] as Record<string, unknown>).p_micros).toBe(0); // free tier: no money, still a request

    h.rpc.mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("aborted"); }));
    expect(await pageCapture("https://example.com", OWNER)).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(records()).toHaveLength(0);
  }, 10_000);
});

describe("Microlink through the cost guard (shadow)", () => {
  it("reserves before the request; a ledger that never answers delays the capture at most the reserve limit, then it is recorded as before", async () => {
    vi.stubEnv("COST_GUARD_MODE", "shadow");
    vi.stubEnv("MICROLINK_API_KEY", "test-key");
    const order: string[] = [];
    h.rpc.mockImplementation((fn: string) => order.push(fn));
    vi.stubGlobal("fetch", vi.fn(async () => { order.push("fetch"); return new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } }); }));
    const began = Date.now();
    const shot = await pageCapture("https://example.com/pricing", OWNER);
    expect(shot?.host).toBe("example.com");
    expect(Date.now() - began).toBeLessThan(RESERVE_TIMEOUT_MS + 1500);
    await vi.waitFor(() => expect(order).toEqual(["socia_cost_guard_reserve", "fetch", "socia_cost_record"]));
  }, 10_000);
});
