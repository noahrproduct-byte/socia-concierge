// Which frames of a video are looked at (lib/editingDna/framePlan.ts, part 14c). Pure; every video here is made up.
//
// Noah, 2026-12-05: "Do not simply select a fixed number of evenly spaced frames for every video."

import { describe, expect, it } from "vitest";
import { FRAME_LIMITS, FRAME_LIMIT_ENDS, FRAME_NOTES, FRAME_WHY, TEXT_SHARE, frameLimits, planFrames, type FramePlan } from "./framePlan";

const at = (p: FramePlan) => p.frames.map((f) => f.atSec);
const said = (p: FramePlan) => p.frames.map((f) => `${f.atSec} ${f.why.join("+")}`);

describe("the frames chosen for one video come from what was measured in it", () => {
  it("three shots: the opening, a later moment of a first shot long enough to hold a line, each shot a little after its cut, and the ending", () => {
    const p = planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { textChanges: [] });
    expect(said(p)).toEqual(["0.2 opening", "2 opening_hold", "2.8 shot", "6.3 shot+ending_start", "9.8 ending"]);
    expect(p.frames.map((f) => f.shot)).toEqual([0, 0, 1, 2, 2]);
    expect([p.shots, p.dropped, p.notes]).toEqual([{ known: 3, covered: 3 }, {}, []]);
  });

  it("two videos of the same length get different frames, at different moments, because their cuts differ: nothing is evenly spaced by rule", () => {
    const calm = planFrames({ durationSec: 12, cutTimes: [7] }, { textChanges: [] });
    const busy = planFrames({ durationSec: 12, cutTimes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }, { textChanges: [] });
    expect(calm.frames.length).toBeLessThan(busy.frames.length);
    expect(at(calm)).not.toEqual(at(busy).slice(0, calm.frames.length));
    // The calm one: its long first shot is looked into, where framing or text can change without a cut.
    expect(said(calm)).toEqual(["0.2 opening", "4 opening_hold+long_shot", "7.3 shot+ending_start", "11.8 ending"]);
    // The busy one: one frame a shot, a little after each cut.
    expect(busy.shots).toEqual({ known: 12, covered: 12 });
    expect(at(busy).slice(1, 4)).toEqual([1.3, 2.3, 3.3]);
    const gaps = (xs: number[]) => xs.slice(1).map((x, i) => Math.round((x - xs[i]) * 100) / 100);
    expect(new Set(gaps(at(calm))).size).toBeGreaterThan(1);
  });

  it("where on-screen text was measured to change, a frame is taken just after each change, and joins a frame that is already there", () => {
    const none = planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { textChanges: [] });
    const some = planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { textChanges: [4, 6.1, 8.5] });
    expect(said(some)).toEqual(["0.2 opening", "2 opening_hold", "2.8 shot", "4.3 text_change", "6.3 shot+text_change+ending_start", "8.8 text_change", "9.8 ending"]);
    expect(some.frames.length).toBeGreaterThan(none.frames.length);
    // Not measured at all is not the same as measured and none found: the plan says text inside a shot can be missed.
    expect(planFrames({ durationSec: 10, cutTimes: [2.5, 6] }).notes).toEqual([FRAME_NOTES.noText]);
    expect(planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { textChanges: null }).notes).toEqual([FRAME_NOTES.noText]);
    expect(none.notes).toEqual([]);
    // A time outside the video, or not a number, is not a frame.
    expect(said(planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { textChanges: [-1, 11, Number.NaN, Infinity] }))).toEqual(said(none));
  });

  it("a long video with many cuts is held to the ceiling: what is left out is the least informative first, it is counted, and the opening and the ending stay", () => {
    const cuts = Array.from({ length: 60 }, (_, i) => (i + 1) * 1.5);
    const p = planFrames({ durationSec: 92, cutTimes: cuts }, { textChanges: [20, 45.2, 70] });
    expect(p.frames).toHaveLength(FRAME_LIMITS.maxFrames);
    expect([p.frames[0].why, p.frames.at(-1)!.why.includes("ending")]).toEqual([["opening"], true]);
    // Every measured change of text is still there: it is worth more than one more shot.
    expect(p.frames.filter((f) => f.why.includes("text_change"))).toHaveLength(3);
    const left = Object.values(p.dropped).reduce((a, b) => a + b, 0);
    expect(left).toBeGreaterThan(0);
    expect(Object.keys(p.dropped)).toEqual(["shot"]);
    expect(p.notes).toEqual([FRAME_NOTES.dropped(left, 16), FRAME_NOTES.notAll(p.shots.covered!, 61)]);
    expect(p.shots.covered).toBeLessThan(61);
    // A higher ceiling keeps more; a lower one keeps fewer, and the first to go are the extra looks into long shots.
    expect(planFrames({ durationSec: 92, cutTimes: cuts }, { limits: { maxFrames: 40 }, textChanges: [] }).frames).toHaveLength(40);
    const small = planFrames({ durationSec: 30, cutTimes: [20] }, { limits: { maxFrames: 4 }, textChanges: [] });
    expect(small.frames).toHaveLength(4);
    expect(Object.keys(small.dropped)).toEqual(["long_shot"]);
    expect(small.frames.map((f) => f.why[0])).toEqual(["opening", "opening_hold", "shot", "ending"]);
  });

  it("the reader's likely changes of text are used when the caller has none of its own; a caller's own, even none, comes first", () => {
    const m = { durationSec: 10, cutTimes: [2.5, 6], likelyTextChanges: [4, 8.5] };
    expect(said(planFrames(m))).toEqual(["0.2 opening", "2 opening_hold", "2.8 shot", "4.3 text_change", "6.3 shot+ending_start", "8.8 text_change", "9.8 ending"]);
    expect(planFrames(m).notes).toEqual([]);
    expect(said(planFrames(m, { textChanges: [4] }))).not.toContain("8.8 text_change");
    expect(planFrames(m, { textChanges: null }).notes).toEqual([FRAME_NOTES.noText]);
    // Looked for and none found is not "not looked for".
    expect(planFrames({ ...m, likelyTextChanges: [] }).notes).toEqual([]);
  });

  it("a flood of changes of text (captions that change word by word) never crowds out the opening, the shots or the ending", () => {
    // Sixty seconds, a cut every five seconds, and a change of text about every half second, none within 0.6 seconds
    // of a cut (the reader gives none closer: ./textChanges.ts): 100 of them.
    const cutTimes = Array.from({ length: 11 }, (_, i) => (i + 1) * 5);
    const flood = Array.from({ length: 120 }, (_, i) => Math.round((0.25 + i * 0.5) * 100) / 100).filter((t) => cutTimes.every((c) => Math.abs(t - c) >= 0.6));
    expect(flood.length).toBeGreaterThan(90);
    const calm = planFrames({ durationSec: 60, cutTimes }, { textChanges: [] });
    const p = planFrames({ durationSec: 60, cutTimes, likelyTextChanges: flood });
    expect(p.frames).toHaveLength(FRAME_LIMITS.maxFrames);
    expect([p.frames[0].why[0], p.frames.at(-1)!.why.includes("ending")]).toEqual(["opening", true]);
    // The flood takes no more from the shots than as many changes of text as stand ahead of them would.
    const share = Math.floor(FRAME_LIMITS.maxFrames * TEXT_SHARE);
    const few = planFrames({ durationSec: 60, cutTimes, likelyTextChanges: [12, 31, 47, 52.6] });
    expect(few.frames.filter((f) => f.why.includes("text_change"))).toHaveLength(share);
    expect(p.dropped.shot ?? 0).toBe(few.dropped.shot ?? 0);
    expect(p.frames.filter((f) => f.why.includes("shot")).length).toBe(few.frames.filter((f) => f.why.includes("shot")).length);
    expect(p.frames.filter((f) => f.why.includes("shot")).length).toBeGreaterThanOrEqual(calm.frames.filter((f) => f.why.includes("shot")).length - share);
    expect(p.shots).toEqual({ known: 12, covered: 12 });
    // The changes of text that stand ahead are chosen evenly from the whole flood, not its first seconds.
    // (The first change of text falls on the opening's frame and joins it.)
    const text = p.frames.filter((f) => f.why.includes("text_change") && !f.why.includes("opening") && !f.why.includes("ending")).map((f) => f.atSec);
    expect(text).toHaveLength(share);
    expect(Math.max(...text) - Math.min(...text)).toBeGreaterThan(30);
    // The rest were left out, and counted (some joined a frame already there and were not chosen on their own).
    expect(p.dropped.text_change).toBeGreaterThan(flood.length * 0.8);
    // A ceiling too small for every shot: the rest of the flood goes first, and the opening and the ending stay.
    const tight = planFrames({ durationSec: 60, cutTimes, likelyTextChanges: flood }, { limits: { maxFrames: 8 } });
    expect(tight.frames.filter((f) => f.why.includes("text_change") && !f.why.includes("opening") && !f.why.includes("ending"))).toHaveLength(Math.floor(8 * TEXT_SHARE));
    expect([tight.frames[0].why[0], tight.frames.at(-1)!.why.includes("ending")]).toEqual(["opening", true]);
    // With room to spare, more of the flood is kept, after every other kind of moment has its frame.
    const roomy = planFrames({ durationSec: 60, cutTimes, likelyTextChanges: flood }, { limits: { maxFrames: 40 } });
    expect(roomy.dropped.shot ?? 0).toBe(0);
    expect(roomy.frames.filter((f) => f.why.includes("text_change")).length).toBeGreaterThan(Math.floor(40 * TEXT_SHARE));
  });

  it("a change of text never moves, replaces or relabels a frame chosen for anything else, and never costs a shot its frame (the second review's case)", () => {
    // A caption goes at 4.5 seconds, just before a cut at 4.97: its frame would be 4.8, within half a second of the
    // next shot's own frame (5.27), and the earliest of the two used to win, so the shot's frame showed the shot before.
    const m = { durationSec: 12, cutTimes: [4.97, 6.5] };
    const plain = planFrames(m, { textChanges: [] });
    const p = planFrames(m, { textChanges: [4.5] });
    expect(said(plain)).toContain("5.27 shot");
    expect(said(p)).toContain("5.27 shot");
    expect(said(p)).toContain("4.8 text_change");
    expect(p.frames.find((f) => f.atSec === 4.8)!.shot).toBe(0);
    expect([plain.shots, p.shots]).toEqual([{ known: 3, covered: 3 }, { known: 3, covered: 3 }]);
    // A change just before a cut is looked at in its own shot, just before the cut, never after it in the next shot.
    const late = planFrames({ durationSec: 10, cutTimes: [5] }, { textChanges: [4.8] });
    expect(said(late)).toEqual(["0.2 opening", "3 opening_hold", "4.95 text_change", "5.3 shot+ending_start", "9.8 ending"]);
    // A frame taken after the change, close to where the change would be looked at, shows it: the change joins it there.
    expect(said(planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { textChanges: [6.1] }))).toContain("6.3 shot+text_change+ending_start");
    // A frame taken before the change does not show it: the change is looked at just past it, in the same shot.
    expect(said(planFrames({ durationSec: 10, cutTimes: [5] }, { textChanges: [3.1] }))).toEqual(["0.2 opening", "3 opening_hold", "3.5 text_change", "5.3 shot+ending_start", "9.8 ending"]);
  });

  it("whatever the cuts, the dissolves and the changes of text, the frames chosen for anything else are those of the plan without the text, and a plan with a frame in every shot keeps one in every shot", () => {
    let seed = 11;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const r2 = (n: number) => Math.round(n * 100) / 100;
    for (let n = 0; n < 400; n++) {
      const durationSec = r2(2 + rnd() * 60);
      const cutTimes = Array.from(new Set(Array.from({ length: Math.floor(rnd() * 14) }, () => r2(rnd() * durationSec)))).filter((t) => t > 0 && t < durationSec).sort((a, b) => a - b);
      const room = (t: number, i: number) => Math.min(t - (cutTimes[i - 1] ?? 0), (cutTimes[i + 1] ?? durationSec) - t) / 2 - 0.15;
      const blends = cutTimes.map((t, i) => ({ t, len: Math.floor(Math.min(0.1 + rnd() * 1.2, room(t, i) * 2) * 100) / 100 })).filter((b) => b.len >= 0.1 && rnd() < 0.4);
      const text = Array.from({ length: Math.floor(rnd() * (rnd() < 0.2 ? 120 : 8)) }, () => r2(rnd() * durationSec)).sort((a, b) => a - b);
      const m = { durationSec, cutTimes, blendTimes: blends.map((b) => b.t), blendSec: blends.map((b) => b.len) };
      const what = JSON.stringify({ ...m, text }).slice(0, 400);
      for (const limits of [{ maxFrames: 60 }, {}]) {
        const plain = planFrames(m, { limits, textChanges: [] });
        // From the reader's measurements, and from a caller's own list: the same rule.
        for (const p of [planFrames({ ...m, likelyTextChanges: text }, { limits }), planFrames(m, { limits, textChanges: text })]) {
          if (limits.maxFrames === 60 && p.frames.length < 60) {
            // Room for everything: every frame of the plan without the text is there, at the same moment, in the same
            // shot, for the same reasons; any reason more is a change of text.
            for (const f of plain.frames) {
              const g = p.frames.find((x) => x.atSec === f.atSec);
              expect(g, `${f.atSec} ${what}`).toBeDefined();
              expect([g!.shot, g!.why.filter((w) => w !== "text_change")], what).toEqual([f.shot, f.why]);
            }
            for (const g of p.frames) if (!plain.frames.some((f) => f.atSec === g.atSec)) expect(g.why, what).toEqual(["text_change"]);
          }
          if (plain.shots.known != null && plain.shots.covered === plain.shots.known) expect(p.shots, what).toEqual(plain.shots);
          const at = p.frames.map((f) => f.atSec);
          expect(at, what).toEqual([...at].sort((a, b) => a - b));
          expect(new Set(at).size, what).toBe(at.length);
        }
      }
    }
  });

  it("a caller's own 400 changes of text on a ten hour video at the loosest limits are planned in well under two seconds", () => {
    const cutTimes = Array.from({ length: 2000 }, (_, i) => (i + 1) * 17.9);
    const limits = { longShotEverySec: FRAME_LIMIT_ENDS.longShotEverySec[0], maxFrames: FRAME_LIMIT_ENDS.maxFrames[1], minGapSec: FRAME_LIMIT_ENDS.minGapSec[0] };
    const began = Date.now();
    const p = planFrames({ durationSec: 36_000, cutTimes }, { limits, textChanges: Array.from({ length: 400 }, (_, i) => (i + 1) * 89.3) });
    expect(Date.now() - began).toBeLessThan(2_000);
    expect(p.frames).toHaveLength(60);
  });

  it("a flood of changes of text over the loosest limits on the longest video is still planned at once", () => {
    const flood = Array.from({ length: 400 }, (_, i) => (i + 1) * 0.45);
    const began = Date.now();
    const p = planFrames({ durationSec: 180, cutTimes: [60, 120], likelyTextChanges: flood }, { limits: { maxFrames: 60, minGapSec: 0.1, longShotEverySec: 0.5 } });
    expect(Date.now() - began).toBeLessThan(2_000);
    expect(p.frames).toHaveLength(60);
    expect(p.shots).toEqual({ known: 3, covered: 3 });
  });

  it("a short video with one shot still gets the fewest frames there is room for, spread through it", () => {
    expect(said(planFrames({ durationSec: 4, cutTimes: [] }, { textChanges: [] }))).toEqual(["0.2 opening", "2.4 opening_hold", "3.8 ending"]);
    // Too short to hold three frames half a second apart: fewer, never two of the same moment.
    expect(said(planFrames({ durationSec: 0.8, cutTimes: [] }, { textChanges: [] }))).toEqual(["0.2 opening+ending"]);
    expect(said(planFrames({ durationSec: 1.4, cutTimes: [] }, { textChanges: [] }))).toEqual(["0.2 opening", "1.2 ending"]);
  });
});

