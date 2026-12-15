import { describe, expect, it } from "vitest";
import { LINE_MIN_SEC, linesClearOfGraphics } from "./captionClear";
import { repairCut, technicalFindings } from "./finishedReview";
import { sceneSpans } from "./scenes";
import type { Edl } from "./types";

// The founder ad after PR #612 (QuickEdit export, project 9553bb9e, 2026-12-14): the title line "Simpler, faster,
// more affordable" from 49.5 s, and two counters under it from about 50.3 s to 53.5 s. All three drawn at once.
const LINE = { id: "t1", at: 49.5, end: 53.5, text: "Simpler, faster, more affordable", role: "mid" as const };
const COUNTERS = [
  { id: "g7", kind: "counter" as const, key: "", atSec: 50.3, dur: 1.5, text: "100", label: "first people to sign up" },
  { id: "g8", kind: "counter" as const, key: "", atSec: 51.8, dur: 1.7, text: "25%", label: "off first month" },
];
const cut = (extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 55, max: 65 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 62, role: "body", note: "" }], text: [LINE], scenes: COUNTERS, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra }) as Edl;
const review = [{ id: "c1", position: 0, durationSec: 62, words: [] }];
const secs = (e: Edl) => sceneSpans(e, { c1: [] }, e.fps).map((sp) => ({ at: sp.from / e.fps, end: (sp.from + sp.durationInFrames) / e.fps }));
const together = (e: Edl) => e.text.some((t) => secs(e).some((g) => g.at < t.end - 0.05 && g.end > t.at + 0.05));

describe("a title line is never drawn on top of a graphic (founder ad after PR #612, 2026-12-14)", () => {
  it("this build's case: both counters are drawn, and the line under them is on screen at the same time", () => {
    const e = cut();
    expect(secs(e)).toHaveLength(2);
    expect(together(e)).toBe(true);
  });
  it("the counters stay and the line goes: the 0.8 s before the first counter is too short to read", () => {
    expect(linesClearOfGraphics([LINE], secs(cut()))).toEqual([]);
    const r = repairCut(cut(), review);
    expect(r.edl.text).toEqual([]);
    expect(r.edl.scenes).toEqual(COUNTERS);
    expect(together(r.edl)).toBe(false);
    expect(r.fixed).toContain("1 text line that sat on top of a graphic or another line taken out");
    expect(technicalFindings(cut(), review).map((f) => f.id)).toContain("text-over-graphic-t1");
    expect(technicalFindings(r.edl, review).map((f) => f.id).filter((x) => x.startsWith("text-over-graphic"))).toEqual([]);
  });
  it("a line with time of its own keeps the longest stretch no graphic is on", () => {
    const early = { ...LINE, at: 47 };
    const [kept] = linesClearOfGraphics([early], secs(cut()));
    expect(kept).toMatchObject({ at: 47, text: LINE.text });
    expect(kept.end).toBeCloseTo(50.3, 2);
    const r = repairCut(cut({ text: [early] }), review);
    expect(r.edl.text).toHaveLength(1);
    expect(r.edl.text[0].end).toBeLessThanOrEqual(50.3);
    expect(together(r.edl)).toBe(false);
    expect(r.fixed).toContain("1 text line shortened so it is never on top of a graphic or another line");
  });
  it("lines clear of every graphic, and empty lines, are left exactly as they are", () => {
    const apart = [{ ...LINE, at: 40, end: 44 }, { ...LINE, id: "t2", at: 53.6, end: 56 }, { ...LINE, id: "t3", text: " ", at: 50, end: 52 }];
    expect(linesClearOfGraphics(apart, secs(cut()))).toEqual(apart);
    expect(technicalFindings(cut({ text: apart }), review).map((f) => f.id).filter((x) => x.startsWith("text-over-graphic"))).toEqual([]);
  });
  it("two lines in one place (the editor's pacing card on the same build): the later one starts when the first has gone", () => {
    const a = { ...LINE, id: "a", text: "No complicated editing", at: 39.6, end: 41.1 };
    const b = { ...LINE, id: "b", text: "No hours guessing", at: 40.5, end: 43.5 };
    const one = () => "top";
    expect(linesClearOfGraphics([a, b], [], one)).toEqual([a, { ...b, at: 41.1 }]);
    // Given in either order, the one that came on first stays whole.
    expect(linesClearOfGraphics([b, a], [], one)).toEqual([{ ...b, at: 41.1 }, a]);
    // Windows 0.1 s apart, as in the export: each line's exit is drawn inside its own time, so both stay as they are.
    const c = { ...b, at: 41.2 };
    expect(linesClearOfGraphics([a, c], [], one)).toEqual([a, c]);
    // In different places they may share a moment (the check moves one line to a free place for that).
    expect(linesClearOfGraphics([a, b], [], (t) => (t.id === "a" ? "top" : "bottom"))).toEqual([a, b]);
    // The check, on a cut with both lines in one place: the second goes to a free place, as before; with every place
    // taken it starts when the first has gone.
    const r = repairCut(cut({ scenes: [], text: [{ ...a, slot: "top" }, { ...b, slot: "top" }] }), review);
    expect(r.edl.text.map((t) => [t.at, t.end, t.slot])).toEqual([[39.6, 41.1, "top"], [40.5, 43.5, "middle"]]);
    const full = [{ ...a, slot: "top" as const }, { ...a, id: "m", at: 39, end: 44, slot: "middle" as const }, { ...a, id: "z", at: 39, end: 44, slot: "bottom" as const }, { ...b, slot: "top" as const }];
    const r2 = repairCut(cut({ scenes: [], text: full }), review);
    expect(r2.edl.text.find((t) => t.id === "b")).toMatchObject({ at: 41.1, end: 43.5, slot: "top" });
    expect(r2.fixed).toContain("1 text line shortened so it is never on top of a graphic or another line");
  });
  it("the shortest piece kept is LINE_MIN_SEC", () => {
    expect(linesClearOfGraphics([{ ...LINE, at: 50.3 - LINE_MIN_SEC }], secs(cut()))).toHaveLength(1);
    expect(linesClearOfGraphics([{ ...LINE, at: 50.3 - LINE_MIN_SEC + 0.1 }], secs(cut()))).toEqual([]);
  });
});
