// Editor V2: how an edit looks and sounds beyond its cuts. The style
// (font, brand accent, text background, caption position, size and case) is
// stored on the edit and rendered identically in the preview and the export;
// a brand keeps one preset and a few named templates (brand_detail.video).
// Everything from the browser is bounded here. Pure.
import { CAPTION_MOTION_DEFAULTS } from "./captionMotion";
import type { Edl } from "./types";

export const FONTS = [
  { id: "inter", label: "Inter" },
  // Montserrat is the free match for CapCut's default "Classic" text; TikTok Sans is TikTok's own.
  { id: "montserrat", label: "Montserrat (CapCut Classic)" },
  { id: "tiktok", label: "TikTok Sans" },
  { id: "anton", label: "Anton" },
  { id: "poppins", label: "Poppins" },
  { id: "playfair", label: "Playfair Display" },
  { id: "bebas", label: "Bebas Neue" },
  // The italic serif half of a paired hook (Hook Pair's small line). Not a font a whole video is set in.
  { id: "serif", label: "Instrument Serif" },
  // Theme faces (lib/studioClips/themes): a rounded sans, a mono display face, and SOCIA's own sans.
  { id: "nunito", label: "Nunito (rounded)" },
  { id: "spacemono", label: "Space Mono" },
  { id: "instrument", label: "Instrument Sans (SOCIA)" },
  // The Showroom theme's pair: heavy captions, and a brush script the key word is set in (the rug reels cut by hand, Nov 2026).
  { id: "intertight", label: "Inter Tight" },
  { id: "kaushan", label: "Kaushan Script" },
] as const;
export type FontId = (typeof FONTS)[number]["id"];

/**
 * The fonts a person picks from, and all a new cut uses (Noah, 2026-11-06:
 * "CapCut fonts only"; Inter read as AI). CapCut publishes no font list, so
 * these are the bold fonts creators' guides name for it, plus TikTok's own.
 * The others stay valid only so older cuts keep their look.
 */
/** Faces the themes bring (lib/studioClips/themes): offered in the editor's font list alongside the CapCut ones. */
export const THEME_FONTS: readonly FontId[] = ["nunito", "spacemono", "instrument", "playfair", "intertight", "kaushan"];
export const CAPCUT_FONTS = FONTS.filter((f) => f.id !== "inter" && f.id !== "playfair" && f.id !== "serif" && !THEME_FONTS.includes(f.id));

/**
 * "outline": CapCut's Classic look, white text with a black outline and no box behind it. "none": white text with a
 * soft shadow, the clean look (the stored name predates "plain"). "plain": white text with nothing around it, no
 * shadow and no outline. "dark", "light", "accent": a box behind the words, only when someone chose one.
 */
export type TextBox = "outline" | "dark" | "light" | "accent" | "none" | "plain";
export const TEXT_BOXES: readonly TextBox[] = ["outline", "dark", "light", "accent", "none", "plain"];
export type CaptionPosition = "top" | "middle" | "bottom" | "lower";
export type CaptionSize = "s" | "m" | "l";

/**
 * How much bigger the "colour" mark (Highlight) draws the spoken word, and Punch Captions its settled key word. The
 * page is laid out at this size and the other words are drawn smaller inside their boxes, so the bigger word only
 * ever fills its own box and never covers the space beside it (ClipComposition.tsx CaptionPage, CaptionMotion.tsx Punch). Scaling the spoken word up from the style's
 * size instead grew a word of four or more capitals past the space on both sides: "SOCIABELOW", 2026-12-20.
 */
export const SPOKEN_GROW = 1.12;

/**
 * Caption styles, the way CapCut and the creators people copy name them. A
 * style decides how many words show at once, how the spoken word is marked
 * and how a page comes in; the person still picks font, size, position,
 * case and the highlight colour on top.
 */
