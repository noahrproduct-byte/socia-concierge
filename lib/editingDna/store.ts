// Data access for Personal Editing DNA (supabase/editing-dna.sql): a brand's
// profile row and its studied videos. Server only: both tables refuse every
// browser session, so `ctx.client` must be the service-role client, and the
// caller must already have checked who is asking (lib/context.ts
// resolveContext and can). Every read and write is filtered by the brand's
// owner AND workspace, so a caller can never reach another brand by naming an
// id. Nothing here calls a model or fetches a video.

import type { BrandCtx, StoreError, StoreResult } from "@/lib/editingKnowledge/store";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import { countedOnce, countedRead, sameFile, wasRead } from "./evidence";
import { kindName, patternsByKind, type PatternsByKind } from "./kindPatterns";
import { patternsOf, type BrandPatterns } from "./patterns";
import { wholeReading } from "./measure";
import {
  LISTING_NOTES, accessOf, addCost, costSum, analysisProgress, cost as costSchema, dnaVideoInput, isListingNote, samplingRecord,
  type AnalysisProgress, type Cost, type Measurements, type ProfileCost, type DnaProfile, type DnaVideo, type DnaVideoInput, type ProfileStatus, type SamplingRecord, type VideoOrigin,
} from "./types";

const fail = (code: StoreError["code"], error: string): StoreError => ({ ok: false, code, error });
const NO_BRAND = "No brand is active, so there is no editing profile to read or change.";

function brand(ctx: BrandCtx): { owner: string; ws: string } | null {
  return ctx.workspace?.id && ctx.ownerId ? { owner: ctx.ownerId, ws: ctx.workspace.id } : null;
}
// For the server log only (a route answers with its own fixed sentence). Reads fail through it as well as writes.
const dbError = (e: { message?: string } | null | undefined): StoreError => fail("db", `SOCIA couldn't read or save the editing profile: ${e?.message ?? "unknown error"}`);

const zodMessage = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.map((i) => (i.path.length ? `${i.path.map(String).join(".")}: ${i.message}` : i.message)).join("; ");
const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

// ---------------------------------------------------------------------------
// Reading every row of a brand
// ---------------------------------------------------------------------------

const PAGE = 500;
/** A brand with more rows than this is not read in part: the read fails and says so. */
export const MAX_BRAND_VIDEOS = 10_000;
export const TOO_MANY_VIDEOS = "This brand has more than 10,000 videos in its editing profile, which is more than SOCIA reads at once. Nothing was read in part.";
const EVIDENCE_COLS = "id, origin, fingerprint, excluded_at, created_at, analysis_status";

/**
 * Every row the brand has, whatever their number, or a failure: never the
 * first few hundred presented as all of them. Counting a file once, an
 * exclusion and a customer's mark all depend on seeing every row, so a partial
 * read would give a wrong answer without saying so. Read page by page in id
 * order, each page starting after the last id of the one before, until a page
 * comes back empty; a server that returns fewer rows per request than asked
 * only means more pages. `cols` must include id.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function everyRow(ctx: BrandCtx, b: { owner: string; ws: string }, cols: string, origin?: VideoOrigin): Promise<StoreResult<any[]>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = [];
  let after: string | null = null;
  for (;;) {
    let q = ctx.client.from("editing_dna_videos").select(cols).eq("user_id", b.owner).eq("workspace_id", b.ws);
    if (origin) q = q.eq("origin", origin);
    if (after) q = q.gt("id", after);
    const { data, error } = await q.order("id", { ascending: true }).limit(PAGE);
    if (error) return dbError(error);
    if (!data?.length) return { ok: true, data: rows };
    rows.push(...data);
    if (rows.length > MAX_BRAND_VIDEOS) return fail("db", TOO_MANY_VIDEOS);
    after = data[data.length - 1].id;
  }
}

// ---------------------------------------------------------------------------
// The profile
// ---------------------------------------------------------------------------

const PROFILE_COLS = "workspace_id, user_id, analysis_status, progress, analysis_started_at, analysis_finished_at, analysis_error, sampling, cost, confirmed_at, confirmed_by, legacy_read_at, version, created_at, updated_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toProfile = (r: any): DnaProfile => ({
  workspaceId: r.workspace_id, userId: r.user_id, analysisStatus: r.analysis_status, progress: r.progress ?? null,
  analysisStartedAt: iso(r.analysis_started_at), analysisFinishedAt: iso(r.analysis_finished_at), analysisError: r.analysis_error ?? null,
  sampling: r.sampling ?? {}, cost: r.cost ?? {}, confirmedAt: iso(r.confirmed_at), confirmedBy: r.confirmed_by ?? null,
  legacyReadAt: iso(r.legacy_read_at), version: r.version, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
});

/** The brand's profile, or null when it has none yet. */
export async function getProfile(ctx: BrandCtx): Promise<StoreResult<DnaProfile | null>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_profiles").select(PROFILE_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).maybeSingle();
  if (error) return dbError(error);
  return { ok: true, data: data ? toProfile(data) : null };
}

/** The brand's profile, created empty (idle, not confirmed) when it has none. */
export async function ensureProfile(ctx: BrandCtx): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const got = await getProfile(ctx);
  if (!got.ok) return got;
  if (got.data) return { ok: true, data: got.data };
  // Two requests can both find none: the second insert meets the first one's row and does nothing.
  const { error } = await ctx.client.from("editing_dna_profiles").upsert({ workspace_id: b.ws, user_id: b.owner }, { onConflict: "workspace_id", ignoreDuplicates: true });
  if (error) return dbError(error);
  const again = await getProfile(ctx);
  if (!again.ok) return again;
  return again.data ? { ok: true, data: again.data } : fail("db", "SOCIA couldn't create the editing profile.");
}

export type ProfilePatch = {
  analysisStatus?: ProfileStatus;
  progress?: AnalysisProgress | null;
  analysisStartedAt?: string | null;
  analysisFinishedAt?: string | null;
  analysisError?: string | null;
  sampling?: SamplingRecord;
  legacyReadAt?: string | null;
};

function profileRow(patch: ProfilePatch): { ok: true; row: Record<string, unknown> } | StoreError {
  const row: Record<string, unknown> = {};
  if (patch.analysisStatus !== undefined) row.analysis_status = patch.analysisStatus;
  if (patch.progress !== undefined) {
    if (patch.progress !== null) {
      const p = analysisProgress.safeParse(patch.progress);
      if (!p.success) return fail("invalid", zodMessage(p.error));
      row.progress = p.data;
    } else row.progress = null;
  }
  if (patch.analysisStartedAt !== undefined) row.analysis_started_at = patch.analysisStartedAt;
  if (patch.analysisFinishedAt !== undefined) row.analysis_finished_at = patch.analysisFinishedAt;
  if (patch.analysisError !== undefined) row.analysis_error = patch.analysisError ? patch.analysisError.slice(0, 500) : null;
  if (patch.sampling !== undefined) {
    const s = samplingRecord.safeParse(patch.sampling);
    if (!s.success) return fail("invalid", zodMessage(s.error));
    row.sampling = s.data;
  }
  if (patch.legacyReadAt !== undefined) row.legacy_read_at = patch.legacyReadAt;
  if (!Object.keys(row).length) return fail("invalid", "Nothing to change.");
  return { ok: true, row };
}

