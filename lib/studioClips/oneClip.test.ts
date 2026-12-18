// Noah's one-clip test (2026-12-12): a talking clip, the camera on a notebook for its second half, and a prompt asking
// for an ad with graphics over the voice there. The free word cut showed the notebook for 30 s and spelled the brand
// "Socia". These pin the routing, the covers and the spelling.
import { describe, expect, it } from "vitest";
import { askedToHide, hidesAfter, brandSpellings, coverAndSpell, coverSpans, coversFor, editorAsks, hideTerms, respell, sanitizeCovers, uncoveredShown, unusableSpans } from "./oneClip";
import { repairCut, technicalFindings } from "./finishedReview";
import { revalidateEdl } from "./edl";
import type { ClipCard, Edl, TranscriptWord } from "./types";

const NOAH = "Make a 60 second ad for my app SOCIA from this clip. I'm talking to local business owners about why they should use it. Keep everything I say. Halfway through the camera points at my notebook, so don't show that part, use animated text and graphics over my voice instead. Clean black and white look, bold captions, modern motion graphics like a tech ad. End on the 25% off offer and telling people to comment SOCIA.";

const card = (moments: Partial<ClipCard["moments"][number]>[]): ClipCard => ({ subject: "a founder talking", setting: "desk", action: "talking", people: "one", moments: moments.map((m) => ({ start: 0, end: 1, label: "", strength: "good", why: "", ...m })) as ClipCard["moments"], speech: { present: true, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: true, model: "t", createdAt: "2026-12-12" });
const NOTEBOOK = card([{ start: 0, end: 36, label: "founder talks to camera", strength: "strong" }, { start: 36, end: 67.6, label: "camera points down at a notebook and pen", why: "dark desk footage", strength: "good" }]);
const cut = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 70 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 30, role: "opener", note: "" }, { id: "s2", clipId: "c1", in: 30, out: 60, role: "body", note: "" }], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "Try Socia today", notes: [], ...extra }) as Edl;

// Someone talking the whole way: a word every half second.
const TALK: TranscriptWord[] = Array.from({ length: 135 }, (_, i) => ({ text: "word", startMs: i * 500, endMs: i * 500 + 400, confidence: 1 }));
const COVER = { id: "cover-1", clipId: "c1", start: 35.9, end: 67.6, why: "you asked not to show the notebook" };

describe("one clip: which prompts the free word cut can carry out", () => {
  it("Noah's prompt goes to the full editor, for graphics, a length, a look, hiding part of the picture and an ending", () => {
    expect(editorAsks(NOAH)).toEqual(["graphics or animation", "a length", "a look", "hiding part of the picture", "an ending or a call to action"]);
  });
  it("a graphics or a don't-show prompt alone is enough", () => {
    expect(editorAsks("add some animated text")).toEqual(["graphics or animation"]);
    expect(editorAsks("don't show the notebook")).toEqual(["hiding part of the picture"]);
  });
  it("a plain or empty prompt keeps the free word cut", () => {
    for (const p of ["", "   ", null, "Tidy this up and add captions", "cut the ums and pauses", "cut out the ums and pauses", "skip the silences", "don't use filler words", "keep it short and add captions", "short captions please", "make a reel of this clip", "bold captions please", "Remove my mistakes and dead air."]) expect(editorAsks(p), String(p)).toEqual([]);
  });
  it("any other prompt is carried out by the full editor (Noah: it should do whatever the prompt tells it to do)", () => {
    for (const p of ["don't use captions", "no subtitles please", "make it funny", "start with the part where I mention prices", "I cover three tips, add captions", "This is about our summer offer, tidy it up", "tidy this up, answer a comment I got"]) expect(editorAsks(p), p).toEqual(["what your prompt describes"]);
  });
});