describe("what is kept under the ceiling is spread through the whole video", () => {
  const widest = (p: FramePlan, length: number) => Math.max(...[0, ...at(p), length].slice(1).map((t, i, xs) => t - (i === 0 ? 0 : xs[i - 1])));
  it("a busy 90 second video is not left with frames from its first seconds only (the first review's case)", () => {
    const p = planFrames({ durationSec: 90, cutTimes: Array.from({ length: 89 }, (_, i) => i + 1) }, { textChanges: [] });
    expect(p.frames).toHaveLength(16);
    // Sixteen frames over ninety seconds: no stretch of more than about ten seconds without one.
    expect(widest(p, 90)).toBeLessThan(11);
    expect(at(p).filter((t) => t > 45).length).toBeGreaterThanOrEqual(6);
    expect([at(p)[0], at(p).at(-1)]).toEqual([0.2, 89.8]);
  });

  it("an hour with no cut is looked at all the way through, not for its first minute", () => {
    const p = planFrames({ durationSec: 3600, cutTimes: [] }, { textChanges: [] });
    expect(p.frames).toHaveLength(16);
    expect(widest(p, 3600)).toBeLessThan(400);
    expect(at(p).filter((t) => t > 1800).length).toBeGreaterThanOrEqual(6);
  });

  it("the later moment of an opening shot is in the opening: a long first shot is not looked at far into it and called its opening", () => {
    // Most of the way through a short first shot, as before.
    expect(said(planFrames({ durationSec: 12, cutTimes: [5] }, { textChanges: [] }))[1]).toBe("3 opening_hold");
    // Never later than a long shot's first extra frame would be (the second review found an hour's single shot looked at 36 minutes in).
    for (const [durationSec, cutTimes] of [[30, [20]], [600, [400]], [3600, []], [36_000, [20_000]]] as [number, number[]][]) {
      const held = planFrames({ durationSec, cutTimes }, { textChanges: [], limits: { maxFrames: 60 } }).frames.filter((f) => f.why.includes("opening_hold"));
      expect(held.map((f) => f.atSec), String(durationSec)).toEqual([FRAME_LIMITS.longShotSec]);
    }
  });

  it("the loosest limits on the longest video are still planned at once, and the plan is the same", () => {
    // The second review's case: ten hours, 2,000 cuts and a frame asked for every half second of every long shot
    // is tens of thousands of moments to choose 60 from. Taking them out one at a time by looking at all of them
    // took about nine seconds.
    const cutTimes = Array.from({ length: 2000 }, (_, i) => (i + 1) * 17.9);
    const limits = { longShotEverySec: FRAME_LIMIT_ENDS.longShotEverySec[0], maxFrames: FRAME_LIMIT_ENDS.maxFrames[1], minGapSec: FRAME_LIMIT_ENDS.minGapSec[0] };
    const began = Date.now();
    const p = planFrames({ durationSec: 36_000, cutTimes }, { textChanges: [], limits });
    const took = Date.now() - began;
    expect(took).toBeLessThan(2_000);
    expect(p.frames).toHaveLength(60);
    expect([at(p)[0], at(p).at(-1)]).toEqual([0.2, 35_999.8]);
    // Spread through the whole ten hours: no stretch of much more than a sixtieth of it with no frame.
    expect(widest(p, 36_000)).toBeLessThan(36_000 / 60 * 2.5);
    expect(at(p).every((t, i) => i === 0 || t > at(p)[i - 1])).toBe(true);
    expect(planFrames({ durationSec: 36_000, cutTimes }, { textChanges: [], limits })).toEqual(p);
    const gone = Object.values(p.dropped).reduce((a, b) => a + (b ?? 0), 0);
    expect(gone).toBeGreaterThan(50_000);
    expect(p.notes).toContain(FRAME_NOTES.dropped(gone, 60));
  });

  it("among moments that would leave the same hole, the earliest goes first, so a plan is the same however it is worked out", () => {
    // Twenty seconds with a cut every second: every shot's frame would leave the same hole, over and over.
    const p = planFrames({ durationSec: 20, cutTimes: Array.from({ length: 19 }, (_, i) => i + 1) }, { textChanges: [], limits: { maxFrames: 8 } });
    expect(at(p)).toEqual([0.2, 3.3, 5.3, 8.3, 12.3, 14.3, 16.3, 19.8]);
    expect(p.dropped).toEqual({ shot: 13 });
  });

  it("the same cut time given twice is one cut, and a frame is never asked for past the video's last moment", () => {
    const p = planFrames({ durationSec: 10, cutTimes: [5, 5] }, { textChanges: [] });
    expect(p.shots).toEqual({ known: 2, covered: 2 });
    for (const d of [195.4393, 7.004, 0.3333, 59.999]) for (const edgeSec of [0, 0.001, 0.2]) {
      const q = planFrames({ durationSec: d, cutTimes: [] }, { limits: { edgeSec }, textChanges: [] });
      expect(Math.max(...at(q)), `${d} ${edgeSec}`).toBeLessThanOrEqual(d);
    }
  });
});