export const CAPTION_STYLES = [
  { id: "classic", label: "Classic", hint: "Whole line on screen, the spoken word brightens. CapCut's default.", maxWords: 5, pageMs: 1200, animation: "none", mark: "bright" },
  { id: "karaoke", label: "Karaoke", hint: "Words fill with the highlight colour as they are spoken.", maxWords: 5, pageMs: 1200, animation: "none", mark: "fill" },
  { id: "highlight", label: "Highlight", hint: "Three words at a time, the spoken one in colour and a touch bigger. The Hormozi look.", maxWords: 3, pageMs: 900, animation: "pop", mark: "colour" },
  { id: "pop", label: "Word pop", hint: "One big word at a time, each one snapping in.", maxWords: 1, pageMs: 0, animation: "pop", mark: "none" },
  { id: "boxed", label: "Boxed", hint: "A filled box slides onto the spoken word.", maxWords: 4, pageMs: 1000, animation: "rise", mark: "box" },
  { id: "vox", label: "Vox", hint: "Lower-left, sentence case, a yellow marker sweeps under each word as it is said.", maxWords: 6, pageMs: 1600, animation: "fade", mark: "marker" },
  { id: "subtitle", label: "Subtitle", hint: "Small, calm, in a soft box. No animation.", maxWords: 7, pageMs: 1800, animation: "none", mark: "none" },
  // The hand-cut rug reels (Nov 2026): a phrase at a time in a dark pill, each word slamming in as it is said, the key word in gold script.
  { id: "script", label: "Script key word", hint: "A phrase at a time, each word landing as it is said, the key word big in gold script.", maxWords: 5, pageMs: 1500, animation: "none", mark: "script" },
  // Caption motion presets (lib/studioClips/captionMotion.ts, Nov 2026): an entrance, an emphasis on the key word and an exit,
  // drawn by components/studio/remotion/CaptionMotion.tsx. The hint is the technique; the reference creator is listed there.
  { id: "editorial", label: "Editorial Highlight", hint: "A yellow marker wipes in behind the line, an underline draws under the key word, the paper tears away.", maxWords: 4, pageMs: 1500, animation: "none", mark: "motion" },
  { id: "serif", label: "Cinematic Serif", hint: "A thin serif fades in; the key word turns giant italic and pushes forward; the line blurs out.", maxWords: 4, pageMs: 1600, animation: "none", mark: "motion" },
  { id: "annotation", label: "Documentary Annotation", hint: "A label types onto a paper strip, a rough red circle goes round the key word, the label is carried out.", maxWords: 4, pageMs: 1600, animation: "none", mark: "motion" },
  { id: "callout", label: "Clean Callout", hint: "A rounded cream card slides up, a pastel pill grows behind the spoken word, the card slides down.", maxWords: 5, pageMs: 1500, animation: "none", mark: "motion" },
  { id: "punch", label: "Punch Captions", hint: "Heavy outlined capitals, three words at a time; the stressed word jumps forward in the accent colour.", maxWords: 3, pageMs: 900, animation: "none", mark: "motion" },
  { id: "title", label: "Cinematic Title", hint: "Thin spaced capitals fade in and keep opening up, then dissolve into light.", maxWords: 4, pageMs: 1800, animation: "none", mark: "motion" },
  { id: "tape", label: "Handwritten Tape", hint: "Marker lettering writes across masking tape, a double underline under the key word, the tape peels off.", maxWords: 4, pageMs: 1600, animation: "none", mark: "motion" },
  { id: "product", label: "Product Callout", hint: "A leader line draws from a point you place on the picture to a small label; the line retracts.", maxWords: 4, pageMs: 1600, animation: "none", mark: "motion" },
  { id: "cutout", label: "Beat Cutout", hint: "Cut-paper letters slam in on the beat, a green duplicate jitters on the key word, the letters scatter.", maxWords: 3, pageMs: 1200, animation: "none", mark: "motion" },
  { id: "titlecard", label: "Symmetrical Title Card", hint: "A hard cut to a centred serif on a flat colour card, two rules extend from either side, a hard cut away.", maxWords: 4, pageMs: 1800, animation: "none", mark: "motion" },
] as const;
export type CaptionStyleId = (typeof CAPTION_STYLES)[number]["id"];
/** How a caption page comes in: the style's own, or one set by a theme or the person. */
export const CAPTION_ANIMATIONS = [
  { id: "none", label: "None" },
  { id: "pop", label: "Pop" },
  { id: "rise", label: "Slide up" },
  { id: "fade", label: "Fade" },
  { id: "typewriter", label: "Typewriter" },
  { id: "bounce", label: "Scale bounce" },
] as const;
export type CaptionAnimation = (typeof CAPTION_ANIMATIONS)[number]["id"];
export const isCaptionAnimation = (v: unknown): v is CaptionAnimation => CAPTION_ANIMATIONS.some((a) => a.id === v);
export type CaptionMark = (typeof CAPTION_STYLES)[number]["mark"];
export const captionStyle = (id: CaptionStyleId) => CAPTION_STYLES.find((s) => s.id === id) ?? CAPTION_STYLES[0];

