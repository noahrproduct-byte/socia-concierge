// The Dough to box test (Noah, 2026-12-11): the fixes that came out of comparing SOCIA's cut with a hand cut of the
// same four clips.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { trustedTranscripts, wordTrusted } from "./speechTrust";
import { spokenShare, validateEdl, CAPTION_SPOKEN_SHARE, type ClipForEdl } from "./edl";
import { stopwatchAt, stopwatchStopSec, stopwatchNote } from "./stopwatch";
import { exportBitrate } from "./exportQuality";
import { shotFrames, cutText, remakeAsk, briefRequest, suggestionRequest } from "./storyCheck";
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
  it("a project of only noise: words over a silent clip, or a language guessed at low confidence, are not speech (2026-12-12)", () => {
    // Every clip came back "Japanese", so Japanese is the project's main language and the rule above can't drop it.
    const noise = (conf: number | undefined, level = "ok", audible: number | null = 0.4) => ({
      transcript: { ...tr("ja", [["はい", 0, 300], ["そう", 900, 1200], ["です", 1400, 1700]]), ...(conf != null ? { languageConfidence: conf } : {}) },
      facts: { audio: { level, audibleRatio: audible } },
    });
    const out = trustedTranscripts([noise(0.31), noise(undefined, "silent"), noise(undefined, "quiet", 0.03), noise(0.92)]);
    expect(out.map((r) => r.transcript?.words.length)).toEqual([0, 0, 0, 3]);
    // Real Japanese speech, confidently detected, is kept: legitimate multilingual content stays.
    const real = trustedTranscripts([{ transcript: { ...tr("ja", [["今日", 0, 400], ["は", 400, 500], ["ピザ", 500, 900], ["を", 900, 1000], ["作り", 1000, 1400], ["ます", 1400, 1800]]), languageConfidence: 0.42 } }]);
    expect(real[0].transcript?.words).toHaveLength(6);
  });
});

const clip = (over: Partial<ClipForEdl> & { id: string; position: number }): ClipForEdl => ({
  durationSec: 20, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false, ...over,
});

