// Where one picture blends into the next (a dissolve), found from small grey
// frames of the whole video. Pure: no file, no tool, no model.
//
// Why: the reader finds a shot change only where the picture changes all at
// once (ffmpeg's scene score over 0.3 between two frames, ./readFile.ts). An
// edit that dissolves between its shots has no such frame. On Noah's own
// hand-cut reel (13 seconds, at least five shots) the highest score between
// two frames was 0.10 and the reader measured 0 cuts (2026-12-05). The score
// between neighbouring frames cannot tell a dissolve from movement either: on
// that reel the camera's movement in the first shot scores as high as its
// dissolves do.
//
// What tells them apart is what a dissolve IS: for its length, every frame is
// a mix of the picture before it and the picture after it, with more of the
// second in each frame. So for a moment t, with A the frame a little before
// and B the frame a little after:
//   - A and B are different pictures (far apart, and not the same picture
//     made brighter or darker);
//   - every frame between them is close to (1 - a) * A + a * B for some share
//     `a` (the share that best explains it is found by least squares, and the
//     part of the frame it does not explain is small);
//   - the share rises from frame to frame and does not fall;
//   - it rises over several frames, not in one (one frame is a cut; a cut
//     with two or three frames blended by the camera or the encoder passes as
//     a very short blend, which is still one change of shot).
// The moments that pass, next to one another, are one change, and it is
// measured again as a whole: from the frame before it to the frame after it
// every frame is still a mix of those two; it lasts no longer than a blend
// does; and before it and after it the picture changes from frame to frame
// much less than inside it (a picture that goes on changing at the same rate,
// a slow zoom or a drift, is movement, however much each short stretch of it
// looks like a mix).
// A camera that moves, a zoom, something crossing the picture: the frames
// between are not a mix of the two ends, and the unexplained part is large.
//
// What this does NOT find, and nothing here claims to:
//   - a dissolve between two shots that both move a lot (the movement is the
//     unexplained part; on the same reel two dissolves inside a shot of a
//     moving hand are missed);
//   - a wipe, a slide, a push, a whip pan, a zoom transition: none is a mix;
//   - a dissolve that takes longer than about a second and a half (a dip
//     through black can be longer: each of its two fades is held to that
//     length, and the dark between them can last any time);
//   - a dissolve between two dark pictures, or two with little contrast: the
//     two must differ by enough to tell a mix from noise;
//   - a change that leaves most of the picture as it was. That is on purpose:
//     a title or a graphic fading in over less than about three fifths of
//     the picture is not a change of shot. (One that covers more than that is
//     counted: the picture has all but been replaced.) It also means a
//     dissolve between two pictures that are alike over two fifths of the
//     frame or more is not found;
//   - slow changes that run straight into one another with no moment of rest
//     between: a picture that never settles is taken for movement. (Two
//     short ones that do pass, with no rest between them, are kept as one.)
//   - a fade in from black at the start or out to black at the end, which is
//     not a change of shot. A dip to black (or white) BETWEEN two pictures is
//     found, as one change, however long the dark lasts, as long as every
//     frame between the two fades is flat (one colour: no picture);
//   - what kind of transition it is. A time and a rough length are all that
//     is kept.
// The thresholds are SOCIA's own, set on that one real reel and on pictures
// made for the tests. They were not tuned on a customer's videos.