/**
 * What a caption style sets when it is picked (the person can change any of
 * it afterwards): the font and case it is known for, where it sits and
 * whether it has a box. Keeps the brand colour and the highlight.
 */
export const CAPTION_STYLE_DEFAULTS: Record<CaptionStyleId, { font: FontId; textBox: TextBox; /** the colour the preset is known for; absent = the person's highlight stays */ highlight?: string; captions: Omit<EdlStyle["captions"], "preset" | "highlight" | "animation"> }> = {
  classic: { font: "montserrat", textBox: "outline", captions: { position: "bottom", size: "m", box: false, uppercase: false } },
  karaoke: { font: "montserrat", textBox: "outline", captions: { position: "bottom", size: "m", box: false, uppercase: false } },
  highlight: { font: "montserrat", textBox: "outline", captions: { position: "middle", size: "l", box: false, uppercase: true } },
  pop: { font: "anton", textBox: "outline", captions: { position: "middle", size: "l", box: false, uppercase: true } },
  boxed: { font: "poppins", textBox: "none", captions: { position: "bottom", size: "m", box: false, uppercase: false } },
  vox: { font: "inter", textBox: "none", captions: { position: "bottom", size: "m", box: false, uppercase: false } },
  subtitle: { font: "inter", textBox: "dark", captions: { position: "bottom", size: "s", box: true, uppercase: false } },
  script: { font: "intertight", textBox: "dark", captions: { position: "lower", size: "l", box: true, uppercase: false } },
  ...(CAPTION_MOTION_DEFAULTS as Record<CaptionMotionStyleId, (typeof CAPTION_MOTION_DEFAULTS)[string]>),
};
/** The caption styles that are motion presets (an entrance, an emphasis and an exit). */
export type CaptionMotionStyleId = "editorial" | "serif" | "annotation" | "callout" | "punch" | "title" | "tape" | "product" | "cutout" | "titlecard";
export const isCaptionStyleId = (v: unknown): v is CaptionStyleId => CAPTION_STYLES.some((s) => s.id === v);

/** The marker and highlight colour new styles start with: CapCut's yellow. */
export const DEFAULT_HIGHLIGHT = "#ffd60a";

export type EdlStyle = {
  font: FontId;
  /** Brand colour for the call-to-action line (and text boxes set to "accent"), #rrggbb. */
  accent: string;
  textBox: TextBox;
  captions: {
    position: CaptionPosition; size: CaptionSize; box: boolean; uppercase: boolean;
    /** How the spoken word is marked and how pages come in (CAPTION_STYLES). Edits from before this existed read as "classic". */
    preset: CaptionStyleId;
    /** The colour the spoken word, its box or its marker takes, #rrggbb. */
    highlight: string;
    /** How a page comes in; absent = the caption style's own. */
    animation?: CaptionAnimation;
    /** The captions' own face; absent = the video's font (cuts saved before captions and text were styled apart). */
    font?: FontId;
    /**
     * The person picked "Same as the text": the captions follow the video's font, through later changes of it (on a new
     * cut a font change otherwise pins the captions' face, pinCaptionLook). Set only with no `font`.
     */
    followFont?: true;
    /** The captions' own edge (outline, soft shadow or nothing); absent = the video's text background. */
    textBox?: TextBox;
  };
};

/** The face the captions are set in: their own, else the video's. */
export const captionFontOf = (s: Pick<EdlStyle, "font" | "captions">): FontId => s.captions.font ?? s.font;
/** The captions' edge: their own, else the video's text background. */
export const captionBoxOf = (s: Pick<EdlStyle, "textBox" | "captions">): TextBox => s.captions.textBox ?? s.textBox;

/**
 * The look every NEW cut starts in (Noah's editor brief, 2026-11-29, "Fix the default on-screen text styling"): a
 * modern sans, white, a soft shadow for readability, no box behind lines or captions, captions a few words at a time
 * just under the middle. The same look as the Clean theme (lib/studioClips/themes/clean.json, DEFAULT_THEME_ID). The
 * captions carry their own face and edge, so changing the lines' font or background never restyles them (brief
 * section 4). It is written into a new cut when the cut is built; it is never a fallback for stored data
 * (LEGACY_STYLE is).
 */
