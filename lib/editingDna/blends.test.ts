// Where one picture blends into the next (./blends.ts), on frames made here: every picture below is a made-up
// pattern ("TEST"), not footage. The same cases were tried on clips made with ffmpeg and on one real edit before the
// thresholds were set (docs/editing-knowledge/PERSONAL-DNA.md, "Dissolves"); the reader's own test puts a real
// ffmpeg dissolve through the whole pass (./readFile.test.ts).

import { describe, expect, it } from "vitest";
import { BLEND, findBlends } from "./blends";

const [W, H] = [BLEND.width, BLEND.height];
const N = W * H;
/** A made-up picture: blocks of grey, the same for the same seed and unlike any other seed's. */
function pic(seed: number): Uint8Array {
  let x = (seed * 2654435761) >>> 0;
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const blocks = Array.from({ length: Math.ceil(W / 4) * Math.ceil(H / 4) }, () => 20 + Math.floor(next() * 215));
  const out = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = blocks[Math.floor(y / 4) * Math.ceil(W / 4) + Math.floor(c / 4)];
  return out;
}
const flat = (v: number) => new Uint8Array(N).fill(v);
const mix = (A: Uint8Array, B: Uint8Array, share: number) => A.map((a, i) => Math.round(a * (1 - share) + B[i] * share));
/** The picture moved `dx` pixels to the left, wrapping round: what a pan shows. */
const moved = (A: Uint8Array, dx: number) => { const out = new Uint8Array(N); for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = A[y * W + ((c + dx) % W + W) % W]; return out; };
const hold = (A: Uint8Array, frames: number) => Array.from({ length: frames }, () => A);
/** `frames` frames in which A becomes B evenly; none of them is A or B itself. */
const dissolve = (A: Uint8Array, B: Uint8Array, frames: number) => Array.from({ length: frames }, (_, i) => mix(A, B, (i + 1) / (frames + 1)));
const video = (frames: Uint8Array[]) => { const out = new Uint8Array(frames.length * N); frames.forEach((f, i) => out.set(f, i * N)); return out; };
const find = (frames: Uint8Array[], fps = 30, cuts: number[] = []) => findBlends(video(frames), { width: W, height: H, fps, cuts });
const [A, B, C] = [pic(1), pic(2), pic(3)];

describe("a dissolve between two pictures", () => {
  it("is found at its middle, with about its length, whether it is short, ordinary or long", () => {
    for (const [frames, name] of [[5, "short"], [15, "ordinary"], [36, "long"]] as const) {
      const got = find([...hold(A, 60), ...dissolve(A, B, frames), ...hold(B, 60)]);
      const middle = (60 + (frames - 1) / 2) / 30;
      expect(got, name).toHaveLength(1);
      expect(Math.abs(got[0].atSec - middle), name).toBeLessThanOrEqual(0.07);
      expect(Math.abs(got[0].lengthSec - frames / 30), name).toBeLessThanOrEqual(0.14);
    }
  });

  it("two in one video are two, in order; two pictures that only meet in a cut are none", () => {
    const got = find([...hold(A, 45), ...dissolve(A, B, 12), ...hold(B, 45), ...dissolve(B, C, 9), ...hold(C, 45)]);
    expect(got.map((b) => Math.round(b.atSec * 10) / 10)).toEqual([1.7, 3.5]);
    expect(find([...hold(A, 60), ...hold(B, 60)])).toEqual([]);
    // A cut the scene score missed, with one mixed frame in it (a frame blended by the camera or the encoder): still a cut.
    expect(find([...hold(A, 60), mix(A, B, 0.5), ...hold(B, 60)])).toEqual([]);
  });

  it("is found at other frame rates, and at the same moment", () => {
    for (const fps of [10, 24, 25, 30]) {
      const n = Math.round(fps * 0.5);
      const got = find([...hold(A, fps * 2), ...dissolve(A, B, n), ...hold(B, fps * 2)], fps);
      expect(got, String(fps)).toHaveLength(1);
      expect(Math.abs(got[0].atSec - (2 + (n - 1) / 2 / fps)), String(fps)).toBeLessThanOrEqual(0.12);
    }
  });

  it("is not kept beside a cut the reader already found, and is kept away from one", () => {
    const frames = [...hold(A, 60), ...dissolve(A, B, 15), ...hold(B, 60)];
    expect(find(frames, 30, [2.2])).toEqual([]);
    expect(find(frames, 30, [0.5, 3.6])).toHaveLength(1);
    expect(find(frames, 30, [Number.NaN])).toHaveLength(1);
  });
});