describe("what was not measured is said, and never guessed", () => {
  it("no length: no frame. Cuts never measured: frames spread through the video, with no shot claimed", () => {
    expect(planFrames({})).toEqual({ frames: [], dropped: {}, shots: { known: null, covered: null }, notes: [FRAME_NOTES.noLength] });
    expect(planFrames({ durationSec: 0 }).notes).toEqual([FRAME_NOTES.tooShort]);
    const p = planFrames({ durationSec: 20 }, { textChanges: [] });
    expect(said(p)).toEqual(["0.2 opening", "4.2 long_shot", "8.2 long_shot", "12.2 long_shot", "16.2 long_shot", "19.8 ending"]);
    expect([p.shots, p.notes, p.frames.every((f) => f.shot === null)]).toEqual([{ known: null, covered: null }, [FRAME_NOTES.noCuts], true]);
  });

  it("cuts measured over the start only: each shot there gets its frame, the rest is spread, and the plan says where the scan stopped", () => {
    const p = planFrames({ durationSec: 30, cutTimes: [3, 6], cutScanSec: 10 }, { textChanges: [] });
    expect(p.notes).toEqual([FRAME_NOTES.partCuts(10)]);
    expect(p.shots).toEqual({ known: null, covered: null });
    expect(said(p)).toEqual(["0.2 opening", "2 opening_hold", "3.3 shot", "6.3 shot", "14 long_shot", "18 long_shot", "22 long_shot", "26 long_shot", "29.8 ending"]);
    // No shot is claimed for a frame past what was scanned.
    expect(p.frames.map((f) => f.shot)).toEqual([0, 0, 1, 2, null, null, null, null, null]);
  });
});

