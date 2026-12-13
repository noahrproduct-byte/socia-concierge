// Noah's one-clip test (2026-12-12): a talking clip, the camera on a notebook for its second half, and a prompt asking
// for an ad with graphics over the voice there. The free word cut showed the notebook for 30 s and spelled the brand
// "Socia". These pin the routing, the covers and the spelling.
import { describe, expect, it } from "vitest";
import { brandSpellings, coverAndSpell, coversFor, editorAsks, hideTerms, respell, sanitizeCovers, uncoveredShown, unusableSpans } from "./oneClip";
import { repairCut, technicalFindings } from "./finishedReview";
import { revalidateEdl } from "./edl";
import type { ClipCard, Edl } from "./types";

const NOAH = "Make a 60 second ad for my app SOCIA from this clip. I'm talking to local business owners about why they should use it. Keep everything I say. Halfway through the camera points at my notebook, so don't show that part, use animated text and graphics over my voice instead. Clean black and white look, bold captions, modern motion graphics like a tech ad. End on the 25% off offer and telling people to comment SOCIA.";

const card = (moments: Partial<ClipCard["moments"][number]>[]): ClipCard => ({ subject: "a founder talking", setting: "desk", action: "talking", people: "one", moments: moments.map((m) => ({ start: 0, end: 1, label: "", strength: "good", why: "", ...m })) as ClipCard["moments"], speech: { present: true, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: true, model: "t", createdAt: "2026-12-12" });
const NOTEBOOK = card([{ start: 0, end: 36, label: "founder talks to camera", strength: "strong" }, { start: 36, end: 67.6, label: "camera points down at a notebook and pen", why: "dark desk footage", strength: "good" }]);
const cut = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 70 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 30, role: "opener", note: "" }, { id: "s2", clipId: "c1", in: 30, out: 60, role: "body", note: "" }], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "Try Socia today", notes: [], ...extra }) as Edl;

describe("one clip: which prompts the free word cut can carry out", () => {
  it("Noah's prompt goes to the full editor, for graphics, a length, a look, hiding part of the picture and an ending", () => {
    expect(editorAsks(NOAH)).toEqual(["graphics or animation", "a length", "a look", "hiding or replacing part of the picture", "an ending or a call to action"]);
  });
  it("a graphics or a don't-show prompt alone is enough", () => {
    expect(editorAsks("add some animated text")).toEqual(["graphics or animation"]);
    expect(editorAsks("don't show the part where I look at my phone")).toEqual(["hiding or replacing part of the picture"]);
  });
  it("a plain or empty prompt keeps the free word cut", () => {
    for (const p of ["", "   ", null, "Tidy this up and add captions", "cut the ums and pauses", "make a reel of this clip", "bold captions please", "Remove my mistakes and dead air."]) expect(editorAsks(p), String(p)).toEqual([]);
  });
  it("any other prompt is carried out by the full editor (Noah: it should do whatever the prompt tells it to do)", () => {
    for (const p of ["make it funny", "start with the part where I mention prices", "Talk to local business owners", "zoom in when I laugh"]) expect(editorAsks(p), p).toEqual(["what your prompt describes"]);
  });
});

