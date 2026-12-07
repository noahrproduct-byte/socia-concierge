// The capability map: what SOCIA's editor can really do, so a technique from
// the knowledge libraries is never promised when the editor cannot execute it
// (brief section 16). Pure.
//
// Source: the Chapter 1 audit of the editor (docs/video-editing/chapter-01-fundamentals/audit.md,
// PR #440, not merged) and the code at origin/main ce233cce. Every `ref` is a
// path:line that was opened at that commit. Statuses:
//   full     the editor stores it and draws it, in preview and export
//   partial  the editor does part of it; `limits` says which part is missing
//   none     no field or operation exists for it
//   verify   code exists, but whether it does the job has not been checked
//            (not run, or the result is not measured)
//
// A technique needs the capabilities it lists, plus the capability of every
// style leaf it sets (lib/editingKnowledge/style.ts STYLE_CAPABILITY): a
// technique that sets typography.position needs free text position, whatever
// it lists.

import { STYLE_CAPABILITY, type StyleSpec } from "./style";

export type CapabilityStatus = "full" | "partial" | "none" | "verify";

export type Capability = {
  status: CapabilityStatus;
  /** What the editor does (or, for none, what it would need), in one line. */
  what: string;
  /** The EDL or style fields that carry it (lib/studioClips/types.ts Edl, lib/studioClips/style.ts EdlStyle). Empty when none exist. */
  editorFields: string[];
  /** Where in the code at origin/main (ce233cce) this was read. */
  ref: string;
  /** For partial and verify: what is missing or unchecked. */
  limits?: string;
};

