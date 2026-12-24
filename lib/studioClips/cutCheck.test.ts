import { describe, expect, it } from "vitest";
import { checkCut, endOpeningWithShot, fitTextToShots, losesWords, repairCut, sentenceEnd, settleCut, voiceNotes } from "./cutCheck";
import { revalidateEdl, type ClipForEdl } from "./edl";
import type { Edl } from "./types";

const w = (text: string, a: number, b: number) => ({ text, startMs: a * 1000, endMs: b * 1000, confidence: 1 });
const clip = (id: string, position: number, more: Partial<ClipForEdl> = {}): ClipForEdl => ({
  id, position, durationSec: 30, words: null, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: false, ...more,
});
const seg = (id: string, clipId: string, a: number, b: number, more: Partial<Edl["segments"][number]> = {}) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "", ...more });
const edl = (segments: Edl["segments"], over: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 10, max: 30 }, segments, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...over,
});

// A speaker: two sentences, the first running from 1 s to 4.4 s.
const speaker = clip("t", 2, { hasSpeech: true, words: [w("Most", 1, 1.3), w("Reels", 1.3, 1.7), w("lose", 1.7, 2), w("people", 2, 2.5), w("in", 2.5, 2.6), w("the", 2.6, 2.7), w("first", 2.7, 3.1), w("two", 3.1, 3.4), w("seconds.", 3.4, 4.4), w("Here's", 5.5, 5.8), w("why.", 5.8, 6.2)] });
const pizza = clip("p", 1, { lumaSamples: [{ t: 0, luma: 0.01 }, { t: 1.5, luma: 0.4 }, { t: 3, luma: 0.42 }] });

describe("the cut check", () => {
  it("finds the stutter from Noah's 'worst video': one take cut into slivers", () => {
    const r = checkCut(edl([seg("s1", "p", 2, 4.5), seg("s2", "p", 4.7, 6.1, { transition: "fade" }), seg("s3", "p", 19.8, 25, { transition: "fade" })]), [pizza]);
    // The dissolve across that 0.2 s skip also doubles the picture.
    expect(r.findings.map((f) => f.id)).toEqual(["stutter", "ghost"]);
    expect(r.findings[0].detail).toMatch(/skips only 0\.2 s/);
  });
  it("finds the same moment shown twice, a black frame and a shot too short to see", () => {
    const r = checkCut(edl([seg("s1", "p", 0, 2), seg("s2", "t", 0, 0.4), seg("s3", "p", 1.2, 4)]), [pizza, speaker]);
    expect(r.findings.map((f) => f.id).sort()).toEqual(["black", "repeat", "short"]);
  });
  it("finds a shot that ends mid-sentence and a dissolve over speech", () => {
    const r = checkCut(edl([seg("s1", "t", 1, 2.55), seg("s2", "p", 5, 8, { transition: "fade" })]), [pizza, speaker]);
    const ids = r.findings.map((f) => f.id);
    expect(ids).toContain("sentence");
    expect(ids).toContain("voice");
    expect(sentenceEnd(speaker, { in: 1, out: 2.55 })).toBe(4.52);
    // Ending at the full stop, or at a long pause, is fine.
    expect(sentenceEnd(speaker, { in: 1, out: 4.5 })).toBeNull();
    expect(sentenceEnd(clip("x", 3, { words: [w("no", 0, 0.2), w("punctuation", 0.3, 0.8), w("here", 0.9, 1.1)] }), { in: 0, out: 0.85 })).toBeNull();
  });
  it("finds two lines on top of each other", () => {
    const r = checkCut(edl([seg("s1", "p", 1.5, 6)], { text: [{ id: "t1", at: 0, end: 3, text: "when it comes out", role: "mid" }, { id: "t2", at: 2, end: 4, text: "like this", role: "mid" }] }), [pizza]);
    expect(r.findings.map((f) => f.id)).toEqual(["text"]);
  });
  it("says what it checked when the cut is clean, naming only checks it could run", () => {
    const r = checkCut(edl([seg("s1", "p", 1.5, 4), seg("s2", "p", 10, 13, { transition: "fade" })]), [pizza]);
    expect(r.findings).toEqual([]);
    expect(r.line).toBe("Checked: no shot stutters, no skip inside a moving shot, nothing plays twice, every shot is long enough to see, no dissolve doubles the picture, no black frames.");
  });
  it("finds a dissolve that joins a shot to itself a moment later (Noah's pizza cut, 2026-11-11)", () => {
    const r = checkCut(edl([seg("s1", "p", 6.2, 8.7), seg("s2", "p", 9.7, 11.7, { transition: "fade" }), seg("s3", "p", 15.4, 17, { transition: "fade" })]), [pizza]);
    // It also skips a second inside one moving shot (2026-11-12): both are found.
    expect(r.findings.map((f) => [f.id, f.segmentId])).toEqual([["jump", "s2"], ["ghost", "s2"]]);
    expect(r.findings[1].detail).toMatch(/same picture shows twice/);
  });
  it("finds text SOCIA had to shorten, text too long for its look, and an opening line that spills onto the next shot", () => {
    const shots = [seg("s1", "p", 1.5, 3.9), seg("s2", "p", 10, 13)];
    const found = (text: Edl["text"]) => checkCut(edl(shots, { text }), [pizza]).findings.map((f) => f.detail);
    expect(found([{ id: "t1", at: 0, end: 2.2, text: "when the pizza comes out looking", role: "opening", presetId: "caption_bar", slot: "top", shortened: true }])[0]).toMatch(/was shortened to fit/);
    expect(found([{ id: "t1", at: 0, end: 2.2, text: "this line is far too long for a hook title to hold, even on its three lines", role: "opening", presetId: "hook_title" }])[0]).toMatch(/its look holds 64/);
    // A designed line holds a bold lead and its key words: 78 characters are not too long for it (2026-12-23).
    expect(found([{ id: "t1", at: 0, end: 2.2, text: "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", role: "opening", presetId: "hook_pair", designed: true }]).filter((d) => /its look holds/.test(d))).toEqual([]);
    expect(found([{ id: "t1", at: 0, end: 2.2, text: "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", role: "opening", presetId: "hook_pair" }])[0]).toMatch(/its look holds 34/);
    expect(found([{ id: "t1", at: 0, end: 2.6, text: "Fresh out of the oven", role: "opening", presetId: "hook_title" }])[0]).toMatch(/stays up 0\.2 s into the second shot/);
    // Placed well across the cut on purpose, it's left alone.
    expect(found([{ id: "t1", at: 0, end: 4, text: "Fresh out of the oven", role: "opening", presetId: "hook_title" }])).toEqual([]);
  });
});