describe("the limits can be set, inside hard ends", () => {
  it("a caller's limits are used; anything outside its ends, or not a number, is held or left at the default", () => {
    expect(frameLimits()).toEqual(FRAME_LIMITS);
    expect(frameLimits({ maxFrames: 8, longShotEverySec: 2 })).toMatchObject({ maxFrames: 8, longShotEverySec: 2, minFrames: 3 });
    expect(frameLimits({ maxFrames: 9999, minGapSec: 0, settleSec: -1 })).toMatchObject({ maxFrames: 60, minGapSec: 0.1, settleSec: 0 });
    expect(frameLimits({ maxFrames: Number.NaN, minFrames: Infinity } as never)).toEqual(FRAME_LIMITS);
    // Never fewer asked for than the most allowed, and whole numbers.
    expect(frameLimits({ maxFrames: 2.9, minFrames: 5 })).toMatchObject({ maxFrames: 2, minFrames: 2 });
    for (const k of Object.keys(FRAME_LIMITS) as (keyof typeof FRAME_LIMITS)[]) { expect(FRAME_LIMITS[k], k).toBeGreaterThanOrEqual(FRAME_LIMIT_ENDS[k][0]); expect(FRAME_LIMITS[k], k).toBeLessThanOrEqual(FRAME_LIMIT_ENDS[k][1]); }
    // One frame allowed: the opening.
    expect(said(planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { limits: { maxFrames: 1 }, textChanges: [] }))).toEqual(["0.2 opening"]);
    expect(said(planFrames({ durationSec: 10, cutTimes: [2.5, 6] }, { limits: { maxFrames: 2 }, textChanges: [] }))).toEqual(["0.2 opening", "9.8 ending"]);
  });

  it("whatever the video and the limits: in order, inside the video, never two of the same moment, never over the ceiling, every frame with a reason, and the same plan every time", () => {
    const videos: Parameters<typeof planFrames>[0][] = [];
    for (const d of [0.3, 1, 2.5, 7, 15, 31.7, 60, 180, 900]) {
      videos.push({ durationSec: d }, { durationSec: d, cutTimes: [] });
      for (const step of [0.2, 0.9, 2.3, 7]) videos.push({ durationSec: d, cutTimes: Array.from({ length: Math.min(300, Math.max(0, Math.ceil(d / step) - 1)) }, (_, i) => Math.round((i + 1) * step * 100) / 100) });
      videos.push({ durationSec: d, cutTimes: [d / 3], cutScanSec: d / 2 });
    }
    for (const m of videos) for (const limits of [{}, { maxFrames: 3 }, { maxFrames: 60, minGapSec: 0.1, longShotEverySec: 0.5 }, { minFrames: 10 }]) for (const textChanges of [null, [0, (m.durationSec ?? 0) / 2, m.durationSec ?? 0]]) {
      const L = frameLimits(limits);
      const p = planFrames(m, { limits, textChanges });
      const what = JSON.stringify({ d: m.durationSec, cuts: m.cutTimes?.length, limits, text: Boolean(textChanges) });
      expect(p.frames.length, what).toBeGreaterThan(0);
      expect(p.frames.length, what).toBeLessThanOrEqual(L.maxFrames);
      for (const [i, f] of p.frames.entries()) {
        expect(f.atSec >= 0 && f.atSec <= m.durationSec!, what).toBe(true);
        expect(f.why.length, what).toBeGreaterThan(0);
        expect(f.why.every((w) => FRAME_WHY.includes(w)), what).toBe(true);
        if (i > 0) expect(f.atSec, what).toBeGreaterThan(p.frames[i - 1].atSec);
      }
      expect(p.frames[0].why.includes("opening"), what).toBe(true);
      if (p.frames.length > 1) expect(p.frames.at(-1)!.why.includes("ending"), what).toBe(true);
      expect(planFrames(m, { limits, textChanges }), what).toEqual(p);
      for (const n of p.notes) expect(n, what).not.toMatch(/undefined|NaN|—|–/);
    }
  });
});

