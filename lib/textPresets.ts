// On-screen text as locked presets. A person types a line and picks one of
// six looks; the look decides the font, size range, colours, box, where it
// sits and how it comes in. Nothing is dragged, resized or rotated, so every
// line always lands inside the part of the frame that Instagram Reels and
// TikTok leave clear. Positions are relative to that safe zone, never the raw
// frame, and scale from the 1080×1920 reference to any output size. The
// renderer (lib/textRender.ts) draws a preset identically for the preview
// and the export. Pure: no DOM here.
import type { FontId } from "./studioClips/style";
import { EDITOR_INSETS, ZONES, type SafeZoneId } from "./safeZones";

/** The reference frame the numbers below are written for. */
export const REF_FRAME = { width: 1080, height: 1920 } as const;

/**
 * One zone that is clear on both Instagram Reels and TikTok at 1080×1920:
 * the top bar, the bottom caption/username area, and the right-hand column
 * of icons. Insets scale with the frame: left/right by its width, top/bottom
 * by its height.
 */
export const SAFE_INSETS_REF = EDITOR_INSETS;

export type SafeZone = { x: number; y: number; width: number; height: number };

/** `zone` is the cut's own (lib/safeZones.ts); absent is the editor's zone, as it has always been. */
export function safeZoneFor(width: number, height: number, zone: SafeZoneId = "editor"): SafeZone {
  const ins = ZONES[zone].insets;
  const sx = width / REF_FRAME.width, sy = height / REF_FRAME.height;
  const left = Math.round(ins.left * sx), right = Math.round(ins.right * sx);
  const top = Math.round(ins.top * sy), bottom = Math.round(ins.bottom * sy);
  return { x: left, y: top, width: Math.max(0, width - left - right), height: Math.max(0, height - top - bottom) };
}

/** Type and spacing scale from the reference: the short side against 1080, so 16:9 doesn't blow up. */
export const frameScale = (width: number, height: number): number => Math.min(width, height) / REF_FRAME.width;

export type TextSlot = "top" | "middle" | "bottom";
export const TEXT_SLOTS: { id: TextSlot; label: string }[] = [{ id: "top", label: "Top" }, { id: "middle", label: "Middle" }, { id: "bottom", label: "Bottom" }];

export type TextPresetId = "hook_pair" | "step_label" | "hook_title" | "caption_bar" | "callout_box" | "lower_third" | "big_stat" | "subtitle" | "clip_headline" | "chapter";
export const TEXT_PRESET_IDS: TextPresetId[] = ["hook_pair", "step_label", "hook_title", "caption_bar", "callout_box", "lower_third", "big_stat", "subtitle", "chapter"];

export type TextAnimation = "fade" | "pop";

/** Colours for text on video: white on black, as CapCut's defaults are. No look has an accent colour (Big Stat's number was yellow until 2026-12-23). */
export const BRAND = { black: "#000000", white: "#ffffff", yellow: "#ffd400" } as const;

export type TextFont = { family: FontId; weight: number; italic?: boolean };

export type TextBoxStyle = {
  /** A filled box behind the text, an outline around the letters, a soft shadow only, or nothing. */
  kind: "fill" | "outline" | "shadow";
  fill?: string;
  /** Padding around the text, px at the reference size. */
  padding: { x: number; y: number };
  radius: number;
  /** The box spans the whole safe-zone width (a bar) rather than hugging the text. */
  fullWidth?: boolean;
  /** Letter outline, as a share of the font size. */
  strokeRatio?: number;
  strokeColor?: string;
  shadow?: { blur: number; offsetY: number; color: string };
  /** Shadow look: a tight dark halo drawn under the letters before the soft shadow, for bright footage. */
  halo?: string;
  /** A short vertical bar on the left of the box in this colour (lower third). */
  accentBar?: string;
};

