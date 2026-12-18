// A brand's confirmed editing preferences applied to a real cut through the
// editor's existing fields (brief section 17: "use actual existing editor
// capabilities to demonstrate at least one personalized editing operation";
// Phase 2 plan, "Integration"). Pure.
//
// What is applied, and only this:
//   - A style path whose decision (conflicts.ts, in the package) was won by a
//     source the person confirmed: a confirmed preference, or an explicit
//     instruction for this project. Observed preferences, techniques and
//     competitors' patterns are never applied here; the model reads them in the
//     knowledge block, as knowledge, and nothing is set from them by rule. The
//     one exception, only where the caller passes `techniques` (the decision
//     step's technique plan with staged knowledge released, both switches on):
//     a path a planned technique won and nothing of the brand's or the person's
//     spoke to, set at the technique's rank.
//   - Through a field the editor already has and the capability map
//     (capabilities.ts) marks "full". One "partial" capability is used inside
//     the part that is supported, named in INSIDE_SUPPORTED_PART: chosen key
//     words in the highlight colour (caption_word_highlight; what is not
//     supported is emphasis by size or by a second font, which is never set).
//   - Every change keeps its provenance: the path, the field, the value before
//     and after, the capability and the source that won.
// Everything else a confirmed decision says (pace, transitions, colour) is
// listed as skipped with the reason; it is not set by rule in Phase 2.
//
// Where it runs: lib/studioClips/server.ts, only with EDITING_KNOWLEDGE=1, on a
// new cut after its theme (withDefaultTheme), because the theme replaces the
// whole style; applied before it, every change would be overwritten. The
// fields set here are the ones ClipComposition and lib/textRender.ts read
// (style.textBox, style.font, style.captions.*, emphasis).

import { pickEmphasis } from "@/lib/studioClips/emphasis";
import { CAPTION_STYLES, FONTS, captionEdgeDrawn, captionStyle, isCaptionStyleId, sanitizeStyle, type EdlStyle, type FontId, type TextBox } from "@/lib/studioClips/style";
import type { Edl, TranscriptWord } from "@/lib/studioClips/types";
import { CAPABILITIES, type CapabilityId } from "./capabilities";
import { decidedByRejection, rankIndex } from "./conflicts";
import { BRAND_CAPTION_EDGE_ID, BRAND_TEXT_ID } from "./existingStyle";
import type { ConflictRank, EditingContextPackage, Provenance, StyleDecision } from "./types";

/** The ranks whose winner the person confirmed. Nothing weaker is applied. */
export const APPLIED_RANKS: readonly ConflictRank[] = ["project_instruction", "confirmed_preference"];

/** Partial capabilities used only inside the part the editor supports, with that part in words. */
export const INSIDE_SUPPORTED_PART: Partial<Record<CapabilityId, string>> = {
  caption_word_highlight: "key words in the highlight colour, one a line (emphasis); never emphasis by size or by a second font",
};

export type PersonalizeChange = {
  /** The style path the decision was about: "typography.background". */
  path: string;
  /** The editor field set: "style.textBox". */
  field: string;
  from: unknown;
  to: unknown;
  capability: CapabilityId;
  rank: ConflictRank;
  provenance: Provenance;
  /** In words a person reads in the cut's notes: the editor's own labels, no ids or colour codes. */
  what: string;
};
export type PersonalizeSkip = { path: string; reason: string; provenance: Provenance };
export type Personalized = { edl: Edl; changes: PersonalizeChange[]; skipped: PersonalizeSkip[]; keyWords: KeyWordsRule };

