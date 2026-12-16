// What an independent review of 75dae8d1 found (2026-12-16): the code looked at a reason to know where one take plays on
// and what SOCIA may claim. A theme or an edit took the reason off and a word was said twice on the next save; a person
// changed the choice and the note still claimed it. Random cuts, then every way a finished cut is changed, then two saves.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { directed } from "./director";
import { edlDurationSec, revalidateEdl, type ClipForEdl } from "./edl";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { timeToWords } from "./lineTiming";
import { applyOwnFixes } from "./makeReviewFix";
import { outputSecAt } from "./outputTime";
import { shaped, withDefaultTheme } from "./server";
import { THEMES } from "./themes";
import { applyTheme, setThemeOverride } from "./themes/apply";
import { timeline } from "./timeline";
import type { Edl } from "./types";

type Clip = ClipForEdl & InstructClip;
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
/** 30 s clips, two thirds of them someone talking, most with no gap between the words (157 of 200 in a real transcript). */
const footage = (rnd: () => number): Clip[] => ["a", "b", "c"].map((id, position) => {
  const words: object[] = [], touch = rnd() < 0.6;
  if (rnd() < 0.7) for (let t = rnd() * 600; t < 29000;) { const l = 120 + rnd() * 400; words.push({ text: `${id}${words.length}`, startMs: Math.round(t), endMs: Math.round(t + l) }); t += l + (rnd() < 0.1 ? 900 + rnd() * 2500 : touch ? 0 : rnd() * 120); }
  return { id, position, durationSec: 30, words: words.length ? words : null, pauses: [], silences: [], facts: null, moments: [], shows: null } as unknown as Clip;
});
const made = (rnd: () => number, clips: Clip[]) => {
  const pick = <T,>(x: readonly T[]) => x[Math.floor(rnd() * x.length)];
  let clipId = "a", pos = rnd() * 3, n = 0;
  const segments = Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => {
    if (rnd() < 0.5) { clipId = pick(["a", "b", "c"]); pos = rnd() * 18; }
    const from = pos; pos = Math.min(29, pos + 1.5 + rnd() * 6);
    const intent = Object.fromEntries(["hold", "pause", "join", "move", "speed"].filter(() => rnd() < 0.3).map((k) => [k, `this is why number ${n++} is here`]));
    return { clipId, in: from, out: pos, transition: pick(["cut", "fade", "whip", "flash"]), speed: pick([1, 1, 1.8]), move: pick(["none", "push_in", "pull_out"]), purpose: "development", intent };
  }).filter((s) => s.out - s.in > 1);
  return segments.length > 1 ? shaped(directed({ targetSec: { min: 5, max: 12 + Math.floor(rnd() * 30) }, segments, text: [] }), clips, {} as never, null, "talking" as never, null) : null;
};
/** Neighbouring parts of one take that play the same footage on both sides of the cut. */
const twice = (e: Edl) => e.segments.filter((s, i) => { const p = e.segments[i - 1]; return p?.clipId === s.clipId && s.in > p.in && p.out - s.in > 0.03; }).length;
const note = (e: Edl) => e.notes.find((n) => n.startsWith("SOCIA chose these")) ?? "";

