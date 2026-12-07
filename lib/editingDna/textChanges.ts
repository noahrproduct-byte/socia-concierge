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
//   - nearly still when it moves by no more than 40 (grain and noise move a
//     pixel that holds still);
//   - a still stroke edge when it is still and, in every one of the frames,
//     its grey level differs from one of its four nearest neighbours' by 90
//     or more.
// At a moment, with the stretch before it and the stretch after it:
//   - a pixel that is nearly still on both sides at about the same average grey
//     level (within 30) has not changed;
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
//   - a change of shot. A change is not given when any of its moments has a
//     stretch that comes within a tenth of a second of a cut or a dissolve the
//     reader found, nor when it would be given closer than half a second to a
//     cut or to any part of a dissolve (from its start to its end, not its
//     middle). A new caption that comes with a new shot is the shot's, and the
//     plan already looks just after it;
//   - a change all over the picture between two pictures that hold still: when
//     in more than half of the squares a tenth or more of the pixels hold still
//     on both sides and are not what they were (a cut the reader missed between
//     two still pictures, the whole picture held darker or lighter);
//   - a picture that starts or stops moving, or a flash: when the share of the
//     frame that holds still changes by more than three tenths across a moment,
//     nothing is taken from that moment;
//   - the light changing over the whole picture: when a tenth or more of the
//     frame outside the squares where text may have changed nearly holds still
//     on both sides, and there its grey levels after follow those before on one
//     rising straight line (slope 0.3 to 3, missed by no more than 6 on
//     average) that moves them by 4 or more on average, the moment is the
//     light's. Grain moves pixels too, but at random, not along a line;
//   - the light changing over part of the picture: a square is the same
//     picture lit differently, and holds no changed text, when its pixels that
//     hold still on both sides and its stroke edges (still on either side),
//     20 or more, follow the same kind of line, and its background (the
//     pixels there that are no stroke edge, where it has 10 or more) moved
//     too. The strokes are always in the fit, so a square whose text really
//     appeared or went is never read as lit on its background alone (a smooth
//     picture that pans slowly shifts its background almost evenly). Text
//     fading into a still background also follows a line, but its background
//     does not move. With fewer than 10 background pixels the square is
//     judged on the pixels that hold still on both sides only (a stroke mixing
//     into a moving picture also follows a line, towards its average grey);
//   - a change that runs straight on from a change of light on the same
//     squares: text that appeared, when the moment just before its first was
//     refused as a change all over the picture or of its light, or had those
//     squares read as lit on their own strokes; text that went, the same just
//     after its last. (The moments on the other side mix the two pictures and
//     can look lit when they are not, so they are not asked.)
// When: text that appeared is given at the first frame that shows it whole
// (with grain, up to a third of a second later). Text that went is given at
// the first frame without it when it goes at once, and when the fade begins
// when it fades out: a caption fading out over a second is given about five
// frames (0.8 s) before it is gone. Text that appears as the light over the
// picture finishes changing is given up to a third of a second late, or not at
// all (on a busy still picture dimmed over a second, a caption appearing as
// the dim ended was missed). A change in the first half second is given at
// half a second, the first moment with a stretch before it. Changes closer
// together than half a second are one, at the first.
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
//   - a change closer than half a second to a cut or a dissolve the reader
//     found, a change while the light over the picture changes (one right after
//     can be found), and one at the moment the picture starts or stops moving;
//   - small text (under about three squares of a line), thin or faint text, or
//     text with little contrast against what is behind it;
//   - text replaced by text in the same place that shares most of its strokes:
//     a word in a solid box replaced by one whose strokes differ in about a
//     quarter to a third of the box was missed in most tries in the review;
//   - a change of colour, size or style of text that stays where it was: only
//     where strokes appear or go is seen.
// What it gets wrong that is known:
//   - a sign whose light drops to about a fifth of what it was is taken for
//     text that went (its contrast all but goes, which no light test here
//     tells from text going).
// What it cannot tell apart, and so does not try to:
//   - text added in the edit from text in the scene: a sign, a label, a screen
//     in the picture that appears, goes or stops moving while the rest of the
//     picture keeps doing what it did is taken for text that changed, and so is
//     anything else drawn sharp, light against dark and close together (a
//     graphic, a logo, a clock, a sticker, a fence or a grille that holds still);
//   - burned-in subtitles from any other edit text: all of it is text here;
//   - what goes from what is covered: a band or a box that slides over the
//     picture makes the picture's own edges go, which can be given as a change
//     (a lower third that slides in can be given twice, from when it begins to
//     cover the picture to a third of a second after it comes to rest);
//   - a change of text from a change of a graphic with fine detail.
// Grain: on frames made for the tests, grain of 4 to 25 grey levels (one
// standard deviation, every pixel, every frame) gave no change on a held
// caption or a still sharp picture; a caption that appeared under grain of up
// to 12 was found, and under grain of 16 or 20 it was missed. Real camera
// noise was not tried.
// Slow movement: over a smooth picture panning 0 to 6 pixels a frame (180
// wide), a caption at two or three times a small font was found appearing in
// 36 of 36 cases at every speed tried and going in 36 of 36, but 35 of 36 at 4
// pixels a frame (the third review's sweep).
// The thresholds are SOCIA's own. They were set on one real reel (Noah's hand
// cut, 13 seconds: two captions, an end card, and dissolves) and on frames made
// for the tests, and changed after an independent review attacked them with
// frames of its own. They were not tuned on a customer's videos, and how often
// real footage gives a false change, or misses a real one, is not known.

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
 * throws; nothing for frames or options that cannot be read as given.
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
