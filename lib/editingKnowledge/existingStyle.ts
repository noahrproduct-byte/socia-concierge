// Reads what SOCIA already knows about a brand's editing into the libraries'
// shapes at retrieval time, without copying it into the new tables (plan:
// "Reuse, do not copy"). Pure.
//
// Library 1, from the brand's row (brand_detail):
//   - video.sheet      the style sheet the person checked and approved
//                      (components/studio/StyleSheetDialog.tsx; a sheet is only
//                      ever saved on approval, app/api/studio/style/route.ts)
//   - video.brand      the brand's video style, saved by an owner or Admin
//                      (the same route, action "brand", or with the sheet)
//   - videoStyle       the look SOCIA read from the account's own Reels
//                      (lib/videoStyle.ts); confirmed only once confirmed_at is set
// A style the person approved (the sheet, the brand video style an owner or
// Admin saved) or confirmed (videoStyle with confirmed_at) is kind "explicit",
// confidence "confirmed": brief section 4, "the customer directly requested or
// confirmed it" (decision by Jarvis, P23.6). Everything else SOCIA only read
// (an unconfirmed videoStyle, the pacing measured in the account's own Reels)
// is kind "observed" with the observation rule's lower confidence
// (lib/editingKnowledge/evidence.ts). The provenance names the source field.
//
// Library 3, from the pattern library (lib/editPatterns/store.ts loadPatterns):
// each pattern's observed facts (counts, measured ranges, evidence) are kept
// apart from its explanation, which is a hypothesis and never a measurement.
//
// Only fields the shared style schema can hold are translated; the rest is
// carried as words (notes) or left out. No value is derived from keywords.
// Nothing is left out silently: every value of the brand's existing style that
// is not translated is returned as an ExistingDrop with the place that dropped
// it (the inventory id in docs/editing-knowledge/README.md) and why, and
// `confirmed` says whether the person set or confirmed it. Retrieval records a
// confirmed one by name, with its rank, and in a constraint; the rest it counts.
// A field the stored brand video style lacks (lib/studioClips/style.ts
// sanitizeStyle fills it with a default, B3) is never carried as the person's.
//
// Stored data of any shape (2026-12-01): the reader never throws. A field of a
// shape it does not expect (a palette that is not a list, a logo spot that is not
// words) is recorded by name, as any other value it could not use, and the rest
// of the style is still read, field by field. A value the person stored that the
// editor refuses is recorded as theirs, never counted as a default; only a field
// they stored nothing in (absent or null) is a default nobody chose.

import { z } from "zod";
import type { EditPattern } from "@/lib/editPatterns/types";
import { DIRECTION_OPTIONS, type DirectionKey } from "@/lib/studioClips/editDirection";
import { sanitizeSheet, sanitizeStyle, type EdlStyle } from "@/lib/studioClips/style";
import { ASPECTS as SIZES } from "@/lib/studioClips/types";
import { readSavedStyle, type FontId as ReadFontId } from "@/lib/videoStyle";
import { observedConfidence, type Confidence, type Evidence, type EvidenceKind } from "./evidence";
import { styleSpec, type FontSpec, type StyleCategory, type StyleSpec } from "./style";
import type { PatternRecord } from "./types";

/** A preference read from the brand's existing style. Not a stored row: it has no version and is never written back. */
export type ExistingPreference = {
  /** "brand_detail.video.sheet.direction.pace" */
  id: string;
  workspaceId: string;
  category: StyleCategory | null;
  name: string;
  /** Null for a preference held only as words (the sheet's notes). */
  value: StyleSpec | null;
  /** Words to show beside or instead of the value. */
  text: string | null;
  formats: [];
  platforms: [];
  /** explicit: the person approved or confirmed it; observed: SOCIA only read it. */
  kind: "explicit" | "observed";
  confidence: Confidence;
  /** The source field, in words. */
  source: string;
  evidence: Evidence[];
  confirmedAt: string | null;
  /** The stored fields it carries (full paths), so every stored field can be accounted for. Not put in the package. */
  fields?: string[];
};

/**
 * A value of the brand's existing style that was not translated into a preference. `confirmed`: the person set or
 * confirmed it (the approved style sheet, the brand video style an owner or Admin saved, a confirmed video style);
 * false when SOCIA only read it or the value was a default nobody chose. `fields`: the stored fields it accounts for
 * (full paths; a path covers everything under it). Not put in the package.
 */
/** `editorValue`: an editor setting with no place in the schema, carried as stored so the editor can apply it to a cut (the caption edge). */
export type ExistingDrop = { inventory: string; field: string; confirmed: boolean; what: string; reason: string; fields?: string[]; editorValue?: { field: string; value: unknown } };
type Drops = ExistingDrop[];

// A section with nothing in it is no value: a brand video style whose captions (or text) fields were all defaulted
// (B3) must not become an empty preference carried as the person's confirmed choice.
const valid = (v: StyleSpec): StyleSpec | null => {
  const p = styleSpec.safeParse(v);
  return p.success && Object.keys(p.data).length && Object.values(p.data).every((x) => x && typeof x === "object" && Object.keys(x).length) ? p.data : null;
};

// Stored JSON of any shape. Lookups by stored words go through `own`, so a stored "constructor" or "toString" is never
// found on Object.prototype.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o: object, k: unknown): boolean => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
/** Nothing stored: absent or null. */
const none = (v: unknown): boolean => v === undefined || v === null;
/** A stored value in words for a record, quoted; a long one shortened, saying how long it was. */
const quote = (v: unknown): string => {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > 120 ? `${s.slice(0, 100)}... (${s.length} characters)` : s;
};
/** Words as stored, anything else quoted (words keep the form the records have always had). */
const shown = (v: unknown): string => (typeof v === "string" && v.length <= 120 ? v : quote(v));
/** A record's name, whole up to 300 characters and shortened past that the way `quote` shortens, so no stored key or value can bloat the package. */
const named = (s: string): string => (s.length > 300 ? `${s.slice(0, 280)}... (${s.length} characters)` : s);

// ---------------------------------------------------------------------------
// The approved style sheet (brand_detail.video.sheet)
// ---------------------------------------------------------------------------

/**
 * The sheet's direction choices as style values. A fixed field-to-field
 * translation of the editor's own options (lib/studioClips/editDirection.ts),
 * not a reading of words. Options with no place in the schema (music mood,
 * what leads) stay as words.
 */
