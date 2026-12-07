// Where the text laid over the picture likely changes inside a shot, found
// from small grey frames of the whole video. Pure: no file, no tool, no model,
// no reading of letters.
//
// Why: the frame plan (./framePlan.ts) takes a frame a little after each
// change of shot, and a look at those frames is what finds the text on screen.
// A caption that is replaced, appears or goes away while the shot goes on has
// no change of shot to be caught by. This finds such moments so the plan can
// take a frame just after each.
//
// What it is: a LIKELIHOOD that the text over the picture changed at a moment,
// not a measurement of text. Nothing here reads a letter or knows that a shape
// is a letter. It finds a pattern that edit text usually makes and most of a
// picture does not, and anything else that makes the same pattern is taken for
// text too. No accuracy is known for it: it was never run on videos whose
// changes of text were marked by a person.
//
// The pattern. Text added in an edit is drawn on top of the picture: it holds
// perfectly still while the picture under it moves or not, and its strokes are
// sharp, light against dark, packed close together along a line. The frames
// are small (about 180 by 320 for a 9:16 video), grey, six a second. Over a
// stretch of three frames (half a second), a pixel is
//   - still when its grey level moves by no more than 14 (of 255);
//   - a still stroke edge when it is still and, in every one of the frames,
//     its grey level differs from one of its four nearest neighbours' by 90
//     or more.
// At a moment, with the stretch before it and the stretch after it:
//   - a pixel that is still on both sides at about the same grey level (within
//     30) has not changed;
//   - any other pixel APPEARED when it is a still stroke edge after, and WENT
//     when it is one before;
//   - the frame is cut into squares of 10 pixels a side, and a square holds
//     changed text when a fifth or more of its pixels appeared (or a fifth or
//     more went): the strokes of a word fill a square that densely; the edges
//     of a hand, a table, a pizza and a box, on the one real reel this was
//     tried on, filled at most a fifth;
//   - a change is kept only when such squares lie side by side along a row,
//     three or more of them: a line of text, about a sixth of the frame wide in
//     a 9:16 video, a short word at caption size.
// What is refused, so that it is not taken for text:
//   - a change of shot: a change any of whose moments has a stretch that
//     reaches a cut or a dissolve the reader found (or comes within a tenth of
//     a second of one) is not given at all. A new caption that comes with a new
//     shot is the shot's, and the plan already looks just after it;
//   - a change all over the picture: when more than half of the squares
//     changed (a tenth of their pixels or more), the picture changed (a cut the
//     reader missed, a flash), not its text;
//   - a picture that comes to rest or starts to move: when the share of the
//     frame that holds still changes by more than three tenths across the
//     moment, whatever looks new may be the picture settling, and nothing is
//     taken from that moment;
//   - a change of light: a square whose still pixels that changed rise and fall
//     together (their grey levels before and after correlate by 0.9 or more,
//     over 20 pixels or more) is the same picture lit differently.
// When: text that appeared is given at the first frame that shows it whole;
// text that went, at the first frame without it. A change in the first half
// second is given at half a second, the first moment with a stretch before it.
// Changes closer together than half a second are one, at the first.
//
// What this does NOT find, and nothing here claims to:
//   - text that moves with the picture or across it (a sign the camera pans
//     past, a title that drifts or scrolls, text tracked onto something that
//     moves): it never holds still;
//   - text that is on screen for less than half a second, unless part of what
//     is drawn holds still for longer. Captions that change word by word several
//     times a second are found as a run of changes no two closer than half a
//     second, wherever part of what is drawn (often the dark edge round the
//     letters, where one word overlaps the next) holds still that long; which
//     words changed, and how many changes there really were, is not known. Where
//     nothing holds still that long, nothing is found;
//   - a change of text within about half a second of a cut or a dissolve the
//     reader found, or at the moment the picture starts or stops moving (it can
//     then also be given a few tenths of a second early);
//   - small text (under about three squares of a line), thin or faint text, or
//     text with little contrast against what is behind it;
//   - a change of colour, size or style of text that stays where it was: only
//     where strokes appear or go is seen;
//   - text that fades in or out over more than a few frames is found once it
//     holds still, not when it began to come.
// What it cannot tell apart, and so does not try to:
//   - text added in the edit from text in the scene: a sign, a label, a screen
//     in the picture that appears, goes or stops moving while the rest of the
//     picture keeps doing what it did is taken for text that changed, and so is
//     anything else drawn sharp, light against dark and close together (a
//     graphic, a logo, a sticker, a fence or a grille that holds still);
//   - burned-in subtitles from any other edit text: all of it is text here;
//   - what goes from what is covered: a band or a box that slides over the
//     picture makes the picture's own edges go, which is given as a change
//     (a lower third that slides in can be given twice: as it begins to cover
//     the picture and as it comes to rest);
//   - a change of text from a change of a graphic with fine detail.
// The thresholds are SOCIA's own. They were set on one real reel (Noah's hand
// cut, 13 seconds: two captions, an end card, and dissolves) and on frames made
// for the tests. They were not tuned on a customer's videos, and how often real
// footage gives a false change, or misses a real one, is not known.