/** Changes the analysis side of a profile. Never the confirmation: confirmProfile and clearConfirmation do that. */
export async function updateProfile(ctx: BrandCtx, patch: ProfilePatch): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const built = profileRow(patch);
  if (!built.ok) return built;
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
  const { data, error } = await ctx.client.from("editing_dna_profiles").update(built.row).eq("user_id", b.owner).eq("workspace_id", b.ws).select(PROFILE_COLS).single();
  if (error || !data) return dbError(error);
  return { ok: true, data: toProfile(data) };
}

/**
 * The same change, written only if the profile is still at `version` (every
 * write counts the version up in the database). `data` is null when someone
 * else changed the profile first: nothing was written, and the caller decides
 * what that means. This is how one job takes a run and another finds it taken.
 * It may also write the profile's cost total, which no unconditional write
 * may: see below.
 */
export async function updateProfileAt(ctx: BrandCtx, version: number, patch: ProfilePatch & { cost?: ProfileCost }): Promise<StoreResult<DnaProfile | null>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { cost: total, ...rest } = patch;
  const row: Record<string, unknown> = {};
  if (Object.values(rest).some((v) => v !== undefined)) {
    const built = profileRow(rest);
    if (!built.ok) return built;
    Object.assign(row, built.row);
  }
  if (total !== undefined) {
    // The whole total, worked out by the caller from the profile at this very version: because the write lands only
    // on that version, it cannot overwrite a total someone else has since added to.
    const { runs, lastRun, ...kinds } = total;
    // A total is checked as a total (./types.ts costSum): it has no upper bound, so a brand whose readings add up
    // past what one reading may cost can still end a run.
    const k = costSum.safeParse(kinds);
    const l = costSum.safeParse(lastRun ?? {});
    if (!k.success) return fail("invalid", zodMessage(k.error));
    if (!l.success) return fail("invalid", zodMessage(l.error));
    if (runs !== undefined && !(Number.isInteger(runs) && runs >= 0 && runs <= 1_000_000_000)) return fail("invalid", "runs: The number of runs is a whole number from zero to a thousand million.");
    row.cost = { ...k.data, ...(runs !== undefined ? { runs } : {}), ...(lastRun !== undefined ? { lastRun: l.data } : {}) };
  }
  if (!Object.keys(row).length) return fail("invalid", "Nothing to change.");
  const { data, error } = await ctx.client.from("editing_dna_profiles").update(row)
    .eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", version).select(PROFILE_COLS).maybeSingle();
  if (error) return dbError(error);
  return { ok: true, data: data ? toProfile(data) : null };
}

/**
 * Adds one run's measured cost to the profile's running total, counts the run
 * and keeps it as `lastRun`. The adding happens in one statement in the
 * database (socia_dna_add_cost), with the row locked, so two runs that finish
 * together both count: the figures prices will be set from are never too low
 * because one write overwrote another.
 */
export async function addProfileCost(ctx: BrandCtx, run: Cost): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const parsed = costSchema.safeParse(run);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
  const { data, error } = await ctx.client.rpc("socia_dna_add_cost", { p_workspace: b.ws, p_owner: b.owner, p_run: parsed.data });
  if (error) return dbError(error);
  if (data == null) return fail("not_found", "This brand has no editing profile to add a cost to.");
  const after = await getProfile(ctx);
  if (!after.ok) return after;
  return after.data ? { ok: true, data: after.data } : fail("not_found", "This brand has no editing profile to add a cost to.");
}

export const NOTHING_TO_CONFIRM = "There is nothing to confirm yet: SOCIA has not read any of this brand's videos and no editing preference has been chosen for it.";
export const STILL_STUDYING = "SOCIA is still studying this brand's videos. The profile can be confirmed when it is ready for review.";

/**
 * The customer confirms the brand's profile; from the next cut the profile is
 * the source of the brand's personal preferences (./authority.ts). The person
 * is named: `ctx.viewerId`, the signed-in person the server acted for.
 *
 * Confirming hands the brand's cuts to Personal Editing DNA, so an empty
 * profile is never confirmed. There must be something in it, one of:
 *   - a video SOCIA actually read for this brand (its own or a reference the
 *     customer picked; read in full or in part) that still counts as evidence
 *     by the one counting rule (./evidence.ts countedRead): a file the customer
 *     excluded under any post is out under every post.
 *     A run that finished with no video read is not enough, whatever its status.
 *   - an editing preference the customer chose for the brand: active, stated by
 *     them (kind explicit) and not for one project only. An observation, an
 *     inference, a rejection or a one-project instruction is not "the profile".
 * Never while a run is queued or under way: that is checked again by the write
 * itself, so a run that starts between the look and the write is not confirmed.
 * A profile is not created here. Only the confirmation is written.
 */
export async function confirmProfile(ctx: BrandCtx, now = new Date()): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", "A profile is confirmed by a person; no one was named.");
  const got = await getProfile(ctx);
  if (!got.ok) return got;
  if (!got.data) return fail("not_found", NOTHING_TO_CONFIRM);
  if (got.data.analysisStatus === "queued" || got.data.analysisStatus === "running") return fail("invalid", STILL_STUDYING);
  // The customer's own chosen preference is looked for first: it needs no video, so a brand is not kept from
  // confirming on it by anything about its videos.
  // One the customer has set aside in My Editing Style is on its way out and is not what a profile is confirmed on.
  const chosen = await ctx.client.from("editing_preferences").select("id").eq("user_id", b.owner).eq("workspace_id", b.ws)
    .eq("status", "active").eq("kind", "explicit").is("project_id", null).limit(MAX_SET_ASIDE + 1);
  if (chosen.error) return dbError(chosen.error);
  const marks = chosen.data?.length ? await listSetAside(ctx) : null;
  if (marks && !marks.ok) return marks;
  const aside = new Set((marks?.data ?? []).map((m) => m.preferenceId));
  if (!(chosen.data ?? []).some((r: { id: string }) => !aside.has(r.id))) {
    const rows = await everyRow(ctx, b, EVIDENCE_COLS);
    if (!rows.ok) return rows;
    const read = countedRead(rows.data.map((r) => ({ id: r.id, origin: r.origin, fingerprint: r.fingerprint ?? null, excludedAt: iso(r.excluded_at), createdAt: iso(r.created_at)!, analysisStatus: r.analysis_status })));
    if (!read.length) return fail("invalid", NOTHING_TO_CONFIRM);
  }
  const { data, error } = await ctx.client.from("editing_dna_profiles")
    .update({ confirmed_at: now.toISOString(), confirmed_by: ctx.viewerId }).eq("user_id", b.owner).eq("workspace_id", b.ws)
    .neq("analysis_status", "queued").neq("analysis_status", "running").select(PROFILE_COLS).maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail("invalid", STILL_STUDYING);
  return { ok: true, data: toProfile(data) };
}

/** Takes the confirmation back: the brand's cuts are made as before Phase 3 again. Preferences are not touched. */
export async function clearConfirmation(ctx: BrandCtx): Promise<StoreResult<DnaProfile | null>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_profiles")
    .update({ confirmed_at: null, confirmed_by: null }).eq("user_id", b.owner).eq("workspace_id", b.ws).select(PROFILE_COLS).maybeSingle();
  if (error) return dbError(error);
  return { ok: true, data: data ? toProfile(data) : null };
}