describe("what is not a dissolve is not found", () => {
  it("a picture that moves: a pan, however slow or fast", () => {
    for (const perFrame of [1, 2, 4]) expect(find(Array.from({ length: 150 }, (_, i) => moved(A, i * perFrame))), String(perFrame)).toEqual([]);
    // A move that starts and stops between two holds.
    expect(find([...hold(A, 45), ...Array.from({ length: 20 }, (_, i) => moved(A, i + 1)), ...hold(moved(A, 20), 45)])).toEqual([]);
  });

  it("the same picture growing brighter or darker: a change of light, not of shot", () => {
    const brighter = A.map((v) => Math.min(255, Math.round(v * 0.6 + 100)));
    expect(find([...hold(A, 45), ...dissolve(A, brighter, 15), ...hold(brighter, 45)])).toEqual([]);
  });

  it("a wipe: each part of the picture changes at once, at its own moment", () => {
    const wipe = Array.from({ length: 15 }, (_, i) => { const out = new Uint8Array(N); const edge = Math.round(((i + 1) / 16) * W); for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = (c < edge ? B : A)[y * W + c]; return out; });
    expect(find([...hold(A, 45), ...wipe, ...hold(B, 45)])).toEqual([]);
  });

  it("two pictures flickering into one another: every frame is a mix, but the second picture does not keep gaining", () => {
    const flicker = Array.from({ length: 14 }, (_, i) => mix(A, B, i % 2 ? 0.65 : 0.3));
    expect(find([...hold(A, 45), ...flicker, ...hold(B, 45)])).toEqual([]);
  });

  it("a picture that never settles: one slow change running straight into the next is movement, not three changes of shot", () => {
    const n = Math.round(1.2 * 30);
    expect(find([...hold(A, 30), ...dissolve(A, B, n), B, ...dissolve(B, C, n), C, ...dissolve(C, A, n), ...hold(A, 30)])).toEqual([]);
    // The same three changes with a moment of rest between them are three.
    expect(find([...hold(A, 30), ...dissolve(A, B, n), ...hold(B, 20), ...dissolve(B, C, n), ...hold(C, 20), ...dissolve(C, A, n), ...hold(A, 30)])).toHaveLength(3);
  });

  it("a title or a graphic fading in over the picture: most of the picture stays as it was", () => {
    // A white box over about a third of the frame, faded in over 0.4 seconds.
    const boxed = A.slice();
    for (let y = 16; y < 40; y++) for (let c = 2; c < 30; c++) boxed[y * W + c] = 235;
    expect(find([...hold(A, 60), ...dissolve(A, boxed, 12), ...hold(boxed, 60)])).toEqual([]);
    // The same box fading out again.
    expect(find([...hold(boxed, 60), ...dissolve(boxed, A, 12), ...hold(A, 60)])).toEqual([]);
    // A second picture that differs all over is still found with the box on both.
    const boxedB = B.slice();
    for (let y = 16; y < 40; y++) for (let c = 2; c < 30; c++) boxedB[y * W + c] = 235;
    expect(find([...hold(boxed, 60), ...dissolve(boxed, boxedB, 12), ...hold(boxedB, 60)])).toHaveLength(1);
  });

  it("two dark pictures, or two with little contrast: too close to tell a mix from noise, so none is claimed", () => {
    const dim = (P: Uint8Array) => P.map((v) => Math.round(5 + (v / 255) * 30));
    const grey = (P: Uint8Array) => P.map((v) => Math.round(110 + (v / 255) * 30));
    expect(find([...hold(dim(A), 60), ...dissolve(dim(A), dim(B), 12), ...hold(dim(B), 60)])).toEqual([]);
    expect(find([...hold(grey(A), 60), ...dissolve(grey(A), grey(B), 12), ...hold(grey(B), 60)])).toEqual([]);
  });

  it("the blends handed back are always apart from one another: two that touch, or have no moment of rest between, are one change", () => {
    const black = flat(16);
    const apart = (got: { atSec: number; lengthSec: number }[]) => got.every((b, i) => i === 0 || b.atSec - b.lengthSec / 2 - (got[i - 1].atSec + got[i - 1].lengthSec / 2) > BLEND.restSec - 0.011);
    // A short dissolve straight into a dip, and a dip straight into a short dissolve, at two frame rates.
    for (const fps of [24, 30]) {
      const one = find([...hold(A, fps * 2), ...dissolve(A, B, 2), ...dissolve(B, black, 6), black, ...dissolve(black, C, 6), ...hold(C, fps * 2)], fps);
      const two = find([...hold(A, fps * 2), ...dissolve(A, black, 6), black, ...dissolve(black, B, 6), ...dissolve(B, C, 3), ...hold(C, fps * 2)], fps);
      for (const got of [one, two]) { expect(got.length, String(fps)).toBeLessThanOrEqual(1); expect(apart(got), JSON.stringify(got)).toBe(true); }
    }
    // The same, over many lengths of the short dissolve, the two fades and the dark between: never two that touch.
    for (const fps of [24, 30]) for (const short of [2, 3]) for (const out of [6, 9, 12, 14]) for (const dark of [0, 1]) for (const back of [6, 9, 12, 14]) {
      const dip = [...dissolve(B, black, out), ...hold(black, dark + 1), ...dissolve(black, C, back)];
      const before = find([...hold(A, fps * 2), ...dissolve(A, B, short), ...dip, ...hold(C, fps * 2)], fps);
      const after = find([...hold(B, fps * 2), ...dip, ...dissolve(C, A, short), ...hold(A, fps * 2)], fps);
      for (const got of [before, after]) expect(apart(got), `${fps} ${short} ${out} ${dark} ${back} ${JSON.stringify(got)}`).toBe(true);
    }
    // Many neighbours with little or no rest between them: whatever is found is apart.
    let seed = 11;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let n = 0; n < 150; n++) {
      const [first, rest, second] = [2 + Math.floor(rnd() * 14), Math.floor(rnd() * 6), 2 + Math.floor(rnd() * 14)];
      const got = find([...hold(A, 45), ...dissolve(A, B, first), ...hold(B, rest), ...dissolve(B, C, second), ...hold(C, 45)]);
      expect(apart(got), `${first} ${rest} ${second} ${JSON.stringify(got)}`).toBe(true);
    }
    // Two with a real rest between them stay two.
    expect(find([...hold(A, 45), ...dissolve(A, B, 9), ...hold(B, 20), ...dissolve(B, C, 9), ...hold(C, 45)])).toHaveLength(2);
  });

  it("a picture that goes on changing for longer than a blend lasts", () => {
    expect(find([...hold(A, 30), ...dissolve(A, B, Math.round((BLEND.longestSec + 0.8) * 30)), ...hold(B, 30)])).toEqual([]);
  });

  it("a fade in from black at the start, or out to black at the end: no shot changes there", () => {
    const black = flat(16);
    expect(find([...dissolve(black, A, 15), ...hold(A, 90)])).toEqual([]);
    expect(find([...hold(A, 90), ...dissolve(A, black, 15), ...hold(black, 20)])).toEqual([]);
    expect(find([...hold(black, 20), ...dissolve(black, A, 15), ...hold(A, 60), ...dissolve(A, black, 15), ...hold(black, 20)])).toEqual([]);
    // Black to white is no picture changing into another, and a picture fading in after it is still only a fade in.
    expect(find([...hold(black, 40), ...dissolve(black, flat(235), 15), ...hold(flat(235), 40)])).toEqual([]);
    for (const rest of [6, 12, 20, 28]) expect(find([...hold(black, 40), ...dissolve(black, flat(235), 15), ...hold(flat(235), rest), ...dissolve(flat(235), A, 12), ...hold(A, 60)]), String(rest)).toEqual([]);
  });
});

