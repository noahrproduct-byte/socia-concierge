import { describe, expect, it } from "vitest";
import { LINE_MIN_SEC, linesClearOfGraphics } from "./captionClear";
import { repairCut, technicalFindings } from "./finishedReview";
import { checkCut } from "./cutCheck";
import { captionsDrawn, clearLines, cardTime, endBeforeCard, graphicTimes, linePlace } from "./lineClear";
import { sceneSpans } from "./scenes";
import type { Edl, TranscriptWord } from "./types";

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
    expect(r.fixed).toContain("“Simpler, faster, more affordable” taken out, because something else was on screen in the same place");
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
    expect(r.fixed).toContain("“Simpler, faster, more affordable” on screen for less time, so nothing sits on top of anything else");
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
    expect(r2.fixed).toContain("“No hours guessing” on screen for less time, so nothing sits on top of anything else");
  });
  it("the shortest piece kept is LINE_MIN_SEC", () => {
    expect(linesClearOfGraphics([{ ...LINE, at: 50.3 - LINE_MIN_SEC }], secs(cut()))).toHaveLength(1);
    expect(linesClearOfGraphics([{ ...LINE, at: 50.3 - LINE_MIN_SEC + 0.1 }], secs(cut()))).toEqual([]);
  });
});

// What the renderer draws of a cut's lines: the same rule on the same places (ClipComposition.tsx `lines`).
const WORDS = Array.from({ length: 60 }, (_, i) => ({ text: `word${i}`, startMs: i * 1000 + 100, endMs: i * 1000 + 600 })) as TranscriptWord[];
const drawnLines = (e: Edl, w: TranscriptWord[]) => linesClearOfGraphics(endBeforeCard(e.text, cardTime(e)), graphicTimes(e, { c1: w }), linePlace(e, captionsDrawn(e, { c1: w })), true);
const L = (id: string, at: number, end: number, over: object = {}) => ({ id, at, end, text: `Line ${id}`, role: "mid" as const, ...over });