// ---------------------------------------------------------------------------
// Studied videos
// ---------------------------------------------------------------------------

const VIDEO_COLS = "id, user_id, workspace_id, origin, platform, source_ref, fingerprint, permalink, published_at, label, access, availability, sample_reasons, metrics, metrics_at, performance, format, format_basis, analysis_status, analysis_version, analyzed_at, measurements, characteristics, observations, limitations, cost, excluded_at, excluded_by, is_synthetic, version, created_at, updated_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toVideo = (r: any): DnaVideo => ({
  id: r.id, userId: r.user_id, workspaceId: r.workspace_id, origin: r.origin, platform: r.platform ?? null, sourceRef: r.source_ref,
  fingerprint: r.fingerprint ?? null, permalink: r.permalink ?? null, publishedAt: iso(r.published_at), label: r.label ?? null,
  access: r.access, availability: r.availability, sampleReasons: r.sample_reasons ?? [], metrics: r.metrics ?? {}, metricsAt: iso(r.metrics_at),
  performance: r.performance, format: r.format ?? null, formatBasis: r.format_basis, analysisStatus: r.analysis_status,
  analysisVersion: r.analysis_version, analyzedAt: iso(r.analyzed_at), measurements: r.measurements ?? {}, characteristics: r.characteristics ?? {},
  observations: r.observations ?? [], limitations: r.limitations ?? [], cost: r.cost ?? {}, excludedAt: iso(r.excluded_at),
  excludedBy: r.excluded_by ?? null, isSynthetic: r.is_synthetic === true, version: r.version, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const videoRow = (v: any) => ({
  origin: v.origin, platform: v.platform, source_ref: v.sourceRef, fingerprint: v.fingerprint, permalink: v.permalink, published_at: v.publishedAt,
  label: v.label, access: accessOf(v.availability), availability: v.availability, sample_reasons: v.sampleReasons, metrics: v.metrics,
  metrics_at: v.metricsAt, performance: v.performance, format: v.format, format_basis: v.formatBasis, analysis_status: v.analysisStatus,
  analysis_version: v.analysisVersion, analyzed_at: v.analyzedAt, measurements: v.measurements, characteristics: v.characteristics,
  observations: v.observations, limitations: v.limitations, cost: v.cost, is_synthetic: v.isSynthetic,
});

export type SavedVideo = DnaVideo & {
  /** True when this call created the row. */
  created: boolean;
  /**
   * The brand's other rows that hold the same file, by id: in this video's
   * class (its own videos, or its references) and in the other one. Whoever
   * studies this row may reuse what was read from one of them instead of
   * paying to read the file again. Which row counts as evidence is not stored;
   * it is decided when the evidence is read (./evidence.ts countedOnce).
   */
  sameFile: { sameClass: string[]; otherClass: string[] };
};

/**
 * Saves one studied video: creates it, or updates the row the brand already
 * has for that origin and post. Every post keeps its own row, whatever file it
 * holds, so a save never refuses, redirects or rewrites another row.
 * Kept across saves: an exclusion the customer made, a kind the customer set,
 * their favourite and added marks, and a fingerprint already stored (a later
 * save that does not know the file never erases it).
 * Two saves of the same post arriving together are one row: the write is an
 * upsert on the brand, the origin and the post.
 */
export async function saveVideo(ctx: BrandCtx, input: DnaVideoInput): Promise<StoreResult<SavedVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const parsed = dnaVideoInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const v = parsed.data;
  const scope = () => ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  const found = await scope().eq("origin", v.origin).eq("source_ref", v.sourceRef).maybeSingle();
  if (found.error) return dbError(found.error);
  const fingerprint = v.fingerprint ?? found.data?.fingerprint ?? null;
  // What the customer marked on the row stays theirs: a kind they set, and their favourite and added marks. A save
  // carries what SOCIA knows about the post; it is not the customer speaking, so it neither sets nor clears these.
  const had = found.data ? toVideo(found.data) : null;
  const kind = had?.formatBasis === "customer" ? { format: had.format, formatBasis: "customer" as const } : v.formatBasis === "customer" ? null : { format: v.format, formatBasis: v.formatBasis };
  if (!kind) return fail("invalid", KIND_IS_THE_CUSTOMERS_TO_SET);
  const sampleReasons = Array.from(new Set([...(had?.sampleReasons.filter(isCustomerMark) ?? []), ...v.sampleReasons.filter((r) => !isCustomerMark(r) || had?.sampleReasons.includes(r))]));
  const { data, error } = await ctx.client.from("editing_dna_videos")
    .upsert({ ...videoRow({ ...v, ...kind, sampleReasons }), fingerprint, user_id: b.owner, workspace_id: b.ws }, { onConflict: "workspace_id,origin,source_ref" }).select(VIDEO_COLS).single();
  if (error || !data) return dbError(error);
  const saved = toVideo(data);
  let same = { sameClass: [] as string[], otherClass: [] as string[] };
  if (saved.fingerprint) {
    const others = await scope().eq("fingerprint", saved.fingerprint).limit(50);
    if (others.error) return dbError(others.error);
    same = sameFile(saved, (others.data ?? []).map(toVideo));
  }
  return { ok: true, data: { ...saved, created: !found.data, sameFile: same } };
}

// Returned only for a kind. A favourite or an "added by hand" mark handed to a save is not refused: it is left out, and the stored ones are kept.
export const KIND_IS_THE_CUSTOMERS_TO_SET = "A video's kind is marked as the customer's only by the customer (setVideoKind). A save of what SOCIA knows about a post cannot mark one.";
export const KIND_IS_THE_CUSTOMERS = "A video's kind is marked as the customer's only when the customer sets it. Listing a video for study never does.";
export const LISTING_HOLDS_NO_READING = "Listing a video for study holds only what is known before its file is opened. What is read from the file is saved by the analysis.";
export const SAME_ID_OTHER_PLATFORM = "This brand already has a video with this id from another platform, and its videos are told apart by that id. Nothing was changed.";
export const LISTING_BUSY = "This video was being changed at the same moment. Nothing was overwritten; list it again.";

/**
 * Lists a video for study without touching anything already read from it or
 * anything the customer marked on it.
 *
 * A listing holds only what is known before a file is opened: the post, its
 * link, date and label, whether there is a thumbnail, its numbers, its class,
 * why the sample took it and the kind SOCIA's read gives it. One that carries
 * anything read from a file (footage, sound or a transcript marked as had, a
 * fingerprint, an analysis status, a measurement, a characteristic, an
 * observation, a cost) is refused, so the new-row path and the old-row path
 * can never differ in what they let through.
 *
 * A new post gets a row.
 * It is inserted only if the post still has no row: when another writer made
 * the row in the meantime (the analyser, another run), that row is kept whole
 * and only refreshed as below. It is never replaced.
 *
 * A post the brand already has a row for keeps its analysis, its measurements,
 * its observations, what a reading said it could not measure, its cost, its
 * exclusion, its fingerprint and what SOCIA could reach of it. Refreshed: the
 * post's link, date and label (only when the listing brings one) and why the
 * sample took it. Its numbers, their date, its class against its platform's
 * usual and the listing's notes about the numbers (types.ts LISTING_NOTES) go
 * together: a listing that brings numbers replaces all four; one that brings
 * none replaces the class and the notes only on a row that holds no numbers,
 * and leaves a row that holds numbers with its numbers, its class and its
 * notes as they were.
 *
 * The customer's own marks are theirs and are read from the row, never from
 * the listing: a favourite or a video they added stays one (and only they can
 * end it), and a kind they set stays. Otherwise the kind is what this listing
 * says SOCIA's read gives the video now, so a kind an earlier read observed is
 * withdrawn when the read no longer names it. A listing cannot mark a kind as
 * the customer's: that is refused.
 *
 * The refresh is written only if the row is still the version that was read
 * (every write to a row counts its version up in the database). If the
 * customer or the analyser changed it in between, it is read again and the
 * refresh recomputed from what is there now, a few times, then given up with
 * nothing overwritten.
 */