export type TextPreset = {
  id: TextPresetId;
  label: string;
  hint: string;
  /** A line that shows the look in the picker. */
  sample: string;
  font: TextFont;
  /** Font size range, px at the reference size; the renderer shrinks from max toward min to fit. */
  size: { min: number; max: number };
  lineHeight: number;
  letterSpacing: number;
  uppercase?: boolean;
  maxLines: number;
  maxChars: number;
  color: string;
  box: TextBoxStyle;
  align: "center" | "left";
  /** Width of the text box as a share of the safe zone's width. */
  widthPct: number;
  slot: TextSlot;
  /** Default timing, seconds from the start of the video. */
  time: { start: number; end: number };
  animation: TextAnimation;
  /**
   * Big Stat: the first line is the number, drawn with this font and size; the
   * lines after it are the subline in the preset's own font and size.
   */
  /** the body keeps its own font (Hook Pair's italic serif); the video's font goes to the lead instead */
  fixedBody?: boolean;
  lead?: { font: TextFont; size: { min: number; max: number }; color: string; gap: number; /** a single line is set as body, not as the lead (Hook Pair) */ needsBody?: boolean; /** how many lines the lead may wrap to (one when absent: Big Stat's number) */ maxLines?: number; /** the biggest size a wrapped lead takes, px at the reference */ wrapMax?: number; /** a lead that fits one line only below this size wraps instead */ oneLineMin?: number; lineHeight?: number; /** the most lines the words under the lead take */ bodyMaxLines?: number };
};

// Noah, 2026-11-06: text must look like a creator typed it in CapCut, not like
// a web app. One font and one look through a video: white with a black outline,
// and at most one solid label that hugs its words. No full-width bars, no
// coloured buttons, no accent stripes.
const BOLD: TextFont = { family: "montserrat", weight: 800 };
// The outline is 8% of the type size (it was 11%, which read as a sticker edge), half that on a thin face (the
// italic serif's counters filled in), and never thicker than OUTLINE_MAX_PX on big type (lib/textRender.ts).
const OUTLINE = { kind: "outline", padding: { x: 0, y: 8 }, radius: 0, strokeRatio: 0.08, strokeColor: BRAND.black } as const;
/** The thickest an outline is drawn, px at the reference size: a 190 px number keeps a crisp edge, not a slab. */
export const OUTLINE_MAX_PX = 9;
// The clean look (2026-11-11 study, docs/studio/edit-references.md): the polished
// Reels set white type with a soft shadow and no outline; the outline is the
// lo-fi native look. Presets drawn with OUTLINE switch to this one when the
// video's text background is "none" (presetInStyle).
// Noah, 2026-11-25 (a pasta Reel): white lines over cream sauce and a white plate nearly vanished, so the
// tight halo is darker and wider; it reads as a soft edge on dark footage and keeps the words on bright food.
const SHADOW: TextBoxStyle = { kind: "shadow", padding: { x: 0, y: 10 }, radius: 0, shadow: { blur: 26, offsetY: 3, color: "rgba(0,0,0,0.6)" }, halo: "rgba(0,0,0,0.8)" };
// "None" in the Text background control (textBox "plain"): white words with nothing around them, no shadow, no outline.
const PLAIN: TextBoxStyle = { kind: "shadow", padding: { x: 0, y: 10 }, radius: 0 };
const SERIF_ITALIC: TextFont = { family: "serif", weight: 400, italic: true };

