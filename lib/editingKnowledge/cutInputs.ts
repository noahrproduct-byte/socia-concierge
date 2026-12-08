// A live cut's retrieval request, filled from what the server truly knows for this cut (roadmap 6f; the source table
// is docs/editor/CREATIVE_DECISIONS.md section 20, the one explanation). Pure.
//
// Until this, a real cut sent retrieval no content format, platform, objective, chosen reference or technique
// category (docs/editing-knowledge/EVALUATIONS.md, "What a live cut's request leaves out"). Each field is filled here
// only from a source that is structured and known before the cut's model is asked, and the record names each filled
// field with its source (lib/creativeDecision/types.ts REQUEST_SOURCES). Used only by a cut the decision step makes
// (cut.ts requestFor, with CutKnowledgeArgs.sources); every other request is the object it was.
//
//   format        1. the kind of video the person chose for this cut (the brief's "Kind of video",
//                    lib/editingDna/cutKinds.ts chosenKind), where its key IS a content format's name in words
//                    (KIND_FORMAT: "talking head" is talking_head; any other kind, null);
//                 2. else the style a rule decided before the answer (decide.ts styleBeforeCut), where it maps to one
//                    format exactly (STYLE_FORMAT: "talking", Talking to camera, is talking_head; the others name no
//                    one format);
//                 3. else null. Never from the business type or niche (R9), never from the person's words, and never
//                    from the model's answer: the request is made before the answer.
//   platform,     the destination the cut is made for, set by the person or the plan (a plan post's platform and goal,
//   objective     an opportunity's, a destination chosen in the brief), else null. No cut path knows one today: the
//                 brief route, the opportunity route and the Studio project carry none. Never inferred from words.
//   referenceIds  the brand's reference row for the public Reel the person started "make a video like this" from
//                 (by its link, rebuilt from its code), when the brand holds one; else none. Nothing else.
//   techniqueCategories  always none. A category in the request both filters the techniques to it and selects every
//                 one in it (retrieve.ts), so a category the cut did not ask for would be a claim the request never
//                 made. No structural source asks for one: the plan's own footage rule (plan.ts SPEECH_CATEGORIES)
//                 already keeps speech categories off silent footage, and its caps do the selecting.

import type { RequestRecord, RequestSources } from "@/lib/creativeDecision/types";
import type { EditStyleId } from "@/lib/studioClips/profiles";
import { reelLink } from "./references/map";
import { FORMATS, type ContentFormat, type Platform } from "./style";

/** A kind of video whose key is a content format's own name in words ("talking head", "behind the scenes"). Exact only. */
export const KIND_FORMAT: Readonly<Record<string, ContentFormat>> = Object.fromEntries(FORMATS.map((f) => [f.replace(/_/g, " "), f]));

/**
 * The editing styles (lib/studioClips/profiles.ts EDIT_STYLES) that are one content format exactly. "Talking to camera"
 * is talking_head. "Product demo or how-to" is two formats (product_demo, educational); "Food and process", "Fast and
 * energetic" and "Calm and premium" are none of the ten: left out.
 */
export const STYLE_FORMAT: Readonly<Partial<Record<EditStyleId, ContentFormat>>> = { talking: "talking_head" };

/** What the server knows for this cut, before the model is asked. Every field optional; absent is unknown. */
export type CutSources = {
  /** The kind of video the person chose, as a key already matched against the kinds offered (cutKinds.ts chosenKind). */
  kind?: string | null;
  /** The style a rule decided before the answer (decide.ts styleBeforeCut): a control the person used, or footage measured as talk. */
  styleBefore?: EditStyleId | null;
  /** The destination the cut is made for, set by the person or the plan; none is known on any cut path today. */
  destination?: { platform?: Platform | null; objective?: string | null; from: Exclude<RequestSources["platform"], "none"> } | null;
  /** The Instagram short code of the Reel the person started "make a video like this" from. */
  startedReel?: string | null;
};

export type FilledInputs = {
  format: ContentFormat | null;
  platform: Platform | null;
  objective: string | null;
  referenceIds: string[] | null;
  techniqueCategories: null;
  sources: RequestSources;
};

/**
 * What a cut the decision step makes knows before the model is asked, as buildFromBrief and buildOpportunity give it
 * (and the decision runner, lib/studioClips/evals/decisions.ts stepRequest): the style a rule decided before the answer,
 * the kind of video the person chose and the public Reel they started from, where each exists. No cut path knows a
 * destination (a platform or an objective set by the person or a plan) today, so none is given. Pure.
 */
export function sourcesOf(styleBefore: EditStyleId | null, kind: string | null, startedReel: string | null | undefined): CutSources {
  return { ...(styleBefore ? { styleBefore } : {}), ...(kind ? { kind } : {}), ...(startedReel ? { startedReel } : {}) };
}

const CODE = /^[A-Za-z0-9_-]{5,40}$/;

/**
 * The request's fields for this cut, each with its source. `references`: the brand's reference rows as retrieval loads
 * them (only read for a started Reel); `brandId`: the cut's brand, so another brand's row is never chosen. Pure.
 */
export function filledInputs(s: CutSources, refs: { brandId: string | null; references?: readonly { id: string; contentUrl: string; workspaceId: string }[] | null } = { brandId: null }): FilledInputs {
  const kindFormat = s.kind && Object.hasOwn(KIND_FORMAT, s.kind) ? KIND_FORMAT[s.kind] : null;
  const styleFormat = s.styleBefore && Object.hasOwn(STYLE_FORMAT, s.styleBefore) ? STYLE_FORMAT[s.styleBefore] ?? null : null;
  const format = kindFormat ?? styleFormat;
  const dest = s.destination ?? null;
  const platform = dest?.platform ?? null;
  const objective = dest?.objective?.trim() ? dest.objective.trim() : null;
  const link = s.startedReel && CODE.test(s.startedReel) ? reelLink(s.startedReel) : null;
  const row = link && refs.brandId ? (refs.references ?? []).find((r) => r.contentUrl === link && r.workspaceId === refs.brandId) ?? null : null;
  return {
    format, platform, objective,
    referenceIds: row ? [row.id] : null,
    techniqueCategories: null,
    sources: {
      format: kindFormat ? "kind" : styleFormat ? "footage_style" : "none",
      platform: platform && dest ? dest.from : "none",
      objective: objective && dest ? dest.from : "none",
      references: row ? "started_reel" : "none",
      categories: "none",
    },
  };
}

/** Whether anything was filled: else the request and the record are exactly what they were. */
export const anyFilled = (f: FilledInputs | null | undefined): f is FilledInputs => !!f && (f.format !== null || f.platform !== null || f.objective !== null || !!f.referenceIds?.length);

/** The record's account of the filled request (ids, counts and sources; never the objective's words); null when nothing was filled. */
export function requestRecordOf(f: FilledInputs | null | undefined): RequestRecord | null {
  if (!anyFilled(f)) return null;
  return {
    format: { value: f.format, from: f.sources.format },
    platform: { value: f.platform, from: f.sources.platform },
    objective: { given: f.objective !== null, from: f.sources.objective },
    references: { count: f.referenceIds?.length ?? 0, from: f.sources.references },
    categories: { count: 0, from: f.sources.categories },
  };
}
