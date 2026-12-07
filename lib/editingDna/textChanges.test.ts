// Where the text over the picture likely changes (./textChanges.ts), on frames made here: every picture and every
// word below is made up ("TEST"), not footage. The detector was also tried on one real edit before its thresholds
// were set (docs/editing-knowledge/PERSONAL-DNA.md, "Text that changes inside a shot"); the reader's own test puts
// its frames through the whole pass (./readFile.test.ts).

import { describe, expect, it, vi } from "vitest";
import { TEXT, findTextChanges, textFrameSize } from "./textChanges";

// Each case decodes nothing but searches thousands of made-up frames: slow on a busy machine, so a minute each.
vi.setConfig({ testTimeout: 60_000 });

const [W, H] = [180, 320];
const N = W * H;
const FPS = TEXT.fps;

/** A made-up picture: blocks of grey, the same for the same seed and unlike any other seed's. Sharp everywhere, as a busy picture is. */
function pic(seed: number, block = 6): Uint8Array {
  let x = (seed * 2654435761) >>> 0;
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const across = Math.ceil(W / block) + 64;
  const blocks = Array.from({ length: across * Math.ceil(H / block) }, () => 30 + Math.floor(next() * 190));
  const out = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = blocks[Math.floor(y / block) * across + Math.floor(c / block)];
  return out;
}
/** A picture with soft, slow shading and no sharp edge: a wall, a sky. */
const soft = (seed: number) => { const out = new Uint8Array(N); for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = 90 + Math.round(40 * Math.sin((c + seed * 13) / 23) * Math.cos((y + seed * 7) / 31)); return out; };
/** The picture moved `dx` pixels to the left and `dy` up, wrapping round: what a camera that moves shows. */
const moved = (A: Uint8Array, dx: number, dy = 0) => { const out = new Uint8Array(N); for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = A[((y + dy) % H + H) % H * W + ((c + dx) % W + W) % W]; return out; };
const brighter = (A: Uint8Array, by: number) => A.map((v) => Math.min(255, Math.round(v * by)));
const mix = (A: Uint8Array, B: Uint8Array, share: number) => A.map((a, i) => Math.round(a * (1 - share) + B[i] * share));

// A small font, five pixels by seven, enough for the words below: what a caption is at this size.
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"], D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"], H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"], L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"], O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"], S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"], W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"], Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"], " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
/** `A` with `words` written on it from (`x`, `y`): light letters with a dark edge, as captions are drawn. */
function written(A: Uint8Array, words: string, x: number, y: number, o: { ink?: number; edge?: number | null } = {}): Uint8Array {
  const out = new Uint8Array(A);
  const lit: [number, number][] = [];
  [...words].forEach((ch, i) => FONT[ch].forEach((row, ry) => [...row].forEach((bit, rx) => { if (bit === "1") lit.push([x + i * 6 + rx, y + ry]); })));
  const edge = o.edge === undefined ? 16 : o.edge;
  if (edge != null) for (const [px, py] of lit) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [cx, cy] = [px + dx, py + dy]; if (cx >= 0 && cx < W && cy >= 0 && cy < H) out[cy * W + cx] = edge; }
  for (const [px, py] of lit) if (px >= 0 && px < W && py >= 0 && py < H) out[py * W + px] = o.ink ?? 235;
  return out;
}
const hold = (A: Uint8Array, frames: number) => Array.from({ length: frames }, () => A);
/** A camera that keeps moving, from frame `from` for `frames` frames, with `words` (if any) held over it. */
const panning = (A: Uint8Array, from: number, frames: number, words?: [string, number, number]) => Array.from({ length: frames }, (_, i) => { const f = moved(A, (from + i) * 3, (from + i) * 2); return words ? written(f, ...words) : f; });
const video = (frames: Uint8Array[]) => { const out = new Uint8Array(frames.length * N); frames.forEach((f, i) => out.set(f, i * N)); return out; };
/** What was found. A search with no stop always ends, so its answer is a list; anything else fails the test. */
const find = (frames: Uint8Array[], o: { cuts?: number[]; blends?: { atSec: number; lengthSec: number }[] } = {}): number[] => {
  const got = findTextChanges(video(frames), { width: W, height: H, fps: FPS, ...o });
  if (!got) throw new Error("TEST a search with no stop gave no list");
  return got;
};
const [A, B] = [pic(1), pic(2)];
const CAPTION: [string, number, number] = ["SALE ENDS TODAY", 45, 220];
const OTHER: [string, number, number] = ["NOW OR NEVER", 54, 220];