export async function listVideoForStudy(ctx: BrandCtx, input: DnaVideoInput): Promise<StoreResult<SavedVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const parsed = dnaVideoInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const v = parsed.data;
  if (v.formatBasis === "customer") return fail("invalid", KIND_IS_THE_CUSTOMERS);
  const readFromFile = v.availability.footage || v.availability.audio || v.availability.transcript || v.fingerprint != null
    || v.analysisStatus !== "pending" || v.analysisVersion !== 0 || v.analyzedAt != null
    || Object.keys(v.measurements).length > 0 || Object.keys(v.characteristics).length > 0 || v.observations.length > 0 || Object.keys(v.cost).length > 0;
  if (readFromFile) return fail("invalid", LISTING_HOLDS_NO_READING);
  const fromSample = v.sampleReasons.filter((r) => !isCustomerMark(r));
  // The only limitations a listing writes are its own notes about the post's numbers (types.ts LISTING_NOTES), and
  // only on a row that holds no numbers once the listing is written: "not kept" is never said beside numbers.
  // The note about a class is not taken on trust: a class with no numbers behind it on the row always carries one,
  // and no class carries none. The note about numbers that came with no date is the one thing taken from the
  // listing, because only the listing knows numbers arrived and were dropped; it is still written only on a row
  // that ends up holding no numbers.
  const bringsNumbers = Object.keys(v.metrics).length > 0;
  const undated = v.limitations.includes(LISTING_NOTES.noNumbersDate);
  const ownNotes = bringsNumbers ? [] : undated ? [LISTING_NOTES.noNumbersDate] : v.performance !== "unknown" ? [LISTING_NOTES.classNumberNotKept] : [];
  const noSameFile = { sameClass: [] as string[], otherClass: [] as string[] };
  const find = () => ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("origin", v.origin).eq("source_ref", v.sourceRef).maybeSingle();

  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await find();
    if (found.error) return dbError(found.error);
    if (!found.data) {
      // Insert only if the post still has no row; a row made in the meantime is left as it is.
      const made = await ctx.client.from("editing_dna_videos")
        .upsert({ ...videoRow({ ...v, sampleReasons: fromSample, limitations: ownNotes }), user_id: b.owner, workspace_id: b.ws }, { onConflict: "workspace_id,origin,source_ref", ignoreDuplicates: true })
        .select(VIDEO_COLS).maybeSingle();
      if (made.error) return dbError(made.error);
      // Listing reads no file, so it reports no other holders of one; saveVideo does when the file is read.
      if (made.data) return { ok: true, data: { ...toVideo(made.data), created: true, sameFile: noSameFile } };
      continue;
    }
    const had = toVideo(found.data);
    // A brand's rows are told apart by the post's id. A row for this id that is a post on another platform is
    // another post: it is not refreshed with this one's details.
    if (had.platform !== v.platform) return fail("invalid", SAME_ID_OTHER_PLATFORM);
    const reasons = Array.from(new Set([...had.sampleReasons.filter(isCustomerMark), ...fromSample]));
    // A row that holds numbers the listing does not replace keeps them, and with them its class and what was said
    // about them: its class is never re-drawn from numbers that are not on the row beside numbers that are.
    const keepsOwnNumbers = !bringsNumbers && Object.keys(had.metrics).length > 0;
    const limitations = keepsOwnNumbers ? had.limitations : [...had.limitations.filter((n) => !isListingNote(n)), ...ownNotes];
    const patch: Record<string, unknown> = {
      permalink: v.permalink ?? had.permalink, published_at: v.publishedAt ?? had.publishedAt, label: v.label ?? had.label,
      sample_reasons: reasons, limitations,
      ...(keepsOwnNumbers ? {} : { performance: v.performance }),
      ...(bringsNumbers ? { metrics: v.metrics, metrics_at: v.metricsAt } : {}),
      ...(had.formatBasis === "customer" ? {} : { format: v.format, format_basis: v.formatBasis }),
    };
    const { data, error } = await ctx.client.from("editing_dna_videos").update(patch)
      .eq("id", had.id).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", had.version).select(VIDEO_COLS).maybeSingle();
    if (error) return dbError(error);
    if (data) return { ok: true, data: { ...toVideo(data), created: false, sameFile: noSameFile } };
  }
  return fail("db", LISTING_BUSY);
}

const isCustomerMark = (r: string): boolean => r === "customer_favorite" || r === "customer_added";

// ---------------------------------------------------------------------------
// What was read from a video's file
// ---------------------------------------------------------------------------

export const VIDEO_EXCLUDED = "The customer has taken this video out of their profile, so nothing read from it is kept.";
export const ROW_BUSY = "This video was being changed at the same moment. Nothing was overwritten; save the reading again.";