export const DEFAULT_STYLE: EdlStyle = { font: "montserrat", accent: "#ffffff", textBox: "none", captions: { position: "lower", size: "m", box: false, uppercase: false, preset: "classic", highlight: DEFAULT_HIGHLIGHT, font: "montserrat", textBox: "none" } };

/**
 * What a STORED cut with no style, or a stored style missing a value, has always drawn as: the pre-styles look, Inter
 * on dark boxes, captions low in a box, the old CTA colour. A stored cut renders and saves exactly as it did before
 * the clean default (2026-11-29 ruling on PR #439): every fallback for stored data is this, never DEFAULT_STYLE.
 */
export const LEGACY_STYLE: EdlStyle = { font: "inter", accent: "#5b4bd6", textBox: "dark", captions: { position: "bottom", size: "m", box: true, uppercase: false, preset: "classic", highlight: DEFAULT_HIGHLIGHT } };

/**
 * The edge a non-motion caption page is drawn with (components/studio/remotion/ClipComposition.tsx CaptionPage):
 * "box" when the caption box is on (the pill; no shadow, no outline), else the outline, nothing ("plain"), or the
 * soft shadow (every other edge value, the box looks included, draws the shadow when the box is off). Pure; the
 * renderer and the Caption edge control both read it, so what is checked is what draws.
 */
export function captionEdgeDrawn(s: Pick<EdlStyle, "textBox" | "captions">): "box" | "outline" | "plain" | "shadow" {
  if (s.captions.box) return "box";
  const e = captionBoxOf(s);
  return e === "outline" ? "outline" : e === "plain" ? "plain" : "shadow";
}

/**
 * The Caption edge control's state: null when the control would do nothing (a motion caption style draws its own
 * edge, and with the caption box on every edge draws the same pill), else the choice that matches what is drawn.
 */
export function captionEdgeChoice(s: Pick<EdlStyle, "textBox" | "captions">): "none" | "outline" | "plain" | null {
  if (captionStyle(s.captions.preset).mark === "motion") return null;
  const drawn = captionEdgeDrawn(s);
  return drawn === "box" ? null : drawn === "shadow" ? "none" : drawn;
}

/**
 * A change to the lines' font or text background on a cut built since 2026-11-29 (`fresh`): the captions keep the
 * face and edge they are drawn in now, written onto them, so the change never reaches them (brief section 4). A
 * stored cut is left to its fallback (captions follow the video's font), as it always did. Pure.
 */
export function pinCaptionLook(st: EdlStyle, patch: Partial<EdlStyle>, fresh: boolean): Partial<EdlStyle> {
  if (!fresh || (!patch.font && !patch.textBox)) return patch;
  const caps = patch.captions ?? st.captions;
  // Captions the person set to follow the text ("Same as the text") keep following: no face is written onto them.
  const { font: _f, ...rest } = caps; void _f;
  const face = caps.followFont && !caps.font ? rest : { ...rest, font: caps.font ?? captionFontOf(st) };
  return { ...patch, captions: { ...face, textBox: caps.textBox ?? captionBoxOf(st) } };
}

/** New cuts start in CapCut's Classic look (Noah, 2026-11-02): Montserrat, outlined, no boxes. A brand preset replaces it. */
export const CAPCUT_STYLE: EdlStyle = { font: "montserrat", accent: "#5b4bd6", textBox: "outline", captions: { position: "bottom", size: "m", box: false, uppercase: false, preset: "classic", highlight: DEFAULT_HIGHLIGHT } };

/**
 * A style with a caption style applied: the caption style's own font, edge, case, position and box, on the captions
 * only. The video's font and text background, which the on-screen lines are drawn in, stay as they were (until
 * 2026-11-29 a caption style rewrote them too, so picking one restyled every line of text).
 */
export function withCaptionStyle(style: EdlStyle, id: CaptionStyleId): EdlStyle {
  const d = CAPTION_STYLE_DEFAULTS[id];
  // Every style comes in with its own motion: a page animation set for the style before would otherwise ride along
  // (picking Karaoke kept the last style's bounce). A motion preset also brings its own colour. The person changes both after.
  // Every caption style brings its own face, which ends "Same as the text".
  const { animation: _a, followFont: _ff, ...rest } = style.captions; void _a; void _ff;
  const own = { font: d.font, textBox: d.textBox };
  const captions = d.highlight ? { ...rest, ...d.captions, ...own, preset: id, highlight: d.highlight } : { ...rest, ...d.captions, ...own, preset: id };
  return { ...style, captions };
}

