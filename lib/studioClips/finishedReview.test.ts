import { describe, expect, it } from "vitest";
import { creativeTips, improvementsMade, repairCut, reviewCut, technicalFindings, type ReviewClip } from "./finishedReview";
import { addClip, ensureLayer } from "./audioMix";
import type { ClipCard, ClipMoment, Edl, EdlSegment, EdlText } from "./types";

const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const edl = (segments: EdlSegment[], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 8, max: 30 }, segments, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra }) as Edl;
const line = (id: string, at: number, end: number, extra: Partial<EdlText> = {}): EdlText => ({ id, at, end, text: "Hot from the oven", role: "mid", ...extra });
/** Clear speech over the whole clip, one word a second. */
const talking = (sec: number) => Array.from({ length: sec }, (_, i) => ({ text: `word${i}`, startMs: i * 1000, endMs: i * 1000 + 800, confidence: 0.95 }));
const moment = (start: number, end: number, strength: ClipMoment["strength"], label = "the cheese pull"): ClipMoment => ({ start, end, label, strength, why: "" });
const card = (over: Partial<ClipCard> = {}): ClipCard => ({ subject: "the pizza", setting: "", action: "", people: "one", moments: [], speech: { present: false, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: false, model: "test", createdAt: "2026-12-12", ...over });
const clip = (id: string, position: number, over: Partial<ReviewClip> = {}): ReviewClip => ({ id, position, durationSec: 10, words: null, ...over });

describe("finished review: the checks", () => {
  it("a clean cut has nothing to report and nothing to repair", () => {
    const e = edl([seg("s1", "a", 0, 5)], { text: [line("t1", 0.5, 3)] });
    expect(technicalFindings(e, [clip("a", 1)])).toEqual([]);
    expect(repairCut(e, [clip("a", 1)])).toEqual({ edl: e, fixed: [], left: [] });
  });

  it("captions with no one talking are turned off; captions over real speech stay", () => {
    const silent = edl([seg("s1", "a", 0, 5)], { captions: { source: "transcript" } });
    // Words never read (null) are unknown: nothing is said or changed.
    expect(technicalFindings(silent, [clip("a", 1)])).toEqual([]);
    const r = repairCut(silent, [clip("a", 1, { words: [] })]);
    expect(r.edl.captions).toBeNull();
    expect(r.fixed).toEqual(["captions off: no one talks in this video"]);
    expect(r.left).toEqual([]);
    expect(technicalFindings(silent, [clip("a", 1, { words: talking(5) })])).toEqual([]);
  });

  it("a line that starts after the end is brought back inside the video", () => {
    const e = edl([seg("s1", "a", 0, 4)], { text: [line("t1", 5, 7)] });
    const r = repairCut(e, [clip("a", 1)]);
    expect(r.edl.text[0]).toMatchObject({ at: 3.4, end: 4 });
    expect(r.left).toEqual([]);
  });

  it("a line past the end, a line too brief to read and two lines on top of each other are each fixed in place", () => {
    const e = edl([seg("s1", "a", 0, 6)], { text: [line("t1", 5, 9), line("t2", 1, 1.3), line("t3", 1, 4, { role: "opening" }), line("t4", 2, 4, { role: "opening" })] });
    const found = technicalFindings(e, [clip("a", 1)]).map((f) => f.id);
    expect(found).toEqual(expect.arrayContaining(["text-late-t1", "text-short-t2", "text-overlap-t3-t4"]));
    const r = repairCut(e, [clip("a", 1)]);
    const byId = Object.fromEntries(r.edl.text.map((t) => [t.id, t]));
    expect(byId.t1.end).toBe(6);
    expect(byId.t2.end - byId.t2.at).toBeGreaterThanOrEqual(1.2 - 1e-9);
    expect(byId.t4.slot).not.toBe("top");
    expect(byId.t3).toEqual(e.text[2]);
    expect(r.left).toEqual([]);
    // The notes read as one sentence: lower case after "fixed:".
    for (const f of r.fixed) expect(f[0]).toBe(f[0].toLowerCase());
  });

  it("loud music over a talking cut is lowered under the voice, and only then", () => {
    const soundtrack = { trackId: "t", name: "Song", musicVolume: 0.8, duck: false } as unknown as Edl["soundtrack"];
    const e = edl([seg("s1", "a", 0, 8)], { soundtrack });
    expect(technicalFindings(e, [clip("a", 1)])).toEqual([]);
    const r = repairCut(e, [clip("a", 1, { words: talking(8) })]);
    expect(r.edl.soundtrack?.duck).toBe(true);
    expect(r.edl.soundtrack?.musicVolume).toBe(0.8);
  });

  it("the same sound twice in a row is played once; a loud effect over talking is turned down", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    let mix = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 1, volume: 0.6 }, 10).mix;
    mix = addClip(mix, { layer: layer!.id, src: { kind: "sfx", id: "pop" }, at: 1.1, volume: 0.6 }, 10).mix;
    mix = addClip(mix, { layer: layer!.id, src: { kind: "sfx", id: "boom" }, at: 4, volume: 1, by: "socia" }, 10).mix;
    mix = addClip(mix, { layer: layer!.id, src: { kind: "sfx", id: "hit" }, at: 6, volume: 1 }, 10).mix;
    const e = edl([seg("s1", "a", 0, 8)], { audioMix: mix });
    const r = repairCut(e, [clip("a", 1, { words: talking(8) })]);
    expect(r.edl.audioMix!.clips.filter((c) => c.src.kind === "sfx" && c.src.id === "pop")).toHaveLength(1);
    expect(r.edl.audioMix!.clips.find((c) => c.src.kind === "sfx" && c.src.id === "boom")!.volume).toBe(0.45);
    // The person's own loud effect keeps its level; the check still says it.
    expect(r.edl.audioMix!.clips.find((c) => c.src.kind === "sfx" && c.src.id === "hit")!.volume).toBe(1);
    expect(r.left.map((f) => f.id)).toEqual([expect.stringMatching(/^sfx-over-speech-/)]);
    // The segments and text are left exactly as they were.
    expect(r.edl.segments).toBe(e.segments);
  });

  it("a line with no free place and no time of its own is taken out, never left on top of another (2026-12-14)", () => {
    // Three lines at once fill every slot; a fourth overlapping line has nowhere to go. Until 2026-12-14 it stayed,
    // drawn on top of the third; now no two lines are drawn in one place at once (captionClear.ts linesClearOfGraphics).
    const e = edl([seg("s1", "a", 0, 6)], { text: [line("t1", 1, 4, { slot: "top" }), line("t2", 1, 4, { slot: "middle" }), line("t3", 1, 4, { slot: "bottom" }), line("t4", 1, 4, { slot: "bottom" })] });
    const r = repairCut(e, [clip("a", 1)]);
    expect(r.edl.text.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    expect(r.fixed.join()).toContain("taken out, because something else was on screen in the same place");
    expect(r.left.map((f) => f.id).filter((x) => x.startsWith("text-"))).toEqual([]);
  });
});

