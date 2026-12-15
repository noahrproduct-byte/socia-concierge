// A cut, summed up for the step record (lib/studioTrace/record.ts): what is on screen and when, small enough to keep
// after every step, and what changed between two of them in plain words. The cut's notes are left out: the model writes
// some of them, and they are no part of what is on screen. Pure.
import { timeline } from "../studioClips/timeline";
import type { Edl } from "../studioClips/types";

export type CutShot = { clip: string; in: number; out: number; at: number; end: number; join?: string };
export type CutLine = { text: string; at: number; end: number };
/** A graphic: its kind, its words, and when it comes on (null when its word is no longer in the cut). */
export type CutGraphic = { kind: string; text: string; at: number | null; dur: number };
export type CutSummary = {
  sec: number; shots: CutShot[]; lines: CutLine[]; graphics: CutGraphic[];
  captions: boolean; theme: string | null; ending: string | null; music: string | null; voiceover: boolean;
  /** Its words were left out (./youtube.ts): texts are empty, and the ending, music and theme say nothing. */
  wordless?: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const one = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 160);

/** Where a word of a clip plays in the cut: its key is the clip and its time there ("<clip>@<ms>", captionMotion.ts captionKey). */
function wordAt(key: string, shots: CutShot[]): number | null {
  const i = key.lastIndexOf("@");
  if (i < 0) return null;
  const clip = key.slice(0, i), sec = Number(key.slice(i + 1)) / 1000;
  const shot = shots.find((s) => s.clip === clip && sec >= s.in - 0.05 && sec < s.out);
  if (!shot || !(shot.out > shot.in)) return null;
  return r2(shot.at + ((Math.max(sec, shot.in) - shot.in) / (shot.out - shot.in)) * (shot.end - shot.at));
}

/** The summary of a cut, or null when it can't be read. Never throws. */
export function cutSummary(edl: Edl | null | undefined): CutSummary | null {
  if (!edl || !Array.isArray(edl.segments)) return null;
  try {
    const tl = timeline({ ...edl, audio: edl.audio ?? [] });
    const shots = tl.segments.slice(0, 120).map((s) => ({
      clip: s.clipId, in: r2(s.in), out: r2(s.out), at: r2(s.startSec), end: r2(s.startSec + s.durationFrames / 30),
      ...(s.transition && s.transition !== "cut" ? { join: s.transition } : {}),
    }));
    const end = edl.endCard ? [edl.endCard.location, edl.endCard.cta, edl.endCard.site].filter(Boolean).join(" / ") : "";
    return {
      sec: r2(edl.segments.length ? tl.durationSec : 0), shots,
      lines: (edl.text ?? []).slice(0, 60).map((t) => ({ text: one(t.text), at: r2(t.at), end: r2(t.end) })),
      graphics: (edl.scenes ?? []).slice(0, 60).map((s) => ({
        kind: s.motion ? "designed moment" : s.fx ?? s.kind, text: one(s.text || (s.items ?? []).map((i) => i.text).join(" / ") || (s.lines ?? []).join(" / ")),
        at: s.atSec != null ? r2(s.atSec) : wordAt(s.key || s.items?.[0]?.key || "", shots), dur: r2(s.dur),
      })),
      captions: Boolean(edl.captions), theme: edl.theme?.id ?? null, ending: end ? one(end) : null,
      music: edl.soundtrack?.name ?? null, voiceover: Boolean(edl.voiceover?.on),
    };
  } catch { return null; }
}

