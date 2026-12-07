// Where the text over the picture likely changes (./textChanges.ts), on frames made here: every picture and every
// word below is made up ("TEST"), not footage. The detector was also tried on one real edit before its thresholds
// were set (docs/editing-knowledge/PERSONAL-DNA.md, "Text that changes inside a shot"); the reader's own test puts
// its frames through the whole pass (./readFile.test.ts).

import { describe, expect, it } from "vitest";
import { TEXT, findTextChanges, textFrameSize } from "./textChanges";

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

  it("a lower third that slides in and stays: found as it begins to cover the picture and again as it comes to rest", () => {
    const bar = (P: Uint8Array, left: number) => { const out = new Uint8Array(P); for (let y = 250; y < 270; y++) for (let x = Math.max(0, left); x < Math.min(W, left + 120); x++) out[y * W + x] = 20; return written(out, "SALE ENDS", left + 8, 256, { edge: null }); };
    const slide = [-120, -90, -60, -30].map((left) => bar(A, left));
    const got = find([...hold(A, 18), ...slide, ...hold(bar(A, 0), 18)]);
    // The picture it covers goes while it slides (what goes cannot be told from text that goes), and it holds still
    // from the frame it comes to rest: more than half a second apart, so two.
    expect(got).toEqual([3.17, (18 + slide.length) / FPS].map((t) => Math.round(t * 100) / 100));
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