describe("captions only when someone talks through the video", () => {
  const chatter = clip({ id: "s", position: 0, hasSpeech: true, durationSec: 4.5, words: tr("en", [["How", 0, 200], ["do", 200, 300], ["you", 300, 300], ["want", 400, 700], ["it?", 1000, 1100]]).words });
  const b = clip({ id: "b", position: 1, durationSec: 35 });
  it("a line of kitchen chatter opening a 20 s food cut gets no captions", () => {
    const { edl } = validateEdl({ targetSec: { min: 15, max: 25 }, segments: [{ clipId: "s", in: 0, out: 3 }, { clipId: "b", in: 0, out: 17 }], text: [] }, [chatter, b]);
    expect(edl.captions).toBeNull();
  });
  it("a line of kitchen chatter inside a 20 s food cut gets no captions", () => {
    const { edl } = validateEdl({ targetSec: { min: 15, max: 25 }, segments: [{ clipId: "b", in: 0, out: 8 }, { clipId: "s", in: 0, out: 3 }, { clipId: "b", in: 10, out: 19 }], text: [] }, [chatter, b]);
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
    expect(stopwatchNote({ final: 252 })).toMatch(/4:12, the time you gave, near the end/);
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
    const ask = remakeAsk(["End on Clip 2 at 31 to 34.5 s"], t, 14);
    expect(ask).toContain("- End on Clip 2 at 31 to 34.5 s");
    expect(ask).toContain(t);
    expect(ask).toContain("at least 14 seconds");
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
  it("an ok verdict is never remade over a remark listed anyway", async () => {
    vi.doMock("./analysis", () => ({ storyVerdict: vi.fn().mockResolvedValue({ data: { ok: true, problems: ["Could open a touch earlier."] }, model: "m" }) }));
    const { checkStory } = await import("./storyCheck");
    const edl = { segments: [{ id: "s1", clipId: "a", in: 0, out: 2, role: "opener", note: "" }], text: [], captions: null } as unknown as Edl;
    expect(await checkStory(edl, [{ id: "a", position: 0, frames } as never], "Dough to box", {})).toEqual({ ok: true, problems: [] });
  });
  it("returns the problems it found, trimmed", async () => {
    vi.doMock("./analysis", () => ({ storyVerdict: vi.fn().mockResolvedValue({ data: { ok: false, problems: ["  The lid closing is missing: end on Clip 2 at 22 to 31 s. ", ""] }, model: "m" }) }));
    const { checkStory } = await import("./storyCheck");
    const edl = { segments: [{ id: "s1", clipId: "a", in: 0, out: 2, role: "opener", note: "" }], text: [], captions: null } as unknown as Edl;
    const v = await checkStory(edl, [{ id: "a", position: 0, frames } as never], "Dough to box", {});
    expect(v).toEqual({ ok: false, problems: ["The lid closing is missing: end on Clip 2 at 22 to 31 s."] });
  });
});

describe("what the check is told was asked", () => {
  it("the person's typed words come first and are labelled as theirs; SOCIA's guide is never shown", () => {
    const r = briefRequest({ prompt: "Dough to box against the clock", reference: null, referenceName: null, expanded: "Show the dough opened, pressed, stretched, topped and boxed.", chosen: "Pace: fast", guide: "SOCIA GUIDE TEXT" } as never);
    expect(r.indexOf("What the person typed:\nDough to box against the clock")).toBe(0);
    expect(r).toContain("Settings the person chose:\nPace: fast");
    expect(r).toContain("SOCIA's fuller version of it, which the person made the video from:");
    expect(r).not.toContain("SOCIA GUIDE TEXT");
  });
  it("a suggested post is labelled as SOCIA's suggestion", () => {
    expect(suggestionRequest("Dough to box", "the whole order in 20 s")).toBe("The post SOCIA suggested, which the person chose to make:\nDough to box. the whole order in 20 s");
  });
});

describe("speed is never put on speech or the hook", () => {
  it("a talking shot or a hook plays as filmed even when the model asks for speed", () => {
    const words = Array.from({ length: 10 }, (_, i) => ({ text: `w${i}`, startMs: i * 500, endMs: i * 500 + 400, confidence: 1 }));
    const talk = clip({ id: "t", position: 0, hasSpeech: true, durationSec: 10, words });
    const quiet = clip({ id: "q", position: 1, durationSec: 20 });
    const { edl } = validateEdl({ targetSec: { min: 3, max: 30 }, segments: [{ clipId: "t", in: 0, out: 5, speed: 1.6 }, { clipId: "q", in: 0, out: 6, speed: 1.8, purpose: "hook" }, { clipId: "q", in: 8, out: 14, speed: 1.8, purpose: "proof" }], text: [] }, [talk, quiet]);
    expect(edl.segments.map((x) => x.motion?.speed?.rate ?? 1)).toEqual([1, 1, 1.8]);
  });
});

describe("captions for a cut that opens on speech", () => {
  it("a short spoken hook gets captions even in a cut that is mostly footage", () => {
    const hook = clip({ id: "h", position: 0, hasSpeech: true, durationSec: 4, words: [{ text: "We", startMs: 1000, endMs: 1300, confidence: 1 }, { text: "fed", startMs: 1300, endMs: 1700, confidence: 1 }, { text: "two", startMs: 1800, endMs: 2200, confidence: 1 }, { text: "hundred", startMs: 2200, endMs: 2900, confidence: 1 }] });
    const b = clip({ id: "b", position: 1, durationSec: 30 });
    const { edl } = validateEdl({ targetSec: { min: 15, max: 25 }, segments: [{ clipId: "h", in: 0.9, out: 3.2 }, { clipId: "b", in: 0, out: 18 }], text: [] }, [hook, b]);
    expect(spokenShare(edl.segments, [hook, b])).toBeLessThan(CAPTION_SPOKEN_SHARE);
    expect(edl.captions).toEqual({ source: "transcript" });
  });
  it("talking is measured with its short pauses", () => {
    const words = [{ text: "a", startMs: 0, endMs: 300, confidence: 1 }, { text: "b", startMs: 600, endMs: 900, confidence: 1 }, { text: "c", startMs: 3000, endMs: 3300, confidence: 1 }];
    const c = clip({ id: "c", position: 0, durationSec: 10, words });
    expect(spokenShare([{ clipId: "c", in: 0, out: 10 }] as never, [c])).toBeCloseTo(0.12);
  });
});

describe("the remake after the check", () => {
  const seg = (out: number) => ({ id: "s1", clipId: "a", in: 0, out, role: "opener", note: "" });
  const cut = (sec: number) => ({ segments: [seg(sec)], text: [], notes: [] }) as unknown as Edl;
  const remadeAs = (sec: number) => vi.fn(async (_ask: string) => ({ edl: cut(sec), model: "m2", raw: {} as never }));
  const problems = async () => ({ problems: ["End on the closed box."], cut: "The cut, 14.0 s" });
  it("replaces the cut when it fixes the problems at a usable length, and says so", async () => {
    const { reviewed } = await import("./server");
    const remake = remadeAs(15);
    const out = await reviewed(cut(14), problems, remake, { startedAt: Date.now(), floorSec: 10 });
    expect(out?.edl.segments[0].out).toBe(15);
    expect(out?.edl.notes.at(-1)).toMatch(/^SOCIA watched its first cut, found a problem to fix, and made it again before showing it\.$/);
    expect(remake.mock.calls[0][0]).toContain("The cut, 14.0 s");
    expect(remake.mock.calls[0][0]).toContain("at least 11 seconds");
  });
  it("keeps the first cut when the remake falls under the floor, comes back empty or fails", async () => {
    const { reviewed } = await import("./server");
    expect(await reviewed(cut(14), problems, remadeAs(6), { startedAt: Date.now(), floorSec: 10 })).toBeNull();
    expect(await reviewed(cut(14), problems, vi.fn(async () => ({ edl: { segments: [], text: [], notes: [] } as unknown as Edl, model: "m", raw: {} as never })), { startedAt: Date.now(), floorSec: 10 })).toBeNull();
    expect(await reviewed(cut(14), problems, vi.fn(async () => { throw new Error("529"); }), { startedAt: Date.now(), floorSec: 10 })).toBeNull();
  });
  it("keeps the first cut when the check fails, passes, or there is no time left", async () => {
    const { reviewed, REVIEW_START_BY_MS, REMAKE_START_BY_MS } = await import("./server");
    const remake = remadeAs(15);
    expect(await reviewed(cut(14), async () => { throw new Error("x"); }, remake, { startedAt: Date.now(), floorSec: 10 })).toBeNull();
    expect(await reviewed(cut(14), async () => ({ problems: [], cut: "" }), remake, { startedAt: Date.now(), floorSec: 10 })).toBeNull();
    const check = vi.fn(problems);
    expect(await reviewed(cut(14), check, remake, { startedAt: 0, floorSec: 10, now: () => REVIEW_START_BY_MS + 1 })).toBeNull();
    expect(check).not.toHaveBeenCalled();
    let t = 0;
    expect(await reviewed(cut(14), async () => { t = REMAKE_START_BY_MS + 1; return problems(); }, remake, { startedAt: 0, floorSec: 10, now: () => t })).toBeNull();
    expect(remake).not.toHaveBeenCalled();
  });
});

describe("quiet clips never get captions from noise (2026-12-11, the stray \"you ?\")", () => {
  const w = (text: string, startMs: number, endMs: number, confidence = 0.99) => ({ text, startMs, endMs, confidence });
  it("drops a couple of blips, even confident ones", async () => {
    const { trustedWords } = await import("./speechTrust");
    expect(trustedWords([w("you", 279, 349), w("it?", 1013, 1082, 0.69)])).toEqual([]);
  });
  it("keeps short real speech and anything with three words or more", async () => {
    const { trustedWords } = await import("./speechTrust");
    expect(trustedWords([w("Okay,", 32422, 33091, 0.71), w("okay.", 33483, 34120, 0.88)])).toHaveLength(2);
    expect(trustedWords([w("so", 0, 90), w("we", 100, 180), w("go", 200, 290)])).toHaveLength(3);
    expect(trustedWords([w("Wow!", 400, 700)])).toHaveLength(1);
  });
  it("captions made from the trusted words skip them (the editor's words come through clipRows)", async () => {
    const { captionsForEdl } = await import("./timeline");
    const { trustedWords } = await import("./speechTrust");
    const clips: ClipForEdl[] = [{ id: "c", durationSec: 10, position: 0 } as ClipForEdl];
    const edl = { ...validateEdl({ segments: [{ clipId: "c", in: 0, out: 3 }] } as never, clips).edl, captions: { source: "transcript" } } as Edl;
    expect(captionsForEdl(edl, { c: trustedWords([w("you", 279, 349), w("it?", 1013, 1082)]) })).toEqual([]);
    expect(captionsForEdl(edl, { c: trustedWords([w("Okay,", 200, 900), w("okay.", 1000, 1600)]) }).map((c) => c.text.trim())).toEqual(["Okay,", "okay."]);
  });
  it("the cut ignores them too", () => {
    const t: Transcript = { text: "you it?", language: "en", words: [w("you", 279, 349), w("it?", 1013, 1082)] } as Transcript;
    expect(trustedTranscripts([{ transcript: t }])[0].transcript!.words).toEqual([]);
  });
});

describe("lines SOCIA writes use words, not arrows", () => {
  it("A → B reads A to B; edge arrows go; the person's own lines are kept", async () => {
    const { plainArrows } = await import("./edl");
    expect(plainArrows("Dough ball → box. Go.")).toBe("Dough ball to box. Go.");
    expect(plainArrows("Watch this →")).toBe("Watch this");
    expect(plainArrows("Watch → →")).toBe("Watch");
    expect(plainArrows("→")).toBe("");
    const clips: ClipForEdl[] = [{ id: "c", durationSec: 10, position: 0 } as ClipForEdl];
    const raw = { segments: [{ clipId: "c", in: 0, out: 5 }], text: [{ at: 0, end: 2, text: "Dough ball → box. Go." }] };
    expect(validateEdl(raw as never, clips, { fresh: true }).edl.text[0].text).toBe("Dough ball to box. Go.");
    expect(validateEdl(raw as never, clips).edl.text[0].text).toBe("Dough ball → box. Go.");
    // A brief with an arrow in it: a line quoted from it stays letter for letter.
    expect(validateEdl(raw as never, clips, { fresh: true, arrowsAsked: true }).edl.text[0].text).toBe("Dough ball → box. Go.");
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(new URL("./server.ts", import.meta.url), "utf8")).toContain("arrowsAsked: hasArrow(asked) || hasArrow(person)");
  });
});

describe("music is first added at the talking mix only when someone is really talking", () => {
  it("the full editor's music panel uses the shared 8-word test, as QuickEdit does", async () => {
    const { readFileSync } = await import("node:fs");
    const box = readFileSync(new URL("../../components/studio/MusicBox.tsx", import.meta.url), "utf8");
    const builder = readFileSync(new URL("../../components/studio/ClipBuilder.tsx", import.meta.url), "utf8");
    expect(box).toContain("{ ...startLevels(speaks), ...(speaks ? { duck: true } : {}) }");
    expect(box).not.toMatch(/speechPct > 0 \? \{ musicVolume/);
    expect(builder).toContain("speaks={Boolean(edl && cutSpeaks(edl.segments, spokenWords))}");
  });
  it("two words in a food reel is not talking", async () => {
    const { cutSpeaks, startLevels } = await import("@/lib/music/taste");
    const words = { c: [{ startMs: 32422 }, { startMs: 33483 }] };
    expect(cutSpeaks([{ clipId: "c", in: 30, out: 36 }], words)).toBe(false);
    expect(startLevels(false)).toEqual({ musicVolume: 0.85, originalVolume: 0.2 });
  });
});
