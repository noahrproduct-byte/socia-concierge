// A silence stays for what it shows, and only for that (silence.ts). Each case is one that went wrong on 2026-12-18.
import { describe, expect, it } from "vitest";
import { editSpeech } from "@/lib/studioClips/speech";
import type { EdlSegment, TranscriptWord } from "@/lib/studioClips/types";
import { everyPauseOut, paceFor, seenIn, silenceShows } from "./silence";

const say = (line: string, at: number): TranscriptWord[] => line.split(" ").map((text, i) => ({ text, startMs: Math.round((at + i * 0.31) * 1000), endMs: Math.round((at + i * 0.31 + 0.27) * 1000), confidence: 1 }));
/** One take: a sentence, six seconds of nothing said, another sentence. */
const WORDS = [...say("We nearly lost the shop in the very first winter here.", 1), ...say("Then one letter changed all of it for my family.", 10.8)];
const take = { id: "s1", clipId: "a", in: 1, out: 14.5, role: "opener", note: "" } as EdlSegment;
const read = (kind: string, carrier: string) => ({ kind, also: "", carrier, aim: "TEST", why: "TEST" });
const kept = (r: object, label: string, asked: string | null = null, words = WORDS, moment = { start: 1, end: 15 }) => {
  const seen = seenIn({ moments: [{ ...moment, label, strength: "strong" }] }, words);
  const out = editSpeech([take], { a: words }, "tight", silenceShows(r, [{ id: "a", seen }], asked)).segments;
  return out.reduce((n, s) => n + s.out - s.in, 0);
};

describe("a silence in a video people watch for more than its words", () => {
  it("goes when somebody is only talking, in any kind of video", () => {
    for (const [kind, carrier] of [["advice", "words"], ["story", "feeling"], ["story", "words"], ["founder_ad", "result"], ["review", "words"], ["day", "action"]])
      expect([kind, carrier, kept(read(kind, carrier), "sits at the table") < 9]).toEqual([kind, carrier, true]);
  });
  it("goes when a moment is named as talk, however little of it is spoken", () => {
    expect(kept(read("story", "feeling"), "tells the camera about the letter", null, WORDS, { start: 4, end: 11.5 })).toBeLessThan(9);
  });
  it("stays when something is being done in it", () => {
    expect(kept(read("screen_demo", "result"), "drags the post across the calendar", null, WORDS, { start: 4, end: 11.5 })).toBeGreaterThan(13);
    expect(kept(read("food", "action"), "slices the pizza", null, WORDS, { start: 4.5, end: 10.9 })).toBeGreaterThan(13);
  });
  it("goes when the person asks for every pause out", () => {
    expect(kept(read("screen_demo", "result"), "drags the post across the calendar", "cut out every pause", WORDS, { start: 4, end: 11.5 })).toBeLessThan(9);
  });
  it("hears the ask however it is put, and the opposite of it", () => {
    for (const p of ["cut every pause", "take every pause out", "get rid of every pause", "remove all the silences", "delete all the pauses", "no pauses please", "no dead air", "jump cuts please", "lots of jump cuts", "Cut every pause longer than 0.1 seconds.", "without any gaps", "Don't make it long. Cut every pause"]) expect([p, everyPauseOut(p)]).toEqual([p, true]);
    for (const p of ["don't cut out every pause", "no jump cuts please", "please don\u2019t remove all the pauses", "I don't want any jump cuts", "avoid jump cuts", "without jump cuts", "never take every pause out", "make it faster", "keep the pauses", "cut every pause. Actually, don't cut every pause", "cut the part where I pause", null]) expect([p, everyPauseOut(p)]).toEqual([p, false]);
    expect([paceFor(read("food", "action"), "no jump cuts", "tight"), paceFor(undefined, "no jump cuts", "tight")]).toEqual(["tight", "jump"]);
  });
  it("stays where the model says the video needs it, whatever its moment is called or however much is said in it", () => {
    const quiet = [{ clipId: "a", start: 5.5, end: 10.7 }];
    for (const [kind, carrier, label] of [["skit", "joke", "man stares at the spraying sink"], ["food", "action", "explains and ices the cake"], ["advice", "words", "talks to the camera"]]) {
      expect([label, kept({ ...read(kind, carrier), quiet }, label) > 13]).toEqual([label, true]);
      expect([label, kept({ ...read(kind, carrier), quiet: [{ ...quiet[0], clipId: "b" }] }, label) < 9]).toEqual([label, true]);
      expect([label, kept({ ...read(kind, carrier), quiet }, label, "cut out every pause") < 9]).toEqual([label, true]);
    }
  });
});