/** The style one caption is drawn in: its own where it has one. `placed`: SOCIA or the person placed this cut's captions (captionPlaces), so it stays where they are. */
export function captionStyleOf(track: EdlStyle, own: CaptionStyleId | undefined, placed: boolean): EdlStyle {
  if (!own || own === track.captions.preset) return track;
  const s = withCaptionStyle(track, own);
  return placed ? { ...s, captions: { ...s.captions, position: track.captions.position } } : s;
}

/**
 * New cuts start in the clean look (Noah, 2026-11-11, "make the text on screen
 * look more professional", after a study of 27 successful edits in
 * docs/studio/edit-references.md): white bold type with a soft shadow and no
 * outline, captions a few words at a time just under the middle of the frame.
 * The outline look stays one click away. A brand preset replaces it.
 */
export const CLEAN_STYLE: EdlStyle = { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { position: "lower", size: "l", box: false, uppercase: false, preset: "classic", highlight: DEFAULT_HIGHLIGHT } };

export type VideoTemplate = { id: string; name: string; style: EdlStyle; width: number; height: number };
/**
 * The brand's style sheet (Umar, 2026-11-28): learned from up to three videos the person likes, checked and
 * approved by them, then followed on every cut made from a brief. `direction` holds the editor's own direction
 * choices (lib/studioClips/editDirection.ts) as plain strings, `notes` what SOCIA saw in the videos, in words.
 */
export type StyleSheet = { direction: Record<string, string>; notes: string[]; cutPauses: boolean; sources: string[]; at: string };
export type VideoPresets = { brand: { style: EdlStyle; width: number; height: number } | null; templates: VideoTemplate[]; sheet?: StyleSheet | null };

const line = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\u2014/g, ",").replace(/\s+/g, " ").trim().slice(0, max) : "");
export function sanitizeSheet(v: unknown): StyleSheet | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const d = (o.direction && typeof o.direction === "object" ? o.direction : {}) as Record<string, unknown>;
  const direction = Object.fromEntries(Object.entries(d).filter(([k, x]) => /^[a-z]{2,16}$/.test(k) && typeof x === "string" && /^[a-z]{2,16}$/.test(x)).slice(0, 12)) as Record<string, string>;
  const notes = (Array.isArray(o.notes) ? o.notes : []).map((n) => line(n, 200)).filter(Boolean).slice(0, 8);
  const sources = (Array.isArray(o.sources) ? o.sources : []).map((n) => line(n, 80)).filter(Boolean).slice(0, 3);
  if (!Object.keys(direction).length && !notes.length) return null;
  return { direction, notes, cutPauses: o.cutPauses === true, sources, at: typeof o.at === "string" && !Number.isNaN(Date.parse(o.at)) ? o.at : new Date().toISOString() };
}

export const MAX_TEMPLATES = 6;
/** Per-clip volume: 0 (muted) to 2 (twice as loud). */
export const MAX_VOLUME = 2;

const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
/** Every face a stored style may name (the Hook Pair's serif is a line face, never a whole video's). */
const FACES: FontId[] = FONTS.filter((f) => f.id !== "serif").map((f) => f.id);
const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/**
 * A style from anywhere (the browser, stored JSON), bounded; undefined when it isn't one. A missing or unknown value
 * takes the stored-data fallback (LEGACY_STYLE), as it always has, so a stored partial style (a save, a brand preset,
 * a saved template) keeps the look it had. New cuts are written with every value set (DEFAULT_STYLE), so the
 * fallback never reaches them.
 */
export function sanitizeStyle(v: unknown): EdlStyle | undefined {
  if (!v || typeof v !== "object") return undefined;
  const s = v as Record<string, unknown>;
  const c = (s.captions && typeof s.captions === "object" ? s.captions : {}) as Record<string, unknown>;
  return {
    font: pick(s.font, FACES, LEGACY_STYLE.font),
    accent: isHex(s.accent) ? s.accent.toLowerCase() : LEGACY_STYLE.accent,
    textBox: pick<TextBox>(s.textBox, TEXT_BOXES, LEGACY_STYLE.textBox),
    captions: {
      position: pick<CaptionPosition>(c.position, ["top", "middle", "lower", "bottom"], LEGACY_STYLE.captions.position),
      size: pick<CaptionSize>(c.size, ["s", "m", "l"], LEGACY_STYLE.captions.size),
      box: typeof c.box === "boolean" ? c.box : LEGACY_STYLE.captions.box,
      uppercase: typeof c.uppercase === "boolean" ? c.uppercase : false,
      preset: pick<CaptionStyleId>(c.preset, CAPTION_STYLES.map((s) => s.id), "classic"),
      highlight: isHex(c.highlight) ? c.highlight.toLowerCase() : DEFAULT_HIGHLIGHT,
      ...(isCaptionAnimation(c.animation) ? { animation: c.animation } : {}),
      ...(FACES.includes(c.font as FontId) ? { font: c.font as FontId } : c.followFont === true ? { followFont: true as const } : {}),
      ...(TEXT_BOXES.includes(c.textBox as TextBox) ? { textBox: c.textBox as TextBox } : {}),
    },
  };
}

