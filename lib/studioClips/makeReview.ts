// SOCIA watches the video it made before it calls it ready (Noah's editing brief, 2026-12-15: "It must never declare a
// video ready simply because the rendering process succeeded"). This file decides what is looked at and what an answer
// means; makeReviewModel.ts asks the model, makeReviewLoop.ts runs look, correct, look again, and
// components/studio/makeReviewClient.ts draws the frames and renders. Pure.
//
// What makes a wrong moment visible is each frame beside what is said at that second: a figure over words it has
// nothing to do with, a line that comes after its sentence, two things written in one place. So every frame goes to the
// model with the words being said, the shot's purpose and everything the cut puts on screen then.

import { sceneSpans } from "./scenes";
import { coverSpans } from "./oneClip";
import { outputSpans } from "./outputTime";
import { timeline } from "./timeline";
import { parseOps, type EditOp, type InstructClip } from "./instruct";
import type { Edl } from "./types";

/** Frames of the whole video for one look: one about every two seconds and one on every thing put on screen. */
export const LOOK_FRAMES = 48;
/** Frames of the finished file when the same cut already passed on its drawn frames. */
export const FILE_FRAMES = 12;
/** No stretch longer than this goes unseen while there are frames left. */
const MAX_GAP_SEC = 2;
/** The base64 of every frame of one look together: a request has to stay under the server's 4.5 MB. */
export const MAX_FRAMES_CHARS = 3_200_000;

const r1 = (n: number) => Math.round(n * 10) / 10;

export type LookFrame = { t: number; why: string };
export type Said = { t: number; end: number; text: string };

/** What is on screen at `t`, in words: the text lines, the graphics and whether the footage is covered. */
export function onScreen(edl: Edl, words: Record<string, InstructClip["words"]>): (t: number) => string[] {
  const scenes = edl.scenes?.length ? sceneSpans(edl, words) : [];
  const covers = coverSpans(edl);
  return (t) => [
    ...edl.text.flatMap((l, i) => (l.text.trim() && t >= l.at && t < l.end ? [`text line ${i + 1} "${l.text.replace(/\s+/g, " ").slice(0, 80)}"`] : [])),
    ...scenes.flatMap((g, i) => (t >= g.from / edl.fps && t < (g.from + g.durationInFrames) / edl.fps ? [`graphic ${i + 1} (${g.scene.fx ?? g.scene.kind})${sceneWords(g.scene)}`] : [])),
    ...(covers.some((c) => t >= c.at && t < c.end) ? ["the footage is covered, so what is drawn here is all the viewer sees"] : []),
  ];
}

const sceneWords = (s: NonNullable<Edl["scenes"]>[number]) => {
  const w = [s.was, s.text, s.label, ...(s.lines ?? []), ...(s.items ?? []).map((i) => i.text)].filter((x): x is string => Boolean(x?.trim()));
  return w.length ? ` "${w.join(" / ").replace(/\s+/g, " ").slice(0, 120)}"` : "";
};

/**
 * The times to look at: the first second, the end, the middle of every text line, every graphic as it settles and near
 * its end, every covered stretch, then the longest unseen stretches halved until none is over MAX_GAP_SEC. At most `max`.
 */
