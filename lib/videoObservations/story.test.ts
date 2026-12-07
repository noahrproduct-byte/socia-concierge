// How a video is told, as kept from a model's reading of its transcript (lib/videoObservations/story.ts). Pure;
// every transcript and answer here is made up.

import { describe, expect, it } from "vitest";
import { segmentsOf } from "./speech";
import { STORY_NOTES, STORY_REFUSALS, STORY_VERSION, readStory, storyFrom, type StoryAnswer } from "./story";
import { TRANSCRIPT_VERSION, type HeardWord, type Transcript } from "./transcript";

/** Eight sentences of three words, one every 3 s: sentence k starts at 3(k - 1) s and ends 1 s later. */
const WORDS: HeardWord[] = Array.from({ length: 8 }, (_, k) => [0, 0.35, 0.7].map((d, j) => ({ t: j === 2 ? `TESTword${k}.` : `TESTword${k}`, s: k * 3 + d, e: Math.round((k * 3 + d + 0.3) * 1000) / 1000, c: 0.9 }))).flat();
const T = (videoSec = 24, words = WORDS): Pick<Transcript, "version" | "words" | "videoSec"> => ({ version: TRANSCRIPT_VERSION, words, videoSec });
const GOOD: StoryAnswer = {
  hook: { endSegment: 2, angle: "curiosity", confidence: "high" },
  parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 6 }, { role: "call_to_action", fromSegment: 7, toSegment: 7 }, { role: "sign_off", fromSegment: 8, toSegment: 8 }],
  ask: { said: "yes", segment: 7, kind: "follow", confidence: "medium" },
};
const answer = (over: Partial<Record<keyof StoryAnswer, unknown>> = {}) => ({ ...GOOD, ...over });
const kept = (a: unknown, t = T()) => { const r = storyFrom(a, t); if (!r.ok) throw new Error(r.error); return r.story; };

describe("the segments the answer cites are the transcript's own", () => {
  it("eight sentences are eight segments", () => {
    expect(segmentsOf(WORDS).map((s) => [s.n, s.from, s.to, s.startSec, s.endSec])).toEqual(Array.from({ length: 8 }, (_, k) => [k + 1, 3 * k, 3 * k + 2, k * 3, k * 3 + 1]));
  });
});

describe("what is kept of a reading", () => {
  it("lists' words, word indexes and seconds worked out from the words' own times; no segment number, no text, no time the model gave", () => {
    const s = kept(answer());
    expect(s).toEqual({
      version: STORY_VERSION,
      hook: { fromWord: 0, toWord: 5, startSec: 0, endSec: 4, angle: "curiosity", confidence: "high" },
      parts: [
        { role: "hook", fromWord: 0, toWord: 5, startSec: 0, endSec: 4 },
        { role: "main_points", fromWord: 6, toWord: 17, startSec: 6, endSec: 16 },
        { role: "call_to_action", fromWord: 18, toWord: 20, startSec: 18, endSec: 19 },
        { role: "sign_off", fromWord: 21, toWord: 23, startSec: 21, endSec: 22 },
      ],
      ask: { said: "yes", fromWord: 18, toWord: 20, startSec: 18, endSec: 19, kind: "follow", confidence: "medium" },
      rests: { transcript: { version: TRANSCRIPT_VERSION, words: 24 } },
      notes: [],
    });
    expect(JSON.stringify(s)).not.toMatch(/TESTword|Segment/);
    expect(readStory(s)).toEqual(s);
    // Parts the model could not tell, and an angle or a kind it could not tell, are kept as it said them.
    const unsure = kept(answer({ parts: "cannot_tell", hook: { endSegment: 1, angle: "cannot_tell", confidence: "low" }, ask: { said: "yes", segment: 8, kind: "cannot_tell", confidence: "low" } }));
    expect([unsure.parts, unsure.hook?.angle, unsure.ask]).toEqual(["cannot_tell", "cannot_tell", { said: "yes", fromWord: 21, toWord: 23, startSec: 21, endSec: 22, kind: "cannot_tell", confidence: "low" }]);
  });

  it("a call to action not said, or not known to be, is kept with no place and no kind", () => {
    for (const said of ["no", "cannot_tell"] as const) {
      expect(kept(answer({ ask: { said, kind: "cannot_tell", confidence: "high" } })).ask).toEqual({ said, confidence: "high" });
      // A segment, or a kind, given with it is not kept, and a segment given says so.
      const withSegment = kept(answer({ ask: { said, segment: 7, kind: "buy", confidence: "high" } }));
      expect([withSegment.ask, withSegment.notes]).toEqual([{ said, confidence: "high" }, [STORY_NOTES.askSegmentIgnored]]);
    }
  });
});