export function cleanVolume(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const n = Math.round(Math.min(MAX_VOLUME, Math.max(0, v)) * 100) / 100;
  return n === 1 ? undefined : n;
}

/** Stored presets, bounded; sizes are checked by the caller against the editor's aspects. */
export function sanitizePresets(v: unknown, sizeOk: (w: number, h: number) => boolean): VideoPresets {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const b = o.brand as Record<string, unknown> | undefined;
  const brandStyle = sanitizeStyle(b?.style);
  const brand = brandStyle && sizeOk(Number(b?.width), Number(b?.height)) ? { style: brandStyle, width: Number(b!.width), height: Number(b!.height) } : null;
  const templates = (Array.isArray(o.templates) ? o.templates : []).flatMap((t) => {
    const x = t as Record<string, unknown>;
    const style = sanitizeStyle(x.style);
    const name = typeof x.name === "string" ? x.name.trim().replace(/\u2014/g, ",").slice(0, 40) : "";
    if (!style || !name || !sizeOk(Number(x.width), Number(x.height)) || typeof x.id !== "string" || !/^tpl[0-9a-z]{3,16}$/.test(x.id)) return [];
    return [{ id: x.id, name, style, width: Number(x.width), height: Number(x.height) }];
  }).slice(0, MAX_TEMPLATES);
  const sheet = sanitizeSheet(o.sheet);
  return { brand, templates, ...(sheet ? { sheet } : {}) };
}

/** Caption block placement and type size for a style (pixels at 1080 on the short side). */
export function captionLayout(c: Pick<EdlStyle["captions"], "position" | "size">): { top: string | null; bottom: string | null; fontSize: number } {
  const fontSize = c.size === "s" ? 44 : c.size === "l" ? 66 : 54;
  if (c.position === "top") return { top: "12%", bottom: null, fontSize };
  if (c.position === "middle") return { top: "44%", bottom: null, fontSize };
  if (c.position === "lower") return { top: "52%", bottom: null, fontSize };
  return { top: null, bottom: "27%", fontSize };
}

// ------------------------------------------------- whose place the captions have ----

type Placed = Pick<Edl, "style" | "captionPlaces">;

/** On a cut SOCIA places the captions of, the place the person gave them (captionPlaces.own), or asked for in their request (asked), is the one that counts: whatever set the style since, it is put back. */
export function keepOwn<T extends Placed>(edl: T): T {
  const at = edl.captionPlaces?.own || edl.captionPlaces?.asked ? edl.captionPlaces.from : null, style = edl.style ?? LEGACY_STYLE;
  return at && style.captions.position !== at ? { ...edl, style: { ...style, captions: { ...style.captions, position: at } } } : edl;
}
/** The person has said where the captions go: there, in every shot, until they say otherwise. Nothing changes on a cut SOCIA doesn't place. */
export const ownPlace = <T extends Placed>(edl: T, at: CaptionPosition): T => (edl.captionPlaces?.held || edl.captionPlaces?.own ? keepOwn({ ...edl, captionPlaces: { from: at, at: {}, own: true as const } }) : edl);
/** And SOCIA places them again, shot by shot. */
export const autoPlace = <T extends Placed>(edl: T): T => (edl.captionPlaces?.own ? { ...edl, captionPlaces: { from: edl.captionPlaces.from, at: {}, held: true as const } } : edl);
/** The place to try first in every shot SOCIA places: where the request wants the captions, as far as it was understood. They still go elsewhere in a shot where that is on the face. */
export const preferPlace = <T extends Placed>(edl: T, at: CaptionPosition): T => keepOwn({ ...edl, captionPlaces: { from: at, at: {}, held: true as const, asked: true as const } });
