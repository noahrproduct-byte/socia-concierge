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
import type { Edl, EdlSegment, SegmentMotion, TranscriptWord, TransitionKind } from "./types";

/** The reason for a long hold, a silence kept, the join into the shot, its camera move (or its stillness) and its speed. */
export type SegmentIntent = { hold?: string; pause?: string; join?: string; move?: string; speed?: string };

export const MOVES = ["none", "push_in", "pull_out"] as const;
export const INTENTS = ["hold", "pause", "join", "move", "speed"] as const;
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
  for (const k of INTENTS) { const r = reason(x[k]); if (r) out[k] = r; }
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
  if (!s.intent) return theme;
  // The length was worked out at the shot's speed, so a shot with any reason keeps it.
  const m: SegmentMotion = { ...theme };
  if (s.intent.move) { delete m.zoom; delete m.punch; delete m.shake; if (s.motion?.zoom) m.zoom = s.motion.zoom; }
  if (s.motion?.speed) m.speed = s.motion.speed;
  return Object.keys(m).length ? m : undefined;
}

/** A shot without one of its reasons: the choice is no longer in the cut. */
export function without<S extends { intent?: SegmentIntent }>(s: S, ...keys: (keyof SegmentIntent)[]): S {
  if (!s.intent || !keys.some((k) => s.intent![k])) return s;
  const intent = { ...s.intent };
  for (const k of keys) delete intent[k];
  const { intent: _i, ...rest } = s; void _i;
  return (Object.keys(intent).length ? { ...rest, intent } : rest) as S;
}

/**
 * Two neighbouring parts of one take that are two shots on purpose: the join between them, or the move or the speed of
 * either, was chosen for a reason. `cut`: the join itself, so what it skips stays skipped.
 */
export function apart(prev: { intent?: SegmentIntent }, s: { intent?: SegmentIntent }): "cut" | "move" | null {
  if (s.intent?.join) return "cut";
  const own = (x: { intent?: SegmentIntent }) => `${x.intent?.move ?? ""}|${x.intent?.speed ?? ""}`;
  return own(prev) !== own(s) ? "move" : null;
}

const NOTE = /^SOCIA chose these on purpose: /;
type Words = Record<string, Pick<TranscriptWord, "startMs" | "endMs">[] | null | undefined>;
/** A silence worth keeping a reason for. */
const QUIET_SEC = 0.8;
/** A hold is one only past these lengths (pacing.ts PACING), with speech and without. */
const USUAL_SEC = { speech: 10, silent: 5 };

/**
 * The reasons that are still true of the cut, and its note saying them. Run when the cut is finished and whenever a
 * theme is set on it: a step may have had to undo a choice (two voices at once, the length asked for), and SOCIA never
 * says it did something that isn't there. A cut with no reasons comes back as it was.
 */
export function trueIntents(edl: Edl, words: Words = {}): Edl {
  if (!edl.segments.some((s) => s.intent) && !edl.notes.some((n) => NOTE.test(n))) return edl;
  const segs = edl.segments;
  const heard = (s: EdlSegment) => (words[s.clipId] ?? []).filter((w) => w.startMs / 1000 >= s.in - 0.05 && w.endMs / 1000 <= s.out + 0.05);
  // The longest stretch of the shot with no word in it, its two ends included.
  const quiet = (s: EdlSegment) => { let from = s.in, most = 0; for (const w of heard(s)) { most = Math.max(most, w.startMs / 1000 - from); from = w.endMs / 1000; } return Math.max(most, s.out - from); };
  // A held shot whose pauses were taken out is several pieces of one clip: they are held together.
  const run = (i: number) => {
    const same = (k: number) => segs[k]?.clipId === segs[i].clipId && segs[k]?.intent?.hold === segs[i].intent?.hold;
    let a = i, b = i;
    while (same(a - 1)) a--;
    while (same(b + 1)) b++;
    return segs.slice(a, b + 1).reduce((n, s) => n + s.out - s.in, 0);
  };
  const segments = segs.map((s, i) => {
    if (!s.intent) return s;
    const gone: (keyof SegmentIntent)[] = [];
    if (s.intent.hold && run(i) <= (heard(s).length ? USUAL_SEC.speech : USUAL_SEC.silent)) gone.push("hold");
    if (s.intent.pause && quiet(s) < QUIET_SEC) gone.push("pause");
    if (!i) gone.push("join");
    if (!s.motion?.speed) gone.push("speed");
    return without(s, ...gone);
  });
  const why = [...new Set(segments.flatMap((s) => INTENTS.flatMap((k) => s.intent?.[k] ?? [])))];
  const notes = edl.notes.filter((n) => !NOTE.test(n));
  if (why.length) notes.push(`SOCIA chose these on purpose: ${why.slice(0, 6).map((w) => w.replace(/[.;]+$/, "")).join("; ")}.`);
  return { ...edl, segments, notes };
}

/**
 * After an edit of a finished cut (`before`): a choice the edit changed is no longer SOCIA's reasoned one, so its reason
 * goes, and the note says what is left. Shots are matched by id. A cut with no reasons comes back as it was.
 */
export function afterEdit(before: Edl, after: Edl, words: Words = {}): Edl {
  if (!after.segments.some((s) => s.intent)) return trueIntents(after, words);
  const was = new Map(before.segments.map((s) => [s.id, s]));
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const segments = after.segments.map((s, i) => {
    const o = was.get(s.id), j = before.segments.findIndex((x) => x.id === s.id);
    if (!o || !s.intent) return s;
    const gone: (keyof SegmentIntent)[] = [];
    if ((s.transition ?? "cut") !== (o.transition ?? "cut") || after.segments[i - 1]?.id !== before.segments[j - 1]?.id) gone.push("join");
    if (!same(s.motion?.zoom, o.motion?.zoom) || !same(s.punches, o.punches)) gone.push("move");
    if (!same(s.motion?.speed, o.motion?.speed)) gone.push("speed");
    return without(s, ...gone);
  });
  return trueIntents({ ...after, segments }, words);
}
