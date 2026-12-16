// SOCIA's corrections to its own video, put on the cut (make-review route). applyOps leaves lines, sounds and graphics
// placed by time at their old seconds when a shot before them is shortened or taken out, which would put them on other
// words: the very fault the review looks for. Here they go with the moment they were on. Pure.
import type { PlaylistTrack } from "./audioOps";
import { fitTextToShots } from "./cutCheck";
import { applyOps, type EditOp, type InstructClip } from "./instruct";
import { nextMoment } from "./keepWords";
import { linesAfterCut } from "./lineTiming";
import type { Edl } from "./types";

const RETIMES: EditOp["op"][] = ["trim_cut", "remove_cut", "move_cut", "speed"];

/** `ops` in the order parseLook gives them (inOrder): numbers and times are those of the cut as the reviewer saw it. */
export function applyOwnFixes(edl: Edl, ops: EditOp[], clips: InstructClip[], audio: { playlist?: PlaylistTrack[] } = {}): { edl: Edl; done: string[]; skipped: string[] } {
  // First what stays in place, on the cut as it was described; then the shots, and everything on them goes along.
  const a = applyOps(edl, ops.filter((o) => !RETIMES.includes(o.op)), clips, audio);
  const timed = ops.filter((o) => RETIMES.includes(o.op));
  if (!timed.length) return { edl: a.edl, done: a.done, skipped: a.skipped };
  const b = applyOps({ ...a.edl, text: [] }, timed, clips, audio);
  const at = (t: number) => nextMoment(a.edl, b.edl, t) ?? t;
  const next: Edl = { ...b.edl, text: linesAfterCut(a.edl, b.edl) };
  if (next.scenes) next.scenes = next.scenes.map((s) => (s.atSec != null ? { ...s, atSec: at(s.atSec) } : s));
  if (next.broll) next.broll = next.broll.map((x) => ({ ...x, at: at(x.at) }));
  if (next.audioMix) next.audioMix = { ...next.audioMix, clips: next.audioMix.clips.map((c) => (c.src.kind === "sfx" ? { ...c, at: at(c.at) } : c)) };
  return { edl: fitTextToShots(next).edl, done: [...a.done, ...b.done], skipped: [...a.skipped, ...b.skipped] };
}
