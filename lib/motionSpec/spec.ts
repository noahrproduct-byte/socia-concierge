// The motion spec: a designed moment as data, not code (docs/finance/creative-freedom-investigation-2026-12-13.md,
// "Proposed design"). A small scene graph of layers (text, shape, icon, a window onto the video) with keyframed
// properties, word staggers, a stage camera and sound cues from SOCIA's own library. One generic component plays it
// (components/studio/remotion/MotionLayer.tsx); people can edit it, which they can't do with code.
//
// validateSpec is the gate: anything a model writes goes through it, and anything invalid is rejected, never patched.
// Geometry is in shares of the frame (0 to 1, from the top-left), times in seconds from the moment's start, colours
// are the look's tokens (never a free colour), every word on screen was said (or is the brand's own spelling), and
// assets come only from SOCIA's icon set and sound library. Pure: no React, no SDK.
import { isSceneIcon, type SceneIconId } from "@/lib/studioClips/sceneIcons";
import { isSfxId, type SfxId } from "@/lib/studioClips/sfxLibrary";
import type { Band } from "@/lib/studioClips/placement";

export const MOTION_LIMITS = { layers: 24, durSec: 6, minDurSec: 0.6, cues: 4, keys: 12, textChars: 60, staggerStep: 0.5 } as const;
/** Where layers may sit: clear of the frame's edges and of the apps' own buttons at the bottom and right. */
export const SAFE = { left: 0.06, right: 0.94, top: 0.1, bottom: 0.8 } as const;

export const EASES = ["linear", "in", "out", "inOut", "back", "spring"] as const;
export type Ease = (typeof EASES)[number];
/** A property's value at `t` seconds; the move into it from the key before uses `ease`. */
export type Key = { t: number; v: number; ease?: Ease };
export const PROPS = ["x", "y", "scale", "rotate", "opacity", "blur"] as const;
export type Prop = (typeof PROPS)[number];
/** Keyframes per property. x and y move the layer by shares of the frame; rotate in degrees; blur in px at 1080 wide. */
export type Anim = Partial<Record<Prop, Key[]>>;
/** The look's colours: text and lines (ink), the dark field (paper), the brand's accent, a quieter grey (muted). */
export const TOKENS = ["ink", "paper", "accent", "muted"] as const;
export type Token = (typeof TOKENS)[number];

type Base = { id: string; x: number; y: number; anim?: Anim };
/** Text, centred on (x, y): size is the type's height as a share of the frame's width. */
export type TextLayer = Base & {
  type: "text"; text: string; size: number; color: Token; weight?: 500 | 700 | 800; italic?: boolean; maxWidth?: number;
  /** each word (or letter) comes on `step` seconds after the last, from these offsets, over `dur` seconds */
  stagger?: { by: "word" | "letter"; step: number; dur?: number; from: { y?: number; opacity?: number; scale?: number; blur?: number } };
};
/** A rectangle, circle or line centred on (x, y), w by h in shares of the frame's width and height; a circle is round: w across, h unused. */
export type ShapeLayer = Base & { type: "shape"; shape: "rect" | "circle" | "line"; w: number; h: number; color: Token; radius?: number };
export type IconLayer = Base & { type: "icon"; icon: SceneIconId; size: number; color: Token };
/** The video itself, seen through a box (a push-in frame, a picture-in-picture). */
export type WindowLayer = Base & { type: "window"; w: number; h: number; radius?: number };
export type Layer = TextLayer | ShapeLayer | IconLayer | WindowLayer;
export type Cue = { t: number; sfx: SfxId };

export type MotionSpec = {
  v: 1;
  dur: number;
  /** what is behind the layers: the picture as it is, the picture darkened, or the dark field (over covered footage) */
  backdrop: "none" | "dim" | "solid";
  layers: Layer[];
  /** the stage camera over every layer: a push (scale), a pan (x) or a tilt (y) */
  camera?: Pick<Anim, "x" | "y" | "scale" | "rotate">;
  sound?: Cue[];
};

/** What a spec is checked against: the words said over its moment, the brand's spellings, the head, covered or not. */
export type SpecContext = {
  heard: string[];
  spellings?: string[];
  /** the person's head in this moment (placement.ts), or null when no one is seen */
  head?: Band | null;
  /** the moment is over covered footage: the dark field, no face to keep clear of */
  covered?: boolean;
  /** the shape only, not the words: a spec already checked against the speech, kept as a person edits it */
  anyWords?: boolean;
};

