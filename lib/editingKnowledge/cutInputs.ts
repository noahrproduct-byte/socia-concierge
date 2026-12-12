// A live cut's retrieval request, filled from what the server truly knows for this cut (roadmap 6f; the source table
// is docs/editor/CREATIVE_DECISIONS.md section 20, the one explanation). Pure.
//
// Until this, a real cut sent retrieval no content format, platform, objective, chosen reference or technique
// category (docs/editing-knowledge/EVALUATIONS.md, "What a live cut's request leaves out"). Each field is filled here
// only from a source that is structured and known before the cut's model is asked, and the record names each filled
// field with its source (lib/creativeDecision/types.ts REQUEST_SOURCES). Used only by a cut the decision step makes
// (cut.ts requestFor, with CutKnowledgeArgs.sources); every other request is the object it was.
//
//   format        the kind of video the person chose for this cut (the brief's "Kind of video",
//                 lib/editingDna/cutKinds.ts chosenKind), where its key IS a content format's name in words
//                 (KIND_FORMAT: "talking head" is talking_head; any other kind, null); else null. Not from the
//                 footage: footage measured as talk (decide.ts styleBeforeCut) is not a person talking to camera (a
//                 voice-over over b-roll measures the same), and nothing the server holds before the model call
//                 establishes one (the clip card's `people` and `speech.present` say a person is in the clip and speech
//                 is heard, not that they speak to the lens; its `action` and `tags` are a model's words, which are not
//                 read here). Never from the business type or niche (R9), the person's words, or the model's answer:
//                 the request is made before the answer.
//                 Where the person chose no kind, the brand's own studied videos (Personal Editing DNA) may fill it,
//                 with the decision step on, the kinds setting on and the confirmed profile governing (cutKinds.ts
//                 dnaFormatFor): the kind a strict majority of the brand's kinded videos are, with at least
//                 DNA_MIN_VIDEOS of them, whose key is a content format's name (KIND_FORMAT, exact); "dna_confirmed"
//                 where that kind also has a preference of the brand's (a kind offered in the chooser), else
//                 "dna_dominant". One fixed footage rule (dnaFormat): a talking_head kind is not filled for footage
//                 with no speech in it. Where neither gives one, the clips' own cards may ("footage", footageFormat):
//                 with the decision step on for the account, the clip analysis that watches every clip before a cut
//                 also reads which content format each clip is (lib/studioClips/analysis.ts clipCard `format`, the
//                 model's reading, asked in that same call); a format a strict majority of the cut's clips are read
//                 as fills it, with the same talking_head rule. Nothing else about the footage fills a format, nor
//                 does a plan post's or a suggested post's own `format` (a plan post's is the media type, "Reel /
//                 carousel / static / story"; a suggested post has none).
//   platform,     the destination the cut is made for, set by the plan: a cut started from a plan post (the editor
//   objective     opened from the Planner, the brief route's `plan`) carries the post's platform and its purpose
//                 (destinationOfPlanPost). An opportunity carries neither, and the brief has no destination control, so
//                 every other cut has none. Never inferred from words.
//   referenceIds  the brand's reference row for the public Reel the person started "make a video like this" from
//                 (by its link, rebuilt from its code), when the brand holds one; then the brand's reference rows for
//                 the videos the person added on My editing style (lib/editingDna origin "selected_reference", by the
//                 link the row keeps), newest first, at most MY_STYLE_REFS of them. Both lend as a chosen reference
//                 (retrieve.ts lendChosen, chosenIds). A link the brand's reference library holds no row for adds
//                 nothing: SOCIA reads nothing from a My editing style reference itself. Nothing else.
//   techniqueCategories  always none. A category in the request both filters the techniques to it and selects every
//                 one in it (retrieve.ts), so a category the cut did not ask for would be a claim the request never
//                 made. No structural source asks for one: the plan's own footage rule (plan.ts SPEECH_CATEGORIES)
//                 already keeps speech categories off silent footage, and its caps do the selecting.

import type { RequestRecord, RequestSources } from "@/lib/creativeDecision/types";
import { reelLink } from "./references/map";
import { FORMATS, type ContentFormat, type Platform } from "./style";

/** A kind of video whose key is a content format's own name in words ("talking head", "behind the scenes"). Exact only. */
export const KIND_FORMAT: Readonly<Record<string, ContentFormat>> = Object.fromEntries(FORMATS.map((f) => [f.replace(/_/g, " "), f]));

