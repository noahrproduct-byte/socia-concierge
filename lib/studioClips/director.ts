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

/** What a shot's reasons are about, written down when the cut is made: the moment of the clip, the shot before it, the join, the move and the speed. */
export type Chosen = { clip: string; from: string; join: string; move: string; speed: string; in: number; out: number };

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

const speedOf = (s: Pick<EdlSegment, "motion">) => (s.motion?.speed?.rate ?? 1).toFixed(2);
export const chosenOf = (s: EdlSegment, prev: EdlSegment | undefined): Chosen => {
  const z = s.motion?.zoom, steps = (s.punches?.length ?? 0) + (s.motion?.punch?.at.length ?? 0);
  return { clip: s.clipId, from: prev?.clipId ?? "", join: s.transition ?? "cut", move: `${z ? `${z.from.toFixed(2)}>${z.to.toFixed(2)}` : "still"}${steps ? `+${steps}` : ""}`, speed: speedOf(s), in: s.in, out: s.out };
};
/** The record kept on a shot, bounded; undefined when it isn't whole. */
export function cleanChosen(v: unknown): Chosen | undefined {
  const x = v as Record<keyof Chosen, unknown> | null | undefined;
  const t = (k: keyof Chosen) => (typeof x?.[k] === "string" ? (x[k] as string).slice(0, 80) : null);
  const n = (k: "in" | "out") => (typeof x?.[k] === "number" && Number.isFinite(x[k]) && (x[k] as number) >= 0 ? (x[k] as number) : null);
  const c = { clip: t("clip"), from: t("from"), join: t("join"), move: t("move"), speed: t("speed"), in: n("in"), out: n("out") };
  return Object.values(c).every((y) => y !== null) ? (c as Chosen) : undefined;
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

/** The shot still shows the moment its reasons are about: half of the shorter of the two, so one trimmed or let run on does. */
const sameMoment = (was: Chosen, s: EdlSegment) => was.clip === s.clipId && Math.min(was.out, s.out) - Math.max(was.in, s.in) >= Math.min(was.out - was.in, s.out - s.in) / 2;

/**
 * The speed SOCIA chose for a shot, while it still plays at it. No theme has a speed of its own, and the length was
 * worked out at this one, so a theme leaves it: taken off, the video would run well past what was asked for.
 */
export const keptSpeed = (s: EdlSegment) => (s.motion?.speed && (s.intent || s.chosen?.speed === speedOf(s)) ? s.motion.speed : undefined);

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
export function without<S extends { intent?: SegmentIntent; chosen?: Chosen }>(s: S, ...keys: (keyof SegmentIntent)[]): S {
  if (!s.intent || !keys.some((k) => s.intent![k])) return s;
  const intent = { ...s.intent };
  for (const k of keys) delete intent[k];
  const { intent: _i, chosen, ...rest } = s; void _i;
  if (Object.keys(intent).length) return { ...rest, ...(chosen ? { chosen } : {}), intent } as S;
  // A chosen speed outlasts its reasons (keptSpeed).
  return { ...rest, ...(chosen && chosen.speed !== "1.00" ? { chosen } : {}) } as S;
}

/**
 * Two neighbouring parts of one take that are two shots on purpose: the join between them, or the move, the speed, the
 * length or the silence of either, was chosen for a reason. `cut`: the join itself, so what it skips stays skipped.
 */
export function apart(prev: { intent?: SegmentIntent }, s: { intent?: SegmentIntent }): "cut" | "move" | null {
  if (s.intent?.join) return "cut";
  // A hold or a silence kept is of its own part too: joined to the part before, its reason went and the silence was cut out.
  const own = (x: { intent?: SegmentIntent }) => (["move", "speed", "pause", "hold"] as const).map((k) => x.intent?.[k] ?? "").join("|");
  return own(prev) !== own(s) ? "move" : null;
}

const NOTE = /^SOCIA chose these on purpose: /;
type Words = Record<string, Pick<TranscriptWord, "startMs" | "endMs">[] | null | undefined>;
/** A silence worth keeping a reason for. */
const QUIET_SEC = 0.8;
/** A hold is one only past these lengths (pacing.ts PACING), with speech and without. */
export const USUAL_SEC = { speech: 10, silent: 5 };

/**
 * The reasons that are still true of the cut, and its note saying them. Run when the cut is finished, after every edit
 * and on every save: a step may have had to undo a choice (two voices at once, the length asked for), a person may have
 * changed it, and SOCIA never says it did something that isn't there. What each reason is about is written on the shot
 * the first time (`chosen`), so it makes no difference how or by whom it was changed since.
 * A cut with no reasons comes back as it was.
 */
export function trueIntents(edl: Edl, words: Words = {}): Edl {
  if (!edl.segments.some((s) => s.intent) && !edl.notes.some((n) => NOTE.test(n))) return edl;
  const segs = edl.segments;
  const heard = (s: EdlSegment) => (words[s.clipId] ?? []).filter((w) => w.startMs / 1000 >= s.in - 0.05 && w.endMs / 1000 <= s.out + 0.05);
  // The longest stretch of the shot with no word in it, its two ends included.
  const quiet = (s: EdlSegment) => { let from = s.in, most = 0; for (const w of heard(s)) { most = Math.max(most, w.startMs / 1000 - from); from = w.endMs / 1000; } return Math.max(most, s.out - from); };
  // A held shot whose pauses were taken out is several pieces of one clip: they are held together, and there is speech in all or none.
  const held = (i: number) => {
    const same = (k: number) => segs[k]?.clipId === segs[i].clipId && segs[k]?.intent?.hold === segs[i].intent?.hold;
    let a = i, b = i;
    while (same(a - 1)) a--;
    while (same(b + 1)) b++;
    const run = segs.slice(a, b + 1);
    return run.reduce((n, s) => n + s.out - s.in, 0) > (run.some((s) => heard(s).length) ? USUAL_SEC.speech : USUAL_SEC.silent);
  };
  const segments = segs.map((s, i) => {
    if (!s.intent) return s;
    const now = chosenOf(s, segs[i - 1]), was = s.chosen ?? now;
    // Another picture, from another clip or another part of this one: nothing SOCIA chose about the one that was here.
    if (!sameMoment(was, s)) return without(s, ...INTENTS);
    const gone: (keyof SegmentIntent)[] = [];
    if (s.intent.hold && !held(i)) gone.push("hold");
    if (s.intent.pause && quiet(s) < QUIET_SEC) gone.push("pause");
    if (!i || was.join !== now.join || was.from !== now.from) gone.push("join");
    if (was.move !== now.move) gone.push("move");
    if (!s.motion?.speed || was.speed !== now.speed) gone.push("speed");
    return without({ ...s, chosen: was }, ...gone);
  });
  const why = [...new Set(segments.flatMap((s) => INTENTS.flatMap((k) => s.intent?.[k] ?? [])))];
  const notes = edl.notes.filter((n) => !NOTE.test(n));
  if (why.length) notes.push(`SOCIA chose these on purpose: ${why.slice(0, 6).map((w) => w.replace(/[.;]+$/, "")).join("; ")}.`);
  return { ...edl, segments, notes };
}

/** After an edit of a finished cut (`before`): the reasons of what it changed go. A cut from before they were written down has them read off `before`. */
export function afterEdit(before: Edl, after: Edl, words: Words = {}): Edl {
  const was = new Map(before.segments.map((s, i) => [s.id, chosenOf(s, before.segments[i - 1])]));
  return trueIntents({ ...after, segments: after.segments.map((s) => (s.intent && !s.chosen && was.has(s.id) ? { ...s, chosen: was.get(s.id) } : s)) }, words);
}
