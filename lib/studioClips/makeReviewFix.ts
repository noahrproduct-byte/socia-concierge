// SOCIA's corrections to its own video, put on the cut (make-review route). applyOps leaves lines, sounds and graphics
// placed by time at their old seconds when a shot before them is shortened or taken out, which would put them on other
// words: the very fault the review looks for. Here they go with the moment they were on. Pure.
import type { PlaylistTrack } from "./audioOps";
import { fitTextToShots } from "./cutCheck";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { nextMoment } from "./keepWords";
import { outputSpans } from "./outputTime";
import { minReadSec } from "./pacing";
import { timeline } from "./timeline";
import type { Edl } from "./types";

/** A correction leaves at least this much of the video. Less is another video, which is the person's to ask for. */
const KEEP_SHARE = 0.5;
const r2 = (n: number) => Math.round(n * 100) / 100;
const RETIMES: EditOp["op"][] = ["trim_cut", "remove_cut", "move_cut", "speed"];

/** Lines that were one after the other still are, inside the video: one that now runs into the next ends sooner, or starts sooner where it would be too short to read. */
function inARow(before: Edl["text"], after: Edl["text"], end: number): Edl["text"] {
  const was = new Map(before.map((t) => [t.id, t])), now = new Map(after.map((t) => [t.id, t]));
  const late = [...after].sort((x, y) => was.get(y.id)!.at - was.get(x.id)!.at);
  late.forEach((t, i) => {
    const limit = Math.min(end, ...late.slice(0, i).filter((n) => was.get(t.id)!.end <= was.get(n.id)!.at + 0.01).map((n) => now.get(n.id)!.at));
    if (t.end <= limit + 0.01) return;
    const to = r2(Math.max(0.5, limit)), at = r2(Math.max(0, Math.min(t.at, to - Math.min(t.end - t.at, minReadSec(t.text)))));
    now.set(t.id, { ...t, at, end: to });
  });
  return after.map((t) => now.get(t.id)!);
}

/** Lines that weren't on together still aren't, where the first can end sooner and be read: none is moved. */
function shortOfNext(before: Edl["text"], after: Edl["text"]): Edl["text"] {
  const was = new Map(before.map((t) => [t.id, t]));
  const apart = (a: string, b: string) => was.get(a)!.end <= was.get(b)!.at + 0.01 || was.get(b)!.end <= was.get(a)!.at + 0.01;
  return after.map((t) => {
    const next = Math.min(...after.filter((n) => n.id !== t.id && n.at > t.at && apart(t.id, n.id)).map((n) => n.at));
    return t.end > next && next - t.at >= minReadSec(t.text) ? { ...t, end: next } : t;
  });
}

/** `ops` in the order parseLook gives them (inOrder): numbers and times are those of the cut as the reviewer saw it. */
export function applyOwnFixes(edl: Edl, ops: EditOp[], clips: InstructClip[], audio: { playlist?: PlaylistTrack[] } = {}): { edl: Edl; done: string[]; skipped: string[] } {
  // First what stays in place, on the cut as it was described; then the shots, and everything on them goes along.
  const a = applyOps(edl, ops.filter((o) => !RETIMES.includes(o.op)), clips, audio);
  const timed = ops.filter((o) => RETIMES.includes(o.op));
  if (!timed.length) return { edl: a.edl, done: a.done, skipped: a.skipped };
  const b = applyOps({ ...a.edl, text: [] }, timed, clips, audio);
  const end = timeline(b.edl).durationSec;
  if (end < timeline(a.edl).durationSec * KEEP_SHARE) {
    // The shots stay, so what was to come off with them stays too.
    const c = applyOps(edl, ops.filter((o) => !RETIMES.includes(o.op) && !o.op.endsWith("_remove")), clips, audio);
    return { edl: c.edl, done: c.done, skipped: [...c.skipped, "more than half the video would have been cut"] };
  }
  const spans = outputSpans(a.edl);
  const removed = new Set(timed.flatMap((o) => (o.op === "remove_cut" ? [o.index - 1] : [])));
  const gone: string[] = [];
  const lost = (t: { at: number; role?: string }, closing: boolean) => nextMoment(a.edl, b.edl, t.at) == null && (closing || !removed.has(spans.findLastIndex((x) => t.at >= x.start - 0.01)));
  /** Where what stays past the new end ended: it moves back together, so two lines in a row stay in a row. */
  const over = (closing: boolean) => Math.max(end, ...a.edl.text.filter((t) => lost(t, closing && t.role === "cta")).map((t) => t.end), ...(a.edl.scenes ?? []).filter((x) => x.atSec != null && lost({ at: x.atSec }, false)).map((x) => x.atSec! + x.dur));
  /** Where a thing at `t` for `len` seconds is now; null when it was on a shot that is gone and nothing comes after it. */
  const at = (t: number, len: number, closing = false): number | null => {
    const to = nextMoment(a.edl, b.edl, t);
    if (to != null) return to;
    // Its shot was only shortened, or it is the closing line: it stays, up to the new end.
    const shot = spans.findLastIndex((x) => t >= x.start - 0.01);
    return closing || !removed.has(shot) ? r2(Math.max(0, t - Math.max(0, over(closing) - end))) : null;
  };
  const next: Edl = { ...b.edl, text: a.edl.text.flatMap((t) => {
    const len = t.end - t.at, to = at(t.at, len, t.role === "cta");
    if (to == null) { gone.push(`took off "${t.text.slice(0, 60)}" with its cut`); return []; }
    return [Math.abs(to - t.at) < 0.02 ? t : { ...t, at: to, end: r2(Math.min(end, to + len)) }];
  }) };
  // With a shot moved or taken out the lines have an order of their own now, the shots': none is moved off its shot.
  next.text = timed.some((o) => o.op === "move_cut" || o.op === "remove_cut") ? shortOfNext(a.edl.text, next.text) : inARow(a.edl.text, next.text, end);
  if (next.scenes) next.scenes = next.scenes.flatMap((x) => { if (x.atSec == null) return [x]; const to = at(x.atSec, x.dur); if (to == null) { gone.push("took off a graphic with its cut"); return []; } return [{ ...x, atSec: to }]; });
  if (next.broll) next.broll = next.broll.flatMap((x) => { const to = at(x.at, 1); return to == null ? [] : [{ ...x, at: to }]; });
  if (next.audioMix) next.audioMix = { ...next.audioMix, clips: next.audioMix.clips.flatMap((c) => { if (c.src.kind !== "sfx") return [c]; const to = at(c.at, c.dur); return to == null ? [] : [{ ...c, at: to }]; }) };
  return { edl: fitTextToShots(next).edl, done: [...a.done, ...b.done, ...gone], skipped: [...a.skipped, ...b.skipped] };
}
