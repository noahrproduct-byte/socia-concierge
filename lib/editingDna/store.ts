// Data access for Personal Editing DNA (supabase/editing-dna.sql): a brand's
// profile row and its studied videos. Server only: both tables refuse every
// browser session, so `ctx.client` must be the service-role client, and the
// caller must already have checked who is asking (lib/context.ts
// resolveContext and can). Every read and write is filtered by the brand's
// owner AND workspace, so a caller can never reach another brand by naming an
// id. Nothing here calls a model or fetches a video.

import type { BrandCtx, StoreError, StoreResult } from "@/lib/editingKnowledge/store";
import {
  accessOf, analysisProgress, cost as costSchema, dnaVideoInput, isReference, samplingRecord,
  type AnalysisProgress, type Cost, type DnaProfile, type DnaVideo, type DnaVideoInput, type ProfileStatus, type SamplingRecord, type VideoOrigin,
} from "./types";

const fail = (code: StoreError["code"], error: string): StoreError => ({ ok: false, code, error });
const NO_BRAND = "No brand is active, so there is no editing profile to read or change.";

function brand(ctx: BrandCtx): { owner: string; ws: string } | null {
  return ctx.workspace?.id && ctx.ownerId ? { owner: ctx.ownerId, ws: ctx.workspace.id } : null;
}
const dbError = (e: { message?: string } | null | undefined): StoreError => fail("db", `SOCIA couldn't save the editing profile: ${e?.message ?? "unknown error"}`);
/** Postgres's code for a unique index refusing a second row. */
const UNIQUE_VIOLATION = "23505";
const zodMessage = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.map((i) => (i.path.length ? `${i.path.map(String).join(".")}: ${i.message}` : i.message)).join("; ");
const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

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

/** Changes the analysis side of a profile. Never the confirmation: confirmProfile and clearConfirmation do that. */
export async function updateProfile(ctx: BrandCtx, patch: ProfilePatch): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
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
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
  const { data, error } = await ctx.client.from("editing_dna_profiles").update(row).eq("user_id", b.owner).eq("workspace_id", b.ws).select(PROFILE_COLS).single();
  if (error || !data) return dbError(error);
  return { ok: true, data: toProfile(data) };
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

export const NOTHING_TO_CONFIRM = "There is nothing to confirm yet: SOCIA has not finished studying this brand's videos and no editing preference has been set for it.";
export const STILL_STUDYING = "SOCIA is still studying this brand's videos. The profile can be confirmed when it is ready for review.";

/**
 * The customer confirms the brand's profile; from the next cut the profile is
 * the source of the brand's personal preferences (./authority.ts). The person
 * is named: `ctx.viewerId`, the signed-in person the server acted for.
 *
 * There must be a profile with something in it. Confirming hands the brand's
 * cuts to Personal Editing DNA, so an empty profile is never confirmed: either
 * an analysis has finished (completed, or partial with what it could read), or
 * the brand has at least one active editing preference (a customer with no
 * videos who set their preferences by hand). Never while a run is under way.
 * A profile is not created here: there is nothing to confirm in a new one.
 */
export async function confirmProfile(ctx: BrandCtx, now = new Date()): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", "A profile is confirmed by a person; no one was named.");
  const got = await getProfile(ctx);
  if (!got.ok) return got;
  if (!got.data) return fail("not_found", NOTHING_TO_CONFIRM);
  if (got.data.analysisStatus === "queued" || got.data.analysisStatus === "running") return fail("invalid", STILL_STUDYING);
  if (got.data.analysisStatus !== "completed" && got.data.analysisStatus !== "partial") {
    const prefs = await ctx.client.from("editing_preferences").select("id").eq("user_id", b.owner).eq("workspace_id", b.ws).eq("status", "active").limit(1);
    if (prefs.error) return dbError(prefs.error);
    if (!prefs.data?.length) return fail("invalid", NOTHING_TO_CONFIRM);
  }
  const { data, error } = await ctx.client.from("editing_dna_profiles")
    .update({ confirmed_at: now.toISOString(), confirmed_by: ctx.viewerId }).eq("user_id", b.owner).eq("workspace_id", b.ws).select(PROFILE_COLS).single();
  if (error || !data) return dbError(error);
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
   * True when the brand already holds this same file in the same class (its
   * own videos, or its references) under another post: the existing row is
   * returned unchanged and nothing was written, so the same video is never
   * studied twice.
   */
  duplicate: boolean;
  /**
   * The id of a row of the OTHER class that holds the same file, when there is
   * one: the customer picked one of the brand's own videos as a reference, or
   * the reverse. Both rows are kept, each counted as what it is; whoever
   * studies this row may reuse what was read from that one instead of paying
   * to read the file again.
   */
  sameFileId: string | null;
};

