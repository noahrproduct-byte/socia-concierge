import { describe, expect, it } from "vitest";
import { addAsk, ASKS_MAX, askedBefore, asksOf, asksSlim, canGoBack, cleanAsk, cutBefore, sameVideo, settleAsk, type AskEntry } from "./askHistory";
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