export const CAPABILITIES = {
  // ---- On-screen text (EdlText) ----
  text_slot: {
    status: "full",
    what: "Place a text line in the top, middle or bottom slot of the safe zone.",
    editorFields: ["text[].slot"],
    ref: "lib/studioClips/types.ts:313; lib/textPresets.ts:34",
  },
  text_free_position: {
    status: "none",
    what: "Editable x/y coordinates for a text line, so it can sit anywhere on the canvas.",
    editorFields: [],
    ref: "lib/studioClips/types.ts:296-302 (no position, scale or rotation is stored); audit.md section 5",
  },
  text_scale_rotation: {
    status: "none",
    what: "Resize or rotate one text line.",
    editorFields: [],
    ref: "lib/studioClips/types.ts:297-316; audit.md section 4",
  },
  text_preset: {
    status: "full",
    what: "Pick a text line's locked preset (its face, size range, colours, italic or not, box and slot).",
    editorFields: ["text[].presetId"],
    ref: "lib/studioClips/types.ts:310-311; lib/textPresets.ts:113",
  },
  text_timing: {
    status: "full",
    what: "Set when a text line starts and ends, in output seconds; an empty text list is allowed.",
    editorFields: ["text[].at", "text[].end"],
    ref: "lib/studioClips/types.ts:303-306",
  },
  text_follows_shot: {
    status: "none",
    what: "A text line anchored to its shot or word, so it moves when the shot is moved, trimmed or removed.",
    editorFields: [],
    ref: "components/studio/ClipBuilder.tsx:481-482 (move and remove commit only segments); audit.md section 3",
  },
  text_background_video_wide: {
    status: "full",
    what: "One text background for the whole video: none (clean), outline, dark, light or the brand accent; captions have their own box switch.",
    editorFields: ["style.textBox", "style.captions.box"],
    ref: "lib/studioClips/style.ts:40,115-117; lib/textPresets.ts:217",
  },
  text_background_per_line: {
    status: "none",
    what: "A background box on one text line while the other lines stay without one.",
    editorFields: [],
    ref: "lib/studioClips/types.ts:303-316 (EdlText has no box field); lib/textPresets.ts:217 (presetInStyle applies the video's box to every line); audit.md section 5",
  },
  font_video_wide: {
    status: "full",
    what: "One font for the whole video's text and captions, from the editor's font list.",
    editorFields: ["style.font"],
    ref: "lib/studioClips/style.ts:8,112",
  },
  font_per_line: {
    status: "none",
    what: "A different font on one text line.",
    editorFields: [],
    ref: "lib/studioClips/types.ts:303-316; lib/textPresets.ts:217; audit.md section 5",
  },
  text_look_per_purpose: {
    status: "none",
    what: "Setting the look of one kind of on-screen text field by field: a font, size, colour, case, background or animation that a brand names for its headlines, its labels, its calls to action or its end card. The editor has no field for any of these. A line's look can only be picked whole from the editor's locked presets (text_preset), and the end card's from its two looks (end_card_style).",
    editorFields: [],
    // Read at 1d1ef7f3 (2026-12-02), for Phase 3's typography by purpose; the file's other entries were read at ce233cce.
    ref: "lib/studioClips/types.ts:303 (a text line stores its words, timing, role, preset and slot, and no field of its look); lib/textPresets.ts:115 (the presets a line's look is picked from); lib/studioClips/types.ts:467 (the end card's look is one of two)",
  },
  look_as_seen: {
    status: "none",
    what: "Setting a cut's text, framing, treatment or colour from how the brand's own videos look, described in the words a look at their frames uses (bold, large, lower middle, close up, a warm film look). The editor's settings are its own fonts, presets, slots and adjustments, and nothing turns one of these descriptions into them. One exception: where a word of what was seen of the captions names one of the editor's own choices exactly (the box on or off; the top, middle or bottom; key words highlighted or not, in the answer's highlight colour where it holds one), that part can be carried into the caption setting's own place and set by its rule, on the conditions of lib/editingKnowledge/conflicts.ts carriedFrom.",
    editorFields: [],
    // Read at 85972294 (2026-12-06), for Phase 3's findings from what a look saw.
    ref: "lib/editingKnowledge/style.ts:377 (SEEN_LEAVES: the places that hold such a description); lib/editingKnowledge/personalize.ts:256 (RULE_PATHS: no rule reads one of them)",
  },
  as_told: {
    status: "none",
    what: "Setting a cut's speech, opening, structure or call to action from what was found in the brand's own videos: how much of each is speech and how fast it is said, what a video opens with, the roles of its parts in order, and how and when a call to action comes. The editor cuts the footage it is given and has no setting that takes any of these, so none of them changes a cut.",
    editorFields: [],
    // Read at e7dab353 (2026-12-06), for heard step 2b.
    ref: "lib/editingKnowledge/style.ts:455 (TOLD_LEAVES: the places that hold what was found); lib/editingKnowledge/personalize.ts:256 (RULE_PATHS: no rule reads one of them)",
  },
  brand_accent: {
    status: "full",
    what: "A brand colour for the call-to-action line and accent text boxes.",
    editorFields: ["style.accent"],
    ref: "lib/studioClips/style.ts:113-114",
  },
  end_card_style: {
    status: "partial",
    what: "The ending card (place, ask, website) over the last shot. A card in the look every new cut gets is drawn in the cut's own font, case and text edge, with the brand colour on the ask (the text colour instead when the cut's text background is a box).",
    editorFields: ["endCard.location", "endCard.cta", "endCard.site", "endCard.look"],
    // Read again at origin/main fad7dde2 (2026-12-01), after PR #439 gave the card a look.
    ref: "lib/studioClips/types.ts:467; lib/studioClips/endCardLook.ts:39; components/studio/remotion/ClipComposition.tsx:299-303",
    limits: "The card has words only. In the look every new cut gets (endCard.look \"style\", shown as Match the video) it takes the video's font, the captions' case, the text background as its edge and, on the ask, the brand colour (the text colour when the text background is a box; white when no valid brand colour is set); it cannot have a font of its own, apart from the video's. A card stored before the look existed, or set to Bold capitals, is drawn in Anton, upper case with a black outline, white unless a theme colours the ask. The Showroom theme's lockup ignores the look: it keeps its script face and never follows the video's font.",
  },

  // ---- Captions ----
  caption_style: {
    status: "full",
    what: "Pick the captions' style (classic, karaoke, highlight, boxed and the motion presets), apart from their words and timing.",
    editorFields: ["style.captions.preset", "style.captions.animation"],
    ref: "lib/studioClips/style.ts:50-66,119; lib/studioClips/types.ts:346",
  },
  caption_placement: {
    status: "full",
    what: "Captions at the top, middle, lower or bottom of the frame, in three sizes.",
    editorFields: ["style.captions.position", "style.captions.size"],
    ref: "lib/studioClips/style.ts:41-42,117",
  },
  caption_case: {
    status: "partial",
    what: "Captions in capitals or as spoken.",
    editorFields: ["style.captions.uppercase"],
    ref: "lib/studioClips/style.ts:117",
    limits: "Upper case on or off only; no lower or sentence case.",
  },
  caption_words_per_page: {
    status: "partial",
    what: "How many words a caption page holds.",
    editorFields: ["style.captions.preset"],
    ref: "lib/studioClips/style.ts:50-66 (maxWords per caption style)",
    limits: "Set by the caption style (3 to 7 words), not a number the person or SOCIA chooses.",
  },
  caption_word_highlight: {
    status: "partial",
    what: "Highlight words in the captions: the spoken word in the highlight colour (by caption style), or chosen key words (emphasis).",
    editorFields: ["style.captions.highlight", "style.captions.preset", "emphasis", "captionOverrides"],
    ref: "lib/studioClips/types.ts:379,391; lib/studioClips/style.ts:59,121; lib/studioClips/emphasis.ts:1-10; components/studio/remotion/ClipComposition.tsx:371,395-412; components/studio/remotion/CaptionMotion.tsx:156-170,248-256",
    limits: "One word a line at most. How that word stands out is set by the caption style, not chosen on its own: the plain styles colour it; Script key word sets it in the script face at 1.5x; Cinematic Serif grows it to a large italic (up to 2.1x); Punch Captions scales it up in the accent colour.",
  },
  caption_word_edit: {
    status: "none",
    what: "Correct or change the words of a caption.",
    editorFields: [],
    ref: "lib/studioClips/types.ts:346 (captions come from the transcript); components/studio/ClipBuilder.tsx:894-895",
  },

  // ---- Cutting and timing ----
  cut_trim_reorder: {
    status: "full",
    what: "Choose each shot's source range, trim it, remove it and change the order of shots.",
    editorFields: ["segments[].clipId", "segments[].in", "segments[].out", "segments[] order"],
    ref: "lib/studioClips/types.ts:201-205; lib/studioClips/tracks.ts:78,83 (trimCut, reorder)",
  },
  short_shot: {
    status: "none",
    what: "A shot shorter than 0.8 s (a burst of 0.2 to 0.5 s cuts).",
    editorFields: [],
    ref: "lib/studioClips/edl.ts:84,251 (save drops any shot under 0.8 s); audit.md section 9",
  },
  l_cut: {
    status: "full",
    what: "A shot's voice keeps playing over the start of the next shot (an L-cut).",
    editorFields: ["segments[].voiceTail"],
    ref: "lib/studioClips/types.ts:218-219",
  },
  broll_over_voice: {
    status: "partial",
    what: "Another clip's picture over a speaker's voice (B-roll, muted).",
    editorFields: ["broll[]"],
    ref: "lib/studioClips/types.ts:252,389; components/studio/remotion/ClipComposition.tsx:918",
    limits: "B-roll is placed by the talking-head themes and moved by the person; the editing model has no B-roll field and no manual add-B-roll control was found (audit.md section 4). B-roll is always muted.",
  },
  punch_in: {
    status: "full",
    what: "Punch-ins: the picture steps in closer at chosen moments inside one take.",
    editorFields: ["segments[].punches", "segments[].motion.punch"],
    ref: "lib/studioClips/types.ts:225,246",
  },
  speed_change: {
    status: "partial",
    what: "Slow motion or speed-up on a whole shot, 0.25x to 2x.",
    editorFields: ["segments[].motion.speed.rate"],
    ref: "lib/studioClips/types.ts:238-244; lib/studioClips/motion.ts:91-110; components/studio/ClipBuilder.tsx:506-513",
    limits: "The speed plays in preview and export, but Start here, End here and Split read the playhead's source second without the speed, so on a 2x shot they land at half the source distance and at 0.5x twice as far (audit.md section 3; read in code, not run).",
  },
  speed_ramp: {
    status: "verify",
    what: "A ramp into and out of a shot's speed change.",
    editorFields: ["segments[].motion.speed.rampSec"],
    ref: "lib/studioClips/motion.ts:91-110",
    limits: "Read in code, not run: one constant rate per shot with a ramp in and out (speedPieces), no free speed curve. The trim tools have speed_change's limit too (audit.md section 3).",
  },
  transitions: {
    status: "full",
    what: "How each shot comes in: cut, fade, zoom blur, whip, flash, tape, slide, light leak, paper tear, push in, motion blur.",
    editorFields: ["segments[].transition"],
    ref: "lib/studioClips/types.ts:213,258-277",
  },
  layer_order: {
    status: "none",
    what: "Change which visual layer sits in front (text behind a caption, a logo over text). The one choice that exists is where the graphic scenes go: over the picture, behind the person talking (scenesBehind, the person cut out in the browser) or as a split screen (scenesSplit). Every other layer keeps a fixed order.",
    editorFields: [],
    ref: "components/studio/remotion/ClipComposition.tsx:866-1047 (fixed draw order), 833 (scenes behind: cutouts); lib/studioClips/types.ts:395-397; components/studio/ClipBuilder.tsx:1348-1353 (the scenes panel's over / behind / split); audit.md section 4",
  },

  // ---- Audio ----
  music_volume: {
    status: "full",
    what: "The music's level, the clips' own level under it, and lowering the music while someone speaks.",
    editorFields: ["soundtrack.musicVolume", "soundtrack.originalVolume", "soundtrack.duck"],
    ref: "lib/music/taste.ts:5-8; lib/studioClips/types.ts:373",
  },
  action_sound: {
    status: "full",
    what: "A shot's own sound played up front over the music (the crunch, the sizzle).",
    editorFields: ["segments[].sound", "actionSound"],
    ref: "lib/studioClips/types.ts:215,371",
  },
  beat_sync: {
    status: "verify",
    what: "Move the joins between shots onto the music's beat.",
    editorFields: ["segments[].in", "segments[].out", "soundtrack"],
    ref: "lib/studioClips/beats.ts:82; components/studio/ClipBuilder.tsx:422",
    limits: "alignToBeats moves a join only when it is within half a beat and the move keeps the shot long enough and off a word; how many joins land on the beat in a real cut has not been measured.",
  },

  // ---- Colour ----
  color_grade: {
    status: "partial",
    what: "A colour grade or look on the picture (a theme grade, measured correction).",
    editorFields: ["theme", "finish", "lookAuto"],
    ref: "components/studio/remotion/ClipComposition.tsx:501-509; lib/studioClips/look.ts:38-46",
    limits: "The export draws the grade with WebGL; the preview drops it and shows a CSS approximation, so the person does not see the exported colour while editing (audit.md section 7).",
  },
} as const satisfies Record<string, Capability>;