describe("a dissolve between two shots", () => {
  const blended = { durationSec: 12, cutTimes: [4, 8], blendTimes: [4], blendSec: [1] };
  it("no frame is taken inside it: the shot after it is looked at once its own picture has arrived, and the shot before it while it still has its own", () => {
    const plain = planFrames({ durationSec: 12, cutTimes: [4, 8] });
    const plan = planFrames(blended);
    const inside = (t: number) => t > 3.5 && t < 4.5;
    // Without knowing of the blend, the second shot's frame falls in the middle of it.
    expect(plain.frames.filter((f) => f.why.includes("shot")).map((f) => f.atSec)).toEqual([4.3, 8.3]);
    expect(plan.frames.some((f) => inside(f.atSec))).toBe(false);
    expect(plan.frames.filter((f) => f.why.includes("shot")).map((f) => f.atSec)).toEqual([4.8, 8.3]);
    // The later moment of the opening shot is before the blend begins.
    expect(plan.frames.find((f) => f.why.includes("opening_hold"))!.atSec).toBeLessThanOrEqual(3.5);
    expect(plan.shots).toEqual(plain.shots);
  });

  const insideAny = (t: number, m: { blendTimes: number[]; blendSec: number[] }) => m.blendTimes.some((b, i) => t > b - m.blendSec[i] / 2 && t < b + m.blendSec[i] / 2);
  it("a shot with a dissolve at both ends and no moment of its own gets no frame of its own: none is taken inside either dissolve", () => {
    const m = { durationSec: 10, cutTimes: [3, 3.6], blendTimes: [3, 3.6], blendSec: [1, 0.2] };
    const plan = planFrames(m);
    expect(plan.frames.filter((f) => insideAny(f.atSec, m))).toEqual([]);
    expect(plan.frames.every((f) => f.atSec > 0 && f.atSec < 10)).toBe(true);
  });

  it("a short video that is mostly one dissolve: the frames added to reach the fewest are not put inside it either", () => {
    const m = { durationSec: 3, cutTimes: [1.5], blendTimes: [1.5], blendSec: [1.4] };
    const plan = planFrames(m);
    expect(plan.frames.filter((f) => insideAny(f.atSec, m))).toEqual([]);
    // The frame that would be added falls in the dissolve; moved out, it sits on a frame already there, so it is not
    // added twice and the plan stays in order with one frame a moment.
    expect(plan.frames.map((f) => f.atSec)).toEqual([0.2, 2.25, 2.8]);
    // Where the only moment outside the dissolve crowds a frame already there, none is added: the plan stays short
    // of the fewest instead of taking two stills of the same moment or one inside the dissolve.
    const crowded = { durationSec: 2.4, cutTimes: [1.2], blendTimes: [1.2], blendSec: [1.6] };
    expect(planFrames(crowded).frames.map((f) => f.atSec)).toEqual([0.2, 2.19]);
    // A moment that rounding alone would carry over the edge of a dissolve is moved out too.
    const edge = { durationSec: 6, cutTimes: [1.85], blendTimes: [1.85], blendSec: [0.85] };
    expect(planFrames(edge, { textChanges: [1.125] }).frames.filter((f) => insideAny(f.atSec, edge))).toEqual([]);
    // Without knowing of the blend, one of the three frames is in the middle of it.
    expect(planFrames({ durationSec: 3, cutTimes: [1.5] }).frames.some((f) => insideAny(f.atSec, m))).toBe(true);
  });

  it("a moment where the text changes inside a dissolve is looked at just after it", () => {
    const m = { durationSec: 12, cutTimes: [4, 8], blendTimes: [4], blendSec: [1] };
    const plan = planFrames(m, { textChanges: [3.6] });
    expect(plan.frames.filter((f) => insideAny(f.atSec, m))).toEqual([]);
    expect(plan.frames.find((f) => f.why.includes("text_change"))!.atSec).toBeGreaterThanOrEqual(4.5);
  });

  it("whatever the blends: in order, inside the video, never two of the same moment, never over the ceiling, and inside a blend only when nowhere else is left", () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let n = 0; n < 300; n++) {
      const durationSec = Math.round((1 + rnd() * 40) * 100) / 100;
      const cutTimes = Array.from(new Set(Array.from({ length: Math.floor(rnd() * 12) }, () => Math.round(rnd() * durationSec * 100) / 100))).filter((t) => t > 0 && t < durationSec).sort((a, b) => a - b);
      // Blends as the reader gives them: apart from one another, with a moment of the shot's own picture between.
      const room = (t: number, i: number) => Math.min(t - (cutTimes[i - 1] ?? 0), (cutTimes[i + 1] ?? durationSec) - t) / 2 - 0.15;
      const blends = cutTimes.map((t, i) => ({ t, len: Math.floor(Math.min(0.1 + rnd() * 1.5, room(t, i) * 2) * 100) / 100 })).filter((b) => b.len >= 0.1 && rnd() < 0.6);
      const [blendTimes, blendSec] = [blends.map((b) => b.t), blends.map((b) => b.len)];
      const m = { durationSec, cutTimes, blendTimes, blendSec };
      const plan = planFrames(m);
      const at = plan.frames.map((f) => f.atSec);
      expect(at, JSON.stringify(m)).toEqual([...at].sort((a, b) => a - b));
      expect(new Set(at).size, JSON.stringify(m)).toBe(at.length);
      expect(at.every((t) => t >= 0 && t <= durationSec) && at.length <= FRAME_LIMITS.maxFrames, JSON.stringify(m)).toBe(true);
      // A frame inside a blend is allowed only for the video's first and last moments (which are taken whatever is there).
      const edge = Math.min(FRAME_LIMITS.edgeSec, durationSec / 4);
      for (const f of plan.frames) if (insideAny(f.atSec, m)) expect(f.atSec <= edge + 0.011 || f.atSec >= durationSec - edge - 0.011, `${f.atSec} ${JSON.stringify(m)}`).toBe(true);
    }
  });

  it("blends that say nothing usable change nothing", () => {
    const plain = planFrames({ durationSec: 12, cutTimes: [4, 8] });
    for (const odd of [{ blendTimes: [4] }, { blendTimes: [4], blendSec: [0] }, { blendTimes: [4], blendSec: [Number.NaN] }, { blendTimes: [5], blendSec: [1] }, { blendTimes: [], blendSec: [] }]) {
      expect(planFrames({ durationSec: 12, cutTimes: [4, 8], ...odd } as Parameters<typeof planFrames>[0]).frames, JSON.stringify(odd)).toEqual(plain.frames);
    }
  });
});