describe("text that changes inside a shot is found, at the first frame that shows the change", () => {
  it("text appearing on a still picture", () => {
    for (const P of [A, soft(1)]) expect(find([...hold(P, 18), ...hold(written(P, ...CAPTION), 18)])).toEqual([3]);
  });

  it("text appearing on a moving picture, and going from it", () => {
    expect(find([...panning(A, 0, 18), ...panning(A, 18, 18, CAPTION)])).toEqual([3]);
    expect(find([...panning(A, 0, 18, CAPTION), ...panning(A, 18, 18)])).toEqual([3]);
    expect(find([...panning(A, 0, 12), ...panning(A, 12, 18, CAPTION), ...panning(A, 30, 18)])).toEqual([2, 5]);
  });

  it("a caption replaced by another in the same place, on a still picture and on a moving one: one change", () => {
    expect(find([...hold(written(A, ...CAPTION), 18), ...hold(written(A, ...OTHER), 18)])).toEqual([3]);
    expect(find([...panning(A, 0, 18, CAPTION), ...panning(A, 18, 18, OTHER)])).toEqual([3]);
  });

  it("a lower third that slides in and stays: found once or twice, from when it begins to cover the picture to a little after it comes to rest", () => {
    const bar = (P: Uint8Array, left: number) => { const out = new Uint8Array(P); for (let y = 250; y < 270; y++) for (let x = Math.max(0, left); x < Math.min(W, left + 120); x++) out[y * W + x] = 20; return written(out, "SALE ENDS", left + 8, 256, { edge: null }); };
    const slide = [-120, -90, -60, -30].map((left) => bar(A, left));
    const got = find([...hold(A, 18), ...slide, ...hold(bar(A, 0), 18)]);
    // Found while it slides in or as it comes to rest (3.67 s). The picture's own edges that it covers can also be
    // given as going (what goes cannot be told from text that goes), so it can be given twice, and the second up to a
    // third of a second after it came to rest.
    expect(got.length).toBeGreaterThanOrEqual(1);
    expect(got.length).toBeLessThanOrEqual(2);
    expect(got.every((t) => t >= 3 && t <= (18 + slide.length) / FPS + 0.34)).toBe(true);
  });

  it("a change in the first half second is given at half a second, the first moment there is a picture before it to compare", () => {
    expect(find([...hold(A, 1), ...hold(written(A, ...CAPTION), 30)])).toEqual([TEXT.holdSec]);
  });
});

