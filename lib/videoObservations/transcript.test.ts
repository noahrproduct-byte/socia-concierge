// The words said in a video, as kept (lib/videoObservations/transcript.ts). Pure; every transcript here is made up.

import { describe, expect, it } from "vitest";
import { TRANSCRIPT_LIMITS, TRANSCRIPT_NOTES, TRANSCRIPT_REFUSALS, TRANSCRIPT_VERSION, readTranscript, transcriptFrom, transcriptSchema } from "./transcript";

/** A recogniser's answer in lib/transcribe/types.ts's shape: `n` words, 0.4 s each, one every 0.5 s from `from`. */
const raw = (n: number, over: Record<string, unknown> = {}, from = 0.5) => ({
  provider: "assemblyai", language: "en", text: "TEST words", createdAt: "2026-12-06T00:00:00.000Z", durationMs: 30_000,
  words: Array.from({ length: n }, (_, i) => ({ text: `w${i}`, startMs: Math.round((from + i * 0.5) * 1000), endMs: Math.round((from + i * 0.5 + 0.4) * 1000), confidence: 0.9, speaker: "A" })),
  ...over,
});
const AT = { videoSec: 30, source: "transcribed" as const };
const refused = (r: ReturnType<typeof transcriptFrom>) => (r.ok ? "kept" : r.error);

describe("what is kept of a recogniser's answer", () => {
  it("each word with its times in seconds and the recogniser's confidence; no speaker, no second copy of the text, nothing else", () => {
    const r = transcriptFrom(raw(3), AT);
    if (!r.ok) throw new Error(r.error);
    expect(r.transcript).toEqual({
      version: TRANSCRIPT_VERSION, source: "transcribed", provider: "assemblyai", language: "en", heardSec: 30, videoSec: 30,
      words: [{ t: "w0", s: 0.5, e: 0.9, c: 0.9 }, { t: "w1", s: 1, e: 1.4, c: 0.9 }, { t: "w2", s: 1.5, e: 1.9, c: 0.9 }], notes: [],
    });
    expect(JSON.stringify(r.transcript)).not.toMatch(/speaker|TEST words|createdAt/);
    expect(transcriptSchema.safeParse(r.transcript).success).toBe(true);
    expect(readTranscript(r.transcript)).toEqual(r.transcript);
    // A copy from an editor clip says so; a confidence the recogniser did not give is null, never a made-up one.
    const clip = transcriptFrom(raw(1, { words: [{ text: " hi ", startMs: 0, endMs: 300, confidence: null }], language: "en_us" }), { ...AT, source: "editor_clip" });
    expect(clip.ok && [clip.transcript.source, clip.transcript.words, clip.transcript.language]).toEqual(["editor_clip", [{ t: "hi", s: 0, e: 0.3, c: null }], "en_us"]);
    const noConfidence = transcriptFrom(raw(1, { words: [{ text: "hi", startMs: 0, endMs: 300 }] }), AT);
    expect(noConfidence.ok && noConfidence.transcript.words[0].c).toBeNull();
    // A language that is not a language code is not kept as one.
    const odd = transcriptFrom(raw(1, { language: "English (probably)" }), AT);
    expect(odd.ok && odd.transcript.language).toBeNull();
  });

  it("no words is a finished transcript that says no words were recognised, never that nobody speaks", () => {
    const r = transcriptFrom(raw(0), AT);
    if (!r.ok) throw new Error(r.error);
    expect([r.transcript.words, r.transcript.notes]).toEqual([[], [TRANSCRIPT_NOTES.noWords]]);
    expect(TRANSCRIPT_NOTES.noWords).toMatch(/no words were recognised/i);
    expect(JSON.stringify(TRANSCRIPT_NOTES).toLowerCase()).not.toMatch(/no speech|nobody speaks|silent|measured/);
  });

  it("3,000 words are kept; 3,001 are refused, and nothing of them is kept", () => {
    const at = { videoSec: 1600, source: "transcribed" as const };
    expect(refused(transcriptFrom(raw(3000, { durationMs: 1_600_000 }), at))).toBe("kept");
    expect(refused(transcriptFrom(raw(3001, { durationMs: 1_600_000 }), at))).toBe(TRANSCRIPT_REFUSALS.tooMany(3001));
    expect(TRANSCRIPT_LIMITS.maxWords).toBe(3000);
  });
});