describe("what cannot be placed in the transcript is dropped, with a note", () => {
  it("a hook said to end in a segment that was not sent", () => {
    for (const endSegment of [0, -1, 9, 100]) {
      const s = kept(answer({ hook: { endSegment, angle: "problem", confidence: "high" } }));
      expect([endSegment, s.hook, s.notes]).toEqual([endSegment, null, [STORY_NOTES.hookNotSent]]);
      expect(s.parts).not.toBeNull();
    }
  });

  it("a hook that ends after the first third of the video; one that ends exactly at it is kept", () => {
    // Segment 3 ends at 7 s. A 21 s video's first third ends at 7 s; a 20.97 s video's before it.
    expect(kept(answer({ hook: { endSegment: 3, angle: "problem", confidence: "high" } }), T(21)).hook).toMatchObject({ endSec: 7 });
    const late = kept(answer({ hook: { endSegment: 3, angle: "problem", confidence: "high" } }), T(20.97));
    expect([late.hook, late.notes]).toEqual([null, [STORY_NOTES.hookPastThird]]);
    expect(kept(answer({ hook: { endSegment: 8, angle: "problem", confidence: "high" } })).hook).toBeNull();
  });

  it("a part that names a segment that was not sent, ends before it begins, overlaps the part before it or comes before it", () => {
    const parts = (p: StoryAnswer["parts"]) => kept(answer({ parts: p }));
    const notSent = parts([{ role: "setup", fromSegment: 1, toSegment: 2 }, { role: "payoff", fromSegment: 7, toSegment: 9 }, { role: "other", fromSegment: 0, toSegment: 1 }]);
    expect([notSent.parts, notSent.notes]).toEqual([[{ role: "setup", fromWord: 0, toWord: 5, startSec: 0, endSec: 4 }], [STORY_NOTES.partNotSent]]);
    const backwards = parts([{ role: "setup", fromSegment: 5, toSegment: 3 }, { role: "payoff", fromSegment: 6, toSegment: 6 }]);
    expect([backwards.parts, backwards.notes]).toEqual([[{ role: "payoff", fromWord: 15, toWord: 17, startSec: 15, endSec: 16 }], [STORY_NOTES.partBackwards]]);
    const overlaps = parts([{ role: "setup", fromSegment: 1, toSegment: 3 }, { role: "problem", fromSegment: 3, toSegment: 4 }, { role: "payoff", fromSegment: 5, toSegment: 5 }]);
    expect([(overlaps.parts as { role: string }[]).map((p) => p.role), overlaps.notes]).toEqual([["setup", "payoff"], [STORY_NOTES.partOverlaps]]);
    const outOfOrder = parts([{ role: "payoff", fromSegment: 6, toSegment: 7 }, { role: "setup", fromSegment: 1, toSegment: 2 }]);
    expect([(outOfOrder.parts as { role: string }[]).map((p) => p.role), outOfOrder.notes]).toEqual([["payoff"], [STORY_NOTES.partOverlaps]]);
    // A gap between parts is not an overlap.
    expect((parts([{ role: "setup", fromSegment: 1, toSegment: 1 }, { role: "payoff", fromSegment: 5, toSegment: 5 }]).parts as unknown[]).length).toBe(2);
    // None of them kept: no parts, said so; the rest of the reading is kept.
    const none = parts([{ role: "setup", fromSegment: 9, toSegment: 10 }]);
    expect([none.parts, none.notes, none.hook !== null, none.ask !== null]).toEqual([null, [STORY_NOTES.partNotSent, STORY_NOTES.noParts], true, true]);
  });

  it("a call to action said to be said with no segment for it, or in a segment that was not sent", () => {
    for (const ask of [{ said: "yes", kind: "follow", confidence: "high" }, { said: "yes", segment: null, kind: "follow", confidence: "high" }]) {
      const s = kept(answer({ ask }));
      expect([s.ask, s.notes]).toEqual([null, [STORY_NOTES.askNoSegment]]);
    }
    for (const segment of [0, 9]) {
      const s = kept(answer({ ask: { said: "yes", segment, kind: "follow", confidence: "high" } }));
      expect([s.ask, s.notes]).toEqual([null, [STORY_NOTES.askNotSent]]);
    }
  });
});