export function lookPlan(edl: Edl, words: Record<string, InstructClip["words"]>, max = LOOK_FRAMES): LookFrame[] {
  const total = edl.segments.length ? timeline(edl).durationSec : 0;
  if (total <= 0 || max < 1) return [];
  const last = Math.max(0, total - 0.15);
  const at = (t: number) => r1(Math.min(last, Math.max(0, t)));
  const want: LookFrame[] = [
    { t: at(0.1), why: "the first frame" },
    { t: at(last), why: "the last frame" },
    ...(total > 2 ? [{ t: at(1), why: "one second in" }] : []),
    ...(edl.scenes?.length ? sceneSpans(edl, words) : []).flatMap((g, i) => {
      const a = g.from / edl.fps, d = g.durationInFrames / edl.fps;
      return [{ t: at(a + d * 0.6), why: `graphic ${i + 1}` }, ...(d > 1.6 ? [{ t: at(a + d * 0.2), why: `graphic ${i + 1} coming in` }] : [])];
    }),
    ...edl.text.flatMap((l, i) => (l.text.trim() && l.at < total ? [{ t: at((l.at + Math.min(l.end, total)) / 2), why: `text line ${i + 1}` }] : [])),
    ...coverSpans(edl).map((c) => ({ t: at((c.at + c.end) / 2), why: "a covered stretch" })),
  ];
  const out: LookFrame[] = [];
  for (const p of want) if (out.length < max && !out.some((o) => Math.abs(o.t - p.t) < 0.2)) out.push(p);
  out.sort((a, b) => a.t - b.t);
  while (out.length < max) {
    let k = -1, gap = MAX_GAP_SEC;
    for (let i = 1; i < out.length; i++) if (out[i].t - out[i - 1].t > gap) { gap = out[i].t - out[i - 1].t; k = i; }
    if (k < 0) break;
    out.splice(k, 0, { t: r1((out[k].t + out[k - 1].t) / 2), why: "in between" });
  }
  return out;
}

/** One frame's label: when, which shot and what it is for, what the cut puts there, and what is being said. */
export function frameLabels(edl: Edl, clips: InstructClip[], said: Said[]): (f: { t: number; why: string }) => string {
  const spans = edl.segments.length ? outputSpans(edl) : [];
  const shown = onScreen(edl, Object.fromEntries(clips.map((c) => [c.id, c.words])));
  return (f) => {
    let shot = 0;
    spans.forEach((s, i) => { if (f.t >= s.start) shot = i; });
    const seg = edl.segments[shot];
    const on = shown(f.t);
    const now = said.filter((w) => w.end > f.t - 1.2 && w.t < f.t + 1.2).map((w) => w.text).join(" ");
    return [`${f.t.toFixed(1)}s (${f.why}), shot ${shot + 1}${seg?.purpose ? `, planned as the ${seg.purpose}` : ""}`, on.length ? `put on screen here: ${on.join("; ")}` : "nothing put on screen here but captions, if they are on", now ? `being said: "${now}"` : "no one is talking"].join(". ");
  };
}

/** The speech with its times, a sentence or a breath a line, so a thing put on screen can be held against its words. */
export function spokenLines(said: Said[]): string[] {
  const out: string[] = [];
  let cur: Said[] = [];
  const flush = () => { if (cur.length) out.push(`${cur[0].t.toFixed(1)}-${cur.at(-1)!.end.toFixed(1)}s: ${cur.map((w) => w.text).join(" ")}`); cur = []; };
  said.forEach((w) => {
    const p = cur.at(-1);
    if (p && (w.t - p.end > 0.6 || cur.length >= 14 || /[.!?]$/.test(p.text))) flush();
    cur.push(w);
  });
  flush();
  return out.slice(0, 200);
}

/** The frames that fit one request: the labels stay honest because a frame left out is simply not sent. Evenly thinned. */
export function fitFrames<F extends { data: string }>(frames: F[], maxChars = MAX_FRAMES_CHARS): F[] {
  let out = frames;
  while (out.length > 1 && out.reduce((n, f) => n + f.data.length, 0) > maxChars) {
    const total = out.reduce((n, f) => n + f.data.length, 0);
    const keep = Math.max(1, Math.min(out.length - 1, Math.floor((out.length * maxChars) / total)));
    const step = out.length / keep;
    out = Array.from({ length: keep }, (_, i) => out[Math.floor(i * step)]);
  }
  return out;
}

// ------------------------------------------------------------------ the answer ----

export type Severity = "critical" | "major" | "minor";
export type MakeIssue = {
  severity: Severity;
  at: number | null;
  /** what a viewer sees that is wrong, in one plain sentence */
  what: string;
  /** the underlying reason, so the correction is for the cause */
  cause: string;
};
/** One look: what the video does as a viewer gets it, what is wrong, and the corrections SOCIA would make. */
export type MakeLook = { summary: string; issues: MakeIssue[]; ops: EditOp[] };