describe("repairing SOCIA's own cut", () => {
  it("joins slivers of one take back into one shot", () => {
    const r = repairCut(edl([seg("s1", "p", 2, 4.5), seg("s2", "p", 4.7, 6.1, { transition: "fade" }), seg("s3", "p", 6.3, 8, { transition: "fade" })]), [pizza]);
    expect(r.edl.segments.map((s) => [s.in, s.out])).toEqual([[2, 8]]);
    expect(r.fixed[0]).toMatch(/joined 2 pieces/);
  });
  it("trims a repeated moment off the later showing, and drops a showing that is all repeat", () => {
    const r = repairCut(edl([seg("s1", "p", 2, 6), seg("s2", "t", 6, 7), seg("s3", "p", 5, 9), seg("s4", "p", 3, 4), seg("s5", "t", 10, 12)]), [pizza, speaker]);
    expect(r.edl.segments.map((s) => [s.clipId, s.in, s.out])).toEqual([["p", 2, 6], ["t", 6, 7], ["p", 6, 9], ["t", 10, 12]]);
    expect(r.edl.segments.map((s) => s.id)).toEqual(["s1", "s2", "s3", "s4"]);
    expect(r.edl.segments[3].role).toBe("ending");
  });
  it("lets a sentence finish over the next quiet shot (an L-cut), or by running on when the next shot talks", () => {
    const r = repairCut(edl([seg("s1", "p", 5, 8), seg("s2", "t", 1, 2.55, { transition: "fade" }), seg("s3", "p", 12, 15, { transition: "fade" })]), [pizza, speaker]);
    expect(r.edl.segments[1].out).toBe(2.55);
    expect(r.edl.segments[1].voiceTail).toBe(1.97);
    expect(r.fixed).toContain("Clip 3 finishes its sentence over the next shot");
    const last = repairCut(edl([seg("s1", "p", 5, 8), seg("s2", "t", 1, 2.55, { transition: "fade" })]), [pizza, speaker]);
    expect(last.edl.segments[1].out).toBe(4.52);
    expect(last.edl.segments[1].voiceTail).toBeUndefined();
  });
  it("makes a dissolve over speech a hard cut", () => {
    const r = repairCut(edl([seg("s1", "p", 5, 8), seg("s2", "t", 1, 2.55, { transition: "fade" }), seg("s3", "p", 12, 15, { transition: "fade" })]), [pizza, speaker]);
    expect(r.edl.segments[1].transition).toBeUndefined();
    expect(r.edl.segments[2].transition).toBeUndefined();
    expect(checkCut(r.edl, [pizza, speaker]).findings).toEqual([]);
  });
  it("keeps the transitions a person chose, and leaves a clean cut untouched", () => {
    const chosen = edl([seg("s1", "t", 1, 4.5), seg("s2", "p", 5, 8, { transition: "whip" })]);
    expect(repairCut(chosen, [pizza, speaker], { keepTransitions: true }).fixed).toEqual([]);
    const clean = edl([seg("s1", "p", 1.5, 4), seg("s2", "p", 10, 13, { transition: "fade" })]);
    expect(repairCut(clean, [pizza]).edl).toBe(clean);
  });
});

