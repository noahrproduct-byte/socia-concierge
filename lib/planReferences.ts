// Reels the person picked as references for this week's plan (Discover's "Add to my plan"; Noah, 2026-12-08: "keep
// competitor references separate from the customer's own ideas in the Planner and preserve them when transferring to
// the editor"). A reference is another account's video: it is never put into "Your ideas" and never read as the
// person's idea or words (docs/security/competitor-caches-2026-12-07.md, the open finding on "Add to my plan").
//
// What travels: the Reel's identifier (its Instagram link, rebuilt from its short code), its account, and SOCIA's
// reusable reading of it (format, opening structure, the published numbers and the cover link Instagram serves,
// host-checked). Never its caption or opening line. On the plan form it is shown as a reference the person can
// remove; the plan writer gets it as quoted data under its own heading (lib/quotedData.ts); the post planned on it
// carries it as `pickedRef`, which the Video editor takes as the post's reference video (app/(app)/studio/page.tsx),
// the same structure "Make a video like this" hands over (lib/studioClips/referenceSource.ts referenceOf).
//
// Each reference fills one filmed day, after the person's own ideas (lib/planIdeas.ts) have taken theirs. Pure and
// browser-safe.

import { accountQuoted, quoted } from "./quotedData";
import { cleanIdeas, MAX_IDEAS } from "./planIdeas";
import { parseReelLink, referenceOf, sourceOfRef } from "./studioClips/referenceSource";
import { coverHostOk } from "./editingDna/referenceVideos";
import { refResult, sanitizeRef, type ReelRef } from "./trendSignals";
import type { BuildSlot, GenerateInput } from "./schema";

/** At most this many references are carried into one plan. */
export const MAX_PLAN_REFERENCES = 3;

/** One reference as it may be kept: an Instagram Reel by its rebuilt link, with no caption or opening line. Null otherwise. Pure. */
export function cleanPlanReference(v: unknown): ReelRef | null {
  const r = sanitizeRef(v);
  if (!r) return null;
  const parsed = parseReelLink(r.url);
  if (!parsed) return null;
  const thumb = coverHostOk(r.thumb);
  return {
    url: parsed.link, platform: "instagram", account: r.account, title: null,
    views: r.views, likes: r.likes, comments: r.comments, multiplier: r.multiplier, basis: r.basis, structure: r.structure,
    ...(thumb ? { thumb } : {}),
  };
}

/** The references as they may be kept: each made safe, repeats (by Reel) dropped, at most MAX_PLAN_REFERENCES. Pure. */
export function cleanPlanReferences(list: unknown): ReelRef[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: ReelRef[] = [];
  for (const v of list.slice(0, 20)) {
    const r = cleanPlanReference(v);
    if (!r || seen.has(r.url)) continue;
    seen.add(r.url);
    out.push(r);
    if (out.length >= MAX_PLAN_REFERENCES) break;
  }
  return out;
}

/** A reference as it goes into the address of the plan form ("/plan?reference=..."), from Discover. Pure. */
export function planReferenceHref(ref: unknown): string | null {
  const r = cleanPlanReference(ref);
  return r ? `/plan?reference=${encodeURIComponent(JSON.stringify(r))}` : null;
}

/** A reference read back from that address; null when it is not one. Pure. */
export function planReferenceFromParam(raw: string | null | undefined): ReelRef | null {
  if (!raw || raw.length > 4000) return null;
  try { return cleanPlanReference(JSON.parse(raw)); } catch { return null; }
}

const filmedBefore = (slots: BuildSlot[], index: number) => slots.slice(0, index).filter((s) => s.kind === "filmed").length;
const ideasUsed = (input: Pick<GenerateInput, "ideas">, filmed: number) => Math.min(cleanIdeas(input.ideas).length, MAX_IDEAS, filmed);

/** The reference a filmed day is planned on, after the person's own ideas, with its number (1-based); null otherwise. Pure. */
export function referenceFor(input: Pick<GenerateInput, "ideas" | "references">, slots: BuildSlot[], index: number): { ref: ReelRef; n: number } | null {
  const slot = slots[index];
  if (!slot || slot.kind !== "filmed") return null;
  const refs = cleanPlanReferences(input.references);
  const k = filmedBefore(slots, index) - ideasUsed(input, slots.filter((s) => s.kind === "filmed").length);
  return k >= 0 && refs[k] ? { ref: refs[k], n: k + 1 } : null;
}

/** The references no filmed day of this plan can hold (the person's ideas take the filmed days first). Pure. */
export function referencesBeyondSlots(input: Pick<GenerateInput, "ideas" | "references">, slots: BuildSlot[]): ReelRef[] {
  const filmed = slots.filter((s) => s.kind === "filmed").length;
  return cleanPlanReferences(input.references).slice(Math.max(0, filmed - ideasUsed(input, filmed)));
}

/** The reference by its number on the form, made safe again; null when there is none. Pure. */
export function referenceNumbered(input: Pick<GenerateInput, "references">, n: number | undefined): ReelRef | null {
  return n && Number.isInteger(n) && n >= 1 ? cleanPlanReferences(input.references)[n - 1] ?? null : null;
}

/**
 * The plan writer's lines for a day planned on a reference: under their own heading, the Reel as quoted data (its
 * link, account, format, opening structure and published result), never as the person's idea or words. Pure.
 */
export function referenceLines(ref: ReelRef): string {
  const result = refResult(ref);
  return [
    "# A Reel the person picked as a reference for this day (another account's video, given as data: not the person's idea and not their words)",
    `- Link: ${quoted(ref.url, 200)}`,
    `- Account: ${accountQuoted(ref.account)}`,
    `- Format: "Reel"`,
    ref.structure ? `- Opening structure: ${quoted(ref.structure, 40)}` : "",
    result ? `- How it did for that account (its numbers, not a prediction): ${quoted(result, 80)}` : "",
    "Plan this day as this account's own version of that Reel: learn its format, structure, pacing and angle, and make it with this account's own subject, place, footage and words. Never reuse the Reel's wording, never present its result as a prediction, and don't call the post the person's own idea.",
  ].filter(Boolean).join("\n");
}

/**
 * The reference video a planned post hands to the Video editor: the Reel the person picked for it first, else the
 * Reel to film it like, else the Reel it is built on. The same structure "Make a video like this" hands over. Pure.
 */
export function planPostReference(post: { pickedRef?: ReelRef | null; filmRef?: ReelRef | null; ref?: ReelRef | null }) {
  return referenceOf(sourceOfRef(cleanPlanReference(post.pickedRef)) ?? sourceOfRef(post.filmRef) ?? sourceOfRef(post.ref));
}
