import { describe, expect, it } from "vitest";
import { finalTimeIn, formatStopwatch, sanitizeStopwatch, stopwatchAsked, stopwatchAt, stopwatchFromWords, typedTime } from "./stopwatch";
import { applyOps, keepSaidFinals, parseOps } from "./instruct";
import type { Edl } from "./types";

const PLANNED = `Make my planned Reel, about 22 seconds: "Dough to box against the clock".
It opens with: "Dough ball to boxed pie."
Shots in order:
- 0:00 to 0:03, Clock starts: Hands slap the dough ball open beside a stopwatch at 0:00, text 'Dough ball → box. Go.'
- 0:03 to 0:10, Build: Sauce, cheese and pepperoni go on fast, timer visible.
- 0:10 to 0:16, The bake: Pie slides into your oven and comes out bubbling, timer still running.
- 0:16 to 0:22, The finish: Cut, boxed and lid closed as the stopwatch stops, text shows the real final time.
Use my clips for each shot; where a shot has no clip, keep going without it.`;

describe("stopwatch from the person's words", () => {
  it("the planned Reel asks for one and gives no final time (shot times are not the final time)", () => {
    expect(stopwatchAsked(PLANNED)).toBe(true);
    expect(finalTimeIn(PLANNED)).toBeNull();
    expect(stopwatchFromWords(PLANNED)).toEqual({});
  });
  it("takes a final time only when the words name it as the finish", () => {
    expect(stopwatchFromWords("Add a stopwatch, final time 4:12")).toEqual({ final: 252 });
    expect(stopwatchFromWords("on-screen timer, finished in 6 minutes 30 seconds")).toEqual({ final: 390 });
    expect(stopwatchFromWords("stopwatch, done in 95 seconds")).toEqual({ final: 95 });
    expect(stopwatchFromWords("stopwatch, total time 4m12s")).toEqual({ final: 252 });
    expect(stopwatchFromWords("stopwatch from 0:00 to 0:22")).toEqual({});
  });
  it("never reads a shot time or a loose time as the final time", () => {
    expect(finalTimeIn("- 0:16 to 0:22: the stopwatch stops at 0:22")).toBeNull();
    expect(finalTimeIn("final time of 0:03 to 0:10")).toBeNull();
    expect(finalTimeIn("Sauce ready in 10 minutes, stopwatch")).toBeNull();
    expect(finalTimeIn("stopwatch, the dough rests in just 5 min")).toBeNull();
    expect(finalTimeIn("the dough took 48 hours to rise")).toBeNull();
  });
  it("a bare timer is not an ask, a running one is", () => {
    for (const w of ["Welcome our first timer customers", "an old timer shows how", "egg timer beside the pan", "Set a timer and cook", "countdown timer from 10", "a countdown with the timer visible"]) expect(stopwatchAsked(w)).toBe(false);
    for (const w of ["timer visible", "timer still running", "an on-screen timer", "a stop-watch beside the dough"]) expect(stopwatchAsked(w)).toBe(true);
  });
  it("a no elsewhere in the brief does not cancel the ask", () => {
    expect(stopwatchAsked("no captions, add a stopwatch")).toBe(true);
    expect(stopwatchAsked("I don't want music, add a stopwatch")).toBe(true);
  });
  it("is not asked for when the words say no", () => {
    expect(stopwatchAsked("no timer please, just captions")).toBe(false);
    expect(stopwatchAsked("Make it fast, without a stopwatch")).toBe(false);
    expect(stopwatchAsked("Make a 20 second video")).toBe(false);
  });
});

describe("stopwatch reading", () => {
  it("runs from zero and lands on the final time before the end", () => {
    // A 20 s cut stops STOPWATCH_HOLD_SEC before its end, at 19.2 s (stopwatchStopSec with a short last shot).
    expect(stopwatchAt(0, 19.2, 252).reading).toBe(0);
    expect(stopwatchAt(9.6, 19.2, 252).reading).toBe(126);
    expect(stopwatchAt(19.2, 19.2, 252.7).reading).toBe(252.7);
    expect(stopwatchAt(20, 19.2, 252).reading).toBe(252);
    expect(formatStopwatch(252)).toBe("4:12");
    expect(formatStopwatch(252.7)).toBe("4:12.7");
    expect(formatStopwatch(125.6)).toBe("2:05.6");
    expect(formatStopwatch(3852)).toBe("1:04:12");
  });
  it("keeps only a bounded final", () => {
    expect(sanitizeStopwatch({ final: 252.04 })).toEqual({ final: 252 });
    expect(sanitizeStopwatch({ final: -3 })).toEqual({});
    expect(sanitizeStopwatch({ final: "4:12" })).toEqual({});
    expect(sanitizeStopwatch(null)).toBeUndefined();
    expect(typedTime("4:12.7")).toBe(252.7);
    expect(typedTime("4 min 12 s")).toBe(252);
    expect(typedTime("252")).toBeNull();
    expect(typedTime("4:12 or so")).toBeNull();
  });
});

describe("Tell SOCIA's stopwatch", () => {
  const edl = { segments: [], text: [] } as unknown as Edl;
  it("keeps a final time the person said and drops one they did not", () => {
    const { ops } = parseOps([{ op: "stopwatch", on: true, final: "4:12" }]);
    expect(keepSaidFinals(ops, "add a stopwatch, the final time was 4:12")).toEqual(ops);
    expect(keepSaidFinals(ops, "add a stopwatch")).toEqual([{ op: "stopwatch", on: true }]);
    expect(keepSaidFinals(ops, "stop the stopwatch at 4:12")).toEqual(ops);
    const late = parseOps([{ op: "stopwatch", on: true, final: "0:22" }]).ops;
    expect(keepSaidFinals(late, "put a stopwatch on from 0:03 to 0:22")).toEqual([{ op: "stopwatch", on: true }]);
    expect(keepSaidFinals(late, "make it 22 seconds long with a stopwatch")).toEqual([{ op: "stopwatch", on: true }]);
  });
  it("adds, sets and removes it", () => {
    const on = applyOps(edl, parseOps([{ op: "stopwatch", on: true }]).ops, []).edl;
    expect(on.stopwatch).toEqual({});
    const set = applyOps(on, parseOps([{ op: "stopwatch", on: true, final: "4:12" }]).ops, []).edl;
    expect(set.stopwatch).toEqual({ final: 252 });
    const kept = applyOps(set, parseOps([{ op: "stopwatch", on: true }]).ops, []).edl;
    expect(kept.stopwatch).toEqual({ final: 252 });
    expect(applyOps(set, parseOps([{ op: "stopwatch", on: false }]).ops, []).edl.stopwatch).toBeUndefined();
  });
});