describe("a recogniser's answer that is not this video's words is refused whole", () => {
  it("not in the shape an answer comes in", () => {
    for (const bad of [null, "text", [], {}, raw(2, { words: "w0 w1" }), raw(2, { provider: 3 }), raw(2, { provider: "has space" }), raw(2, { provider: "" }),
      raw(1, { words: [{ text: "", startMs: 0, endMs: 100 }] }), raw(1, { words: [{ text: "   ", startMs: 0, endMs: 100 }] }),
      raw(1, { words: [{ text: "x".repeat(101), startMs: 0, endMs: 100 }] }), raw(1, { words: [{ text: "back", startMs: 500, endMs: 400 }] }),
      raw(1, { words: [{ text: "neg", startMs: -1, endMs: 100 }] }), raw(1, { words: [{ text: "nan", startMs: Number.NaN, endMs: 100 }] }),
      raw(1, { words: [{ text: "sure", startMs: 0, endMs: 100, confidence: 1.5 }] })]) {
      expect([JSON.stringify(bad)?.slice(0, 60), refused(transcriptFrom(bad, AT))]).toEqual([JSON.stringify(bad)?.slice(0, 60), TRANSCRIPT_REFUSALS.shape]);
    }
    expect(refused(transcriptFrom(raw(1, { words: [{ text: "x".repeat(100), startMs: 0, endMs: 100 }] }), AT))).toBe("kept");
  });

  it("words not in the order they were said; overlapping words in order are kept", () => {
    const swapped = raw(0, { words: [{ text: "b", startMs: 1000, endMs: 1200 }, { text: "a", startMs: 900, endMs: 950 }] });
    expect(refused(transcriptFrom(swapped, AT))).toBe(TRANSCRIPT_REFUSALS.outOfOrder);
    const overlap = raw(0, { words: [{ text: "a", startMs: 1000, endMs: 1500 }, { text: "b", startMs: 1000, endMs: 1200 }, { text: "c", startMs: 1100, endMs: 1300 }] });
    expect(refused(transcriptFrom(overlap, AT))).toBe("kept");
  });

  it("no length for the sound heard, or for the video", () => {
    for (const durationMs of [null, undefined, 0, -5]) expect(refused(transcriptFrom(raw(2, { durationMs }), AT))).toBe(TRANSCRIPT_REFUSALS.noLength);
    for (const videoSec of [null, undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(refused(transcriptFrom(raw(2), { ...AT, videoSec }))).toBe(TRANSCRIPT_REFUSALS.noVideoLength);
  });

  it("the sound heard is not the video's length, by the reader's own rule, each way (the larger of 0.5 s and 2% of the longer)", () => {
    // 30 s video: 0.6 s short at most; long by at most 2% of the longer, so up to 30 / 0.98 = 30.612 s.
    for (const [ms, ok] of [[30_000, true], [29_400, true], [29_399, false], [30_612, true], [30_613, false], [15_000, false], [60_000, false]] as const) {
      const r = transcriptFrom(raw(2, { durationMs: ms }), AT);
      expect([ms, refused(r)]).toEqual([ms, ok ? "kept" : TRANSCRIPT_REFUSALS.heardNotVideo(ms / 1000, 30)]);
    }
    // 10 s video: 0.5 s either way.
    expect(refused(transcriptFrom(raw(2, { durationMs: 10_500 }), { ...AT, videoSec: 10 }))).toBe("kept");
    expect(refused(transcriptFrom(raw(2, { durationMs: 10_501 }), { ...AT, videoSec: 10 }))).not.toBe("kept");
  });

  it("the sound heard is not the sound that was sent, each way, when the caller says what was sent: a tenth of a second, or the recogniser's rounding, never more than a second", () => {
    // (Before review: the sound sent was held to the wider rule for a video's length, so 29.4 s sent and 30 s heard was kept.)
    expect(refused(transcriptFrom(raw(2), { ...AT, soundSec: 30.1 }))).toBe("kept");
    expect(refused(transcriptFrom(raw(2), { ...AT, soundSec: 29.9 }))).toBe("kept");
    expect(refused(transcriptFrom(raw(2), { ...AT, soundSec: 30.2 }))).toBe(TRANSCRIPT_REFUSALS.heardNotSent(30, 30.2));
    expect(refused(transcriptFrom(raw(2), { ...AT, soundSec: 29.4 }))).toBe(TRANSCRIPT_REFUSALS.heardNotSent(30, 29.4));
    expect(refused(transcriptFrom(raw(2), { ...AT, soundSec: 29.3 }))).toBe(TRANSCRIPT_REFUSALS.heardNotSent(30, 29.3));
    expect(refused(transcriptFrom(raw(2), { ...AT, soundSec: 31 }))).toBe(TRANSCRIPT_REFUSALS.heardNotSent(30, 31));
    // A recogniser that reports whole seconds: within a second, and no more.
    for (const [sent, ok] of [[30.6, true], [29.4, true], [31, true], [29, true], [31.01, false], [28.99, false]] as const) {
      expect([sent, refused(transcriptFrom(raw(2), { ...AT, soundSec: sent, heardStepSec: 1 }))]).toEqual([sent, ok ? "kept" : TRANSCRIPT_REFUSALS.heardNotSent(30, sent)]);
    }
    // The reviewer's cases: 12 s sent heard as 13.4 or 10.6; 300 s sent heard as 293 or 307. All refused.
    const at = (sec: number) => ({ ...AT, videoSec: sec, heardStepSec: 1 });
    for (const [sent, heardMs] of [[12, 13_400], [12, 10_600], [300, 293_000], [300, 307_000]] as const) {
      expect(refused(transcriptFrom(raw(2, { durationMs: heardMs }), { ...at(sent), soundSec: sent }))).not.toBe("kept");
    }
    for (const soundSec of [0, -1, Number.NaN]) expect(refused(transcriptFrom(raw(2), { ...AT, soundSec }))).not.toBe("kept");
  });

  it("a recogniser that rounds the length it heard is allowed that much, never more than a second", () => {
    // Heard reported as 29 s for a 29.7 s video: refused by the plain rule, kept when the recogniser rounds to the second.
    const at = { ...AT, videoSec: 29.7 };
    expect(refused(transcriptFrom(raw(2, { durationMs: 29_000 }), at))).not.toBe("kept");
    expect(refused(transcriptFrom(raw(2, { durationMs: 29_000 }), { ...at, heardStepSec: 1 }))).toBe("kept");
    // A larger step is taken as 1 s: 27 s heard for a 29.7 s video stays refused.
    expect(refused(transcriptFrom(raw(2, { durationMs: 27_000 }), { ...at, heardStepSec: 5 }))).not.toBe("kept");
    expect(refused(transcriptFrom(raw(2, { durationMs: 28_000 }), { ...at, heardStepSec: 1 }))).not.toBe("kept");
  });

  it("a word that ends after the video does, by the same rule", () => {
    const last = (endMs: number) => raw(0, { words: [{ text: "a", startMs: 1000, endMs: 1200 }, { text: "end", startMs: 29_000, endMs }] });
    expect(refused(transcriptFrom(last(30_612), AT))).toBe("kept");
    expect(refused(transcriptFrom(last(30_613), AT))).toBe(TRANSCRIPT_REFUSALS.pastEnd(30.613, 30));
    expect(refused(transcriptFrom(raw(0, { words: [{ text: "late", startMs: 40_000, endMs: 40_100 }] }), AT))).not.toBe("kept");
  });
});

describe("a kept transcript read back", () => {
  it("only in its own shape, at its own version", () => {
    const r = transcriptFrom(raw(2), AT);
    if (!r.ok) throw new Error(r.error);
    for (const bad of [null, {}, { ...r.transcript, version: 2 }, { ...r.transcript, text: "TEST" }, { ...r.transcript, source: "guessed" }, { ...r.transcript, words: [{ t: "a", s: 1, e: 0.5, c: null }] }, { ...r.transcript, words: [{ t: "a", s: 0, e: 0.5, c: null, speaker: "A" }] }]) {
      expect(readTranscript(bad)).toBeNull();
    }
  });
});
