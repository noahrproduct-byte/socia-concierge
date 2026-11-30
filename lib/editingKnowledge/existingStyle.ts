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

const valid = (v: StyleSpec): StyleSpec | null => {
  const p = styleSpec.safeParse(v);
  return p.success && Object.keys(p.data).length ? p.data : null;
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

function fromSheet(raw: unknown, workspaceId: string): ExistingPreference[] {
  const sheet = sanitizeSheet(raw);
  if (!sheet) return [];
  const at = sheet.at;
  const ev = (field: string, note: string): Evidence[] => [{ kind: "confirmed_preference", source: "style sheet approved by the person", ref: `brand_detail.video.sheet.${field}`, note, observedAt: at }];
  const out: ExistingPreference[] = [];
  const words: string[] = [];
  for (const [key, value] of Object.entries(sheet.direction)) {
    const label = optionLabel(key, value);
    if (!label) continue;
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
  anton: "display", bebas: "display", playfair: "serif", serif: "serif", spacemono: "mono",
} as Record<EdlStyle["font"], FontSpec["category"]>;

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

function fromBrandPreset(raw: unknown, workspaceId: string): ExistingPreference[] {
  const b = (raw && typeof raw === "object" ? raw : null) as { style?: unknown } | null;
  const s = b?.style ? sanitizeStyle(b.style) : undefined;
  if (!s) return [];
  const ev = (field: string, note: string): Evidence[] => [{ kind: "confirmed_preference", source: "brand video style saved by the owner or an Admin", ref: `brand_detail.video.brand.style.${field}`, note }];
  const cat = EDITOR_FONT_CATEGORY[s.font];
  const typo = valid({ typography: { ...textBoxStyle(s), ...(cat ? { font: { category: cat, match: "exact", supportedFontId: s.font } } : {}) } });
  const slot = s.captions.position === "lower" ? null : s.captions.position;
  const caps = valid({
    captions: {
      style: s.captions.preset, background: { kind: s.captions.box ? "box" : "none" }, case: s.captions.uppercase ? "upper" : "as_spoken",
      ...(slot ? { placement: { slot } } : {}),
    },
  });
  const out: ExistingPreference[] = [];
  const base = { workspaceId, formats: [] as [], platforms: [] as [], kind: "explicit" as const, confidence: "confirmed" as const, confirmedAt: null, text: null };
  if (typo) out.push({ ...base, id: "brand_detail.video.brand.style.text", category: "typography", name: `Brand video style: text box ${s.textBox}, font ${s.font}`, value: typo, source: "brand_detail.video.brand.style (textBox, font)", evidence: ev("textBox", `Text box ${s.textBox}, font ${s.font}`) });
  if (caps) out.push({ ...base, id: "brand_detail.video.brand.style.captions", category: "captions", name: `Brand video style: ${s.captions.preset} captions`, value: caps, source: "brand_detail.video.brand.style.captions", evidence: ev("captions", `Caption style ${s.captions.preset}, box ${s.captions.box ? "on" : "off"}`) });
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

function fromVideoStyle(raw: unknown, workspaceId: string): ExistingPreference[] {
  const vs = readSavedStyle(raw);
  if (!vs) return [];
  const own = vs.sources.filter((s) => s.from === "own").length;
  const confirmedAt = typeof vs.confirmed_at === "string" ? vs.confirmed_at : null;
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

  const typo = valid({ typography: { ...(READ_FONT[id.font] ? { font: READ_FONT[id.font] } : {}), ...(hexOk(id.text) ? { color: id.text } : {}) } });
  if (typo) out.push({ ...base, id: "brand_detail.videoStyle.identity.type", category: "typography", name: "Text as read from the account's Reels", value: typo, text: id.type ? `Type: ${id.type}` : null, confidence: identityConfidence, source: "brand_detail.videoStyle.identity (font, text)", evidence: identityEvidence("identity.font", `Font family ${id.font}`) });

  const palette = (id.palette ?? []).filter(hexOk).slice(0, 8);
  const color = palette.length ? valid({ color: { brandColors: palette } }) : null;
  if (color) out.push({ ...base, id: "brand_detail.videoStyle.identity.palette", category: "color", name: "Brand colours from the account's Reels", value: color, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.palette", evidence: identityEvidence("identity.palette", `${palette.length} colours, measured from real pixels`) });

  const spot = id.logo?.spot;
  const comp = spot ? valid({ composition: { logo: spot === "none" ? { use: false } : { use: true, ...(logoSlot(spot) ? { slot: logoSlot(spot) } : {}) } } }) : null;
  if (comp) out.push({ ...base, id: "brand_detail.videoStyle.identity.logo", category: "composition", name: "Logo placement from the account's Reels", value: comp, confidence: identityConfidence, source: "brand_detail.videoStyle.identity.logo", evidence: identityEvidence("identity.logo", `Logo ${spot}`) });

  // Measured from the files: an observation with the observation rule's confidence, never confirmed by itself.
  const m = vs.measured?.own;
  const pacing: NonNullable<StyleSpec["pacing"]> = {};
  if (typeof m?.cutsPer10s === "number" && m.cutsPer10s >= 0) pacing.cutsPerMin = { min: Math.round(m.cutsPer10s * 6 * 10) / 10, max: Math.round(m.cutsPer10s * 6 * 10) / 10 };
  if (typeof m?.seconds === "number" && m.seconds > 0) pacing.durationSec = { min: Math.round(m.seconds * 10) / 10, max: Math.round(m.seconds * 10) / 10 };
  const pv = Object.keys(pacing).length ? valid({ pacing }) : null;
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
  const d = (detail && typeof detail === "object" ? detail : {}) as { video?: { sheet?: unknown; brand?: unknown }; videoStyle?: unknown };
  return [
    ...fromSheet(d.video?.sheet, workspaceId),
    ...fromBrandPreset(d.video?.brand, workspaceId),
    ...fromVideoStyle(d.videoStyle, workspaceId),
  ];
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