const DIRECTION_STYLE: { [K in DirectionKey]?: Record<string, StyleSpec> } = {
  pace: { calm: { pacing: { rhythm: "slow" } }, steady: { pacing: { rhythm: "steady" } }, fast: { pacing: { rhythm: "fast" } } },
  captions: { clean: { captions: { highlight: { mode: "none" } } }, bold: { captions: { highlight: { mode: "selective" } } }, word: { captions: { wordsPerPage: 3 } } },
  animation: { none: { animation: { motionEffects: "none" } }, subtle: { animation: { motionEffects: "minimal" } }, lots: { animation: { motionEffects: "frequent" } } },
  transitions: { cuts: { transitions: { preferred: ["cut"], frequency: "minimal" } }, smooth: { transitions: { frequency: "moderate" } }, punchy: { transitions: { frequency: "frequent" } } },
  look: { natural: { color: { grade: "Natural colour" } }, cinematic: { color: { grade: "Cinematic: richer contrast, a soft grade" } }, bright: { color: { grade: "Bright, punchy colour" } } },
};

const optionLabel = (key: string, value: string): string | null => {
  if (!own(DIRECTION_OPTIONS, key)) return null;
  const o = (DIRECTION_OPTIONS as Record<string, { label: string; options: readonly (readonly [string, string])[] }>)[key];
  const hit = o.options.find(([id]) => id === value);
  return hit ? `${o.label}: ${hit[1]}` : null;
};

/** The fields a style sheet holds. `sources` (the videos it was learned from) and `at` (when it was approved) are its record, not a choice. */
const SHEET_FIELDS = ["direction", "notes", "cutPauses", "sources", "at"];