export type CapabilityId = keyof typeof CAPABILITIES;
export const CAPABILITY_IDS = Object.keys(CAPABILITIES) as CapabilityId[];
export const isCapabilityId = (v: unknown): v is CapabilityId => typeof v === "string" && v in CAPABILITIES;

/**
 * Brief section 16's examples, each with the capability it names. Kept here
 * so the map is checked against them (capabilities.test.ts).
 */
export const BRIEF_16_EXAMPLES: { example: string; capability: CapabilityId }[] = [
  { example: "Text positioning requires editable text coordinates.", capability: "text_free_position" },
  { example: "Beat synchronization requires audio timing and clip timing controls.", capability: "beat_sync" },
  { example: "Speed ramps require supported playback speed operations.", capability: "speed_ramp" },
  { example: "Caption highlighting requires word-level caption styling.", capability: "caption_word_highlight" },
  { example: "Color grading requires supported visual adjustment operations.", capability: "color_grade" },
];

/** One capability a technique needs that the editor does not fully have. */
export type CapabilityGap = {
  id: string;
  status: CapabilityStatus | "unknown";
  /** Why it is listed, in a sentence a person or the editor can read. */
  reason: string;
  ref?: string;
  /** Which part of the technique needs it: "listed" or the style path ("typography.position"). */
  neededBy: string[];
};

