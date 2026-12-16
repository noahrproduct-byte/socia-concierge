// SOCIA's corrections to its own video, put on the cut (make-review route). applyOps leaves lines, sounds and graphics
// placed by time at their old seconds when a shot before them is shortened or taken out, which would put them on other
// words: the very fault the review looks for. Here they go with the moment they were on. Pure.
import type { PlaylistTrack } from "./audioOps";
import { fitTextToShots } from "./cutCheck";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { nextMoment } from "./keepWords";
import { linesAfterCut } from "./lineTiming";
import { timeline } from "./timeline";
import type { Edl } from "./types";

/** A correction leaves at least this much of the video. Less is another video, which is the person's to ask for. */
const KEEP_SHARE = 0.5;
const RETIMES: EditOp["op"][] = ["trim_cut", "remove_cut", "move_cut", "speed"];

/** `ops` in the order parseLook gives them (inOrder): numbers and times are those of the cut as the reviewer saw it. */
export function applyOwnFixes(edl: Edl, ops: EditOp[], clips: InstructClip[], audio: { playlist?: PlaylistTrack[] } = {}): { edl: Edl; done: string[]; skipped: string[] } {
  // First what stays in place, on the cut as it was described; then the shots, and everything on them goes along.
  const a = applyOps(edl, ops.filter((o) => !RETIMES.includes(o.op)), clips, audio);
  const timed = ops.filter((o) => RETIMES.includes(o.op));
  if (!timed.length) return { edl: a.edl, done: a.done, skipped: a.skipped };
  const b = applyOps({ ...a.edl, text: [] }, timed, clips, audio);
  const end = timeline(b.edl).durationSec;
  if (end < timeline(a.edl).durationSec * KEEP_SHARE) return { edl: a.edl, done: a.done, skipped: [...a.skipped, ...b.done] };
  // What was on a shot that is gone, with nothing after it, goes with it. Only the closing line stays, at the new end.
  const at = (t: number) => nextMoment(a.edl, b.edl, t);
  const held = a.edl.text.filter((t) => t.role === "cta" || at(t.at) != null);
  const next: Edl = { ...b.edl, text: linesAfterCut({ ...a.edl, text: held }, b.edl).map((t) => (t.role === "cta" && at(a.edl.text.find((x) => x.id === t.id)!.at) == null ? { ...t, at: Math.max(0, end - (t.end - t.at)), end } : t)) };
  if (next.scenes) next.scenes = next.scenes.flatMap((s) => { if (s.atSec == null) return [s]; const t = at(s.atSec); return t == null ? [] : [{ ...s, atSec: t }]; });
  if (next.broll) next.broll = next.broll.flatMap((x) => { const t = at(x.at); return t == null ? [] : [{ ...x, at: t }]; });
  if (next.audioMix) next.audioMix = { ...next.audioMix, clips: next.audioMix.clips.flatMap((c) => { if (c.src.kind !== "sfx") return [c]; const t = at(c.at); return t == null ? [] : [{ ...c, at: t }]; }) };
  return { edl: fitTextToShots(next).edl, done: [...a.done, ...b.done], skipped: [...a.skipped, ...b.skipped] };
}