describe("ending an opening line with its shot", () => {
  it("ends a line that would flash onto the second shot at the cut, and leaves other lines alone", () => {
    const cut = edl([seg("s1", "p", 6.2, 8.6), seg("s2", "p", 1.8, 5.8)], { text: [
      { id: "t1", at: 0, end: 2.6, text: "Fresh out of the oven", role: "opening", presetId: "hook_title" },
      { id: "t2", at: 3, end: 5, text: "Straight into the box", role: "mid", presetId: "caption_bar" },
    ] });
    const r = endOpeningWithShot(cut);
    expect(r.edl.text.map((t) => t.end)).toEqual([2.4, 5]);
    expect(r.fixed).toMatch(/ends with the first shot/);
    expect(endOpeningWithShot(r.edl).fixed).toBeNull();
  });
});

describe("skips inside one moving shot (Noah, 2026-11-12: \"repeated parts/glitches in the video and audio\")", () => {
  // The cut from the 2026-11-12 test: four pieces of one handheld take, about a second apart.
  const take = edl([seg("s1", "p", 2, 6), seg("s2", "p", 7, 9.4), seg("s3", "p", 10.6, 11.6), seg("s4", "p", 12.6, 15.2)]);
  it("finds every skip of a second or two", () => {
    expect(checkCut(take, [pizza]).findings.filter((f) => f.id === "jump").map((f) => f.segmentId)).toEqual(["s2", "s3", "s4"]);
  });
  it("repairs them so none is left: skip further, play through, or leave the piece out; the ending stays", () => {
    const { edl: fixed, fixed: notes } = repairCut(take, [pizza]);
    expect(checkCut(fixed, [pizza]).findings.filter((f) => f.id === "jump")).toEqual([]);
    expect(fixed.segments[fixed.segments.length - 1].out).toBe(15.2);
    expect(notes.join(" ")).toMatch(/glitch|through as one shot/);
  });
  it("leaves a real change of shot inside the clip alone", () => {
    const cut = { ...pizza, sceneCuts: [6.5] };
    expect(checkCut(edl([seg("s1", "p", 2, 6), seg("s2", "p", 7, 9.4)]), [cut]).findings.filter((f) => f.id === "jump")).toEqual([]);
  });
});

describe("settleCut (SOCIA listens to its own check)", () => {
  const c = (id: string, position: number): ClipForEdl => ({ id, position, durationSec: 10, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false });
  const base: Edl = { version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 20 }, segments: [], text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] };
  it("drops a shot too short to see, lengthens a short ending, and ends with nothing left to find", () => {
    const edl: Edl = { ...base, segments: [{ id: "s1", clipId: "a", in: 0, out: 3, role: "opener", note: "" }, { id: "s2", clipId: "b", in: 1, out: 1.3, role: "body", note: "" }, { id: "s3", clipId: "a", in: 6, out: 6.2, role: "ending", note: "" }] };
    const r = settleCut(edl, [c("a", 0), c("b", 1)]);
    expect(r.left).toEqual([]);
    expect(r.edl.segments.map((s) => s.id)).toEqual(["s1", "s3"]);
    expect(r.edl.segments[1].out - r.edl.segments[1].in).toBeGreaterThanOrEqual(0.8);
    expect(r.fixed.join(" ")).toMatch(/too short to see/);
  });
  it("a clean cut comes back unchanged", () => {
    const edl: Edl = { ...base, segments: [{ id: "s1", clipId: "a", in: 0, out: 3, role: "opener", note: "" }, { id: "s2", clipId: "b", in: 1, out: 4, role: "body", note: "" }, { id: "s3", clipId: "a", in: 6, out: 9, role: "ending", note: "" }] };
    const r = settleCut(edl, [c("a", 0), c("b", 1)]);
    expect(r.fixed).toEqual([]);
    expect(r.edl.segments).toEqual(edl.segments);
  });
});

describe("a muted shot (2026-11-13)", () => {
  it("is never lengthened to finish a sentence nobody hears", () => {
    const w = (text: string, a: number, b: number) => ({ text, startMs: Math.round(a * 1000), endMs: Math.round(b * 1000), confidence: 1 });
    const talk: ClipForEdl = { id: "t", position: 0, durationSec: 10, words: [w("Take", 4.5, 4.8), w("a", 4.8, 4.9), w("good", 4.9, 5.1), w("look.", 5.1, 7.3)], silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: true };
    const other: ClipForEdl = { ...talk, id: "o", position: 1, words: null, hasSpeech: false };
    const edl: Edl = { version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 20 }, segments: [{ id: "s1", clipId: "o", in: 0, out: 3, role: "opener", note: "" }, { id: "s2", clipId: "t", in: 4.6, out: 5.0, role: "body", note: "", volume: 0 }, { id: "s3", clipId: "o", in: 5, out: 8, role: "ending", note: "" }], text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] };
    const muted = { ...edl, segments: edl.segments.map((s) => (s.id === "s2" ? { ...s, out: 6 } : s)) };
    expect(repairCut(muted, [talk, other]).edl.segments[1].out).toBe(6);
    expect(checkCut(muted, [talk, other]).findings.some((f) => f.id === "sentence")).toBe(false);
  });
});