describe("a reading that is a failed try: nothing of it is kept", () => {
  it("an answer that is not exactly the shape asked for: another key, a time, a quote, a word not in a list, a segment that is not a whole number", () => {
    const bad: unknown[] = [
      null, "the hook is a question", [], {},
      answer({ hook: undefined }), answer({ parts: undefined }), answer({ ask: undefined }),
      { ...GOOD, summary: "TEST a story about coffee" },
      answer({ hook: { ...GOOD.hook, endSec: 3 } }), answer({ hook: { ...GOOD.hook, quote: "TEST did you know" } }),
      answer({ hook: { ...GOOD.hook, angle: "spoken" } }), answer({ hook: { ...GOOD.hook, angle: "clickbait" } }), answer({ hook: { ...GOOD.hook, endSegment: 1.5 } }),
      answer({ hook: { ...GOOD.hook, confidence: 0.9 } }), answer({ hook: { endSegment: 2, angle: "curiosity" } }),
      answer({ parts: [] }), answer({ parts: [{ role: "intro", fromSegment: 1, toSegment: 2 }] }), answer({ parts: [{ role: "hook", fromSegment: 1, toSegment: 2, startSec: 0 }] }),
      answer({ parts: Array.from({ length: 21 }, (_, i) => ({ role: "other", fromSegment: i + 1, toSegment: i + 1 })) }), answer({ parts: "none" }),
      answer({ ask: { ...GOOD.ask, kind: "none" } }), answer({ ask: { ...GOOD.ask, said: "maybe" } }), answer({ ask: { ...GOOD.ask, words: "TEST follow us" } }), answer({ ask: { ...GOOD.ask, segment: "7" } }),
    ];
    for (const a of bad) expect([JSON.stringify(a)?.slice(0, 80), storyFrom(a, T())]).toEqual([JSON.stringify(a)?.slice(0, 80), { ok: false, error: STORY_REFUSALS.unreadable }]);
  });

  it("a transcript with no words: there is nothing to read, whatever the answer", () => {
    expect(storyFrom(GOOD, T(24, []))).toEqual({ ok: false, error: STORY_REFUSALS.noWords });
  });

  it("an answer of which nothing could be placed in the transcript", () => {
    const nothing = answer({ hook: { endSegment: 20, angle: "problem", confidence: "high" }, parts: [{ role: "setup", fromSegment: 20, toSegment: 21 }], ask: { said: "yes", kind: "follow", confidence: "high" } });
    expect(storyFrom(nothing, T())).toEqual({ ok: false, error: STORY_REFUSALS.nothingPlaced });
  });

  it("a kept reading read back only in its own shape: no free text, no segment numbers, no times from the model", () => {
    const s = kept(answer());
    for (const v of [null, {}, { ...s, version: 2 }, { ...s, summary: "TEST" }, { ...s, hook: { ...s.hook, endSegment: 2 } }, { ...s, hook: { ...s.hook, quote: "TEST" } }, { ...s, ask: { said: "no", confidence: "high", kind: "follow" } }, { ...s, rests: { transcript: { version: 1, words: 0 } } }]) {
      expect(readStory(v)).toBeNull();
    }
  });
});
