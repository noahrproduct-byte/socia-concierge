import { describe, expect, it } from "vitest";
import { addAsk, ASKS_MAX, askedBefore, asksOf, asksSlim, canGoBack, carriedOut, cleanAsk, cutBefore, remakingNow, sameVideo, settleAsk, type AskEntry } from "./askHistory";
import { validateEdl } from "./edl";
import type { Edl } from "./types";
import type { EdlScene } from "./scenes";

// Noah, 2027-01-01: the editor said an animation was added and it wasn't. A request is done only when the stored video has it.
const clips = [{ id: "c0", durationSec: 12, position: 0, words: null }];
const base = validateEdl({ segments: [{ clipId: "c0", in: 0, out: 10 }] } as never, clips as never).edl;
const scene = (text: string, atSec: number): EdlScene => ({ id: "g1", kind: "line", key: "c0@0", atSec, dur: 2.5, text }) as EdlScene;
const ask = (id: string, over: Partial<AskEntry> = {}): AskEntry => ({ id, at: "2027-01-01T20:50:00.000Z", said: "add an animation", state: "done", done: ["1 graphic added at 0:03"], left: [], sec: 3, ...over });
const withAsks = (e: Edl, ...ids: string[]): Edl => ({ ...e, asks: ids.map((i) => ask(i)) });

describe("the history of requests", () => {
  it("keeps an entry bounded and refuses what isn't one", () => {
    expect(cleanAsk({ ...ask("ask-0001"), said: "x".repeat(900) })?.said).toHaveLength(600);
    expect(cleanAsk({ ...ask("ask-0001"), state: "great" })).toBeNull();
    expect(cleanAsk({ ...ask("ask-0001"), id: "<b>" })).toBeNull();
    expect(cleanAsk(null)).toBeNull();
    // Half an emoji can't be stored.
    expect(cleanAsk({ ...ask("ask-0001"), said: `${"a".repeat(599)}🍕🍕` })?.said.endsWith("a🍕")).toBe(true);
    expect(cleanAsk({ ...ask("ask-0001"), said: "a\ud83c\u0000b" })?.said).toBe("a b");
  });
  it("holds the newest, and the same request once", () => {
    let list: AskEntry[] = [];
    for (let i = 0; i < ASKS_MAX + 5; i++) list = addAsk(list, ask(`ask-${1000 + i}`));
    expect(list).toHaveLength(ASKS_MAX);
    expect(addAsk(list, ask("ask-1034"))).toHaveLength(ASKS_MAX);
  });
  it("one on the list is never rewritten, except the newest by its own later part", () => {
    const list = [ask("ask-0001"), ask("ask-0002", { state: "partly", left: ["the rest"] })];
    expect(carriedOut(list, ask("ask-0001", { said: "other words" }))).toBe(list);
    expect(carriedOut(list, ask("ask-0002", { state: "nothing" }))).toBe(list);
    const later = carriedOut(list, ask("ask-0002", { said: "other words", done: ["cut", "graphic"] }));
    expect(later[1]).toMatchObject({ said: "add an animation", state: "done", done: ["cut", "graphic"] });
  });
  it("a request first thought lost takes the new cut's own entry, and never a step back", () => {
    expect(carriedOut([ask("ask-0001", { state: "nothing", done: [] })], ask("ask-0001"))[0].state).toBe("done");
    const back = [ask("ask-0001", { state: "back", done: [] })];
    expect(carriedOut(back, ask("ask-0001"))).toBe(back);
  });
  it("a graphic taken off before the save is not said to be added", () => {
    const sent = { ...base, scenes: [scene("A", 2)] }, e = ask("ask-0001", { done: ['graphic added at 0:02: "A"'] });
    expect(settleAsk(e, base, sent, { ...base, caption: "other edit" })).toMatchObject({ state: "nothing", done: [] });
    expect(settleAsk({ ...e, done: [...e.done, "music off"] }, base, sent, { ...base, caption: "other edit" })).toMatchObject({ state: "partly", done: ["music off"] });
  });
  it("SOCIA's own record of a shot is not the video", () => {
    expect(sameVideo(base, { ...base, segments: base.segments.map((x) => ({ ...x, chosen: { speed: "1.00" } as never })) })).toBe(true);
  });
  it("a new cut is being made until it lands, or until it can't be any more", () => {
    const at = "2027-01-01T20:50:00.000Z", e = { ...base, remaking: { at, said: "shorter" } };
    expect(remakingNow(e, Date.parse(at) + 60_000)?.said).toBe("shorter");
    expect(remakingNow(e, Date.parse(at) + 6 * 60_000)).toBeNull();
    expect(asksSlim(e).remaking).toBeUndefined();
  });
  it("the video is the same whatever its records say, and different when a graphic is added", () => {
    expect(sameVideo(base, { ...withAsks(base, "ask-0001"), notes: ["x"] } as Edl)).toBe(true);
    expect(sameVideo(base, { ...base, scenes: [scene("Fresh dough", 3)] })).toBe(false);
    expect(sameVideo({ ...base, scenes: [scene("A", 3)] }, { ...base, scenes: [{ ...scene("A", 3), id: "g9" }] })).toBe(true);
  });
  it("a request whose change was dropped by the save is not left as done", () => {
    const sent = { ...base, scenes: [scene("Fresh dough", 3)] };
    expect(settleAsk(ask("ask-0001"), base, sent, sent)).toEqual(ask("ask-0001"));
    const lost = settleAsk(ask("ask-0001"), base, sent, base);
    expect(lost).toMatchObject({ state: "nothing", done: [] });
    expect(lost.sec).toBeUndefined();
    expect(lost.left[0]).toMatch(/didn't stay on the video/);
    const two = { ...base, scenes: [scene("A", 2), scene("B", 6)] };
    expect(settleAsk(ask("ask-0001"), base, two, { ...base, scenes: [scene("A", 2)] })).toMatchObject({ state: "partly" });
  });
  it("goes back to the cut just before a request, and not when it is no longer kept", () => {
    const first = { ...base, caption: "one" }, second = withAsks({ ...base, caption: "two" }, "ask-0001");
    const now = withAsks({ ...base, caption: "three" }, "ask-0001", "ask-0002");
    const history = [{ ...base, caption: "zero" }, first, asksSlim(second)];
    expect(cutBefore(history, "ask-0001")?.caption).toBe("one");
    expect(cutBefore(history, "ask-0002")?.caption).toBe("two");
    expect(canGoBack(now, history)).toEqual(["ask-0001", "ask-0002"]);
    expect(canGoBack(now, [asksSlim(second)])).toEqual(["ask-0002"]);
    expect(JSON.stringify(asksSlim(second))).not.toContain("add an animation");
  });
  it("tells the model what was asked before, and nothing when there was nothing", () => {
    expect(askedBefore([])).toBe("");
    expect(askedBefore([ask("ask-0001", { state: "nothing", done: [], left: ["no second song"] })])).toMatch(/"add an animation" -> not done: no second song/);
    expect(asksOf({ ...base, asks: "x" } as never)).toEqual([]);
  });
});

describe("a copy of a video that is being remade", () => {
  it("is not being remade itself, and has no requests of its own yet", async () => {
    const { copiedCutRow } = await import("./duplicateCut");
    const row = copiedCutRow({ project_id: "p", edl: { ...base, remaking: { at: "2027-01-01T00:00:00.000Z", said: "shorter" } }, guide: [], caption: null }, "u", null, -2, "2027-01-01T00:00:00.000Z");
    expect(Object.keys(row.edl as Edl).filter((k) => k === "remaking" || k === "asks")).toEqual([]);
  });
});
