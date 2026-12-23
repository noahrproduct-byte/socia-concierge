// Applying a theme to a cut: everything the theme decides (the look, the
// captions, the transitions, the motion in each cut, the overlays) is
// written onto the EDL from the one theme object; what the person made (the
// trims, the order, the words of every line, captions on or off, the end
// card's words, the music) is left exactly as it was. Switching themes is
// therefore instant and reversible, and the person's own changes on top of a
// theme are kept as a diff (edl.theme.overrides) that "Reset to theme"
// clears. Pure, unit-tested (apply.test.ts).
import { chosenOf, keptMotion, keptSpeed, trueIntents, without } from "../director";
import { linesOnWords } from "../lineTiming";
import { sentences } from "../speech";
import type { Edl, EdlSegment, SegmentMotion, TranscriptWord, TransitionKind } from "../types";
import { LEGACY_STYLE, captionStyle, keepOwn, type CaptionAnimation, type CaptionPosition, type CaptionSize, type CaptionStyleId, type EdlStyle, type FontId, type TextBox } from "../style";
import { TEXT_PRESETS, fitLine, isTextPresetId, type TextPresetId } from "@/lib/textPresets";
import { deepDiff, withOverrides, type Theme } from "./schema";
import { themeById } from "./index";
import { cleanPunches } from "../punch";
import { THEMES } from "./index";
import { cutSpeaks } from "@/lib/music/taste";

const r2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}$%]/gu, "");

/** The theme a cut really uses (its theme with the person's overrides), or null when it has none. */
export function resolveTheme(edl: Pick<Edl, "theme">): Theme | null {
  const base = themeById(edl.theme?.id);
  return base ? withOverrides(base, edl.theme?.overrides) : null;
}

/** The edit style a theme sets: font, accent, text background and the caption look. */
export function styleFromTheme(t: Theme): EdlStyle {
  const ty = t.typography;
  const size: CaptionSize = (ty.captionSize as CaptionSize | undefined) ?? (ty.sizeScale >= 1.15 ? "l" : ty.sizeScale <= 0.92 ? "s" : "m");
  return {
    font: ty.font as FontId,
    accent: t.color.accent,
    textBox: ty.textBox as TextBox,
    captions: {
      position: ty.captionPosition as CaptionPosition,
      size,
      box: ty.pill,
      uppercase: ty.transform === "upper",
      preset: ty.captionPreset as CaptionStyleId,
      highlight: ty.highlight,
      animation: ty.captionAnimation as CaptionAnimation,
      // The captions' own face and edge, when a caption style was picked on top of the theme; the lines keep the theme's.
      ...(ty.captionFont ? { font: ty.captionFont as FontId } : ty.captionFollow ? { followFont: true as const } : {}),
      ...(ty.captionTextBox ? { textBox: ty.captionTextBox as TextBox } : {}),
    },
  };
}

/**
 * A style as theme overrides (the patch setThemeOverride takes): what a brand preset, the account's own look or a
 * reference sets, recorded on the theme so a later change of the look (a caption style, a colour) restyles from it
 * instead of from the bare theme. Until 2026-11-29 such a style sat on the cut alone, and the first caption change
 * put the theme's font back on every line.
 */
export function overridesForStyle(s: EdlStyle): Record<string, unknown> {
  const c = s.captions;
  return {
    typography: {
      // The size as a caption size, the theme's own scale untouched: the renderer lays captions out at this size and
      // multiplies by sizeScale, so writing the size into sizeScale too drew an "s" or "l" style twice over.
      font: s.font, textBox: s.textBox, captionPosition: c.position, captionSize: c.size, pill: c.box,
      transform: c.uppercase ? "upper" : "none", captionPreset: c.preset, highlight: c.highlight,
      // The animation the captions come in with: the style's own, else its caption style's. Leaving it out let the
      // theme's (Clean's "none") take over at the next unrelated look change.
      captionAnimation: c.animation ?? captionStyle(c.preset).animation,
      ...(c.font ? { captionFont: c.font } : c.followFont ? { captionFollow: true } : {}), ...(c.textBox ? { captionTextBox: c.textBox } : {}),
    },
    color: { accent: s.accent },
  };
}

/**
 * A caption size change on a themed cut, as a theme override: the caption size itself when the cut records one (a new
 * cut from a kept style, overridesForStyle), else the type scale as it always was (`scale`), so a stored cut changes
 * exactly as before. Pure.
 */
export function captionSizeOverride(t: Theme | null | undefined, size: CaptionSize, scale: number): Record<string, unknown> {
  return t?.typography.captionSize ? { captionSize: size } : { sizeScale: scale };
}

