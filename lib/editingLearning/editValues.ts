// What a value a person set by hand in the editor (lib/editingDna/feedback.ts FEEDBACK_THINGS, as a feedback row
// keeps it) is as a value of the shared style schema (lib/editingKnowledge/style.ts), and how it is said. Pure.
//
// The translation is the one lib/editingKnowledge/existingStyle.ts already uses for the brand's saved video style
// (fromBrandPreset), and no looser: a value the shared schema has no place for, or that the translation there does
// not make, has none here either (null), and nothing is proposed or remembered from it. Where this file translates a
// thing existingStyle.ts leaves untranslated, the header of each entry says why it is safe:
//   - the captions' own font: the same font ids and categories as the video's font, at captions.font;
//   - how the captions come in: the editor's own ids are the schema's ids (CAPTION_ANIMATIONS);
//   - the transitions: only where every join after the first is the same one transition that is not a plain cut
//     (the editor's ids are the schema's, TRANSITIONS);
//   - the brand colour: one colour, as a list of one at color.brandColors;
//   - the length: the length to a tenth of a second, as a range of that one number at pacing.durationSec.
// Not translated, as in existingStyle.ts: the caption size (s, m, l has no fraction of the frame), the highlight
// colour (the schema's highlight needs a mode the editor's colour does not say), captions placed "lower" (the
// schema's slots are top, middle and bottom), the captions following the video's font, and every thing with no
// style path (captions shown, the opening shot, the number of shots).

import { TEXT_BOX_LABEL } from "@/lib/editingKnowledge/personalize";
import { FEEDBACK_THINGS, type FeedbackKind, type FeedbackValue } from "@/lib/editingDna/feedback";
import { styleSpec, type FontSpec, type StyleSpec } from "@/lib/editingKnowledge/style";
import { CAPTION_ANIMATIONS, CAPTION_STYLES, DEFAULT_STYLE, FONTS, TEXT_BOXES, sanitizeStyle, type TextBox } from "@/lib/studioClips/style";
import { TRANSITIONS } from "@/lib/studioClips/types";

/**
 * The editor's fonts by kind, for the schema's font category: the same table as existingStyle.ts EDITOR_FONT_CATEGORY
 * (which is not exported; ./editValues.test.ts holds the two to the same category for every font through
 * readExistingStyle).
 */
export const FONT_CATEGORY: Readonly<Record<string, FontSpec["category"]>> = {
  inter: "sans", montserrat: "sans", tiktok: "sans", poppins: "sans", instrument: "sans", intertight: "sans", nunito: "sans",
  anton: "display", bebas: "display", playfair: "serif", serif: "serif", spacemono: "mono", kaushan: "script",
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const hex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);
/**
 * One of the editor's fonts that a style may be set in (lib/studioClips/style.ts sanitizeStyle keeps it: the italic
 * serif of a paired hook is not a font a video or its captions are set in), as the schema's font.
 */
function fontOf(id: unknown): FontSpec | null {
  if (typeof id !== "string" || !Object.hasOwn(FONT_CATEGORY, id) || !FONTS.some((f) => f.id === id)) return null;
  if (sanitizeStyle({ ...DEFAULT_STYLE, font: id })?.font !== id) return null;
  return { category: FONT_CATEGORY[id], match: "exact", supportedFontId: id as FontSpec["supportedFontId"] };
}

/** The editor's video-wide text box as the schema's text background: existingStyle.ts textBoxStyle, without the brand's accent colour (a row does not keep it). */
function textBoxStyle(box: TextBox): StyleSpec["typography"] {
  switch (box) {
    case "none": return { background: { kind: "none" } };
    case "outline": return { background: { kind: "none" }, outline: {} };
    case "dark": return { background: { kind: "box", color: "#000000", opacity: 0.72 } };
    case "light": return { background: { kind: "box", color: "#ffffff", opacity: 0.92 } };
    // The colour of the box is the brand's accent, which the row does not keep: the box, and no colour nobody chose.
    case "accent": return { background: { kind: "box" } };
    case "plain": return { background: { kind: "none" }, shadow: false };
  }
}

/** The one transition every join after the first uses, where that is one transition that is not a plain cut. */
function oneTransition(v: FeedbackValue): string | null {
  if (!isObj(v)) return null;
  const kinds = Object.keys(v);
  return kinds.length === 1 && kinds[0] !== "cut" && TRANSITIONS.some((t) => t.id === kinds[0]) ? kinds[0] : null;
}