describe("footage that must not be seen", () => {
  it("what the prompt says not to show is matched against what SOCIA saw in each moment", () => {
    expect(hideTerms(NOAH)).toContain("notebook");
    expect(unusableSpans(NOTEBOOK, hideTerms(NOAH))).toEqual([{ start: 36, end: 67.6, why: "you asked not to show notebook" }]);
    expect(unusableSpans(NOTEBOOK, [])).toEqual([]);
  });
  it("a moment nobody can use is ruled out whatever the prompt says; a usable one isn't", () => {
    const c = card([{ start: 2, end: 5, label: "lens covered", strength: "weak" }, { start: 5, end: 5.5, label: "blip", strength: "weak" }, { start: 6, end: 9, label: "talking", strength: "good" }]);
    expect(unusableSpans(c, [])).toEqual([{ start: 2, end: 5, why: "the picture there can't be used" }]);
  });
  it("is covered in output time, merged, and nothing of it is shown once covered", () => {
    const spans = new Map([["c1", unusableSpans(NOTEBOOK, hideTerms(NOAH))]]);
    const covers = coversFor(cut(), spans);
    expect(covers).toEqual([{ id: "cover-1", at: 36, end: 60, why: "you asked not to show notebook" }]);
    expect(uncoveredShown(cut(), spans)).toHaveLength(1);
    expect(uncoveredShown(cut({ covers }), spans)).toEqual([]);
  });
  it("the full editor's cut gets the covers and the brand's spelling", () => {
    const out = coverAndSpell(cut({ text: [{ id: "t1", at: 58, end: 60, text: "Comment socia", role: "cta" }] }), [{ id: "c1", card: NOTEBOOK }], NOAH, null);
    expect(out.covers?.[0]).toMatchObject({ at: 36, end: 60 });
    expect(out.spellings).toEqual(["SOCIA"]);
    expect(out.text[0].text).toBe("Comment SOCIA");
    expect(out.caption).toBe("Try SOCIA today");
    const plain = cut();
    expect(coverAndSpell(plain, [{ id: "c1", card: card([]) }], "tidy it up", null)).toBe(plain);
  });
  it("the finished-video check flags any shown frame of it and covers it, every cut", () => {
    const e = cut({ brief: { asked: NOAH } as never });
    const clips = [{ id: "c1", position: 0, durationSec: 67.6, words: [], card: NOTEBOOK }];
    const asked = technicalFindings(e, clips).filter((f) => f.id.startsWith("footage-shown"));
    expect(asked.map((f) => f.text)).toEqual(["Footage you asked not to show plays from 36s to 60s"]);
    const r = repairCut(e, clips);
    expect(r.edl.covers?.length).toBe(1);
    expect(r.left.filter((f) => f.id.startsWith("footage-shown"))).toEqual([]);
    // Without the request stored, a usable moment is not ruled out.
    expect(technicalFindings(cut(), clips).filter((f) => f.id.startsWith("footage-shown"))).toEqual([]);
    const weak = card([{ start: 10, end: 14, label: "pointed at the floor", strength: "weak" }]);
    const f = technicalFindings(cut(), [{ id: "c1", position: 0, durationSec: 67.6, words: [], card: weak }]);
    expect(f.map((x) => x.id)).toContain("footage-shown-1");
    expect(repairCut(cut(), [{ id: "c1", position: 0, durationSec: 67.6, words: [], card: weak }]).edl.covers).toEqual([expect.objectContaining({ at: 10, end: 14 })]);
  });
});

describe("the brand's own spelling", () => {
  it("comes from the stored name and from how the person wrote it", () => {
    expect(brandSpellings(NOAH)).toEqual(["SOCIA"]);
    expect(brandSpellings("I use my iPhone for it", null)).toEqual(["iPhone"]);
    expect(brandSpellings("", "SOCIA")).toEqual(["SOCIA"]);
    expect(brandSpellings("", "Salvo's Pizza")).toEqual([]);
    expect(respell("socia is great, Socia!", ["SOCIA"])).toBe("SOCIA is great, SOCIA!");
  });
  it("graphics added after the cut are checked and spelled too", () => {
    const e = cut({ spellings: ["SOCIA"], scenes: [{ id: "x", kind: "line", key: "", atSec: 40, dur: 2, text: "Why Socia" }] as Edl["scenes"] });
    expect(technicalFindings(e, []).map((f) => f.id)).toContain("brand-spelling");
    expect(repairCut(e, []).edl.scenes?.[0].text).toBe("Why SOCIA");
  });
});

describe("kept by the editor's save, bounded", () => {
  it("covers and spellings survive the cut's sanitizer", () => {
    expect(sanitizeCovers([{ at: -1, end: 5, why: "x" }, { at: 3, end: 3.05 }, "bad"], 4)).toEqual([{ id: "cover-1", at: 0, end: 4, why: "x" }]);
    const clips = [{ id: "c1", position: 0, durationSec: 67.6, words: null, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: false, lumaSamples: null, sceneCuts: null }];
    const r = revalidateEdl({ ...cut(), covers: [{ id: "cover-1", at: 36, end: 60, why: "w" }], spellings: ["SOCIA", "<b>"] }, clips as never);
    expect(r.edl?.covers).toEqual([{ id: "cover-1", at: 36, end: 60, why: "w" }]);
    expect(r.edl?.spellings).toEqual(["SOCIA"]);
  });
});
