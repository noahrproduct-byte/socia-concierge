// How a line of live type is drawn (components/studio/remotion/ClipComposition.tsx
// KineticLine: the Showroom and Mograph themes' "letters" entrance, the letters
// rising one by one out of a mask). A stored cut draws it as it always has: in a
// dark pill, a soft shadow, the accent rule under it, on one line. A cut built
// since 2026-11-29 (edl.textLook "clean") follows the Text background, draws the
// rule and a pill on the soft shadow only when the theme asks, and wraps at whole
// words with every word fitting the frame. Pure, unit-tested (defaultLook.test.ts).
import { readableOn } from "@/lib/textPresets";
import type { TextBox } from "./style";

export type LiveTypeLook = {
  /** the pill behind the words, a CSS colour; null = none */
  fill: string | null;
  /** the words' colour */
  ink: string;
  /** what is around the letters */
  edge: "outline" | "shadow" | "none";
  /** the accent rule draws in under the words */
  rule: boolean;
  /** the words wrap at whole words inside the frame (a stored cut's stay on one line, as they always did) */
  wrap: boolean;
};

/** The dark pill stored cuts draw every live-type line in. */
export const LIVE_TYPE_PILL = "rgba(10,8,6,0.55)";

/**
 * The look of a live-type line. `follow`: the cut was built with the clean default (edl.textLook "clean"); without it
 * the look is the one stored cuts have always drawn, whatever the Text background says.
 */
export function liveTypeLook(a: { textBox: TextBox; accent: string; themePill: boolean; themeRule: boolean; follow: boolean }): LiveTypeLook {
  if (!a.follow) return { fill: LIVE_TYPE_PILL, ink: "#fff", edge: "shadow", rule: true, wrap: false };
  const brand = /^#[0-9a-f]{6}$/i.test(a.accent) ? a.accent : null;
  const fill = a.textBox === "dark" || (a.textBox === "none" && a.themePill) ? LIVE_TYPE_PILL : a.textBox === "light" ? "rgba(255,255,255,0.92)" : a.textBox === "accent" && brand ? brand : null;
  const ink = a.textBox === "light" ? "#000" : a.textBox === "accent" && brand ? readableOn(brand) : "#fff";
  const edge = a.textBox === "outline" ? "outline" : a.textBox === "plain" || a.textBox === "light" ? "none" : "shadow";
  return { fill, ink, edge, rule: a.themeRule, wrap: true };
}

/** The type size of a live-type line, px, for a frame `width` px wide: its usual size, smaller when a long line needs it. */
export function liveTypeBaseSize(lines: string[], width: number): number {
  return Math.round((lines.some((l) => l.length > 16) ? 64 : 78) * (width / 1080));
}

/**
 * How wide one letter of a heavy sans is, in ems (Montserrat and Inter Tight at 800, the widest faces the lines are
 * set in): capitals and the round lowercase letters run wide, M and W widest, i, l and punctuation narrow. Until
 * 2026-11-30 every letter counted 0.66 em, and a long word in heavy capitals had its last letters cut off by its mask.
 * Errs wide, so a long word shrinks rather than clips.
 */
export function letterEm(ch: string): number {
  if (/[MW]/.test(ch)) return 1.08;
  if (/[mw]/.test(ch)) return 0.95;
  if (/[IJ]/.test(ch)) return 0.42;
  if (/[il|.,:;'!]/.test(ch)) return 0.34;
  if (/[jtfr]/.test(ch)) return 0.48;
  if (/\p{Lu}/u.test(ch)) return 0.82;
  if (/[0-9]/.test(ch)) return 0.7;
  if (/\p{Ll}/u.test(ch)) return 0.66;
  return 0.72;
}

/** A word's width in ems, set in a heavy sans. */
export const wordEm = (word: string): number => Array.from(word).reduce((n, ch) => n + letterEm(ch), 0);

/**
 * The size for a line that wraps: the usual size, made smaller until the longest single word fits the room inside
 * the frame (92% of it, less the pill's padding), so one over-wide word can never run off the frame. Pure.
 */
export function liveTypeSize(lines: string[], width: number, padX: number): number {
  // A line that wraps can be set big (the founder ad, 2026-12-13: at 64 px "Your entire social media team" read as a
  // tiny line at the top of the frame): by how much it says, so a long line doesn't fill the picture.
  const letters = lines.join(" ").length;
  const base = Math.round((letters > 40 ? 76 : letters > 16 ? 92 : 112) * (width / 1080));
  const room = width * 0.92 - 2 * padX;
  // Each word must fit: its letters at this size plus the 1 px tracking after each.
  // and, erring wide, at 0.82 em a letter whatever the letters are.
  const fits = lines.flatMap((l) => l.split(/\s+/)).filter(Boolean).map((w) => Math.min((room - Array.from(w).length) / Math.max(0.5, wordEm(w)), room / (Array.from(w).length * 0.82)));
  return Math.max(12, Math.min(base, Math.floor(Math.min(Infinity, ...fits))));
}

/**
 * How far the edge reaches past the letters, px: each word is its own mask so the line can wrap, and a mask that
 * hugged the letters would cut their shadow or outline off. The mask is padded by this much and pulled back by a
 * negative margin, so the layout doesn't move. Pure.
 */
export function liveTypeBleed(edge: LiveTypeLook["edge"], size: number, width: number): number {
  if (edge === "outline") return Math.ceil(Math.max(2, Math.round(size * 0.1)) / 2) + 1;
  if (edge === "shadow") return Math.round((14 * width) / 1080);
  return 0;
}

/**
 * What the Text background control reaches on a cut (components/studio/ClipBuilder.tsx): the text lines unless they
 * are a stored cut's live type (which keeps its dark pill, liveTypeLook `follow` false), the captions when they take
 * their edge from it (no edge of their own, no caption box, not a motion caption style), and an ending card drawn in
 * the cut's style. The control shows only where it changes something, so it is never a dead control. Pure.
 */
export function textBackgroundReach(a: { letters: boolean; follow: boolean; captionsFollow: boolean; endCardStyle: boolean }): { lines: boolean; any: boolean } {
  const lines = !a.letters || a.follow;
  return { lines, any: lines || a.captionsFollow || a.endCardStyle };
}