/** Starts closer than this are the same moment. */
const SAME = 0.1;
const CHANGES_MAX = 40;
const s1 = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)} s`;
const at = (n: number | null) => (n == null ? "no place in the cut" : s1(n));

/** Items of two lists that are the same one: matched once each, in order. The rest of `a` went; the rest of `b` came. */
function pairs<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): { kept: [T, T][]; gone: T[]; came: T[] } {
  const left = [...b];
  const kept: [T, T][] = [], gone: T[] = [];
  for (const x of a) { const i = left.findIndex((y) => same(x, y)); if (i < 0) gone.push(x); else kept.push([x, left.splice(i, 1)[0]]); }
  return { kept, gone, came: left };
}

const capped = (out: string[]) => (out.length > CHANGES_MAX ? [...out.slice(0, CHANGES_MAX), `${out.length - CHANGES_MAX} more changes not listed.`] : out);

/** What changed from one cut to the next, one plain sentence each; empty when nothing did. `clipName` names a clip. */
export function cutChanges(a: CutSummary, b: CutSummary, clipName: (id: string) => string = () => "a clip"): string[] {
  const out: string[] = [];
  if (Math.abs(a.sec - b.sec) >= SAME) out.push(`Length went from ${s1(a.sec)} to ${s1(b.sec)}.`);
  const shots = pairs(a.shots, b.shots, (x, y) => x.clip === y.clip && Math.min(x.out, y.out) - Math.max(x.in, y.in) > 0);
  if (a.shots.length !== b.shots.length) out.push(`Shots went from ${a.shots.length} to ${b.shots.length}.`);
  for (const s of shots.gone) out.push(`Took out the shot at ${s1(s.at)} (${clipName(s.clip)}, ${s1(s.in)} to ${s1(s.out)}).`);
  for (const s of shots.came) out.push(`Added a shot at ${s1(s.at)} (${clipName(s.clip)}, ${s1(s.in)} to ${s1(s.out)}).`);
  for (const [x, y] of shots.kept) {
    if (Math.abs(x.in - y.in) >= SAME || Math.abs(x.out - y.out) >= SAME) out.push(`The shot at ${s1(x.at)} (${clipName(x.clip)}) now uses ${s1(y.in)} to ${s1(y.out)} of the clip, was ${s1(x.in)} to ${s1(x.out)}.`);
    if ((x.join ?? "cut") !== (y.join ?? "cut")) out.push(`The join into the shot at ${s1(y.at)} is now ${y.join ?? "a plain cut"}, was ${x.join ?? "a plain cut"}.`);
  }
  if (a.captions !== b.captions) out.push(`Captions are now ${b.captions ? "on" : "off"}.`);
  if (a.voiceover !== b.voiceover) out.push(`The voiceover is now ${b.voiceover ? "on" : "off"}.`);
  // Without their words, texts can't be told apart: only how many there are is known.
  if (a.wordless || b.wordless) {
    if (a.lines.length !== b.lines.length) out.push(`Text lines went from ${a.lines.length} to ${b.lines.length}.`);
    if (a.graphics.length !== b.graphics.length) out.push(`Graphics went from ${a.graphics.length} to ${b.graphics.length}.`);
    return capped(out);
  }
  const lines = pairs(a.lines, b.lines, (x, y) => x.text === y.text);
  for (const l of lines.gone) out.push(`Took out the text "${l.text}" at ${s1(l.at)}.`);
  for (const l of lines.came) out.push(`Added the text "${l.text}" at ${s1(l.at)}.`);
  for (const [x, y] of lines.kept) if (Math.abs(x.at - y.at) >= SAME) out.push(`Moved the text "${x.text}" from ${s1(x.at)} to ${s1(y.at)}.`);
  const cards = pairs(a.graphics, b.graphics, (x, y) => x.kind === y.kind && x.text === y.text);
  const named = (g: CutGraphic) => `${g.kind} graphic${g.text ? ` "${g.text}"` : ""}`;
  for (const g of cards.gone) out.push(`Took out the ${named(g)} at ${at(g.at)}.`);
  for (const g of cards.came) out.push(`Added the ${named(g)} at ${at(g.at)}.`);
  for (const [x, y] of cards.kept) if (x.at !== y.at && (x.at == null || y.at == null || Math.abs(x.at - y.at) >= SAME)) out.push(`Moved the ${named(x)} from ${at(x.at)} to ${at(y.at)}.`);
  if (a.theme !== b.theme) out.push(`The theme is now ${b.theme ?? "none"}, was ${a.theme ?? "none"}.`);
  if (a.ending !== b.ending) out.push(b.ending ? `The ending now says "${b.ending}".` : "Took out the ending.");
  if (a.music !== b.music) out.push(b.music ? `The music is now "${b.music}".` : "Took out the music.");
  return capped(out);
}
