import { describe, expect, it } from "vitest";
import { finalTimeIn, formatStopwatch, sanitizeStopwatch, stopwatchAsked, stopwatchFromWords, stopwatchReading, timesIn } from "./stopwatch";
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
    expect(stopwatchFromWords("timer on screen, it took us 6 minutes 30 seconds")).toEqual({ final: 390 });
    expect(stopwatchFromWords("stopwatch, done in 95 seconds")).toEqual({ final: 95 });
    expect(stopwatchFromWords("stopwatch from 0:00 to 0:22")).toEqual({});
  });
  it("is not asked for when the words say no", () => {
    expect(stopwatchAsked("no timer please, just captions")).toBe(false);
    expect(stopwatchAsked("Make it fast, without a stopwatch")).toBe(false);
    expect(stopwatchAsked("Make a 20 second video")).toBe(false);
  });
});

describe("stopwatch reading", () => {
  it("runs from zero and lands on the final time before the end", () => {
    expect(stopwatchReading(0, 20, 252)).toBe(0);
    expect(stopwatchReading(19.2, 20, 252)).toBeCloseTo(252);
    expect(stopwatchReading(20, 20, 252)).toBe(252);
    expect(formatStopwatch(252)).toBe("4:12.0");
    expect(formatStopwatch(3852)).toBe("1:04:12");
  });
  it("keeps only a bounded final", () => {
    expect(sanitizeStopwatch({ final: 252.04 })).toEqual({ final: 252 });
    expect(sanitizeStopwatch({ final: -3 })).toEqual({});
    expect(sanitizeStopwatch({ final: "4:12" })).toEqual({});
    expect(sanitizeStopwatch(null)).toBeUndefined();
    expect(timesIn("it was 4:12, or 4 min 12 s")).toEqual([252, 252]);
  });
});

describe("Tell SOCIA's stopwatch", () => {
  const edl = { segments: [], text: [] } as unknown as Edl;
  it("keeps a final time the person said and drops one they did not", () => {
    const { ops } = parseOps([{ op: "stopwatch", on: true, final: "4:12" }]);
    expect(keepSaidFinals(ops, "add a stopwatch, the final time was 4:12")).toEqual(ops);
    expect(keepSaidFinals(ops, "add a stopwatch")).toEqual([{ op: "stopwatch", on: true }]);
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