describe("every line on its own shot (Noah, 2026-11-25: the pasta Reel)", () => {
  const line = (text: string, at: number, end: number, role: "opening" | "mid" | "cta" = "mid") => ({ id: `l-${text.slice(0, 8)}-${at}`, text, at, end, role });
  // Three shots: 0 to 2, 2 to 5, 5 to 7.9, like the Reel he sent.
  const pasta = (text: Edl["text"]) => edl([seg("a", "f1", 0, 2), seg("b", "pn", 0, 3), seg("c", "f2", 0, 2.9)], { text });
  it("starts a line that came in 0.7 s early with the shot it is about", () => {
    const r = fitTextToShots(pasta([line("me saying i'm cutting carbs", 0, 1.9, "opening"), line("one creamy bite at a time", 4.3, 6.8)]));
    expect(r.edl.text.map((t) => [t.at, t.end])).toEqual([[0, 1.9], [5, 6.8]]);
    expect(r.fixed.join()).toMatch(/starts with its shot/);
    expect(checkCut(pasta([line("one creamy bite at a time", 4.3, 6.8)]), []).findings.some((f) => /before the cut/.test(f.detail))).toBe(true);
    expect(checkCut(r.edl, []).findings.filter((f) => f.id === "text")).toEqual([]);
  });
  it("leaves a long line across the cut when ending it with its shot would leave too little time to read it (2026-12-23)", () => {
    // 45 characters need 2.8 s; ending at the cut would leave 1.2 s, as on the Salvo's holiday cut.
    const long = "Every guest gets a special holiday surprise 🎁";
    const r = fitTextToShots(pasta([line(long, 3.8, 5.4)]));
    expect(r.edl.text[0]).toMatchObject({ at: 3.8, end: 5.4 });
    expect(r.fixed).toEqual([]);
  });
  it("ends a line that flashes onto the next shot, whatever its role", () => {
    const r = fitTextToShots(pasta([line("the sauce", 2.4, 5.3)]));
    expect(r.edl.text[0]).toMatchObject({ at: 2.4, end: 5 });
  });
  it("leaves a line placed well across a cut, and one that would be too short to read", () => {
    const across = pasta([line("all the way through", 1, 4)]);
    expect(fitTextToShots(across).fixed).toEqual([]);
    const short = pasta([line("ok", 4.5, 5.6)]);
    expect(fitTextToShots(short).edl.text[0]).toMatchObject({ at: 4.5, end: 5.6 });
  });
  it("is part of SOCIA checking its own cut", () => {
    const r = settleCut(pasta([line("one creamy bite at a time", 4.3, 6.8)]), [clip("f1", 0), clip("pn", 1), clip("f2", 2)]);
    expect(r.edl.text[0].at).toBe(5);
  });
});

