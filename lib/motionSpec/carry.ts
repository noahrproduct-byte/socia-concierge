// Designed moments that were paid for stay with the footage they were drawn for: when SOCIA corrects its own cut, or
// the same video is made again, a shot trimmed earlier moves everything after it, and the save's own rule (the same
// cut up to that second, scenes.ts keepMotion) would drop every later design. Here a design goes where its moment went,
// and only while the footage under it still plays as it did. Pure.
import { nextMoment } from "@/lib/studioClips/keepWords";
import { clipSecAt } from "@/lib/studioClips/motion";
import { coverSpans } from "@/lib/studioClips/oneClip";
import type { EdlScene } from "@/lib/studioClips/scenes";
import { timeline } from "@/lib/studioClips/timeline";
import { runOf, withRun, type MotionRun, type Shelved } from "./run";
import type { Edl } from "@/lib/studioClips/types";

const STEP_SEC = 0.1;
/** Two frames: cuts are kept in hundredths and drawn in frames. */
const SAME_SEC = 0.07;

/** What is on screen at a second of the video: the clip, the second of it, and whether the footage is covered. */
function shownAt(edl: Edl) {
  const tl = timeline(edl), covers = coverSpans(edl);
  return (sec: number) => {
    const i = tl.segments.findLastIndex((s) => s.startSec <= sec + 0.001);
    const s = tl.segments[i];
    const frame = s ? Math.round((sec - s.startSec) * edl.fps) : 0;
    if (!s || frame > s.durationFrames) return null;
    return { clipId: s.clipId, clipSec: clipSecAt(s, frame), covered: covers.some((c) => sec >= c.at - 0.05 && sec < c.end - 0.05) };
  };
}

/** The same footage plays for `dur` seconds from `a` in one cut and from `b` in the other. */
export function sameFootage(was: Edl, a: number, now: Edl, b: number, dur: number): boolean {
  const before = shownAt(was), after = shownAt(now);
  for (let t = 0; t < dur; t += STEP_SEC) {
    const x = before(a + t), y = after(b + t);
    if (!x || !y || x.clipId !== y.clipId || x.covered !== y.covered || Math.abs(x.clipSec - y.clipSec) > SAME_SEC) return false;
  }
  return true;
}

/** The designed moments of `was` at their place in `now`; one whose footage is gone or changed is left out, and so is
 *  every one when the frame has another shape: they were drawn, and checked against the face, for the old one. */
export function carriedDesigns(was: Edl, now: Edl): EdlScene[] {
  if (Math.abs(was.width / was.height - now.width / now.height) > 0.01) return [];
  return (was.scenes ?? []).flatMap((s) => {
    if (!s.motion || s.kind !== "line" || s.atSec == null) return [];
    const at = nextMoment(was, now, s.atSec);
    return at != null && sameFootage(was, s.atSec, now, at, s.dur) ? [{ ...s, atSec: at }] : [];
  });
}

export const designsIn = (e: Edl | null | undefined): EdlScene[] => (e?.scenes ?? []).filter((s) => s.motion);

