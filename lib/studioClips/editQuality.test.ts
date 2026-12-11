// The Dough to box test (Noah, 2026-12-11): the fixes that came out of comparing SOCIA's cut with a hand cut of the
// same four clips.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { trustedTranscripts, wordTrusted } from "./speechTrust";
import { spokenShare, validateEdl, CAPTION_SPOKEN_SHARE, type ClipForEdl } from "./edl";
import { stopwatchAt, stopwatchStopSec, stopwatchNote } from "./stopwatch";
import { exportBitrate } from "./exportQuality";
import { shotFrames, cutText, remakeAsk } from "./storyCheck";
import type { Transcript } from "@/lib/transcribe/types";
import type { Edl } from "./types";

const tr = (language: string, words: [string, number, number, number?][]): Transcript => ({
  provider: "test", language, text: words.map((w) => w[0]).join(" "), durationMs: null, createdAt: "2026-12-11",
  words: words.map(([text, a, b, c]) => ({ text, startMs: a, endMs: b, confidence: c ?? 0.9 })),
});

describe("speech SOCIA can trust", () => {
  it("drops the 9.3 s Japanese 'word' read from kitchen noise, keeps real chatter", () => {
    const rows = [
      { id: "top", transcript: tr("ja", [["三五時なんで。", 0, 9300]]) },
      { id: "bake", transcript: tr("en", [["Okay,", 32400, 33100], ["okay.", 33500, 34100]]) },
      { id: "stretch", transcript: tr("en", [["How", 0, 200], ["do", 200, 300], ["you", 300, 300], ["want", 400, 700], ["it?", 1000, 1100]]) },
      { id: "press", transcript: null },
    ];
    const out = trustedTranscripts(rows);
    expect(out[0].transcript?.words).toEqual([]);
    expect(out[0].transcript?.text).toBe("");
    expect(out[1].transcript?.words.map((w) => w.text)).toEqual(["Okay,", "okay."]);
    expect(out[2]).toBe(rows[2]);
    expect(out[3]).toBe(rows[3]);
  });
  it("drops words the provider was unsure of, and a few words in a language the project isn't in", () => {
    expect(wordTrusted({ text: "pizza", startMs: 0, endMs: 400, confidence: 0.2 })).toBe(false);
    expect(wordTrusted({ text: "pizza", startMs: 0, endMs: 400, confidence: null })).toBe(true);
    const out = trustedTranscripts([
      { transcript: tr("en", [["We", 0, 300], ["make", 300, 800], ["every", 800, 1300], ["pie", 1300, 1900], ["by", 1900, 2300], ["hand", 2300, 3000], ["since", 3000, 3600], ["two", 3600, 4000], ["thousand", 4000, 4700], ["seven", 4700, 5300]]) },
      { transcript: tr("es", [["sí", 0, 300], ["claro", 300, 800]]) },
      { transcript: tr("es", [["hoy", 0, 300], ["hacemos", 300, 800], ["la", 800, 900], ["masa", 900, 1300], ["desde", 1300, 1700], ["cero", 1700, 2100]]) },
    ]);
    expect(out[1].transcript?.words).toEqual([]);
    // Real speech in a second language, six words or more, stays.
    expect(out[2].transcript?.words).toHaveLength(6);
  });
});

const clip = (over: Partial<ClipForEdl> & { id: string; position: number }): ClipForEdl => ({
  durationSec: 20, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false, ...over,
});

describe("captions only when someone talks through the video", () => {
  const chatter = clip({ id: "s", position: 0, hasSpeech: true, durationSec: 4.5, words: tr("en", [["How", 0, 200], ["do", 200, 300], ["you", 300, 300], ["want", 400, 700], ["it?", 1000, 1100]]).words });
  const b = clip({ id: "b", position: 1, durationSec: 35 });
  it("a line of kitchen chatter in a 20 s food cut gets no captions", () => {
    const { edl } = validateEdl({ targetSec: { min: 15, max: 25 }, segments: [{ clipId: "s", in: 0, out: 3 }, { clipId: "b", in: 0, out: 17 }], text: [] }, [chatter, b]);
    expect(spokenShare(edl.segments, [chatter, b])).toBeLessThan(CAPTION_SPOKEN_SHARE);
    expect(edl.captions).toBeNull();
  });
  it("someone talking through the cut gets captions", () => {
    const words = Array.from({ length: 30 }, (_, i) => [`w${i}`, i * 400, i * 400 + 300] as [string, number, number]);
    const talk = clip({ id: "t", position: 0, hasSpeech: true, durationSec: 14, words: tr("en", words).words });
    const { edl } = validateEdl({ targetSec: { min: 10, max: 20 }, segments: [{ clipId: "t", in: 0, out: 12 }], text: [] }, [talk]);
    expect(edl.captions).toEqual({ source: "transcript" });
  });
});

describe("speed-ups from the cut model", () => {
  it("a plain rate becomes the shot's speed, capped at 2; 1 or nonsense leaves it as filmed", () => {
    const c = clip({ id: "c", position: 0, durationSec: 15 });
    const { edl } = validateEdl({ targetSec: { min: 3, max: 20 }, segments: [{ clipId: "c", in: 0, out: 9, speed: 1.8 }, { clipId: "c", in: 10, out: 12, speed: 1 }, { clipId: "c", in: 12.5, out: 14.5, speed: 7 }], text: [] }, [c]);
    expect(edl.segments[0].motion?.speed?.rate).toBe(1.8);
    expect(edl.segments[1].motion).toBeUndefined();
    expect(edl.segments[2].motion?.speed?.rate).toBe(2);
  });
});