export const TEXT_PRESETS: Record<TextPresetId, TextPreset> = {
  // The hook the high-end Reels use: a small italic serif line over one or two
  // big heavy words ("the first slice" / "STRAIGHT OUT"). First line is the
  // small one; the lines after it are set big.
  hook_pair: {
    // Noah's caption taste (2026-11-12): a bold line, then the key word set big in the italic serif.
    id: "hook_pair", label: "Hook Pair", hint: "A bold line over one or two big words in italic serif. First line is the bold one.", sample: "wait for the\ncheese pull",
    // 2026-12-23 (Noah's text brief, after a 78-character hook fell back to the small plain caption): the bold lead
    // wraps to as many as three lines, so a full-sentence hook keeps this look with its words as written; under a
    // wrapped lead the key words stay on one line when they can (lib/textRender.ts).
    // The key's floor is 72 px (it was 92) so a longer key can stay on one line under a wrapped lead; it is only
    // reached when no bigger size fits.
    font: SERIF_ITALIC, size: { min: 72, max: 200 }, lineHeight: 0.95, letterSpacing: -0.01,
    maxLines: 5, maxChars: 34, color: BRAND.white,
    box: SHADOW,
    align: "center", widthPct: 0.94, slot: "top", time: { start: 0, end: 2.6 }, animation: "pop",
    lead: { font: BOLD, size: { min: 50, max: 88 }, color: BRAND.white, gap: 6, needsBody: true, maxLines: 3, wrapMax: 72, oneLineMin: 60, lineHeight: 1.08, bodyMaxLines: 2 },
    fixedBody: true,
  },
  // How the food Reels that work set their words (2026-11-11 food study,
  // docs/studio/edit-references.md): no big title, a small lowercase label in
  // the middle of the frame naming the dish, the ingredient or the step
  // ("butter", "green onions").
  step_label: {
    id: "step_label", label: "Step Label", hint: "A small label in the middle naming the dish, the ingredient or the step.", sample: "fresh basil",
    // Bigger and bolder since Noah's 2026-11-25 review: at 42 to 58 px and 600 the label was too slight to read on a phone.
    font: { family: "montserrat", weight: 700 }, size: { min: 50, max: 66 }, lineHeight: 1.15, letterSpacing: 0,
    maxLines: 2, maxChars: 32, color: BRAND.white,
    box: SHADOW,
    align: "center", widthPct: 0.86, slot: "middle", time: { start: 0, end: 2 }, animation: "fade",
  },
  hook_title: {
    id: "hook_title", label: "Hook Title", hint: "Big and bold at the top. The first thing they read.", sample: "Wait for it",
    // Three lines at the smallest size hold about 64 characters; 40 sent every full-sentence hook to the small Caption.
    font: BOLD, size: { min: 56, max: 84 }, lineHeight: 1.12, letterSpacing: -0.01,
    maxLines: 3, maxChars: 64, color: BRAND.white,
    box: OUTLINE,
    align: "center", widthPct: 1, slot: "top", time: { start: 0, end: 3 }, animation: "pop",
  },
  // The AI Clipper's headline, up for a whole clip above the picture. Not one of the looks people pick (TEXT_PRESET_IDS).
  clip_headline: {
    id: "clip_headline", label: "Clip headline", hint: "A small headline above the picture for the whole clip.", sample: "Why sleep comes first",
    font: BOLD, size: { min: 38, max: 50 }, lineHeight: 1.15, letterSpacing: 0,
    maxLines: 3, maxChars: 80, color: BRAND.white,
    box: OUTLINE,
    align: "center", widthPct: 1, slot: "top", time: { start: 0, end: 3 }, animation: "fade",
  },
  caption_bar: {
    id: "caption_bar", label: "Caption", hint: "White words low in the frame, in the video's text look.", sample: "Open every day from 7am",
    // Three lines, so its 80 characters always fit the centred column (two lines at the smallest size held about 68,
    // and a line that does not fit is not drawn at all).
    font: BOLD, size: { min: 40, max: 56 }, lineHeight: 1.18, letterSpacing: 0,
    maxLines: 3, maxChars: 80, color: BRAND.white,
    box: OUTLINE,
    align: "center", widthPct: 1, slot: "bottom", time: { start: 0, end: 5 }, animation: "fade",
  },
  callout_box: {
    id: "callout_box", label: "Label", hint: "Black words on a white label that hugs them. Good for one call to action.", sample: "Only 20 made a day",
    font: BOLD, size: { min: 40, max: 56 }, lineHeight: 1.18, letterSpacing: 0,
    maxLines: 3, maxChars: 60, color: BRAND.black,
    box: { kind: "fill", fill: BRAND.white, padding: { x: 30, y: 18 }, radius: 14 },
    align: "center", widthPct: 0.86, slot: "bottom", time: { start: 1, end: 4 }, animation: "pop",
  },
  lower_third: {
    id: "lower_third", label: "Tag", hint: "A small dark tag low in the frame. Names, places, prices.", sample: "Downtown, since 2019",
    // 28 to 36 px was the smallest type in the set by a wide margin and hard to read on a phone.
    font: BOLD, size: { min: 34, max: 44 }, lineHeight: 1.2, letterSpacing: 0,
    maxLines: 2, maxChars: 50, color: BRAND.white,
    box: { kind: "fill", fill: BRAND.black, padding: { x: 26, y: 14 }, radius: 10 },
    align: "left", widthPct: 0.72, slot: "bottom", time: { start: 0, end: 4 }, animation: "fade",
  },
  big_stat: {
    id: "big_stat", label: "Big Stat", hint: "A huge number with a small line under it. First line is the number.", sample: "200+\nburgers every Friday",
    // The number is white like every other line (Noah's text brief, 2026-12-23: white text, no accents); its size
    // sets it apart. The line under it is bigger than it was (32 to 42 px read as fine print under the number).
    font: BOLD, size: { min: 40, max: 52 }, lineHeight: 1.2, letterSpacing: 0,
    maxLines: 3, maxChars: 52, color: BRAND.white,
    box: OUTLINE,
    align: "center", widthPct: 0.9, slot: "middle", time: { start: 0, end: 3 }, animation: "pop",
    lead: { font: { family: "anton", weight: 400 }, size: { min: 120, max: 190 }, color: BRAND.white, gap: 10 },
  },
  // The owner's own chapter line (the Osh "We make it" / "You enjoy it" reel, 2026-11-16): a small, thin serif
  // in the middle of the frame, white with a soft shadow, that stays up through an act and changes with it.
  chapter: {
    id: "chapter", label: "Chapter", hint: "A small serif line in the middle that stays up through a part of the video.", sample: "We make it",
    // 30 to 40 px was too small to notice on a phone, over food (Noah's pizza Reel, 2026-11-26: "We make it" went unread
    // for 7.9 s). Still a quiet line, now one that can be read.
    font: { family: "serif", weight: 400 }, size: { min: 46, max: 60 }, lineHeight: 1.2, letterSpacing: 0.02,
    maxLines: 1, maxChars: 24, color: BRAND.white,
    box: SHADOW,
    align: "center", widthPct: 0.8, slot: "middle", time: { start: 0, end: 12 }, animation: "fade",
  },
  subtitle: {
    id: "subtitle", label: "Plain Subtitle", hint: "Smaller white words at the bottom, in the video's text look.", sample: "we start the dough at 5am",
    font: BOLD, size: { min: 34, max: 46 }, lineHeight: 1.22, letterSpacing: 0,
    maxLines: 3, maxChars: 80, color: BRAND.white,
    box: OUTLINE,
    align: "center", widthPct: 1, slot: "bottom", time: { start: 0, end: 5 }, animation: "fade",
  },
};