describe("what is not a change of text is not found", () => {
  it("no text at all: a still picture, a moving one, soft shading", () => {
    expect(find(hold(A, 36))).toEqual([]);
    expect(find(panning(A, 0, 36))).toEqual([]);
    expect(find(hold(soft(2), 36))).toEqual([]);
  });

  it("text that is there all along, on a still or a moving picture", () => {
    expect(find(hold(written(A, ...CAPTION), 36))).toEqual([]);
    expect(find(panning(A, 0, 36, CAPTION))).toEqual([]);
  });

  it("a cut, told or not, with or without a caption that comes with the new shot", () => {
    expect(find([...hold(A, 18), ...hold(B, 18)], { cuts: [3] })).toEqual([]);
    expect(find([...hold(A, 18), ...hold(B, 18)])).toEqual([]);
    // A new caption with the new shot is the shot's: the plan already looks just after the cut.
    expect(find([...hold(written(A, ...CAPTION), 18), ...hold(written(B, ...OTHER), 18)], { cuts: [3] })).toEqual([]);
    expect(find([...panning(A, 0, 18), ...panning(B, 0, 18, CAPTION)], { cuts: [3] })).toEqual([]);
  });

  it("a dissolve, told or not; and text that changes inside one is the dissolve's", () => {
    const dissolve = Array.from({ length: 4 }, (_, i) => mix(A, B, (i + 1) / 5));
    const blends = [{ atSec: 3.25, lengthSec: 0.67 }];
    expect(find([...hold(A, 18), ...dissolve, ...hold(B, 18)], { blends })).toEqual([]);
    expect(find([...hold(A, 18), ...dissolve, ...hold(B, 18)])).toEqual([]);
    expect(find([...hold(A, 18), ...dissolve, ...hold(written(B, ...CAPTION), 18)], { blends })).toEqual([]);
  });

  it("a change of text close to a cut is not given: it cannot be told from the cut", () => {
    expect(find([...hold(A, 18), ...hold(B, 2), ...hold(written(B, ...CAPTION), 18)], { cuts: [3] })).toEqual([]);
    // Far enough from the cut, it is.
    expect(find([...hold(A, 18), ...hold(B, 12), ...hold(written(B, ...CAPTION), 18)], { cuts: [3] })).toEqual([5]);
  });

  it("a flashing light: the picture made brighter for a while, for one frame, or on and off at every frame", () => {
    expect(find([...hold(A, 18), ...hold(brighter(A, 1.4), 18)])).toEqual([]);
    expect(find([...hold(A, 18), brighter(A, 2), ...hold(A, 18)])).toEqual([]);
    expect(find(Array.from({ length: 36 }, (_, i) => (i % 2 ? brighter(A, 1.5) : A)))).toEqual([]);
    // With a caption on the picture throughout, the light does not make it change either.
    expect(find([...hold(written(A, ...CAPTION), 18), ...hold(written(brighter(A, 1.4), ...CAPTION), 18)])).toEqual([]);
  });

  it("a moving picture that comes to rest, or a still one that starts to move", () => {
    expect(find([...panning(A, 0, 18), ...hold(moved(A, 54, 36), 18)])).toEqual([]);
    expect(find([...hold(A, 18), ...panning(A, 0, 18)])).toEqual([]);
  });

  it("text that stays less than half a second", () => {
    expect(find([...hold(A, 18), ...hold(written(A, ...CAPTION), 2), ...hold(A, 18)])).toEqual([]);
  });

  it("frames that cannot be read as given give nothing, and nothing throws", () => {
    for (const a of [{ width: 0, height: 320, fps: 6 }, { width: 180, height: 320, fps: 0 }, { width: 180, height: 320, fps: Number.NaN }, { width: 20, height: 20, fps: 6 }]) expect(findTextChanges(video(hold(A, 36)), a)).toEqual([]);
    expect(findTextChanges(new Uint8Array(N * 3), { width: W, height: H, fps: FPS })).toEqual([]);
    expect(findTextChanges(video([...hold(A, 18), ...hold(written(A, ...CAPTION), 18)]), { width: W, height: H, fps: FPS, cuts: [Number.NaN], blends: [{ atSec: Number.NaN, lengthSec: 1 }] })).toEqual([3]);
  });
});

