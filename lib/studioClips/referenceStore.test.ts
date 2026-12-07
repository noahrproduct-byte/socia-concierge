import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeCacheTable } from "../analysisCache.testkit";

const events: { name: string; props: Record<string, unknown> }[] = [];
vi.mock("@/lib/events", () => ({ trackEvent: async (_c: unknown, _u: string, name: string, props: Record<string, unknown>) => { events.push({ name, props }); } }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
const registry = { model: "claude-sonnet-5-5" };
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: async () => { throw new Error("no call in these tests"); } } }, modelFor: () => registry.model, effortFor: () => ({}) }));

import { breakDownOnce, breakdownKey, breakdownVersion, inputsHash, referenceStore, BREAKDOWN_PREFIX } from "./referenceStore";
import { sanitizeReference, type ReferenceInput } from "./reference";
import type { AccountContext } from "./analysis";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";
const WS_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WS_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FP = "d".repeat(64);
const now = new Date("2026-12-07T12:00:00Z");
const acct = (ownerId: string, niche = "coffee shop"): AccountContext => ({ niche, location: "Lisbon", goals: "more visits", brand: null, ownerId });
const ref = (over: Partial<ReferenceInput> = {}): ReferenceInput => ({ name: "r.mp4", durationSec: 12, width: 1080, height: 1920, cuts: [2, 5], frames: [{ t: 0.5, jpeg: "QUJD" }], words: null, audio: null, code: null, fingerprint: null, ...over });
const GOOD = { summary: "A reveal", hook: "a pour", pace: "fast", ending: "loop", beats: [{ start: 0, end: 4, shows: "a cup", onscreen: "", spoken: "" }], text: { position: "bottom", box: "none", uppercase: false, size: "medium", font: "poppins", accent: "" }, captions: false, transitions: "hard cuts", textPattern: "none", layout: { kind: "single", cols: 1, rows: 1, sec: 0 } };

