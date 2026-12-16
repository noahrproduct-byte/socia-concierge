// The director's choices, protected. The cut model decides how a video is told; the steps after it (the pacing, the
// house style, the joins, the theme) know how these videos are usually made and used to write over it: a spoken shot
// stopped at 10 s in the middle of a thought, a join chosen for a reason turned into a plain cut, and the default theme
// took every transition, slow move and speed-up off (read through on 2026-12-15).
//
// With the switch on, the model is told what is usual and may do otherwise by giving its reason. A choice with a reason
// is kept on the shot (`EdlSegment.intent`) and those steps leave it alone; a choice with no reason is finished the
// usual way. What can't work stays a rule whatever the reason: real footage only, two voices never at once, a shot long
// enough to see, the length the person asked for.
// The switch, the prompt and the answer's fields: directorAsk.ts. Pure, and safe in the browser.
import type { RawEdl } from "./edl";
import type { EdlSegment, SegmentMotion, TransitionKind } from "./types";

/** The reason for a long hold, the join into the shot, its camera move (or its stillness) and its speed. */
export type SegmentIntent = { hold?: string; join?: string; move?: string; speed?: string };

export const MOVES = ["none", "push_in", "pull_out"] as const;
const REASON_MAX = 160;
/** A reason is a few words about this video. "" and a bare yes are not one. */
const reason = (v: unknown): string => {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, REASON_MAX) : "";
  return t.split(" ").length >= 3 ? t : "";
};

/** The reasons kept on a shot, bounded; undefined when there are none. */
export function cleanIntent(v: unknown): SegmentIntent | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const out: SegmentIntent = {};
  for (const k of ["hold", "join", "move", "speed"] as const) { const r = reason(x[k]); if (r) out[k] = r; }
  return Object.keys(out).length ? out : undefined;
}

const PUSH = { near: 1.12, x: 0.5, y: 0.42 };

/** The model's answer with its moves as the editor's own motion. Shots with none come back as they were. */
export function directed(raw: RawEdl): RawEdl {
  return {
    ...raw,
    segments: raw.segments.map((s) => {
      const intent = cleanIntent(s.intent);
      const { intent: _i, move, ...rest } = s; void _i;
      if (!intent) return rest;
      if (!intent.move || (move !== "push_in" && move !== "pull_out")) return { ...rest, intent };
      const zoom = { from: move === "push_in" ? 1 : PUSH.near, to: move === "push_in" ? PUSH.near : 1, x: PUSH.x, y: PUSH.y, ease: "inOut" };
      return { ...rest, intent, motion: { ...(rest.motion as object | undefined), zoom } };
    }),
  };
}

/** A join that plays both shots at once for a moment, their sound too. The others are hard cuts with a wash on top. */
export const blends = (t: TransitionKind | undefined): boolean => Boolean(t && !["cut", "flash", "leak", "tape"].includes(t));

/** The motion a theme may set on a shot, with what the director chose for it put back. */
export function keptMotion(s: Pick<EdlSegment, "intent" | "motion">, theme: SegmentMotion | undefined): SegmentMotion | undefined {
  if (!s.intent?.move && !s.intent?.speed) return theme;
  const m: SegmentMotion = { ...theme };
  if (s.intent.move) { delete m.zoom; delete m.punch; delete m.shake; if (s.motion?.zoom) m.zoom = s.motion.zoom; }
  if (s.intent.speed && s.motion?.speed) m.speed = s.motion.speed;
  return Object.keys(m).length ? m : undefined;
}

/** One line for the cut's notes: what SOCIA did on purpose, where that isn't the usual way. "" when nothing. */
export function intentNote(segments: Pick<EdlSegment, "intent">[]): string {
  const why = [...new Set(segments.flatMap((s) => Object.values(s.intent ?? {})))];
  return why.length ? `SOCIA chose these on purpose: ${why.slice(0, 6).map((w) => w.replace(/[.;]+$/, "")).join("; ")}.` : "";
}