/** What the server knows for this cut, before the model is asked. Every field optional; absent is unknown. */
export type CutSources = {
  /** The kind of video the person chose, as a key already matched against the kinds offered (cutKinds.ts chosenKind). */
  kind?: string | null;
  /** The destination the cut is made for, set by the plan (a plan post: destinationOfPlanPost); none on any other cut path. */
  destination?: { platform?: Platform | null; objective?: string | null; from: Exclude<RequestSources["platform"], "none"> } | null;
  /** The Instagram short code of the Reel the person started "make a video like this" from. */
  startedReel?: string | null;
  /** The format the brand's own studied videos give (dnaFormat), only where no kind was chosen. */
  dna?: DnaFormat | null;
  /** The format the cut's clips' cards are read as (footageFormat), only where neither a kind nor the brand's videos give one. */
  footage?: ContentFormat | null;
  /** The links of the videos the person added on My editing style (origin "selected_reference"), newest first. */
  myStyle?: readonly string[] | null;
};

/** The most of My editing style's references one cut's request names, after a started Reel. */
export const MY_STYLE_REFS = 3;

/**
 * The format the cut's clips are read as (each card's `format`, lib/studioClips/analysis.ts clipCard): the one a strict
 * majority of the clips have, counting a clip with no card or no format as none. Not talking_head where the footage
 * has no speech (`speech` false), as dnaFormat. Null otherwise. Pure.
 */
export function footageFormat(cards: readonly ({ format?: unknown } | null | undefined)[], speech: boolean | null): ContentFormat | null {
  const n = new Map<ContentFormat, number>();
  for (const c of cards) {
    const f = c?.format;
    if (typeof f === "string" && (FORMATS as readonly string[]).includes(f)) n.set(f as ContentFormat, (n.get(f as ContentFormat) ?? 0) + 1);
  }
  const top = [...n].find(([, k]) => k * 2 > cards.length)?.[0] ?? null;
  return top === "talking_head" && speech === false ? null : top;
}

/** A content format from the brand's own studied videos, with its source. */
export type DnaFormat = { format: ContentFormat; from: "dna_confirmed" | "dna_dominant" };

/** The fewest of the brand's kinded videos the dominant kind must be before it fills a cut's format. */
export const DNA_MIN_VIDEOS = 3;

/**
 * The format the brand's own studied videos give a cut with no kind chosen: the kind a strict majority of its kinded
 * videos are (`counts`: kind key to videos, lib/editingDna/kinds.ts kindsOf), at least DNA_MIN_VIDEOS of them, where the
 * key is a content format's name (KIND_FORMAT). Not talking_head where the footage has no speech (`speech` false). The
 * source says whether the kind also has a preference of the brand's (`confirmed`: the kinds the chooser offers). Pure.
 */
export function dnaFormat(a: { counts: ReadonlyMap<string, number>; confirmed: readonly string[]; speech: boolean | null }): DnaFormat | null {
  let total = 0;
  let top: [string, number] | null = null;
  for (const [k, n] of a.counts) {
    total += n;
    if (!top || n > top[1] || (n === top[1] && k < top[0])) top = [k, n];
  }
  if (!top || top[1] < DNA_MIN_VIDEOS || top[1] * 2 <= total || !Object.hasOwn(KIND_FORMAT, top[0])) return null;
  const format = KIND_FORMAT[top[0]];
  if (format === "talking_head" && a.speech === false) return null;
  return { format, from: a.confirmed.includes(top[0]) ? "dna_confirmed" : "dna_dominant" };
}

export type FilledInputs = {
  format: ContentFormat | null;
  platform: Platform | null;
  objective: string | null;
  referenceIds: string[] | null;
  /** The ids among referenceIds that are My editing style's references (never the started Reel's row). */
  myStyleIds?: string[];
  techniqueCategories: null;
  sources: RequestSources;
};

/**
 * What a cut the decision step makes knows before the model is asked, as buildFromBrief gives it (and the decision
 * runner, lib/studioClips/evals/decisions.ts stepRequest): the kind of video the person chose, the public Reel they
 * started from and the destination of the plan post it was started from, where each exists; a suggested post
 * (buildOpportunity) knows none of these. Pure.
 */