function fromSheet(raw: unknown, workspaceId: string, drops: Drops): ExistingPreference[] {
  if (raw == null) return [];
  const sheet = sanitizeSheet(raw);
  const F = "brand_detail.video.sheet";
  if (!sheet) {
    drops.push({ inventory: "D18", field: F, confirmed: true, what: "The style sheet the person approved", reason: "it holds no direction choice or note in a form SOCIA keeps (lib/studioClips/style.ts sanitizeSheet refused it), so none of it could be used", fields: [F] });
    return [];
  }
  // B1, B2: what the stored sheet holds beyond what sanitizeSheet keeps (a sheet saved through it loses nothing here).
  const rawSheet = raw as Record<string, unknown>;
  if (!none(rawSheet.direction) && !(rawSheet.direction && typeof rawSheet.direction === "object")) {
    drops.push({ inventory: "B1", field: `${F}.direction`, confirmed: true, what: `Style sheet choices ${quote(rawSheet.direction)}`, reason: "the stored choices are not a set of named choices, so none of them could be read", fields: [`${F}.direction`] });
  }
  const rawDir = rawSheet.direction && typeof rawSheet.direction === "object" ? Object.entries(rawSheet.direction as Record<string, unknown>) : [];
  for (const [k, x] of rawDir) {
    if (own(sheet.direction, k) && sheet.direction[k] === x) continue;
    drops.push({ inventory: "B1", field: `${F}.direction.${shown(k)}`, confirmed: true, what: `Style sheet choice ${shown(k)}: ${quote(x)}`, reason: "a sheet keeps at most 12 choices, each a key and value of 2 to 16 lowercase letters (lib/studioClips/style.ts sanitizeSheet); this one is not kept", fields: [`${F}.direction.${k}`] });
  }
  if (!none(rawSheet.notes) && !Array.isArray(rawSheet.notes)) {
    drops.push({ inventory: "B2", field: `${F}.notes`, confirmed: true, what: `Style sheet notes ${quote(rawSheet.notes)}`, reason: "the stored notes are not a list, so none of them could be read", fields: [`${F}.notes`] });
  }
  const listed = Array.isArray(rawSheet.notes) ? rawSheet.notes : [];
  const notWords = listed.filter((n) => !none(n) && typeof n !== "string");
  if (notWords.length) drops.push({ inventory: "B2", field: `${F}.notes`, confirmed: true, what: `${notWords.length} style sheet note${notWords.length === 1 ? "" : "s"} that ${notWords.length === 1 ? "is" : "are"} not words (${notWords.slice(0, 3).map(quote).join(", ")}${notWords.length > 3 ? ", ..." : ""})`, reason: "a note that is not text cannot be read (lib/studioClips/style.ts sanitizeSheet)", fields: [`${F}.notes`] });
  const rawNotes = listed.filter((n): n is string => typeof n === "string" && !!n.trim());
  if (rawNotes.length > sheet.notes.length) {
    drops.push({ inventory: "B2", field: `${F}.notes`, confirmed: true, what: `${rawNotes.length - sheet.notes.length} style sheet note${rawNotes.length - sheet.notes.length === 1 ? "" : "s"} past the 8th`, reason: "a sheet keeps at most 8 notes (lib/studioClips/style.ts sanitizeSheet)", fields: [`${F}.notes`] });
  }
  const cutNotes = rawNotes.slice(0, sheet.notes.length).filter((n) => n.replace(/\s+/g, " ").trim().length > 200).length;
  if (cutNotes) drops.push({ inventory: "B2", field: `${F}.notes`, confirmed: true, what: `${cutNotes} style sheet note${cutNotes === 1 ? "" : "s"} over 200 characters`, reason: "a sheet keeps each note to 200 characters (lib/studioClips/style.ts sanitizeSheet); the rest of the note was not kept", fields: [`${F}.notes`] });
  // B5: "Cut every pause" is on (true) or off (false); anything else cannot say which the person chose.
  if (!none(rawSheet.cutPauses) && typeof rawSheet.cutPauses !== "boolean") {
    drops.push({ inventory: "B5", field: `${F}.cutPauses`, confirmed: true, what: `Style sheet "cut every pause" ${quote(rawSheet.cutPauses)}`, reason: "it is not on or off (true or false), so whether the person chose it cannot be read (lib/studioClips/style.ts sanitizeSheet reads only true)", fields: [`${F}.cutPauses`] });
  }
  for (const k of Object.keys(rawSheet).filter((k) => !SHEET_FIELDS.includes(k)).sort()) {
    drops.push({ inventory: "B5", field: `${F}.${shown(k)}`, confirmed: true, what: `Style sheet field ${shown(k)}: ${quote(rawSheet[k])}`, reason: "it is not a field of a style sheet (lib/studioClips/style.ts StyleSheet), so it is not read", fields: [`${F}.${k}`] });
  }
  const at = sheet.at;
  const ev = (field: string, note: string): Evidence[] => [{ kind: "confirmed_preference", source: "style sheet approved by the person", ref: `brand_detail.video.sheet.${field}`, note, observedAt: at }];
  const out: ExistingPreference[] = [];
  const words: string[] = [];
  const wordFields: string[] = [];
  for (const [key, value] of Object.entries(sheet.direction)) {
    const label = optionLabel(key, value);
    if (!label) {
      drops.push({ inventory: "D19", field: `${F}.direction.${key}`, confirmed: true, what: `Style sheet choice ${key}: ${value}`, reason: "it is not one of the editor's direction options (lib/studioClips/editDirection.ts DIRECTION_OPTIONS), so it has no translation and no words SOCIA can stand behind", fields: [`${F}.direction.${key}`] });
      continue;
    }
    const byValue = own(DIRECTION_STYLE, key) ? DIRECTION_STYLE[key as DirectionKey] : undefined;
    const style = byValue && own(byValue, value) ? byValue[value] : undefined;
    const v = style ? valid(style) : null;
    if (!v) { words.push(label); wordFields.push(`${F}.direction.${key}`); continue; }
    out.push({
      id: `brand_detail.video.sheet.direction.${key}`, workspaceId, category: Object.keys(v)[0] as StyleCategory, name: `Style sheet: ${label}`,
      value: v, text: null, formats: [], platforms: [], kind: "explicit", confidence: "confirmed",
      source: `brand_detail.video.sheet.direction.${key} (approved ${at.slice(0, 10)})`, evidence: ev(`direction.${key}`, label), confirmedAt: at,
      fields: [`${F}.direction.${key}`],
    });
  }
  const notes = [...words, ...sheet.notes, ...(sheet.cutPauses ? ["Cut every pause"] : [])];
  if (notes.length) {
    out.push({
      id: "brand_detail.video.sheet.notes", workspaceId, category: null, name: "Style sheet notes", value: null, text: notes.join("; "),
      formats: [], platforms: [], kind: "explicit", confidence: "confirmed",
      source: `brand_detail.video.sheet.notes (approved ${at.slice(0, 10)})`, evidence: ev("notes", "Notes the person kept when approving the sheet"), confirmedAt: at,
      fields: [...wordFields, ...(sheet.notes.length ? [`${F}.notes`] : []), ...(sheet.cutPauses ? [`${F}.cutPauses`] : [])],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The brand's video style (brand_detail.video.brand.style, an EdlStyle)
// ---------------------------------------------------------------------------

/** The editor's fonts by kind, for the schema's font category. */
const EDITOR_FONT_CATEGORY: Record<EdlStyle["font"], FontSpec["category"]> = {
  inter: "sans", montserrat: "sans", tiktok: "sans", poppins: "sans", instrument: "sans", intertight: "sans", nunito: "sans",
  anton: "display", bebas: "display", playfair: "serif", serif: "serif", spacemono: "mono", kaushan: "script",
} as Record<EdlStyle["font"], FontSpec["category"]>;

/**
 * The brand video style's text item: the lines' font and text box (EdlStyle.textBox is the video's text lines; the
 * captions have their own edge). A shadow in it comes from the lines' text box "None" and is the lines' only.
 */
export const BRAND_TEXT_ID = "brand_detail.video.brand.style.text";
/** The record of the brand video style's own caption edge (a D22 record by field; the schema has no caption edge). */
export const BRAND_CAPTION_EDGE_ID = "brand_detail.video.brand.style.captions.textBox";

/** The fields of a stored brand video style preset (lib/studioClips/style.ts VideoPresets.brand). */
const PRESET_FIELDS = ["style", "width", "height"];
/** Every field of a stored brand video style (lib/studioClips/style.ts EdlStyle), as sanitizeStyle reads it. */
const STYLE_TOP = ["font", "accent", "textBox", "captions"] as const;
const STYLE_CAPTIONS = ["position", "size", "box", "uppercase", "preset", "highlight", "animation", "font", "followFont", "textBox"] as const;
/** The words a record uses for each field. */
const FIELD_WORDS: Record<string, string> = {
  font: "font", accent: "accent", textBox: "text box", "captions.position": "caption position", "captions.size": "caption size", "captions.box": "caption box",
  "captions.uppercase": "caption capitals", "captions.preset": "caption style", "captions.highlight": "highlight", "captions.animation": "caption animation",
  "captions.font": "caption font", "captions.followFont": "captions follow the text font", "captions.textBox": "caption edge",
};

/**
 * Which fields of a stored brand video style the owner or Admin really set: sanitizeStyle fills a missing or invalid
 * field with a default (B3), and a default is not the person's choice. Mirrors sanitizeStyle's checks. `invalid`: the
 * fields the person stored a value in that sanitizeStyle refused (it drew a default in its place).
 */
function setFields(raw: Record<string, unknown>, s: EdlStyle): { set: Set<string>; invalid: string[] } {
  const c = (isObj(raw.captions) ? raw.captions : {}) as Record<string, unknown>;
  const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v);
  const set = new Set<string>();
  if (raw.font === s.font) set.add("font");
  if (lower(raw.accent) === s.accent) set.add("accent");
  if (raw.textBox === s.textBox) set.add("textBox");
  for (const k of ["position", "size", "box", "uppercase", "preset", "animation", "font", "textBox"] as const) if (c[k] !== undefined && c[k] === s.captions[k]) set.add(`captions.${k}`);
  if (lower(c.highlight) === s.captions.highlight) set.add("captions.highlight");
  // "Same as the text" is stored as true; a caption font set beside it wins (sanitizeStyle), and both are the person's.
  if (c.followFont === true) set.add("captions.followFont");
  const stored: [string, unknown][] = [
    ...STYLE_TOP.filter((k) => k !== "captions").map((k): [string, unknown] => [k, raw[k]]),
    ...(isObj(raw.captions) ? STYLE_CAPTIONS.map((k): [string, unknown] => [`captions.${k}`, c[k]]) : []),
  ];
  const invalid = stored.filter(([f, v]) => !none(v) && !set.has(f)).map(([f]) => f);
  return { set, invalid };
}

/** The editor's video-wide text box as the schema's text background (lib/textPresets.ts presetInStyle draws these). */
function textBoxStyle(s: EdlStyle): StyleSpec["typography"] {
  switch (s.textBox) {
    case "none": return { background: { kind: "none" } };
    case "outline": return { background: { kind: "none" }, outline: {} };
    case "dark": return { background: { kind: "box", color: "#000000", opacity: 0.72 } };
    case "light": return { background: { kind: "box", color: "#ffffff", opacity: 0.92 } };
    case "accent": return { background: { kind: "box", color: s.accent } };
    // "plain" is the Style tab's "None": no box, no outline and no shadow. "none" ("Soft shadow") above leaves the
    // shadow to the default; "plain" says no shadow (typography.shadow, lib/editingKnowledge/style.ts).
    case "plain": return { background: { kind: "none" }, shadow: false };
    default: return undefined;
  }
}

function fromBrandPreset(raw: unknown, workspaceId: string, drops: Drops): ExistingPreference[] {
  if (none(raw)) return [];
  const WHOLE = { confirmed: true, what: "The brand video style saved by the owner or an Admin" };
  if (!isObj(raw)) {
    drops.push({ inventory: "B3", field: "brand_detail.video.brand", ...WHOLE, reason: `the stored brand video style is ${quote(raw)}, not a style with its size, so none of it could be read`, fields: ["brand_detail.video.brand"] });
    return [];
  }
  // B3: the preset holds its style and the frame size it was saved at (lib/studioClips/styleStore.ts changePresets). A
  // stored size that is not one of the editor's sizes, and any other field, is named. A size that is one of them is the
  // frame, not a style value, and is not recorded (README, known limits).
  const P = "brand_detail.video.brand";
  if ((!none(raw.width) || !none(raw.height)) && !SIZES.some((a) => a.width === Number(raw.width) && a.height === Number(raw.height))) {
    for (const k of ["width", "height"] as const) if (!none(raw[k])) drops.push({ inventory: "B3", field: `${P}.${k}`, confirmed: true, what: `Brand video style ${k} ${quote(raw[k])}`, reason: "the frame size the style was saved at is not one of the editor's sizes (lib/studioClips/types.ts ASPECTS), so it could not be read", fields: [`${P}.${k}`] });
  }
  for (const k of Object.keys(raw).filter((k) => !PRESET_FIELDS.includes(k)).sort()) {
    drops.push({ inventory: "B3", field: `${P}.${shown(k)}`, confirmed: true, what: `Brand video style field ${shown(k)}: ${quote(raw[k])}`, reason: "it is not a field of the brand video style (its style and the frame size it was saved at), so it is not read", fields: [`${P}.${k}`] });
  }
  const F = "brand_detail.video.brand.style";
  if (none(raw.style)) return [];
  const s = isObj(raw.style) ? sanitizeStyle(raw.style) : undefined;
  if (!s) {
    drops.push({ inventory: "B3", field: F, ...WHOLE, reason: "it is not a style object (lib/studioClips/style.ts sanitizeStyle refused it), so none of it could be used", fields: [F] });
    return [];
  }
  const rawStyle = raw.style as Record<string, unknown>;
  const { set, invalid } = setFields(rawStyle, s);
  // B3: a value the person stored that sanitizeStyle refused. It is theirs, recorded by name; the default drawn in its
  // place is nobody's choice, so neither is used.
  if (!none(rawStyle.captions) && !isObj(rawStyle.captions)) {
    drops.push({ inventory: "B3", field: `${F}.captions`, confirmed: true, what: `Brand video style captions ${quote(rawStyle.captions)}`, reason: "the stored captions are not a set of caption settings, so none of them could be read; the editor would draw its defaults, which nobody chose", fields: [`${F}.captions`] });
  }
  for (const f of invalid) {
    const v = f.startsWith("captions.") ? (rawStyle.captions as Record<string, unknown>)[f.slice(9)] : rawStyle[f];
    drops.push({ inventory: "B3", field: `${F}.${f}`, confirmed: true, what: `Brand video style ${FIELD_WORDS[f]} ${quote(v)}`, reason: "it is not a value the editor accepts for this field (lib/studioClips/style.ts sanitizeStyle), so the editor would draw a default in its place; the default is not the person's choice, so neither is used", fields: [`${F}.${f}`] });
  }
  for (const k of Object.keys(rawStyle).filter((k) => !(STYLE_TOP as readonly string[]).includes(k)).sort()) {
    drops.push({ inventory: "B3", field: `${F}.${shown(k)}`, confirmed: true, what: `Brand video style field ${shown(k)}: ${quote(rawStyle[k])}`, reason: "it is not a field of the editor's style (lib/studioClips/style.ts EdlStyle), so it is not read", fields: [`${F}.${k}`] });
  }
  if (isObj(rawStyle.captions)) for (const k of Object.keys(rawStyle.captions).filter((k) => !(STYLE_CAPTIONS as readonly string[]).includes(k)).sort()) {
    drops.push({ inventory: "B3", field: `${F}.captions.${shown(k)}`, confirmed: true, what: `Brand video style caption field ${shown(k)}: ${quote(rawStyle.captions[k])}`, reason: "it is not a field of the editor's caption style (lib/studioClips/style.ts EdlStyle), so it is not read", fields: [`${F}.captions.${k}`] });
  }
  // B3: a field the stored style has nothing in was filled with a default; it is not the person's choice, so it is not carried as one.
  const defaulted = ["font", "textBox", "captions.position", "captions.box", "captions.uppercase", "captions.preset"].filter((f) => !set.has(f) && !invalid.includes(f));
  for (const f of defaulted) drops.push({ inventory: "B3", field: `${F}.${f}`, confirmed: false, what: `Brand video style ${f}`, reason: "the stored style has no valid value for it, so sanitizeStyle filled in a default nobody chose; it is not used as the person's choice", fields: [] });
  const ev = (field: string, note: string): Evidence[] => [{ kind: "confirmed_preference", source: "brand video style saved by the owner or an Admin", ref: `${F}.${field}`, note }];
  const cat = set.has("font") && own(EDITOR_FONT_CATEGORY, s.font) ? EDITOR_FONT_CATEGORY[s.font] : undefined;
  if (set.has("font") && !cat) drops.push({ inventory: "D21", field: `${F}.font`, confirmed: true, what: `Brand video style font ${s.font}`, reason: "the editor font has no font category in the shared style schema (existingStyle.ts EDITOR_FONT_CATEGORY), so it is not in the typography value", fields: [`${F}.font`] });
  // An accent text box whose accent colour was defaulted keeps the box, not a colour nobody chose.
  const boxSet = set.has("textBox") && !!textBoxStyle(s);
  const box = boxSet ? (s.textBox === "accent" && !set.has("accent") ? { background: { kind: "box" as const } } : textBoxStyle(s)) : {};
  const typo = valid({ typography: { ...box, ...(cat ? { font: { category: cat, match: "exact", supportedFontId: s.font } } : {}) } });
  const typoFields = [...(boxSet ? [`${F}.textBox`] : []), ...(cat ? [`${F}.font`] : []), ...(boxSet && s.textBox === "accent" && set.has("accent") ? [`${F}.accent`] : [])];
  const slot = set.has("captions.position") && s.captions.position !== "lower" ? s.captions.position : null;
  if (set.has("captions.position") && s.captions.position === "lower") drops.push({ inventory: "D22", field: `${F}.captions.position`, confirmed: true, what: "Brand video style caption position lower", reason: "the shared style schema places captions by slot (top, middle, bottom) and has no slot for lower, so the position is not in the captions value", fields: [`${F}.captions.position`] });
  const caps = valid({
    captions: {
      ...(set.has("captions.preset") ? { style: s.captions.preset } : {}),
      ...(set.has("captions.box") ? { background: { kind: s.captions.box ? "box" : "none" } } : {}),
      ...(set.has("captions.uppercase") ? { case: s.captions.uppercase ? "upper" : "as_spoken" } : {}),
      ...(slot ? { placement: { slot } } : {}),
    },
  });
  const capFields = ["preset", "box", "uppercase"].filter((k) => set.has(`captions.${k}`)).map((k) => `${F}.captions.${k}`).concat(slot ? [`${F}.captions.position`] : []);
  // D22: fields the person set that are not translated into a value (accent only through an accent text box).
  const untranslated: [string, string][] = ([
    set.has("captions.size") ? ["captions.size", `caption size ${s.captions.size}`] : null,
    set.has("captions.highlight") ? ["captions.highlight", `highlight ${s.captions.highlight}`] : null,
    set.has("captions.animation") ? ["captions.animation", `caption animation ${s.captions.animation}`] : null,
    set.has("accent") && !(set.has("textBox") && s.textBox === "accent") ? ["accent", `accent ${s.accent}`] : null,
    set.has("captions.font") ? ["captions.font", `caption font ${s.captions.font}`] : null,
    set.has("captions.followFont") ? ["captions.followFont", "captions follow the text font"] : null,
    set.has("textBox") && !boxSet ? ["textBox", `text box ${s.textBox}`] : null,
  ] as ([string, string] | null)[]).filter((x): x is [string, string] => !!x);
  // The captions' own edge (Caption edge: Soft shadow, Outline, None) has no place in the shared schema (captions have
  // no edge or shadow), so it is a record of its own, by field, carrying the stored value as the editor's own setting:
  // personalisation may apply it to a cut's captions at this style's rank (personalize.ts "captions.edge"), and a
  // no-shadow from the lines' text box (BRAND_TEXT_ID) never overrides it. Whether it was applied to a given cut is
  // decided there, not here: it is not applied when a look was chosen for the cut (personalisation does not run),
  // when the caption box is on, or when the caption style draws its own edge; and a shadow choice of a higher rank
  // is applied after it and overrides it. A cut keeps the changes that were made in its note; the reasons for steps
  // that were not applied (personalize.ts `skipped`) are not kept on the cut. So the reason below promises nothing
  // about any one cut and points to no record.
  if (set.has("captions.textBox")) drops.push({ inventory: "D22", field: BRAND_CAPTION_EDGE_ID, confirmed: true, what: `Brand video style caption edge ${s.captions.textBox}`, reason: "the shared style schema has no caption edge, so it is not a style value in this package; it is carried as the editor's own setting for a cut's captions. The editor can apply it only when personalisation runs on a cut and the captions draw an edge of their own; this record says nothing about any one cut, and a cut keeps no record of a setting that was not applied", fields: [BRAND_CAPTION_EDGE_ID], editorValue: { field: "style.captions.textBox", value: s.captions.textBox } });
  if (untranslated.length) drops.push({ inventory: "D22", field: F, confirmed: true, what: `Brand video style ${untranslated.map(([, w]) => w).join(", ")}`, reason: "not translated into the shared style schema by existingStyle.ts, so these are not style values in this package", fields: untranslated.map(([f]) => `${F}.${f}`) });
  const typoWords = [boxSet ? `text box ${s.textBox}` : null, set.has("font") ? `font ${s.font}` : null].filter(Boolean).join(", ");
  const capWords = [set.has("captions.preset") ? `${s.captions.preset} captions` : "captions", set.has("captions.box") ? `box ${s.captions.box ? "on" : "off"}` : null].filter(Boolean).join(", ");
  if (!typo && typoWords) drops.push({ inventory: "D20", field: F, confirmed: true, what: `Brand video style ${typoWords}`, reason: "the translated value is not valid in the shared style schema", fields: typoFields });
  if (!caps && (set.has("captions.preset") || set.has("captions.box") || set.has("captions.uppercase") || slot)) drops.push({ inventory: "D20", field: `${F}.captions`, confirmed: true, what: `Brand video style ${capWords}`, reason: "the translated value is not valid in the shared style schema", fields: capFields });
  const out: ExistingPreference[] = [];
  const base = { workspaceId, formats: [] as [], platforms: [] as [], kind: "explicit" as const, confidence: "confirmed" as const, confirmedAt: null, text: null };
  if (typo) out.push({ ...base, id: BRAND_TEXT_ID, category: "typography", name: `Brand video style: ${typoWords}`, value: typo, source: "brand_detail.video.brand.style (textBox, font)", evidence: ev("textBox", typoWords.charAt(0).toUpperCase() + typoWords.slice(1)), fields: typoFields });
  if (caps) out.push({ ...base, id: "brand_detail.video.brand.style.captions", category: "captions", name: `Brand video style: ${set.has("captions.preset") ? `${s.captions.preset} captions` : "captions"}`, value: caps, source: "brand_detail.video.brand.style.captions", evidence: ev("captions", capWords.charAt(0).toUpperCase() + capWords.slice(1)), fields: capFields });
  return out;
}

// ---------------------------------------------------------------------------
// The look read from the account's own Reels (brand_detail.videoStyle)
// ---------------------------------------------------------------------------

const READ_FONT: Record<ReadFontId, FontSpec> = {
  sans: { category: "sans", match: "approximation" },
  condensed: { category: "sans", proportions: "condensed", match: "approximation" },
  serif: { category: "serif", match: "approximation" },
  rounded: { category: "sans", traits: ["rounded"], match: "approximation" },
  mono: { category: "mono", match: "approximation" },
  handwritten: { category: "script", match: "approximation" },
};
const readFont = (v: unknown): FontSpec | undefined => (own(READ_FONT, v) ? READ_FONT[v as ReadFontId] : undefined);
const hexOk = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const logoSlot = (spot: string): "top" | "middle" | "bottom" | undefined =>
  spot.startsWith("top") ? "top" : spot.startsWith("bottom") ? "bottom" : spot === "center" ? "middle" : undefined;
/** The identity fields the person sees and corrects in Settings (lib/videoStyle.ts VideoStyle.identity). fontMatch is SOCIA's own record, worked out again from the read. */
const IDENTITY_FIELDS = ["background", "text", "accent", "key", "palette", "font", "fontName", "fontMatch", "type", "logo", "characters", "stage", "formats"];
const LOGO_FIELDS = ["spot", "what"];
/** Something stored: not absent, null, empty words or an empty list. */
const said = (v: unknown): boolean => !none(v) && v !== "" && !(Array.isArray(v) && !v.length);
/**
 * Whether the app treats a stored video style as confirmed (saved): any truthy `confirmed_at`, the same test as
 * components/brand/VideoStyleCard.tsx (`!style.confirmed_at` shows the "SOCIA read this" banner, `style.confirmed_at`
 * shows "Saved") and lib/videoStyleLoad.ts (`prev?.confirmed_at` keeps the person's identity on a re-read).
 */
const appConfirmed = (confirmedAt: unknown): boolean => Boolean(confirmedAt);
/** A confirmation date usable as evidence (lib/editingKnowledge/evidence.ts observedAt). */
const isoDate = z.string().datetime({ offset: true });
/**
 * The confirmation date as evidence can carry it: an ISO date and time as stored, or a plain ISO date ("2026-11-01"),
 * which a person reads as that day, taken as 00:00 UTC. Anything else is no readable date (null).
 */
const readableDate = (v: unknown): string | null => {
  if (isoDate.safeParse(v).success) return v as string;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? d.toISOString() : null;
};

function fromVideoStyle(raw: unknown, workspaceId: string, drops: Drops): ExistingPreference[] {
  if (raw == null) return [];
  const F = "brand_detail.videoStyle";
  const vs = readSavedStyle(raw);
  if (!vs) {
    const rawConfirmed = isObj(raw) && appConfirmed(raw.confirmed_at);
    drops.push({ inventory: "D23", field: F, confirmed: rawConfirmed, what: rawConfirmed ? "The video style the person confirmed" : "The video style read from the account's Reels", reason: "it is not a saved video style SOCIA can read (lib/videoStyle.ts readSavedStyle: version 1, read_at, identity and sources), so none of it could be used", fields: [F] });
    return [];
  }
  // readSavedStyle checks only the version, read_at, that there is an identity and a list of sources; every field below
  // is checked here before it is used.
  const own_ = vs.sources.filter((s) => isObj(s) && s.from === "own").length;
  // Confirmed exactly when the app says it is saved (appConfirmed); the date is used only when it is a date.
  const isConfirmed = appConfirmed(vs.confirmed_at);
  const confirmedAt = isConfirmed ? readableDate(vs.confirmed_at) : null;
  if (isConfirmed && !confirmedAt) drops.push({ inventory: "B4", field: `${F}.confirmed_at`, confirmed: true, what: `Video style confirmation date ${quote(vs.confirmed_at)}`, reason: "the app shows this video style as saved (any value here confirms it), so it is used as confirmed, but the value is not a date SOCIA can read, so the confirmation date is not known and none is given", fields: [`${F}.confirmed_at`] });
  // What the person sees and corrects in Settings (the identity) is confirmed once they confirmed it.
  const identityConfidence: Confidence = isConfirmed ? "confirmed" : observedConfidence(own_, 1, own_);
  const identityEvidence = (field: string, note: string): Evidence[] => [isConfirmed
    ? { kind: "confirmed_preference", source: "video style confirmed by the person", ref: `brand_detail.videoStyle.${field}`, note, ...(confirmedAt ? { observedAt: confirmedAt } : {}) }
    : { kind: "inferred" as EvidenceKind, source: "video style read from the account's own Reels, not confirmed", ref: `brand_detail.videoStyle.${field}`, note }];
  // Confirmed in Settings: the person's own (explicit). Read only: an observation.
  const identityKind = isConfirmed ? "explicit" as const : "observed" as const;
  const base = { workspaceId, formats: [] as [], platforms: [] as [], kind: identityKind, confirmedAt, text: null };
  const I = `${F}.identity`;
  // B4: an identity that is not a set of named fields; nothing of the look can be read, the measurements still can.
  if (!isObj(vs.identity)) drops.push({ inventory: "B4", field: I, confirmed: isConfirmed, what: `Video style look ${quote(vs.identity)}`, reason: "the stored look (identity) is not a set of named fields, so none of it could be read", fields: [I] });
  const id = (isObj(vs.identity) ? vs.identity : {}) as Record<string, unknown>;
  const out: ExistingPreference[] = [];
  const dropId = (inventory: string, field: string, what: string, reason: string, fields = [`${I}.${field}`]) => drops.push({ inventory, field: `${I}.${field}`, confirmed: isConfirmed, what, reason, fields });

  const font = readFont(id.font);
  if (said(id.font) && !font) dropId("D24", "font", `Video style font ${shown(id.font)}`, "the read font has no entry in the shared style schema (existingStyle.ts READ_FONT)");
  if ((typeof id.text === "string" ? id.text !== "" : !none(id.text)) && !hexOk(id.text)) dropId("D24", "text", `Video style text colour ${quote(id.text)}`, "colours in the shared style schema are #RRGGBB, and this one is not");
  const typo = valid({ typography: { ...(font ? { font } : {}), ...(hexOk(id.text) ? { color: id.text } : {}) } });
  const type = typeof id.type === "string" && id.type ? id.type : null;
  if (!none(id.type) && typeof id.type !== "string") dropId("D28", "type", `Video style type ${quote(id.type)}`, "how the words look is not words, so it could not be read");
  const typeFields = [...(font ? [`${I}.font`] : []), ...(hexOk(id.text) ? [`${I}.text`] : []), ...(type ? [`${I}.type`] : [])];
  if (typo) out.push({ ...base, id: "brand_detail.videoStyle.identity.type", category: "typography", name: "Text as read from the account's Reels", value: typo, text: type ? `Type: ${type}` : null, confidence: identityConfidence, source: "brand_detail.videoStyle.identity (font, text)", evidence: identityEvidence("identity.font", `Font family ${shown(id.font)}`), fields: typeFields });
  // No font or colour survived: the words about the type are still the person's (or SOCIA's reading), kept as text at the same rank.
  else if (type) out.push({ ...base, id: "brand_detail.videoStyle.identity.type", category: "typography", name: "Text as read from the account's Reels", value: null, text: `Type: ${type}`, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.type", evidence: identityEvidence("identity.type", "How the words look, in words"), fields: typeFields });

  if (said(id.palette) && !Array.isArray(id.palette)) dropId("D25", "palette", `Video style palette ${quote(id.palette)}`, "the stored palette is not a list of colours, so none of it could be read");
  const listed = Array.isArray(id.palette) ? id.palette : [];
  const bad = listed.filter((c) => !hexOk(c));
  if (bad.length) dropId("D25", "palette", `Video style palette ${bad.map(quote).join(", ")}`, "colours in the shared style schema are #RRGGBB, and these are not");
  const hexes = listed.filter(hexOk);
  if (hexes.length > 8) dropId("D25", "palette", `Video style palette ${hexes.slice(8).join(", ")}`, "the shared style schema keeps at most 8 brand colours; these came after the 8th");
  const palette = hexes.slice(0, 8);
  const color = palette.length ? valid({ color: { brandColors: palette } }) : null;
  if (color) out.push({ ...base, id: "brand_detail.videoStyle.identity.palette", category: "color", name: "Brand colours from the account's Reels", value: color, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.palette", evidence: identityEvidence("identity.palette", `${palette.length} colours, measured from real pixels`), fields: [`${I}.palette`] });

  if (said(id.logo) && !isObj(id.logo)) dropId("D26", "logo", `Video style logo ${quote(id.logo)}`, "the stored logo is not a spot and a description, so it could not be read");
  const logo = (isObj(id.logo) ? id.logo : {}) as Record<string, unknown>;
  if (!none(logo.spot) && typeof logo.spot !== "string") dropId("D26", "logo.spot", `Video style logo spot ${quote(logo.spot)}`, "the stored logo spot is not one of the spots (lib/videoStyle.ts LOGO_SPOTS), so it could not be read");
  const spot = typeof logo.spot === "string" ? logo.spot : "";
  if (spot && spot !== "none" && (spot.includes("left") || spot.includes("right") || !logoSlot(spot))) {
    dropId("D26", "logo.spot", `Video style logo spot ${shown(spot)}`, logoSlot(spot) ? `the shared style schema places a logo by slot only, so ${spot} became ${logoSlot(spot)} and its side was not kept` : "the spot has no slot in the shared style schema, so only that a logo is used was kept");
  }
  // D28: identity fields the person sees in Settings that are not translated.
  const formats = Array.isArray(id.formats) ? id.formats : [];
  if (said(id.formats) && !Array.isArray(id.formats)) dropId("D28", "formats", `Video style formats ${quote(id.formats)}`, "the stored formats are not a list, so they could not be read");
  const formatName = (f: unknown) => (isObj(f) && typeof f.name === "string" && f.name ? f.name : quote(f));
  const unknownKeys = Object.keys(id).filter((k) => !IDENTITY_FIELDS.includes(k)).sort();
  // A logo holds a spot and what it is (lib/videoStyle.ts VideoStyle.identity.logo); anything else in it is named like an unknown identity field.
  const logoKeys = Object.keys(logo).filter((k) => !LOGO_FIELDS.includes(k)).sort();
  const unread: [string, string][] = ([
    said(id.background) ? ["background", `background ${shown(id.background)}`] : null, said(id.accent) ? ["accent", `accent ${shown(id.accent)}`] : null, said(id.key) ? ["key", `key colour ${shown(id.key)}`] : null,
    said(id.characters) ? ["characters", "characters"] : null, said(id.stage) ? ["stage", "stage"] : null, formats.length ? ["formats", `formats ${formats.map(formatName).join(", ")}`] : null, said(logo.what) ? ["logo.what", "what the logo is"] : null,
    said(id.fontName) ? ["fontName", `font name ${shown(id.fontName)}`] : null,
    ...unknownKeys.filter((k) => said(id[k])).map((k): [string, string] => [k, `${shown(k)} ${quote(id[k])}`]),
    ...logoKeys.filter((k) => said(logo[k])).map((k): [string, string] => [`logo.${k}`, `logo ${shown(k)} ${quote(logo[k])}`]),
  ] as ([string, string] | null)[]).filter((x): x is [string, string] => !!x);
  if (unread.length) drops.push({ inventory: "D28", field: I, confirmed: isConfirmed, what: `Video style ${unread.map(([, w]) => w).join(", ")}`, reason: "not translated into the shared style schema by existingStyle.ts, so these are not style values in this package", fields: unread.map(([f]) => `${I}.${f}`) });
  const comp = spot ? valid({ composition: { logo: spot === "none" ? { use: false } : { use: true, ...(logoSlot(spot) ? { slot: logoSlot(spot) } : {}) } } }) : null;
  if (comp) out.push({ ...base, id: "brand_detail.videoStyle.identity.logo", category: "composition", name: "Logo placement from the account's Reels", value: comp, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.logo", evidence: identityEvidence("identity.logo", `Logo ${spot}`), fields: [`${I}.logo.spot`] });

  // Measured from the files: an observation with the observation rule's confidence, never confirmed by itself.
  const measured = isObj(vs.measured) ? vs.measured : null;
  const m = measured && isObj(measured.own) ? measured.own as Record<string, unknown> : undefined;
  // D27: measurements of a shape the reader does not expect are SOCIA's reading, counted with the reason like the values below.
  if (!none(vs.measured) && !measured) drops.push({ inventory: "D27", field: `${F}.measured`, confirmed: false, what: "Measurements of the account's Reels", reason: "the stored measurements are not a set of named measurements, so none of them could be read", fields: [`${F}.measured`] });
  else if (measured && !none(measured.own) && !m) drops.push({ inventory: "D27", field: `${F}.measured.own`, confirmed: false, what: "Measured pacing of the account's own Reels", reason: "the stored measurements of the account's own Reels are not a set of named measurements, so none of them could be read", fields: [`${F}.measured.own`] });
  if ((m?.cutsPer10s != null && !(typeof m.cutsPer10s === "number" && m.cutsPer10s >= 0)) || (m?.seconds != null && !(typeof m.seconds === "number" && m.seconds > 0))) {
    drops.push({ inventory: "D27", field: `${F}.measured.own`, confirmed: false, what: "Measured pacing of the account's own Reels", reason: "a measurement that is not a number of cuts of zero or more, or seconds above zero, is not used", fields: [`${F}.measured.own`] });
  }
  // D28: what SOCIA read that is not the brand's style as the schema holds it (competitors' structure, limitations, voice, swatches).
  const hasLength = (v: unknown) => (Array.isArray(v) || typeof v === "string") && v.length > 0;
  const readOnly = [vs.structure ? "structure" : null, hasLength(vs.limitations) ? "limitations" : null, hasLength(m?.palette) ? "measured swatches" : null, measured?.competitors ? "competitors' measurements" : null, measured?.voice ? "voice" : null].filter((x): x is string => !!x);
  if (readOnly.length) drops.push({ inventory: "D28", field: F, confirmed: false, what: `Video style ${readOnly.join(", ")}`, reason: "SOCIA's reading, not a style value the shared schema holds for this brand", fields: [] });
  const pacing: NonNullable<StyleSpec["pacing"]> = {};
  const cuts = typeof m?.cutsPer10s === "number" ? m.cutsPer10s : null;
  const secs = typeof m?.seconds === "number" ? m.seconds : null;
  if (cuts != null && cuts >= 0) pacing.cutsPerMin = { min: Math.round(cuts * 6 * 10) / 10, max: Math.round(cuts * 6 * 10) / 10 };
  if (secs != null && secs > 0) pacing.durationSec = { min: Math.round(secs * 10) / 10, max: Math.round(secs * 10) / 10 };
  const pv = Object.keys(pacing).length ? valid({ pacing }) : null;
  if (Object.keys(pacing).length && !pv) drops.push({ inventory: "D20", field: `${F}.measured.own`, confirmed: false, what: "Measured pacing of the account's own Reels", reason: "the measured values are outside the shared style schema's bounds", fields: [`${F}.measured.own`] });
  if (pv) out.push({
    ...base, kind: "observed", id: "brand_detail.videoStyle.measured.own", category: "pacing", name: "Pacing measured in the account's own Reels", value: pv,
    confidence: observedConfidence(own_, 1, own_), source: "brand_detail.videoStyle.measured.own (averages over the account's own Reels)",
    evidence: [{ kind: "measured", source: "ffmpeg scene cuts and lengths of the account's own Reels", ref: "brand_detail.videoStyle.measured.own", note: `Averaged over ${own_} of the account's own Reels`, observedAt: vs.read_at }],
    fields: [`${F}.measured.own`],
  });
  return out;
}

/**
 * The brand's existing personal style as Library 1 preferences, read from its
 * brand_detail. Unknown or malformed fields give nothing, never a default.
 */
export function existingStylePreferences(detail: unknown, workspaceId: string): ExistingPreference[] {
  return readExistingStyle(detail, workspaceId).preferences;
}

/**
 * Whether what a brand saved for its videos says anything about captions, or may: a caption value read from the
 * style sheet or the brand video style; a caption setting the person stored that is not a style value (a "lower"
 * position, a highlight colour, a size, an animation, a caption font, the caption edge; a field that could not be
 * read counts too, since it is theirs); or any note of the person's own on the approved style sheet. A note is free
 * words, nothing reads what it is about, and it is given to the editing model as the person's choice, so a sheet
 * with notes is taken to speak of captions rather than guessed not to. Asked by the one rule for carrying what was
 * seen into the editor's settings (conflicts.ts carriedFrom). `read`: this brand's own, from readExistingStyle. Pure.
 */
export function savedOnCaptions(read: { preferences: Pick<ExistingPreference, "value" | "fields">[]; dropped: Pick<ExistingDrop, "confirmed" | "field" | "fields">[] }): boolean {
  const about = (f: unknown) => typeof f === "string" && (/\.captions(\.|$)/.test(f) || /\.sheet\.notes$/.test(f));
  return read.preferences.some((p) => (isObj(p.value) && isObj((p.value as Record<string, unknown>).captions) && Object.keys((p.value as Record<string, Record<string, unknown>>).captions).length > 0) || (p.fields ?? []).some(about))
    || read.dropped.some((d) => d.confirmed && (about(d.field) || (d.fields ?? []).some(about)));
}

/**
 * The preferences, and every value of the existing style that was not translated, with where and why (ExistingDrop).
 * Never throws on stored data of any shape: each part (sheet, brand video style, video style) is read field by field.
 */
export function readExistingStyle(detail: unknown, workspaceId: string): { preferences: ExistingPreference[]; dropped: ExistingDrop[] } {
  const d = (isObj(detail) ? detail : {}) as { video?: unknown; videoStyle?: unknown };
  const dropped: ExistingDrop[] = [];
  // The saved video settings (the sheet and the brand video style live in it); one that is not an object holds neither.
  if (!none(d.video) && !isObj(d.video)) dropped.push({ inventory: "B5", field: "brand_detail.video", confirmed: true, what: "The saved video settings (the style sheet and the brand video style)", reason: `they are stored as ${quote(d.video)}, not as settings, so neither could be read`, fields: ["brand_detail.video"] });
  const video = (isObj(d.video) ? d.video : {}) as { sheet?: unknown; brand?: unknown };
  const preferences = [
    ...fromSheet(video.sheet, workspaceId, dropped),
    ...fromBrandPreset(video.brand, workspaceId, dropped),
    ...fromVideoStyle(d.videoStyle, workspaceId, dropped),
  ];
  return { preferences, dropped: dropped.map((x) => (x.what.length > 300 ? { ...x, what: named(x.what) } : x)) };
}


// ---------------------------------------------------------------------------
// Library 3 patterns from the pattern library
// ---------------------------------------------------------------------------

/** A pattern as retrieval reads it: what was observed, kept apart from why it might work. */
export type Library3Pattern = {
  /** The stored row id, or the pattern key for study patterns. */
  id: string;
  key: string;
  workspaceId: string | null;
  source: EditPattern["source"];
  niche: string | null;
  category: string;
  platform: EditPattern["platform"];
  appliesTo: string[];
  /** Facts only: the technique as seen, the counts and the measured ranges. */
  facts: string;
  observed: EditPattern["observed"];
  confidence: Confidence;
  /** Study patterns are SOCIA's curated principles; scan and results patterns are associations seen in measured videos. */
  evidenceKind: Extract<EvidenceKind, "statistical_association" | "professional_principle">;
  contradictions: number;
  limitations: string[];
  /** A possible reason it works. Always a hypothesis or weaker, never a measurement. */
  explanation: string | null;
  explanationBasis: PatternRecord["explanationBasis"];
  verifiedAt: string;
};

const range = (r: [number, number] | null | undefined, unit: string): string | null => (r ? `${r[0]} to ${r[1]} ${unit}` : null);

/** One pattern (an EditPattern, or the extended PatternRecord) as Library 3 reads it. */
export function patternForLibrary3(p: EditPattern & Partial<Pick<PatternRecord, "id" | "workspaceId" | "contradictions" | "explanation" | "explanationBasis">>): Library3Pattern {
  const c = p.characteristics ?? {};
  const measures = [
    range(c.lengthSec, "s long"), range(c.medianShotSec, "s median shot"), range(c.cutsPer10s, "cuts per 10 s"), range(c.firstCutSec, "s to the first cut"),
    c.joins ? `joins: ${c.joins}` : null,
  ].filter(Boolean);
  const seen = `seen in ${p.observed.reels} videos from ${p.observed.accounts} accounts, ${p.observed.measured} measured`;
  const mult = p.observed.medianMultiplier != null ? `; median ${p.observed.medianMultiplier.toFixed(1)} times their accounts' usual` : "";
  const facts = `${p.technique}: ${p.summary} (${seen}${mult}${measures.length ? `; ${measures.join(", ")}` : ""})`;
  const basis = p.explanationBasis ?? "hypothesis";
  return {
    id: p.id ?? p.key, key: p.key, workspaceId: p.workspaceId ?? null, source: p.source, niche: p.niche, category: p.category, platform: p.platform,
    appliesTo: p.appliesTo ?? [], facts, observed: p.observed, confidence: p.confidence,
    evidenceKind: p.source === "study" ? "professional_principle" : "statistical_association",
    contradictions: p.contradictions?.length ?? 0, limitations: p.limitations ?? [],
    // A stored basis that is somehow "measured" is read as a hypothesis: an explanation is never a measurement.
    explanation: p.explanation?.trim() ? p.explanation.trim() : null,
    explanationBasis: (basis as string) === "measured" ? "hypothesis" : basis,
    verifiedAt: p.verifiedAt,
  };
}