const SMALL = new Set("a an the and or but so of to in on at for with from by is are was were be it its it's this that these those i you your we our they them he she his her my me us not no yes just".split(" "));
const norm = (w: string) => w.toLowerCase().replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N}%$']/gu, "");
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A text layer's box, estimated: about 0.55 of the type size a character, wrapped at maxWidth. */
export function textBox(l: TextLayer): { w: number; h: number } {
  const line = l.size * 0.55 * l.text.length;
  const w = Math.min(line, l.maxWidth ?? SAFE.right - SAFE.left);
  const lines = Math.max(1, Math.ceil(line / Math.max(0.05, w)));
  return { w, h: (l.size * 1.2 * lines * 9) / 16 };
}

/** A layer's box at rest, as shares of the frame (heights in the frame's own height). */
export function layerBox(l: Layer): { left: number; right: number; top: number; bottom: number } {
  const { w, h } = l.type === "text" ? textBox(l) : l.type === "icon" ? { w: l.size, h: (l.size * 9) / 16 } : l.type === "shape" && l.shape === "circle" ? { w: l.w, h: (l.w * 9) / 16 } : { w: l.w, h: l.h };
  return { left: l.x - w / 2, right: l.x + w / 2, top: l.y - h / 2, bottom: l.y + h / 2 };
}

function checkAnim(anim: Anim | undefined, dur: number, where: string, errors: string[]) {
  if (!anim) return;
  for (const [p, keys] of Object.entries(anim)) {
    if (!(PROPS as readonly string[]).includes(p)) { errors.push(`${where}: unknown property ${p}`); continue; }
    if (!Array.isArray(keys) || !keys.length || keys.length > MOTION_LIMITS.keys) { errors.push(`${where}.${p}: 1 to ${MOTION_LIMITS.keys} keys`); continue; }
    let last = -1;
    for (const k of keys) {
      if (!num(k?.t) || !num(k?.v) || k.t < 0 || k.t > dur + 0.001 || k.t < last) { errors.push(`${where}.${p}: keys need times in order within the moment`); break; }
      if (k.ease && !(EASES as readonly string[]).includes(k.ease)) errors.push(`${where}.${p}: unknown ease ${k.ease}`);
      if (p === "opacity" && (k.v < 0 || k.v > 1)) errors.push(`${where}.opacity: 0 to 1`);
      if (p === "scale" && (k.v < 0 || k.v > 4)) errors.push(`${where}.scale: 0 to 4`);
      if (p === "blur" && (k.v < 0 || k.v > 40)) errors.push(`${where}.blur: 0 to 40`);
      if ((p === "x" || p === "y") && Math.abs(k.v) > 1) errors.push(`${where}.${p}: a move of at most the frame`);
      if (p === "rotate" && Math.abs(k.v) > 360) errors.push(`${where}.rotate: at most a turn`);
      last = k.t;
    }
  }
}

/**
 * Whether a spec may be played, and why not. Errors are plain sentences for the log and for the model's one retry;
 * a spec with any error is rejected whole.
 */