/**
 * Who decides a brand's stored "no highlighted key words" for this cut (Noah, 2026-12-01: explicit customer
 * instructions override ordinary saved preferences; the editing model interprets the person's words, the engine
 * executes structured decisions; no keyword detectors). Decided in one place, from the brief's parts only:
 *   - "stated": the person typed or accepted text for this video (`prompt` or `expanded`). Their words may ask for key
 *     words, and only the model reads words, so the preference is stated to the model in the knowledge block
 *     (contextBlock.ts) and the engine keeps whatever key words the model marks.
 *   - "enforced": no such text (a cut from Content Yield, or a brief of chosen settings only). Nothing explicit can
 *     override the preference, so the engine applies it (the cut's key words are removed).
 * Interim (Noah, 2026-12-01): typed words about something else (the pacing, say) also make it "stated", because the
 * model, not the engine, reads what an instruction is about. Instruction scope is a Phase 6 requirement
 * (docs/editor/CREATIVE_DECISIONS.md section 13); no keyword detector is added for it.
 */
export type KeyWordsRule = "enforced" | "stated";
export function keyWordsRule(brief: { prompt?: string | null; expanded?: string | null } | null | undefined): KeyWordsRule {
  return brief?.prompt?.trim() || brief?.expanded?.trim() ? "stated" : "enforced";
}
/** The reason recorded when the brand's "no key words" is stated to the model instead of applied. */
export const KEY_WORDS_STATED = "Stated to the model as the brand's preference: the person's own words for this video come first and only the model reads them, so the key words the model marks are kept.";

