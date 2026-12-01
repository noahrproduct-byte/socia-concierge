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

import type { EditPattern } from "@/lib/editPatterns/types";
import { DIRECTION_OPTIONS, type DirectionKey } from "@/lib/studioClips/editDirection";
import { sanitizeSheet, sanitizeStyle, type EdlStyle } from "@/lib/studioClips/style";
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
};

/**
 * A value of the brand's existing style that was not translated into a preference. `confirmed`: the person set or
 * confirmed it (the approved style sheet, the brand video style an owner or Admin saved, a confirmed video style);
 * false when SOCIA only read it or the value was a default nobody chose.
 */
export type ExistingDrop = { inventory: string; field: string; confirmed: boolean; what: string; reason: string };
type Drops = ExistingDrop[];

// A section with nothing in it is no value: a brand video style whose captions (or text) fields were all defaulted
// (B3) must not become an empty preference carried as the person's confirmed choice.
const valid = (v: StyleSpec): StyleSpec | null => {
  const p = styleSpec.safeParse(v);
  return p.success && Object.keys(p.data).length && Object.values(p.data).every((x) => x && typeof x === "object" && Object.keys(x).length) ? p.data : null;
};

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
  const o = (DIRECTION_OPTIONS as Record<string, { label: string; options: readonly (readonly [string, string])[] }>)[key];
  const hit = o?.options.find(([id]) => id === value);
  return o && hit ? `${o.label}: ${hit[1]}` : null;
};