export function sourcesOf(kind: string | null, startedReel: string | null | undefined, destination?: CutSources["destination"], dna?: DnaFormat | null, more: { footage?: ContentFormat | null; myStyle?: readonly string[] | null } = {}): CutSources {
  return {
    ...(kind ? { kind } : {}), ...(startedReel ? { startedReel } : {}), ...(destination ? { destination } : {}), ...(dna && !kind ? { dna } : {}),
    ...(more.footage && !kind && !dna ? { footage: more.footage } : {}), ...(more.myStyle?.length ? { myStyle: more.myStyle } : {}),
  };
}

/** A plan's own platform names (lib/schema.ts weeklyPlan `platform`: "Where it goes: Instagram, Facebook, YouTube or TikTok"), exact after case and spacing. */
const PLAN_PLATFORM: Readonly<Record<string, Platform>> = { instagram: "instagram", facebook: "facebook", youtube: "youtube", tiktok: "tiktok" };

/**
 * A plan post's destination: its platform, where the plan names one of the four exactly, and its purpose ("which
 * strategy pillar or priority it serves", the plan's goal for the post) as the objective, at most 200 characters. Both
 * are the plan's own structured fields, written when the plan was made; nothing is read from the person's words. Null
 * where the post names neither. Pure.
 */
export function destinationOfPlanPost(post: { platform?: string | null; purpose?: string | null } | null | undefined): CutSources["destination"] {
  if (!post) return null;
  const key = (post.platform ?? "").toLowerCase().replace(/\s+/g, "");
  const platform = Object.hasOwn(PLAN_PLATFORM, key) ? PLAN_PLATFORM[key] : null;
  const objective = post.purpose?.replace(/\s+/g, " ").trim().slice(0, 200) || null;
  return platform || objective ? { platform, objective, from: "plan_post" } : null;
}

const CODE = /^[A-Za-z0-9_-]{5,40}$/;

/**
 * The request's fields for this cut, each with its source. `references`: the brand's reference rows as retrieval loads
 * them (only read for a started Reel); `brandId`: the cut's brand, so another brand's row is never chosen. Pure.
 */
export function filledInputs(s: CutSources, refs: { brandId: string | null; references?: readonly { id: string; contentUrl: string; workspaceId: string }[] | null } = { brandId: null }): FilledInputs {
  const chosen = s.kind && Object.hasOwn(KIND_FORMAT, s.kind) ? KIND_FORMAT[s.kind] : null;
  // The brand's studied videos only where no kind was chosen (a chosen kind that is no format fills nothing).
  const dna = !s.kind && s.dna && (FORMATS as readonly string[]).includes(s.dna.format) ? s.dna : null;
  // The clips' own cards only where neither the kind nor the brand's studied videos gave one.
  const seen = !s.kind && !dna && s.footage && (FORMATS as readonly string[]).includes(s.footage) ? s.footage : null;
  const format = chosen ?? dna?.format ?? seen;
  const dest = s.destination ?? null;
  const platform = dest?.platform ?? null;
  const objective = dest?.objective?.trim() ? dest.objective.trim() : null;
  const link = s.startedReel && CODE.test(s.startedReel) ? reelLink(s.startedReel) : null;
  const own = (refs.references ?? []).filter((r) => refs.brandId && r.workspaceId === refs.brandId);
  const row = link ? own.find((r) => r.contentUrl === link) ?? null : null;
  // My editing style's references, in the order given (newest first), each once, never the started Reel's row again.
  const mine: string[] = [];
  for (const l of s.myStyle ?? []) {
    if (mine.length >= MY_STYLE_REFS) break;
    const r = own.find((x) => x.contentUrl === l);
    if (r && r.id !== row?.id && !mine.includes(r.id)) mine.push(r.id);
  }
  const ids = [...(row ? [row.id] : []), ...mine];
  return {
    format, platform, objective,
    referenceIds: ids.length ? ids : null,
    ...(mine.length ? { myStyleIds: mine } : {}),
    techniqueCategories: null,
    sources: {
      format: chosen ? "kind" : dna ? dna.from : seen ? "footage" : "none",
      platform: platform && dest ? dest.from : "none",
      objective: objective && dest ? dest.from : "none",
      references: row && mine.length ? "started_reel_and_my_style" : row ? "started_reel" : mine.length ? "my_style" : "none",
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
