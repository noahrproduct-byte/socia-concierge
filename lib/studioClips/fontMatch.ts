// Matching a face SOCIA learned from an account's Reels (or a reference) to a
// font the editor really has (Noah, 2026-11-29: "Do not automatically map every
// learned serif font to Playfair Display. ... If the exact font cannot be
// identified, select an appropriate visual approximation and distinguish an
// approximation from a confirmed font match."). The supported set is the
// editor's own faces (lib/studioClips/style.ts FONTS, served from
// public/fonts/editor, manifest.json) with the weights actually shipped. A face
// is scored on category, width, weight and traits; anything but a supported
// font at a weight it really has is the closest approximation, said as such.
//
// Weights (Noah, 2026-11-30): "For font weights, explicit customer selections
// take priority. Otherwise, reproduce the analyzed or learned visual style
// using the closest supported font and weight. Do not claim an exact match
// when only an approximation is possible." So, in order: what the person
// picked or typed themselves (LearnedFace.picked), then the weight seen in the
// video, then a weight in a font name SOCIA read (evidence, never a choice).
// Today nothing records a person's own font or weight for the learned style:
// Settings has no font-name or weight control, and fontName comes only from
// SOCIA's read (lib/videoStyleLoad.ts), so every name it gets is evidence.
// Pure, unit-tested (fontMatch.test.ts).
import manifest from "@/public/fonts/editor/manifest.json";
import { DEFAULT_STYLE, type FontId } from "./style";

export type FontCategory = "sans" | "serif" | "slab" | "script" | "mono" | "display" | "condensed" | "rounded";
export type FontWidth = "condensed" | "normal" | "wide";

/** What was learned about a face. Every field is optional: an empty face gets the clean default, as an approximation. */
export type LearnedFace = {
  category?: FontCategory | null;
  /** 100 (thin) to 900 (black) */
  weight?: number | null;
  width?: FontWidth | null;
  /** other visual traits read: "geometric", "humanist", "high-contrast", "rounded", "tight", "caps", "brush" */
  traits?: readonly string[] | null;
  /** the font's name as SOCIA read it ("Playfair Display", "Montserrat Bold"): evidence, never the person's choice */
  name?: string | null;
  /**
   * What the person picked or typed themselves: a font name (its weight words count as their weight) and a weight.
   * Wins over everything read. Nothing stores one for the learned style yet (see the note at the top).
   */
  picked?: { name?: string | null; weight?: number | null } | null;
};

export type FontMatch = {
  font: FontId;
  /** the face's name as people know it */
  label: string;
  /** the shipped weight closest to the one learned */
  weight: number;
  /**
   * "exact": the face is this font AND the weight wanted is one the editor ships for it (a family that comes in one
   * weight only, like Anton, is exact by name). "approximate": anything else: the closest supported face by how it
   * looks, the right face at the nearest weight it has, or the right face with the weight unknown or in dispute.
   */
  match: "exact" | "approximate";
  /**
   * The face alone: "exact" when the face is one of the editor's fonts by name, whatever the weight; "approximate" when
   * it is the closest supported face by how it looks (or the clean default). New cuts draw the face, not the weight
   * (EdlStyle carries no weight), so the Settings line speaks of the face from this and only reports the weight.
   */
  face: "exact" | "approximate";
  /** the weight the person picked or SOCIA read (in priority order, weightOf), or null when none; what was wanted, not what cuts draw */
  wanted: { weight: number; from: "picked" | "seen" | "name" } | null;
  /** why this face, in a sentence for the person */
  reason: string;
};

type Supported = { id: FontId; family: string; category: FontCategory; width: FontWidth; /** how heavy it looks, when the file's weight says otherwise (Anton's 400 reads as black) */ looks?: number; /** the family itself comes in one weight only: the name alone is the face and its weight */ single?: true; traits: readonly string[] };

/**
 * The editor's faces, described the way a designer would sort them. Instrument Serif ("serif") is left out: it is the
 * Hook Pair's italic line face, never a whole video's (lib/studioClips/style.ts sanitizeStyle).
 */