/** What reading a video's file found (lib/editingDna/readFile.ts), ready to keep. */
export type ReadingInput = {
  /** completed: everything the reader measures was measured. partial: the file was read, and some of it could not be. */
  status: "completed" | "partial";
  /** The file's content fingerprint. */
  fingerprint: string;
  /** What SOCIA really had of the file. */
  had: { footage: boolean; audio: boolean };
  measurements: Measurements;
  limitations: string[];
  /** What this reading cost, measured. It is added to what the row already holds. */
  cost: Cost;
  /** The version of the reader, so a later, better reader can tell which rows it has not seen. */
  analysisVersion: number;
  /** When the file was read. */
  at: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asInput = (v: DnaVideo): any => ({
  origin: v.origin, platform: v.platform, sourceRef: v.sourceRef, fingerprint: v.fingerprint, permalink: v.permalink, publishedAt: v.publishedAt, label: v.label,
  availability: v.availability, sampleReasons: v.sampleReasons, metrics: v.metrics, metricsAt: v.metricsAt, performance: v.performance, format: v.format,
  formatBasis: v.formatBasis, analysisStatus: v.analysisStatus, analysisVersion: v.analysisVersion, analyzedAt: v.analyzedAt, measurements: v.measurements,
  characteristics: v.characteristics, observations: v.observations, limitations: v.limitations, cost: v.cost, isSynthetic: v.isSynthetic,
});

/**
 * Keeps what was read from a video's file, on the row that video already has.
 * Written: the analysis status and version, when it was read, the fingerprint,
 * what SOCIA had of the file (footage, sound), the measurements, what the
 * reading could not measure (the listing's own notes about the post's numbers
 * are kept beside it), and the cost, which is added to the row's own. Nothing else is
 * touched: the customer's marks (favourite, added, excluded), the kind and who
 * named it, why the sample took it, the post's numbers, link, date and label,
 * and any characteristic or observation already on the row all stay, with
 * one exception: unless the row already holds this very file's fingerprint
 * (it holds another, or none), the characteristics and observations are
 * cleared, because they describe something this reading did not see.
 *
 * `completed` is accepted only for a whole reading (./measure.ts
 * wholeReading); more than 20 limitations in all are refused, not cut.
 *
 * Nothing is saved on a video the customer has taken out of their profile:
 * the save is refused with VIDEO_EXCLUDED, also when the exclusion lands
 * between this function's read and its write. What was read before the
 * exclusion stays as it was.
 *
 * The row as it would be after the write must pass the same schema as any
 * save, so a reading cannot leave a row claiming something it could not have
 * (a row holding heard observations, read again with no sound, is refused).
 * Written only if the row is still the version that was read; if it changed
 * in between it is read again, a few times, then given up with nothing
 * overwritten and no cost lost or counted twice.
 */
export async function saveReading(ctx: BrandCtx, id: string, reading: ReadingInput): Promise<StoreResult<SavedVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const runCost = costSchema.safeParse(reading.cost);
  if (!runCost.success) return fail("invalid", zodMessage(runCost.error));
  if (reading.had.footage !== true) return fail("invalid", "A reading is of a file SOCIA had the picture of. A file it could not read is recorded as a failure, not as a reading.");
  if (reading.status === "completed" && !wholeReading(reading.measurements)) return fail("invalid", "A reading is completed only when it holds the cuts and shot lengths to the end of the file and, unless the file has no sound, the share of silence. Anything less is partial.");
  const scope = () => ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await scope().eq("id", id).maybeSingle();
    if (found.error) return dbError(found.error);
    if (!found.data) return fail("not_found", "That video is not in this brand's editing profile.");
    const had = toVideo(found.data);
    // Checked on the row as it is read for this very write: an exclusion that lands a moment before the write
    // changes the row's version, the write misses, the row is read again, and the exclusion is seen here.
    if (had.excludedAt) return fail("invalid", VIDEO_EXCLUDED);
    // Not the file this reading saw (another fingerprint, or none on record): what was described before was
    // described of something this reading cannot vouch for, so it goes.
    const otherFile = had.fingerprint !== reading.fingerprint;
    const parsed = dnaVideoInput.safeParse({
      ...asInput(had),
      ...(otherFile ? { characteristics: {}, observations: [] } : {}),
      analysisStatus: reading.status, analysisVersion: reading.analysisVersion, analyzedAt: reading.at, fingerprint: reading.fingerprint,
      availability: { ...had.availability, footage: reading.had.footage, audio: reading.had.audio },
      measurements: reading.measurements, cost: addCost(had.cost, runCost.data),
      // What the listing said about the post's numbers stays; what an earlier reading said is replaced by this one.
      limitations: Array.from(new Set([...had.limitations.filter(isListingNote), ...reading.limitations])),
    });
    if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
    const v = parsed.data;
    const { data, error } = await ctx.client.from("editing_dna_videos")
      .update({
        analysis_status: v.analysisStatus, analysis_version: v.analysisVersion, analyzed_at: v.analyzedAt, fingerprint: v.fingerprint,
        availability: v.availability, access: accessOf(v.availability), measurements: v.measurements, limitations: v.limitations, cost: v.cost,
        ...(otherFile ? { characteristics: v.characteristics, observations: v.observations } : {}),
      })
      .eq("id", had.id).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", had.version).select(VIDEO_COLS).maybeSingle();
    if (error) return dbError(error);
    if (!data) continue;
    const saved = toVideo(data);
    const others = await scope().eq("fingerprint", saved.fingerprint!).limit(50);
    if (others.error) return dbError(others.error);
    return { ok: true, data: { ...saved, created: false, sameFile: sameFile(saved, (others.data ?? []).map(toVideo)) } };
  }
  return fail("db", ROW_BUSY);
}

/**
 * Records that a video's file could not be read. `unavailable`: there is no
 * file SOCIA may fetch. `failed`: there was one and reading it went wrong.
 * A row that was already read keeps its reading: a later failure does not
 * erase what an earlier read found, and `kept` says so; only the measured
 * cost of the failed try is added. Otherwise
 * only the status and the reason are written (the reason replaces what an
 * earlier failure said; the listing's notes about the post's numbers stay),
 * plus any measured cost of the try.
 */
export async function saveReadFailure(ctx: BrandCtx, id: string, failure: { status: "failed" | "unavailable"; reason: string; cost?: Cost }): Promise<StoreResult<DnaVideo & { kept: boolean }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const reason = failure.reason.trim().slice(0, 300);
  if (!reason) return fail("invalid", "A reading that failed says why.");
  const runCost = costSchema.safeParse(failure.cost ?? {});
  if (!runCost.success) return fail("invalid", zodMessage(runCost.error));
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("id", id).maybeSingle();
    if (found.error) return dbError(found.error);
    if (!found.data) return fail("not_found", "That video is not in this brand's editing profile.");
    const had = toVideo(found.data);
    if (had.excludedAt) return fail("invalid", VIDEO_EXCLUDED);
    if (wasRead(had)) {
      // The reading stays as it is. What the failed try cost is still counted.
      if (!Object.keys(runCost.data).length) return { ok: true, data: { ...had, kept: true } };
      const counted = await ctx.client.from("editing_dna_videos").update({ cost: addCost(had.cost, runCost.data) })
        .eq("id", had.id).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", had.version).select(VIDEO_COLS).maybeSingle();
      if (counted.error) return dbError(counted.error);
      if (counted.data) return { ok: true, data: { ...toVideo(counted.data), kept: true } };
      continue;
    }
    const { data, error } = await ctx.client.from("editing_dna_videos")
      .update({ analysis_status: failure.status, limitations: [...had.limitations.filter(isListingNote), reason], cost: addCost(had.cost, runCost.data) })
      .eq("id", had.id).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", had.version).select(VIDEO_COLS).maybeSingle();
    if (error) return dbError(error);
    if (data) return { ok: true, data: { ...toVideo(data), kept: false } };
  }
  return fail("db", ROW_BUSY);
}

/**
 * Puts a video that could not be read back in line, so the next run tries it
 * again: its status becomes pending and the reason for the failure is dropped
 * (the listing's notes about the post's numbers stay). Only a row whose read
 * failed or whose file was unavailable; a row that was read stays read, and
 * `requeued` says which happened. Written on the version that was read.
 */
export async function requeueVideo(ctx: BrandCtx, id: string): Promise<StoreResult<DnaVideo & { requeued: boolean }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("id", id).maybeSingle();
    if (found.error) return dbError(found.error);
    if (!found.data) return fail("not_found", "That video is not in this brand's editing profile.");
    const had = toVideo(found.data);
    if (had.analysisStatus !== "failed" && had.analysisStatus !== "unavailable") return { ok: true, data: { ...had, requeued: false } };
    const { data, error } = await ctx.client.from("editing_dna_videos")
      .update({ analysis_status: "pending", limitations: had.limitations.filter(isListingNote) })
      .eq("id", had.id).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", had.version).select(VIDEO_COLS).maybeSingle();
    if (error) return dbError(error);
    if (data) return { ok: true, data: { ...toVideo(data), requeued: true } };
  }
  return fail("db", ROW_BUSY);
}

