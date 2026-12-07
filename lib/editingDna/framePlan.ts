// Which frames of one video are worth looking at, chosen from what was
// already measured in it (Phase 3, part 14c). Pure: no file is opened and no
// model is asked here.
//
// Noah, 2026-12-05: "Do not simply select a fixed number of evenly spaced
// frames for every video." Select by "opening hook; scene changes; appearance
// of new text; different caption treatments; changes in composition;
// important visual moments; ending and call to action. Reuse existing media
// measurements and frame extraction infrastructure. Use adaptive sampling
// with configurable limits to balance accuracy and cost."
//
// What each of those is chosen FROM, and what cannot be known before a frame
// has been looked at:
//   opening hook           the start of the video (the reader's length and
//                          first cut): its first moment and, where the first
//                          shot is long enough, a later moment of it
//   scene changes          the reader's cut times: one frame a shot, a little
//                          after the cut so a dissolve has settled
//   changes in composition the same cuts, and extra frames inside a long shot,
//                          where the framing can change without a cut
//   appearance of new text where the text over the picture likely changes
//                          inside a shot: the reader's `likelyTextChanges`
//                          (./textChanges.ts, a detector's likelihood, not a
//                          measurement), or a caller's own `textChanges`.
//                          Where neither is known, a long shot's extra frames
//                          are the only place new text inside a shot can be
//                          caught, and the plan says so.
//   ending and call to     the last shot: a frame just before the end, and its
//   action                 first moment
//   different caption      NOT knowable from measurements. Nothing here claims
//   treatments, important  to find them: they are what the frames are looked
//   visual moments         at FOR. More shots and text changes give more
//                          chances to see them, and the plan says how much of
//                          the video it covers so a reader of the result knows.
//
// The budget is adaptive: a short video with two shots gets a handful of
// frames, a long one with forty cuts gets up to the ceiling, and what does not
// fit is dropped in a fixed order (the least informative first) and counted,
// never silently.
//
// A frame stays in the shot it is for: two moments in different shots never
// share a frame, however close (a frame just before a cut and one just after
// it show two different pictures), except in a video so short that its
// opening and ending are closer than the gap, which has room for one frame.
// So frames in two shots can sit closer together than the gap, and more
// moments are counted as left out than before. At the ceiling, a shot's only
// frame is not taken out while another frame of the same kind can be, from a
// shot that keeps one (a frozen copy of the plan before this change,
// ./framePlan.main.fixture.ts, holds the test that no video now has fewer
// shots with a frame). Where dissolves overlap one another, which the reader
// never gives, more frames can fall inside one than before.
//
// Changes of text are placed last, and never move, replace or relabel a frame
// chosen for anything else: before the ceiling is applied, the plan's other
// frames are exactly those of the plan without them. A change is looked at
// in its own shot, a little after it; it joins a close frame of that shot
// taken at or after the change (which shows it), is looked at just past a
// close frame taken before the change (which does not), and has no frame of
// its own where its shot has no room, which the plan says.
//
// A flood of changes of text (captions that change word by word can give one
// every half second, a few hundred in a long video): at most a quarter of the
// ceiling's frames (TEXT_SHARE; 4 of 16) are given to changes of text ahead of
// the shots, chosen evenly from all of them, and any more only where there is
// room once every other kind of moment has its frame; the opening and the
// ending are kept longest. Where the plan without them has a frame in every
// shot, one frame of each shot is kept before any change of text, so a plan
// with them has a frame in every shot too. Where the plan without them already
// missed shots, changes of text can cost a shot its frame.

import type { Measurements } from "./types";

export const FRAME_WHY = ["opening", "opening_hold", "shot", "text_change", "long_shot", "ending", "ending_start"] as const;
export type FrameWhy = (typeof FRAME_WHY)[number];