const SUPPORTED: readonly Supported[] = [
  { id: "montserrat", family: "Montserrat", category: "sans", width: "wide", traits: ["geometric"] },
  { id: "inter", family: "Inter", category: "sans", width: "normal", traits: ["neutral", "grotesque"] },
  { id: "tiktok", family: "TikTok Sans", category: "sans", width: "normal", traits: ["grotesque"] },
  { id: "poppins", family: "Poppins", category: "sans", width: "wide", traits: ["geometric", "round-dots"] },
  { id: "instrument", family: "Instrument Sans", category: "sans", width: "normal", traits: ["grotesque", "humanist"] },
  { id: "intertight", family: "Inter Tight", category: "sans", width: "condensed", traits: ["grotesque", "tight"] },
  { id: "nunito", family: "Nunito", category: "rounded", width: "normal", traits: ["rounded", "friendly"] },
  { id: "anton", family: "Anton", category: "condensed", width: "condensed", looks: 900, single: true, traits: ["caps", "display", "impact"] },
  { id: "bebas", family: "Bebas Neue", category: "condensed", width: "condensed", looks: 700, single: true, traits: ["caps", "display"] },
  { id: "playfair", family: "Playfair Display", category: "serif", width: "normal", traits: ["high-contrast", "display", "elegant"] },
  { id: "spacemono", family: "Space Mono", category: "mono", width: "normal", traits: ["slab", "geometric"] },
  { id: "kaushan", family: "Kaushan Script", category: "script", width: "normal", single: true, traits: ["brush", "handwritten"] },
];

const SHIPPED: Record<string, number[]> = (manifest as { id: string; weight: number; style: string }[])
  .filter((f) => f.style === "normal")
  .reduce<Record<string, number[]>>((m, f) => { (m[f.id] ??= []).push(f.weight); return m; }, {});
/** The weights of a face that are really served (public/fonts/editor/manifest.json). */
export const shippedWeights = (id: FontId): number[] => [...(SHIPPED[id] ?? [])].sort((a, b) => a - b);

/** How close two categories look, 0 to 4. A serif is never a sans's first choice, and the reverse. */
const AFFINITY: Partial<Record<FontCategory, Partial<Record<FontCategory, number>>>> = {
  sans: { sans: 4, rounded: 2.5, condensed: 1.5, display: 1 },
  rounded: { rounded: 4, sans: 2.5 },
  condensed: { condensed: 4, display: 3, sans: 1.5 },
  display: { display: 4, condensed: 3, serif: 1.5, sans: 1 },
  serif: { serif: 4, slab: 2, display: 1.5 },
  slab: { slab: 4, mono: 3, serif: 2.5 },
  mono: { mono: 4, slab: 2.5 },
  script: { script: 4 },
};
const affinity = (learned: FontCategory, face: FontCategory) => (learned === face ? 4 : AFFINITY[learned]?.[face] ?? 0);

const WIDTHS: FontWidth[] = ["condensed", "normal", "wide"];
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
/** A name with its style words taken off: "Montserrat ExtraBold Italic" is Montserrat. */
const STYLE_WORDS = /\b(thin|hairline|extra ?light|ultra ?light|light|regular|book|normal|medium|semi ?bold|demi ?bold|bold|extra ?bold|ultra ?bold|black|heavy|italic|oblique|condensed|expanded|variable|vf|font)\b/g;
const bare = (s: string) => norm(s).replace(STYLE_WORDS, " ").replace(/\s+/g, " ").trim();

/**
 * The weight a font's name gives ("Montserrat ExtraBold" is 800, "Inter Light" 300), or null when it names none. In a
 * name the person typed it is their choice; in a name SOCIA read it is evidence, below the weight seen (matchFont). Pure.
 */
export function weightFromName(name: string | null | undefined): number | null {
  const n = ` ${norm(name ?? "")} `;
  const has = (re: string) => new RegExp(`\\s(${re})\\s`).test(n);
  if (has("thin|hairline")) return 100;
  if (has("extra ?light|ultra ?light")) return 200;
  if (has("semi ?bold|demi ?bold")) return 600;
  if (has("extra ?bold|ultra ?bold")) return 800;
  if (has("black|heavy")) return 900;
  if (has("light")) return 300;
  if (has("medium")) return 500;
  if (has("bold")) return 700;
  if (has("regular|book|normal")) return 400;
  return null;
}

/** The editor's clean default face, as a match. */
function cleanDefault(reason: string, wanted: FontMatch["wanted"]): FontMatch {
  const f = SUPPORTED.find((x) => x.id === DEFAULT_STYLE.font)!;
  return { font: f.id, label: f.family, weight: nearest(f.id, 700), match: "approximate", face: "approximate", wanted, reason };
}
const wantedOf = (w: ReturnType<typeof weightOf>): FontMatch["wanted"] => (w.weight != null && w.from ? { weight: w.weight, from: w.from } : null);
const nearest = (id: FontId, w: number) => shippedWeights(id).reduce((best, x) => (Math.abs(x - w) < Math.abs(best - w) ? x : best), shippedWeights(id)[0] ?? 400);

/**
 * The supported face for a learned one. `allowScript`: a script face may be the answer (off for on-screen words: a
 * handwritten look stays the account's look, never the face its words are set in, and the reason says so).
 */
