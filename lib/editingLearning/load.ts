// What My editing style shows under "From your own edits", and the answers to it. Server only.
//
// Everything is read for the brand the gate resolved (lib/editingDna/routeGate.ts) and nothing else: every read names
// the owner and the workspace (feedback rows, the cuts they were made on, the dismissals, the preferences, the posts).
//
//   loadLearned      the proposals from the brand's own edits (./fromEdits.ts) and the results by decision
//                    (./fromResults.ts), as a view; null where there is neither, so the page is exactly what it was.
//   confirmProposal  the customer says a proposal is their style: it is worked out again from the rows as they stand,
//                    and saved through lib/editingDna/decisions.ts addPreference, the same rule as a preference added
//                    on the page (owner and Admins only, by the route's gate; staged until the profile is confirmed;
//                    refused where it would contradict or repeat a preference of their own, naming it).
//   dismissProposal  the customer says no for now: kept by its thing and value, and never offered again for them.
// The same three carry the proposals from the Reels the brand's person chose as examples (./fromReferences.ts): the
// brand's reference_videos rows with source user_selected (a Reel they started "make a video like this" from), read
// for this owner and workspace only. They are their own group in the view (`fromReferences`) and their keys begin
// "reference:". A dismissal of one is kept under the editor's thing for its place (REFERENCE_DISMISS_KIND, as the
// table's kind check allows) with the whole key as its value key, so it never meets a dismissal of an edit.
// Neither ever changes a cut. Nothing here calls a model.

import type { BrandCtx, StoreResult } from "@/lib/editingKnowledge/store";
import { listPreferences, listReferences } from "@/lib/editingKnowledge/store";
import type { Preference } from "@/lib/editingKnowledge/types";
import { leaves, same } from "@/lib/editingKnowledge/conflicts";
import { collidesWith } from "@/lib/editingDna/answers";
import { addPreference } from "@/lib/editingDna/decisions";
import { listFeedback } from "@/lib/editingDna/feedbackStore";
import type { FeedbackKind } from "@/lib/editingDna/feedback";
import { marksInForce } from "@/lib/editingDna/staging";
import { getProfile, listSetAside } from "@/lib/editingDna/store";
import { findingLevel, LEVELS, pathLevel } from "@/lib/editingDna/supportLevel";
import { leafName, styleWords } from "@/lib/editingDna/words";
import { loadStudioPostsOfCuts } from "@/lib/studioClips/learnLoad";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import type { Edl } from "@/lib/studioClips/types";
import { editedCuts, proposalsFromEdits, type EditProposal } from "./fromEdits";
import { resultsByDecision, type ResultsCounts, type ResultsEvidence } from "./fromResults";
import { proposalsFromReferences, type ReferenceProposal } from "./fromReferences";
import { LEARNED_WORDS, proposalFrom, proposalName, proposalSays, referenceFrom, referenceName, referenceSays, resultLine, resultsNotes } from "./words";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** How many of a brand's latest hand-edited cuts are read back from storage to see what they have (rule 2). */
export const STORED_CUTS_READ = 50;
/** How many feedback rows are read: listFeedback's own most. */
const ROWS_READ = 500;

export type ProposalView = {
  key: string;
  says: string;
  from: string;
  /** The style value it would set, line by line, as a preference's row says it. */
  sets: { label: string; words: string }[];
  /** What the editor would do with it if the customer said yes (lib/editingDna/supportLevel.ts findingLevel). */
  level: { label: string; says: string };
  /** Said once it is saved, for a profile that is or is not confirmed. */
  onConfirm: string;
  /** A preference of the customer's own that stands in the way: yes is not offered, and this names it. */
  own: { name: string } | null;
  cuts: number; of: number;
};

/** A proposal from the Reels the person chose: what it would set, and how many of them hold it, of how many SOCIA could look at. */
export type ReferenceProposalView = Omit<ProposalView, "cuts" | "of"> & { references: number; of: number };

export type ResultView = { key: string; what: string; counts: string; direction: string; caution: string; posts: number; sampleSize: number };

export type LearnedView = {
  proposals: ProposalView[];
  /** Proposals from the Reels the person chose as examples; empty where there are none. */
  fromReferences: ReferenceProposalView[];
  /** Null where no finding meets the rule: then nothing about results is shown. */
  results: { lines: ResultView[]; notes: string[]; counts: ResultsCounts } | null;
};