describe("what the second review found", () => {
  // Every case below came from an independent review of this pass; each failed before it was fixed.
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
  const grain = (X: Uint8Array, sigma: number) => X.map((v) => Math.max(0, Math.min(255, Math.round(v + sigma * gauss()))));
  const dark = (X: Uint8Array, by: number) => X.map((v) => Math.round(v * (1 - by)));
  const C1 = written(soft(1), "TEST WORDS", 50, 250);

  it("a change of text closer than half a second to a cut, or to any part of a dissolve, is not given", () => {
    // A caption goes 0.47 s before a cut the reader found: not given (it used to be, and its frame fell beside the shot's).
    const goes = [...hold(written(A, ...CAPTION), 27), ...hold(A, 3), ...hold(B, 30)];
    expect(find(goes, { cuts: [4.97] })).toEqual([]);
    expect(find(goes, { cuts: [5.6] })).toEqual([4.5]);
    // A dissolve is measured by its whole length, not its middle: 1.2 s long at 6 s runs from 5.4, so a change at 5 is too close.
    const before = [...hold(written(A, ...CAPTION), 30), ...hold(A, 30)];
    expect(find(before, { blends: [{ atSec: 6, lengthSec: 1.2 }] })).toEqual([]);
    expect(find(before, { blends: [{ atSec: 6.3, lengthSec: 0.4 }] })).toEqual([5]);
  });

  it("a cut the reader missed between two soft pictures that hold still is the picture's, whatever text the second one has", () => {
    expect(find([...hold(soft(1), 18), ...hold(written(soft(5), "SALE", 70, 100), 18)])).toEqual([]);
    expect(find([...hold(C1, 18), ...hold(written(soft(5), "HELLO THERE", 30, 120), 18)])).toEqual([]);
  });

  it("a change of light is not a change of text: the picture dimmed at once or over one or two seconds with a caption held, or a sign's own part of the picture dimmed", () => {
    expect(find([...hold(C1, 18), ...hold(dark(C1, 0.5), 18)])).toEqual([]);
    for (const frames of [6, 12]) expect(find([...hold(C1, 18), ...Array.from({ length: frames }, (_, i) => dark(C1, (0.5 * (i + 1)) / frames)), ...hold(dark(C1, 0.5), 18)]), String(frames)).toEqual([]);
    const busy = written(A, ...CAPTION);
    expect(find([...hold(busy, 18), ...Array.from({ length: 6 }, (_, i) => dark(busy, (0.5 * (i + 1)) / 6)), ...hold(dark(busy, 0.5), 18)])).toEqual([]);
    const sign = written(soft(1), "SALE NOW", 60, 100);
    const lampOff = sign.map((v, i) => { const [x, y] = [i % W, Math.floor(i / W)]; return x >= 56 && x < 112 && y >= 96 && y < 112 ? Math.round(v * 0.5) : v; });
    expect(find([...hold(sign, 18), ...hold(lampOff, 18)])).toEqual([]);
    // A caption that appears is still found on the same picture.
    expect(find([...hold(soft(1), 18), ...hold(C1, 18)])).toEqual([3]);
    // And a caption that appears as the picture behind it finishes dimming (an end card) is found, once the dim is over.
    const pic = soft(1);
    expect(find([...hold(pic, 18), ...Array.from({ length: 3 }, (_, i) => dark(pic, (0.4 * (i + 1)) / 3)), ...hold(written(dark(pic, 0.4), "TEST WORDS", 50, 250), 18)])).toEqual([3.67]);
  });

  it("grain: no change is found in a caption or a still sharp picture under grain of 6 to 12 grey levels, and a caption that appears under it is still found", () => {
    for (const sigma of [6, 8, 12]) {
      expect(find(Array.from({ length: 72 }, () => grain(C1, sigma))), `caption, grain ${sigma}`).toEqual([]);
      expect(find(Array.from({ length: 72 }, () => grain(written(A, ...CAPTION), sigma))), `busy, grain ${sigma}`).toEqual([]);
      // Found once; under grain it can be given a frame or two late.
      const got = find([...Array.from({ length: 18 }, () => grain(soft(1), sigma)), ...Array.from({ length: 18 }, () => grain(C1, sigma))]);
      expect(got.length, `appears, grain ${sigma}`).toBe(1);
      expect(got[0] >= 3 && got[0] <= 3.34, `appears, grain ${sigma}: ${got}`).toBe(true);
    }
  });

  it("frames or options that are not what is asked for give nothing, and nothing throws", () => {
    expect(findTextChanges(null as unknown as Uint8Array, { width: W, height: H, fps: FPS })).toEqual([]);
    expect((findTextChanges as unknown as (f: Uint8Array) => unknown)(video(hold(A, 12)))).toEqual([]);
    expect(findTextChanges(video(hold(A, 12)), { width: W, height: H, fps: FPS, cuts: "x" as never, blends: [null, { atSec: "x" }] as never })).toEqual([]);
  });
});