/** A preset in the video's own font, so every line matches. Older cuts set to a dropped font keep Montserrat. */
export function presetInFont(p: TextPreset, font?: FontId | null): TextPreset {
  if (!font || font === "inter" || font === "playfair" || font === "serif") return p;
  if (p.fixedBody && p.lead) return { ...p, lead: { ...p.lead, font: { family: font, weight: font === "anton" || font === "bebas" ? 400 : 800 } } };
  // Anton and Bebas come in one weight; the others keep a lighter preset weight (Step Label) and are bold otherwise.
  return { ...p, font: { family: font, weight: font === "anton" || font === "bebas" ? 400 : p.font.weight < 800 ? p.font.weight : 800 } };
}

/**
 * A preset as this video draws it: in the video's font, and with the video's
 * text background. "outline" keeps CapCut's outlined letters; any other
 * background draws the outlined presets with the clean soft shadow instead.
 * Labels and tags keep their own boxes.
 */
export function presetInStyle(p: TextPreset, font?: FontId | null, textBox?: string | null, accent?: string | null): TextPreset {
  const f = presetInFont(p, font);
  if (textBox === "outline" && f.box === SHADOW) return { ...f, box: OUTLINE };
  const plain = f.box.kind === "outline" || f.box === SHADOW;
  // "None": the outline and the shadow both go; a label keeps the box it is made of.
  if (textBox === "plain") return plain ? { ...f, box: PLAIN } : f;
  // A filled background behind the words (the Style tab's Dark box, Light box and Brand colour): the
  // outlined and shadowed looks take a box that hugs the words; labels keep their own box, except that
  // the brand colour takes over a Label's white box so the call to action carries the brand.
  if (textBox === "dark" && plain) return { ...f, color: BRAND.white, box: { kind: "fill", fill: "rgba(0,0,0,0.72)", padding: { x: 28, y: 14 }, radius: 14 } };
  if (textBox === "light" && plain) return { ...f, color: BRAND.black, box: { kind: "fill", fill: "rgba(255,255,255,0.92)", padding: { x: 28, y: 14 }, radius: 14 } };
  if (textBox === "accent" && (plain || f.id === "callout_box")) {
    const fill = accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : "#5b4bd6";
    return { ...f, color: readableOn(fill), lead: f.lead ? { ...f.lead, color: readableOn(fill) } : f.lead, box: { kind: "fill", fill, padding: { x: 28, y: 14 }, radius: 14 } };
  }
  return textBox && textBox !== "outline" && f.box.kind === "outline" ? { ...f, box: SHADOW } : f;
}