/**
 * Saves one studied video: creates it, or updates the row the brand already
 * has for that origin and post. Within a class (the brand's own videos, or the
 * customer's references) a file the brand already holds is not saved again
 * (see SavedVideo.duplicate); across the two classes it is kept as two rows.
 * An exclusion the customer made is kept: saving never brings a video back in.
 * Safe when two saves of the same video arrive together: the second updates,
 * or is told it is a duplicate, by the database's unique indexes.
 */
export async function saveVideo(ctx: BrandCtx, input: DnaVideoInput): Promise<StoreResult<SavedVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const parsed = dnaVideoInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const v = parsed.data;
  const scope = () => ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  const reference = isReference(v.origin);
  /** The brand's rows holding this file, split into this video's class and the other one. */
  const sameFile = async (): Promise<StoreResult<{ mine: DnaVideo | null; other: DnaVideo | null }>> => {
    if (!v.fingerprint) return { ok: true, data: { mine: null, other: null } };
    const { data, error } = await scope().eq("fingerprint", v.fingerprint).limit(10);
    if (error) return dbError(error);
    const rows: DnaVideo[] = (data ?? []).map(toVideo);
    return { ok: true, data: { mine: rows.find((r) => isReference(r.origin) === reference) ?? null, other: rows.find((r) => isReference(r.origin) !== reference) ?? null } };
  };

  const own = await scope().eq("origin", v.origin).eq("source_ref", v.sourceRef).maybeSingle();
  if (own.error) return dbError(own.error);
  const files = await sameFile();
  if (!files.ok) return files;
  const sameFileId = files.data.other?.id ?? null;
  if (files.data.mine && files.data.mine.id !== own.data?.id) return { ok: true, data: { ...files.data.mine, created: false, duplicate: true, sameFileId } };

  const { data, error } = await ctx.client.from("editing_dna_videos")
    .upsert({ ...videoRow(v), user_id: b.owner, workspace_id: b.ws }, { onConflict: "workspace_id,origin,source_ref" }).select(VIDEO_COLS).single();
  if (error?.code === UNIQUE_VIOLATION) {
    // Another save of the same file in this class landed between the look and the write.
    const again = await sameFile();
    if (!again.ok) return again;
    if (again.data.mine) return { ok: true, data: { ...again.data.mine, created: false, duplicate: true, sameFileId: again.data.other?.id ?? null } };
  }
  if (error || !data) return dbError(error);
  return { ok: true, data: { ...toVideo(data), created: !own.data, duplicate: false, sameFileId } };
}

export type VideoFilter = { origin?: VideoOrigin; includeExcluded?: boolean };

/** The brand's studied videos, newest post first. Excluded ones only when asked. */
export async function listVideos(ctx: BrandCtx, filter: VideoFilter = {}): Promise<StoreResult<DnaVideo[]>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  let q = ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  if (filter.origin) q = q.eq("origin", filter.origin);
  if (!filter.includeExcluded) q = q.is("excluded_at", null);
  const { data, error } = await q.order("published_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(500);
  if (error) return dbError(error);
  return { ok: true, data: (data ?? []).map(toVideo) };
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
  const { data, error } = await ctx.client.from("editing_dna_videos")
    .update(excluded ? { excluded_at: now.toISOString(), excluded_by: ctx.viewerId } : { excluded_at: null, excluded_by: null })
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).select(VIDEO_COLS).maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: toVideo(data) } : fail("not_found", "That video is not in this brand's editing profile.");
}

/** Removes a studied video and everything SOCIA read from it. */
export async function removeVideo(ctx: BrandCtx, id: string): Promise<StoreResult<{ id: string }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const { data, error } = await ctx.client.from("editing_dna_videos").delete().eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).select("id").maybeSingle();
  if (error) return dbError(error);
  return data ? { ok: true, data: { id: data.id } } : fail("not_found", "That video is not in this brand's editing profile.");
}