export type Executability = {
  /** No needed capability is missing: the editor can carry the technique out, perhaps only in part. */
  executable: boolean;
  /** Every needed capability is fully supported. */
  fully: boolean;
  /** Not supported, or an id the map does not know. These block the technique. */
  missing: CapabilityGap[];
  /** Supported in part: the technique can be done, with these limits stated. */
  partial: CapabilityGap[];
  /** Code exists but is not checked: say so before relying on it. */
  verify: CapabilityGap[];
  /** Every capability considered, with what needed it. */
  needed: { id: string; neededBy: string[] }[];
};

/** The capability ids a style fragment's leaves need (STYLE_CAPABILITY), with the leaf paths. */
export function styleCapabilities(style: StyleSpec | null | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [section, leaves] of Object.entries(style ?? {})) {
    if (!leaves || typeof leaves !== "object") continue;
    for (const leaf of Object.keys(leaves)) {
      const path = `${section}.${leaf}`;
      const cap = STYLE_CAPABILITY[path];
      if (cap) out.set(cap, [...(out.get(cap) ?? []), path]);
    }
  }
  return out;
}

function gap(id: string, neededBy: string[]): CapabilityGap {
  if (!isCapabilityId(id)) {
    return { id, status: "unknown", reason: `"${id}" is not in the capability map, so SOCIA cannot say the editor can do it.`, neededBy };
  }
  const c: Capability = CAPABILITIES[id];
  const reason = c.status === "none" ? `Not supported: ${c.what}`
    : c.status === "partial" ? `Partly supported: ${c.what} ${c.limits ?? ""}`.trim()
    : c.status === "verify" ? `Not verified: ${c.what} ${c.limits ?? ""}`.trim()
    : c.what;
  return { id, status: c.status, reason, ref: c.ref, neededBy };
}