describe("what the review of 75dae8d1 found", () => {
  it("no word is said twice and no undone choice is claimed, however a finished cut is changed and saved", () => {
    const rnd = random(77), bad: string[] = [];
    let meets = 0, claims = 0;
    for (let n = 0; n < 500; n++) {
      const clips = footage(rnd), cut = made(rnd, clips), theme = THEMES[n % THEMES.length];
      if (!cut) continue;
      const words = Object.fromEntries(clips.map((c) => [c.id, c.words])), e = withDefaultTheme(cut, clips);
      const ops = (o: object[]) => applyOps(e, o as EditOp[], clips).edl, first = e.segments[0];
      const shot = (i: number, x: object) => ({ ...e, segments: e.segments.map((s, k) => (k === i ? { ...s, ...x } : s)) });
      const save = (x: Edl) => revalidateEdl(revalidateEdl(x, clips).edl, clips).edl;
      if (e.segments.some((s) => s.playsOn)) meets++;
      for (const [how, x] of Object.entries({
        "only saved": e, "a picked theme": applyTheme(e, theme, { words }), "made again with a picked theme": withDefaultTheme(cut, clips, null, theme.id),
        "the theme's motion changed": setThemeOverride(e, { motion: { zoom: { kind: "none" } } }, { words }), "every join a hard cut": ops([{ op: "transition", index: "all", kind: "cut" }]),
        "zoomed": ops([{ op: "zoom", index: "all", kind: "in" }]), "no zoom": ops([{ op: "zoom", index: "all", kind: "none" }]), "trimmed inside a word": shot(0, { out: first.out - 0.15 }),
        "made longer": ops([{ op: "trim_cut", index: 1, startSec: first.in, endSec: first.out + 0.28 }]),
      })) if (twice(save(x))) bad.push(`${n}: ${how} says a word twice`);
      e.segments.forEach((s, i) => {
        const claimed = (x: Edl, k: "join" | "move") => note(save(x)).includes(s.intent![k]!);
        // One choice cut into pieces is claimed while any of them has it.
        if (s.intent?.join && s.transition) { claims++; if (claimed(shot(i, { transition: undefined }), "join")) bad.push(`${n}: claims a join taken off`); }
        if (s.intent?.move && s.motion?.zoom && e.segments.filter((o) => o.intent?.move === s.intent!.move).length === 1) { claims++; if (claimed(shot(i, { motion: undefined }), "move")) bad.push(`${n}: claims a move taken off`); }
        const other = clips.find((c) => c.id !== s.clipId)!;
        const mine = Object.values(s.intent ?? {});
        if (ops([{ op: "swap_clip", index: i + 1, clip: other.position + 1 }]).segments.some((x) => x.clipId === other.id && Object.values(x.intent ?? {}).some((w) => mine.includes(w)))) bad.push(`${n}: keeps a reason on another clip's picture`);
      });
      if (edlDurationSec(e) > e.targetSec.max + 3.1) bad.push(`${n}: runs ${edlDurationSec(e)} s of ${e.targetSec.max}`);
    }
    expect(bad).toEqual([]);
    expect([meets > 100, claims > 100]).toEqual([true, true]);
  }, 60000);

  const word = (id: string) => Array.from({ length: 20 }, (_, i) => ({ text: `${id}${i}`, startMs: i * 500, endMs: i * 500 + 450 }));
  const clip = (id: string, position: number, talks: boolean) => ({ id, position, durationSec: 30, words: talks ? word(id) : null, pauses: [], silences: [], facts: null, moments: [], shows: null }) as unknown as Clip;
  const two = [clip("a", 0, false), clip("b", 1, true)];
  it("a line stays on its words when the theme plays the shot before it at full speed, and through saves", () => {
    for (const reason of ["", "the folding is dull at full speed"]) for (const theme of [null, ...THEMES.map((t) => t.id)]) {
      const raw = directed({ targetSec: { min: 5, max: 40 }, segments: [{ clipId: "a", in: 0, out: 4, purpose: "hook" }, { clipId: "a", in: 10, out: 15, speed: 2, purpose: "development", intent: { speed: reason } }, { clipId: "b", in: 0, out: 9, purpose: "development", intent: {} }], text: [{ at: 7, end: 9, text: "The line", said: "b8 b9 b10", role: "mid" }] });
      const e = withDefaultTheme(shaped(raw, two, {} as never, null, "talking" as never, null), two, null, theme);
      for (const x of [e, revalidateEdl(e, two).edl, revalidateEdl(revalidateEdl(e, two).edl, two).edl]) {
        const k = x.segments.findIndex((s) => s.clipId === "b" && s.in <= 4 && s.out > 4);
        expect(Math.abs(x.text[0].at - outputSecAt(x, k, 4)), `${theme} ${reason}`).toBeLessThan(0.1);
      }
    }
  });
  it("a line the person gave a time stays at it when the shots under it move", () => {
    const lines = timeToWords([{ at: 12, end: 14, text: "Open at noon", role: "mid", said: "" }], { ...EMPTY, segments: [{ id: "s1", clipId: "b", in: 0, out: 20, role: "opener", note: "" }] }, {}, "Put \"Open at noon\" at 12s.");
    expect(lines[0]).toMatchObject({ at: 12, byPerson: true });
    const raw = directed({ targetSec: { min: 5, max: 40 }, segments: [{ clipId: "a", in: 0, out: 5, purpose: "hook" }, { clipId: "a", in: 10, out: 24, purpose: "development", intent: { hold: "the dough rising is the whole story" } }], text: [{ at: 12, end: 14, text: "Open at noon", said: "", role: "mid" }] });
    expect(shaped(raw, two, {} as never, "Put \"Open at noon\" at 12s.", "talking" as never, null, true, "Put \"Open at noon\" at 12s.").text[0].at).toBe(12);
  });
  it("a Showroom the cut was set to wins over SOCIA's joins when it is made again", () => {
    const raw = directed({ targetSec: { min: 5, max: 40 }, segments: [{ clipId: "a", in: 0, out: 4 }, { clipId: "a", in: 10, out: 15, transition: "whip", intent: { join: "we arrive somewhere new here" } }] });
    const cut = shaped(raw, two, {} as never, null, "talking" as never, null);
    expect([withDefaultTheme(cut, two), withDefaultTheme(cut, two, null, "showroom")].map((e) => [e.segments[1].transition, note(e) !== ""])).toEqual([["whip", true], [undefined, false]]);
  });
  it("corrections to its own cut leave every line on its own shot, in the video, with time to be read and none over another", () => {
    const rnd = random(5), bad: string[] = [];
    const clash = (x: Edl) => x.text.reduce((n, a, i) => n + x.text.slice(0, i).filter((b) => Math.min(a.end, b.end) - Math.max(a.at, b.at) > 0.1).length, 0);
    for (let n = 0; n < 500; n++) {
      // Four or five shots of different clips, frame-long fractions and all; a line at the start of a shot or somewhere in it.
      const clips = Array.from({ length: 4 + (n % 2) }, (_, i) => clip(`c${i}`, i, false));
      const edl = { ...EMPTY, segments: clips.map((c, i) => ({ id: `s${i + 1}`, clipId: c.id, in: 0, out: Math.round((3 + rnd() * 5) * 100) / 100, role: i ? "body" : "opener", note: "" })) } as Edl;
      const spans = timeline(edl).segments.map((s) => ({ from: s.startSec, to: s.startSec + s.durationFrames / 30 }));
      edl.text = spans.flatMap((s, i) => { const at = Math.round((s.from + (rnd() < 0.5 ? 0 : rnd() * (s.to - s.from - 1.6))) * 100) / 100; return rnd() < 0.2 ? [] : [{ id: `t${i}`, at, end: Math.round(Math.min(s.to, at + 2.5) * 100) / 100, text: `Line ${i}`, role: "mid" as const }]; });
      const i = Math.floor(rnd() * clips.length);
      for (const op of [{ op: "move_cut", index: i + 1, to: ((i + 2) % clips.length) + 1 }, { op: "remove_cut", index: i + 1 }, { op: "trim_cut", index: i + 1, startSec: 0, endSec: edl.segments[i].out * 0.6 }] as EditOp[]) {
        const x = applyOwnFixes(edl, [op], clips).edl, now = timeline(x).segments, end = timeline(x).durationSec;
        const said = `${n} ${op.op} ${JSON.stringify([edl.text, x.text])}`;
        if (clash(x)) bad.push(`over another: ${said}`);
        for (const t of x.text) {
          if (t.at < 0 || t.end > end + 0.04) bad.push(`outside: ${said}`);
          if (t.end - t.at < 0.95) bad.push(`too short: ${said}`);
          const own = `c${t.id.slice(1)}`, on = now.findLast((s) => t.at >= s.startSec - 0.011);
          if (on?.clipId !== own && !(op.op === "remove_cut" && own === `c${i}`)) bad.push(`on another shot: ${said}`);
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60000);
});

const EMPTY = { version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 60 }, segments: [], text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] } as unknown as Edl;
