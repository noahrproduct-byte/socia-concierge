// Playing a motion spec (spec.ts): a property's value at a moment in time, and each word of a staggered line. Pure,
// so the player (components/studio/remotion/MotionLayer.tsx), the editor and the tests agree on every frame.
import type { Anim, Ease, Key, MotionSpec, Prop, TextLayer } from "./spec";

/** Each property's value when it has no keys: in place, full size, upright, seen, sharp. */
export const REST: Record<Prop, number> = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 };

const clamp01 = (p: number) => Math.min(1, Math.max(0, p));
/** How far along a move is (0 to 1) when `p` of its time has passed. */
export function eased(p: number, ease: Ease = "out"): number {
  const x = clamp01(p);
  switch (ease) {
    case "linear": return x;
    case "in": return x * x * x;
    case "out": return 1 - Math.pow(1 - x, 3);
    case "inOut": return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    // A small overshoot, then settled.
    case "back": { const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }
    // A damped spring that lands on 1 at the end of the move.
    case "spring": return x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(x * Math.PI * 2.6) * (1 - x);
  }
}

/** A property's value at `t` seconds from its keys: held before the first and after the last. */
export function valueAt(keys: Key[] | undefined, t: number, rest: number): number {
  if (!keys?.length) return rest;
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) return b.t === a.t ? b.v : a.v + (b.v - a.v) * eased((t - a.t) / (b.t - a.t), b.ease);
  }
  return keys[keys.length - 1].v;
}

/** Every property of `anim` at `t`. */
export function pose(anim: Anim | undefined, t: number): Record<Prop, number> {
  return { x: valueAt(anim?.x, t, REST.x), y: valueAt(anim?.y, t, REST.y), scale: valueAt(anim?.scale, t, REST.scale), rotate: valueAt(anim?.rotate, t, REST.rotate), opacity: valueAt(anim?.opacity, t, REST.opacity), blur: valueAt(anim?.blur, t, REST.blur) };
}

/** The pieces a staggered line comes on in, each with its own offset from its `from` values (the last piece at rest). */
export function staggerPieces(l: TextLayer, t: number): { text: string; y: number; opacity: number; scale: number; blur: number }[] {
  const pieces = l.stagger?.by === "letter" ? [...l.text] : l.text.split(/(\s+)/).filter((x) => x.length);
  if (!l.stagger) return [{ text: l.text, y: 0, opacity: 1, scale: 1, blur: 0 }];
  const { step, dur = 0.4 } = l.stagger;
  const from = l.stagger.from ?? {};
  let n = 0;
  return pieces.map((text) => {
    if (!text.trim()) return { text, y: 0, opacity: 1, scale: 1, blur: 0 };
    const p = eased((t - step * n++) / Math.max(0.05, dur), "out");
    const mix = (a: number | undefined, rest: number) => (a == null ? rest : a + (rest - a) * p);
    return { text, y: mix(from.y, 0), opacity: mix(from.opacity, 1), scale: mix(from.scale, 1), blur: mix(from.blur, 0) };
  });
}

/**
 * The moment drawn under reduced motion: the time when the most layers are on and still (each staggered line whole),
 * the earliest such. Every layer that is ever shown at once is shown; nothing moves.
 */
export function landedAt(spec: MotionSpec): number {
  let best = 0, bestOn = -1;
  for (let t = 0; t <= spec.dur + 1e-6; t += 0.05) {
    const cam = pose(spec.camera, t);
    if (cam.scale <= 0.01) continue;
    const on = spec.layers.filter((l) => {
      const p = pose(l.anim, t);
      if (p.opacity < 0.95 || p.scale <= 0.01) return false;
      return l.type !== "text" || staggerPieces(l, t).every((w) => w.opacity >= 0.95);
    }).length;
    if (on > bestOn) { bestOn = on; best = t; }
  }
  return best;
}