export const TEXT = {
  /** The small grey frames the reader makes for this: about this many pixels each, in the video's own shape (180 by 320 for 9:16). */
  area: 57_600,
  /** Frames a second. */
  fps: 6,
  /** Videos longer than this are not looked through (the frames would be too many to hold). */
  maxSec: 180,
  /** How long the picture is looked at on each side of a moment, in seconds: text has to hold for this long to be seen. */
  holdSec: 0.5,
  /** A pixel holds still over a stretch when its grey level (0 to 255) moves by no more than this. */
  still: 14,
  /** ... and is a stroke's edge when, in every frame of the stretch, its grey level differs from a neighbour's by this much or more. */
  edge: 90,
  /** The side of the squares the frame is cut into, in pixels. */
  square: 10,
  /** A pixel that holds still on both sides of a moment, with grey levels no further apart than this, has not changed. */
  same: 30,
  /** A square is the same picture lit differently when at least this many of its pixels hold still on both sides and their grey levels correlate by this much or more. */
  litPixels: 20,
  alike: 0.9,
  /** A square holds changed text when at least this share of its pixels appeared or went. */
  dense: 0.2,
  /** A change is kept only with at least this many such squares side by side in one row. */
  line: 3,
  /** A square changed at all with this share of its pixels or more ... */
  some: 0.1,
  /** ... and a change over more than this share of the squares is the picture's, not its text's. */
  allOver: 0.5,
  /** The share of the frame that holds still may change by no more than this across a moment. */
  settle: 0.3,
  /** Two changes closer than this, in seconds, are one: the first. */
  joinSec: 0.5,
  /** How far from a cut, or from either end of a dissolve, the stretches around a moment must stay, in seconds. */
  shotSec: 0.1,
} as const;