describe("no repair takes out a word that is heard, where the kind of video was read", () => {
  const read = { kind: "food", carrier: "words", aim: "", why: "" } as Edl["read"];
  const say = (line: string, from: number) => line.split(" ").map((text, i) => ({ text, startMs: Math.round((from + i * 0.3) * 1000), endMs: Math.round((from + i * 0.3 + 0.26) * 1000), confidence: 1 }));
  const LINE = "First you salt the water well before the pasta goes in.";
  const one = (id: string, position: number, words: ReturnType<typeof say>) => ({ id, position, durationSec: 20, words }) as ClipForEdl;
  const shot = (clipId: string, from: number, to: number, x: object = {}) => ({ id: `${clipId}${from}`, clipId, in: from, out: to, role: "body", note: "", ...x }) as Edl["segments"][number];
  const heard = (e: Edl, c: ClipForEdl) => c.words!.filter((w) => e.segments.some((s) => s.clipId === c.id && s.volume !== 0 && (w.startMs + w.endMs) / 2000 >= s.in && (w.startMs + w.endMs) / 2000 <= s.out)).map((w) => w.text).join(" ");

  it("a line that starts a second after a part with another sound is heard from its first word", () => {
    for (const sound of [{ volume: 0 }, { sound: true }]) for (let at = 4.8; at < 6.6; at += 0.2) {
      const c = one("a", 0, say(LINE, at)), r = settleCut(edl([shot("a", 0.2, 4, sound), shot("a", at - 0.1, 12)], { read }), [c]);
      expect([at, heard(r.edl, c)]).toEqual([at, LINE]);
      expect(r.left.map((f) => f.id)).toEqual([]);
    }
  });
  it("a silent glimpse of a line first does not take the line out later, and is not called a repeat", () => {
    const c = one("a", 0, say(LINE, 2)), b = one("b", 1, []), r = settleCut(edl([shot("a", 3, 5, { volume: 0 }), shot("b", 1, 4), shot("a", 1.8, 9)], { read }), [c, b]);
    expect([heard(r.edl, c), r.edl.segments.length, r.left.filter((f) => f.id === "repeat")]).toEqual([LINE, 3, []]);
  });
  it("the last word of a clip that ends on it keeps its shot", () => {
    const c = { ...one("a", 0, [...say("This is how we make the sauce every single day.", 0.4), ...say("Bye.", 4.05)]), durationSec: 4.4 };
    for (const segs of [[shot("a", 0.4, 3.51), shot("a", 4.01, 4.4)], [shot("a", 0.4, 4, { volume: 0 }), shot("a", 4, 4.4)]]) {
      const r = settleCut(edl(segs, { read }), [c]);
      expect([heard(r.edl, c).endsWith("Bye."), r.left.filter((f) => f.id === "short")]).toEqual([true, []]);
    }
  });
  it("what it worked out is what comes back: an overlap is taken out, not shown twice", () => {
    const c = one("a", 0, say(LINE, 6.5)), b = one("b", 1, []);
    const r = settleCut(edl([shot("b", 1, 4), shot("a", 2, 6, { volume: 0 }), shot("a", 4.5, 12), shot("b", 8, 12)], { read }), [c, b]);
    expect([r.edl.segments.map((s) => [s.clipId, s.in, s.out]), r.left]).toEqual([[["b", 1, 4], ["a", 2, 4.5], ["a", 4.5, 12], ["b", 8, 12]], []]);
  });
  it("where the kind was not read, the note about a repeat is said as before, even when the shot went for being short", () => {
    const c = { ...one("a", 0, []), durationSec: 7.04 }, b = { ...one("b", 1, []), durationSec: 6.43 };
    const r = settleCut(edl([shot("a", 2.45, 7.04, { id: "s1" }), shot("b", 0.53, 5.73, { id: "s2" }), shot("a", 6.6, 7.04, { id: "s3" })]), [c, b]);
    expect(r.fixed).toEqual(["left out a 0.4 s piece of Clip 1, too short to see", "took out a moment that was already shown"]);
  });
  it("saving leaves the point where two parts of a take meet: moved to a pause on one side, a word was said twice", () => {
    const c = { ...one("a", 0, [...say("We make the sauce here every single morning.", 0.2), ...say("Watch this bit go over the noodles for you now.", 3.2)]), silences: [{ start: 2.65, end: 3.2 }] };
    const at = (x: object) => revalidateEdl(edl([shot("a", 0.1, 3.47), shot("a", 3.47, 6.26, { sound: true })], x), [c]).edl.segments.map((s) => [s.in, s.out]);
    expect(at({ read })).toEqual([[0.1, 3.47], [3.47, 6.26]]);
    // With the kind not read a save does as it always did.
    expect(at({})[1][0]).toBeLessThan(3.47);
  });
  it("saving does not widen a small skip into one that looks like a glitch", () => {
    const c = { ...one("a", 0, say("We make it here.", 2.6)), silences: [] as { start: number; end: number }[] };
    const end = c.words!.at(-1)!.endMs / 1000; c.silences.push({ start: end, end: 12 });
    const made = edl([shot("a", 2.6, end + 0.12, { sound: true }), shot("a", end + 0.8, 9, { volume: 0 })], { read }), saved = (e: Edl) => revalidateEdl(e, [c]).edl;
    expect([checkCut(made, [c]).findings.filter((f) => f.id === "jump"), checkCut(saved(made), [c]).findings.filter((f) => f.id === "jump")]).toEqual([[], []]);
    // With the kind not read the end goes to where the words stop, as it always did.
    expect(saved({ ...made, read: undefined }).segments[0].out).toBeLessThan(end + 0.12);
  });
  it("saving does not say a word in two shots of a take with another shot between them", () => {
    const c = one("a", 0, [...say("We put in", 8.5), { text: "everything.", startMs: 9470, endMs: 9910, confidence: 1 }]);
    const cut = edl([shot("a", 8.5, 9.61), shot("a", 1, 1.7), shot("a", 9.61, 12)], { read }), times = (e: Edl) => e.segments.filter((s) => s.in <= 9.69 && s.out >= 9.69).length;
    expect([times(revalidateEdl(cut, [c]).edl), times(revalidateEdl({ ...cut, read: undefined }, [c]).edl)]).toEqual([1, 2]);
  });
  it("a voice that runs on to finish a sentence does not say what another shot says, or was chosen not to", () => {
    const c = one("a", 0, say("Please never salt the water before it boils.", 1)), b = one("b", 1, []), food = (id: string, at: number) => shot("b", at, at + 3, { id });
    // Every word, as often as it is heard, the voice that carries over the next shot included.
    const said = (e: Edl) => c.words!.map((w) => e.segments.filter((s) => s.clipId === "a" && s.volume !== 0 && (w.startMs + w.endMs) / 2000 >= s.in && (w.startMs + w.endMs) / 2000 <= s.out + (s.voiceTail ?? 0)).length);
    const run = (...segs: Edl["segments"]) => said(settleCut(edl(segs, { read }), [c, b]).edl);
    expect(run(shot("a", 1.28, 3.9, { id: "1" }), food("2", 5), shot("a", 1, 1.87, { id: "3" }), food("4", 12))).toEqual([1, 2, 2, 1, 1, 1, 1, 1]);
    // A shot cut away from, then gone on with: once each.
    expect(run(shot("a", 1, 2.18, { id: "1" }), food("2", 5), shot("a", 2.18, 3.9, { id: "3" }))).toEqual(Array(8).fill(1));
    // The rest chosen to play without its sound: still not heard.
    expect(run(shot("a", 1, 2.18, { id: "1" }), food("2", 5), shot("a", 2.18, 3.9, { id: "3", volume: 0 }))).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
    // With nothing else of it in the cut the voice runs on, as before.
    expect(run(shot("a", 1, 2.18, { id: "1" }), food("2", 5))).toEqual(Array(8).fill(1));
  });
  it("a later shot started sooner takes over only the words it says: none between the two goes missing", () => {
    const c = one("a", 0, [...say("Please never salt the water before it boils.", 1), ...say("Then add the pasta.", 4.2)]), b = one("b", 1, []);
    const said = (e: Edl) => c.words!.map((w) => e.segments.filter((s) => s.clipId === "a" && s.volume !== 0 && (w.startMs + w.endMs) / 2000 >= s.in && (w.startMs + w.endMs) / 2000 <= s.out + (s.voiceTail ?? 0)).length);
    const cut = (from: number, tail: object = { voiceTail: 2 }, last: object = {}) => edl([shot("a", 1, 1.87, { id: "1", ...tail }), shot("b", 5, 8, { id: "2" }), shot("a", from, 5.5, { id: "3", ...last })], { read }), once = Array(12).fill(1);
    expect(said(cut(4.1))).toEqual(once);
    for (const from of [3.05, 2.75, 2.45]) expect([from, said(settleCut(cut(from), [c, b]).edl)]).toEqual([from, once]);
    // Nor when the voice had not run on yet: it goes as far as the later shot picks up.
    expect(said(settleCut(cut(2.75, {}), [c, b]).edl)).toEqual(once);
    // The later shot silent: what was heard still is, and no line says otherwise.
    const quiet = settleCut(cut(3.05, undefined, { volume: 0 }), [c, b]);
    expect([said(quiet.edl).slice(0, 8), quiet.fixed.filter((f) => f.includes("heard twice"))]).toEqual([Array(8).fill(1), []]);
  });
  it("a voice is still heard when the check itself takes out the shot it ran on over, and the notes say what happened", () => {
    const a = one("a", 0, [...say("Boil the water first.", 2.4), ...say("Then you add the pasta and stir it for two whole minutes.", 5.1)]), b = one("b", 1, []);
    const r = settleCut(edl([shot("b", 2, 5.5), shot("a", 5, 6.5), shot("b", 2, 5.5)], { read }), [a, b]), last = r.edl.segments.at(-1)!;
    expect([r.edl.segments.map((s) => s.clipId), last.voiceTail, last.out >= a.words!.at(-1)!.endMs / 1000]).toEqual([["b", "a"], undefined, true]);
    expect(r.fixed.filter((f) => f.includes("over the next shot"))).toEqual([]);
    expect(r.fixed.some((f) => f.includes("so its sentence isn't cut off"))).toBe(true);
  });
  it("a sped-up shot is only as long as it is on screen: a voice that does not fit over it keeps its own picture", () => {
    const a = one("a", 0, say("Please never salt the water before it boils at home.", 1)), b = one("b", 1, []);
    const fast = (rate: number) => settleCut(edl([shot("a", 0.9, 2.1), shot("b", 2, 4.6, { intent: { speed: "the rush" }, motion: { speed: { rate, rampSec: 0 } } }), shot("b", 9, 12)], { read }), [a, b]);
    const plain = fast(1), sped = fast(2), end = a.words!.at(-1)!.endMs / 1000;
    expect([plain.edl.segments[0].voiceTail! > 1.3, plain.fixed.some((f) => f.includes("over the next shot"))]).toEqual([true, true]);
    expect([sped.edl.segments[0].voiceTail, sped.edl.segments[0].out >= end, sped.fixed.filter((f) => f.includes("over the next shot"))]).toEqual([undefined, true, []]);
  });
  it("a shot moved to the end takes the voice it carried with it, where an earlier shot says the rest", () => {
    const a = one("a", 0, say("Please never salt the water before it boils at home.", 1)), words = (e: Edl) => a.words!.filter((x) => e.segments.some((s) => s.clipId === "a" && (x.startMs + x.endMs) / 2000 >= s.in && (x.startMs + x.endMs) / 2000 <= s.out)).length;
    const r = repairCut(edl([shot("a", 3.4, 4.4), shot("b", 2, 6), shot("a", 0.9, 2.1, { voiceTail: 1.28 })], { read }), [a, one("b", 1, [])]);
    expect([words(r.edl), r.edl.segments.at(-1)!.voiceTail]).toEqual([a.words!.length, undefined]);
  });
  it("the look at the result that opens a process video never costs the moment itself", () => {
    const a = one("a", 0, say("And this is the pizza we make every single day.", 1)), b = one("b", 1, []);
    const cut = edl([shot("a", 2.7, 4.2, { id: "s3-tease" }), shot("b", 2, 5), shot("a", 0.9, 4.2)], { read });
    const r = settleCut(cut, [a, b]), check = checkCut(r.edl, [a, b]);
    expect(r.edl.segments.map((s) => [s.clipId, s.in, s.out])).toEqual([["a", 2.7, 4.2], ["b", 2, 5], ["a", 0.9, 4.2]]);
    // A save numbers the shots anew; what it is stays written on the shot, also behind another opening.
    const stored = revalidateEdl({ ...cut, segments: cut.segments.map((s, i) => (i ? s : { ...s, tease: true as const })) }, [a, b]).edl, late = { ...stored, segments: [shot("b", 8, 10), ...stored.segments] };
    expect([stored.segments[0].id, settleCut(stored, [a, b]).edl.segments.at(-1)!.out, settleCut(late, [a, b]).edl.segments.at(-1)!.out].map((x) => (typeof x === "number" ? x >= 4.1 : x))).toEqual(["s1", true, true]);
    // With the moment no longer shown again later, it is no longer a look ahead.
    expect(revalidateEdl({ ...stored, segments: stored.segments.slice(0, 2) }, [a, b]).edl.segments.map((s) => s.tease)).toEqual([undefined, undefined]);
    // It is no fault, and the check does not say that nothing plays twice.
    expect([check.findings.filter((f) => f.id === "repeat"), check.line.includes("nothing plays twice")]).toEqual([[], false]);
    // The same two shots with no tease still count as one moment shown twice.
    expect(checkCut({ ...cut, segments: cut.segments.map((s, i) => ({ ...s, id: `p${i}` })) }, [a, b]).findings.some((f) => f.id === "repeat")).toBe(true);
  });
  it("a shot that runs on to the end of its sentence leaves no voice running past it", () => {
    const a = one("a", 0, say("Salt the water well before it boils. Then you add the pasta and stir it.", 1));
    const end = a.words![6].endMs / 1000, r = repairCut(edl([shot("a", 0.9, 2.2, { voiceTail: 0.4 }), shot("a", 9, 12), shot("a", 14, 17)], { read }), [a]);
    const s = r.edl.segments[0];
    expect([s.out >= end - 0.01, s.out < end + 0.15, s.voiceTail]).toEqual([true, true, undefined]);
  });
  it("a saved cut's notes keep only the voices that still run on", () => {
    const clips = [one("a", 0, say("Salt the water first.", 1.4)), one("b", 1, [])], over = "Clip 1 finishes its sentence over the next shot", other = "took out a moment that was already shown";
    const notes = [`SOCIA checked the cut before showing it: ${over}; ${other}.`, `Checked and fixed: ${over} and 2 more.`, `Checked and fixed: ${over}.`, "Yours."];
    expect(voiceNotes(notes, [shot("a", 1, 2, { voiceTail: 1 }), shot("b", 1, 4)], clips)).toEqual(notes);
    // Also where the shot now ends after the last word, with only silence left to run on.
    for (const cut of [[shot("b", 1, 4), shot("a", 1, 3)], [shot("a", 1, 2.7, { voiceTail: 0.12 }), shot("b", 1, 4)]]) expect(voiceNotes(notes, cut, clips)).toEqual([`SOCIA checked the cut before showing it: ${other}.`, "Checked and fixed 2 things.", "Yours."]);
  });
  it("a voice another shot takes over is not said to finish its sentence", () => {
    const a = one("a", 0, say("Then you add the pasta and stir it for two whole minutes.", 5)), b = one("b", 1, []);
    const r = settleCut(edl([shot("a", 5, 6.2), shot("b", 2, 5.5), shot("a", 7.1, 8.8)], { read }), [a, b]);
    expect(r.edl.segments[0].voiceTail).toBeGreaterThan(0);
    expect([r.fixed.some((f) => f.includes("finishes its sentence")), r.fixed.some((f) => f.includes("picks the sentence up"))]).toEqual([false, true]);
  });
  it("a voice carried over a shot that is gone runs on with its own picture", () => {
    const c = one("a", 0, say("Please never salt the water before it boils.", 1)), r = settleCut(edl([shot("a", 1, 2.18, { voiceTail: 1.2 })], { read }), [c]);
    expect([r.edl.segments[0].voiceTail, r.edl.segments[0].out >= 3.36]).toEqual([undefined, true]);
  });
  it("a save does not carry a voice into words another shot says", () => {
    const c = { ...one("a", 0, say("Please never salt the water before it boils today.", 1)), silences: [] }, cut = edl([shot("a", 1, 2.1, { voiceTail: 0.3 }), shot("b", 5, 8), shot("a", 2.4, 4)], { read });
    const times = (e: Edl) => c.words!.map((w) => e.segments.filter((s) => s.clipId === "a" && (w.startMs + w.endMs) / 2000 >= s.in && (w.startMs + w.endMs) / 2000 <= s.out + (s.voiceTail ?? 0)).length);
    expect(Math.max(...times(revalidateEdl(cut, [c, one("b", 1, [])]).edl))).toBe(1);
  });
  it("a voice that runs on ends on the same word when a save moves the end of its shot", () => {
    const c = one("a", 0, say("Please never salt the water before it boils.", 1)), b = one("b", 1, []);
    const cut = edl([shot("a", 1, 2.1, { voiceTail: 1.26 }), shot("b", 5, 8)], { read }), first = revalidateEdl(cut, [c, b]).edl.segments[0], plain = revalidateEdl({ ...cut, read: undefined }, [c, b]).edl.segments[0];
    expect(first.out).not.toBe(2.1);
    expect(first.out + first.voiceTail!).toBeCloseTo(3.36, 2);
    expect(plain.voiceTail).toBe(1.26);
  });
  it("a save that comes out a hair long does not trim a word to fit", () => {
    const line = say("One two three four five six seven eight nine ten now.", 1), c = one("a", 0, line), d = one("d", 1, line), b = one("b", 2, []);
    // 7.98 s as made; with their ends moved onto the words the two shots run to 8.42, over the 8 s it rounds to.
    const cut = (x: object) => edl([shot("b", 1, 2.9), shot("d", 1.1, 4.14), shot("a", 1.1, 4.14)], { targetSec: { min: 3, max: 5 }, ...x }), saved = (x: object) => heard(revalidateEdl(cut(x), [c, d, b]).edl, c);
    expect(saved({ read })).toBe(heard(cut({}), c));
    // With the kind not read it is trimmed, as it always was.
    expect(saved({})).not.toBe(heard(cut({}), c));
  });
  it("a take that goes back to its start is not shown twice in a row", () => {
    const c = one("a", 0, say(LINE, 0.5)), run = (...segs: Edl["segments"]) => { const r = settleCut(edl(segs, { read }), [c]); return [r.edl.segments.map((s) => [s.in, s.out, s.volume === 0]), heard(r.edl, c), r.left.map((f) => f.id)]; };
    // Both heard: once, from the start. The first one silent: it gives up what the second one shows.
    expect(run(shot("a", 2, 4.2, { sound: true }), shot("a", 0.4, 3))).toEqual([[[0.4, 4.2, false]], LINE, []]);
    expect(run(shot("a", 0.6, 9, { volume: 0 }), shot("a", 0.4, 4.2))).toEqual([[[4.2, 9, true], [0.4, 4.2, false]], LINE, []]);
  });
  it("holds on thousands of made-up cuts, whatever is silent in them", () => {
    let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, r = (a: number, b: number) => Math.round((a + rnd() * (b - a)) * 100) / 100;
    for (let k = 0; k < 3000; k++) {
      const clips = ["a", "b"].map((id, position) => { const long = r(6, 20), words: ReturnType<typeof say> = []; let t = r(0, 3); while (t < long - 0.6) { const d = r(0.15, 0.5); words.push({ text: rnd() < 0.2 ? "w." : "w", startMs: Math.round(t * 1000), endMs: Math.round((t + d) * 1000), confidence: 1 }); t += d + (rnd() < 0.15 ? r(0.5, 3) : 0.05); } const silences = words.flatMap((x, i) => { const from = i ? words[i - 1].endMs / 1000 : 0, to = x.startMs / 1000; return to - from > 0.3 ? [{ start: from, end: to }] : []; }); return { ...one(id, position, words), durationSec: long, silences }; });
      const segments: Edl["segments"] = []; let t = r(0, 4);
      for (let i = 0, n = 2 + Math.floor(rnd() * 4); i < n; i++) { const same = rnd() < 0.6, from = same ? Math.max(0, Math.round((t + (rnd() < 0.5 ? 0 : r(-4, 3))) * 100) / 100) : r(0, 14), x = rnd(), c = clips[same || rnd() < 0.5 ? 0 : 1]; t = Math.min(c.durationSec, Math.round((from + r(0.3, 6)) * 100) / 100); if (t - from < 0.3) continue; segments.push(shot(c.id, from, t, { id: `s${i + 1}`, ...(x < 0.35 ? { volume: 0 } : x < 0.5 ? { sound: true } : {}) })); }
      const now = settleCut(edl(segments, { read }), clips).edl.segments;
      if (losesWords(segments, now, new Map(clips.map((c) => [c.id, c])))) expect({ segments, now }).toBe("every word still heard");
      // Nor does saving it move a shot back into the one before it.
      const glitches = (e: Edl) => checkCut(e, clips).findings.filter((f) => f.id === "stutter" || f.id === "jump").length, made = edl(now, { read }), saved = revalidateEdl(made, clips).edl;
      if (glitches(saved) > glitches(made)) expect({ now, saved: saved.segments }).toBe("saved as it was made");
    }
  });
});