describe("the check and the renderer agree: a line the check keeps is drawn, whole (sentinel, PR #615)", () => {
  const cases: [string, Partial<Edl>][] = [
    ["a line and the call to action, no slots: both at the bottom by their presets", { text: [L("a", 10, 14), L("b", 10.5, 14, { role: "cta" })] }],
    ["a line without a slot and one put at the bottom", { text: [L("a", 10, 14), L("b", 12, 14.5, { slot: "bottom" })] }],
    ["live type under captions: every line at the top", { theme: { id: "mograph" } as Edl["theme"], captions: { source: "transcript" } as Edl["captions"], text: [L("a", 1, 4, { role: "opening" }), L("b", 2, 4)] }],
    ["one alone in the middle, the other places taken", { text: [L("a", 10, 14), L("z", 10, 14, { slot: "top" }), L("y", 10, 14, { slot: "bottom" }), L("b", 10, 14, { slot: "middle" })] }],
    ["a line running into the ending card", { text: [L("a", 57, 62)], endCard: { location: "", cta: "Comment SOCIA", site: "" } }],
    ["a line running into a graphic", { scenes: COUNTERS, text: [L("a", 45.05, 52)] }],
  ];
  it.each(cases)("%s", (_, extra) => {
    const e = cut({ scenes: [], ...extra });
    const clips = [{ ...review[0], words: WORDS }];
    const r = repairCut(e, clips);
    const on = drawnLines(r.edl, WORDS);
    expect(on).toHaveLength(r.edl.text.length);
    on.forEach((t, i) => expect(t).toBe(r.edl.text[i]));
    // Nothing goes or moves without the check saying so.
    if (JSON.stringify(r.edl.text) !== JSON.stringify(e.text)) expect(r.fixed.length).toBeGreaterThan(0);
  });
  it("the call to action is moved to a free place, not lost; the line alone in the middle stays", () => {
    expect(repairCut(cut({ scenes: [], ...cases[0][1] }), review).edl.text.map((t) => t.id)).toEqual(["a", "b"]);
    expect(repairCut(cut({ scenes: [], ...cases[3][1] }), review).edl.text.map((t) => t.id)).toContain("b");
  });
  it("the person's own closing line over the ending card is never taken out", () => {
    const e = cut({ scenes: [], text: [L("a", 60.4, 61.9, { text: "Comment SOCIA", role: "cta" })], endCard: { location: "", cta: "Try it today", site: "" } });
    expect(repairCut(e, review).edl.text.map((t) => t.text)).toEqual(["Comment SOCIA"]);
    expect(drawnLines(e, [])).toHaveLength(1);
  });
  it("the check and the renderer use one card time: every start near the end is drawn as it was kept", () => {
    for (let at = 58; at < 61.9; at += 0.05) {
      const e = cut({ scenes: [], text: [L("a", at, 62)], endCard: { location: "", cta: "Try it today", site: "" } });
      const r = repairCut(e, review);
      expect(drawnLines(r.edl, [])).toEqual(r.edl.text);
      expect(r.edl.text, String(at)).toHaveLength(1);
      if (r.edl.text[0].end !== 62) expect(r.fixed.length).toBeGreaterThan(0);
    }
  });
  describe("a line the person asked for is never lost", () => {
    const brief = { prompt: 'Put "Made by hand" on screen', asked: 'Put "Made by hand" on screen', guide: null, reference: null, referenceName: null } as unknown as Edl["brief"];
    const card = (id: string, atSec: number, dur: number) => ({ id, kind: "line", key: "", atSec, dur, text: "Fresh daily" });
    const own = (scenes: object[]) => cut({ brief, scenes: scenes as Edl["scenes"], text: [L("a", 3.2, 5.5, { text: "Made by hand" })] });
    const clear = (e: Edl) => graphicTimes(e, { c1: [] }).every((g) => e.text.every((t) => t.end <= g.at + 0.001 || t.at >= g.end - 0.001));
    it("under a graphic, it moves to the nearest free moment and the note says so", () => {
      const r = clearLines(own([card("g1", 3, 3)]), { c1: [] });
      expect(r.edl.text[0]).toMatchObject({ at: 0.7, end: 3, text: "Made by hand" }); // its whole 2.3 s, just before the graphic
      expect(r.edl.scenes).toHaveLength(1);
      expect(clear(r.edl)).toBe(true);
      expect(r.note).toContain("which you asked for, moved to when nothing else is on screen");
    });
    const two = (text: Edl["text"], scenes: object[] = []) => cut({ brief: { ...brief, prompt: 'Keep "Made by hand" on screen the whole time and show "Order today" near the end', asked: 'Keep "Made by hand" on screen the whole time and show "Order today" near the end' } as Edl["brief"], scenes: scenes as Edl["scenes"], text });
    const apart = (e: Edl) => e.text.every((a, i) => e.text.every((b, j) => i === j || a.end <= b.at + 0.001 || b.end <= a.at + 0.001 || linePlace(e, false)(a) !== linePlace(e, false)(b)));
    it.each([["no graphics", []], ["a graphic the whole way", Array.from({ length: 16 }, (_, i) => card(`g${i}`, i * 4, 4))]] as [string, object[]][])("two of the person's lines in one place, %s: both stay, each in its own place", (_, scenes) => {
      const r = clearLines(two([L("a", 0, 62, { text: "Made by hand", slot: "bottom" }), L("b", 50, 54, { text: "Order today", slot: "bottom", role: "cta" })], scenes), { c1: [] });
      expect(r.edl.text.map((t) => t.text).sort()).toEqual(["Made by hand", "Order today"]);
      expect(apart(r.edl)).toBe(true);
      expect(clear(r.edl)).toBe(true);
      expect(r.note).not.toContain("“Order today” taken out");
      expect(drawnLines(r.edl, [])).toHaveLength(2);
    });
    it("over many random cuts, no line the person asked for is lost, by the check or the renderer", () => {
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let n = 0; n < 1500; n++) {
        const at = rnd() * 55, at2 = rnd() * 55, slots = ["top", "middle", "bottom"] as const;
        const slot = () => slots[Math.floor(rnd() * 3)];
        const e = two([L("a", at, at + 1 + rnd() * 20, { text: "Made by hand", slot: slot() }), L("b", at2, at2 + 1 + rnd() * 5, { text: "Order today", slot: slot() }), L("c", rnd() * 55, 60, { slot: slot() })],
          Array.from({ length: Math.floor(rnd() * 16) }, (_, i) => card(`g${i}`, rnd() * 58, 1 + rnd() * 4)));
        const r = clearLines(e, { c1: [] });
        const mine = (l: { text: string }[]) => l.map((t) => t.text).filter((t) => !t.startsWith("Line")).sort();
        expect(mine(r.edl.text), String(n)).toEqual(["Made by hand", "Order today"]);
        expect(mine(drawnLines(r.edl, [])), String(n)).toEqual(["Made by hand", "Order today"]);
      }
    });
    it("a line shortened to fit its look is still the person's", () => {
      const long = { prompt: 'Show "Made by hand every single morning" on screen', asked: 'Show "Made by hand every single morning" on screen' };
      const e = cut({ brief: { ...brief, ...long } as Edl["brief"], scenes: [card("g1", 3, 3)] as Edl["scenes"], text: [L("a", 3.2, 5.5, { text: "Made by hand every", shortened: true })] });
      expect(clearLines(e, { c1: [] }).edl.text).toHaveLength(1);
    });
    it("with no free moment in the video, the graphic gives way", () => {
      const e = own(Array.from({ length: 16 }, (_, i) => card(`g${i}`, i * 4, 4)));
      const r = clearLines(e, { c1: [] });
      expect(r.edl.text[0].text).toBe("Made by hand");
      expect(clear(r.edl)).toBe(true);
      expect(r.edl.scenes!.length).toBeLessThan(16);
      expect(r.note).toContain("to make room for “Made by hand”, which you asked for");
    });
  });
  it("no frame holds both a shortened line and the graphic after it", () => {
    for (let at = 40; at < 49; at += 0.01) {
      const e = cut({ text: [L("a", at, 53)] });
      const [t] = clearLines(e, { c1: [] }).edl.text;
      if (t) expect(Math.round(t.end * 30), String(at)).toBeLessThanOrEqual(Math.round(50.3 * 30));
    }
  });
  it("an effect that cannot be drawn over a sped shot takes no line away", () => {
    const fx = [{ id: "g1", kind: "effect" as const, fx: "name" as const, key: "", atSec: 10, dur: 3, text: "Noah" }];
    const seg = { id: "s1", clipId: "c1", in: 0, out: 62, role: "body", note: "" };
    const line = L("a", 10, 13);
    expect(clearLines(cut({ text: [line], scenes: fx as Edl["scenes"] }), { c1: [] }).edl.text).toEqual([]);
    expect(clearLines(cut({ text: [line], scenes: fx as Edl["scenes"], segments: [{ ...seg, motion: { speed: { rate: 1.5, rampSec: 0 } } }] as unknown as Edl["segments"] }), { c1: [] }).note).toBeNull();
  });
  it("a line the person puts under a graphic later: the editor's card says it is hidden", () => {
    const f = checkCut(cut(), [{ id: "c1", position: 0, durationSec: 62, hasSpeech: false, words: [] }] as never).findings;
    expect(f.map((x) => x.detail).join()).toContain("hidden while the graphic is up");
  });
});
