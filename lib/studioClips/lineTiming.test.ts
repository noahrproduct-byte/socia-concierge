import { describe, expect, it, vi } from "vitest";

// shaped is pure, but its module reaches the model client: nothing here may call it.
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: () => { throw new Error("no model calls in tests"); } } }, modelFor: () => "claude-opus-5-5", effortFor: () => ({}) }));

import type { ClipForEdl, RawEdl } from "./edl";
import { linesAfterCut, linesToWords, timeToWords } from "./lineTiming";
import { outputSecAt } from "./outputTime";
import { shaped } from "./server";
import type { Edl, TranscriptWord } from "./types";

// The founder ad, build 0f98c75c (2026-12-14): the words of the clip from 37 s as they were heard, the cut's segments,
// and the lines with the times the model gave them.
const HEARD = "37150:No 37324:expensive 37816:agencies, 38784:no 39009:complicated 39622:editing 40064:software, 41140:no 41328:spending 41870:hours 42239:trying 42544:to 42604:figure 42800:out 42926:what 43140:to 43270:post. 44030:Just 44250:a 44298:simpler, 45280:faster, 45862:and 46213:more 46469:affordable 47009:way 47230:to 47375:grow 47600:your 47733:business 48050:on 48160:social 48575:media. 49640:Because 49982:you 50132:should 50341:be 50411:spending 50720:your 50920:time 51156:running 51513:your 51680:business, 52480:not 52705:figuring 53056:out 53238:how 53409:to 53504:market 53800:it. 54340:And 54410:right 54660:now, 54823:we're 55104:giving 55330:the 55470:first 55760:100 56027:people 56367:to 56486:sign 56747:up 57380:25% 57902:off 58519:their 58790:first 59060:month.";
const WORDS: TranscriptWord[] = HEARD.split(" ").map((x) => { const i = x.indexOf(":"); const startMs = Number(x.slice(0, i)); return { text: x.slice(i + 1), startMs, endMs: startMs + 180 }; }) as TranscriptWord[];
const words = { c1: WORDS };
const SEGMENTS = [[0.27, 10.4], [12, 18.8], [19.9, 35.2], [37.1, 49.07], [49.49, 67.23]];
const LINES = [
  { at: 37.97, end: 39.87, text: "No expensive agencies", role: "mid", said: "No expensive agencies", word: 37150 },
  { at: 39.87, end: 41.66, text: "No complicated editing", role: "mid", said: "no complicated editing software", word: 38784 },
  { at: 41.47, end: 44.4, text: "No hours guessing", role: "mid", said: "no spending hours trying to figure out", word: 41140 },
  { at: 49.31, end: 54.21, text: "Simpler, faster, more affordable", role: "mid", said: "simpler, faster, and more affordable", word: 44298 },
  { at: 54.31, end: 55.14, text: "Run your business, not marketing", role: "mid", said: "running your business, not figuring out how to market", word: 51156 },
];
const cut = (segments: number[][], text: unknown[] = []): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 55, max: 65 }, segments: segments.map(([a, b], i) => ({ id: `s${i + 1}`, clipId: "c1", in: a, out: b, role: "body", note: "" })), text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] }) as unknown as Edl;
const playsAt = (e: Edl, ms: number) => outputSecAt(e, e.segments.findIndex((s) => ms / 1000 >= s.in && ms / 1000 < s.out), ms / 1000);

describe("a line comes on with the words it belongs to (founder ad, build 0f98c75c)", () => {
  const e = cut(SEGMENTS);
  it("the build's five lines, 5 to 10 s late as the model timed them, start on their words in the cut", () => {
    for (const t of LINES) expect(t.at - playsAt(e, t.word), t.text).toBeGreaterThan(5);
    const timed = timeToWords(LINES, e, words);
    timed.forEach((t) => expect(Math.abs(t.at - playsAt(e, t.word)), t.text).toBeLessThan(0.05));
    // One goes before the next comes on, and "Simpler..." is gone before the counters said from 55.47 s of the clip.
    for (let i = 1; i < timed.length; i++) expect(timed[i].at).toBeGreaterThanOrEqual(timed[i - 1].end);
    expect(timed[3].end).toBeLessThan(playsAt(e, 55470));
  });
  it("pauses taken out do not shift a line from its words: the same lines on the uncut take and on the cut", () => {
    for (const segs of [[[0, 67.3]], SEGMENTS, [[37.1, 43.5], [44, 49.07], [51, 60]]]) {
      const c = cut(segs);
      timeToWords(LINES, c, words).forEach((t) => expect(Math.abs(t.at - playsAt(c, t.word)), t.text).toBeLessThan(0.05));
    }
  });
  it("no words named, words not in the cut, and the opening line: the time given stays", () => {
    const keep = [{ ...LINES[0], said: "" }, { ...LINES[0], said: undefined }, { ...LINES[0], said: "free delivery on every order" }, { ...LINES[0], role: "opening", at: 0, end: 2 }];
    expect(timeToWords(keep, e, words)).toEqual(keep);
    expect(timeToWords([LINES[4]], cut([[37.1, 49.07]]), words)).toEqual([LINES[4]]);
  });
  it("a line shortened or dropped on the way still finds its words; a cut with nothing to time is the same object", () => {
    const short = cut(SEGMENTS, [{ id: "t1", at: 49.31, end: 54.21, text: "Simpler, faster", role: "mid" }]);
    expect(Math.abs(linesToWords(short, LINES, words).text[0].at - playsAt(short, 44298))).toBeLessThan(0.05);
    expect(linesToWords(short, [{ text: "Simpler, faster" }], words)).toBe(short);
  });
});

describe("pauses taken out of a cut take the lines with them", () => {
  it("each line stays with the moment it was on; one on a pause goes to what comes next", () => {
    const before = cut([[0, 67.3]], [{ id: "t1", at: 5, end: 7, text: "a", role: "mid" }, { id: "t2", at: 44.3, end: 46.3, text: "b", role: "mid" }, { id: "t3", at: 11, end: 13, text: "c", role: "mid" }]);
    const after = cut(SEGMENTS);
    const [a, b, c] = linesAfterCut(before, after);
    expect(a.at).toBeCloseTo(4.73, 1);
    expect(b.at).toBeCloseTo(playsAt(after, 44298), 1);
    expect(b.end - b.at).toBeCloseTo(2, 1);
    expect(c.at).toBeCloseTo(10.13, 1);
  });
});

describe("the whole build step (shaped), no model call", () => {
  const clips = [{ id: "c1", position: 0, durationSec: 67.6, hasSpeech: true, words: WORDS, pauses: [], facts: null }] as unknown as ClipForEdl[];
  const raw = (said: boolean): RawEdl => ({ targetSec: { min: 20, max: 30 }, segments: [{ clipId: "c1", in: 37, out: 59.4, role: "opener", note: "" }], text: [{ ...LINES[3], at: said ? 14 : 7.3, end: said ? 17 : 10.3, said: said ? LINES[3].said : "" }] });
  it.each([true, false])("a line on its words, named (%s) or timed right on the uncut take, is on them once the pauses are out", (said) => {
    const out = shaped(raw(said), clips, {} as never, null, "talking", null, true);
    expect(out.segments.reduce((a, s) => a + s.out - s.in, 0)).toBeLessThan(22.3);
    expect(out.text).toHaveLength(1);
    expect(Math.abs(out.text[0].at - playsAt(out, 44298))).toBeLessThan(0.35);
  });
});