describe("a dip through black or white between two pictures", () => {
  it("is one change, from where the first picture starts to go to where the second has arrived", () => {
    for (const v of [16, 235]) {
      const dip = flat(v);
      const got = find([...hold(A, 60), ...dissolve(A, dip, 12), ...hold(dip, 6), ...dissolve(dip, B, 12), ...hold(B, 60)]);
      expect(got, String(v)).toHaveLength(1);
      expect(Math.abs(got[0].atSec - (60 + 14.5) / 30), String(v)).toBeLessThanOrEqual(0.07);
      expect(Math.abs(got[0].lengthSec - 1), String(v)).toBeLessThanOrEqual(0.14);
    }
  });

  it("with no pause at the dark middle (one fade runs straight into the other) it is still one change, in the middle", () => {
    const black = flat(16);
    const got = find([...hold(A, 60), ...dissolve(A, black, 14), black, ...dissolve(black, B, 14), ...hold(B, 60)]);
    expect(got).toHaveLength(1);
    expect(Math.abs(got[0].atSec - (60 + 14) / 30)).toBeLessThanOrEqual(0.07);
    expect(Math.abs(got[0].lengthSec - 29 / 30)).toBeLessThanOrEqual(0.14);
  });

  it("however long the dark lasts it is one change, at its middle, with its whole length", () => {
    const black = flat(16);
    for (const dark of [20, 45, 120]) {
      const got = find([...hold(A, 60), ...dissolve(A, black, 12), ...hold(black, dark), ...dissolve(black, B, 12), ...hold(B, 60)]);
      expect(got, String(dark)).toHaveLength(1);
      expect(Math.abs(got[0].atSec - (60 + (24 + dark - 1) / 2) / 30), String(dark)).toBeLessThanOrEqual(0.07);
      expect(Math.abs(got[0].lengthSec - (24 + dark) / 30), String(dark)).toBeLessThanOrEqual(0.14);
    }
  });

  it("a fade out, another picture shown for a moment, and a fade in are not one dip", () => {
    const black = flat(16);
    // The picture in the middle arrives and leaves by cuts, which are the scene score's to find; nothing is joined across it.
    expect(find([...hold(A, 60), ...dissolve(A, black, 12), ...hold(black, 10), ...hold(C, 20), ...hold(black, 10), ...dissolve(black, B, 12), ...hold(B, 60)])).toEqual([]);
  });
});