describe("footage that must not be seen", () => {
  it("what the prompt says not to show is matched against the moment's own label", () => {
    expect(hideTerms(NOAH)).toEqual(["notebook"]);
    // It takes in the pause before it, back to the end of the last word (the camera turns there).
    expect(unusableSpans(NOTEBOOK, hideTerms(NOAH), TALK)).toEqual([{ start: 35.9, end: 67.6, why: "you asked not to show the notebook" }]);
    expect(unusableSpans(NOTEBOOK, [], TALK)).toEqual([]);
  });
  it("ordinary prompts name nothing to hide, so no usable footage is covered", () => {
    for (const p of ["cut out the ums and pauses", "skip the silences", "I cover three tips, add captions", "replace the background music with something upbeat", "don't use filler words", "make it funny"]) expect(hideTerms(p), p).toEqual([]);
    expect(hideTerms("don't show the part where I look at my notes")).toEqual(["note"]);
    const c = card([{ start: 0, end: 10, label: "looks at camera, talks about notes app", strength: "good" }, { start: 10, end: 20, label: "no notebook visible", why: "notebook out of frame", strength: "good" }]);
    expect(unusableSpans(c, ["notebook"], TALK)).toEqual([]);
  });
  it("a weak moment is covered only while someone talks over it; the analysis's fallback never counts", () => {
    const c = card([{ start: 2, end: 5, label: "lens covered", strength: "weak" }, { start: 5, end: 5.5, label: "blip", strength: "weak" }, { start: 6, end: 9, label: "talking", strength: "good" }]);
    expect(unusableSpans(c, [], TALK)).toEqual([{ start: 1.9, end: 5, why: "the picture there can't be used while you talk" }]);
    expect(unusableSpans(c, [], [])).toEqual([]);
    expect(unusableSpans(card([{ start: 0, end: 67.6, label: "whole clip", strength: "weak" }]), [], TALK)).toEqual([]);
  });
  it("is kept in clip time and played in output time, merged, and nothing of it is shown once covered", () => {
    const spans = new Map([["c1", unusableSpans(NOTEBOOK, hideTerms(NOAH), TALK)]]);
    expect(coversFor(cut(), spans)).toEqual([COVER]);
    expect(coverSpans(cut({ covers: [COVER] }))).toEqual([{ id: "cover-out-1", at: 35.9, end: 60, why: COVER.why }]);
    expect(uncoveredShown(cut(), spans)).toHaveLength(1);
    expect(uncoveredShown(cut({ covers: [COVER] }), spans)).toEqual([]);
  });
  it("follows the footage when the cut is trimmed or moved", () => {
    const moved = cut({ covers: [COVER], segments: [{ id: "s2", clipId: "c1", in: 40, out: 50, role: "body", note: "" }, { id: "s1", clipId: "c1", in: 0, out: 20, role: "opener", note: "" }] as Edl["segments"] });
    expect(coverSpans(moved)).toEqual([{ id: "cover-out-1", at: 0, end: 10, why: COVER.why }]);
  });
  it("the full editor's cut gets the covers and the brand's spelling", () => {
    const out = coverAndSpell(cut({ text: [{ id: "t1", at: 58, end: 60, text: "Comment socia", role: "cta" }] }), [{ id: "c1", card: NOTEBOOK, transcript: { words: TALK } }], NOAH, null);
    expect(out.covers).toEqual([COVER]);
    expect(out.spellings).toEqual(["SOCIA"]);
    expect(out.text[0].text).toBe("Comment SOCIA");
    expect(out.caption).toBe("Try SOCIA today");
    const plain = cut();
    expect(coverAndSpell(plain, [{ id: "c1", card: card([]) }], "tidy it up", null)).toBe(plain);
  });
  it("the finished-video check flags any shown frame of it and covers it, every cut", () => {
    const e = cut({ brief: { asked: NOAH } as never });
    const clips = [{ id: "c1", position: 0, durationSec: 67.6, words: TALK, card: NOTEBOOK }];
    expect(technicalFindings(e, clips).filter((f) => f.id.startsWith("footage-shown")).map((f) => f.text)).toEqual(["Footage you asked not to show plays from 35.9s to 60s"]);
    const r = repairCut(e, clips);
    expect(r.edl.covers).toEqual([COVER]);
    expect(r.left.filter((f) => f.id.startsWith("footage-shown"))).toEqual([]);
    expect(technicalFindings(cut(), clips).filter((f) => f.id.startsWith("footage-shown"))).toEqual([]);
    const weak = [{ id: "c1", position: 0, durationSec: 67.6, words: TALK, card: card([{ start: 10, end: 14, label: "pointed at the floor", strength: "weak" }]) }];
    expect(technicalFindings(cut(), weak).map((x) => x.id)).toContain("footage-shown-1");
    expect(repairCut(cut(), weak).edl.covers).toEqual([expect.objectContaining({ clipId: "c1", start: 9.9, end: 14 })]);
  });
});

