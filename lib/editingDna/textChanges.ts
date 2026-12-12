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
// not a measurement of text. Nothing here reads a letter. No accuracy is known:
// it was never run on videos whose changes of text a person had marked.
//
// The rule, in plain words. Text laid over a picture holds still while the
// picture under it moves or not, and its strokes are sharp, light against dark,
// close together along a line. The picture is looked at as small grey frames
// (about 180 by 320 for 9:16), six a second, over half a second on each side of
// each moment. Where sharp strokes that held still appear or go, densely enough
// to fill a fifth of three or more small squares side by side in a row, the
// moment is a likely change of text. A moment is not taken when it is near a
// cut or a dissolve the reader found, when more than half the frame's squares
// changed from one still picture to another, when the share of the frame that
// holds still jumps (a flash, a picture starting or stopping), or when the
// still part of the picture, or a square's own pixels, got lighter or darker
// as one picture does. Every number is in TEXT below.
//
// What the tests hold (./textChanges.test.ts, by the names of its cases):
//   - text appearing on a still or a moving picture, going from one, and a
//     caption replaced in place, are found at the first frame that shows the
//     change; a change in the first half second is given at half a second;
//   - no change is given for: no text, text there all along, a cut or a
//     dissolve (told or not, on the pictures tested), a change of text less
//     than half a second before a cut or a dissolve, a still picture
//     made brighter, flashed or strobed, a picture that comes to rest or starts
//     to move, text on screen under half a second;
//   - on the pictures tested: a missed cut between two soft still pictures; a
//     still picture dimmed at once or over one or two seconds with a caption
//     held; a sign's own area dimmed at once; grain of 6 to 12 grey levels on a
//     held caption or a still sharp picture (and a caption appearing under it
//     is found);
//   - a caption over a smooth picture panning 0 to 6 pixels a frame is found
//     appearing and going; a light flicker of 1 or 2 in 100 does not hide it;
//   - captions fading in or out over up to a second on a soft, a busy or a
//     moving picture are found once;
//   - captions that change word by word give changes no two closer than half a
//     second;
//   - a lower third sliding in is given once or twice, from when it begins to
//     cover the picture to a third of a second after it comes to rest;
//   - the search stops when told and then keeps nothing.
//
// Known to be wrong (from the reviews, with their numbers; (a), (c) and (d) are
// held as they are today by tests, so a change to them shows up):
//   (a) over a MOVING picture with a caption held, a dim or a flash of the
//       whole picture is reported as the caption going: on a busy pan, 9 to
//       16 of 20 tries at 0.5 to 4 pixels a frame, even a dim to 0.8 over half
//       a second; a white flash of 1 or 2 frames, 6 of 8. Both light refusals
//       need part of the frame to hold still. So a fade to black at the end of
//       a reel over moving footage gives a false change;
//   (b) a change of light on PART of a still picture is refused only in some
//       cases: a sign's area dimmed gradually over a third to half a second, or
//       at once to below about a quarter, is reported;
//   (c) text that fades in or out over 5 frames or more over a slowly panning
//       smooth picture is often missed (over 8 frames, as few as 1 of 18 goings
//       found at 3 pixels a frame); the same caption coming and going at once is found;
//   (d) a missed cut between two soft pictures that differ in half the squares
//       or fewer, with a caption in the second, is reported (5 of 6 such pairs);
//   (e) heavy grain misses an appearing caption: at 16 grey levels it was found
//       in 8 of 12 tries, at 20 in none;
//   (f) timing: text that goes in the last half second of the video is given
//       early; a fade in over 8 frames is given a frame before it is whole
//       (over 7 frames it was given when whole); a fade out is given when it
//       begins.
// Also not found: text that moves with the picture or scrolls; small, thin or
// faint text; text replaced in place by text sharing most of its strokes; a
// change of colour or style in place. Not told apart: edit text from text in
// the scene (a sign, a clock, a fence or a grille that holds still is taken
// for text), and what goes from what is covered (a band sliding over the
// picture).
//
// What a wrong answer costs. A false change costs at most one frame of the
// look's plan (./framePlan.ts): changes of text never take more than a quarter
// of the ceiling ahead of shots, and never a shot's only frame, the opening or
// the ending where the plan without them covered every shot. A missed change
// leaves the plan as it was before this pass.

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
  /**
   * A pixel has not changed across a moment when its average grey levels on the two sides are no further apart than
   * `same`, and on each side it moves by no more than `nearlyStill` (grain and noise make a pixel that holds still
   * move a little: a still edge that only flickers has neither appeared nor gone).
   */
  same: 30,
  nearlyStill: 40,
  /**
   * A square is the same picture lit differently when at least `litPixels` of its pixels hold still on both sides,
   * their grey levels after follow those before on one straight line (darker or lighter, with more or less
   * contrast) to within `litFit` on average, and that line moves them by `litShift` or more on average (grain moves
   * pixels too, but at random, not along a line).
   */
  litPixels: 20,
  /** A lit square counts as evidence of a change of light for the moments beside it only with at least this many stroke edges in its fit. */
  litStrokes: 10,
  /** ... and a square with at least this many pixels that are no stroke edge is lit only if those moved too (by `litShift` on average). */
  litGround: 10,
  litFit: 6,
  litShift: 4,
  /** ... and the line rises: the picture after keeps at least this much, and at most this much, of the contrast it had (text that goes leaves a flat line). */
  litSlope: [0.3, 3],
  /** The picture as a whole is lit differently (the same test) only when at least this share of the frame nearly holds still on both sides outside where text may have changed. */
  relitShare: 0.1,
  /** A square holds changed text when at least this share of its pixels appeared or went. */
  dense: 0.2,
  /** A change is kept only with at least this many such squares side by side in one row. */
  line: 3,
  /** A square changed at all with this share of its pixels or more: pixels that hold still on both sides and are not what they were ... */
  some: 0.1,
  /** ... and a change over more than this share of the squares is the picture's, not its text's. */
  allOver: 0.5,
  /** The share of the frame that holds still may change by no more than this across a moment. */
  settle: 0.3,
  /** Two changes closer than this, in seconds, are one: the first. */
  joinSec: 0.5,
  /** How far from a cut, or from either end of a dissolve, the stretches around a moment must stay, in seconds. */
  shotSec: 0.1,
  /** ... and how far from a cut, or from a dissolve's whole length, a change given must be, in seconds. */
  shotGapSec: 0.5,
} as const;

