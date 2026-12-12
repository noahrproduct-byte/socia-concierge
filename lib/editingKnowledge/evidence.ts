// Evidence and confidence for all three editing knowledge libraries (brief
// section 13). Every entry says what kind of knowledge it is and how sure SOCIA
// is, in words, never as a bare number. Pure.
//
// A measured observation ("this video has eight cuts in its first five
// seconds") and an explanation of it ("the rapid cuts may hold attention") are
// different kinds and are stored as different kinds.

import { z } from "zod";
import { confidenceOf } from "@/lib/editPatterns/fromScan";

/** What kind of knowledge a statement is, with what each kind means. */
export const EVIDENCE_KINDS = {
  confirmed_preference: "The customer stated it or confirmed it for this brand.",
  measured: "SOCIA measured it directly in a video or in platform data (a cut time, a view count).",
  technical_fact: "A verified fact about a platform or SOCIA's editor (a limit, a supported operation).",
  professional_principle: "An established editing practice taught in SOCIA's curriculum; a guide, not a law.",
  research: "A finding from a cited study or documented research.",
  statistical_association: "Things seen together in measured data; it does not show that one causes the other.",
  inferred: "SOCIA's reading of a pattern from limited data, not confirmed by the customer or a measurement.",
  hypothesis: "A possible explanation or idea that nothing has tested yet.",
  missing: "The information is not available; nothing is assumed in its place.",
} as const;
export type EvidenceKind = keyof typeof EVIDENCE_KINDS;
export const EVIDENCE_KIND_IDS = Object.keys(EVIDENCE_KINDS) as [EvidenceKind, ...EvidenceKind[]];

/** How sure SOCIA is about an entry, with what each level means. No numeric scores. */
export const CONFIDENCE = {
  confirmed: "The customer stated or confirmed it. Only explicit, temporary or rejected preferences can be confirmed.",
  high: "For observations: seen in at least 5 videos from 3 accounts, 4 of them measured (lib/editPatterns/fromScan.ts). For curated knowledge: reviewed and backed by a technical fact or a cited source.",
  medium: "For observations: seen in at least 3 videos, 2 of them measured. For curated knowledge: an established principle without a measured source.",
  low: "Seen fewer times than medium needs, or from one source only.",
  unknown: "Not enough to say.",
} as const;
export type Confidence = keyof typeof CONFIDENCE;
export const CONFIDENCE_IDS = Object.keys(CONFIDENCE) as [Confidence, ...Confidence[]];

export const evidenceKind = z.enum(EVIDENCE_KIND_IDS);
export const confidence = z.enum(CONFIDENCE_IDS);

/** One piece of support: what kind it is, where it came from, and what it says. */
export const evidence = z.object({
  kind: evidenceKind,
  /** Who or what: "customer instruction", "niche scan", "Noah, product decision 2026-11-29". */
  source: z.string().trim().min(1).max(200),
  /** A link, a file path or an entry id, when there is one. */
  ref: z.string().trim().min(1).max(500).optional(),
  note: z.string().trim().min(1).max(500),
  /** ISO date-time the evidence was observed or stated. */
  observedAt: z.string().datetime({ offset: true }).optional(),
  // A published source (added 2026-12-07 for the research format, all optional): its title, publisher, address, the
  // section or heading read, and its publication or last-updated date as the page shows it. `note` is the principle it
  // supports.
  title: z.string().trim().min(1).max(300).optional(),
  publisher: z.string().trim().min(1).max(200).optional(),
  url: z.string().trim().url().max(1000).optional(),
  section: z.string().trim().min(1).max(300).optional(),
  date: z.string().trim().min(1).max(40).optional(),
}).strict();
export type Evidence = z.infer<typeof evidence>;

/**
 * Confidence of an observation from its count, by the same rule the pattern
 * library uses (lib/editPatterns/fromScan.ts confidenceOf). Zero videos is
 * unknown, not low.
 */
export function observedConfidence(videos: number, accounts: number, measured: number): Exclude<Confidence, "confirmed"> {
  if (videos <= 0) return "unknown";
  return confidenceOf(videos, accounts, measured);
}