/**
 * A thing's value as the editor holds it, as a value of the shared style schema; null where there is no such value
 * (see the header). The result is checked against the schema, so a value that would not be stored is never returned.
 */
export function styleValueOf(kind: FeedbackKind, v: FeedbackValue): StyleSpec | null {
  let out: StyleSpec | null = null;
  switch (kind) {
    case "font": { const f = fontOf(v); out = f ? { typography: { font: f } } : null; break; }
    case "caption_font": { const f = v === "same_as_text" ? null : fontOf(v); out = f ? { captions: { font: f } } : null; break; }
    case "text_background": out = typeof v === "string" && (TEXT_BOXES as readonly string[]).includes(v) ? { typography: textBoxStyle(v as TextBox) } : null; break;
    case "brand_colour": out = hex(v) ? { color: { brandColors: [v] } } : null; break;
    case "caption_style": out = typeof v === "string" && CAPTION_STYLES.some((c) => c.id === v) ? { captions: { style: v as never } } : null; break;
    case "caption_position": out = v === "top" || v === "middle" || v === "bottom" ? { captions: { placement: { slot: v } } } : null; break;
    case "caption_animation": out = typeof v === "string" && CAPTION_ANIMATIONS.some((a) => a.id === v) ? { captions: { animation: v as never } } : null; break;
    case "transitions": { const t = oneTransition(v); out = t ? { transitions: { preferred: [t as never] } } : null; break; }
    case "length": out = typeof v === "number" && Number.isFinite(v) && v > 0 ? { pacing: { durationSec: { min: v, max: v } } } : null; break;
    default: out = null;
  }
  return out && styleSpec.safeParse(out).success ? out : null;
}

/** Whether the shared style schema has a place for this thing at all (its path in FEEDBACK_THINGS). */
export const hasStylePlace = (kind: FeedbackKind): boolean => FEEDBACK_THINGS[kind].path !== null;

/**
 * The value a change is grouped by: two changes are "the same change" when they set the thing to the same value as
 * this says it. The transitions are grouped by which transitions are used, not how many joins each has (a cut with
 * more shots has more joins); every other thing by its value as it is.
 */
export function sameChangeKey(kind: FeedbackKind, v: FeedbackValue): string {
  if (kind === "transitions" && isObj(v)) return JSON.stringify(Object.keys(v).sort());
  return stable(v);
}

/** JSON with the keys of an object in order, so two equal values give one key. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------


const POSITION_WORDS: Record<string, string> = { top: "the top", middle: "the middle", bottom: "the bottom", lower: "lower down" };
const label = <T extends { id: string; label: string }>(list: readonly T[], id: unknown): string | null => list.find((x) => x.id === id)?.label ?? null;

/**
 * A value as the editor names it, for "to ..." and "from ...". Null where the thing has no value on the cut (no style
 * of its own, no captions, no shot): said by the caller, never as a value.
 */
export function editValueWords(kind: FeedbackKind, v: FeedbackValue): string | null {
  if (v === null || v === undefined) return null;
  switch (kind) {
    case "font": return label(FONTS, v) ?? String(v);
    case "caption_font": return v === "same_as_text" ? "the same as the text" : label(FONTS, v) ?? String(v);
    case "text_background": return typeof v === "string" && Object.hasOwn(TEXT_BOX_LABEL, v) ? TEXT_BOX_LABEL[v as TextBox] : String(v);
    case "caption_style": return label(CAPTION_STYLES, v) ?? String(v);
    case "caption_position": return typeof v === "string" ? POSITION_WORDS[v] ?? v : null;
    case "caption_animation": return label(CAPTION_ANIMATIONS, v) ?? String(v);
    case "caption_size": return v === "s" ? "small" : v === "m" ? "medium" : v === "l" ? "large" : String(v);
    case "captions_shown": return v === true ? "shown" : "hidden";
    case "transitions": {
      if (!isObj(v)) return null;
      const names = Object.keys(v).sort().map((k) => label(TRANSITIONS, k) ?? k);
      return names.length === 1 ? `${names[0]} throughout` : names.join(" and ");
    }
    case "length": return typeof v === "number" ? `${v} seconds` : null;
    case "shots": return typeof v === "number" ? `${v} shot${v === 1 ? "" : "s"}` : null;
    case "opening_shot": return "another opening shot";
    default: return typeof v === "string" ? v : null;
  }
}