describe("what the third review found", () => {
  // A smooth picture (shading with no sharp edge: a blurred background, a sky, a wall) that moves slowly, with a
  // caption at two or three times the font's size on it from 3 s to 6 s. Its background shifts evenly from one
  // moment to the next; the light test once read the caption's squares as lit on that background alone and threw
  // the caption away (found in 21 to 36 of 36 such cases a speed, where the first version found all 36).
  const smooth = (dx: number, amp: number, per: number) => { const out = new Uint8Array(N); for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) out[y * W + c] = Math.round(110 + amp * Math.sin((c + dx) / per) * Math.cos((y + dx / 2) / (per * 1.3))); return out; };
  /** `words` at `size` times the font: light letters with a dark edge. */
  const big = (P: Uint8Array, words: string, x: number, y: number, size: number) => {
    const out = new Uint8Array(P);
    const lit: [number, number][] = [];
    [...words].forEach((ch, i) => FONT[ch].forEach((row, ry) => [...row].forEach((bit, rx) => { if (bit === "1") for (let u = 0; u < size; u++) for (let v = 0; v < size; v++) lit.push([x + (i * 6 + rx) * size + u, y + ry * size + v]); })));
    for (const [px, py] of lit) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [cx, cy] = [px + dx, py + dy]; if (cx >= 0 && cx < W && cy >= 0 && cy < H) out[cy * W + cx] = 16; }
    for (const [px, py] of lit) if (px >= 0 && px < W && py >= 0 && py < H) out[py * W + px] = 235;
    return out;
  };
  it("a caption over a smooth picture that moves slowly, or not at all, is found as it appears and as it goes", () => {
    // (The review's full sweep, three amplitudes and three widths of shading a speed, also finds every one but one
    // going at 4 pixels a frame: docs/editing-knowledge/PERSONAL-DNA.md. Two of each here, to keep the test short.)
    for (const speed of [0, 0.5, 1, 1.5, 2, 3, 4, 6]) for (const amp of [15, 50]) for (const per of [12, 40]) for (const size of [2, 3]) {
      const frames = Array.from({ length: 60 }, (_, i) => { const P = smooth(i * speed, amp, per); return i >= 18 && i < 36 ? big(P, "SALE NOW", 20, 250, size) : P; });
      const got = find(frames);
      const what = JSON.stringify({ speed, amp, per, size, got });
      expect(got.some((t) => Math.abs(t - 3) <= 0.34), what).toBe(true);
      expect(got.some((t) => Math.abs(t - 6) <= 0.34), what).toBe(true);
    }
  }, 120_000);

  it("a flicker of the light of one or two in a hundred over a slow pan does not hide a caption that appears", () => {
    for (const flicker of [0.01, 0.02]) {
      const frames = Array.from({ length: 60 }, (_, i) => { const P = smooth(i, 30, 23).map((v) => Math.round(v * (1 + (i % 2 ? flicker : -flicker)))); return i >= 18 ? big(P, "SALE NOW", 20, 250, 2) : P; });
      expect(find(frames), String(flicker)).toEqual([3]);
    }
  });
});