/** The fewest frames a moment can be looked at in: a stretch of half a second on each side. */
export const TEXT_LEAST_FRAMES = 2 * Math.max(2, Math.round(TEXT.fps * TEXT.holdSec));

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
 * between moments; once it says yes, the search ends and null is given (nothing found so far is kept); a stop that
 * throws is a stop. Guarded: frames that are not bytes, missing options, sizes, counts and rates that are not
 * numbers or are out of range: each gives no change. Entries of the cut and dissolve lists that are not numbers are
 * skipped, and the search runs without them.
 */
export function findTextChanges(frames: Uint8Array, a: { width: number; height: number; fps: number; cuts?: readonly number[] | null; blends?: readonly { atSec: number; lengthSec: number }[] | null; stop?: () => boolean }): number[] | null {
  if (!(frames instanceof Uint8Array) || !a || typeof a !== "object") return [];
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
  type Stretch = { flags: Uint8Array; mean: Uint8Array; range: Uint8Array; still: number };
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
    const range = new Uint8Array(n);
    let still = 0;
    for (let p = 0; p < n; p++) {
      mean[p] = Math.round(sum[p] / hold);
      range[p] = hi[p] - lo[p];
      if (range[p] <= TEXT.still) { flags[p] = least[p] >= TEXT.edge ? 3 : 1; still++; }
    }
    st = { flags, mean, range, still: still / n };
    stretches.set(s, st);
    return st;
  };

  // Each change of shot as a stretch of time: a cut as a moment, a dissolve from end to end.
  const changes: [number, number][] = [];
  for (const c of Array.isArray(a.cuts) ? a.cuts : []) if (Number.isFinite(c)) changes.push([c, c]);
  for (const b of Array.isArray(a.blends) ? a.blends : []) if (b && Number.isFinite(b.atSec) && Number.isFinite(b.lengthSec)) changes.push([b.atSec - Math.max(0, b.lengthSec) / 2, b.atSec + Math.max(0, b.lengthSec) / 2]);
  // A moment whose two stretches come within TEXT.shotSec of one; and a change given within TEXT.shotGapSec of one.
  const nearShot = (t: number) => { const [from, to] = [(t - hold) / fps, (t + hold - 1) / fps]; return changes.some(([s, e]) => e + TEXT.shotSec >= from && s - TEXT.shotSec <= to); };
  const tooClose = (sec: number) => changes.some(([s, e]) => sec > s - TEXT.shotGapSec && sec < e + TEXT.shotGapSec);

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
   * Whether square `c` is the same picture lit differently: its pixels that hold still on both sides follow one
   * rising straight line from before to after (all darker or lighter, with more or less contrast) that moves them.
   * Text that appears, goes or is replaced puts pixels far off any such line, or leaves a flat one.
   */
  /**
   * The pixels a square's light is judged on: those that hold still on both sides, and every stroke edge that held
   * still on either side (whatever it did on the other). So a square whose strokes really appeared or went is judged
   * on them too, never on its background alone: a background that a slow pan or a flicker shifts evenly looks lit,
   * the strokes that came or went do not follow it.
   */
  const fitted = (B: Stretch, A: Stretch, p: number) => ((B.flags[p] & 1) !== 0 && (A.flags[p] & 1) !== 0) || (B.flags[p] & 2) !== 0 || (A.flags[p] & 2) !== 0;
  const lit = (B: Stretch, A: Stretch, c: number, still = false): { lit: boolean; strokes: boolean } => {
    const x0 = (c % across) * q;
    const y0 = Math.floor(c / across) * q;
    let k = 0, sb = 0, sa = 0, sbb = 0, sab = 0, strokes = 0, ground = 0, groundMoved = 0;
    for (let y = y0; y < y0 + q; y++) for (let x = x0; x < x0 + q; x++) {
      const p = y * w + x;
      if (!fitted(B, A, p) || (still && !((B.flags[p] & 1) !== 0 && (A.flags[p] & 1) !== 0))) continue;
      const u = B.mean[p], v = A.mean[p];
      k++; sb += u; sa += v; sbb += u * u; sab += u * v;
      if ((B.flags[p] & 2) !== 0 || (A.flags[p] & 2) !== 0) strokes++;
      else { ground++; groundMoved += Math.abs(v - u); }
    }
    if (k < TEXT.litPixels) return { lit: false, strokes: false };
    // Text fading into a still background also follows a straight line (towards the background's own level), but
    // its background does not move: a change of light moves the background too.
    if (ground >= TEXT.litGround && groundMoved / ground < TEXT.litShift) return { lit: false, strokes: false };
    // With too little background to tell, the square is judged only on pixels that hold still on both sides: a stroke
    // that mixes into a moving picture (a fade) also follows a line, towards the picture's average grey.
    if (ground < TEXT.litGround && !still) return lit(B, A, c, true);
    const vb = sbb / k - (sb / k) * (sb / k);
    // The line that best fits (one grey level throughout before: no slope can be told, so a flat one).
    const slope = vb > 1 ? (sab / k - (sb / k) * (sa / k)) / vb : 0;
    const off = sa / k - slope * (sb / k);
    let miss = 0, shift = 0;
    for (let y = y0; y < y0 + q; y++) for (let x = x0; x < x0 + q; x++) {
      const p = y * w + x;
      if (!fitted(B, A, p) || (still && !((B.flags[p] & 1) !== 0 && (A.flags[p] & 1) !== 0))) continue;
      const fit = slope * B.mean[p] + off;
      miss += Math.abs(A.mean[p] - fit);
      shift += Math.abs(fit - B.mean[p]);
    }
    return { lit: shift / k >= TEXT.litShift && slope >= TEXT.litSlope[0] && slope <= TEXT.litSlope[1] && miss / k <= TEXT.litFit, strokes: strokes >= TEXT.litStrokes };
  };
  /**
   * Whether the picture outside the squares where text may have changed was lit differently across a moment: at least
   * TEXT.relitShare of the frame (nearly) holds still on both sides there, and after follows before on one rising
   * straight line, to within TEXT.litFit, that moves it by TEXT.litShift or more on average (as for a square: `lit`).
   */
  const relit = (B: Stretch, A: Stretch): boolean => {
    const text = (c: number) => came[c] >= dense || gone[c] >= dense;
    let k = 0, sb = 0, sa = 0, sbb = 0, sab = 0;
    const take = (fn: (p: number) => void) => {
      for (let y = 0; y < down * q; y++) {
        const row = Math.floor(y / q) * across;
        for (let x = 0; x < across * q; x++) {
          if (text(row + Math.floor(x / q))) continue;
          const p = y * w + x;
          if (B.range[p] > TEXT.nearlyStill || A.range[p] > TEXT.nearlyStill) continue;
          fn(p);
        }
      }
    };
    take((p) => { const u = B.mean[p], v = A.mean[p]; k++; sb += u; sa += v; sbb += u * u; sab += u * v; });
    if (k < TEXT.relitShare * n) return false;
    const vb = sbb / k - (sb / k) * (sb / k);
    if (!(vb > 1)) return false;
    const slope = (sab / k - (sb / k) * (sa / k)) / vb;
    const off = sa / k - slope * (sb / k);
    let miss = 0, shift = 0;
    take((p) => { const fit = slope * B.mean[p] + off; miss += Math.abs(A.mean[p] - fit); shift += Math.abs(fit - B.mean[p]); });
    return shift / k >= TEXT.litShift && slope >= TEXT.litSlope[0] && slope <= TEXT.litSlope[1] && miss / k <= TEXT.litFit;
  };
  // The moments at which text appeared, and those at which text went, each as a frame number: the moment between
  // that frame and the one before it.
  const appears: number[] = [];
  const goes: number[] = [];
  // The moments refused as a change of the whole picture or of its light, with the squares refused (null: all of
  // them); and the squares that held changed text at each moment that had some. A change of text found right beside
  // a refused moment is taken as part of it only where the refusal covers its own squares (the stretches of the
  // moments after it still hold some of that change); elsewhere in the frame it stands.
  const refused = new Map<number, Uint8Array | null>();
  const lines = new Map<number, Uint8Array>();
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
    const bf = B.flags, af = A.flags, bm = B.mean, am = A.mean, br = B.range, ar = A.range;
    for (let y = 0; y < down * q; y++) {
      const row = Math.floor(y / q) * across;
      for (let x = 0; x < across * q; x++) {
        const p = y * w + x;
        const b = bf[p], f = af[p];
        // A pixel that (nearly) holds still on both sides at about the same grey level has not changed.
        if (br[p] <= TEXT.nearlyStill && ar[p] <= TEXT.nearlyStill && Math.abs(bm[p] - am[p]) <= TEXT.same) continue;
        const c = row + Math.floor(x / q);
        // A pixel that holds still on both sides and is not what it was changed from one still picture to another: it
        // counts toward a change all over the picture.
        if ((b & 1) !== 0 && (f & 1) !== 0) both[c]++;
        if (f & 2) came[c]++;
        if (b & 2) gone[c]++;
      }
    }
    // A change all over the picture is the picture's, not its text's: a cut the reader missed between two pictures
    // that each hold still, or the whole picture held darker or lighter. (A flash, or a picture that starts or stops
    // moving, is refused above: the share of the frame that holds still changes.)
    let changed = 0;
    for (const c of both) if (c >= some) changed++;
    if (changed > TEXT.allOver * across * down) { refused.set(t, null); continue; }
    // The light changing over the picture while it changes: the rest of the picture, where it (nearly) holds still,
    // got darker or lighter as one picture does. Whatever looks like text going or coming then may be text dimming
    // with it, and nothing is taken from this moment.
    if (relit(B, A)) { refused.set(t, null); continue; }
    // A change of light in part of the picture: a square that is the same picture lit differently changed no text.
    // Only a square that could count is asked.
    const relitSquares = new Uint8Array(across * down);
    let anyLit = false;
    for (let c = 0; c < both.length; c++) {
      if (came[c] < dense && gone[c] < dense) continue;
      const l = lit(B, A, c);
      if (!l.lit) continue;
      came[c] = 0;
      gone[c] = 0;
      // Only a square judged lit on its own strokes is evidence of a change of light for the moments beside it.
      if (l.strokes) { relitSquares[c] = 1; anyLit = true; }
    }
    if (anyLit) refused.set(t, relitSquares);
    const [isCame, isGone] = [aLine(came), aLine(gone)];
    if (isCame || isGone) {
      const held = new Uint8Array(across * down);
      for (let c = 0; c < held.length; c++) if ((isCame && came[c] >= dense) || (isGone && gone[c] >= dense)) held[c] = 1;
      lines.set(t, held);
    }
    if (isCame) appears.push(t);
    if (isGone) goes.push(t);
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
      // The squares this change holds, over its moments, against those refused at the moments on either side.
      const mine = new Uint8Array(across * down);
      for (let j = start; j <= i; j++) { const held = lines.get(ts[j]); if (held) for (let c = 0; c < mine.length; c++) mine[c] |= held[c]; }
      const covers = (at: number) => { if (!refused.has(at)) return false; const r = refused.get(at); return r == null || r.some((v, c) => v === 1 && mine[c] === 1); };
      // Text that appeared is seen clean at the first of its moments, so a change of light on the same squares just
      // before it is what it is part of; text that went is seen clean at the last, so the same holds just after it.
      // (The moments on the other side mix the two pictures, and can look like a change of light when they are not.)
      const beside = late === 0 ? covers(ts[start] - 1) : covers(ts[i] + 1);
      if (!beside && !ts.slice(start, i + 1).some(nearShot)) out.push(Math.min(ts[start] + late, ts[i]));
    }
    return out;
  };
  // And a change given closer than TEXT.shotGapSec to a cut, or to any part of a dissolve, is not given either.
  const all = [...runs(appears, 0), ...runs(goes, hold - 1)].filter((t) => !tooClose(t / fps)).sort((x, y) => x - y);
  const out: number[] = [];
  for (const t of all) if (!out.length || t / fps - out[out.length - 1] >= TEXT.joinSec) out.push(t / fps);
  return out.map(r2);
}