/** White or black, whichever reads on this fill (WCAG relative luminance). */
export function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const l = 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
  return l > 0.4 ? BRAND.black : BRAND.white;
}

/**
 * The look for a new line SOCIA writes: white bold sans, no box. An opening is a Hook Title, also when it is written
 * on two lines; every other line, an ask included, is a Caption. Since 2026-12-23 this plain look is what a new line
 * falls back to when it is too long to set as designed text (designedLine, which a fresh cut tries first); before
 * that it was the default and the Hook Pair was never picked (Noah's editor brief, 2026-11-29, replaced by his word
 * on 2026-12-23). The Label's white box is still only a look a person or a theme picks. `text` is kept for
 * callers that pass it.
 */
export function presetForLine(role: TextRole | string | null | undefined, text?: string): TextPreset {
  void text;
  return role === "opening" ? TEXT_PRESETS.hook_title : TEXT_PRESETS.caption_bar;
}

/**
 * A one-line opening as a Hook Pair: the line in bold, its last word (the last
 * two when that word is one or two letters) set big in the italic serif below it. Noah's
 * caption taste (2026-11-12): "fresh out of the oven" plain was "so basic";
 * "fresh out of the / oven" is the look he picked. Null when it doesn't split
 * well: under three words, already two lines, or a key word too long to set big.
 */