/** Why a frame is kept before another when the ceiling is reached: the lower the number, the longer it is kept. */
const RANK: Record<FrameWhy, number> = { opening: 0, ending: 1, text_change: 2, shot: 3, opening_hold: 4, ending_start: 5, long_shot: 6 };
/**
 * Where changes of text are known and the plan without them has a frame in every shot: one frame of each shot (the
 * one of the best kind in it) is kept after the opening and the ending and before any change of text, so changes of
 * text never cost a shot its only frame. (Ranks from here on are RANK's, moved one along to make room.)
 */
const RANK_KEEP = 2;
/** The rank of a change of text past those that stand ahead of the shots: after every other kind. */
const RANK_MORE_TEXT = 8;
/** The most of the ceiling's frames that changes of text are given ahead of the shots, as a share (never fewer than one). */
export const TEXT_SHARE = 0.25;

export type FrameLimits = {
  /** The most frames one video is given. */
  maxFrames: number;
  /** The fewest, where the video is long enough to hold them `minGapSec` apart. */
  minFrames: number;
  /**
   * Two moments of one shot closer than this show the same thing; one frame is kept, with both reasons. (Moments in
   * two shots are never one frame, however close; except in a video whose opening and ending are themselves closer
   * than this, which has room for one frame only.)
   */
  minGapSec: number;
  /** How long after a cut a shot's frame is taken, so a dissolve or a whip has settled. */
  settleSec: number;
  /** How far from the very start and the very end the first and the last frame are taken (a black first frame says nothing). */
  edgeSec: number;
  /** A shot at least this long gets extra frames inside it, one every `longShotEverySec`. */
  longShotSec: number;
  longShotEverySec: number;
  /** A first shot at least this long gets a second frame: the hook is often a line that arrives after the first beat. */
  openingHoldSec: number;
};

export const FRAME_LIMITS: FrameLimits = { maxFrames: 16, minFrames: 3, minGapSec: 0.5, settleSec: 0.3, edgeSec: 0.2, longShotSec: 6, longShotEverySec: 4, openingHoldSec: 2 };
/** The hard ends a caller's limits are held to, whatever is asked: a plan is never empty by setting, and never unbounded. */
export const FRAME_LIMIT_ENDS = { maxFrames: [1, 60], minFrames: [1, 60], minGapSec: [0.1, 10], settleSec: [0, 2], edgeSec: [0, 2], longShotSec: [1, 600], longShotEverySec: [0.5, 600], openingHoldSec: [0.5, 60] } as const satisfies Record<keyof FrameLimits, readonly [number, number]>;

export type PlannedFrame = {
  /** Seconds from the start, to two places. */
  atSec: number;
  /** Every reason this moment was chosen, in FRAME_WHY's order. */
  why: FrameWhy[];
  /** Which shot it is in, counted from 0; null when the video's cuts are not known. */
  shot: number | null;
};

export type FramePlan = {
  frames: PlannedFrame[];
  /** How many chosen moments were left out because the ceiling was reached, by their first reason. */
  dropped: Partial<Record<FrameWhy, number>>;
  /** How many shots the video has where its cuts are known, and how many of them hold at least one frame. */
  shots: { known: number | null; covered: number | null };
  /** What a reader of the result must know about the plan, in sentences. */
  notes: string[];
};