describe("the brand's own spelling", () => {
  it("comes from the stored name and from how the person wrote it, never from emphasis", () => {
    expect(brandSpellings(NOAH)).toEqual(["SOCIA"]);
    expect(brandSpellings("I use my iPhone for it", null)).toEqual(["iPhone"]);
    expect(brandSpellings("", "SOCIA")).toEqual(["SOCIA"]);
    expect(brandSpellings("", "Salvo's Pizza")).toEqual([]);
    expect(brandSpellings("PLEASE make it REALLY clean, DON'T add music. FREE shipping, NEW menu", null)).toEqual([]);
    expect(respell("socia is great, Socia!", ["SOCIA"])).toBe("SOCIA is great, SOCIA!");
  });
  it("graphics added after the cut are checked and spelled too", () => {
    const e = cut({ spellings: ["SOCIA"], scenes: [{ id: "x", kind: "line", key: "", atSec: 40, dur: 2, text: "Why Socia" }] as Edl["scenes"] });
    expect(technicalFindings(e, []).map((f) => f.id)).toContain("brand-spelling");
    expect(repairCut(e, []).edl.scenes?.[0].text).toBe("Why SOCIA");
  });
});

describe("kept by the editor's save, bounded", () => {
  it("covers and spellings survive the cut's sanitizer, for clips the cut still has", () => {
    expect(sanitizeCovers([{ clipId: "c1", start: -1, end: 5, why: "x" }, { clipId: "c1", start: 3, end: 3.05 }, { clipId: "gone", start: 1, end: 4 }, "bad"], new Set(["c1"]))).toEqual([{ id: "cover-1", clipId: "c1", start: 0, end: 5, why: "x" }]);
    const clips = [{ id: "c1", position: 0, durationSec: 67.6, words: null, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: false, lumaSamples: null, sceneCuts: null }];
    const r = revalidateEdl({ ...cut(), covers: [COVER], spellings: ["SOCIA", "<b>"] }, clips as never);
    expect(r.edl?.covers).toEqual([COVER]);
    expect(r.edl?.spellings).toEqual(["SOCIA"]);
  });
});

describe("a cover takes in the pause before it, never a word being said (sentinel, 2026-12-13)", () => {
  const moment = card([{ start: 10, end: 14, label: "pointed at the floor", strength: "weak" }]);
  const w = (a: number, b: number) => ({ text: "word", startMs: a * 1000, endMs: b * 1000, confidence: 1 });
  const talk = [w(9, 9.5), ...Array.from({ length: 8 }, (_, i) => w(10.2 + i * 0.45, 10.55 + i * 0.45))];
  it("back to the end of the last word, 1.5 s at most", () => {
    expect(unusableSpans(moment, [], talk)[0].start).toBe(9.5);
  });
  it("a word said across the start, or no words at all: it starts where it was read", () => {
    expect(unusableSpans(moment, [], [w(9.6, 10.3), ...talk.slice(1)])[0].start).toBe(10);
    expect(unusableSpans(card([{ start: 10, end: 14, label: "the notebook", strength: "good" }]), ["notebook"], [])[0].start).toBe(10);
  });
});

describe("what people type when they don't want something seen (STUDIO_CRAFT)", () => {
  it("is read in the ways they say it, on a phone or over two lines", () => {
    for (const p of ["don\u2019t show the dough", "Make it shorter\ndon't show the dough\nadd music", "leave out the dough", "no shots of the dough please", "don't use the dough clip", "make it quick, without the dough", "dont show the dough"])
      expect([p, askedToHide(p)[0]]).toEqual([p, "dough"]);
    expect(askedToHide("don't show the customer's face")).toEqual(["face"]);
  });
  it("and an edit that hides nothing filmed is not", () => {
    for (const p of ["cut out the ums and pauses", "skip the silences", "without captions", "no text, without music or effects", "cut out every pause longer than a second", "take out the boring parts", "don't use filler words", "use every clip",
      "make it shorter without changing the order", "without making it too long", "without losing the story", "skip to the good part", "skip the part where I mess up", "cut out where I look away",
      "don't use the same clip twice", "cut out the first three seconds", "without a hook", "never use slow motion", "don't use black and white", "without any fancy edits", "take out the shaky clips", "don't include a call to action"])
      expect([p, askedToHide(p)]).toEqual([p, []]);
  });
  it("stays hidden until they ask for it", () => {
    expect(hidesAfter(["dough", "desk"], "show the dough again")).toEqual(["desk"]);
    expect(hidesAfter(["dough"], "still don't show the dough")).toEqual(["dough"]);
    expect(hidesAfter(["dough"], "make it faster")).toEqual(["dough"]);
  });
});
