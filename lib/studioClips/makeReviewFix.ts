// SOCIA's corrections to its own video, put on the cut (make-review route). applyOps leaves lines, sounds and graphics
// placed by time at their old seconds when a shot before them is shortened or taken out, which would put them on other
// words: the very fault the review looks for. Here they go with the moment they were on. Pure.
import type { PlaylistTrack } from "./audioOps";
import { fitTextToShots } from "./cutCheck";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { nextMoment } from "./keepWords";
import { ownTime } from "./lineTiming";
import { outputSecAt, outputSpans } from "./outputTime";
import { minReadSec } from "./pacing";
import { timeline } from "./timeline";
import type { Edl } from "./types";

/** A correction leaves at least this much of the video. Less is another video, which is the person's to ask for. */
const KEEP_SHARE = 0.5;
const r2 = (n: number) => Math.round(n * 100) / 100;
const RETIMES: EditOp["op"][] = ["trim_cut", "remove_cut", "move_cut", "speed"];

/** A line or a graphic carried to the new cut: the shot it is on there (`shot`), and whether what it was on is gone. */
type Place = { at: number; shot: number; from: number; /** where that shot ends, for a thing that was off by the end of its own */ to?: number; gone: boolean; /** the share of its time there is still room for */ share?: number };
/** Less than this is not a line anyone reads. */
const LINE_MIN_SEC = 1;

/**
 * The lines on their new places: in the order of the shots they are on, inside the video, and none over one it used to
 * come before or after. A line gives way to the next by ending sooner, then by starting sooner on its own shot. Where
 * there is still no room, the one whose own moment was cut goes: it would cover the words of another shot.
 */