export const FRAME_NOTES = {
  noLength: "The video's length is not known, so no frame was chosen.",
  tooShort: "The video is too short to take a frame from.",
  noCuts: "Where the picture changes was not measured for this video, so frames were spread through it instead of taken from each shot.",
  partCuts: (sec: number) => `Where the picture changes was measured over the first ${sec} seconds only; after that, frames were spread through the rest.`,
  noText: "Changes to on-screen text within a shot were not looked for, so new text inside a shot can be missed.",
  textCrowded: (n: number) => (n === 1 ? "One change to on-screen text got no frame of its own: the frames near it in its shot came before it." : `${n} changes to on-screen text got no frame of their own: the frames near them in their shots came before them.`),
  dropped: (n: number, max: number) => `${n} chosen ${n === 1 ? "moment was" : "moments were"} left out to stay within ${max} frames.`,
  notAll: (covered: number, known: number) => `${covered} of ${known} shots have a frame.`,
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A caller's limits, each held inside its hard ends; anything that is not a finite number is the default. */
export function frameLimits(over: Partial<FrameLimits> = {}): FrameLimits {
  const out = { ...FRAME_LIMITS };
  for (const k of Object.keys(FRAME_LIMITS) as (keyof FrameLimits)[]) {
    const v = over[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = clamp(v, FRAME_LIMIT_ENDS[k][0], FRAME_LIMIT_ENDS[k][1]);
  }
  out.maxFrames = Math.floor(out.maxFrames);
  out.minFrames = Math.min(out.maxFrames, Math.floor(out.minFrames));
  return out;
}

type Chosen = { atSec: number; why: FrameWhy };

/**
 * The frames to look at in one video.
 *
 * `m`: the video's measurements as the reader stored them (./measure.ts), whose `likelyTextChanges` are used when
 * they are there. `textChanges`: seconds where on-screen text changes, from a caller that has its own; given, even as
 * null (not known), it is used instead of the measurements'.
 */
/** How far past the end of a blend (or before its start) a moment moved out of it is put, in seconds. */
const BLEND_EDGE_SEC = 0.05;

/** What a frame plan is made from: the video's length and changes of shot, and which of them are blends where that is known. */
export type Planned = Pick<Measurements, "durationSec" | "cutTimes" | "cutScanSec"> & Partial<Pick<Measurements, "blendTimes" | "blendSec" | "likelyTextChanges">>;

export function planFrames(m: Planned, opts: { limits?: Partial<FrameLimits>; textChanges?: number[] | null } = {}): FramePlan {
  const L = frameLimits(opts.limits);
  const length = m.durationSec;
  if (length == null || !Number.isFinite(length)) return { frames: [], dropped: {}, shots: { known: null, covered: null }, notes: [FRAME_NOTES.noLength] };
  if (length <= 0) return { frames: [], dropped: {}, shots: { known: null, covered: null }, notes: [FRAME_NOTES.tooShort] };
  const notes: string[] = [];
  // No frame is taken at the very start or the very end, or outside the video.
  const edge = Math.min(L.edgeSec, length / 4);
  // Rounded down at the end, so a frame is never asked for past the video's last moment.
  const [first, last] = [r2(edge), Math.max(r2(edge), Math.floor(Math.max(edge, length - edge) * 100) / 100)];
  const inside = (t: number) => clamp(t, first, last);

  // The shots, where the cuts are known: over the whole video, or over the part the scan covered.
  const scanned = m.cutTimes ? (m.cutScanSec != null ? Math.min(m.cutScanSec, length) : length) : 0;
  // Each cut once: the same time twice would make a shot of no length.
  const cuts = Array.from(new Set((m.cutTimes ?? []).filter((t) => t > 0 && t < scanned))).sort((x, y) => x - y);
  const starts = m.cutTimes ? [0, ...cuts] : [];
  // A blend is at its middle: half of it is the start of the shot after it and half is the end of the shot before,
  // and a frame from inside it shows two pictures at once. So a shot's own picture begins and ends that much in.
  const half = new Map<number, number>();
  (m.blendTimes ?? []).forEach((t, i) => { const len = m.blendSec?.[i]; if (typeof len === "number" && len > 0) half.set(t, len / 2); });
  const shots = starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : scanned;
    const [from, to] = [start + (half.get(start) ?? 0), end - (half.get(end) ?? 0)];
    // A shot shorter than the blends at its two ends has no moment of its own: its middle is the best there is.
    return from < to ? { start: from, end: to } : { start: (start + end) / 2, end: (start + end) / 2 };
  });
  if (!m.cutTimes) notes.push(FRAME_NOTES.noCuts);
  else if (scanned < length) notes.push(FRAME_NOTES.partCuts(r2(scanned)));

  // No still is taken inside a blend, where there is a moment outside it to take instead: a moment that falls in
  // one is moved to just past its end (what the moment was chosen for, a new shot or a change of text, is there to
  // see once the blend is over), or to just before its start when there is no room after. (A video that is one
  // blend after another has nowhere else to look.)
  const spans = Array.from(half, ([t, h]) => ({ start: t - h, end: t + h })).sort((x, y) => x.start - y.start);
  const within = (t: number) => spans.find((s) => t > s.start && t < s.end);
  const clear = (t: number): number => {
    const s = within(t);
    if (!s) return t;
    const [after, before] = [Math.ceil((s.end + BLEND_EDGE_SEC) * 100) / 100, Math.floor((s.start - BLEND_EDGE_SEC) * 100) / 100];
    const free = [after, before].filter((x) => x >= first && x <= last && !within(x));
    return free.length ? free[0] : t;
  };
  const chosen: Chosen[] = [];
  // Rounded first, then moved: a moment that only rounding would carry over a blend's edge is moved out as well.
  const add = (atSec: number, why: FrameWhy) => chosen.push({ atSec: r2(clear(r2(inside(atSec)))), why });
  // A moment inside a shot, a little after it starts; the middle of a shot too short for that.
  const settled = (s: { start: number; end: number }) => (s.end - s.start > L.settleSec * 2 ? s.start + L.settleSec : (s.start + s.end) / 2);

  // The opening and the ending are taken whatever else is known.
  add(first, "opening");
  add(last, "ending");
  if (shots.length) {
    const open = shots[0];
    // A later moment of the opening shot, for a line that is held or built up there: most of the way through a
    // short one, and never later than a long shot's first extra frame would be (an hour's single shot is not
    // looked at 36 minutes in and called its opening).
    if (open.end - open.start >= L.openingHoldSec) add(Math.min(open.end - L.settleSec, open.start + Math.max(L.openingHoldSec, Math.min((open.end - open.start) * 0.6, L.longShotSec))), "opening_hold");
    shots.forEach((s, i) => {
      if (i > 0) add(settled(s), "shot");
      // A long shot can change inside itself: extra frames through it, never closer to its ends than a frame would already be.
      if (s.end - s.start >= L.longShotSec) for (let t = s.start + L.longShotEverySec; t < s.end - L.minGapSec; t += L.longShotEverySec) add(t, "long_shot");
    });
    const end = shots[shots.length - 1];
    if (scanned >= length && shots.length > 1 && end.end - end.start > L.minGapSec * 2) add(settled(end), "ending_start");
  }
  // Past what the scan covered, or with no cuts at all: spread through it, as often as a long shot is looked at.
  if (scanned < length) for (let t = Math.max(scanned, first) + L.longShotEverySec; t < last - L.minGapSec; t += L.longShotEverySec) add(t, "long_shot");
  // Which shot a moment is in, by the changes of shot themselves (a dissolve at its middle; past what the scan
  // covered, all one stretch). Two moments in different shots never share a frame: a frame stays in the shot it is for.
  const shotAt = (t: number) => { let [lo, hi] = [0, cuts.length]; while (lo < hi) { const mid = (lo + hi) >> 1; if (cuts[mid] <= t) lo = mid + 1; else hi = mid; } return lo; };
  // Where the opening's and the ending's own moments (each moved out of a dissolve) fall.
  const [openAt, endAt] = [chosen.find((c) => c.why === "opening")!.atSec, chosen.find((c) => c.why === "ending")!.atSec];
  const tiny = Math.abs(endAt - openAt) < L.minGapSec;

  // The moments chosen for their own sake (so a frame added only to reach the fewest can be told from them).
  const chosenAt = new Set(chosen.map((c) => c.atSec));
  // One frame for moments of one shot that show the same thing: the earliest of them, with every reason.
  chosen.sort((a, b) => a.atSec - b.atSec || RANK[a.why] - RANK[b.why]);
  // `ahead`: a change of text in it stands ahead of the shots.
  type Merged = { atSec: number; why: Set<FrameWhy>; ahead: boolean };
  let merged: Merged[] = [];
  for (const c of chosen) {
    const prev = merged[merged.length - 1];
    // (A video whose opening and ending are closer than the gap is one frame, as it always was: there is no room
    // for two, whichever shots they are in.)
    if (prev && c.atSec - prev.atSec < L.minGapSec && (tiny || shotAt(c.atSec) === shotAt(prev.atSec))) prev.why.add(c.why);
    else merged.push({ atSec: c.atSec, why: new Set([c.why]), ahead: false });
  }
  // The last frame is the ending's: where the ending joined an earlier moment, that moment is moved to the ending's.
  const tail = merged[merged.length - 1];
  if (tail.why.has("ending")) tail.atSec = merged.length > 1 ? last : tail.atSec;

  // Too few for a video with room for more: spread the rest through the widest gaps (before any change of text is
  // placed, so the frames chosen for anything else do not depend on the text).
  while (merged.length < L.minFrames) {
    let at = -1, gap = L.minGapSec * 2;
    for (let i = 0; i + 1 < merged.length; i++) if (merged[i + 1].atSec - merged[i].atSec > gap) { gap = merged[i + 1].atSec - merged[i].atSec; at = i; }
    if (at < 0) break;
    // The middle of the gap, moved out of a blend if it falls in one; a moment that then sits on a frame already
    // there adds nothing, and the plan stays short of the fewest instead of looking inside the blend.
    const mid = r2(clear(r2((merged[at].atSec + merged[at + 1].atSec) / 2)));
    if (mid - merged[at].atSec < L.minGapSec || merged[at + 1].atSec - mid < L.minGapSec) break;
    merged.splice(at + 1, 0, { atSec: mid, why: new Set<FrameWhy>(["long_shot"]), ahead: false });
  }
  // Still too few, though a stretch between two chosen frames could hold more of those added frames spread evenly
  // than its middles did (frames in two shots can now sit closer than the gap, which leaves wide stretches the
  // halving above cannot use): spread them evenly through it, each still the gap from the next.
  const filler = new Set<Merged>(merged.filter((f) => f.why.size === 1 && f.why.has("long_shot") && !chosenAt.has(f.atSec)));
  while (merged.length < L.minFrames) {
    // Each stretch between two chosen frames, with how many added frames it could hold, most room first.
    const spans: { from: number; to: number; fits: number }[] = [];
    for (let i = 0; i < merged.length; ) {
      let j = i + 1;
      while (j < merged.length && filler.has(merged[j])) j++;
      if (j >= merged.length) break;
      const fits = Math.floor((merged[j].atSec - merged[i].atSec) / L.minGapSec) - 1;
      if (fits > j - i - 1) spans.push({ from: i, to: j, fits });
      i = j;
    }
    spans.sort((x, y) => (y.fits - (y.to - y.from - 1)) - (x.fits - (x.to - x.from - 1)) || x.from - y.from);
    let done = false;
    for (const sp of spans) {
      const [a, b] = [merged[sp.from].atSec, merged[sp.to].atSec];
      const had = sp.to - sp.from - 1;
      // As many as it holds and are wanted, else fewer, where a dissolve moves one too close to another.
      for (let want = Math.min(sp.fits, had + L.minFrames - merged.length); want > had && !done; want--) {
        const times = Array.from({ length: want }, (_, k) => r2(clear(r2(a + ((b - a) * (k + 1)) / (want + 1)))));
        const all = [a, ...times, b];
        if (all.some((t, k) => k > 0 && t - all[k - 1] < L.minGapSec)) continue;
        const fresh = times.map((t) => ({ atSec: t, why: new Set<FrameWhy>(["long_shot"]), ahead: false }));
        fresh.forEach((f) => filler.add(f));
        merged.splice(sp.from + 1, had, ...fresh);
        done = true;
      }
      if (done) break;
    }
    if (!done) break;
  }

  // Changes of text come last, and never move, replace or relabel a frame chosen for anything else. Each is looked
  // at a little after it (`settleSec`), in the shot it happened in (no later than just before that shot ends). It
  // joins a frame of the same shot that is close and was taken at or after the change, since that frame shows what
  // changed; a frame taken before the change does not, so the change is then looked at just past that frame, or not
  // at all where there is no room in its shot.
  const text = opts.textChanges !== undefined ? opts.textChanges : m.likelyTextChanges ?? null;
  let crowded = 0;
  if (Array.isArray(text)) {
    const times = text.filter((t) => Number.isFinite(t) && t >= 0 && t <= length).sort((a, b) => a - b);
    // The ones that stand ahead of the shots: all of them up to the share, else that many spread evenly through them.
    const share = Math.max(1, Math.floor(L.maxFrames * TEXT_SHARE));
    const firstOnes = new Set(times.length <= share ? times.map((_, i) => i) : Array.from({ length: share }, (_, i) => Math.floor(((i + 0.5) * times.length) / share)));
    // The frames are kept in order, so those near a moment are found by halving, not by looking at all of them.
    const firstFrom = (x: number) => { let [lo, hi] = [0, merged.length]; while (lo < hi) { const mid = (lo + hi) >> 1; if (merged[mid].atSec < x) lo = mid + 1; else hi = mid; } return lo; };
    const nearOf = (x: number, k: number) => {
      const out: Merged[] = [];
      // The window is a hair wider than the gap, so the one test that decides (the distance, as a difference) is the
      // same whether a frame sits exactly the gap away or not: sums and differences of seconds do not always agree.
      for (let i = firstFrom(x - L.minGapSec - 1e-6); i < merged.length && merged[i].atSec <= x + L.minGapSec + 1e-6; i++) if (Math.abs(merged[i].atSec - x) < L.minGapSec && shotAt(merged[i].atSec) === k) out.push(merged[i]);
      return out;
    };
    times.forEach((t, i) => {
      const ahead = firstOnes.has(i);
      // A video with room for one frame only: the change joins it if it shows the change, and has none otherwise.
      if (tiny) {
        const only = merged.find((f) => f.atSec >= t);
        if (only) { only.why.add("text_change"); only.ahead ||= ahead; } else crowded++;
        return;
      }
      // A change during a dissolve is the shot's after it, where it can first be seen whole.
      const during = within(t);
      const k = shotAt(during ? during.end : t);
      // The latest moment of the change's own shot: just before its own picture ends (a dissolve at its end included).
      const shotEnd = shots.length && k < shots.length ? shots[k].end : length;
      const latest = Math.floor((shotEnd - BLEND_EDGE_SEC) * 100) / 100;
      const at = (x: number) => r2(clear(r2(inside(x))));
      const fits = (x: number) => x >= t && shotAt(x) === k && (x <= latest || latest < t) && !within(x);
      let want = at(t + L.settleSec);
      if (!fits(want)) want = at(Math.max(t, Math.min(t + L.settleSec, latest)));
      if (!fits(want)) { crowded++; return; }
      const place = (x: number): boolean => {
        const near = nearOf(x, k);
        const showing = near.filter((f) => f.atSec >= t).sort((a, b) => Math.abs(a.atSec - x) - Math.abs(b.atSec - x));
        if (showing.length) { showing[0].why.add("text_change"); showing[0].ahead ||= ahead; return true; }
        if (near.length) return false;
        merged.splice(firstFrom(x), 0, { atSec: x, why: new Set<FrameWhy>(["text_change"]), ahead });
        return true;
      };
      if (place(want)) return;
      // Only frames from before the change are close: just past the latest of them, if that is still in the shot.
      const before = Math.max(...nearOf(want, k).map((f) => f.atSec));
      const later = at(before + L.minGapSec);
      if (!(fits(later) && place(later))) crowded++;
    });
    if (crowded) notes.push(FRAME_NOTES.textCrowded(crowded));
  } else notes.push(FRAME_NOTES.noText);
  merged = merged.filter((f) => f.why.size);

  // Too many: the least informative kind goes first. Within a kind, the one that leaves the smallest hole is taken
  // out, one at a time, so what is kept stays spread through the whole video. (Taking them all out at once by their
  // first gaps dropped everything from the end: a 90 second video with a cut a second kept the first 16 seconds.)
  // The last shot whose own picture has begun by `t` (found by halving: a plan can weigh tens of thousands of moments).
  const shotOf = (t: number): number | null => {
    if (!shots.length || t >= scanned) return null;
    let [lo, hi] = [0, shots.length - 1];
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (t >= shots[mid].start) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const rankOf = (f: { ahead: boolean }, w: FrameWhy) => (w === "text_change" && !f.ahead ? RANK_MORE_TEXT : RANK[w] >= RANK_KEEP ? RANK[w] + 1 : RANK[w]);
  // The frame of each shot that is kept before changes of text, where the plan without them covers every shot.
  const keepers = new Set<Merged>();
  if (Array.isArray(text) && text.length && merged.length > L.maxFrames) {
    const plain = planFrames(m, { limits: opts.limits, textChanges: [] });
    if (plain.shots.known != null && plain.shots.covered === plain.shots.known) {
      const kindOf = (f: Merged) => Math.min(...Array.from(f.why).filter((w) => w !== "text_change").map((w) => RANK[w]));
      const bestIn = new Map<number, Merged>();
      for (const f of merged) {
        const k = shotOf(f.atSec);
        if (k == null || !Number.isFinite(kindOf(f))) continue;
        const had = bestIn.get(k);
        if (!had || kindOf(f) < kindOf(had)) bestIn.set(k, f);
      }
      for (const f of bestIn.values()) keepers.add(f);
    }
  }
  const best = (f: Merged) => Math.min(...Array.from(f.why).map((w) => rankOf(f, w)), keepers.has(f) ? RANK_KEEP : Infinity);
  const dropped: Partial<Record<FrameWhy, number>> = {};
  let kept = merged;
  if (kept.length > L.maxFrames) {
    // Each frame's kind is worked out once; how many of each kind are left is counted as they go. The frames are
    // kept as a chain (each knows the one before and after it that is still in), and each kind has a heap of its
    // frames by the hole taking them out would leave, so the next one to go is found without looking at them all:
    // at the loosest limits there can be tens of thousands to choose among.
    const n = kept.length;
    const rank = kept.map(best);
    const before = Array.from({ length: n }, (_, i) => i - 1);
    const after = Array.from({ length: n }, (_, i) => i + 1);
    const inPlan = new Array<boolean>(n).fill(true);
    /** The stretch with no frame in it that taking this one out would leave. */
    const hole = (i: number) => (after[i] < n ? kept[after[i]].atSec : length) - (before[i] >= 0 ? kept[before[i]].atSec : 0);
    type Entry = { hole: number; i: number };
    // The smallest hole first; among equal holes the earliest frame.
    const less = (a: Entry, b: Entry) => a.hole < b.hole || (a.hole === b.hole && a.i < b.i);
    const heaps: Entry[][] = Array.from({ length: RANK_MORE_TEXT + 1 }, () => []);
    const push = (h: Entry[], e: Entry) => {
      h.push(e);
      for (let c = h.length - 1; c > 0; ) { const p = (c - 1) >> 1; if (!less(h[c], h[p])) break; [h[c], h[p]] = [h[p], h[c]]; c = p; }
    };
    const pop = (h: Entry[]): Entry | undefined => {
      const top = h[0];
      const end = h.pop();
      if (end && h.length) {
        h[0] = end;
        for (let p = 0; ; ) { const l = 2 * p + 1, r = l + 1; let m = p; if (l < h.length && less(h[l], h[m])) m = l; if (r < h.length && less(h[r], h[m])) m = r; if (m === p) break; [h[p], h[m]] = [h[m], h[p]]; p = m; }
      }
      return top;
    };
    const left: number[] = Array.from({ length: RANK_MORE_TEXT + 1 }, () => 0);
    for (let i = 0; i < n; i++) { left[rank[i]]++; push(heaps[rank[i]], { hole: hole(i), i }); }
    // How many frames each shot still has: a shot's only frame is not taken out while another frame of the same kind
    // can be, from a shot that keeps one (so a ceiling costs as few shots their frame as it can).
    const shotOfFrame = kept.map((f) => shotOf(f.atSec));
    const inShot = new Map<number, Set<number>>();
    shotOfFrame.forEach((k, i) => { if (k != null) { if (!inShot.has(k)) inShot.set(k, new Set()); inShot.get(k)!.add(i); } });
    const only = (i: number) => shotOfFrame[i] != null && inShot.get(shotOfFrame[i]!)!.size === 1;
    // How many frames of each kind could go without leaving a shot with none.
    const spare: number[] = Array.from({ length: RANK_MORE_TEXT + 1 }, () => 0);
    for (let i = 0; i < n; i++) if (!only(i)) spare[rank[i]]++;
    let out = 0;
    let count = n;
    while (count > L.maxFrames) {
      let worst = left.length - 1;
      while (worst > 0 && left[worst] === 0) worst--;
      // An entry written before a neighbour went holds a hole that is no longer the frame's: it is passed over
      // (the frame's entry with its hole as it now stands was added when the neighbour went).
      // A shot's only frame is set aside while another of the kind can go; set-aside entries are put back after.
      const aside: Entry[] = [];
      let top = pop(heaps[worst]);
      while (top && (!inPlan[top.i] || top.hole !== hole(top.i) || (spare[worst] > 0 && only(top.i)))) {
        if (inPlan[top.i] && top.hole === hole(top.i)) aside.push(top);
        top = pop(heaps[worst]);
      }
      if (!top) top = aside.shift();
      for (const e of aside) push(heaps[worst], e);
      if (!top) break;
      const gone = top.i;
      if (!only(gone)) spare[rank[gone]]--;
      const k = shotOfFrame[gone];
      if (k != null) {
        const rest = inShot.get(k)!;
        rest.delete(gone);
        // The one frame left in that shot can no longer go without leaving it with none.
        if (rest.size === 1) spare[rank[rest.values().next().value!]]--;
      }
      inPlan[gone] = false;
      const [b, a] = [before[gone], after[gone]];
      if (b >= 0) after[b] = a;
      if (a < n) before[a] = b;
      if (b >= 0) push(heaps[rank[b]], { hole: hole(b), i: b });
      if (a < n) push(heaps[rank[a]], { hole: hole(a), i: a });
      left[worst]--;
      count--;
      const w = worst === RANK_KEEP ? FRAME_WHY.filter((x) => kept[gone].why.has(x)).sort((a, b) => RANK[a] - RANK[b])[0] : FRAME_WHY.find((x) => kept[gone].why.has(x) && rankOf(kept[gone], x) === worst)!;
      dropped[w] = (dropped[w] ?? 0) + 1;
      out++;
    }
    notes.push(FRAME_NOTES.dropped(out, L.maxFrames));
    kept = kept.filter((_, i) => inPlan[i]);
  }

  const frames: PlannedFrame[] = kept.map((f) => ({ atSec: f.atSec, why: FRAME_WHY.filter((w) => f.why.has(w)), shot: shotOf(f.atSec) }));
  const known = m.cutTimes && scanned >= length ? shots.length : null;
  const covered = known == null ? null : new Set(frames.map((f) => f.shot).filter((s) => s != null)).size;
  if (known != null && covered != null && covered < known) notes.push(FRAME_NOTES.notAll(covered, known));
  return { frames, dropped, shots: { known, covered }, notes };
}