describe("known to be wrong, held as it is today (the header's list): a change here shows up", () => {
  // Pictures as the third review made them: floating grey levels, a smooth shading with a phase, a fine textured
  // picture, and captions drawn with a share of their strength (a fade).
  const cl = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  const shade = (dx = 0, dy = 0, base = 110, ph = 0) => { const f = new Float32Array(N); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = base + 45 * Math.sin((x + dx) / 23 + ph) * Math.cos((y + dy) / 31) + 15 * Math.sin((x + y + dx) / 9 + ph); return f; };
  const TEX = (() => { const s = 1024; const t = new Float32Array(s * s); let q = 77; const r = () => { q ^= q << 13; q >>>= 0; q ^= q >>> 17; q ^= q << 5; q >>>= 0; return q / 4294967296; }; for (let i = 0; i < s * s; i++) t[i] = r(); const o = new Float32Array(s * s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { let a = 0; for (let d = -1; d <= 1; d++) a += t[((y + d) & 1023) * s + x] + t[y * s + ((x + d) & 1023)]; o[y * s + x] = 30 + 190 * (a / 6); } return o; })();
  const texture = (dx = 0, dy = 0) => { const f = new Float32Array(N); const [ix, iy] = [Math.floor(dx), Math.floor(dy)]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = TEX[((y + iy) & 1023) * 1024 + ((x + ix + 4096) & 1023)]; return f; };
  /** `words` at `size` times the font, with `alpha` of their strength. */
  const say = (f: Float32Array, words: string, x: number, y: number, size: number, alpha = 1) => {
    const out = new Float32Array(f);
    const lit: [number, number][] = [];
    [...words].forEach((ch, i) => FONT[ch].forEach((row, ry) => [...row].forEach((bit, rx) => { if (bit === "1") for (let u = 0; u < size; u++) for (let v = 0; v < size; v++) lit.push([x + (i * 6 + rx) * size + u, y + ry * size + v]); })));
    const put = (px: number, py: number, val: number) => { if (px >= 0 && px < W && py >= 0 && py < H) out[py * W + px] = out[py * W + px] * (1 - alpha) + val * alpha; };
    const edged = new Set<number>();
    for (const [px, py] of lit) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const k = (py + dy) * 10000 + px + dx; if (!edged.has(k)) { edged.add(k); put(px + dx, py + dy, 16); } }
    for (const [px, py] of lit) put(px, py, 235);
    return out;
  };
  const run = (frames: Float32Array[]) => { const out = new Uint8Array(frames.length * N); frames.forEach((f, i) => { for (let p = 0; p < N; p++) out[i * N + p] = cl(f[p]); }); return findTextChanges(out, { width: W, height: H, fps: FPS }); };
  const seq = (n: number, fn: (i: number) => Float32Array) => Array.from({ length: n }, (_, i) => fn(i));

  it("(a) over a moving picture with a caption held, the whole picture dimmed, or one white flash, is reported as a change", () => {
    // Both light refusals need part of the frame to hold still, and here none does.
    for (const v of [1, 2, 4]) {
      const moving = (i: number) => say(texture(i * v, i * v / 2), "SALE NOW", 30, 250, 2);
      const dimmed = (k: number, n: number) => run(seq(48, (i) => moving(i).map((x) => x * (i < 18 ? 1 : i < 18 + n ? 1 - ((1 - k) * (i - 17)) / n : k)) as Float32Array));
      expect([dimmed(0.5, 3), dimmed(0.5, 6), dimmed(0.2, 6)], `${v} px a frame`).toEqual([[3], [3, 3.83], [3]]);
      const flash = run(seq(48, (i) => (i === 18 ? (moving(i).map((x) => x * 0.3 + 180) as Float32Array) : moving(i))));
      expect(flash, `${v} px a frame`).toEqual([3]);
    }
  });

  it("(c) a caption that fades in and out over 8 frames over a smooth picture panning 3 pixels a frame can be missed both ways", () => {
    const [ang, ph] = [2.177, 0.71];
    const frames = seq(66, (i) => {
      const f = shade(i * 3 * Math.cos(ang) + 500, i * 3 * Math.sin(ang) + 500, 110, ph);
      let a = 0;
      if (i >= 18) a = Math.min(1, (i - 17) / 8);
      if (i >= 42) a = Math.max(0, 1 - (i - 41) / 8);
      return a > 0 ? say(f, "ORDER", 16, 254, 2, a) : f;
    });
    expect(run(frames)).toEqual([]);
    // The same caption coming and going at once is found both ways.
    const sudden = seq(66, (i) => { const f = shade(i * 3 * Math.cos(ang) + 500, i * 3 * Math.sin(ang) + 500, 110, ph); return i >= 18 && i < 42 ? say(f, "ORDER", 16, 254, 2) : f; });
    expect(run(sudden)).toEqual([3, 7]);
  });

  it("(d) a cut the reader missed between two soft pictures that differ in half the squares or fewer, with a caption in the second, is reported", () => {
    expect(run(seq(48, (i) => (i < 18 ? shade() : say(shade(5, 5, 110, 0.3), "SALE NOW", 30, 250, 1))))).toEqual([3]);
  });
});