export function matchFont(face: LearnedFace | null | undefined, opts: { allowScript?: boolean } = {}): FontMatch {
  const given = face ?? {};
  const w = weightOf(given);
  const f = { ...given, name: w.name, weight: w.weight };
  const wanted = wantedOf(w);
  const pool = SUPPORTED.filter((s) => opts.allowScript || s.category !== "script");
  // 1. A name that is one of the supported fonts: that face, exact only when the weight wanted is one it has.
  if (f.name && bare(f.name)) {
    const hit = SUPPORTED.find((s) => bare(s.family) === bare(f.name!));
    if (hit && pool.includes(hit)) return sameFace(hit, w);
  }
  const category = f.category ?? null;
  if (!category && !f.weight && !f.width && !f.traits?.length) {
    return cleanDefault(f.name ? `${f.name.trim()} isn't one of the editor's fonts and nothing else about it was read, so SOCIA uses its clean default.` : "Nothing about the type could be read, so SOCIA uses its clean default.", wanted);
  }
  if (category === "script" && !opts.allowScript) {
    return cleanDefault("Handwritten or script type is kept for your look, not for the words on screen, so SOCIA sets them in its clean sans.", wanted);
  }
  // 2. The closest face by how it looks: category first, then width, weight and shared traits.
  const traits = new Set((f.traits ?? []).map((t) => norm(t)));
  const scored = pool.map((s, order) => {
    const cat = category ? affinity(category, s.category) : 2;
    const width = f.width ? 2 - Math.abs(WIDTHS.indexOf(f.width) - WIDTHS.indexOf(s.width)) : 0;
    const shipped = shippedWeights(s.id);
    const looks = (w: number) => (s.looks && shipped.length === 1 ? s.looks : w);
    const gap = f.weight ? Math.min(...shipped.map((w) => Math.abs(looks(w) - f.weight!))) : 0;
    const weight = f.weight ? Math.max(0, 2 - gap / 150) : 0;
    const shared = s.traits.filter((t) => traits.has(t)).length;
    return { s, score: cat * 2 + width + weight + shared * 0.75, order, gap };
  }).filter((x) => !category || affinity(category, x.s.category) > 0);
  if (!scored.length) return cleanDefault(`No editor font looks like ${category ?? "that"} type, so SOCIA uses its clean default.`, wanted);
  // A tie goes to the face whose weight is closest, then to the lighter one (a regular condensed face is Bebas Neue,
  // not Anton's black), and only then to the order above.
  const heft = (x: Supported) => x.looks ?? Math.min(...shippedWeights(x.id), 900);
  scored.sort((a, b) => b.score - a.score || a.gap - b.gap || heft(a.s) - heft(b.s) || a.order - b.order);
  const best = scored[0].s;
  const weight = nearest(best.id, f.weight ?? 700);
  const what = [f.weight ? weightWord(f.weight) : null, f.width && f.width !== "normal" ? f.width : null, category ? CATEGORY_WORD[category] : "type"].filter(Boolean).join(" ");
  const named = f.name?.trim() ? `${f.name.trim()} isn't one of the editor's fonts. ` : "";
  const same = category && best.category !== category ? `; the editor has no ${CATEGORY_WORD[category]} face` : "";
  return { font: best.id, label: best.family, weight, match: "approximate", face: "approximate", wanted, reason: `${named}${best.family} is the closest to ${what}${same}.` };
}

/**
 * The weight to reproduce and where it came from, in priority order: the person's own pick (a weight, or one in a
 * name they typed), the weight seen in the video, a weight in the name SOCIA read. `nameWeight` is kept to say when
 * the read name and the picture disagree. Pure.
 */
export function weightOf(face: LearnedFace): { weight: number | null; from: "picked" | "seen" | "name" | null; name: string | null; nameWeight: number | null } {
  const pickedName = face.picked?.name?.trim() || null;
  const picked = face.picked?.weight ?? weightFromName(pickedName);
  const name = pickedName ?? (face.name?.trim() || null);
  const nameWeight = pickedName ? null : weightFromName(face.name);
  if (picked) return { weight: picked, from: "picked", name, nameWeight };
  if (face.weight) return { weight: face.weight, from: "seen", name, nameWeight };
  if (nameWeight) return { weight: nameWeight, from: "name", name, nameWeight };
  return { weight: null, from: null, name, nameWeight };
}

/** A weight the way type designers name it. */
export const weightName = (w: number): string => (w <= 150 ? "Thin" : w <= 250 ? "ExtraLight" : w <= 350 ? "Light" : w <= 450 ? "Regular" : w <= 550 ? "Medium" : w <= 650 ? "SemiBold" : w <= 750 ? "Bold" : w <= 850 ? "ExtraBold" : "Black");

