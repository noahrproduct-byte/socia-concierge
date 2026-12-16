import { describe, expect, it, vi } from "vitest";

// shaped is pure, but its module reaches the model client: nothing here may call it.
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: () => { throw new Error("no model calls in tests"); } } }, modelFor: () => "claude-opus-5-5", effortFor: () => ({}) }));

import type { ClipForEdl, RawEdl } from "./edl";
import { keepEveryWord } from "./keepWords";
import { linesAfterCut, timedByPerson, timeToWords } from "./lineTiming";
import { outputSecAt } from "./outputTime";
import { applyPacing } from "./pacing";
import { shaped } from "./server";
import type { Edl, TranscriptWord } from "./types";

// The founder ad, build 0f98c75c (2026-12-14): the words of the clip from 37 s as they were heard, the cut's segments,
// and the lines with the times they were stored with.
const HEARD = "37150:No 37324:expensive 37816:agencies, 38784:no 39009:complicated 39622:editing 40064:software, 41140:no 41328:spending 41870:hours 42239:trying 42544:to 42604:figure 42800:out 42926:what 43140:to 43270:post. 44030:Just 44250:a 44298:simpler, 45280:faster, 45862:and 46213:more 46469:affordable 47009:way 47230:to 47375:grow 47600:your 47733:business 48050:on 48160:social 48575:media. 49640:Because 49982:you 50132:should 50341:be 50411:spending 50720:your 50920:time 51156:running 51513:your 51680:business, 52480:not 52705:figuring 53056:out 53238:how 53409:to 53504:market 53800:it. 54340:And 54410:right 54660:now, 54823:we're 55104:giving 55330:the 55470:first 55760:100 56027:people 56367:to 56486:sign 56747:up 57380:25% 57902:off 58519:their 58790:first 59060:month.";
const WORDS: TranscriptWord[] = HEARD.split(" ").map((x) => { const i = x.indexOf(":"); const startMs = Number(x.slice(0, i)); return { text: x.slice(i + 1), startMs, endMs: startMs + 180 }; }) as TranscriptWord[];
const SEGMENTS = [[0.27, 10.4], [12, 18.8], [19.9, 35.2], [37.1, 49.07], [49.49, 67.23]];
const LINES = [
  { at: 37.97, end: 39.87, text: "No expensive agencies", role: "mid", word: 37150 },
  { at: 39.87, end: 41.66, text: "No complicated editing", role: "mid", word: 38784 },
  { at: 41.47, end: 44.4, text: "No hours guessing", role: "mid", word: 41140 },
  { at: 49.31, end: 54.21, text: "Simpler, faster, more affordable", role: "mid", word: 44298 },
  { at: 54.31, end: 55.14, text: "Run your business, not marketing", role: "mid", word: 51156 },
];
const cut = (segments: number[][], text: unknown[] = []): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 55, max: 65 }, segments: segments.map(([a, b], i) => ({ id: `s${i + 1}`, clipId: "c1", in: a, out: b, role: "body", note: "" })), text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] }) as unknown as Edl;
const playsAt = (e: Edl, ms: number) => outputSecAt(e, e.segments.findIndex((s) => ms / 1000 >= s.in && ms / 1000 < s.out), ms / 1000);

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

describe("a moment shown twice, and joins (sentinel, PR #615)", () => {
  const seg = (id: string, clipId: string, a: number, b: number, over: object = {}) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "", ...over });
  const line = { id: "t1", at: 0, end: 0, text: "Straight from the oven", role: "mid" as const };
  it("a line on the ending never jumps to the teaser of the same moment at the start", () => {
    const shots = [seg("s1", "a", 10, 11.5), seg("s2", "b", 0, 5), seg("s3", "d", 0, 5), seg("s4", "a", 9, 13)];
    const before = { ...cut([]), segments: shots, text: [{ ...line, at: 13, end: 14.5 }] } as Edl;
    const shorter = { ...before, segments: shots.map((s) => (s.id === "s2" ? { ...s, out: 3 } : s)) };
    expect(linesAfterCut(before, shorter)[0].at).toBeCloseTo(11, 1);
    // The ending gives up the part already shown: the line goes to what is left of the ending.
    const trimmed = { ...before, segments: shots.map((s) => (s.id === "s4" ? { ...s, in: 11.5 } : s)) };
    expect(linesAfterCut(before, trimmed)[0].at).toBeCloseTo(11.5, 1);
  });
  it("shots that dissolve into each other start sooner, and so do their lines", () => {
    const shots = Array.from({ length: 7 }, (_, i) => seg(`s${i + 1}`, `c${i}`, 0, 4));
    const before = { ...cut([]), segments: shots, text: [{ ...line, at: 24.2, end: 26 }] } as Edl;
    const after = { ...before, segments: shots.map((s, i) => (i ? { ...s, transition: "fade" as const } : s)) } as Edl;
    const at = linesAfterCut(before, after)[0].at;
    expect(at).toBeLessThan(24);
    expect(at).toBeCloseTo(outputSecAt(after, 6, 0.2), 1);
  });
});

