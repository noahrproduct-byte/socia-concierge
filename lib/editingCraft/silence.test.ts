// A silence stays for what it shows, and only for that (silence.ts). Each case is one that went wrong on 2026-12-18.
import { describe, expect, it } from "vitest";
import { editSpeech } from "@/lib/studioClips/speech";
import type { EdlSegment, TranscriptWord } from "@/lib/studioClips/types";
import { paceFor, seenIn, silenceShows } from "./silence";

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
    expect(kept({ ...read("screen_demo", "result"), pauses: "out" }, "drags the post across the calendar", "cut out every pause", WORDS, { start: 4, end: 11.5 })).toBeLessThan(9);
  });
  it("every pause goes when the model read that ask, or the setting says so, and never on a word alone", () => {
    const line = "Make it fun.\n\nCut every pause longer than 0.1 seconds.", out = { ...read("food", "action"), pauses: "out" };
    expect([paceFor(out, "take every pause out", "tight"), paceFor(read("food", "action"), line, "natural")]).toEqual(["jump", "jump"]);
    for (const p of ["I hate jump cuts", "remove the jump cuts", "why did you cut all the pauses?", "trim it and leave all pauses", null]) expect([p, paceFor(read("food", "action"), p, "tight")]).toEqual([p, "tight"]);
    // A cut whose kind was not read goes by the older words, as it always did.
    expect([paceFor(undefined, "no jump cuts", "tight"), paceFor(undefined, "faster", "natural")]).toEqual(["jump", "natural"]);
  });
  it("stays where the model says the video needs it, whatever its moment is called or however much is said in it", () => {
    const quiet = [{ clipId: "a", start: 5.5, end: 10.7 }];
    for (const [kind, carrier, label] of [["skit", "joke", "man stares at the spraying sink"], ["food", "action", "explains and ices the cake"], ["advice", "words", "talks to the camera"]]) {
      expect([label, kept({ ...read(kind, carrier), quiet }, label) > 13]).toEqual([label, true]);
      expect([label, kept({ ...read(kind, carrier), quiet: [{ ...quiet[0], clipId: "b" }] }, label) < 9]).toEqual([label, true]);
      expect([label, kept({ ...read(kind, carrier), quiet, pauses: "out" }, label, "cut out every pause") < 9]).toEqual([label, true]);
    }
  });
});