describe("a reference is broken down once per brand", () => {
  let breakDown: ReturnType<typeof vi.fn>;
  let table: ReturnType<typeof fakeCacheTable>;
  beforeEach(() => {
    events.length = 0; registry.model = "claude-sonnet-5-5";
    table = fakeCacheTable();
    referenceStore.svc = () => table.svc as never;
    breakDown = vi.fn(async () => ({ raw: GOOD, model: "claude-sonnet-5-5" }));
    referenceStore.breakDown = breakDown as never;
  });

  it("the same brand asking again (any of the three routes) pays nothing and gets the same breakdown; the prompt carries the account as before", async () => {
    const first = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect(first.reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(1);
    expect(breakDown.mock.calls[0][1]).toEqual(acct(OWNER_A));
    expect([...table.rows.keys()]).toEqual([`${BREAKDOWN_PREFIX}:${breakdownVersion()}:${OWNER_A}:${WS_1}:${inputsHash(ref({ code: "Reel12345" }), acct(OWNER_A))}:ig:Reel12345`]);

    const second = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, new Date(now.getTime() + 86_400_000));
    expect(breakDown).toHaveBeenCalledTimes(1);
    expect(second).toEqual({ raw: GOOD, model: "claude-sonnet-5-5", reused: true });
    expect(events).toEqual([{ name: "analysis_reused", props: expect.objectContaining({ reused: true, task: "reference_breakdown" }) }]);
  });

  it("another customer, another brand of the same customer, or a changed brand profile pays again", async () => {
    await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_B), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_2 }, now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: null }, now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A, "bakery"), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(5);
  });

  it("nothing one customer sends can be read by another: frames sent under a real Reel's code stay with the sender", async () => {
    // Customer A sends made-up frames under a Reel's code; the answer is kept for A only.
    breakDown.mockResolvedValueOnce({ raw: { ...GOOD, summary: "poisoned" }, model: "m" });
    await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    const b = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_B), { workspaceId: WS_1 }, now);
    expect((b.raw as { summary: string }).summary).toBe("A reveal");
    expect([...table.rows.keys()].every((k) => k.includes(`:${OWNER_A}:`) || k.includes(`:${OWNER_B}:`))).toBe(true);
  });

  it("a dropped file is kept by its fingerprint for that brand", async () => {
    await breakDownOnce(ref({ fingerprint: FP }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect((await breakDownOnce(ref({ fingerprint: FP }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(true);
    expect([...table.rows.keys()][0]).toMatch(new RegExp(`:${OWNER_A}:${WS_1}:[a-f0-9]{16}:file:${FP}$`));
    expect(breakDown).toHaveBeenCalledTimes(1);
  });

  it("a changed version pays again", async () => {
    const old = `${BREAKDOWN_PREFIX}:v0-old:${OWNER_A}:${WS_1}:${inputsHash(ref({ code: "Reel12345" }), acct(OWNER_A))}:ig:Reel12345`;
    table.rows.set(old, { niche: old, data: { raw: GOOD, model: "m" }, updated_at: now.toISOString() });
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(1);
  });

  it("a change of model in the task registry pays again", async () => {
    await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    registry.model = "claude-opus-5-5";
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(2);
  });

  it("a kept breakdown answers only the same request: a first read with no speech never answers one with speech, nor no cuts one with cuts", async () => {
    const words = [{ text: "hello", startMs: 0, endMs: 400 }];
    await breakDownOnce(ref({ code: "Reel12345", words: null }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect((await breakDownOnce(ref({ code: "Reel12345", words }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    await breakDownOnce(ref({ code: "Reel77777", cuts: null }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect((await breakDownOnce(ref({ code: "Reel77777", cuts: [2, 5] }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    // Other sound, another frame count, another frame size: each pays.
    expect((await breakDownOnce(ref({ code: "Reel77777", cuts: [2, 5], audio: { hasAudio: true, level: "loud", audibleRatio: 1 } }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel77777", cuts: [2, 5], frames: [{ t: 0.5, jpeg: "QUJD" }, { t: 1, jpeg: "QUJD" }] }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel77777", cuts: [2, 5], width: 720 }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    // The very same request again is answered from what was kept.
    expect((await breakDownOnce(ref({ code: "Reel12345", words }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(true);
    expect(breakDown).toHaveBeenCalledTimes(7);
  });

  it("a different video under the same name, or one kept past 30 days, pays again", async () => {
    await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect((await breakDownOnce(ref({ code: "Reel12345", durationSec: 30 }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, new Date(now.getTime() + 31 * 86_400_000))).reused).toBe(false);
    expect(breakDown).toHaveBeenCalledTimes(3);
  });

  it("a failed or unreadable breakdown is not kept, so the next request pays and works", async () => {
    breakDown.mockRejectedValueOnce(new Error("overloaded"));
    await expect(breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now)).rejects.toThrow(/overloaded/);
    breakDown.mockResolvedValueOnce({ raw: { nonsense: true }, model: "m" });
    expect((await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now)).reused).toBe(false);
    expect(table.rows.size).toBe(0);
    const ok = await breakDownOnce(ref({ code: "Reel12345" }), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect(ok.raw).toEqual(GOOD);
    expect(table.rows.size).toBe(1);
  });

  it("codes and fingerprints from the browser are held to a strict pattern before any key is made", () => {
    const sent = sanitizeReference({ durationSec: 5, frames: [{ t: 0, jpeg: "QUJD" }], code: "x:y/../z", fingerprint: "NOT-HEX" });
    expect(sent?.code).toBeNull();
    expect(sent?.fingerprint).toBeNull();
    expect(breakdownKey(sent!, acct(OWNER_A), WS_1)).toBeNull();
    // A workspace or owner that is not one makes no key either.
    expect(breakdownKey(ref({ code: "Reel12345" }), acct(OWNER_A), "../other")).toBeNull();
    expect(breakdownKey(ref({ code: "Reel12345" }), { ...acct(OWNER_A), ownerId: undefined }, WS_1)).toBeNull();
  });

  it("a video with no identity is broken down as before and nothing is kept", async () => {
    await breakDownOnce(ref(), acct(OWNER_A), { workspaceId: WS_1 }, now);
    await breakDownOnce(ref(), acct(OWNER_A), { workspaceId: WS_1 }, now);
    expect(breakDown).toHaveBeenCalledTimes(2);
    expect(table.rows.size).toBe(0);
  });
});