/** Most designs kept aside on one cut, the newest first. */
const SHELF_MAX = 12;
/** The cut a design was drawn for, as carrying it needs it: the footage and the frame, none of the words or records. */
export function footageOf(e: Edl): Edl {
  const { scenes: _s, decision: _d, qc: _q, brief: _b, broll: _r, soundtrack: _t, audioMix: _a, voiceover: _v, motionRun: _m, makeSaved: _k, ...rest } = e as Edl & { motionRun?: MotionRun; makeSaved?: true };
  void [_s, _d, _q, _b, _r, _t, _a, _v, _m, _k];
  return { ...rest, text: [], notes: [], caption: "", captions: null } as Edl;
}
/** One design wherever it sits: the drawing itself, not its place, its id or whether it was reviewed. */
const sameAs = (s: EdlScene): string => { const { reviewed: _r, ...spec } = s.motion as { reviewed?: boolean }; void _r; return JSON.stringify([s.text, s.dur, spec]); };
const hashed = (t: string): string => { let h = 5381; for (const c of t) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
/** The same designs, however placed: what a review's one claim is for. */
export const drawingsKey = (designs: EdlScene[]): string => `${designs.length}-${hashed(designs.map(sameAs).sort().join("|"))}`;
/** A design told by its drawing and its words: where it sits and how long it stays may have changed with the cut. */
const drawn = (s: EdlScene): string => { const { reviewed: _r, ...spec } = s.motion as { reviewed?: boolean }; void _r; return JSON.stringify([s.text, spec]); };
/** Which designs a screen has on the last copy of the cut the server gave it: sent with its save (savedDesigns `seen`). */
export const designsSeen = (e: Edl | null | undefined): string[] => (e?.scenes ?? []).filter((s) => s.motion).map((s) => hashed(drawn(s)));
const without = (pools: Shelved[], on: EdlScene[]): Shelved[] => { const have = new Set(on.map(sameAs)); return pools.map((p) => ({ ...p, scenes: p.scenes.filter((s) => !have.has(sameAs(s))) })); };
const shelfOf = (pools: Shelved[]): { shelf?: Shelved[] } => { let room = SHELF_MAX; const shelf = pools.flatMap((p) => { const scenes = p.scenes.slice(0, Math.max(0, room)); room -= scenes.length; return scenes.length ? [{ ...p, scenes }] : []; }); return shelf.length ? { shelf } : {}; };
/** The designs on a stored cut, as a shelf entry. */
const onCut = (e: Edl): Shelved => ({ from: footageOf(e), scenes: designsIn(e), ...(runOf(e)?.state === "designed" ? { due: true as const } : {}) });

/**
 * The cut with every paid design that fits it: those of the cut it takes the place of, then what is on the shelf. What
 * does not fit stays on the shelf. `place` puts designs on a cut that has none. Nothing is placed where the person
 * chose no graphics; everything is put aside.
 */
export function withPaidDesigns(edl: Edl, stored: Edl, place: (bare: Edl, designs: EdlScene[]) => Edl, extra: Shelved[] = []): Edl {
  const run = runOf(edl);
  if (!run) return edl;
  const here = onCut(stored), pools = [here, ...extra, ...(runOf(stored)?.shelf ?? []).filter((p) => !p.off)].filter((p) => p.scenes.length);
  const { lost: _l, shelf: _s, ...same } = run; void [_l, _s];
  const bare: Edl = { ...edl, scenes: (edl.scenes ?? []).filter((s) => !s.motion) };
  if (!bare.scenes!.length) delete bare.scenes;
  if (run.state === "skipped") return withRun(bare, { ...same, ...shelfOf(pools) });
  const back: EdlScene[] = [], due = new Set<string>();
  for (const p of pools) for (const s of carriedDesigns({ ...p.from, scenes: p.scenes }, edl)) {
    if (back.some((b) => b.atSec! < s.atSec! + s.dur && s.atSec! < b.atSec! + b.dur)) continue;
    back.push(s);
    if (p.due) due.add(sameAs(s));
  }
  const on = back.length ? place(bare, back) : bare, kept = designsIn(on), left = without(pools, kept);
  // Those on the last version, or just finished for it: what was already on the shelf was said when it went there.
  const missing = left.filter((p) => p.from === here.from || extra.some((x) => x.from === p.from)).reduce((n, p) => n + p.scenes.length, 0);
  const state = run.state === "fresh" || run.state === "running" ? run.state : kept.some((s) => due.has(sameAs(s))) ? "designed" : "done";
  return withRun(on, { ...same, state, ...(missing ? { lost: missing } : {}), ...shelfOf(left) });
}

/**
 * The designs of a cut saved over the stored one. `socia`: SOCIA's own correction of the cut it is making; else a save
 * of the person's. A design still on the cut sent stays with its footage, wherever that moved; where its footage no
 * longer plays as it did it is kept aside, for the next make to take back (`lost` counts it, so it can be said). One
 * the cut sent no longer has was taken off: by SOCIA, it is kept aside in case the correction is taken back (`off`); by
 * the person, it is gone. `seen`: the designs the screen had (designsSeen); one it never had (the
 * answer was lost on the way, another tab made the video again) was never taken off by anyone. `unseen`: no list came,
 * and the cut was made before any design landed.
 */
export function savedDesigns(edl: Edl, sent: EdlScene[] | undefined, stored: Edl, by: { socia: boolean; seen?: string[]; unseen?: boolean }): Edl {
  const run = runOf(edl), all = runOf(stored)?.shelf ?? [], off = all.filter((p) => p.off), shelf = all.filter((p) => !p.off), here = onCut(stored);
  const fits = (p: Shelved) => carriedDesigns({ ...p.from, scenes: p.scenes }, edl);
  const carried = [...carriedDesigns(stored, edl), ...(by.socia ? off : shelf).flatMap(fits)];
  const unseen = (s: EdlScene) => (by.seen ? !by.seen.includes(hashed(drawn(s))) : Boolean(by.unseen));
  const asked = new Set((sent ?? []).filter((s) => s.motion).map(drawn)), wanted = (s: EdlScene) => unseen(s) || asked.has(drawn(s));
  const scenes = keepDesigns([...(sent ?? []), ...carriedDesigns(stored, edl).filter(unseen)], edl.scenes, carried);
  const on: Edl = scenes ? { ...edl, scenes } : edl;
  if (!run) return on;
  const { shelf: _s, lost: _l, ...same } = run; void [_s, _l];
  const [gone] = without([here], designsIn(on)), kept = gone.scenes.filter(wanted), taken = gone.scenes.filter((s) => !wanted(s));
  const put = without([{ ...here, scenes: kept }, ...(by.socia ? [{ ...here, scenes: taken, off: true as const }] : []), ...off, ...shelf], designsIn(on));
  return withRun(on, { ...same, ...(kept.length ? { lost: kept.length } : run.lost && by.socia ? { lost: run.lost } : {}), ...shelfOf(put) });
}

/** A design's review that ended after its cut had moved on: each verdict reaches the design where it is now, on the cut or the shelf. */
export function lateVerdicts(stored: Edl, was: EdlScene[], now: (EdlScene | null)[]): Edl {
  const said = new Map(was.map((s, i) => [sameAs(s), now[i] ?? null]));
  const told = (s: EdlScene): EdlScene[] => { if (!s.motion || !said.has(sameAs(s))) return [s]; const v = said.get(sameAs(s)); return v ? [{ ...v, id: s.id, atSec: s.atSec }] : []; };
  const run = runOf(stored);
  // Only the designs this review saw are no longer due one: another on the shelf, never looked at, still is.
  const shelf = (run?.shelf ?? []).flatMap((p) => {
    const { due: _d, ...rest } = p; void _d;
    if (!p.due) return [{ ...rest, scenes: p.scenes.flatMap(told) }];
    const heard = p.scenes.filter((s) => said.has(sameAs(s)));
    return [{ ...rest, scenes: heard.flatMap(told) }, { ...p, scenes: p.scenes.filter((s) => !said.has(sameAs(s))) }].filter((x) => x.scenes.length);
  });
  const out: Edl = stored.scenes ? { ...stored, scenes: stored.scenes.flatMap(told) } : stored;
  if (!run) return out;
  const { shelf: _s, ...same } = run; void _s;
  return withRun(out, { ...same, ...shelfOf(shelf) });
}

/**
 * The scenes of SOCIA's own corrected cut with its designs still on them. Only a design the cut sent still has is kept
 * (one the correction took off stays off), and the design itself is always the stored one, never what was sent.
 */
export function keepDesigns(sent: EdlScene[] | undefined, kept: EdlScene[] | undefined, carried: EdlScene[]): EdlScene[] | undefined {
  const asSent = (sent ?? []).filter((s) => s.motion && s.atSec != null), left = [...carried];
  if (!asSent.length) return kept;
  const out = [...(kept ?? [])];
  for (const s of asSent) {
    const k = left.findIndex((c) => c.text === s.text && Math.abs(c.atSec! - s.atSec!) < 0.15);
    if (k < 0) continue;
    const [c] = left.splice(k, 1);
    // The save leaves a design it does not find on the stored cut as a plain line, or drops it: it goes back either way.
    const at = out.findIndex((x) => x.text === s.text && x.atSec != null && Math.abs(x.atSec - s.atSec!) < 0.15);
    if (at < 0) out.push(c);
    else if (!out[at].motion) out[at] = { ...out[at], atSec: c.atSec, dur: c.dur, motion: c.motion, ...(c.beat ? { beat: true as const } : {}) };
  }
  return out.length ? out : kept;
}