describe("the whole build step (shaped), no model call", () => {
  const clips = [{ id: "c1", position: 0, durationSec: 67.6, hasSpeech: true, words: WORDS, pauses: [], facts: null }] as unknown as ClipForEdl[];
  const raw = (): RawEdl => ({ targetSec: { min: 20, max: 30 }, segments: [{ clipId: "c1", in: 37, out: 59.4, role: "opener", note: "" }], text: [{ ...LINES[3], at: 7.3, end: 10.3 }] });
  it("a line timed right on the uncut take is on its words once the pauses are out", () => {
    const out = shaped(raw(), clips, {} as never, null, "talking", null, true);
    expect(out.segments.reduce((a, s) => a + s.out - s.in, 0)).toBeLessThan(22.3);
    expect(out.text).toHaveLength(1);
    expect(Math.abs(out.text[0].at - playsAt(out, 44298))).toBeLessThan(0.35);
  });
});

// What made the build's lines late (traced 2026-12-15): correct times went in and came out 5 to 13 s late.
describe("SOCIA's own steps carry the lines: correct times in, correct times out (build 0f98c75c)", () => {
  const talk = Array.from({ length: 90 }, (_, i) => ({ text: `talk${i}`, startMs: i * 390 + 100, endMs: i * 390 + 400 })) as TranscriptWord[];
  const all = [...talk, ...WORDS];
  const clips = [{ id: "c1", position: 0, durationSec: 67.63, hasSpeech: true, words: all, pauses: [], facts: null }] as unknown as ClipForEdl[];
  const model = [[0, 10.4], [10.4, 18.8], [18.8, 35.2], [37, 49.2], [49.2, 67.63]];
  const lines = LINES.map((l, i) => { const at = playsAt(cut(model), l.word); return { id: `t${i + 1}`, at, end: at + 1.5, text: l.text, role: "mid" as const }; });
  const onWords = (e: Edl, near = 0.35) => e.text.forEach((t, i) => expect(Math.abs(t.at - playsAt(e, LINES[i].word)), t.text).toBeLessThan(near));
  it("the pacing shortens long shots and the lines stay on their words", () => {
    const paced = applyPacing(cut(model, lines), clips).edl;
    expect(paced.segments.reduce((a, s) => a + s.out - s.in, 0)).toBeLessThan(58);
    onWords(paced);
  });
  it("then every word is put back and they still do, the one near the end too", () => {
    const paced = applyPacing(cut(model, lines), clips).edl;
    const kept = keepEveryWord(paced, [{ id: "c1", words: all, durationSec: 67.63 }], 60)!;
    expect(kept.restored).toBeGreaterThan(5);
    onWords(kept.edl);
  });
  it("the whole build step, then every word put back: no line is early or late", () => {
    const raw = { targetSec: { min: 60, max: 64 }, genre: "talking_head_reel", segments: model.map(([a, b], i) => ({ clipId: "c1", in: a, out: b, role: i ? "body" : "opener", note: "" })), text: lines.map((t) => ({ ...t})) } as unknown as RawEdl;
    const out = shaped(raw, clips, {} as never, null, "talking", null, true);
    expect(out.text).toHaveLength(5);
    const kept = keepEveryWord(out, [{ id: "c1", words: all, durationSec: 67.63 }], 60)?.edl ?? out;
    for (const e of [out, kept]) onWords(e, 0.5);
  });
  it("the ending's own line is still held to the end", () => {
    const e = applyPacing(cut(model, [{ id: "t1", at: 60, end: 62, text: "Comment SOCIA", role: "cta" }]), clips).edl;
    const kept = keepEveryWord(e, [{ id: "c1", words: all, durationSec: 67.63 }], 60)!.edl;
    const len = (x: Edl) => x.segments.reduce((a, s) => a + s.out - s.in, 0);
    expect(len(kept) - kept.text[0].at).toBeCloseTo(len(e) - e.text[0].at, 0);
  });
});