/**
 * Whether the editor can carry out a technique: the capabilities it lists and
 * those its style needs, sorted into missing (blocks it), partial and verify.
 * A technique with a missing capability must not be promised; one with partial
 * or verify capabilities is promised only with the limit stated.
 */
export function canExecute(t: { capabilities?: readonly string[] | null; style?: StyleSpec | null }): Executability {
  const needed = new Map<string, string[]>();
  for (const id of t.capabilities ?? []) needed.set(id, [...(needed.get(id) ?? []), "listed"]);
  for (const [id, paths] of styleCapabilities(t.style)) needed.set(id, [...(needed.get(id) ?? []), ...paths]);
  const missing: CapabilityGap[] = [];
  const partial: CapabilityGap[] = [];
  const verify: CapabilityGap[] = [];
  for (const [id, by] of needed) {
    const g = gap(id, by);
    if (g.status === "none" || g.status === "unknown") missing.push(g);
    else if (g.status === "partial") partial.push(g);
    else if (g.status === "verify") verify.push(g);
  }
  return {
    executable: missing.length === 0,
    fully: missing.length === 0 && partial.length === 0 && verify.length === 0,
    missing, partial, verify,
    needed: Array.from(needed, ([id, neededBy]) => ({ id, neededBy })),
  };
}