export type VideoFilter = { origin?: VideoOrigin };

/**
 * Every row the brand has, newest post first, exactly as stored: every post,
 * excluded ones included, and all of them (everyRow above), or a failure. For
 * screens and for planning the next sample. To count evidence use
 * `evidenceVideos`, which counts each file once.
 */
const KIND_COLS = "id, origin, fingerprint, excluded_at, created_at, analysis_status, published_at, format, format_basis";
/** What grouping a brand's videos by kind needs of a row (./kinds.ts kindsOf), and nothing else. */
export type KindRow = Pick<DnaVideo, "id" | "origin" | "fingerprint" | "excludedAt" | "createdAt" | "analysisStatus" | "publishedAt" | "format" | "formatBasis" | "measurements">;

/**
 * Every row of the brand with only the columns its kinds are worked out from: no measurements, observations or
 * metrics are fetched (`measurements` is empty on each row; the grouping does not look at it). For the brief's
 * chooser (./cutKinds.ts), which is read each time the panel loads.
 */
export async function listKindRows(ctx: BrandCtx): Promise<StoreResult<KindRow[]>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const rows = await everyRow(ctx, b, KIND_COLS);
  if (!rows.ok) return rows;
  return { ok: true, data: rows.data.map((r) => ({ id: r.id, origin: r.origin, fingerprint: r.fingerprint ?? null, excludedAt: iso(r.excluded_at), createdAt: iso(r.created_at)!, analysisStatus: r.analysis_status, publishedAt: iso(r.published_at), format: r.format ?? null, formatBasis: r.format_basis, measurements: {} })) };
}

export async function listVideos(ctx: BrandCtx, filter: VideoFilter = {}): Promise<StoreResult<DnaVideo[]>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const rows = await everyRow(ctx, b, VIDEO_COLS, filter.origin);
  if (!rows.ok) return rows;
  const at = (v: string | null) => (v ? Date.parse(v) : Number.NEGATIVE_INFINITY);
  // Newest post first, posts with no date last, then newest stored; the id settles a tie, so the order never varies.
  const videos = rows.data.map(toVideo).sort((x, y) => at(y.publishedAt) - at(x.publishedAt) || at(y.createdAt) - at(x.createdAt) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return { ok: true, data: videos };
}

/**
 * The brand's videos that count as evidence: each file once, and none the
 * customer excluded (./evidence.ts). The whole brand is read first, so a file
 * excluded under one post is out under every post, whatever `origin` is asked for.
 */
export async function evidenceVideos(ctx: BrandCtx, filter: VideoFilter = {}): Promise<StoreResult<DnaVideo[]>> {
  const all = await listVideos(ctx);
  if (!all.ok) return all;
  const counted = countedOnce(all.data);
  return { ok: true, data: filter.origin ? counted.filter((v) => v.origin === filter.origin) : counted };
}

/**
 * What the brand's own videos have in common, worked out from its rows as they stand at this moment
 * (./patterns.ts). Nothing is stored: the counts are always those of the videos now in the profile.
 */
export async function brandPatterns(ctx: BrandCtx): Promise<StoreResult<BrandPatterns>> {
  const all = await listVideos(ctx);
  if (!all.ok) return all;
  return { ok: true, data: patternsOf(all.data) };
}

/**
 * The same, for the brand as a whole and for each kind of video its rows name (./kindPatterns.ts), from the rows
 * as they stand at this moment. Nothing is stored and no video's kind is changed.
 */
export async function brandPatternsByKind(ctx: BrandCtx): Promise<StoreResult<PatternsByKind>> {
  const all = await listVideos(ctx);
  if (!all.ok) return all;
  return { ok: true, data: patternsByKind(all.data) };
}

export async function getVideo(ctx: BrandCtx, id: string): Promise<StoreResult<DnaVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: toVideo(data) } : fail("not_found", "That video is not in this brand's editing profile.");
}

/**
 * The customer takes a video out of their profile's evidence, or puts it back.
 * The row and what SOCIA read stay, so it is not studied again; it is only no
 * longer counted. The person is named.
 */
export async function setVideoExcluded(ctx: BrandCtx, id: string, excluded: boolean, now = new Date()): Promise<StoreResult<DnaVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (excluded && !ctx.viewerId) return fail("invalid", "A video is excluded by a person; no one was named.");
  // Only a row that is not already that way is written, so taking a video out twice keeps who took it out first
  // and when, and putting back a video that is in changes nothing.
  const write = ctx.client.from("editing_dna_videos")
    .update(excluded ? { excluded_at: now.toISOString(), excluded_by: ctx.viewerId } : { excluded_at: null, excluded_by: null })
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws);
  const { data, error } = await (excluded ? write.is("excluded_at", null) : write.not("excluded_at", "is", null)).select(VIDEO_COLS).maybeSingle();
  if (error) return dbError(error);
  if (data) return { ok: true, data: toVideo(data) };
  const as = await ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).maybeSingle();
  if (as.error) return dbError(as.error);
  return as.data ? { ok: true, data: toVideo(as.data) } : fail("not_found", "That video is not in this brand's editing profile.");
}

const NOT_THIS_BRANDS = "That video is not in this brand's editing profile.";
export const NO_PERSON = "This is the customer's own mark, made by a person; no one was named.";
export const KIND_NAME = "A kind of video needs a name you can see, of 1 to 80 characters.";
/**
 * A kind's name as it is kept: the customer's own word, in the form the patterns group by (./kindPatterns.ts kindName:
 * one way of writing each accent, the ends trimmed, runs of spaces made one), with control characters taken as spaces.
 * Nothing else is changed: a joiner inside an emoji or inside a word is part of the word and stays.
 */
export const kindNameOf = (name: string): string => kindName(name.replace(/\p{Cc}+/gu, " "));
/**
 * Whether a name can be told from the absence of one: it shows something (at least one character that is not white
 * space, not a control character and not one drawn as nothing: Unicode's default-ignorable characters and the blank
 * braille pattern) and is 1 to 80 characters long, counted as the database counts them (code points).
 */
export const kindNameOk = (kind: string): boolean => {
  const length = Array.from(kind).length;
  return length >= 1 && length <= 80 && kind.replace(/[\p{White_Space}\p{Cc}\p{Default_Ignorable_Code_Point}\u2800]/gu, "").length > 0;
};

/**
 * The customer says what kind of video this one is, or takes their word back. This is the only write that marks a
 * kind as the customer's (format_basis "customer"). Taking it back leaves the video with no kind until the
 * customer or a new read of the account gives it one; it does not bring back an earlier suggestion. (Where the
 * same file sits under another post that has a kind, the patterns by kind still group the file under that one:
 * ./kindPatterns.ts.) The row is written whether or not the name differs from the one it had.
 */
