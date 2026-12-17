// What an independent review of b2f4886c found (2026-12-16), with the pauses measured in the clips as the server has
// them: a save dropped a word where a take plays on, a theme took SOCIA's speed-ups off and the video ran long, and the
// note kept a reason on a shot that had been moved to another part of the same clip.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { directed } from "./director";
import { edlDurationSec, revalidateEdl, type ClipForEdl, type RawEdl } from "./edl";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { linesInside, timeToWords } from "./lineTiming";
import { applyOwnFixes } from "./makeReviewFix";
import { shaped, withDefaultTheme } from "./server";
import { THEMES } from "./themes";
import { applyTheme, setThemeOverride } from "./themes/apply";
import type { Edl } from "./types";

type Clip = ClipForEdl & InstructClip;
type Word = { text: string; startMs: number; endMs: number };
const clip = (id: string, position: number, words: Word[] | null = null, silences: { start: number; end: number }[] = []) => ({ id, position, durationSec: 40, words, pauses: [], silences, facts: null, moments: [], shows: null }) as unknown as Clip;
const make = (raw: object, clips: Clip[], kind = "process", person: string | null = null) => withDefaultTheme(shaped(directed(raw as RawEdl), clips, {} as never, person, kind as never, null, false, person), clips);
const why = { move: "the price is the whole point", speed: "the folding is dull at full speed", hold: "the rise is the whole story here" };
const save = (e: Edl, clips: Clip[]) => revalidateEdl(e, clips).edl;
const note = (e: Edl) => e.notes.find((n) => n.startsWith("SOCIA chose these")) ?? "";
/** The words at least half heard in the cut. */
const said = (e: Edl, clips: Clip[]) => new Set(clips.flatMap((c) => (c.words ?? []).filter((w) => e.segments.some((s) => s.clipId === c.id && Math.min(w.endMs / 1000, s.out) - Math.max(w.startMs / 1000, s.in) >= (w.endMs - w.startMs) / 2000)).map((w) => w.text)));
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("what the review of b2f4886c found", () => {
  it("no save, theme or change of joins loses a word, and none makes the video run long, in 400 cuts of clips with measured pauses", () => {
    const rnd = random(31), pick = <T,>(x: readonly T[]) => x[Math.floor(rnd() * x.length)], bad: string[] = [];
    let meets = 0, sped = 0;
    for (let n = 0; n < 400; n++) {
      const clips = ["a", "b", "c"].map((id, p) => {
        if (rnd() < 0.3) return clip(id, p);
        const words: Word[] = [], quiet: { start: number; end: number }[] = [];
        // Pauses are measured only where no one speaks.
        for (let t = rnd() * 600; t < 38000;) { const l = 120 + rnd() * 400; words.push({ text: `${id}${words.length}`, startMs: Math.round(t), endMs: Math.round(t + l) }); t += l; if (rnd() < 0.12) { const g = 500 + rnd() * 2000; quiet.push({ start: Math.round(t) / 1000, end: Math.round(t + g) / 1000 }); t += g; } }
        return clip(id, p, words, quiet);
      });
      let id = "a", pos = rnd() * 3, k = 0;
      const segments = Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => {
        if (rnd() < 0.5) { id = pick(["a", "b", "c"]); pos = rnd() * 20; }
        const from = pos; pos = Math.min(39, pos + 1.5 + rnd() * 6);
        return { clipId: id, in: from, out: pos, transition: pick(["cut", "fade"]), speed: pick([1, 1.8]), move: pick(["none", "push_in"]), purpose: "development", intent: Object.fromEntries(["hold", "join", "move", "speed"].filter(() => rnd() < 0.4).map((x) => [x, `this is why number ${k++} is here`])) };
      }).filter((s) => s.out - s.in > 1);
      if (segments.length < 2) continue;
      const e = make({ targetSec: { min: 5, max: 12 + Math.floor(rnd() * 20) }, segments, text: [] }, clips, "talking"), words = Object.fromEntries(clips.map((c) => [c.id, c.words])), long = edlDurationSec(e);
      if (e.segments.some((s) => s.playsOn)) meets++;
      if (e.segments.some((s) => s.motion?.speed)) sped++;
      for (const [how, x] of Object.entries({ "only saved": e, "a picked theme": applyTheme(e, THEMES[n % THEMES.length], { words }), "a second picked theme": applyTheme(save(applyTheme(e, THEMES[n % THEMES.length], { words }), clips), THEMES[(n + 3) % THEMES.length], { words }), "its motion changed": setThemeOverride(e, { motion: { transitionFrames: 9 } }, { words }), "every join a cut": applyOps(e, [{ op: "transition", index: "all", kind: "cut" }] as EditOp[], clips).edl })) {
        const y = save(save(x, clips), clips), was = said(x, clips), is = said(y, clips);
        if ([...was].some((w) => !is.has(w))) bad.push(`${n}: ${how}, then saved, loses ${[...was].filter((w) => !is.has(w)).join(" ")}`);
        // Dissolves taken out give back the moment they shared, at most half a second each.
        if (edlDurationSec(y) > Math.max(long, e.targetSec.max) + 0.5 * (e.segments.length - 1) + 0.3) bad.push(`${n}: ${how} runs ${edlDurationSec(y)} s, made at ${long} s`);
      }
    }
    expect(bad).toEqual([]);
    expect([meets > 60, sped > 60]).toEqual([true, true]);
  }, 60000);

  it("keeps the word before the point where a take plays on, when a pause comes before it", () => {
    const run = (from: number, to: number) => Array.from({ length: Math.round((to - from) / 0.4) }, (_, i) => ({ text: `w${from}x${i}`, startMs: Math.round(from * 1000 + i * 400), endMs: Math.round(from * 1000 + i * 400 + 400) }));
    const clips = [clip("a", 0, [...run(1, 4.6), { text: "really", startMs: 6330, endMs: 6800 }, ...run(6.8, 11.6)], [{ start: 4.6, end: 6.33 }])];
    const e = make({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "a", in: 1, out: 6.8 }, { clipId: "a", in: 6.8, out: 11.6, move: "push_in", intent: { move: why.move } }], text: [] }, clips, "talking");
    expect(said(e, clips).has("really")).toBe(true);
    expect(said(save(save(e, clips), clips), clips).has("really")).toBe(true);
  });

  it("no theme, join or motion change takes off a speed SOCIA chose, and the person's own speed still wins", () => {
    const clips = [clip("a", 0), clip("b", 1), clip("d", 2)];
    const e = make({ targetSec: { min: 10, max: 18 }, segments: [{ clipId: "a", in: 0, out: 4 }, { clipId: "b", in: 2, out: 18, speed: 2, purpose: "development", intent: { hold: why.hold, speed: why.speed } }, { clipId: "d", in: 0, out: 4 }], text: [] }, clips), long = edlDurationSec(e);
    expect(long).toBeLessThan(18);
    for (const t of THEMES) {
      const x = save(applyTheme(e, t), clips), y = save(applyTheme(x, THEMES[0]), clips);
      for (const z of [x, y, save(setThemeOverride(x, { motion: { transitionFrames: 12 } }), clips)]) expect([z.segments[1].motion?.speed?.rate, edlDurationSec(z) <= 18.5], t.id).toEqual([2, true]);
    }
    const slower = applyOps(e, [{ op: "speed", index: 2, rate: 1 }] as EditOp[], clips).edl;
    expect(slower.segments[1].motion?.speed).toBeUndefined();
    expect(applyTheme(save(slower, clips), THEMES[1]).segments[1].motion?.speed).toBeUndefined();
    expect(note(save(slower, clips))).not.toContain(why.speed);
  });

  it("a reason goes when the shot shows another part of the same clip, and stays when it is only trimmed or let run on", () => {
    const clips = [clip("a", 0), clip("b", 1)];
    const e = make({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "b", in: 0, out: 3 }, { clipId: "a", in: 3, out: 7, move: "push_in", intent: { move: why.move } }], text: [] }, clips);
    expect(note(e)).toContain(why.move);
    const trim = (startSec: number, endSec: number) => save(applyOps(e, [{ op: "trim_cut", index: 2, startSec, endSec }] as EditOp[], clips).edl, clips);
    expect(trim(8.23, 11.23).segments[1].intent).toBeUndefined();
    expect(note(trim(8.23, 11.23))).toBe("");
    const replaced = save({ ...e, segments: e.segments.map((s, i) => (i ? { ...s, in: 20, out: 24 } : s)) }, clips);
    expect([replaced.segments[1].intent, note(replaced)]).toEqual([undefined, ""]);
    for (const x of [trim(4, 6), trim(3, 12), trim(2, 6)]) expect(note(x)).toContain(why.move);
  });

  it("a held shot stays held when the opener or another held shot is what runs long", () => {
    const clips = [clip("a", 0), clip("b", 1), clip("d", 2)], held = (clipId: string, out: number) => ({ clipId, in: 0, out, purpose: "development", intent: { hold: why.hold } });
    const one = (opener: number, hold: number, max: number) => make({ targetSec: { min: 5, max }, segments: [{ clipId: "a", in: 0, out: opener }, held("b", hold)], text: [] }, clips);
    for (const e of [one(8, 8, 12), one(12, 9, 15)]) { expect(e.segments[1].out - e.segments[1].in).toBeGreaterThan(5); expect(e.segments[1].intent?.hold).toBe(why.hold); expect(edlDurationSec(e)).toBeLessThanOrEqual(e.targetSec.max); }
    const two = make({ targetSec: { min: 5, max: 14 }, segments: [{ clipId: "a", in: 0, out: 3 }, held("b", 9), { ...held("d", 9), intent: { hold: "the crust browning is the other half" } }], text: [] }, clips);
    expect(two.segments.slice(1).map((s) => s.out - s.in > 5)).toEqual([true, true]);
    expect(edlDurationSec(two)).toBeLessThanOrEqual(14);
  });

  it("a silence kept for a reason stays when its shot goes on from the one before it in the same take", () => {
    const run = (from: number, to: number) => Array.from({ length: Math.round((to - from) / 0.4) }, (_, i) => ({ text: `w${from}x${i}`, startMs: Math.round(from * 1000 + i * 400), endMs: Math.round(from * 1000 + i * 400 + 400) }));
    const clips = [clip("a", 0, [...run(0.5, 5.3), ...run(8, 12)], [{ start: 5.3, end: 8 }]), clip("b", 1)], quiet = "the quiet before he answers is the story";
    const e = make({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "a", in: 0.5, out: 3.5 }, { clipId: "a", in: 3.5, out: 10.1, purpose: "development", intent: { pause: quiet } }, { clipId: "b", in: 0, out: 3 }], text: [] }, clips, "talking");
    for (const x of [e, save(save(e, clips), clips)]) { expect(x.segments.some((s) => s.in <= 5.3 && s.out >= 8)).toBe(true); expect(note(x)).toContain(quiet); }
  });

  it("finds a line's first word when the shot's start was rounded past it", () => {
    const words = Array.from({ length: 8 }, (_, i) => ({ text: `w${i}`, startMs: 5006 + i * 320, endMs: 5006 + i * 320 + 320 }));
    const cut = { ...make({ targetSec: { min: 2, max: 30 }, segments: [{ clipId: "a", in: 0, out: 4 }], text: [] }, [clip("a", 0)]), text: [] as Edl["text"] };
    const e = { ...cut, segments: [{ ...cut.segments[0], motion: undefined }, { ...cut.segments[0], id: "s2", clipId: "b", in: 5.01, out: 7.5, motion: undefined }] };
    for (const n of [3, 5]) expect(timeToWords([{ at: 1, end: 3, text: "Line", role: "mid", said: words.slice(0, n).map((w) => w.text).join(" ") }], e, { b: words } as never)[0].at).toBe(4);
  });

  it("a line the person timed comes back to its time when the cut is shorter only while it is made", () => {
    const e = make({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "a", in: 0, out: 4 }], text: [] }, [clip("a", 0)]);
    const line = { id: "t1", at: 17, end: 19, text: "Open at noon", role: "mid" as const, presetId: "caption" as never, byPerson: true as const };
    expect(linesInside({ ...e, text: [line] }).text[0].end).toBeLessThanOrEqual(edlDurationSec(e));
    expect(linesInside({ ...e, segments: [{ ...e.segments[0], out: 20.4 }], text: [line] }).text[0]).toMatchObject({ at: 17, end: 19 });
  });

  it("SOCIA's own trim never sends a line to the next shot while its moment is still in the video", () => {
    const clips = [clip("a", 0), clip("b", 1)];
    const cut = make({ targetSec: { min: 5, max: 30 }, segments: [{ clipId: "a", in: 0, out: 2.77 }, { clipId: "b", in: 0, out: 5 }], text: [] }, clips);
    const e = { ...cut, text: [{ id: "t1", at: 1.23, end: 3.59, text: "Sold out", role: "mid" as const, presetId: "caption" as never }] };
    expect(applyOwnFixes(e, [{ op: "trim_cut", index: 1, startSec: 0, endSec: 2.07 }] as EditOp[], clips).edl.text[0].at).toBeCloseTo(1.23, 1);
  });
});