/** The face a name named: exact only at a weight it ships (or a family with one weight), otherwise said as approximate and why. */
function sameFace(hit: Supported, w: ReturnType<typeof weightOf>): FontMatch {
  const weight = nearest(hit.id, w.weight ?? 700);
  const base = { font: hit.id, label: hit.family, weight, face: "exact" as const, wanted: wantedOf(w) };
  const yours = w.from === "picked" ? "You picked it; " : "";
  if (hit.single) return { ...base, match: "exact", reason: `${yours}${hit.family} is one of the editor's fonts, and it comes in one weight.` };
  if (w.weight == null) return { ...base, match: "approximate", reason: `${hit.family} is one of the editor's fonts, but the weight couldn't be read.` };
  // The read name says one weight and the picture shows another: the seen weight counts, and it can't be called exact.
  if (w.from === "seen" && w.nameWeight != null && w.nameWeight !== w.weight) {
    return { ...base, match: "approximate", reason: `${hit.family} is one of the editor's fonts. Its name as read says ${weightName(w.nameWeight)}, but the type in the videos looks ${weightWord(w.weight)}; the closest weight the editor has to that is ${weightName(weight)} (${weight}).` };
  }
  if (!shippedWeights(hit.id).includes(w.weight)) {
    return { ...base, match: "approximate", reason: `${yours}${hit.family} is one of the editor's fonts, but not at ${weightName(w.weight)} (${w.weight}); the closest weight it has is ${weightName(weight)} (${weight}).` };
  }
  return { ...base, match: "exact", reason: `${yours}${hit.family} ${weightName(weight)} is one of the editor's fonts.` };
}

/**
 * The Settings line for a match. It says where the face is used: only in a new edited video made from a brief when the
 * account has no brand preset and no approved style sheet and no reference video is added (app/api/studio/projects/
 * [id]/brief/route.ts, ownLook), never in every new cut. Not in a brief that keeps the whole video (wholeFromBrief gets
 * the brand preset only), and not with a reference video (referenceStyle sets the reference's font). It names only the face, because that is all those cuts draw (EdlStyle has no weight; captions keep their own
 * weight): "Font" when the face is the editor's by name, "Closest editor font" otherwise. A weight that was picked or
 * read is reported as such, and said not to be drawn yet. Pure.
 */
const FONT_WHERE = "for new edited videos from a brief, when no brand style or approved style sheet is set and no reference video is added";
export function fontMatchLine(m: FontMatch): string {
  const face = m.face === "exact" ? `Font ${FONT_WHERE}: ${m.label}.` : `Closest editor font ${FONT_WHERE}: ${m.label}.`;
  if (!m.wanted) return face;
  const who = m.wanted.from === "picked" ? "Weight you picked" : "Weight read";
  return `${face} ${who}: ${weightName(m.wanted.weight)}, not used in new cuts yet.`;
}

const CATEGORY_WORD: Record<FontCategory, string> = { sans: "sans-serif", serif: "serif", slab: "slab serif", script: "script", mono: "monospace", display: "display", condensed: "condensed", rounded: "rounded sans" };
const weightWord = (w: number) => (w <= 300 ? "light" : w <= 450 ? "regular" : w <= 650 ? "semibold" : w <= 750 ? "bold" : "heavy");

/**
 * What the account read says about its type (lib/videoStyle.ts identity: the family it picked and the words it wrote
 * about the type, "Heavy, tight-set sans-serif in sentence case"), as a learned face. Pure.
 */
export function faceFromRead(id: { font: string; type?: string | null; fontName?: string | null }): LearnedFace {
  const t = (id.type ?? "").toLowerCase();
  const category: FontCategory | null = id.font === "handwritten" ? "script" : id.font === "sans" || id.font === "serif" || id.font === "condensed" || id.font === "rounded" || id.font === "mono" ? id.font : null;
  const weight = /\b(hairline|thin)\b/.test(t) ? 100 : /\blight\b/.test(t) ? 300 : /\b(black|ultra|extra[- ]?bold|heavy|fat|chunky)\b/.test(t) ? 850 : /\bsemi[- ]?bold\b/.test(t) ? 600 : /\bbold\b/.test(t) ? 700 : /\b(regular|book|normal weight)\b/.test(t) ? 400 : /\bmedium\b/.test(t) ? 500 : null;
  const width: FontWidth | null = /\b(condensed|narrow|compressed|tall and narrow|tall narrow)\b/.test(t) || id.font === "condensed" ? "condensed" : /\b(wide|extended|expanded|broad)\b/.test(t) ? "wide" : null;
  const traits = ["geometric", "humanist", "rounded", "elegant", "high-contrast", "brush", "slab", "caps"].filter((k) => t.includes(k.replace("-", " ")) || t.includes(k));
  if (/\b(all caps|capitals|uppercase)\b/.test(t)) traits.push("caps");
  if (/\bslab\b/.test(t) && category === "serif") return { category: "slab", weight, width, traits, name: id.fontName ?? null };
  return { category, weight, width, traits, name: id.fontName ?? null };
}