export type ApplyContext = {
  /** transcript words by clip id, for sentence steps and word punches */
  words?: Record<string, TranscriptWord[] | null | undefined>;
  /** the look goes on a cut SOCIA just made: joins, moves and speeds chosen for a reason stay (director.ts). A theme the person picks sets them all. */
  keepIntent?: boolean;
};

/** Times in a clip where the emphasised words are said, inside the cut. */
function punchTimes(s: EdlSegment, words: TranscriptWord[] | null | undefined, emphasis: string[] | undefined): number[] {
  if (!words?.length || !emphasis?.length) return [];
  const marked = new Set(emphasis);
  return words.filter((w) => marked.has(norm(w.text)) && w.startMs / 1000 >= s.in && w.startMs / 1000 <= s.out).map((w) => r2(w.startMs / 1000));
}

/** The motion a theme gives one cut: its slow move (alternating in and out on the fast themes), word punches and shake. */
export function motionForSegment(t: Theme, s: EdlSegment, index: number, words: TranscriptWord[] | null | undefined, emphasis: string[] | undefined): SegmentMotion | undefined {
  const m: SegmentMotion = {};
  const z = t.motion.zoom;
  const talks = z.quietOnly === true && (words ?? []).some((w) => w.startMs / 1000 >= s.in && w.startMs / 1000 < s.out);
  if (z.kind !== "none" && (z.from !== 1 || z.to !== 1) && !talks) {
    const flip = z.kind === "out" || (z.kind === "alternate" && index % 2 === 1);
    const focal = s.frame ? { x: s.frame.x, y: s.frame.y } : { x: 0.5, y: 0.45 };
    m.zoom = { from: flip ? z.to : z.from, to: flip ? z.from : z.to, x: focal.x, y: focal.y, ease: z.ease };
  }
  if (t.motion.shake > 0) m.shake = t.motion.shake;
  if (t.motion.punchIn > 0) {
    const at = punchTimes(s, words, emphasis);
    if (at.length) m.punch = { at: at.slice(0, 40), amount: t.motion.punchIn };
  }
  return Object.keys(m).length ? m : undefined;
}

/** Sentence ends inside a talking cut, as punch-in points, so the frame steps in and out as the speaker moves on. */
export function sentencePunches(s: EdlSegment, words: TranscriptWord[] | null | undefined): number[] {
  if (!words?.length) return [];
  const inside = words.filter((w) => w.startMs / 1000 >= s.in && w.endMs / 1000 <= s.out);
  if (inside.length < 4) return [];
  const ends = sentences(inside).slice(0, -1).map(([, b]) => r2(inside[b].endMs / 1000));
  return cleanPunches(ends, s.in, s.out);
}

/**
 * The cut with the theme applied. Trims, order, words, captions on or off,
 * the end card's words, the music and the voiceover stay; the style, the
 * transitions, the motion in every unlocked cut and the opening line's look
 * follow the theme. Overrides are cleared (this is the theme as shipped).
 */
