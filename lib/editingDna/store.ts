// Data access for Personal Editing DNA (supabase/editing-dna.sql): a brand's
// profile row and its studied videos. Server only: both tables refuse every
// browser session, so `ctx.client` must be the service-role client, and the
// caller must already have checked who is asking (lib/context.ts
// resolveContext and can). Every read and write is filtered by the brand's
// owner AND workspace, so a caller can never reach another brand by naming an
// id. Nothing here calls a model or fetches a video.

import type { BrandCtx, StoreError, StoreResult } from "@/lib/editingKnowledge/store";
import {
  accessOf, addCost, analysisProgress, cost as costSchema, dnaVideoInput, samplingRecord,
  type AnalysisProgress, type Cost, type DnaProfile, type DnaVideo, type DnaVideoInput, type ProfileStatus, type SamplingRecord, type VideoOrigin,
} from "./types";

const fail = (code: StoreError["code"], error: string): StoreError => ({ ok: false, code, error });
const NO_BRAND = "No brand is active, so there is no editing profile to read or change.";

function brand(ctx: BrandCtx): { owner: string; ws: string } | null {
  return ctx.workspace?.id && ctx.ownerId ? { owner: ctx.ownerId, ws: ctx.workspace.id } : null;
}
const dbError = (e: { message?: string } | null | undefined): StoreError => fail("db", `SOCIA couldn't save the editing profile: ${e?.message ?? "unknown error"}`);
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
  const { error } = await ctx.client.from("editing_dna_profiles").insert({ workspace_id: b.ws, user_id: b.owner });
  // Two requests can both find none; the second insert meets the first one's row and that is fine.
  if (error && !/duplicate key|already exists/i.test(error.message ?? "")) return dbError(error);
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
 * Adds one run's measured cost to the profile's running total and keeps it as
 * `lastRun`. Read, add, write: a job runs one at a time per brand, so nothing
 * else adds to the same row meanwhile.
 */
export async function addProfileCost(ctx: BrandCtx, run: Cost): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const parsed = costSchema.safeParse(run);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
  const { runs, lastRun: _last, ...before } = made.data.cost as Cost & { runs?: number; lastRun?: Cost };
  const next = { ...addCost(before, parsed.data), runs: (runs ?? 0) + 1, lastRun: parsed.data };
  const { data, error } = await ctx.client.from("editing_dna_profiles").update({ cost: next }).eq("user_id", b.owner).eq("workspace_id", b.ws).select(PROFILE_COLS).single();
  if (error || !data) return dbError(error);
  return { ok: true, data: toProfile(data) };
}

/**
 * The customer confirms the brand's profile; from the next cut the profile is
 * the source of the brand's personal preferences (./authority.ts). The person
 * is named: `ctx.viewerId`, the signed-in person the server acted for.
 */
export async function confirmProfile(ctx: BrandCtx, now = new Date()): Promise<StoreResult<DnaProfile>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  if (!ctx.viewerId) return fail("invalid", "A profile is confirmed by a person; no one was named.");
  const made = await ensureProfile(ctx);
  if (!made.ok) return made;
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
   * True when the brand already holds this same file under another origin or
   * post: the existing row is returned unchanged and nothing was written, so
   * the same video is never studied twice.
   */
  duplicate: boolean;
};

/**
 * Saves one studied video: creates it, or updates the row the brand already
 * has for that origin and post. A video whose content fingerprint the brand
 * already holds under another row is not saved again (see SavedVideo.duplicate).
 * An exclusion the customer made is kept: saving never brings a video back in.
 */
export async function saveVideo(ctx: BrandCtx, input: DnaVideoInput): Promise<StoreResult<SavedVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", NO_BRAND);
  const parsed = dnaVideoInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const v = parsed.data;
  const scope = () => ctx.client.from("editing_dna_videos").select(VIDEO_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  const own = await scope().eq("origin", v.origin).eq("source_ref", v.sourceRef).maybeSingle();
  if (own.error) return dbError(own.error);
  if (!own.data && v.fingerprint) {
    const same = await scope().eq("fingerprint", v.fingerprint).limit(1);
    if (same.error) return dbError(same.error);
    if (same.data?.[0]) return { ok: true, data: { ...toVideo(same.data[0]), created: false, duplicate: true } };
  }
  if (own.data) {
    const { data, error } = await ctx.client.from("editing_dna_videos").update(videoRow(v)).eq("id", own.data.id).eq("user_id", b.owner).eq("workspace_id", b.ws).select(VIDEO_COLS).single();
    if (error || !data) return dbError(error);
    return { ok: true, data: { ...toVideo(data), created: false, duplicate: false } };
  }
  const { data, error } = await ctx.client.from("editing_dna_videos").insert({ ...videoRow(v), user_id: b.owner, workspace_id: b.ws }).select(VIDEO_COLS).single();
  if (error || !data) return dbError(error);
  return { ok: true, data: { ...toVideo(data), created: true, duplicate: false } };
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