export function validateSpec(raw: unknown, ctx: SpecContext): { ok: true; spec: MotionSpec } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const s = raw as MotionSpec;
  if (!s || typeof s !== "object" || s.v !== 1) return { ok: false, errors: ["not a motion spec (v 1)"] };
  if (!num(s.dur) || s.dur < MOTION_LIMITS.minDurSec || s.dur > MOTION_LIMITS.durSec) errors.push(`dur: ${MOTION_LIMITS.minDurSec} to ${MOTION_LIMITS.durSec} seconds`);
  const dur = num(s.dur) ? s.dur : 0;
  if (!["none", "dim", "solid"].includes(s.backdrop)) errors.push("backdrop: none, dim or solid");
  if (!ctx.covered && s.backdrop === "solid") errors.push("backdrop: solid only over covered footage");
  if (!Array.isArray(s.layers) || !s.layers.length) errors.push("layers: at least one");
  const layers = Array.isArray(s.layers) ? s.layers : [];
  if (layers.length > MOTION_LIMITS.layers) errors.push(`layers: at most ${MOTION_LIMITS.layers}`);
  const said = new Set(ctx.heard.flatMap((t) => t.split(/\s+/)).map(norm).filter(Boolean));
  const spelled = new Set((ctx.spellings ?? []).flatMap((t) => t.split(/\s+/)).map(norm));
  const ids = new Set<string>();
  layers.forEach((l, i) => {
    const where = `layer ${i + 1}${l && typeof l.id === "string" ? ` (${l.id})` : ""}`;
    if (!l || typeof l !== "object" || typeof l.id !== "string" || !l.id) { errors.push(`${where}: needs an id`); return; }
    if (ids.has(l.id)) errors.push(`${where}: id used twice`);
    ids.add(l.id);
    if (!num(l.x) || !num(l.y)) { errors.push(`${where}: x and y`); return; }
    if (l.type === "text") {
      if (typeof l.text !== "string" || !l.text.trim() || l.text.length > MOTION_LIMITS.textChars) errors.push(`${where}: text of 1 to ${MOTION_LIMITS.textChars} characters`);
      if (!num(l.size) || l.size < 0.025 || l.size > 0.3) errors.push(`${where}: size 0.025 to 0.3`);
      if (!(TOKENS as readonly string[]).includes(l.color)) errors.push(`${where}: colour is one of ${TOKENS.join(", ")}`);
      // Every word on screen was said, or is the brand's own spelling; every figure was said as it is shown.
      if (!ctx.anyWords) for (const w of (l.text ?? "").split(/\s+/).map(norm).filter(Boolean)) {
        if (SMALL.has(w) && !/\d/.test(w)) continue;
        if (!said.has(w) && !spelled.has(w)) errors.push(`${where}: "${w}" was not said here`);
      }
      if (l.stagger) {
        if (!["word", "letter"].includes(l.stagger.by) || !num(l.stagger.step) || l.stagger.step < 0 || l.stagger.step > MOTION_LIMITS.staggerStep) errors.push(`${where}: stagger by word or letter, step 0 to ${MOTION_LIMITS.staggerStep} s`);
      }
    } else if (l.type === "shape") {
      if (!["rect", "circle", "line"].includes(l.shape)) errors.push(`${where}: shape is rect, circle or line`);
      if (!num(l.w) || !num(l.h) || l.w <= 0 || l.h <= 0 || l.w > 1 || l.h > 1) errors.push(`${where}: w and h within the frame`);
      if (!(TOKENS as readonly string[]).includes(l.color)) errors.push(`${where}: colour is one of ${TOKENS.join(", ")}`);
    } else if (l.type === "icon") {
      if (!isSceneIcon(l.icon)) errors.push(`${where}: icon from SOCIA's set`);
      if (!num(l.size) || l.size <= 0 || l.size > 0.4) errors.push(`${where}: size up to 0.4`);
      if (!(TOKENS as readonly string[]).includes(l.color)) errors.push(`${where}: colour is one of ${TOKENS.join(", ")}`);
    } else if (l.type === "window") {
      if (s.backdrop === "solid") errors.push(`${where}: no window onto the video over the dark field (the footage there is covered)`);
      if (!num(l.w) || !num(l.h) || l.w <= 0 || l.h <= 0 || l.w > 1 || l.h > 1) errors.push(`${where}: w and h within the frame`);
    } else {
      errors.push(`${where}: type is text, shape, icon or window`);
      return;
    }
    checkAnim(l.anim, dur, where, errors);
    // Where it rests: inside the safe zone, and off the face when the person is seen.
    const b = layerBox(l);
    const full = l.type !== "text" && l.type !== "icon" && l.w >= 0.98 && l.h >= 0.98;
    if (!full && (b.left < SAFE.left - 0.005 || b.right > SAFE.right + 0.005 || b.top < SAFE.top - 0.005 || b.bottom > SAFE.bottom + 0.005)) errors.push(`${where}: outside the safe zone`);
    if (ctx.head && !ctx.covered && s.backdrop !== "solid" && l.type !== "window" && !full) {
      const over = Math.min(b.bottom, ctx.head.bottom) - Math.max(b.top, ctx.head.top);
      if (over > 0.02) errors.push(`${where}: over the face (${ctx.head.top.toFixed(2)} to ${ctx.head.bottom.toFixed(2)} of the height)`);
    }
  });
  checkAnim(s.camera, dur, "camera", errors);
  if (s.camera && Object.keys(s.camera).some((p) => p === "opacity" || p === "blur")) errors.push("camera: x, y, scale or rotate only");
  const cues = s.sound ?? [];
  if (!Array.isArray(cues) || cues.length > MOTION_LIMITS.cues) errors.push(`sound: at most ${MOTION_LIMITS.cues} cues`);
  else for (const c of cues) if (!num(c?.t) || c.t < 0 || c.t > dur || !isSfxId(c.sfx)) errors.push("sound: each cue a library sound within the moment");
  return errors.length ? { ok: false, errors } : { ok: true, spec: s };
}