function settled(lines: { t: Edl["text"][number]; was: Edl["text"][number]; p: Place }[], end: number): { text: Edl["text"]; off: string[] } {
  const order = [...lines].sort((x, y) => x.p.shot - y.p.shot || x.was.at - y.was.at);
  const apart = (a: Edl["text"][number], b: Edl["text"][number]) => a.end <= b.at + 0.01 || b.end <= a.at + 0.01;
  const kept: typeof lines = [], off: string[] = [];
  for (const l of order.reverse()) {
    const read = Math.max(LINE_MIN_SEC, Math.min(l.was.end - l.was.at, minReadSec(l.t.text)));
    const limit = Math.min(end, l.p.to ?? end, ...kept.filter((n) => apart(n.was, l.was)).map((n) => n.t.at));
    if (l.t.end > limit + 0.005 && !l.t.byPerson) {
      const at = Math.min(l.t.at, Math.max(l.p.from, limit - read));
      // A line SOCIA put back by hand on a moment still in the video stays, even short of room: it ends where the next starts.
      if (limit - at < Math.min(read, LINE_MIN_SEC) - 0.01) { if (l.p.gone || limit - Math.max(0, limit - read) < 0.5) { off.push(l.t.text); continue; } l.t = { ...l.t, at: r2(Math.max(0, limit - read)), end: r2(limit) }; }
      else l.t = { ...l.t, at: r2(at), end: r2(limit) };
    }
    kept.push(l);
  }
  const now = new Map(kept.map((l) => [l.was.id, l.t]));
  return { text: lines.flatMap((l) => now.get(l.was.id) ?? []), off };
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
  const spans = outputSpans(a.edl), now = outputSpans(b.edl);
  const removed = new Set(timed.flatMap((o) => (o.op === "remove_cut" ? [o.index - 1] : [])));
  const rate = (i: number) => a.edl.segments[i].motion?.speed?.rate ?? 1;
  const shotAt = (t: number) => Math.max(0, spans.findLastIndex((x) => ownTime(a.edl, t) >= x.start));
  /** The shot of the new cut that shot `i` is; -1 when it was taken out. A repair may have renumbered them, so it is found by its footage. */
  const shotNow = (i: number) => {
    const s = a.edl.segments[i];
    if (removed.has(i)) return -1;
    const same = b.edl.segments.flatMap((x, k) => (x.clipId === s.clipId && Math.min(x.out, s.out) - Math.max(x.in, s.in) > 0.05 ? [k] : []));
    return same.find((k) => b.edl.segments[k].id === s.id) ?? same[0] ?? -1;
  };
  /** Where second `t` of shot `i` is in the new cut, counted from the shot's own start there, even past its new end. */
  const within = (i: number, k: number, t: number) => now[k].start + (a.edl.segments[i].in + (t - spans[i].start) * rate(i) - b.edl.segments[k].in) / (b.edl.segments[k].motion?.speed?.rate ?? 1);
  const things = [...a.edl.text.map((t) => ({ at: t.at, end: t.end })), ...(a.edl.scenes ?? []).flatMap((x) => (x.atSec != null ? [{ at: x.atSec, end: x.atSec + x.dur }] : []))];
  /** Where a thing at `t` is now; null when it was on a shot that is gone and nothing comes after it. */
  const place = (t: number, len: number, closing = false): Place | null => {
    const i = shotAt(t), k = shotNow(i);
    if (k < 0) {
      // Its shot is gone. A closing line stays at the close; any other goes on with what comes next, if anything does.
      const to = nextMoment(a.edl, b.edl, ownTime(a.edl, t));
      if (to == null) return closing ? { at: r2(Math.max(0, Math.min(t, end - len))), shot: now.length - 1, from: 0, gone: false } : null;
      const on = Math.max(0, now.findLastIndex((x) => to >= x.start - 0.011));
      return { at: to, shot: on, from: now[on].start, gone: true };
    }
    const from = now[k].start, at = within(i, k, t), s = b.edl.segments[k], sec = a.edl.segments[i].in + Math.max(0, t - spans[i].start) * rate(i);
    const to = t + len <= spans[i].end + 0.02 ? now[k].end : undefined;
    if (sec < s.in) return { at: r2(from), shot: k, from, to, gone: true };
    if (sec < s.out - 0.01) return { at: r2(outputSecAt(b.edl, k, sec)), shot: k, from, to, gone: false };
    // Its moment was cut off the end of a shot that is still there: it stays on that shot, moved back with what else was
    // there, one after the other; where they are longer than the shot, each gets its share of it.
    const cut = things.filter((x) => shotAt(x.at) === i && within(i, k, x.at) >= now[k].end - 0.01).map((x) => [within(i, k, x.at), within(i, k, x.end)]);
    const lo = Math.min(at, ...cut.map((x) => x[0])), hi = Math.max(at + len, ...cut.map((x) => x[1]));
    const share = Math.min(1, (now[k].end - from) / (hi - lo));
    return { at: r2(now[k].end - (hi - at) * share), shot: k, from, to, gone: true, share };
  };
  const at = (t: number, len: number): number | null => place(t, len)?.at ?? null;
  const gone: string[] = [];
  const lines = a.edl.text.flatMap((t) => {
    const p: Place | null = t.byPerson ? { at: t.at, shot: Math.max(0, now.findLastIndex((x) => t.at >= x.start - 0.011)), from: 0, gone: false } : place(t.at, t.end - t.at, t.role === "cta");
    if (!p) { gone.push(`took off "${t.text.slice(0, 60)}" with its cut`); return []; }
    const len = (t.end - t.at) * (p.share ?? 1);
    // Inside the video: one that would run past the end comes back with its time to be read.
    const to = Math.min(p.at, Math.max(0, end - Math.min(len, LINE_MIN_SEC)));
    return [{ was: t, p, t: Math.abs(to - t.at) < 0.02 && t.end <= end && !p.share ? t : { ...t, at: r2(to), end: r2(Math.min(end, to + len)) } }];
  });
  const set = settled(lines, r2(end));
  for (const t of set.off) gone.push(`took off "${t.slice(0, 60)}": its moment was cut and the next line needs the time`);
  const next: Edl = { ...b.edl, text: set.text };
  // A designed animation is counted with the others by the make screen (designMade.ts), never said twice.
  if (next.scenes) next.scenes = next.scenes.flatMap((x) => { if (x.atSec == null) return [x]; const to = at(x.atSec, x.dur); if (to == null) { if (!(x.motion && b.edl.read)) gone.push("took off a graphic with its cut"); return []; } return [{ ...x, atSec: to }]; });
  if (next.broll) next.broll = next.broll.flatMap((x) => { const to = at(x.at, 1); return to == null ? [] : [{ ...x, at: to }]; });
  if (next.audioMix) next.audioMix = { ...next.audioMix, clips: next.audioMix.clips.flatMap((c) => { if (c.src.kind !== "sfx") return [c]; const to = at(c.at, c.dur); return to == null ? [] : [{ ...c, at: to }]; }) };
  // Each line is on its own shot now. One that came on close to the new cut is not sent over it: only its end is fitted.
  const fitted = fitTextToShots(next).edl;
  const text = fitted.text.map((t, i) => (t.at === next.text[i].at ? t : next.text[i]));
  return { edl: { ...fitted, text }, done: [...a.done, ...b.done, ...gone], skipped: [...a.skipped, ...b.skipped] };
}