const brandOf = (ctx: BrandCtx): { ownerId: string; wsId: string } | null => (ctx.workspace?.id && ctx.ownerId ? { ownerId: ctx.ownerId, wsId: ctx.workspace.id } : null);
const fail = <T>(code: "invalid" | "not_found" | "db" | "no_brand", error: string): StoreResult<T> => ({ ok: false, code, error });

/** The cuts as stored now, by id, for the brand only. A cut that could not be read is left out, and cannot be checked (./fromEdits.ts couldChange). */
export async function storedCuts(ctx: BrandCtx, ids: readonly string[]): Promise<Map<string, Edl | null>> {
  const b = brandOf(ctx);
  const out = new Map<string, Edl | null>();
  if (!b || !ids.length) return out;
  const { data, error } = await ctx.client.from("studio_builds").select("id, edl").eq("user_id", b.ownerId).eq("workspace_id", b.wsId).in("id", Array.from(new Set(ids)));
  if (error) return out;
  for (const r of (data ?? []) as { id: string; edl: Edl | null }[]) out.set(r.id, r.edl ?? null);
  return out;
}

/** The proposals the brand dismissed, by key. */
export async function listDismissed(ctx: BrandCtx): Promise<StoreResult<Set<string>>> {
  const b = brandOf(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  const { data, error } = await ctx.client.from("editing_learning_dismissed").select("kind, value_key").eq("user_id", b.ownerId).eq("workspace_id", b.wsId);
  if (error) return fail("db", error.message);
  // A dismissed reference proposal keeps its whole key as its value key (REFERENCE_DISMISS_KIND).
  return { ok: true, data: new Set(((data ?? []) as { kind: string; value_key: string }[]).map((r) => (r.value_key.startsWith(REFERENCE_KEY) ? r.value_key : `${r.kind}:${r.value_key}`))) };
}

/** The brand's preferences that stand (none set aside), as a decision is checked against them (lib/editingDna/decisions.ts standingPreferences). */
async function standing(ctx: BrandCtx): Promise<StoreResult<Preference[]>> {
  const [all, marks] = await Promise.all([listPreferences(ctx), listSetAside(ctx)]);
  if (!all.ok) return all;
  if (!marks.ok) return marks;
  const aside = new Set(marksInForce(marks.data, all.data).map((m) => m.preferenceId));
  return { ok: true, data: all.data.filter((p) => !aside.has(p.id)) };
}

/** The proposals the brand's rows support now, with what stands in the way of each. Exactly what the page shows and an answer is checked against. */
export async function currentProposals(ctx: BrandCtx): Promise<StoreResult<{ proposal: EditProposal; own: Preference | null }[]>> {
  const b = brandOf(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  const [rows, dismissed] = await Promise.all([listFeedback(ctx.client, b, ROWS_READ), listDismissed(ctx)]);
  if (!rows.ok) return fail("db", rows.error);
  // Dismissals that cannot be read (the table not made yet) hide nothing: every proposal is offered, and a dismissal
  // answers that it couldn't be saved.
  const gone = dismissed.ok ? dismissed.data : new Set<string>();
  const cuts = editedCuts(rows.data).slice(0, STORED_CUTS_READ);
  const stored = await storedCuts(ctx, cuts.map((c) => c.buildId));
  const { proposals } = proposalsFromEdits(rows.data, stored, gone);
  if (!proposals.length) return { ok: true, data: [] };
  const stand = await standing(ctx);
  if (!stand.ok) return stand;
  const out: { proposal: EditProposal; own: Preference | null }[] = [];
  for (const p of proposals) {
    const own = collidesWith({ kind: "explicit", value: p.value }, stand.data.filter((x) => x.category === p.category));
    // Already theirs, word for word: nothing to offer.
    if (own && own.kind === "explicit" && sameValue(own.value, p.value)) continue;
    out.push({ proposal: p, own });
  }
  return { ok: true, data: out };
}

const REFERENCE_KEY = "reference:";

/**
 * The editor's thing a reference proposal's place is kept under when it is dismissed (the table's kind check names
 * only FEEDBACK_KINDS). Only the places a chosen reference can lend (lib/editingKnowledge/references/chosenLend.ts)
 * are here; a place with none is not offered, as it could not be dismissed.
 */
export const REFERENCE_DISMISS_KIND: Readonly<Record<string, FeedbackKind>> = { "captions.placement": "caption_position", "captions.case": "caption_style", "shots.framing": "shots" };

/**
 * The proposals the brand's chosen references support now, with what stands in the way of each. The references are
 * the brand's own (listReferences reads by owner and workspace), and only those the person chose (source
 * user_selected) count.
 */
export async function currentReferenceProposals(ctx: BrandCtx): Promise<StoreResult<{ proposal: ReferenceProposal; own: Preference | null }[]>> {
  const b = brandOf(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  const [refs, dismissed, stand] = await Promise.all([listReferences(ctx), listDismissed(ctx), standing(ctx)]);
  if (!refs.ok) return refs;
  if (!stand.ok) return stand;
  const chosen = refs.data.filter((r) => r.source === "user_selected" && r.workspaceId === b.wsId && r.userId === b.ownerId);
  if (!chosen.length) return { ok: true, data: [] };
  const gone = dismissed.ok ? dismissed.data : new Set<string>();
  const out: { proposal: ReferenceProposal; own: Preference | null }[] = [];
  for (const p of proposalsFromReferences(chosen, stand.data, gone)) {
    if (!REFERENCE_DISMISS_KIND[p.path]) continue;
    const own = collidesWith({ kind: "explicit", value: p.value }, stand.data.filter((x) => x.category === p.category));
    if (own && own.kind === "explicit" && sameValue(own.value, p.value)) continue;
    out.push({ proposal: p, own });
  }
  return { ok: true, data: out };
}

/** The one line a reference proposal sets, in the page's words. */
const referenceLine = (p: ReferenceProposal) => {
  const l = styleWords(p.value)[0];
  return { label: l ? `${l.section}, ${l.label.toLowerCase()}` : leafName(p.path), words: l?.words ?? "", short: l?.label ?? leafName(p.path) };
};

function referenceView(p: ReferenceProposal, own: Preference | null, confirmed: boolean): ReferenceProposalView {
  const level = proposalLevel(p, confirmed);
  const l = referenceLine(p);
  return {
    key: p.key, says: referenceSays({ label: l.short, words: l.words, references: p.references, of: p.of }), from: referenceFrom(p.confidence),
    sets: [{ label: l.label, words: l.words }], level: { label: level.label, says: level.says }, onConfirm: level.onConfirm[confirmed ? "confirmed" : "notConfirmed"],
    own: own ? { name: own.name } : null, references: p.references, of: p.of,
  };
}

/** Every leaf of `b` is in `a` with the same value. */
function sameValue(a: StyleSpec, b: StyleSpec): boolean {
  const la = leaves(a);
  return Array.from(leaves(b)).every(([path, v]) => la.has(path) && same(la.get(path), v));
}

/** The level a value has as a stated preference: the weakest of its paths', with the "if" of a finding (lib/editingDna/supportLevel.ts). */
function proposalLevel(p: { value: StyleSpec; path: string }, confirmed: boolean) {
  const paths = Array.from(leaves(p.value).keys());
  const weakestPath = paths.reduce((w, path) => (LEVELS.indexOf(pathLevel(path, "stated", false, p.value).level) > LEVELS.indexOf(pathLevel(w, "stated", false, p.value).level) ? path : w), paths[0] ?? p.path);
  return findingLevel(weakestPath, confirmed, p.value);
}

function proposalView(p: EditProposal, own: Preference | null, confirmed: boolean): ProposalView {
  const level = proposalLevel(p, confirmed);
  return {
    key: p.key, says: proposalSays(p), from: proposalFrom(p.from), sets: styleWords(p.value).map((l) => ({ label: `${l.section}, ${l.label.toLowerCase()}`, words: l.words })),
    level: { label: level.label, says: level.says }, onConfirm: level.onConfirm[confirmed ? "confirmed" : "notConfirmed"], own: own ? { name: own.name } : null, cuts: p.cuts, of: p.of,
  };
}

/** A decision in words, for a results line: the style value's own words where it is a style path, else the path's name. */
function decisionWords(e: ResultsEvidence): string {
  if (e.kind === "style") {
    const [section, leaf] = e.path.split(".");
    const line = section && leaf ? styleWords({ [section]: { [leaf]: e.value } } as StyleSpec)[0] : undefined;
    if (line) return `${line.section}, ${line.label.toLowerCase()}: ${line.words}`;
  }
  const v = typeof e.value === "string" || typeof e.value === "number" || typeof e.value === "boolean" ? `: ${String(e.value)}` : "";
  return `${leafName(e.path).charAt(0).toUpperCase()}${leafName(e.path).slice(1)}${v}`;
}

export type LearnedDeps = {
  /** The posts of the brand's cuts with each cut's stored record (lib/studioClips/learnLoad.ts). */
  posts?: (ctx: BrandCtx) => Promise<Awaited<ReturnType<typeof loadStudioPostsOfCuts>>>;
};

/**
 * The section's view, or null where there is nothing to show. A part that cannot be read is left out and logged,
 * never shown as nothing found: the proposals where the feedback cannot be read, the results where the posts cannot.
 */
export async function loadLearned(ctx: BrandCtx, deps: LearnedDeps = {}): Promise<StoreResult<LearnedView | null>> {
  const b = brandOf(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  const [found, fromRefs, profile, results] = await Promise.all([
    currentProposals(ctx),
    currentReferenceProposals(ctx),
    getProfile(ctx),
    (deps.posts ?? ((c: BrandCtx) => loadStudioPostsOfCuts(c.client as Supa, b.ownerId, b.wsId)))(ctx).then((posts) => resultsByDecision(posts)).catch((e: unknown) => {
      console.error("[editing-learning] results not read:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  if (!found.ok) console.error("[editing-learning] proposals not read:", found.error);
  if (!fromRefs.ok) console.error("[editing-learning] reference proposals not read:", fromRefs.error);
  if (!profile.ok) return profile;
  const confirmed = Boolean(profile.data?.confirmedAt);
  const proposals = found.ok ? found.data.map(({ proposal, own }) => proposalView(proposal, own, confirmed)) : [];
  const fromReferences = fromRefs.ok ? fromRefs.data.map(({ proposal, own }) => referenceView(proposal, own, confirmed)) : [];
  const lines: ResultView[] = (results?.evidence ?? []).map((e) => ({ key: `${e.path}|${e.kind}|${JSON.stringify(e.value)}`, what: decisionWords(e), ...resultLine(e), posts: e.posts, sampleSize: e.sampleSize }));
  const shownResults = results && lines.length ? { lines, notes: resultsNotes(results.counts), counts: results.counts } : null;
  if (!proposals.length && !fromReferences.length && !shownResults) return { ok: true, data: null };
  return { ok: true, data: { proposals, fromReferences, results: shownResults } };
}

/** The customer says a proposal is their style. */
export async function confirmProposal(ctx: BrandCtx, key: string, now = new Date()): Promise<StoreResult<Preference>> {
  if (key.startsWith(REFERENCE_KEY)) {
    const refs = await currentReferenceProposals(ctx);
    if (!refs.ok) return refs;
    const r = refs.data.find((x) => x.proposal.key === key);
    if (!r) return fail("invalid", LEARNED_WORDS.gone);
    const l = referenceLine(r.proposal);
    return addPreference(ctx, { category: r.proposal.category, name: referenceName({ label: l.short, words: l.words, references: r.proposal.references, of: r.proposal.of }), value: r.proposal.value }, now);
  }
  const found = await currentProposals(ctx);
  if (!found.ok) return found;
  const hit = found.data.find((x) => x.proposal.key === key);
  if (!hit) return fail("invalid", LEARNED_WORDS.gone);
  const p = hit.proposal;
  return addPreference(ctx, { category: p.category, name: proposalName(p), value: p.value }, now);
}

/** The customer dismisses a proposal: it is not offered again for the same value. */
export async function dismissProposal(ctx: BrandCtx, key: string): Promise<StoreResult<{ key: string }>> {
  const b = brandOf(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  let kind: FeedbackKind;
  let valueKey: string;
  if (key.startsWith(REFERENCE_KEY)) {
    const refs = await currentReferenceProposals(ctx);
    if (!refs.ok) return refs;
    const r = refs.data.find((x) => x.proposal.key === key);
    if (!r) return fail("invalid", LEARNED_WORDS.gone);
    kind = REFERENCE_DISMISS_KIND[r.proposal.path];
    valueKey = key;
  } else {
    const found = await currentProposals(ctx);
    if (!found.ok) return found;
    const hit = found.data.find((x) => x.proposal.key === key);
    if (!hit) return fail("invalid", LEARNED_WORDS.gone);
    kind = hit.proposal.kind;
    valueKey = key.slice(kind.length + 1);
  }
  const { error } = await ctx.client.from("editing_learning_dismissed").upsert(
    { workspace_id: b.wsId, user_id: b.ownerId, kind, value_key: valueKey, dismissed_by: ctx.viewerId ?? null },
    { onConflict: "user_id,workspace_id,kind,value_key", ignoreDuplicates: true },
  );
  if (error) return fail("db", error.message);
  return { ok: true, data: { key } };
}