describe("finished review: the creative tips", () => {
  it("a dark clip gets a tip with how to film it; the claim that SOCIA brightened it needs a real grade", () => {
    const e = edl([seg("s1", "a", 0, 5)]);
    const [tip] = creativeTips(e, [clip("a", 1, { card: card({ quality: { visual: "dark", audio: "ok", notes: [] } }) })]);
    expect(tip).toMatchObject({ kind: "light", level: "recommended", clipId: "a", at: 0 });
    expect(tip.text).not.toMatch(/SOCIA brightened/);
    expect(tip.filming).toMatch(/window/);
    // No Tell SOCIA ask: the editor has no way to brighten a clip by request.
    expect(tip.ask).toBeUndefined();
    const graded = edl([seg("s1", "a", 0, 5)], { finish: { look: "auto", grades: { a: { reasons: ["dark"], before: { luma: 0.2 }, after: { luma: 0.35 } } }, sounds: {} } as unknown as Edl["finish"] });
    const castOnly = edl([seg("s1", "a", 0, 5)], { finish: { look: "auto", grades: { a: { reasons: ["cool (blue) cast reduced"], before: { luma: 0.2 }, after: { luma: 0.2 } } }, sounds: {} } as unknown as Edl["finish"] });
    expect(creativeTips(castOnly, [clip("a", 1, { card: card({ quality: { visual: "dark", audio: "ok", notes: [] } }) })])[0].text).not.toMatch(/brightened/);
    expect(creativeTips(graded, [clip("a", 1, { card: card({ quality: { visual: "dark", audio: "ok", notes: [] } }) })])[0].text).toMatch(/SOCIA brightened it where it could/);
  });

  it("noise is only mentioned for a clip where someone talks, and 'reduced it' only when clean sound is on", () => {
    const noisy = card({ quality: { visual: "ok", audio: "noisy", notes: [] } });
    expect(creativeTips(edl([seg("s1", "a", 0, 5)]), [clip("a", 1, { card: noisy })]).filter((t) => t.kind === "sound")).toEqual([]);
    const off = creativeTips(edl([seg("s1", "a", 0, 5)]), [clip("a", 1, { card: noisy, words: talking(5) })]);
    expect(off[0].text).not.toMatch(/reduced/);
    expect(off[0].ask).toMatch(/background noise/);
    const on = creativeTips(edl([seg("s1", "a", 0, 5)], { cleanSound: true } as Partial<Edl>), [clip("a", 1, { card: noisy, words: talking(5) })]);
    expect(on[0].text).toMatch(/SOCIA reduced it where it could/);
  });

  it("an unused strong opener is suggested; a cut that already opens strong gets no opening tip", () => {
    const weakFirst = clip("a", 0, { card: card({ moments: [moment(0, 3, "weak", "setup")] }) });
    const opener = clip("b", 1, { card: card({ openerCandidate: true, moments: [moment(6, 8, "strong")] }) });
    const tips = creativeTips(edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 3)]), [weakFirst, opener]);
    const open = tips.find((t) => t.kind === "opening")!;
    expect(open.text).toBe("Clip 2 at 6 to 8s (the cheese pull) could make a stronger opening than the current first shot.");
    expect(open.ask).toMatch(/^Open the video on Clip 2/);
    const strongFirst = clip("a", 0, { card: card({ moments: [moment(0, 3, "strong")] }) });
    expect(creativeTips(edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 3)]), [strongFirst, opener]).some((t) => t.kind === "opening")).toBe(false);
  });

  it("a weak ending is flagged only without an end card or a payoff shot", () => {
    const flat = clip("a", 1, { card: card({ moments: [moment(0, 2, "weak")] }) });
    expect(creativeTips(edl([seg("s1", "a", 0, 3)]), [flat]).some((t) => t.kind === "ending")).toBe(true);
    expect(creativeTips(edl([seg("s1", "a", 0, 3, { purpose: "payoff" } as Partial<EdlSegment>)]), [flat]).some((t) => t.kind === "ending")).toBe(false);
    expect(creativeTips(edl([seg("s1", "a", 0, 3)], { endCard: { location: "", cta: "Order now", site: "" } }), [flat]).some((t) => t.kind === "ending")).toBe(false);
  });

  it("no card, no tips: nothing is said about footage SOCIA never looked at", () => {
    expect(creativeTips(edl([seg("s1", "a", 0, 3)]), [clip("a", 1)])).toEqual([]);
  });

  it("dismissed tips stay dismissed", () => {
    const e = edl([seg("s1", "a", 0, 5)], { reviewDismissed: ["light-a"] });
    expect(reviewCut(e, [clip("a", 1, { card: card({ quality: { visual: "dark", audio: "ok", notes: [] } }) })]).tips.map((t) => t.id)).toEqual(["ending-a"]);
  });
});

describe("finished review: what SOCIA did", () => {
  it("says only what the cut really holds", () => {
    expect(improvementsMade(edl([seg("s1", "a", 0, 5)]), [clip("a", 1)])).toEqual([]);
    const made = improvementsMade(edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 3, { motion: { speed: { rate: 1.5 } } } as Partial<EdlSegment>)]), [clip("a", 1), clip("b", 2), clip("c", 3)]);
    expect(made).toEqual(["picked 2 of the 3 clips you gave", "sped up one shot"]);
    // Clean sound is only claimed where someone talks.
    expect(improvementsMade(edl([seg("s1", "a", 0, 5)], { cleanSound: true } as Partial<Edl>), [clip("a", 1)])).toEqual([]);
  });
});