describe("a search that has to stop", () => {
  it("stops when told, between moments, and keeps nothing it found: a stop that throws is a stop", () => {
    const frames = video([...hold(A, 18), ...hold(written(A, ...CAPTION), 18)]);
    let asked = 0;
    expect(findTextChanges(frames, { width: W, height: H, fps: FPS, stop: () => ++asked > 25 })).toBeNull();
    expect(asked).toBe(26);
    expect(findTextChanges(frames, { width: W, height: H, fps: FPS, stop: () => { throw new Error("TEST"); } })).toBeNull();
    expect(findTextChanges(frames, { width: W, height: H, fps: FPS, stop: () => false })).toEqual([3]);
  });
});

describe("captions that change word by word", () => {
  const words = ["SALE", "SALE ENDS", "SALE ENDS TODAY", "NOW", "NOW OR", "NOW OR NEVER"];
  it("words that build up and stay: changes are found, never closer than half a second", () => {
    // A new word every third of a second over a moving picture, after two seconds with none.
    const frames = [...panning(A, 0, 12), ...words.flatMap((w, i) => panning(A, 12 + i * 2, 2, [w, 45, 220])), ...panning(A, 24, 18, ["NOW OR NEVER", 45, 220])];
    const got = find(frames);
    expect(got.length).toBeGreaterThan(1);
    expect(got[0]).toBe(2);
    expect(got.every((t, i) => i === 0 || t - got[i - 1] >= TEXT.joinSec - 0.001)).toBe(true);
  });

  it("words that replace one another several times a second: the dark edge round the letters holds still where words overlap, so changes are found, never closer than half a second", () => {
    const frames = Array.from({ length: 30 }, (_, i) => panning(A, 6 + i, 1, [["SALE", "ENDS", "TODAY", "NOW", "OR", "NEVER"][Math.floor(i / 2) % 6], 70, 220])[0]);
    const got = find([...panning(A, 0, 6), ...frames]);
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThanOrEqual(Math.floor(36 / FPS / TEXT.joinSec));
    expect(got.every((t, i) => i === 0 || t - got[i - 1] >= TEXT.joinSec - 0.001)).toBe(true);
  });
});

describe("the size of the frames", () => {
  it("about the same number of pixels whatever the shape, the shape kept, even sides", () => {
    expect(textFrameSize(1080, 1920)).toEqual({ width: 180, height: 320 });
    expect(textFrameSize(1920, 1080)).toEqual({ width: 320, height: 180 });
    expect(textFrameSize(1080, 1080)).toEqual({ width: 240, height: 240 });
    const s = textFrameSize(1080, 1350)!;
    expect([s.width % 2, s.height % 2, Math.abs(s.width / s.height - 0.8) < 0.02, Math.abs(s.width * s.height - TEXT.area) / TEXT.area < 0.02]).toEqual([0, 0, true, true]);
    for (const [w, h] of [[0, 100], [100, Number.NaN], [null, 100], [-5, 10]] as [number, number][]) expect(textFrameSize(w, h)).toBeNull();
  });
});

describe("text that fades", () => {
  it("in or out over up to a second, on a soft, a busy or a moving picture: found once, from when the fade begins to just after it ends", () => {
    const mixU = (X: Uint8Array, Y: Uint8Array, k: number) => X.map((v, i) => Math.round(v * (1 - k) + Y[i] * k));
    for (const P of ["soft", "busy", "moving"]) for (const n of [1, 2, 3, 6]) {
      const base = (i: number) => (P === "soft" ? soft(1) : P === "busy" ? A : moved(A, i * 3, i * 2));
      const fadeIn = Array.from({ length: 48 }, (_, i) => { const k = Math.max(0, Math.min(1, (i - 17) / n)); return mixU(base(i), written(base(i), ...CAPTION), k); });
      const fadeOut = Array.from({ length: 48 }, (_, i) => { const k = Math.max(0, Math.min(1, (i - 17) / n)); return mixU(written(base(i), ...CAPTION), base(i), k); });
      for (const [what, frames] of [["in", fadeIn], ["out", fadeOut]] as const) {
        const got = find(frames);
        expect(got.length, `${P} ${what} ${n}`).toBe(1);
        expect(got[0] >= 3 && got[0] <= (17 + n) / FPS + 0.2, `${P} ${what} ${n}: ${got}`).toBe(true);
      }
    }
  });
});