describe("the stopwatch counts up and stops as the last shot starts", () => {
  it("stops on the last shot when it is long enough, otherwise just before the end", () => {
    expect(stopwatchStopSec(18.2, 22.2)).toBe(18.2);
    expect(stopwatchStopSec(21.5, 22.2)).toBeCloseTo(21.4);
    expect(stopwatchStopSec(3, 22.2)).toBeCloseTo(21.4);
    expect(stopwatchStopSec(null, 10)).toBeCloseTo(9.2);
  });
  it("without a final time it shows the video's own seconds and holds at the stop", () => {
    expect(stopwatchAt(0.4, 18.2)).toEqual({ reading: 0, stopped: false });
    expect(stopwatchAt(5.9, 18.2)).toEqual({ reading: 5, stopped: false });
    expect(stopwatchAt(20, 18.2)).toEqual({ reading: 18, stopped: true });
  });
  it("with the person's final time it runs sped up and lands on it", () => {
    expect(stopwatchAt(9.1, 18.2, 252).reading).toBe(126);
    expect(stopwatchAt(18.2, 18.2, 252)).toEqual({ reading: 252, stopped: true });
  });
  it("says what the numbers are", () => {
    expect(stopwatchNote({})).toMatch(/video's own seconds/);
    expect(stopwatchNote({ final: 252 })).toMatch(/4:12, the time you gave/);
  });
});

describe("export bitrate", () => {
  it("12 Mbps for a vertical 1080p Reel, half for the smaller file, never more than fits 50 MB", () => {
    expect(exportBitrate("high", 1080, 1920, 22)).toBe(12_000_000);
    expect(exportBitrate("medium", 1080, 1920, 22)).toBe(6_000_000);
    const long = exportBitrate("high", 1080, 1920, 90);
    expect(long).toBeLessThan(4_000_000);
    expect(((long + 192_000) * 90) / 8).toBeLessThan(50 * 1024 * 1024);
    expect(exportBitrate("high", 1080, 1080, 20)).toBe(Math.round(12_000_000 * (1080 * 1080) / (1080 * 1920)));
  });
});

const frames = Array.from({ length: 35 }, (_, t) => ({ t, url: `u${t}` }));

describe("the director's check", () => {
  it("shows each shot by its own frames, or the nearest one", () => {
    expect(shotFrames(frames, 22, 31).map((f) => f.t)).toEqual([22, 27, 31]);
    expect(shotFrames(frames, 4.3, 4.9).map((f) => f.t)).toEqual([5]);
  });
  it("writes the cut out as the viewer sees it, speeds included", () => {
    const edl = { segments: [{ id: "s1", clipId: "a", in: 0, out: 2.7, role: "opener", note: "" }, { id: "s2", clipId: "b", in: 5.4, out: 8.6, role: "body", note: "", motion: { speed: { rate: 2, rampSec: 0.15 } } }], text: [{ id: "t1", at: 0, end: 2.5, text: "Dough ball → box. Go." }], captions: null, stopwatch: {} } as unknown as Edl;
    const t = cutText(edl, [{ id: "a", position: 2 }, { id: "b", position: 0 }]);
    expect(t).toContain("1. 0.0 to 2.7 s on screen: Clip 3 0.0 to 2.7 s");
    expect(t).toContain("2. 2.7 to 4.3 s on screen: Clip 1 5.4 to 8.6 s, played at 2x");
    expect(t).toContain('"Dough ball → box. Go." from 0.0 s');
    expect(t).toContain("Captions of the speech: off.");
    expect(t).toContain("A stopwatch counts up");
    expect(remakeAsk(["End on Clip 2 at 31 to 34.5 s"])).toContain("- End on Clip 2 at 31 to 34.5 s");
  });
});

describe("the check's call", () => {
  beforeEach(() => { vi.resetModules(); });
  it("a failed call never costs the cut: it says ok", async () => {
    vi.doMock("./analysis", () => ({ storyVerdict: vi.fn().mockRejectedValue(new Error("529")) }));
    const { checkStory } = await import("./storyCheck");
    const edl = { segments: [{ id: "s1", clipId: "a", in: 0, out: 2, role: "opener", note: "" }], text: [], captions: null } as unknown as Edl;
    const v = await checkStory(edl, [{ id: "a", position: 0, frames } as never], "Dough to box", {});
    expect(v).toEqual({ ok: true, problems: [] });
  });
  it("returns the problems it found, trimmed", async () => {
    vi.doMock("./analysis", () => ({ storyVerdict: vi.fn().mockResolvedValue({ data: { ok: false, problems: ["  The lid closing is missing: end on Clip 2 at 22 to 31 s. ", ""] }, model: "m" }) }));
    const { checkStory } = await import("./storyCheck");
    const edl = { segments: [{ id: "s1", clipId: "a", in: 0, out: 2, role: "opener", note: "" }], text: [], captions: null } as unknown as Edl;
    const v = await checkStory(edl, [{ id: "a", position: 0, frames } as never], "Dough to box", {});
    expect(v).toEqual({ ok: false, problems: ["The lid closing is missing: end on Clip 2 at 22 to 31 s."] });
  });
});