export const BLEND = {
  /** The small grey frames the reader makes for this: their size, and the most a second. */
  width: 32,
  height: 56,
  maxFps: 30,
  /** Videos longer than this are not looked through (the frames would be too many to hold). */
  maxSec: 180,
  /** How far before and after a moment the two end frames are taken, in seconds. */
  reachSec: 0.27,
  /** The two ends count as different pictures from this mean difference of grey levels (0 to 255) up. */
  minApart: 12,
  /** ... and only when they are not the same picture brighter or darker: their correlation is under this. */
  maxAlike: 0.9,
  /** The most of a frame's change a mix of the two ends may leave unexplained (0 to 1). */
  maxUnexplained: 0.3,
  /** ... and a little more over the whole change, whose two ends are further apart than any one moment's. */
  maxUnexplainedWhole: 0.38,
  /** The share of the second picture may fall back by no more than this from one frame to the next. */
  slack: 0.08,
  /** A frame whose grey levels spread less than this (standard deviation) is flat: black, white, one colour. */
  flat: 6,
  /** ... or, at the end of a change, with no more than this share of the detail (spread) of the picture at the other end. */
  faded: 0.25,
  /** One mix of two pictures (a dissolve, or one fade of a dip) that takes longer than this is not kept. */
  longestSec: 1.6,
  /**
   * A change of shot changes the picture all over. The frame is cut into squares of this many pixels a side, and at
   * least this share of them must differ between the two ends (each by half of `minApart` or more). A title or a
   * graphic fading in over a picture changes only where it sits.
   */
  square: 4,
  allOver: 0.6,
  /** The picture holds before and after a blend: its usual change from frame to frame there is no more than this share of the change inside the blend. */
  holds: 0.75,
  /** Two blends this close together are one. */
  joinSec: 0.4,
  /** ... and so are two with no more than this between the end of one and the start of the next. */
  restSec: 0.1,
  /** A blend is not kept this close to a cut the reader already found. */
  cutSec: 0.35,
} as const;