export function applyTheme(edl: Edl, theme: Theme, ctx: ApplyContext = {}): Edl {
  const words = ctx.words ?? {};
  const transition = theme.motion.transition as TransitionKind;
  const segments = edl.segments.map((s, i) => {
    const speed = keptSpeed(s);
    const next: EdlSegment = ctx.keepIntent ? { ...s } : { ...without(speed && !s.chosen ? { ...s, chosen: chosenOf(s, edl.segments[i - 1]) } : s, "join", "move", ...(speed ? [] : ["speed" as const])) };
    const why = ctx.keepIntent ? s.intent : undefined;
    if (i > 0) { if (why?.join) { /* stays as chosen */ } else if (transition === "cut") delete next.transition; else next.transition = transition; }
    else delete next.transition;
    if (!s.motion?.locked) {
      const own = motionForSegment(theme, s, i, words[s.clipId], edl.emphasis);
      const m = why ? keptMotion(s, own) : speed ? { ...own, speed } : own;
      if (m) next.motion = m; else delete next.motion;
    }
    // Talking-head themes step the zoom at sentence ends; other themes leave a cut's own punches alone.
    if (theme.motion.alternateZoom && !why?.move) {
      const p = sentencePunches(s, words[s.clipId]);
      if (p.length) next.punches = p;
    }
    return next;
  });
  // The opening line takes the theme's title look; the words are the person's.
  const title = theme.typography.titlePreset as TextPresetId;
  const text = edl.text.map((t) => {
    // An opening already set as designed text (the Hook Pair) keeps it under a plain title look: the pair is the default now.
    if (t.role !== "opening" || !isTextPresetId(title) || (t.presetId === "hook_pair" && title === "hook_title")) return t;
    const fit = fitLine(t.text, TEXT_PRESETS[title]);
    // A theme changes how the line looks, never what it says: words that don't fit the theme's title look keep
    // the look they have (until 2026-11-26 they were cut short at a whole word). Where the person put the line stays.
    if (fit.shortened) return t;
    const { slot: mine, ...rest } = t;
    return { ...rest, text: fit.text, presetId: fit.preset.id, ...(fit.slot ? { slot: fit.slot } : mine ? { slot: mine } : {}) };
  });
  const out: Edl = { ...edl, segments, text, style: styleFromTheme(theme), theme: { id: theme.id } };
  // A theme without captions keeps them off (the switch the person has); leaving one for a theme with captions
  // gives the switch back, and the auto-edit puts them on where there is speech.
  // Only on the way INTO such a theme: a change made on top of it (a font, a colour, a caption style) re-applies the
  // same theme, and used to switch captions the person had turned on straight back off.
  if (theme.typography.captions === false && edl.theme?.id !== theme.id) { out.captions = null; out.captionsOff = true; }
  else if (edl.captionsOff && edl.theme?.id && THEMES.find((t) => t.id === edl.theme!.id)?.typography.captions === false) delete out.captionsOff;
  // Ducking follows the theme only on the way into it, and only where someone is talking (8 heard words, as when the
  // music is first added). Re-applying the same theme (a font, a colour) keeps the person's own switch, and a food reel
  // with an "okay, okay" in it no longer gets the music dipping under it (2026-12-11).
  if (out.soundtrack && edl.theme?.id !== theme.id) {
    const duck = theme.audio.duck < 1 && cutSpeaks(edl.segments, words);
    out.soundtrack = duck ? { ...out.soundtrack, duck: true } : (({ duck: _d, ...st }) => { void _d; return st; })(out.soundtrack);
  }
  // A join or a speed the theme changes moves every shot after it: the lines on their words go along.
  out.text = linesOnWords({ ...edl, text: out.text }, out);
  // What SOCIA did on purpose and is still in the cut, and the note saying it (director.ts).
  return trueIntents(keepOwn(out), words);
}

/**
 * A change on top of the theme (the Text, Captions, Effects, Transitions
 * or Adjust tabs): kept as a diff against the shipped theme, and the cut
 * re-styled from the result. Per-cut motion the person set stays locked.
 */
export function setThemeOverride(edl: Edl, patch: Record<string, unknown>, ctx: ApplyContext = {}): Edl {
  const base = themeById(edl.theme?.id);
  if (!base) return edl;
  const current = withOverrides(base, edl.theme?.overrides);
  const next = withOverrides(current, patch);
  const overrides = deepDiff(base, next);
  const theme = { id: base.id, ...(overrides ? { overrides } : {}) };
  // A change to how things look (the caption style, a font, a colour, the grade, the layout marks) restyles and
  // nothing else: the cuts, their joins and motion, and every line of text stay exactly as they are. Until
  // 2026-11-26 every such change re-applied the whole theme, which reset each join to the theme's own, re-fitted
  // the opening line and, on a theme without captions, switched the captions off again.
  if (lookOnly(patch)) {
    const out: Edl = { ...edl, style: styleFromTheme(next), theme };
    const captions = (patch.typography as { captions?: unknown } | undefined)?.captions;
    if (captions === false) { out.captions = null; out.captionsOff = true; }
    else if (captions === true) delete out.captionsOff;
    return keepOwn(out);
  }
  return { ...applyTheme(edl, next, ctx), theme };
}

/** Whether a theme change only touches the look: typography (but not which title look), colour or layout marks. */
function lookOnly(patch: Record<string, unknown>): boolean {
  const keys = Object.keys(patch);
  if (!keys.length || keys.some((k) => k !== "typography" && k !== "color" && k !== "layout")) return false;
  const ty = patch.typography as Record<string, unknown> | undefined;
  return !ty || !("titlePreset" in ty);
}

/** The theme as shipped: overrides dropped, every cut's own motion unlocked and set again. */
export function resetToTheme(edl: Edl, ctx: ApplyContext = {}): Edl {
  const base = themeById(edl.theme?.id);
  if (!base) return edl;
  const unlocked = { ...edl, segments: edl.segments.map((s) => { if (!s.motion?.locked) return s; const { locked: _l, ...m } = s.motion; void _l; return { ...s, motion: m }; }) };
  return applyTheme(unlocked, base, ctx);
}

/** The style a cut draws with: its theme's, or its own, or what a stored cut with neither has always drawn as. */
export const effectiveStyle = (edl: Pick<Edl, "style" | "theme">): EdlStyle => edl.style ?? (resolveTheme(edl) ? styleFromTheme(resolveTheme(edl)!) : LEGACY_STYLE);