/** Anything a viewer would call wrong or unprofessional keeps a video from being ready; taste never does. */
export const blocking = (issues: MakeIssue[]): MakeIssue[] => issues.filter((i) => i.severity !== "minor");
/** How bad a version is, to keep the better of two. */
export const weight = (issues: MakeIssue[]): number => issues.reduce((n, i) => n + (i.severity === "critical" ? 10 : i.severity === "major" ? 3 : 0), 0);

/** At most this many corrections between two looks. */
export const OPS_MAX = 14;

/**
 * The corrections SOCIA may make to its own cut by itself: cuts trimmed, moved or removed, lines and graphics re-timed,
 * moved or taken off, joins, speed, zoom and levels. Never new words (nobody said them), never everything of a kind at
 * once, never captions off, the look, the song or a remake: those change what the person chose.
 */
export function ownFix(op: EditOp): boolean {
  switch (op.op) {
    case "trim_cut": case "remove_cut": case "move_cut": case "transition": case "speed": case "zoom": case "volume": case "music_fade": case "caption_style": case "graphic_edit": return true;
    case "text_edit": return op.text == null;
    case "text_remove": case "graphic_remove": case "sfx_remove": return op.index !== "all";
    case "sfx_edit": return op.sound == null;
    case "music": return op.on !== false;
    default: return false;
  }
}

/**
 * The corrections in an order that keeps every number meaning what the reviewer meant: its numbers and times are the cut
 * as it was described. Changes first (a line re-timed here then moves with its words), then removals from the highest
 * number down. One cut may change place, last, and only when no cut is removed.
 */
export function inOrder(ops: EditOp[]): EditOp[] {
  const idx = (o: EditOp) => ("index" in o && typeof o.index === "number" ? o.index : 0);
  const removes = (kind: EditOp["op"]) => { const seen = new Set<number>(); return ops.filter((o) => o.op === kind && !seen.has(idx(o)) && Boolean(seen.add(idx(o)))).sort((a, b) => idx(b) - idx(a)); };
  const gone = { text_edit: new Set(removes("text_remove").map(idx)), trim_cut: new Set(removes("remove_cut").map(idx)) };
  const changes = ops.filter((o) => !["text_remove", "remove_cut", "graphic_remove", "sfx_remove", "move_cut"].includes(o.op) && !(o.op === "text_edit" && gone.text_edit.has(idx(o))) && !(o.op === "trim_cut" && gone.trim_cut.has(idx(o))));
  const cuts = removes("remove_cut");
  return [...changes, ...removes("text_remove"), ...removes("graphic_remove"), ...removes("sfx_remove"), ...cuts, ...(cuts.length ? [] : ops.filter((o) => o.op === "move_cut").slice(0, 1))];
}

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, n) : "");

/** The model's answer, every field bounded. Null when it can't be read: that is a video nobody checked, never a pass. */
export function parseLook(raw: unknown, totalSec: number): MakeLook | null {
  const o = raw as { summary?: unknown; issues?: unknown; ops?: unknown } | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.issues)) return null;
  const summary = str(o.summary, 400);
  if (!summary) return null;
  const issues: MakeIssue[] = [];
  for (const it of o.issues.slice(0, 20)) {
    const x = it as Record<string, unknown> | null;
    const what = str(x?.what, 240);
    // An issue whose words can't be read is still an issue: the answer as a whole isn't trusted.
    if (!x || !what) return null;
    // A severity nobody defined is read as the one that stops the video, never as nothing.
    const severity: Severity = x.severity === "critical" || x.severity === "minor" ? x.severity : "major";
    issues.push({ severity, at: typeof x.at === "number" && Number.isFinite(x.at) && x.at >= 0 && x.at <= totalSec + 0.5 ? r1(x.at) : null, what, cause: str(x.cause, 240) });
  }
  return { summary, issues, ops: inOrder(parseOps(Array.isArray(o.ops) ? o.ops : []).ops.filter(ownFix).slice(0, OPS_MAX)) };
}

/** Where the review of a made video got to. `not_checked`: no look could be read, so nothing is claimed. */
export type MakeState = "ready" | "needs_work" | "not_checked";
export type MakeVerdict = { state: MakeState; issues: MakeIssue[]; /** what SOCIA corrected, in the person's terms */ fixed: string[]; /** looks that were answered */ looks: number };