/** `captionEdge`: the caption edge the person saved in the brand video style (its record in the package: rank and the stored value), or null. */
type Ctx = { edl: Edl; style: EdlStyle; decisions: Map<string, StyleDecision>; words: Record<string, TranscriptWord[] | null | undefined>; keyWords: KeyWordsRule; captionEdge: { rank: ConflictRank; value: unknown } | null };
/** `alsoSkip`: a part of the decision that was not applied, recorded in `skipped` beside the change. */
type Set1 = { field: string; to: unknown; what: string; apply: (c: Ctx) => void; read: (c: Ctx) => unknown; alsoSkip?: string };
type Mapping = {
  capability: CapabilityId;
  /**
   * Where the rule sets only part of what the path's value can say, whatever the value: what it sets and what it
   * leaves out, in words. Not for a rule that skips a value the editor has no setting for (that is said on the cut).
   */
  only?: string;
  set: (value: unknown, c: Ctx) => Set1 | { skip: string };
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

// The names the editor shows for these settings (lib/studioClips/style.ts FONTS and CAPTION_STYLES; the
// text background names are the Style tab's, components/studio/ClipBuilder.tsx), so a note reads like the editor.
const fontLabel = (id: FontId): string => FONTS.find((f) => f.id === id)?.label ?? id;
const captionStyleLabel = (id: string): string => CAPTION_STYLES.find((c) => c.id === id)?.label ?? id;
// "plain" (added on main by PR #439) is set only by an explicit "no shadow" (typography.shadow), never by a background; its label is the Style tab's.
export const TEXT_BOX_LABEL: Record<TextBox, string> = { none: "Soft shadow", outline: "Outline (CapCut)", dark: "Dark box", light: "Light box", accent: "Brand colour", plain: "None" };
// A path decided by a rejection holds what the customer does not want ({ avoid }), never a value to set.
const confirmedAt = (c: Ctx, path: string) => {
  const d = c.decisions.get(path);
  return d && !decidedByRejection(d) && APPLIED_RANKS.includes(d.winner.rank) && d.winner.provenance.confidence === "confirmed" ? d.winner.value : undefined;
};
export const REJECTION_SETS_NOTHING = "The customer rejected this, so nothing is set from it; the model is told to avoid it.";

/** The editor's video-wide text background for a schema background (the reverse of existingStyle.ts textBoxStyle). */
function textBoxFor(v: unknown, outlined: boolean): TextBox | null {
  if (!isObj(v)) return null;
  if (v.kind === "none") return outlined ? "outline" : "none";
  const color = typeof v.color === "string" ? v.color.toLowerCase() : null;
  if (color === "#000000") return "dark";
  if (color === "#ffffff") return "light";
  return null;
}

const MAPPINGS: Record<string, Mapping> = {
  "typography.background": {
    capability: "text_background_video_wide",
    set: (v, c) => {
      const box = textBoxFor(v, confirmedAt(c, "typography.outline") !== undefined);
      if (!box) return { skip: "The editor's text backgrounds are none, outline, dark, light or the brand colour; this one matches none of them exactly." };
      return { field: "style.textBox", to: box, what: `text background ${TEXT_BOX_LABEL[box]}`, read: (x) => x.style.textBox, apply: (x) => { x.style.textBox = box; } };
    },
  },
  "captions.background": {
    capability: "text_background_video_wide",
    only: "the caption box on or off; its colour, opacity and shape are not set",
    set: (v) => {
      if (!isObj(v) || typeof v.kind !== "string") return { skip: "No background kind given." };
      const box = v.kind !== "none";
      return { field: "style.captions.box", to: box, what: `captions ${box ? "on a box" : "without a box"}`, read: (x) => x.style.captions.box, apply: (x) => { x.style.captions.box = box; } };
    },
  },
  "captions.style": {
    capability: "caption_style",
    set: (v) => {
      if (!isCaptionStyleId(v)) return { skip: "Not one of the editor's caption styles." };
      return { field: "style.captions.preset", to: v, what: `caption style ${captionStyleLabel(v)}`, read: (x) => x.style.captions.preset, apply: (x) => { x.style.captions.preset = v; } };
    },
  },
  "captions.placement": {
    capability: "caption_placement",
    only: "the slot (top, middle or bottom); an exact position is not set",
    set: (v) => {
      const slot = isObj(v) ? v.slot : null;
      if (slot !== "top" && slot !== "middle" && slot !== "bottom") return { skip: "No slot given." };
      return { field: "style.captions.position", to: slot, what: `captions ${slot === "middle" ? "in the middle" : `at the ${slot}`}`, read: (x) => x.style.captions.position, apply: (x) => { x.style.captions.position = slot; } };
    },
  },
  "typography.font": {
    capability: "font_video_wide",
    set: (v) => {
      const id = isObj(v) && v.match === "exact" && typeof v.supportedFontId === "string" ? (v.supportedFontId as FontId) : null;
      if (!id) return { skip: "The font is not an exact match for one of the editor's fonts; an approximation is not set by rule." };
      return { field: "style.font", to: id, what: `font ${fontLabel(id)}`, read: (x) => x.style.font, apply: (x) => { x.style.font = id; } };
    },
  },
  // The shadow is independent of the background (Noah, 2026-12-01): an explicit "no shadow" removes the soft shadow
  // whatever the background is, through the editor's own no-shadow choices, the Style tab's Text background "None"
  // (textBox "plain") for the lines and Caption edge "None" (captions.textBox "plain") for the captions. A filled box
  // (dark, light, brand colour; the caption box) is drawn with no shadow already (lib/textPresets.ts presetInStyle,
  // captionEdgeDrawn), so "no shadow" leaves it as it is. An outline draws no soft shadow either. "Shadow" asked for
  // brings back the soft shadow where the lines or captions have none; the editor has no shadow behind a filled box.
  "typography.shadow": {
    capability: "text_background_video_wide",
    set: (v, c) => {
      if (typeof v !== "boolean") return { skip: "Shadow on or off is not given." };
      if (v && ["dark", "light", "accent"].includes(c.style.textBox)) return { skip: "The editor has no setting for a soft shadow behind a filled text box (Dark box, Light box, Brand colour), so the text keeps its box as it is." };
      // Whose captions edge it is. A shadow from the brand video style's text item comes from the lines' text box
      // ("None"), so it is the lines' only: it reaches the captions only when the person saved no caption edge of
      // their own (the captions then follow the lines, captionBoxOf). Any other "no shadow" is general and reaches the
      // captions too, unless the caption edge the person saved ranks as high or higher (it is the more specific one).
      // Read from the package's own data: the winner's entry id and the caption edge's record (existingStyle.ts).
      const w = c.decisions.get("typography.shadow")!.winner;
      const linesOnly = w.provenance.library === "brand" && w.provenance.entryId === BRAND_TEXT_ID;
      const savedEdge = c.captionEdge;
      const edgeStands = !!savedEdge && (linesOnly || rankIndex(w.rank) >= rankIndex(savedEdge.rank));
      const lines = (s: EdlStyle): TextBox => (v ? (s.textBox === "plain" ? "none" : s.textBox) : (s.textBox === "none" ? "plain" : s.textBox));
      const edge = (s: EdlStyle): TextBox | undefined => {
        // The captions keep what they draw now: an edge they follow from the lines is written onto them, so the lines'
        // change does not reach them.
        if (edgeStands) return s.captions.textBox ?? s.textBox;
        const drawn = captionEdgeDrawn(s);
        if (!v && drawn === "shadow") return "plain";
        if (v && drawn === "plain") return "none";
        return s.captions.textBox;
      };
      const drawnNow = captionEdgeDrawn(c.style);
      const edgeWould = (!v && drawnNow === "shadow") || (v && drawnNow === "plain");
      const linesChange = lines(c.style) !== c.style.textBox;
      const after: EdlStyle = { ...c.style, textBox: lines(c.style), captions: { ...c.style.captions, textBox: edge(c.style) } };
      const edgeChange = captionEdgeDrawn(after) !== drawnNow;
      // The note names only what changes, and on what; the fixed shadows some elements draw are not touched
      // (docs/editing-knowledge/README.md, known limits), so it claims no more than this.
      const on = [linesChange ? "the text lines" : null, edgeChange ? "the captions" : null].filter(Boolean).join(" and ");
      const controls = [linesChange ? `text background ${v ? "Soft shadow" : "None"}` : null, edgeChange ? `caption edge ${v ? "Soft shadow" : "None"}` : null].filter(Boolean).join(", ");
      return {
        field: "style.textBox, style.captions.textBox", to: v ? "soft shadow" : "no shadow",
        what: v ? `the soft shadow on ${on} (${controls})` : `the soft shadow removed from ${on} (${controls})`,
        read: (x) => ({ textBox: x.style.textBox, captionEdge: x.style.captions.textBox ?? null }),
        apply: (x) => { const e = edge(x.style); x.style.textBox = lines(x.style); if (e) x.style.captions.textBox = e; },
        ...(edgeStands && edgeWould ? { alsoSkip: `Not applied to the captions: ${linesOnly ? "this no-shadow comes from the lines' text box, so it is the lines' only" : `the caption edge the person saved ranks ${savedEdge!.rank.replace(/_/g, " ")}, as high as or above this ${w.rank.replace(/_/g, " ")}`}. The captions' edge is the saved caption edge's (its own record says whether it was applied).` } : {}),
      };
    },
  },
  "captions.highlight": {
    capability: "caption_word_highlight",
    set: (v, c) => {
      if (!isObj(v)) return { skip: "No highlight given." };
      if (v.mode === "none") {
        if (c.keyWords === "stated") return { skip: KEY_WORDS_STATED };
        return { field: "emphasis", to: [], what: "no key words highlighted", read: (x) => x.edl.emphasis ?? [], apply: (x) => { delete x.edl.emphasis; } };
      }
      if (v.mode !== "selective") return { skip: "Marking every word is what the caption style does; it is not set here." };
      const color = typeof v.color === "string" && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : null;
      // The cut's own key words (the editing model's marks, checked against what was said) stay; without any, they are picked from the speech.
      const words = c.edl.emphasis?.length ? c.edl.emphasis : pickEmphasis(c.edl, c.words);
      if (!words.length) return { skip: "Nobody speaks in this cut, so there are no words to highlight." };
      return {
        field: color ? "emphasis, style.captions.highlight" : "emphasis", to: color ? { emphasis: words, highlight: color } : words,
        what: `${words.length} key word${words.length === 1 ? "" : "s"} highlighted in the captions${color ? " in the brand's highlight colour" : ""}`,
        read: (x) => (color ? { emphasis: x.edl.emphasis ?? [], highlight: x.style.captions.highlight } : x.edl.emphasis ?? []),
        apply: (x) => { x.edl.emphasis = words; if (color) x.style.captions.highlight = color; },
      };
    },
  },
};

/** The caption edge the person saved in the brand video style: its confirmed record in the package (existingStyle.ts BRAND_CAPTION_EDGE_ID), by entry id. */
function savedCaptionEdge(pkg: CutKnowledge): Ctx["captionEdge"] {
  const r = pkg.filtered?.items.find((i) => i.entryId === BRAND_CAPTION_EDGE_ID && i.kind === "confirmed" && i.rank);
  return r?.rank && r.editorValue?.field === "style.captions.textBox" ? { rank: r.rank, value: r.editorValue.value } : null;
}

/** Whether the brand saved the soft shadow as its caption edge: every cut draws it anyway, so nothing else says it was chosen. */
export const savedSoftEdge = (pkg: CutKnowledge): boolean => savedCaptionEdge(pkg)?.value === "none";

/** The Style tab's names for the caption edge (components/studio/ClipBuilder.tsx, Caption edge). */
const CAPTION_EDGE_LABEL: Record<string, string> = { none: "Soft shadow", outline: "Outline", plain: "None" };
/**
 * How long the brand's videos run: the one path a rule acts on that is not a field of the cut's style. It is held
 * where the cut is shaped, before its joins and checks (./lengthAim.ts, lib/studioClips/server.ts), not by
 * personalizeEdl, which runs last and changes the look only. It is listed here so that everything that reads "which
 * paths does a rule act on" (lib/editingDna/support.ts, the customer's support levels) says the truth about it.
 */
export const LENGTH_PATH = "pacing.durationSec";
/** What the rule for the length does and leaves out: said after "a rule sets only this part: ". */
export const LENGTH_ONLY = "the length of a post SOCIA suggests from your footage (a cut longer than your range is trimmed toward it; not on a video made from a brief, a reference or a voiceover, not on a cut made again from an earlier one, and not for a range that ends under three seconds)";
export const LENGTH_HELD_ELSEWHERE = "Where it applies to a cut, its length is held to this where the cut is shaped, before its joins (lengthAim.ts); nothing is set here.";

/**
 * The style paths a rule here can set on a cut, each with the capability it uses. A path that is not listed here or in
 * RULE_PATHS_READ_WITH is never read by a rule: a confirmed preference for it is skipped and reaches the model as
 * knowledge only.
 */
export const RULE_PATHS: Readonly<Record<string, CapabilityId>> = { ...Object.fromEntries(Object.entries(MAPPINGS).map(([path, m]) => [path, m.capability])), [LENGTH_PATH]: "cut_trim_reorder" };
/** The paths whose rule sets only part of what a value there can say, with what it sets and leaves out (Mapping.only). */
export const RULE_SETS_ONLY: Readonly<Record<string, string>> = { ...Object.fromEntries(Object.entries(MAPPINGS).flatMap(([path, m]) => (m.only ? [[path, m.only]] : []))), [LENGTH_PATH]: LENGTH_ONLY };
/** A path read only as part of another path's rule: the outline chooses between the editor's two looks for "no text background". */
export const RULE_PATHS_READ_WITH: Readonly<Record<string, string>> = { "typography.outline": "typography.background" };

/** The step that applies the saved caption edge; not a decision path, so its changes and skips use this name. */
export const CAPTION_EDGE_STEP = "captions.edge";

/**
 * The caption edge the person saved in the brand video style, applied to the cut's captions at the saved style's
 * rank (the schema has no caption edge, so it comes from its record's editorValue, existingStyle.ts). Not applied,
 * and recorded as not applied with the reason, where the edge draws nothing: a caption style that draws its own edge
 * (a motion style), or the caption box on (every edge draws the same box). The note names it only when it changed
 * what the captions draw.
 */
function applySavedCaptionEdge(c: Ctx, changes: PersonalizeChange[], skipped: PersonalizeSkip[]) {
  const e = c.captionEdge!;
  const provenance: Provenance = { library: "brand", entryId: BRAND_CAPTION_EDGE_ID, source: "brand video style saved by the owner or an Admin (caption edge)", evidence: "confirmed_preference", confidence: "confirmed" };
  const value = e.value;
  if (value !== "none" && value !== "outline" && value !== "plain") { skipped.push({ path: CAPTION_EDGE_STEP, reason: "Not applied: the saved caption edge is not one of the editor's (Soft shadow, Outline, None).", provenance }); return; }
  if (captionStyle(c.style.captions.preset).mark === "motion") { skipped.push({ path: CAPTION_EDGE_STEP, reason: `Not applied: the caption style ${captionStyleLabel(c.style.captions.preset)} draws its own edge, so the caption edge setting does nothing for it.`, provenance }); return; }
  if (c.style.captions.box) { skipped.push({ path: CAPTION_EDGE_STEP, reason: "Not applied: the caption box is on, so the captions are drawn in the box whatever the edge.", provenance }); return; }
  const from = c.style.captions.textBox ?? null;
  const drawnBefore = captionEdgeDrawn(c.style);
  c.style.captions.textBox = value;
  if (captionEdgeDrawn(c.style) === drawnBefore) return;
  changes.push({ path: CAPTION_EDGE_STEP, field: "style.captions.textBox", from, to: value, capability: "text_background_video_wide", rank: e.rank, provenance, what: `caption edge ${CAPTION_EDGE_LABEL[value]}` });
}

/** The order fields are set in: the background before the caption style, so neither depends on the other's order in the package. */
// The shadow after both backgrounds: it removes or brings back the shadow of whatever background they left.
// The saved caption edge after the caption style and box (which decide whether an edge is drawn) and before the shadow.
const ORDER = ["typography.font", "typography.background", "captions.style", "captions.placement", "captions.background", CAPTION_EDGE_STEP, "typography.shadow", "captions.highlight"];

/** What of a package the rules here read: its decisions, and the record of the caption edge the person saved. */
export type CutKnowledge = Pick<EditingContextPackage, "decisions" | "filtered">;

/**
 * Applies the package's confirmed decisions to a copy of the cut. The cut
 * passed in is not changed. `words` are the clips' transcripts, for picking key
 * words when the cut has none.
 */
/**
 * `techniques` (the decision step's technique plan, lib/creativeDecision/plan.ts, both switches on; absent everywhere
 * else): technique ids with the paths the plan lets the editor set (plan.ts EXECUTE_PATHS says when: nothing of the
 * brand's on the path, nothing said by the person for this video, no model field). Such a path is applied by the same
 * rule as a confirmed one, recorded at the technique's own rank; never the key words or the length. Absent, nothing a
 * technique says is applied, as before.
 *
 * `asks` (the decision step's grounded asks that name a look value, lib/creativeDecision/decide.ts executeDecided, both
 * switches on; absent everywhere else): the paths the person's own typed words decided for this video. A path whose
 * winner is the person's ask (library "request", rank project_instruction) is applied by the same rule as a confirmed
 * one; never the key words or the length. Absent, nothing changes.
 */
export function personalizeEdl(edl: Edl, pkg: CutKnowledge, opts: { words?: Record<string, TranscriptWord[] | null | undefined>; keyWords?: KeyWordsRule; techniques?: ReadonlyMap<string, readonly string[]>; asks?: ReadonlySet<string> } = {}): Personalized {
  const keyWords = opts.keyWords ?? "enforced";
  const changes: PersonalizeChange[] = [];
  const skipped: PersonalizeSkip[] = [];
  const base = sanitizeStyle(edl.style);
  const out: Edl = JSON.parse(JSON.stringify(edl));
  if (!base) {
    for (const d of pkg.decisions) skipped.push({ path: d.path, reason: "The cut has no style to change.", provenance: d.winner.provenance });
    return { edl: out, changes, skipped, keyWords };
  }
  const c: Ctx = { edl: out, style: { ...base, captions: { ...base.captions } }, decisions: new Map(pkg.decisions.map((d) => [d.path, d])), words: opts.words ?? {}, keyWords, captionEdge: savedCaptionEdge(pkg) };
  const paths = [...ORDER.filter((p) => c.decisions.has(p) || (p === CAPTION_EDGE_STEP && c.captionEdge)), ...pkg.decisions.map((d) => d.path).filter((p) => !ORDER.includes(p))];

  for (const path of paths) {
    if (path === CAPTION_EDGE_STEP) { applySavedCaptionEdge(c, changes, skipped); continue; }
    const d = c.decisions.get(path)!;
    const prov = d.winner.provenance;
    // Never the key words (the model's answer always sets them, and the person's words are read for them) or the length.
    const planned = prov.library === "techniques" && !!prov.entryId && path !== "captions.highlight" && path !== LENGTH_PATH && !!opts.techniques?.get(prov.entryId)?.includes(path);
    const asked = prov.library === "request" && d.winner.rank === "project_instruction" && path !== "captions.highlight" && path !== LENGTH_PATH && !!opts.asks?.has(path);
    if (!planned && !asked && (!APPLIED_RANKS.includes(d.winner.rank) || prov.confidence !== "confirmed")) {
      skipped.push({ path, reason: d.winner.rank === "capability_or_security" ? "The editor cannot do this." : "Not confirmed by the person; the model reads it as knowledge only.", provenance: prov });
      continue;
    }
    if (decidedByRejection(d)) { skipped.push({ path, reason: REJECTION_SETS_NOTHING, provenance: prov }); continue; }
    if (path === LENGTH_PATH) { skipped.push({ path, reason: LENGTH_HELD_ELSEWHERE, provenance: prov }); continue; }
    const m = MAPPINGS[path];
    if (!m) {
      if (path !== "typography.outline") skipped.push({ path, reason: "No editor field is set for this by rule in Phase 2; the model reads it in the knowledge block.", provenance: prov });
      continue;
    }
    const cap = CAPABILITIES[m.capability];
    if (cap.status !== "full" && !INSIDE_SUPPORTED_PART[m.capability]) {
      skipped.push({ path, reason: `The editor supports ${m.capability} only ${cap.status === "partial" ? "in part" : "unverified"}.`, provenance: prov });
      continue;
    }
    const s = m.set(d.winner.value, c);
    if ("skip" in s) { skipped.push({ path, reason: s.skip, provenance: prov }); continue; }
    const from = JSON.parse(JSON.stringify(s.read(c) ?? null));
    s.apply(c);
    const to = s.read(c);
    if (s.alsoSkip) skipped.push({ path, reason: s.alsoSkip, provenance: prov });
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    changes.push({ path, field: s.field, from, to, capability: m.capability, rank: d.winner.rank, provenance: prov, what: s.what });
  }
  out.style = sanitizeStyle(c.style) ?? base;
  return { edl: out, changes, skipped, keyWords };
}

/** One sentence for the cut's notes, or "" when nothing changed. */
export function personalizeNote(changes: PersonalizeChange[]): string {
  return changes.length ? `SOCIA used the editing choices confirmed for this brand: ${changes.map((c) => c.what).join("; ")}.` : "";
}
