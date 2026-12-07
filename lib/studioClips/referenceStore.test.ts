import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeCacheTable } from "../analysisCache.testkit";

const events: { name: string; props: Record<string, unknown> }[] = [];
vi.mock("@/lib/events", () => ({ trackEvent: async (_c: unknown, _u: string, name: string, props: Record<string, unknown>) => { events.push({ name, props }); } }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { breakDownOnce, referenceStore, BREAKDOWN_PREFIX, BREAKDOWN_VERSION } from "./referenceStore";
import { resetPruneClock } from "../analysisCache";
import type { AccountContext } from "./analysis";
import type { ReferenceInput } from "./reference";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";
const FP = "d".repeat(64);
const now = new Date("2026-12-07T12:00:00Z");
const acct = (ownerId: string): AccountContext => ({ niche: "coffee shop", location: "Lisbon", goals: "more visits", brand: null, ownerId });
const ref = (over: Partial<ReferenceInput> = {}): ReferenceInput => ({ name: "r.mp4", durationSec: 12, width: 1080, height: 1920, cuts: [2, 5], frames: [{ t: 0.5, jpeg: "QUJD" }], words: null, audio: null, code: null, fingerprint: null, ...over });
const GOOD = { summary: "A reveal", hook: "a pour", pace: "fast", ending: "loop", beats: [{ start: 0, end: 4, shows: "a cup", onscreen: "", spoken: "" }], text: { position: "bottom", box: "none", uppercase: false, size: "medium", font: "poppins", accent: "" }, captions: false, transitions: "hard cuts", textPattern: "none", layout: { kind: "single", cols: 1, rows: 1, sec: 0 } };

describe("a reference is broken down once", () => {
  let breakDown: ReturnType<typeof vi.fn>;
  let table: ReturnType<typeof fakeCacheTable>;
  beforeEach(() => {
    events.length = 0; resetPruneClock();
    table = fakeCacheTable();
    referenceStore.svc = () => table.svc as never;
    breakDown = vi.fn(async () => ({ raw: GOOD, model: "claude-sonnet-5-5" }));
    referenceStore.breakDown = breakDown as never;
  });

  it("a public Reel is broken down once for every brand, without any brand's details", async () => {
    const first = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), now);
    expect(first.reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(1);
    // Made with nothing about the brand in it: only who pays.
    expect(breakDown.mock.calls[0][1]).toEqual({ niche: null, location: null, goals: null, brand: null, ownerId: OWNER_A });
    expect([...table.rows.keys()]).toEqual([`${BREAKDOWN_PREFIX}:${BREAKDOWN_VERSION}:ig:Reel12345`]);

    const second = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_B), new Date(now.getTime() + 86_400_000));
    expect(breakDown).toHaveBeenCalledTimes(1);
    expect(second).toEqual({ raw: GOOD, model: "claude-sonnet-5-5", reused: true });
    expect(events).toEqual([{ name: "analysis_reused", props: expect.objectContaining({ reused: true, task: "reference_breakdown", shared: true }) }]);
  });

  it("a dropped file is kept for its owner only: another owner pays", async () => {
    await breakDownOnce(ref({ fingerprint: FP }), acct(OWNER_A), now);
    const again = await breakDownOnce(ref({ fingerprint: FP }), acct(OWNER_A), now);
    expect(again.reused).toBe(true);
    expect(breakDown).toHaveBeenCalledTimes(1);
    const other = await breakDownOnce(ref({ fingerprint: FP }), acct(OWNER_B), now);
    expect(other.reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(2);
  });

  it("a changed version pays again", async () => {
    const old = `${BREAKDOWN_PREFIX}:v0-old:ig:Reel12345`;
    table.rows.set(old, { niche: old, data: { raw: GOOD, model: "m", sig: { durationSec: 12, width: 1080, height: 1920 } }, updated_at: now.toISOString() });
    const r = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), now);
    expect(r.reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(1);
  });

  it("a different video under the same name, or one kept past 30 days, pays again", async () => {
    await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), now);
    expect((await breakDownOnce(ref({ code: "Reel12345", durationSec: 30 }), acct(OWNER_B), now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_B), new Date(now.getTime() + 31 * 86_400_000))).reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(3);
  });

  it("a failed or unreadable breakdown is not kept, so the next request pays and works", async () => {
    breakDown.mockRejectedValueOnce(new Error("overloaded"));
    await expect(breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), now)).rejects.toThrow(/overloaded/);
    breakDown.mockResolvedValueOnce({ raw: { nonsense: true }, model: "m" });
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), now)).reused).toBe(false);
    expect(table.rows.size).toBe(0);
    const ok = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), now);
    expect(ok.raw).toEqual(GOOD);
    expect(table.rows.size).toBe(1);
  });

  it("a video with no identity is broken down as before, with the account, and nothing is kept", async () => {
    await breakDownOnce(ref(), acct(OWNER_A), now);
    await breakDownOnce(ref(), acct(OWNER_A), now);
    expect(breakDown).toHaveBeenCalledTimes(2);
    expect(breakDown.mock.calls[0][1]).toEqual(acct(OWNER_A));
    expect(table.rows.size).toBe(0);
  });
});