// ---------------------------------------------------------------------------
// Support levels (added 2026-12-07): how far the editor can carry a technique out, derived from this map
// ---------------------------------------------------------------------------

/**
 * Best first. `fully_executable`: every capability it needs is full. `partially_executable`: none is missing, some
 * are partial or not verified. `guidance_only`: it needs no editor capability (a judgement the model or a person
 * applies). `not_supported`: a capability it needs is missing from the editor.
 */
export const SUPPORT_LEVELS = ["fully_executable", "partially_executable", "guidance_only", "not_supported"] as const;
export type SupportLevel = (typeof SUPPORT_LEVELS)[number];

/** The level the capability map allows, from the capabilities a technique lists and its style needs. */
export function deriveSupport(t: { capabilities?: readonly string[] | null; style?: StyleSpec | null }): { level: SupportLevel; exec: Executability } {
  const exec = canExecute(t);
  const level: SupportLevel = !exec.needed.length ? "guidance_only" : !exec.executable ? "not_supported" : exec.fully ? "fully_executable" : "partially_executable";
  return { level, exec };
}

/** How much execution a level claims: fully 2, partially 1, guidance or not supported 0 (neither claims the editor does it). */
const claims = (l: SupportLevel) => (l === "fully_executable" ? 2 : l === "partially_executable" ? 1 : 0);

/** Why a stated level claims more than the map allows, or null when it does not. */
export function supportClaimIssue(t: { capabilities?: readonly string[] | null; style?: StyleSpec | null }, stated: SupportLevel): string | null {
  const { level, exec } = deriveSupport(t);
  if (claims(stated) <= claims(level)) return null;
  const gaps = [...exec.missing, ...exec.partial, ...exec.verify].map((g) => `${g.id} (${g.status})`);
  return `The stated support "${stated}" claims more than the capability map allows ("${level}"${gaps.length ? `: ${gaps.join(", ")}` : ""}).`;
}

/** One line of the editor capability mapping: a technique, its support level, and what it is missing. */
export type TechniqueSupport = {
  id: string; name: string; category: string;
  level: SupportLevel;
  /** The level the entry states, when it states one (never more than `level`). */
  stated?: SupportLevel;
  /** Capabilities the editor lacks for it (status none, or not in the map). */
  missing: { id: string; status: string; reason: string }[];
  /** Capabilities it has only in part, or that are not verified. */
  limited: { id: string; status: string; reason: string }[];
};

/**
 * Every technique with its derived support level and the capabilities it is missing or has only in part: the editor
 * capability mapping, and with the missing ones the implementation backlog. Sorted by id. Pure.
 */
export function techniqueSupport(techniques: readonly { id: string; name: string; category: string; capabilities?: readonly string[] | null; style?: StyleSpec | null; support?: { level: SupportLevel } | null }[]): TechniqueSupport[] {
  return [...techniques].sort((a, b) => a.id.localeCompare(b.id)).map((t) => {
    const { level, exec } = deriveSupport(t);
    const row = (g: CapabilityGap) => ({ id: g.id, status: g.status, reason: g.reason });
    return { id: t.id, name: t.name, category: t.category, level, ...(t.support ? { stated: t.support.level } : {}), missing: exec.missing.map(row), limited: [...exec.partial, ...exec.verify].map(row) };
  });
}

/** The implementation backlog: each missing capability with the techniques that need it, most needed first. */
export function capabilityBacklog(rows: readonly TechniqueSupport[]): { capability: string; neededBy: string[] }[] {
  const by = new Map<string, string[]>();
  for (const r of rows) for (const m of r.missing) by.set(m.id, [...(by.get(m.id) ?? []), r.id]);
  return Array.from(by, ([capability, neededBy]) => ({ capability, neededBy })).sort((a, b) => b.neededBy.length - a.neededBy.length || a.capability.localeCompare(b.capability));
}