/** The size of the small frames for a picture of `width` by `height`: about TEXT.area pixels, the same shape, even sides. Null for a size that is not one. */
export function textFrameSize(width: number | null | undefined, height: number | null | undefined): { width: number; height: number } | null {
  if (typeof width !== "number" || typeof height !== "number" || !(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return null;
  const scale = Math.sqrt(TEXT.area / (width * height));
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(width * scale), height: even(height * scale) };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The moments, in seconds from the start and in order, where the text over the picture likely changes inside a
 * shot: the first frame that shows the change. From the video's small grey frames (`frames`: one byte a pixel,
 * `width` x `height` a frame, `fps` frames a second from the video's start). `cuts`: where the reader found the
 * picture change all at once; `blends`: the dissolves it found. No moment is given near either. `stop`: asked
 * between moments; once it says yes, the search ends and null is given (nothing found so far is kept). Never
 * throws; nothing for frames that cannot be read as given.
 */
export function findTextChanges(frames: Uint8Array, a: { width: number; height: number; fps: number; cuts?: readonly number[] | null; blends?: readonly { atSec: number; lengthSec: number }[] | null; stop?: () => boolean }): number[] | null {
  const [w, h] = [Math.floor(a.width), Math.floor(a.height)];
  const n = w * h;
  const fps = a.fps;
  if (!(w >= 3 && h >= 3) || !(fps > 0) || !Number.isFinite(fps)) return [];
  const count = Math.floor(frames.length / n);
  const hold = Math.max(2, Math.round(fps * TEXT.holdSec));
  const q = TEXT.square;
  const [across, down] = [Math.floor(w / q), Math.floor(h / q)];
  if (count < 2 * hold || across < TEXT.line || down < 1) return [];

  // Each frame's edges: how far each pixel's grey level is from the furthest of its four nearest neighbours'.
  const edges = new Map<number, Uint8Array>();
  const edgesOf = (i: number): Uint8Array => {
    let g = edges.get(i);
    if (g) return g;
    const f = frames.subarray(i * n, (i + 1) * n);
    g = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const v = f[p];
      g[p] = Math.max(Math.abs(v - f[p + 1]), Math.abs(v - f[p - 1]), Math.abs(v - f[p + w]), Math.abs(v - f[p - w]));
    }
    edges.set(i, g);
    return g;
  };
  // What each pixel does over the stretch of `hold` frames from frame `s`: 1 it holds still; 2 it is also a stroke's
  // edge in every frame. With its average grey level, and the share of the frame that holds still.
  type Stretch = { flags: Uint8Array; mean: Uint8Array; still: number };
  const stretches = new Map<number, Stretch>();
  const stretch = (s: number): Stretch => {
    let st = stretches.get(s);
    if (st) return st;
    const flags = new Uint8Array(n);
    const lo = new Uint8Array(n).fill(255);
    const hi = new Uint8Array(n);
    const least = new Uint8Array(n).fill(255);
    const sum = new Uint32Array(n);
    for (let k = s; k < s + hold; k++) {
      const f = frames.subarray(k * n, (k + 1) * n);
      const g = edgesOf(k);
      for (let p = 0; p < n; p++) {
        const v = f[p];
        if (v < lo[p]) lo[p] = v;
        if (v > hi[p]) hi[p] = v;
        if (g[p] < least[p]) least[p] = g[p];
        sum[p] += v;
      }
    }
    const mean = new Uint8Array(n);
    let still = 0;
    for (let p = 0; p < n; p++) {
      mean[p] = Math.round(sum[p] / hold);
      if (hi[p] - lo[p] <= TEXT.still) { flags[p] = least[p] >= TEXT.edge ? 3 : 1; still++; }
    }
    st = { flags, mean, still: still / n };
    stretches.set(s, st);
    return st;
  };

  // The stretches of time a moment may not reach: each cut, and each dissolve from end to end, with a margin.
  const shots: [number, number][] = [];
  for (const c of a.cuts ?? []) if (Number.isFinite(c)) shots.push([c - TEXT.shotSec, c + TEXT.shotSec]);
  for (const b of a.blends ?? []) if (Number.isFinite(b?.atSec) && Number.isFinite(b?.lengthSec)) shots.push([b.atSec - Math.max(0, b.lengthSec) / 2 - TEXT.shotSec, b.atSec + Math.max(0, b.lengthSec) / 2 + TEXT.shotSec]);
  const nearShot = (t: number) => { const [from, to] = [(t - hold) / fps, (t + hold - 1) / fps]; return shots.some(([s, e]) => e >= from && s <= to); };

  const [came, gone, both] = [new Uint16Array(across * down), new Uint16Array(across * down), new Uint16Array(across * down)];
  const [dense, some] = [TEXT.dense * q * q, TEXT.some * q * q];
  /** Whether a row of the frame has TEXT.line squares side by side that changed densely. */
  const aLine = (cells: Uint16Array) => {
    for (let cy = 0; cy < down; cy++) {
      let run = 0;
      for (let cx = 0; cx < across; cx++) { run = cells[cy * across + cx] >= dense ? run + 1 : 0; if (run >= TEXT.line) return true; }
    }
    return false;
  };
  /**
   * Whether, in square `c`, the pixels that hold still on both sides and changed their grey level rise and fall
   * together: one picture, lit differently. (Pixels that did not change say nothing either way and are left out.)
   */
  const lit = (B: Stretch, A: Stretch, c: number): boolean => {
    const x0 = (c % across) * q;
    const y0 = Math.floor(c / across) * q;
    let k = 0, sb = 0, sa = 0, sbb = 0, saa = 0, sab = 0;
    for (let y = y0; y < y0 + q; y++) for (let x = x0; x < x0 + q; x++) {
      const p = y * w + x;
      if (!(B.flags[p] & 1) || !(A.flags[p] & 1)) continue;
      const u = B.mean[p], v = A.mean[p];
      if (Math.abs(u - v) <= TEXT.same) continue;
      k++; sb += u; sa += v; sbb += u * u; saa += v * v; sab += u * v;
    }
    if (k < TEXT.litPixels) return false;
    const cov = sab / k - (sb / k) * (sa / k);
    const vb = sbb / k - (sb / k) * (sb / k), va = saa / k - (sa / k) * (sa / k);
    return vb > 0 && va > 0 && cov / Math.sqrt(vb * va) >= TEXT.alike;
  };
  // The moments at which text appeared, and those at which text went, each as a frame number: the moment between
  // that frame and the one before it.
  const appears: number[] = [];
  const goes: number[] = [];
  for (let t = hold; t + hold <= count; t++) {
    // A stop that cannot answer is a stop.
    try { if (a.stop?.()) return null; } catch { return null; }
    // Free what no later moment needs.
    for (const k of stretches.keys()) if (k < t - hold) stretches.delete(k);
    for (const k of edges.keys()) if (k < t - hold) edges.delete(k);
    const [B, A] = [stretch(t - hold), stretch(t)];
    if (Math.abs(A.still - B.still) > TEXT.settle) continue;
    came.fill(0);
    gone.fill(0);
    both.fill(0);
    const bf = B.flags, af = A.flags, bm = B.mean, am = A.mean;
    for (let y = 0; y < down * q; y++) {
      const row = Math.floor(y / q) * across;
      for (let x = 0; x < across * q; x++) {
        const p = y * w + x;
        const b = bf[p], f = af[p];
        // A pixel that holds still on both sides at about the same grey level has not changed.
        if ((b & 1) !== 0 && (f & 1) !== 0 && Math.abs(bm[p] - am[p]) <= TEXT.same) continue;
        if ((f & 2) === 0 && (b & 2) === 0) continue;
        const c = row + Math.floor(x / q);
        if (f & 2) came[c]++;
        if (b & 2) gone[c]++;
        both[c]++;
      }
    }
    // A change of light: in a square whose pixels that hold still on both sides are the same picture made brighter or
    // darker (their grey levels before and after rise and fall together), nothing appeared or went. Only a square that
    // changed enough to count is asked.
    for (let c = 0; c < both.length; c++) if (both[c] >= some && lit(B, A, c)) { came[c] = 0; gone[c] = 0; both[c] = 0; }
    let changed = 0;
    for (const c of both) if (c >= some) changed++;
    if (changed > TEXT.allOver * across * down) continue;
    if (aLine(came)) appears.push(t);
    if (aLine(gone)) goes.push(t);
  }

  // One change is seen at several moments in a row, `hold` of them when it is sudden. Text that appeared is seen from
  // the first frame that shows it whole, so it is given at the first of them. Text that went is seen from the moment
  // whose stretch after first holds a frame without it, `hold` - 1 frames before that frame, so it is given that many
  // frames after the first. A change any of whose moments reaches a cut or a dissolve is the change of shot's, and
  // is not given at all (a change that runs straight on from one is taken as part of it).
  const runs = (ts: number[], late: number) => {
    const out: number[] = [];
    for (let i = 0; i < ts.length; i++) {
      const start = i;
      while (i + 1 < ts.length && ts[i + 1] === ts[i] + 1) i++;
      if (!ts.slice(start, i + 1).some(nearShot)) out.push(ts[start] + late);
    }
    return out;
  };
  const all = [...runs(appears, 0), ...runs(goes, hold - 1)].sort((x, y) => x - y);
  const out: number[] = [];
  for (const t of all) if (!out.length || t / fps - out[out.length - 1] >= TEXT.joinSec) out.push(t / fps);
  return out.map(r2);
}