export type Blend = {
  /** The middle of the change, in seconds from the start. */
  atSec: number;
  /** About how long the change takes, in seconds. A rough figure: never less than two frames. */
  lengthSec: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The blends in a video, from its small grey frames (`frames`: one byte a pixel, `width` x `height` a frame, `fps`
 * frames a second from the video's start). `cuts`: where the reader already found a cut; nothing is kept beside
 * one. In order of time. Never throws; nothing for frames that cannot be read as given.
 */
export function findBlends(frames: Uint8Array, a: { width: number; height: number; fps: number; cuts?: readonly number[] | null }): Blend[] {
  const n = Math.floor(a.width) * Math.floor(a.height);
  const fps = a.fps;
  if (!(n > 0) || !(fps > 0) || !Number.isFinite(fps)) return [];
  const count = Math.floor(frames.length / n);
  const reach = Math.max(3, Math.round(fps * BLEND.reachSec));
  if (count < 2 * reach + 1) return [];
  const at = (i: number) => frames.subarray(i * n, (i + 1) * n);

  // Each frame's mean and spread, once.
  const mean = new Float64Array(count);
  const spread = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const f = at(i);
    let s = 0;
    for (let p = 0; p < n; p++) s += f[p];
    const m = s / n;
    let v = 0;
    for (let p = 0; p < n; p++) v += (f[p] - m) * (f[p] - m);
    mean[i] = m;
    spread[i] = Math.sqrt(v / n);
  }
  const flat = (i: number) => spread[i] < BLEND.flat;
  // How much each frame differs from the one before it.
  const step = new Float64Array(count);
  for (let i = 1; i < count; i++) {
    const [X, Y] = [at(i - 1), at(i)];
    let d = 0;
    for (let p = 0; p < n; p++) d += Math.abs(Y[p] - X[p]);
    step[i] = d / n;
  }
  /** The middle value of the frame-to-frame change over frames i+1..j; null where there is no such frame. */
  const usual = (i: number, j: number): number | null => {
    const xs: number[] = [];
    for (let k = Math.max(1, i + 1); k <= Math.min(count - 1, j); k++) xs.push(step[k]);
    if (!xs.length) return null;
    xs.sort((x, y) => x - y);
    return xs[Math.floor(xs.length / 2)];
  };

  /**
   * Whether the frames around `t` are a mix of the frame `reach` before it and the frame `reach` after it, with more
   * of the second in each. Whether the two are different pictures (and not one picture made brighter), and whether
   * the change has a beginning and an end, is asked of the whole change (below), so each thing is decided in one place.
   */
  const blendAt = (t: number): boolean => {
    const A = at(t - reach);
    const B = at(t + reach);
    let apart = 0;
    let den = 0;
    for (let p = 0; p < n; p++) { const d = B[p] - A[p]; apart += Math.abs(d); den += d * d; }
    if (apart / n < BLEND.minApart || den === 0) return false;
    let prev = 0;
    let mixed = 0;
    for (let k = t - reach + 1; k < t + reach; k++) {
      const K = at(k);
      let num = 0;
      for (let p = 0; p < n; p++) num += (K[p] - A[p]) * (B[p] - A[p]);
      const share = num / den;
      let left = 0;
      let whole = 0;
      for (let p = 0; p < n; p++) { const d = B[p] - A[p]; left += Math.abs(K[p] - A[p] - share * d); whole += Math.abs(d); }
      if (left / whole > BLEND.maxUnexplained) return false;
      if (share < prev - BLEND.slack) return false;
      if (share > 0.1 && share < 0.9) mixed++;
      prev = Math.max(prev, share);
    }
    // At least two frames that are really a mix: fewer is a cut (with, at most, one frame the camera or the encoder blended).
    return mixed >= 2;
  };

  // Runs of moments that pass. Each run is one change, measured again as a whole: from the frame before the run's
  // first window to the frame after its last.
  type Found = { start: number; end: number; from: "picture" | "flat"; into: "picture" | "flat" };
  const found: Found[] = [];
  const whole = (first: number, last: number): Found | null => {
    const [ia, ib] = [first - reach, last + reach];
    if ((ib - ia) / fps > BLEND.longestSec + 2 * BLEND.reachSec) return null;
    const A = at(ia);
    const B = at(ib);
    let den = 0;
    let apart = 0;
    for (let p = 0; p < n; p++) { const d = B[p] - A[p]; den += d * d; apart += Math.abs(d); }
    apart /= n;
    if (den === 0 || apart < BLEND.minApart) return null;
    // An end is "flat" when it is one colour, or so faded that it has a quarter of the other end's detail or less:
    // where one fade runs straight into the next, the frame the first one ends on is already a trace of the second
    // picture, and it is still the dark middle of a dip, not a picture.
    const faded = (i: number, other: number) => flat(i) || spread[i] < BLEND.faded * spread[other];
    const [fa, fb] = [faded(ia, ib), faded(ib, ia)];
    if (!fa && !fb) {
      // Different all over, not only where something was laid on the picture.
      const [w, h, q] = [Math.floor(a.width), Math.floor(a.height), BLEND.square];
      let squares = 0;
      let changed = 0;
      for (let y = 0; y + q <= h; y += q) for (let x = 0; x + q <= w; x += q) {
        let d = 0;
        for (let yy = y; yy < y + q; yy++) for (let xx = x; xx < x + q; xx++) d += Math.abs(B[yy * w + xx] - A[yy * w + xx]);
        squares++;
        if (d / (q * q) >= BLEND.minApart / 2) changed++;
      }
      if (squares && changed / squares < BLEND.allOver) return null;
      let cov = 0;
      for (let p = 0; p < n; p++) cov += (A[p] - mean[ia]) * (B[p] - mean[ib]);
      if (cov / (n * spread[ia] * spread[ib]) >= BLEND.maxAlike) return null;
    }
    // Every frame of the whole stretch is a mix of its two ends, and the frames that are really a mix give its length.
    let [start, end] = [-1, -1];
    for (let k = ia + 1; k < ib; k++) {
      const K = at(k);
      let num = 0;
      for (let p = 0; p < n; p++) num += (K[p] - A[p]) * (B[p] - A[p]);
      const share = num / den;
      let left = 0;
      let all = 0;
      for (let p = 0; p < n; p++) { const d = B[p] - A[p]; left += Math.abs(K[p] - A[p] - share * d); all += Math.abs(d); }
      if (left / all > BLEND.maxUnexplainedWhole) return null;
      if (share > 0.05 && share < 0.95) { if (start < 0) start = k; end = k; }
    }
    if (start < 0) return null;
    // The change has a beginning and an end: before it and after it the picture changes from frame to frame much
    // less than it does inside. A picture that goes on changing at the same rate (a slow zoom, a drift) is
    // movement, however much each short stretch of it looks like a mix. The middle value is used so that the next
    // change beginning soon after does not count against this one. (A flat end is the middle of a dip.)
    let inside = 0;
    for (let k = start; k <= end + 1 && k < count; k++) inside += step[k];
    inside /= end - start + 2;
    const [before, after] = [usual(ia - reach, ia), usual(ib, ib + reach)];
    if ((!fa && before != null && before > BLEND.holds * inside) || (!fb && after != null && after > BLEND.holds * inside)) return null;
    return { start: start - 0.5, end: end + 0.5, from: fa ? "flat" : "picture", into: fb ? "flat" : "picture" };
  };
  let first = -1;
  for (let t = reach; t <= count - reach; t++) {
    const ok = t < count - reach && blendAt(t);
    if (ok && first < 0) first = t;
    if (!ok && first >= 0) { const f = whole(first, t - 1); if (f) found.push(f); first = -1; }
  }

  // A fade to a flat picture and the next fade from one are one change, from the start of the first to the end of
  // the second, however long the flat picture is held, as long as nothing else is shown between them. A fade with
  // no partner (in from black at the start, out to black at the end) is not a change of shot.
  const flatBetween = (from: number, to: number) => { for (let i = Math.max(0, Math.ceil(from)); i <= Math.min(count - 1, Math.floor(to)); i++) if (!flat(i)) return false; return true; };
  const out: Blend[] = [];
  for (let i = 0; i < found.length; i++) {
    const f = found[i];
    if (f.from === "picture" && f.into === "picture") { out.push({ atSec: (f.start + f.end) / 2 / fps, lengthSec: (f.end - f.start) / fps }); continue; }
    const next = found[i + 1];
    if (f.from === "picture" && f.into === "flat" && next && next.from === "flat" && next.into === "picture" && flatBetween(f.end + 1, next.start - 1)) {
      out.push({ atSec: (f.start + next.end) / 2 / fps, lengthSec: (next.end - f.start) / fps });
      i++;
    }
  }

  // Close ones are one: two whose middles are close, and two whose stretches touch, overlap or have less than a
  // moment of rest between them (one change that the steps above saw in two parts). So the blends handed back are
  // always apart from one another: by BLEND.restSec or a hair under it once the times are rounded to hundredths,
  // and never by less than the frame plan needs to put a moment just outside one. None is kept beside a cut the
  // reader found.
  const cuts = (a.cuts ?? []).filter((c) => Number.isFinite(c));
  const joined: Blend[] = [];
  for (const b of out) {
    const last = joined[joined.length - 1];
    if (last && (b.atSec - last.atSec <= BLEND.joinSec || b.atSec - b.lengthSec / 2 - (last.atSec + last.lengthSec / 2) <= BLEND.restSec)) {
      const [start, end] = [Math.min(last.atSec - last.lengthSec / 2, b.atSec - b.lengthSec / 2), Math.max(last.atSec + last.lengthSec / 2, b.atSec + b.lengthSec / 2)];
      last.atSec = (start + end) / 2;
      last.lengthSec = end - start;
    } else joined.push({ ...b });
  }
  return joined
    .filter((b) => !cuts.some((c) => Math.abs(c - b.atSec) <= BLEND.cutSec + b.lengthSec / 2))
    // The length is rounded down, so that rounding never makes two stretches meet that were apart.
    .map((b) => ({ atSec: r2(b.atSec), lengthSec: Math.max(r2(2 / fps), Math.floor(b.lengthSec * 100) / 100) }));
}