export function asHookPair(text: string): string | null {
  const t = text.trim();
  if (!t || t.includes("\n")) return null;
  const words = t.split(/\s+/);
  if (words.length < 3) return null;
  const take = words[words.length - 1].replace(/[^\p{L}\p{N}']/gu, "").length <= 2 ? 2 : 1;
  const key = words.slice(-take).join(" ");
  if (key.length > 14) return null;
  return `${words.slice(0, -take).join(" ")}\n${key}`;
}

/** The longest bold lead and italic serif key a designed line carries, in characters (an emoji is one). */
export const PAIR_LEAD_MAX = 26;
/** The longest lead of a line too long for a one-line lead: it wraps to as many as three lines (TEXT_PRESETS.hook_pair). */
export const PAIR_LEAD_LONG_MAX = 58;
export const PAIR_KEY_MAX = 30;
/** The most characters a designed line may have: a full (wrapping) lead, a space, a full key. */
export const DESIGNED_MAX = PAIR_LEAD_LONG_MAX + 1 + PAIR_KEY_MAX;
/** The fewest letters and figures either part of a designed line may have. */
export const PAIR_PART_MIN = 3;

/**
 * A line SOCIA wrote, set as designed text: a bold lead and the key words big in the italic serif below it (the
 * Hook Pair), returned as "lead\nkey"; a short line of one or two words is returned as it is and draws all in the
 * serif. Noah, 2026-12-23, after the hand-cut Salvo's holiday Reel: this is the default for every new line, in
 * place of the small plain caption ("it should always try to make it premium"). The words are never changed; only
 * where the line breaks is chosen: at the last sentence end, comma, "+" or "&" that leaves both parts in range,
 * else before the last word or two, with as much of the line in the bold lead as fits.
 * Null when the line is too long to set this way: it keeps the plain look (presetForLine).
 * A line that has no break with a one-line lead (26 characters) is tried again with a lead that wraps (58), so a
 * full-sentence hook is still set this way, every word as written (2026-12-23: a 78-character hook had fallen to
 * the small plain caption). Lines that fit the one-line lead break exactly as they always have.
 */
export function designedLine(text: string): string | null {
  return pairOf(text, PAIR_LEAD_MAX) ?? pairOf(text, PAIR_LEAD_LONG_MAX);
}

function pairOf(text: string, leadMax: number): string | null {
  const raw = text.trim();
  if (!raw) return null;
  if (raw.includes("\n")) {
    const [lead, ...rest] = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    const key = rest.join(" ");
    if (!key) return charCount(lead) <= PAIR_KEY_MAX ? lead : null;
    return charCount(lead) <= leadMax && charCount(key) <= PAIR_KEY_MAX ? `${lead}\n${key}` : null;
  }
  const words = raw.split(/\s+/);
  const t = words.join(" ");
  if (words.length <= 2) return charCount(t) <= PAIR_KEY_MAX ? t : null;
  const ok = (lead: string, key: string) => charCount(lead) <= leadMax && charCount(key) <= PAIR_KEY_MAX;
  const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
  const at = (i: number) => [words.slice(0, i).join(" "), words.slice(i).join(" ")] as const;
  // Neither part may be a scrap: "I" over "tried it", or "We're closed Dec." over "25", reads as a mistake.
  const whole = (part: string) => charCount(bare(part)) >= PAIR_PART_MIN;
  // A break the words themselves offer: after a sentence end or a comma, or before "+" or "&". The last one wins.
  // A full stop before a figure ("Dec. 25", "No. 1") is not a sentence end.
  for (let i = words.length - 1; i >= 1; i--) {
    if (!/[.!?,]$/.test(words[i - 1]) && !/^[+&]$/.test(words[i])) continue;
    if (/\.$/.test(words[i - 1]) && /^\p{N}/u.test(words[i])) continue;
    const [lead, key] = at(i);
    if (ok(lead, key) && whole(lead) && whole(key)) return `${lead}\n${key}`;
  }
  // Otherwise before the last word (the last two when it is a short word or an emoji: "cheese pull", not "pull"),
  // moving words down until the lead fits.
  const first = words.length - (bare(words[words.length - 1]).length <= 4 ? 2 : 1);
  for (let i = Math.max(1, first); i >= 1; i--) {
    const [lead, key] = at(i);
    if (charCount(key) > PAIR_KEY_MAX) break;
    // A key of one figure and an emoji ("6 🕕") takes the word before it.
    if (!whole(key)) continue;
    if (charCount(lead) > leadMax) continue;
    // A lead of a letter or two ("I", "So"): the short line is set whole in the serif instead.
    if (!whole(lead)) break;
    return `${lead}\n${key}`;
  }
  return charCount(t) <= PAIR_KEY_MAX ? t : null;
}

/**
 * How many lines of text one video may carry. Five until 2026-12-23: a five-beat script with nine on-screen lines
 * (Ask SOCIA's holiday script for Salvo's) lost its last four without a word. How many lines a cut should have is
 * the editor's decision (the brief, the script); this is only the most a video holds.
 */
export const MAX_TEXT_LAYERS = 12;

export const isTextPresetId = (v: unknown): v is TextPresetId => typeof v === "string" && (TEXT_PRESET_IDS as string[]).includes(v);
export const isTextSlot = (v: unknown): v is TextSlot => v === "top" || v === "middle" || v === "bottom";

/** The semantic tag SOCIA keeps on a line (opening / mid / cta), for cuts that predate presets. */
export type TextRole = "opening" | "mid" | "cta";

/** Cuts made before presets existed carry only a role: it maps to the closest look (so they draw as they always did). */
export function presetForRole(role: TextRole | string | null | undefined): TextPreset {
  if (role === "opening") return TEXT_PRESETS.hook_title;
  if (role === "cta") return TEXT_PRESETS.callout_box;
  return TEXT_PRESETS.caption_bar;
}

/** The preset a stored line renders with: its own, or the one for its role. */
export function presetOf(line: { presetId?: string | null; role?: string | null }): TextPreset {
  return isTextPresetId(line.presetId) || line.presetId === "clip_headline" ? TEXT_PRESETS[line.presetId] : presetForRole(line.role);
}

/** Characters as a person counts them (an emoji is one), so the counter and the limit agree. */
export const charCount = (s: string): number => Array.from(s).length;

/** Cut a line to a preset's limit at a character, never inside a surrogate pair. */
export function clampChars(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max).join("").trimEnd();
}

/** Words a shortened line never ends on: they promise a word that isn't there ("looking like"). */
const DANGLING = new Set(["a", "an", "the", "and", "or", "but", "so", "to", "of", "with", "for", "in", "on", "at", "by", "from", "like", "as", "is", "are", "was", "be", "your", "my", "our", "their", "this", "that", "these", "those", "when", "if", "than", "then", "into", "onto", "about", "just", "very"]);

/**
 * Shorten a line to a limit at a whole word, never inside one, and drop a
 * dangling word at the end ("comes out looking like th" becomes "comes out
 * looking"). A single word longer than the limit is the one case cut at a
 * character. Trailing commas and dashes go too.
 */
export function clampWords(s: string, max: number): string {
  const t = s.trim();
  if (charCount(t) <= max) return t;
  const words = t.split(/\s+/);
  const kept: string[] = [];
  for (const w of words) {
    if (charCount([...kept, w].join(" ")) > max) break;
    kept.push(w);
  }
  if (!kept.length) return clampChars(t, max);
  while (kept.length > 1 && DANGLING.has(kept[kept.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ""))) kept.pop();
  return kept.join(" ").replace(/[\s,;:–-]+$/u, "");
}

/**
 * The look a line SOCIA wrote goes in, and its words. The asked-for preset
 * when the words fit; otherwise the roomier Caption, kept in the asked-for
 * preset's place on screen (a long hook stays at the top); only when even
 * that is too small is the line shortened, at a whole word. `shortened` says
 * so, for the cut check.
 */
export function fitLine(text: string, preset: TextPreset): { text: string; preset: TextPreset; slot?: TextSlot; shortened: boolean } {
  const t = text.trim();
  if (charCount(t) <= preset.maxChars) return { text: t, preset, shortened: false };
  const roomy = TEXT_PRESETS.caption_bar;
  const slot = roomy.slot !== preset.slot ? preset.slot : undefined;
  if (charCount(t) <= roomy.maxChars) return { text: t, preset: roomy, slot, shortened: false };
  return { text: clampWords(t, roomy.maxChars), preset: roomy, slot, shortened: true };
}

/** Default timing for a new line of this preset inside a video of this length. */
export function defaultTiming(preset: TextPreset, durationSec: number, atSec?: number | null): { at: number; end: number } {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const dur = Math.max(0.5, durationSec);
  const len = preset.time.end - preset.time.start;
  const start = typeof atSec === "number" && Number.isFinite(atSec) ? Math.max(0, Math.min(atSec, dur - 0.5)) : Math.min(preset.time.start, Math.max(0, dur - 0.5));
  return { at: r2(start), end: r2(Math.min(dur, Math.max(start + 0.5, start + len))) };
}

/** Looks a label-style edit (food and process, calm) swaps for a Step Label. */
const TO_LABEL = new Set<TextPresetId>(["hook_pair", "hook_title", "caption_bar", "subtitle", "clip_headline"]);

/**
 * A line as a Step Label: on one line, and with words written all in capitals
 * (a Hook Pair's big words) set in lowercase, as the food Reels label their
 * steps. Shortened only at a whole word.
 */
export function asStepLabel(text: string): { text: string; shortened: boolean } {
  const t = text.replace(/\s*\n+\s*/g, " ").split(" ").map((w) => (/\p{Lu}{2,}/u.test(w) && w === w.toUpperCase() ? w.toLowerCase() : w)).join(" ").trim();
  const max = TEXT_PRESETS.step_label.maxChars;
  return charCount(t) <= max ? { text: t, shortened: false } : { text: clampWords(t, max), shortened: true };
}

/** Whether a line on this look becomes a Step Label in a label-style edit (calls to action keep their label). */
export const becomesStepLabel = (presetId: string | undefined): boolean => !!presetId && TO_LABEL.has(presetId as TextPresetId);