export async function setVideoKind(ctx: BrandCtx, id: string, name: string | null): Promise<StoreResult<DnaVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", NO_PERSON);
  const kind = typeof name === "string" ? kindNameOf(name) : null;
  if (name !== null && (typeof name !== "string" || !kindNameOk(kind!))) return fail("invalid", KIND_NAME);
  const { data, error } = await ctx.client.from("editing_dna_videos")
    .update(kind ? { format: kind, format_basis: "customer" } : { format: null, format_basis: "unknown" })
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).select(VIDEO_COLS).maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: toVideo(data) } : fail("not_found", NOT_THIS_BRANDS);
}

/**
 * The customer marks a video as one of their favourites, or unmarks it. The next sample takes favourites first
 * (./sampling.ts), with limits it states itself: when there are more favourites than one study holds the newest are
 * taken; a favourite whose file SOCIA may not read, or that the customer took out, is not taken; and only a favourite
 * on a video of the connected account is counted (./samplePlan.ts). It says nothing about how the video did. Written on the version that was read, so a mark set
 * while something else changes the row is neither lost nor undoes that change.
 */
export async function setVideoFavorite(ctx: BrandCtx, id: string, favorite: boolean): Promise<StoreResult<DnaVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", NO_PERSON);
  for (let attempt = 0; attempt < 4; attempt++) {
    const found = await ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("id", id).maybeSingle();
    if (found.error) return dbError(found.error);
    if (!found.data) return fail("not_found", NOT_THIS_BRANDS);
    const had = toVideo(found.data);
    const others = had.sampleReasons.filter((r) => r !== "customer_favorite");
    const reasons = favorite ? [...others, "customer_favorite" as const] : others;
    if (reasons.length === had.sampleReasons.length) return { ok: true, data: had };
    const { data, error } = await ctx.client.from("editing_dna_videos").update({ sample_reasons: reasons })
      .eq("id", had.id).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("version", had.version).select(VIDEO_COLS).maybeSingle();
    if (error) return dbError(error);
    if (data) return { ok: true, data: toVideo(data) };
  }
  return fail("db", ROW_BUSY);
}

/** Removes a studied video and everything SOCIA read from it. */
export async function removeVideo(ctx: BrandCtx, id: string): Promise<StoreResult<{ id: string }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_videos").delete().eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).select("id").maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: { id: data.id } } : fail("not_found", "That video is not in this brand's editing profile.");
}

// ---------------------------------------------------------------------------
// Preferences set aside in My Editing Style (supabase/editing-dna-staging.sql)
// ---------------------------------------------------------------------------
// A mark says a preference of the brand is set aside. It changes nothing about
// the preference: a cut leaves a set-aside preference unread only while the
// confirmed profile governs that cut (./staging.ts, ./cutAuthority.ts). So a
// mark made before the profile is confirmed is staged, and one made after
// takes effect on the next cut.

export type SetAsideMark = {
  preferenceId: string;
  /** removed: taken out on the screen. replaced: another preference was put in its place (replacedBy). */
  reason: "removed" | "replaced";
  replacedBy: string | null;
  setBy: string;
  at: string;
};

const MARK_COLS = "preference_id, reason, replaced_by, set_by, updated_at";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toMark = (r: any): SetAsideMark => ({ preferenceId: r.preference_id, reason: r.reason, replacedBy: r.replaced_by ?? null, setBy: r.set_by, at: iso(r.updated_at)! });
/** More marks than this for one brand is not a state the screen can make; it is refused, never read in part. */
export const MAX_SET_ASIDE = 1000;

/** Every mark the brand has. */
export async function listSetAside(ctx: BrandCtx): Promise<StoreResult<SetAsideMark[]>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_set_aside").select(MARK_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).order("preference_id", { ascending: true }).limit(MAX_SET_ASIDE + 1);
  if (error) return dbError(error);
  if ((data?.length ?? 0) > MAX_SET_ASIDE) return fail("db", "This brand has more set-aside preferences than SOCIA reads at once. Nothing was read in part.");
  return { ok: true, data: (data ?? []).map(toMark) };
}

export const SET_ASIDE_GONE = "This preference is no longer part of this brand's editing style. Nothing was changed; load the page again.";
export const SET_ASIDE_BUSY = "This preference was being changed at the same moment. Nothing was changed; load the page again.";

/**
 * Sets one preference of the brand aside, by a person: the mark is INSERTED, so of two requests that reach this at
 * the same moment for one preference only the first is done and the second is told (the table holds one mark for
 * one preference). The database refuses a preference of another brand.
 */
export async function setAsidePreference(ctx: BrandCtx, preferenceId: string): Promise<StoreResult<SetAsideMark>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", NO_PERSON);
  const row = { preference_id: preferenceId, workspace_id: b.ws, user_id: b.owner, reason: "removed", replaced_by: null, set_by: ctx.viewerId };
  const { error } = await ctx.client.from("editing_dna_set_aside").insert(row);
  if (error) {
    const said = `${(error as { code?: string }).code ?? ""} ${error.message ?? ""}`;
    if (/duplicate key|23505|editing_dna_set_aside_pkey/i.test(said)) return fail("invalid", SET_ASIDE_BUSY);
    // The database refuses a mark for a preference that has been removed since the page was read.
    return /names a preference that is in use/.test(said) ? fail("invalid", SET_ASIDE_GONE) : dbError(error);
  }
  return readMark(ctx, b, preferenceId);
}

/**
 * Says what took a set-aside preference's place: its mark becomes "replaced" by that other preference. Only a mark
 * that is there and still plain ("removed") is changed, so this cannot make a mark, or take over one that already
 * names a replacement. The database refuses a replacement of another brand.
 */
export async function markReplaced(ctx: BrandCtx, preferenceId: string, replacedBy: string): Promise<StoreResult<SetAsideMark>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", NO_PERSON);
  const { data, error } = await ctx.client.from("editing_dna_set_aside").update({ reason: "replaced", replaced_by: replacedBy })
    .eq("user_id", b.owner).eq("workspace_id", b.ws).eq("preference_id", preferenceId).eq("reason", "removed").select(MARK_COLS).maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: toMark(data) } : fail("db", "SOCIA couldn't save which preference takes this one's place.");
}

/**
 * A preference that had taken another's place is itself replaced: the mark on the original now names the new one,
 * so the original stays set aside and does not come back beside it. Only a mark that names `from` is changed.
 * True when there was such a mark. The database refuses a replacement of another brand.
 */
export async function repointReplaced(ctx: BrandCtx, from: string, to: string): Promise<StoreResult<{ moved: boolean }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", NO_PERSON);
  const { data, error } = await ctx.client.from("editing_dna_set_aside").update({ replaced_by: to })
    .eq("user_id", b.owner).eq("workspace_id", b.ws).eq("reason", "replaced").eq("replaced_by", from).select("preference_id");
  if (error) return dbError(error);
  return { ok: true, data: { moved: (data ?? []).length > 0 } };
}

async function readMark(ctx: BrandCtx, b: { owner: string; ws: string }, preferenceId: string): Promise<StoreResult<SetAsideMark>> {
  const { data, error } = await ctx.client.from("editing_dna_set_aside").select(MARK_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).eq("preference_id", preferenceId).maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: toMark(data) } : fail("db", "SOCIA couldn't save that the preference is set aside.");
}

/** The mark a take-back was decided on: a plain one, or the one that names this replacement. */
export type MarkSeen = { reason: "removed" } | { reason: "replaced"; replacedBy: string };