function fromSheet(raw: unknown, workspaceId: string, drops: Drops): ExistingPreference[] {
  if (raw == null) return [];
  const sheet = sanitizeSheet(raw);
  const F = "brand_detail.video.sheet";
  if (!sheet) {
    drops.push({ inventory: "D18", field: F, confirmed: true, what: "The style sheet the person approved", reason: "it holds no direction choice or note in a form SOCIA keeps (lib/studioClips/style.ts sanitizeSheet refused it), so none of it could be used" });
    return [];
  }
  // B1, B2: what the stored sheet holds beyond what sanitizeSheet keeps (a sheet saved through it loses nothing here).
  const rawSheet = raw as { direction?: unknown; notes?: unknown };
  const rawDir = rawSheet.direction && typeof rawSheet.direction === "object" ? Object.entries(rawSheet.direction as Record<string, unknown>) : [];
  for (const [k, x] of rawDir) {
    if (sheet.direction[k] === x) continue;
    drops.push({ inventory: "B1", field: `${F}.direction.${k}`, confirmed: true, what: `Style sheet choice ${k}: ${JSON.stringify(x)}`, reason: "a sheet keeps at most 12 choices, each a key and value of 2 to 16 lowercase letters (lib/studioClips/style.ts sanitizeSheet); this one is not kept" });
  }
  const rawNotes = (Array.isArray(rawSheet.notes) ? rawSheet.notes : []).filter((n): n is string => typeof n === "string" && !!n.trim());
  if (rawNotes.length > sheet.notes.length) {
    drops.push({ inventory: "B2", field: `${F}.notes`, confirmed: true, what: `${rawNotes.length - sheet.notes.length} style sheet note${rawNotes.length - sheet.notes.length === 1 ? "" : "s"} past the 8th`, reason: "a sheet keeps at most 8 notes (lib/studioClips/style.ts sanitizeSheet)" });
  }
  const cutNotes = rawNotes.slice(0, sheet.notes.length).filter((n) => n.replace(/\s+/g, " ").trim().length > 200).length;
  if (cutNotes) drops.push({ inventory: "B2", field: `${F}.notes`, confirmed: true, what: `${cutNotes} style sheet note${cutNotes === 1 ? "" : "s"} over 200 characters`, reason: "a sheet keeps each note to 200 characters (lib/studioClips/style.ts sanitizeSheet); the rest of the note was not kept" });
  const at = sheet.at;
  const ev = (field: string, note: string): Evidence[] => [{ kind: "confirmed_preference", source: "style sheet approved by the person", ref: `brand_detail.video.sheet.${field}`, note, observedAt: at }];
  const out: ExistingPreference[] = [];
  const words: string[] = [];
  for (const [key, value] of Object.entries(sheet.direction)) {
    const label = optionLabel(key, value);
    if (!label) {
      drops.push({ inventory: "D19", field: `${F}.direction.${key}`, confirmed: true, what: `Style sheet choice ${key}: ${value}`, reason: "it is not one of the editor's direction options (lib/studioClips/editDirection.ts DIRECTION_OPTIONS), so it has no translation and no words SOCIA can stand behind" });
      continue;
    }
    const style = DIRECTION_STYLE[key as DirectionKey]?.[value];
    const v = style ? valid(style) : null;
    if (!v) { words.push(label); continue; }
    out.push({
      id: `brand_detail.video.sheet.direction.${key}`, workspaceId, category: Object.keys(v)[0] as StyleCategory, name: `Style sheet: ${label}`,
      value: v, text: null, formats: [], platforms: [], kind: "explicit", confidence: "confirmed",
      source: `brand_detail.video.sheet.direction.${key} (approved ${at.slice(0, 10)})`, evidence: ev(`direction.${key}`, label), confirmedAt: at,
    });
  }
  const notes = [...words, ...sheet.notes, ...(sheet.cutPauses ? ["Cut every pause"] : [])];
  if (notes.length) {
    out.push({
      id: "brand_detail.video.sheet.notes", workspaceId, category: null, name: "Style sheet notes", value: null, text: notes.join("; "),
      formats: [], platforms: [], kind: "explicit", confidence: "confirmed",
      source: `brand_detail.video.sheet.notes (approved ${at.slice(0, 10)})`, evidence: ev("notes", "Notes the person kept when approving the sheet"), confirmedAt: at,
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
 * Which fields of a stored brand video style the owner or Admin really set: sanitizeStyle fills a missing or invalid
 * field with a default (B3), and a default is not the person's choice. Mirrors sanitizeStyle's checks.
 */
function setFields(raw: Record<string, unknown>, s: EdlStyle): Set<string> {
  const c = (raw.captions && typeof raw.captions === "object" ? raw.captions : {}) as Record<string, unknown>;
  const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v);
  const out = new Set<string>();
  if (raw.font === s.font) out.add("font");
  if (lower(raw.accent) === s.accent) out.add("accent");
  if (raw.textBox === s.textBox) out.add("textBox");
  for (const k of ["position", "size", "box", "uppercase", "preset", "animation"] as const) if (c[k] !== undefined && c[k] === s.captions[k]) out.add(`captions.${k}`);
  if (lower(c.highlight) === s.captions.highlight) out.add("captions.highlight");
  return out;
}

/** The editor's video-wide text box as the schema's text background (lib/textPresets.ts presetInStyle draws these). */
function textBoxStyle(s: EdlStyle): StyleSpec["typography"] {
  switch (s.textBox) {
    case "none": return { background: { kind: "none" } };
    case "outline": return { background: { kind: "none" }, outline: {} };
    case "dark": return { background: { kind: "box", color: "#000000", opacity: 0.72 } };
    case "light": return { background: { kind: "box", color: "#ffffff", opacity: 0.92 } };
    case "accent": return { background: { kind: "box", color: s.accent } };
  }
}

function fromBrandPreset(raw: unknown, workspaceId: string, drops: Drops): ExistingPreference[] {
  const b = (raw && typeof raw === "object" ? raw : null) as { style?: unknown } | null;
  if (!b?.style) return [];
  const F = "brand_detail.video.brand.style";
  const s = sanitizeStyle(b.style);
  if (!s) {
    drops.push({ inventory: "B3", field: F, confirmed: true, what: "The brand video style saved by the owner or an Admin", reason: "it is not a style object (lib/studioClips/style.ts sanitizeStyle refused it), so none of it could be used" });
    return [];
  }
  const set = setFields(b.style as Record<string, unknown>, s);
  // B3: a field the stored style lacks was filled with a default; it is not the person's choice, so it is not carried as one.
  const defaulted = ["font", "textBox", "captions.position", "captions.box", "captions.uppercase", "captions.preset"].filter((f) => !set.has(f));
  for (const f of defaulted) drops.push({ inventory: "B3", field: `${F}.${f}`, confirmed: false, what: `Brand video style ${f}`, reason: "the stored style has no valid value for it, so sanitizeStyle filled in a default nobody chose; it is not used as the person's choice" });
  const ev = (field: string, note: string): Evidence[] => [{ kind: "confirmed_preference", source: "brand video style saved by the owner or an Admin", ref: `${F}.${field}`, note }];
  const cat = set.has("font") ? EDITOR_FONT_CATEGORY[s.font] : undefined;
  if (set.has("font") && !cat) drops.push({ inventory: "D21", field: `${F}.font`, confirmed: true, what: `Brand video style font ${s.font}`, reason: "the editor font has no font category in the shared style schema (existingStyle.ts EDITOR_FONT_CATEGORY), so it is not in the typography value" });
  // An accent text box whose accent colour was defaulted keeps the box, not a colour nobody chose.
  const box = set.has("textBox") ? (s.textBox === "accent" && !set.has("accent") ? { background: { kind: "box" as const } } : textBoxStyle(s)) : {};
  const typo = valid({ typography: { ...box, ...(cat ? { font: { category: cat, match: "exact", supportedFontId: s.font } } : {}) } });
  const slot = set.has("captions.position") && s.captions.position !== "lower" ? s.captions.position : null;
  if (set.has("captions.position") && s.captions.position === "lower") drops.push({ inventory: "D22", field: `${F}.captions.position`, confirmed: true, what: "Brand video style caption position lower", reason: "the shared style schema places captions by slot (top, middle, bottom) and has no slot for lower, so the position is not in the captions value" });
  const caps = valid({
    captions: {
      ...(set.has("captions.preset") ? { style: s.captions.preset } : {}),
      ...(set.has("captions.box") ? { background: { kind: s.captions.box ? "box" : "none" } } : {}),
      ...(set.has("captions.uppercase") ? { case: s.captions.uppercase ? "upper" : "as_spoken" } : {}),
      ...(slot ? { placement: { slot } } : {}),
    },
  });
  // D22: fields the person set that are not translated into a value (accent only through an accent text box).
  const untranslated = [
    set.has("captions.size") ? `caption size ${s.captions.size}` : null,
    set.has("captions.highlight") ? `highlight ${s.captions.highlight}` : null,
    set.has("captions.animation") ? `caption animation ${s.captions.animation}` : null,
    set.has("accent") && !(set.has("textBox") && s.textBox === "accent") ? `accent ${s.accent}` : null,
  ].filter((x): x is string => !!x);
  if (untranslated.length) drops.push({ inventory: "D22", field: F, confirmed: true, what: `Brand video style ${untranslated.join(", ")}`, reason: "not translated into the shared style schema by existingStyle.ts, so these are not style values in this package" });
  const typoWords = [set.has("textBox") ? `text box ${s.textBox}` : null, set.has("font") ? `font ${s.font}` : null].filter(Boolean).join(", ");
  const capWords = [set.has("captions.preset") ? `${s.captions.preset} captions` : "captions", set.has("captions.box") ? `box ${s.captions.box ? "on" : "off"}` : null].filter(Boolean).join(", ");
  if (!typo && typoWords) drops.push({ inventory: "D20", field: F, confirmed: true, what: `Brand video style ${typoWords}`, reason: "the translated value is not valid in the shared style schema" });
  if (!caps && (set.has("captions.preset") || set.has("captions.box") || set.has("captions.uppercase") || slot)) drops.push({ inventory: "D20", field: `${F}.captions`, confirmed: true, what: `Brand video style ${capWords}`, reason: "the translated value is not valid in the shared style schema" });
  const out: ExistingPreference[] = [];
  const base = { workspaceId, formats: [] as [], platforms: [] as [], kind: "explicit" as const, confidence: "confirmed" as const, confirmedAt: null, text: null };
  if (typo) out.push({ ...base, id: "brand_detail.video.brand.style.text", category: "typography", name: `Brand video style: ${typoWords}`, value: typo, source: "brand_detail.video.brand.style (textBox, font)", evidence: ev("textBox", typoWords.charAt(0).toUpperCase() + typoWords.slice(1)) });
  if (caps) out.push({ ...base, id: "brand_detail.video.brand.style.captions", category: "captions", name: `Brand video style: ${set.has("captions.preset") ? `${s.captions.preset} captions` : "captions"}`, value: caps, source: "brand_detail.video.brand.style.captions", evidence: ev("captions", capWords.charAt(0).toUpperCase() + capWords.slice(1)) });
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
const hexOk = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const logoSlot = (spot: string): "top" | "middle" | "bottom" | undefined =>
  spot.startsWith("top") ? "top" : spot.startsWith("bottom") ? "bottom" : spot === "center" ? "middle" : undefined;

function fromVideoStyle(raw: unknown, workspaceId: string, drops: Drops): ExistingPreference[] {
  if (raw == null) return [];
  const F = "brand_detail.videoStyle";
  const vs = readSavedStyle(raw);
  if (!vs) {
    const rawConfirmed = typeof (raw as { confirmed_at?: unknown })?.confirmed_at === "string";
    drops.push({ inventory: "D23", field: F, confirmed: rawConfirmed, what: rawConfirmed ? "The video style the person confirmed" : "The video style read from the account's Reels", reason: "it is not a saved video style SOCIA can read (lib/videoStyle.ts readSavedStyle: version 1, read_at, identity and sources), so none of it could be used" });
    return [];
  }
  const own = vs.sources.filter((s) => s.from === "own").length;
  const confirmedAt = typeof vs.confirmed_at === "string" ? vs.confirmed_at : null;
  const isConfirmed = !!confirmedAt;
  // What the person sees and corrects in Settings (the identity) is confirmed once they confirmed it.
  const identityConfidence: Confidence = confirmedAt ? "confirmed" : observedConfidence(own, 1, own);
  const identityEvidence = (field: string, note: string): Evidence[] => [confirmedAt
    ? { kind: "confirmed_preference", source: "video style confirmed by the person", ref: `brand_detail.videoStyle.${field}`, note, observedAt: confirmedAt }
    : { kind: "inferred" as EvidenceKind, source: "video style read from the account's own Reels, not confirmed", ref: `brand_detail.videoStyle.${field}`, note }];
  // Confirmed in Settings: the person's own (explicit). Read only: an observation.
  const identityKind = confirmedAt ? "explicit" as const : "observed" as const;
  const base = { workspaceId, formats: [] as [], platforms: [] as [], kind: identityKind, confirmedAt, text: null };
  const id = vs.identity;
  const out: ExistingPreference[] = [];

  if (!READ_FONT[id.font]) drops.push({ inventory: "D24", field: `${F}.identity.font`, confirmed: isConfirmed, what: `Video style font ${String(id.font)}`, reason: "the read font has no entry in the shared style schema (existingStyle.ts READ_FONT)" });
  if (id.text && !hexOk(id.text)) drops.push({ inventory: "D24", field: `${F}.identity.text`, confirmed: isConfirmed, what: `Video style text colour ${JSON.stringify(id.text)}`, reason: "colours in the shared style schema are #RRGGBB, and this one is not" });
  const typo = valid({ typography: { ...(READ_FONT[id.font] ? { font: READ_FONT[id.font] } : {}), ...(hexOk(id.text) ? { color: id.text } : {}) } });
  if (typo) out.push({ ...base, id: "brand_detail.videoStyle.identity.type", category: "typography", name: "Text as read from the account's Reels", value: typo, text: id.type ? `Type: ${id.type}` : null, confidence: identityConfidence, source: "brand_detail.videoStyle.identity (font, text)", evidence: identityEvidence("identity.font", `Font family ${id.font}`) });

  const bad = (id.palette ?? []).filter((c) => !hexOk(c));
  if (bad.length) drops.push({ inventory: "D25", field: `${F}.identity.palette`, confirmed: isConfirmed, what: `Video style palette ${bad.map((c) => JSON.stringify(c)).join(", ")}`, reason: "colours in the shared style schema are #RRGGBB, and these are not" });
  const hexes = (id.palette ?? []).filter(hexOk);
  if (hexes.length > 8) drops.push({ inventory: "D25", field: `${F}.identity.palette`, confirmed: isConfirmed, what: `Video style palette ${hexes.slice(8).join(", ")}`, reason: "the shared style schema keeps at most 8 brand colours; these came after the 8th" });
  const palette = hexes.slice(0, 8);
  const color = palette.length ? valid({ color: { brandColors: palette } }) : null;
  if (color) out.push({ ...base, id: "brand_detail.videoStyle.identity.palette", category: "color", name: "Brand colours from the account's Reels", value: color, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.palette", evidence: identityEvidence("identity.palette", `${palette.length} colours, measured from real pixels`) });

  const spot = id.logo?.spot;
  if (spot && spot !== "none" && (spot.includes("left") || spot.includes("right") || !logoSlot(spot))) {
    drops.push({ inventory: "D26", field: `${F}.identity.logo.spot`, confirmed: isConfirmed, what: `Video style logo spot ${spot}`, reason: logoSlot(spot) ? `the shared style schema places a logo by slot only, so ${spot} became ${logoSlot(spot)} and its side was not kept` : "the spot has no slot in the shared style schema, so only that a logo is used was kept" });
  }
  // D28: identity fields the person sees in Settings that are not translated.
  const unread = [
    id.background ? `background ${id.background}` : null, id.accent ? `accent ${id.accent}` : null, id.key ? `key colour ${id.key}` : null,
    id.characters ? "characters" : null, id.stage ? "stage" : null, id.formats?.length ? `formats ${id.formats.join(", ")}` : null, id.logo?.what ? "what the logo is" : null,
  ].filter((x): x is string => !!x);
  if (unread.length) drops.push({ inventory: "D28", field: `${F}.identity`, confirmed: isConfirmed, what: `Video style ${unread.join(", ")}`, reason: "not translated into the shared style schema by existingStyle.ts, so these are not style values in this package" });
  const comp = spot ? valid({ composition: { logo: spot === "none" ? { use: false } : { use: true, ...(logoSlot(spot) ? { slot: logoSlot(spot) } : {}) } } }) : null;
  if (comp) out.push({ ...base, id: "brand_detail.videoStyle.identity.logo", category: "composition", name: "Logo placement from the account's Reels", value: comp, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.logo", evidence: identityEvidence("identity.logo", `Logo ${spot}`) });

  // Measured from the files: an observation with the observation rule's confidence, never confirmed by itself.
  const m = vs.measured?.own;
  if ((m?.cutsPer10s != null && !(typeof m.cutsPer10s === "number" && m.cutsPer10s >= 0)) || (m?.seconds != null && !(typeof m.seconds === "number" && m.seconds > 0))) {
    drops.push({ inventory: "D27", field: `${F}.measured.own`, confirmed: false, what: "Measured pacing of the account's own Reels", reason: "a measurement that is not a number of cuts of zero or more, or seconds above zero, is not used" });
  }
  // D28: what SOCIA read that is not the brand's style as the schema holds it (competitors' structure, limitations, voice, swatches).
  const readOnly = [vs.structure ? "structure" : null, vs.limitations?.length ? "limitations" : null, m?.palette?.length ? "measured swatches" : null, vs.measured?.competitors ? "competitors' measurements" : null, vs.measured?.voice ? "voice" : null].filter((x): x is string => !!x);
  if (readOnly.length) drops.push({ inventory: "D28", field: F, confirmed: false, what: `Video style ${readOnly.join(", ")}`, reason: "SOCIA's reading, not a style value the shared schema holds for this brand" });
  const pacing: NonNullable<StyleSpec["pacing"]> = {};
  if (typeof m?.cutsPer10s === "number" && m.cutsPer10s >= 0) pacing.cutsPerMin = { min: Math.round(m.cutsPer10s * 6 * 10) / 10, max: Math.round(m.cutsPer10s * 6 * 10) / 10 };
  if (typeof m?.seconds === "number" && m.seconds > 0) pacing.durationSec = { min: Math.round(m.seconds * 10) / 10, max: Math.round(m.seconds * 10) / 10 };
  const pv = Object.keys(pacing).length ? valid({ pacing }) : null;
  if (Object.keys(pacing).length && !pv) drops.push({ inventory: "D20", field: `${F}.measured.own`, confirmed: false, what: "Measured pacing of the account's own Reels", reason: "the measured values are outside the shared style schema's bounds" });
  if (pv) out.push({
    ...base, kind: "observed", id: "brand_detail.videoStyle.measured.own", category: "pacing", name: "Pacing measured in the account's own Reels", value: pv,
    confidence: observedConfidence(own, 1, own), source: "brand_detail.videoStyle.measured.own (averages over the account's own Reels)",
    evidence: [{ kind: "measured", source: "ffmpeg scene cuts and lengths of the account's own Reels", ref: "brand_detail.videoStyle.measured.own", note: `Averaged over ${own} of the account's own Reels`, observedAt: vs.read_at }],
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

/** The preferences, and every value of the existing style that was not translated, with where and why (ExistingDrop). */
export function readExistingStyle(detail: unknown, workspaceId: string): { preferences: ExistingPreference[]; dropped: ExistingDrop[] } {
  const d = (detail && typeof detail === "object" ? detail : {}) as { video?: { sheet?: unknown; brand?: unknown }; videoStyle?: unknown };
  const dropped: ExistingDrop[] = [];
  const preferences = [
    ...fromSheet(d.video?.sheet, workspaceId, dropped),
    ...fromBrandPreset(d.video?.brand, workspaceId, dropped),
    ...fromVideoStyle(d.videoStyle, workspaceId, dropped),
  ];
  return { preferences, dropped };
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