describe("what it is given", () => {
  it("never throws, and says nothing about frames it cannot read as given", () => {
    const ok = video([...hold(A, 60), ...dissolve(A, B, 15), ...hold(B, 60)]);
    for (const a of [{ width: 0, height: H, fps: 30 }, { width: W, height: H, fps: 0 }, { width: W, height: H, fps: Number.NaN }, { width: W, height: H, fps: Number.POSITIVE_INFINITY }, { width: -1, height: -1, fps: 30 }]) expect(findBlends(ok, a), JSON.stringify(a)).toEqual([]);
    expect(findBlends(new Uint8Array(0), { width: W, height: H, fps: 30 })).toEqual([]);
    // Too few frames to hold a moment before, a change and a moment after.
    expect(find([...hold(A, 4), ...hold(B, 4)])).toEqual([]);
    // A last frame that is cut short is left out, not read past its end.
    expect(findBlends(ok.subarray(0, ok.length - 100), { width: W, height: H, fps: 30 })).toHaveLength(1);
  });

  it("three minutes at thirty frames a second, changing all the time, is looked through quickly", () => {
    const frames = Array.from({ length: BLEND.maxSec * BLEND.maxFps }, (_, i) => (i % 40 < 20 ? mix(A, B, (i % 20) / 20) : mix(B, A, (i % 20) / 20)));
    const data = video(frames);
    const t0 = performance.now();
    findBlends(data, { width: W, height: H, fps: 30 });
    // About a second on this Mac alone; the bound is loose because the suite runs many files at once.
    expect(performance.now() - t0).toBeLessThan(20_000);
  }, 60_000);
});