/**
 * Takes a mark back: the preference is as it was. True when a mark was taken.
 *
 * `only` names the mark the caller decided on. The delete then takes that mark and no other, so a take-back decided
 * on what was read a moment ago cannot remove a mark another request has made since (a finished "replaced" mark
 * where a stale one was read; a mark being replaced where a plain one was read). Without it any mark for the
 * preference is taken, which is right only where the preference itself is gone.
 */
export async function putBackPreference(ctx: BrandCtx, preferenceId: string, only?: MarkSeen): Promise<StoreResult<{ id: string; was: boolean }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const seen = (q: any) => (!only ? q : only.reason === "removed" ? q.eq("reason", "removed") : q.eq("reason", "replaced").eq("replaced_by", only.replacedBy));
  const had = await seen(ctx.client.from("editing_dna_set_aside").select("preference_id").eq("user_id", b.owner).eq("workspace_id", b.ws).eq("preference_id", preferenceId)).maybeSingle();
  if (had.error) return dbError(had.error);
  if (!had.data) return { ok: true, data: { id: preferenceId, was: false } };
  const { error } = await seen(ctx.client.from("editing_dna_set_aside").delete().eq("user_id", b.owner).eq("workspace_id", b.ws).eq("preference_id", preferenceId));
  if (error) return dbError(error);
  return { ok: true, data: { id: preferenceId, was: true } };
}

// ---------------------------------------------------------------------------
// One decision at a time for a brand (supabase/editing-dna-staging.sql)
// ---------------------------------------------------------------------------
// Every decision made in My Editing Style reads how the brand's preferences
// and marks stand and then writes on what it read. Two of them at the same
// moment could each write on a reading the other had already changed (two
// copies of one preference; a preference kept while its replacement was being
// made). So a decision holds the brand's one lock from its first read to its
// last write, and a second decision that arrives meanwhile is refused with a
// sentence and changes nothing. The lock is a row: taking it is an INSERT,
// which only one of two requests can do.

const NOT_THIS_OWNERS = "That brand is not one this account has, so nothing was read or changed.";
export const DECISION_BUSY = "This brand's editing style was being changed at the same moment. Nothing was changed; try again.";
/**
 * A lock still held after this long was left by a request that died before it could give it back; the next
 * decision takes it over. A decision is a handful of short reads and writes, far inside this.
 */
export const DECISION_LOCK_MS = 30_000;
const duplicate = (error: { code?: string; message?: string }) => /duplicate key|23505/i.test(`${error.code ?? ""} ${error.message ?? ""}`);

/** Takes the brand's lock, or says the brand is busy. `at`: the time now, in ms. */
export async function takeDecisionLock(ctx: BrandCtx, at = Date.now()): Promise<StoreResult<{ token: string }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const token = crypto.randomUUID();
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await ctx.client.from("editing_dna_decision_lock").insert({ workspace_id: b.ws, user_id: b.owner, token });
    if (!error) return { ok: true, data: { token } };
    // The database refuses a lock for a brand this owner does not have (the trigger, or no such brand at all).
    if (/42501|23503|names a brand and the owner|foreign key/i.test(`${(error as { code?: string }).code ?? ""} ${error.message ?? ""}`)) return fail("not_found", NOT_THIS_OWNERS);
    if (!duplicate(error)) return dbError(error);
    if (attempt === 1) break;
    const held = await ctx.client.from("editing_dna_decision_lock").select("token, taken_at").eq("workspace_id", b.ws).maybeSingle();
    if (held.error) return dbError(held.error);
    // Given back between the two statements: tried once more.
    if (!held.data) continue;
    const since = Date.parse(iso(held.data.taken_at) ?? "");
    if (!Number.isFinite(since) || at - since < DECISION_LOCK_MS) break;
    // Left by a request that died. It is taken over by naming the very lock that was read, so of two requests that
    // find it only one removes it, and only one of them then takes the lock.
    const gone = await ctx.client.from("editing_dna_decision_lock").delete().eq("workspace_id", b.ws).eq("token", held.data.token);
    if (gone.error) return dbError(gone.error);
  }
  return fail("invalid", DECISION_BUSY);
}

/** Gives the brand's lock back: only the lock this token took, so a lock taken over meanwhile is not released for its new holder. */
export async function releaseDecisionLock(ctx: BrandCtx, token: string): Promise<StoreResult<{ released: true }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { error } = await ctx.client.from("editing_dna_decision_lock").delete().eq("workspace_id", b.ws).eq("token", token);
  return error ? dbError(error) : { ok: true, data: { released: true } };
}

// ---------------------------------------------------------------------------
// A finding settled by the customer's own preference (part 13b;
// supabase/editing-dna-staging.sql, table editing_dna_kept)
// ---------------------------------------------------------------------------
// Read by the screen only: which findings the customer has already settled by
// keeping, or customizing, a preference of their own. No cut reads these rows.

export type KeptChoice = {
  /** The style path the finding is about. */
  path: string;
  /** The customer's preference that stands where the finding is. */
  preferenceId: string;
  /** What SOCIA had found when the customer chose. */
  found: StyleSpec;
  how: "kept" | "customized";
  at: string;
};
const KEPT_COLS = "path, preference_id, found, how, updated_at";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toKept = (r: any): KeptChoice => ({ path: r.path, preferenceId: r.preference_id, found: r.found, how: r.how, at: iso(r.updated_at)! });

/** Every finding the brand's customer has settled this way. */
export async function listKept(ctx: BrandCtx): Promise<StoreResult<KeptChoice[]>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_kept").select(KEPT_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws).order("path", { ascending: true }).limit(200);
  if (error) return dbError(error);
  return { ok: true, data: (data ?? []).map(toKept) };
}

/** Records the choice for one finding, by a person; a later choice for the same finding takes its place. The database refuses a preference of another brand. */
export async function recordKept(ctx: BrandCtx, choice: Omit<KeptChoice, "at">): Promise<StoreResult<KeptChoice>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", NO_PERSON);
  const row = { workspace_id: b.ws, user_id: b.owner, path: choice.path, preference_id: choice.preferenceId, found: choice.found, how: choice.how, set_by: ctx.viewerId };
  const { data, error } = await ctx.client.from("editing_dna_kept").upsert(row, { onConflict: "workspace_id,path" }).select(KEPT_COLS).maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: toKept(data) } : fail("db", "SOCIA couldn't save your choice.");
}

/** Takes back every choice that names one preference: it is gone, so there is nothing left that was kept. */
export async function clearKeptFor(ctx: BrandCtx, preferenceId: string): Promise<StoreResult<{ preferenceId: string }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { error } = await ctx.client.from("editing_dna_kept").delete().eq("user_id", b.owner).eq("workspace_id", b.ws).eq("preference_id", preferenceId);
  return error ? dbError(error) : { ok: true, data: { preferenceId } };
}

/** Takes a choice back for one finding. Nothing else changes. */
export async function clearKept(ctx: BrandCtx, path: string): Promise<StoreResult<{ path: string }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { error } = await ctx.client.from("editing_dna_kept").delete().eq("user_id", b.owner).eq("workspace_id", b.ws).eq("path", path);
  return error ? dbError(error) : { ok: true, data: { path } };
}