// The model names the words a line goes with (RawEdl text `said`); no model has answered with it yet (2026-12-15).
describe("a line that names its words comes on with them", () => {
  const SAID = ["no expensive agencies", "no complicated editing software", "no spending hours trying to figure out", "it's simpler, faster, and", "running your business, not figuring out how to market"];
  const named = LINES.map((l, i) => ({ ...l, said: SAID[i] }));
  const words = { c1: WORDS };
  const one = (said: string, over: object = {}) => ({ at: 5, end: 7, text: "Line", role: "mid", said, ...over });
  /** "word word ..." heard one every half second from 0. */
  const say = (t: string) => ({ c1: t.split(" ").map((text, i) => ({ text, startMs: i * 500, endMs: i * 500 + 300 })) as TranscriptWord[] });

  it("the build's five lines, seconds late, start on their words, each gone before the next", () => {
    const e = cut(SEGMENTS), timed = timeToWords(named, e, words);
    timed.forEach((t) => expect(Math.abs(t.at - playsAt(e, t.word)), t.text).toBeLessThan(0.05));
    for (let i = 1; i < timed.length; i++) expect(timed[i].at).toBeGreaterThanOrEqual(timed[i - 1].end);
  });
  it("nothing named, words not in the cut, and the opening line keep the time they had", () => {
    const keep = [one(""), one("free delivery on every order"), one("no expensive agencies", { role: "opening" }), { at: 5, end: 7, text: "Line", role: "mid" }];
    expect(timeToWords(keep, cut(SEGMENTS), words)).toEqual(keep);
  });
  it("a phrase said twice: the one nearest the line's own time (sentinel)", () => {
    const heard = say("book your table now a b c d e f g h i j k l m n o p book your table now");
    const e = cut([[0, 12]]);
    expect(timeToWords([one("book your table", { at: 9.5 })], e, heard)[0].at).toBeCloseTo(10, 1);
    expect(timeToWords([one("book your table", { at: 1 })], e, heard)[0].at).toBeCloseTo(0, 1);
  });
  it("one or two words place a line only when they are said once (sentinel)", () => {
    const heard = say("so we open at noon so come by today");
    const e = cut([[0, 5]]);
    expect(timeToWords([one("so")], e, heard)[0].at).toBe(5);
    expect(timeToWords([one("at noon")], e, heard)[0].at).toBeCloseTo(1.5, 1);
  });
  it("a time the person gave the line is theirs, whatever the model named (sentinel)", () => {
    const asked = 'Put "No expensive agencies" at 5 seconds, and show "No hours guessing" when I say it';
    expect(timedByPerson({ text: "No expensive agencies", at: 5 }, 22, asked)).toBe(true);
    expect(timedByPerson({ text: "No hours guessing", at: 5 }, 22, asked)).toBe(false);
    expect(timedByPerson({ text: "No hours guessing", at: 12 }, 22, "Make a 60 second ad")).toBe(false);
    const given = [{ ...named[0], at: 5, end: 7 }];
    expect(timeToWords(given, cut(SEGMENTS), words, asked)).toEqual([{ ...given[0], byPerson: true }]);
  });
  it("a phrase said twice, once with a word the model left out: still the nearest (sentinel)", () => {
    const heard = say("book your table today a b c d e f g h i j k l m n o p book your um table today");
    expect(timeToWords([one("book your table today", { at: 10.2 })], cut([[0, 13]]), heard)[0].at).toBeCloseTo(10, 1);
  });
  it.each([
    [5, 'Put "No expensive agencies" on at five seconds'],
    [5, 'Put "No expensive agencies" on from 5 to 7'],
    [5, '5-7s:\n"No expensive agencies"'],
    [5, 'Scene 2 (5-7s)\nText: "No expensive agencies"'],
    [5, '0:05 "No expensive agencies"'],
    [65, '1:05 "No expensive agencies"'],
    [5, 'At 5s show "No expensive agencies"'],
    [5, 'Show "No expensive agencies" at 5s'],
    [5, 'Show "No expensive agencies" from 5s to 7s'],
    [5, '5 seconds in, show "No expensive agencies"'],
    [5, 'Show "No expensive agencies", at 5 seconds'],
    [5, 'Show "No expensive agencies" on screen, from 5 to 7 seconds'],
    [5, '"No expensive agencies" - 5s'],
    [5, 'Start "No expensive agencies" at second 5'],
    [5.4, 'At 5 seconds show "No expensive\nagencies"'],
    [5, 'At 5 seconds, in big white letters at the top of the frame above my head, show "No expensive agencies"'],
    [40, '"No expensive agencies" halfway through'],
    [41, 'Show "No expensive agencies" in the middle'],
    [78, 'Show "No expensive agencies" for the last 2 seconds'],
    [0, 'Show "No expensive agencies" at the start'],
  ] as [number, string][])("the person's own time, at %s: %s", (at, asked) => expect(timedByPerson({ text: "No expensive agencies", at }, 80, asked)).toBe(true));
  it.each([
    'Make a 30 second ad. Show "No expensive agencies" when I say it',
    'Show "No expensive agencies" when I say it. Keep it under 30 seconds.',
    'A 30 second ad with "No expensive agencies" on screen',
    'Make a 20-30 second ad with the line "No expensive agencies"',
    'Make a 15 to 30 second reel and show "No expensive agencies"',
    'Keep it between 20 and 30 seconds and show "No expensive agencies"',
    'Make an ad from 3 clips with "No expensive agencies"',
    'Make one video from two clips, with "No expensive agencies" on screen',
    'Remove the pauses at the beginning and show "No expensive agencies"',
    'Start with the first clip and show "No expensive agencies"',
    'Cut the part at the end where I laugh and add "No expensive agencies"',
    'Show "No expensive agencies" then end on the logo for the last 2 seconds',
    'Show "No expensive agencies". Use the first clip as the opener.',
    '"No expensive agencies" and "9% off at the end"',
    '"No expensive agencies" and "9 days free"',
    'Show "No expensive agencies" when I say it, 9 seconds in or so',
    'Show "No expensive agencies"',
  ])("not a time for a line at 9 s: %s", (asked) => expect(timedByPerson({ text: "No expensive agencies", at: 9 }, 80, asked)).toBe(false));
  it("the person's line a step dropped comes back on the saying it was on, not a later one (sentinel)", () => {
    const talk = (from: number, t: string) => t.split(" ").map((text, i) => ({ text, startMs: (from + i * 0.4) * 1000, endMs: (from + i * 0.4) * 1000 + 350 })) as TranscriptWord[];
    const heard = [
      ...talk(0, "so here we go"), ...talk(5, "and this is it"), ...talk(10, "book your table now"),
      ...talk(12.5, "we make fresh pasta every single day here in town and people love it so much that they come back"), ...talk(21, "book your table now"), ...talk(23, "see you"),
    ];
    const clips = [{ id: "c1", position: 0, durationSec: 25, hasSpeech: true, words: heard, pauses: [], facts: null }] as unknown as ClipForEdl[];
    const asked = 'Show "Book a table today" when I say it';
    const acct = { location: "Nashville, Tennessee", brand: { website: "x.com" } } as never;
    for (const role of ["cta", "mid"]) for (const at of [10, 21]) {
      const raw = {
        targetSec: { min: 15, max: 40 }, endCard: { location: "Nashville, Tennessee", cta: "Book today" },
        segments: [[0, 5], [5, 10], [10, 15], [15, 20.5], [20.5, 25]].map(([a, b], i) => ({ clipId: "c1", in: a, out: b, role: i ? "body" : "opener", note: "", sound: true })),
        text: [{ at, end: at + 2, text: "Book a table today", said: "book your table now", role }],
      } as unknown as RawEdl;
      const out = shaped(raw, clips, acct, asked, "talking", null, true, asked);
      const line = out.text.find((t) => t.text === "Book a table today")!;
      expect(Math.abs(line.at - playsAt(out, at * 1000)), `${role} at ${at}`).toBeLessThan(0.5);
    }
  });
  it("the whole build step: wrong times from the model, lines on their words once the pauses are out, two lines alike each on its own", () => {
    const clips = [{ id: "c1", position: 0, durationSec: 67.6, hasSpeech: true, words: WORDS, pauses: [], facts: null }] as unknown as ClipForEdl[];
    const raw = { targetSec: { min: 20, max: 30 }, segments: [{ clipId: "c1", in: 37, out: 59.4, role: "opener", note: "" }], text: [{ ...named[3], at: 14, end: 17 }] } as unknown as RawEdl;
    const out = shaped(raw, clips, {} as never, null, "talking", null, true);
    expect(Math.abs(out.text[0].at - playsAt(out, 44298))).toBeLessThan(0.35);
    const twins = [{ ...named[0], text: "No more", at: 12, end: 13 }, { ...named[3], text: "No more", at: 13, end: 14 }];
    const two = timeToWords(twins, cut(SEGMENTS), words);
    expect(two.map((t) => t.at)).toEqual([LINES[0], LINES[3]].map((l) => expect.closeTo(playsAt(cut(SEGMENTS), l.word), 1)));
  });
});
