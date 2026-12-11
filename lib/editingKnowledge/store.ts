// Data access for the editing knowledge libraries (supabase/editing-knowledge.sql).
// Server only.
//
// Per-brand libraries (preferences, reference videos) are read and written
// with the request context's client, exactly like every other per-brand helper
// (lib/context.ts): for the owner that is their own session, so row-level
// security is a second wall behind the filters here; for an invited Admin or
// Member it is the service-role client, acting as the owner. Either way EVERY
// query names the brand twice: workspace_id = the active workspace and user_id
// = the workspace owner, both taken from the caller's context, never from the
// request body. A context without a workspace gets nothing (no brand, no rows).
//
// Who made a change: an owner's own session is recorded by the database as
// that person; when the client is the service role (an invited Admin or
// Member), every write names the signed-in person (ctx.viewerId) in
// change_by so the history records them instead of "service" (the database
// clears the column on every write, so it never outlives the statement), and
// a removal passes them to the database's delete function.
//
// The shared techniques and the history are server only (no browser session can
// reach them), so those functions take the service-role client explicitly
// (lib/supabase/service.ts createServiceClient). History of a per-brand entry
// is still read only for the caller's own brand.
//
// Every write is validated with the zod schemas in ./types before it is sent;
// the database checks the same rules again.

import { combinationMemberIssues } from "./combinations";
import { hasKindScope } from "./kindScope";
import { KINDS_NOT_ON, kindsOn } from "./kindsFlag";
import {
  DETAIL_FIELDS, metadataOnlyIssues, preferenceInput, preferencePatch, referenceInput, techniqueInput,
  type ChangeKind, type HistoryEntry, type Preference, type PreferenceInput, type PreferencePatch, type ReferenceInput,
  type ReferenceVideo, type Technique, type TechniqueInput,
} from "./types";
import type { StyleCategory } from "./style";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/**
 * The part of the request context (lib/context.ts Ctx) the store needs.
 * viewerId is the signed-in person; without it a service-role write is
 * recorded as "service" (a job acting on its own).
 */
export type BrandCtx = { client: Supa; ownerId: string; workspace: { id: string } | null; viewerId?: string };

export type StoreError = { ok: false; code: "no_brand" | "invalid" | "not_found" | "downgrade" | "db"; error: string };
export type StoreResult<T> = { ok: true; data: T } | StoreError;

const fail = (code: StoreError["code"], error: string): StoreError => ({ ok: false, code, error });
const DOWNGRADE = "A confirmed editing preference cannot be replaced by an observed or inferred one. Ask the customer, or record a new observation beside it.";

function brand(ctx: BrandCtx): { owner: string; ws: string } | null {
  return ctx.workspace?.id && ctx.ownerId ? { owner: ctx.ownerId, ws: ctx.workspace.id } : null;
}

const actor = (ctx: Pick<BrandCtx, "viewerId">): string | null => ctx.viewerId || null;

function dbError(e: { message?: string; code?: string } | null | undefined): StoreError {
  const message = e?.message ?? "unknown error";
  if (/observed or inferred/.test(message)) return fail("downgrade", DOWNGRADE);
  return fail("db", `SOCIA couldn't save the editing knowledge: ${message}`);
}

const zodMessage = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.map((i) => (i.path.length ? `${i.path.map(String).join(".")}: ${i.message}` : i.message)).join("; ");

// ---------------------------------------------------------------------------
// Row mapping (database columns <-> the shapes in ./types)
// ---------------------------------------------------------------------------

const PREF_COLS = "id, user_id, workspace_id, category, name, value, formats, platforms, kind, source, confidence, evidence, observations, project_id, status, version, confirmed_at, created_at, updated_at, is_synthetic";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toPreference = (r: any): Preference => ({
  id: r.id, userId: r.user_id, workspaceId: r.workspace_id, category: r.category, name: r.name, value: r.value ?? {},
  formats: r.formats ?? [], platforms: r.platforms ?? [], kind: r.kind, source: r.source, confidence: r.confidence,
  evidence: r.evidence ?? [], observations: r.observations ?? 0, projectId: r.project_id ?? null, status: r.status,
  version: r.version, confirmedAt: iso(r.confirmed_at), createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!, isSynthetic: !!r.is_synthetic,
});

const preferenceRow = (p: ReturnType<typeof preferenceInput.parse>) => ({
  category: p.category, name: p.name, value: p.value, formats: p.formats, platforms: p.platforms, kind: p.kind, source: p.source,
  confidence: p.confidence, evidence: p.evidence, observations: p.observations, project_id: p.projectId, confirmed_at: p.confirmedAt,
  is_synthetic: p.isSynthetic,
});

const REF_COLS = "id, user_id, workspace_id, platform, account_handle, account_name, content_url, published_at, discovered_at, analyzed_at, industry, format, relevance, metrics, metrics_at, baseline, performance, availability, permissions, analysis_status, limitations, characteristics, observations, source, source_ref, is_synthetic, version, created_at, updated_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toReference = (r: any): ReferenceVideo => ({
  id: r.id, userId: r.user_id, workspaceId: r.workspace_id, platform: r.platform, accountHandle: r.account_handle ?? null,
  accountName: r.account_name ?? null, contentUrl: r.content_url, publishedAt: iso(r.published_at), discoveredAt: iso(r.discovered_at)!,
  analyzedAt: iso(r.analyzed_at), industry: r.industry ?? null, format: r.format ?? null, relevance: r.relevance ?? null,
  metrics: r.metrics ?? {}, metricsAt: iso(r.metrics_at), baseline: r.baseline ?? null, performance: r.performance,
  availability: r.availability, permissions: r.permissions ?? null, analysisStatus: r.analysis_status, limitations: r.limitations ?? [],
  characteristics: r.characteristics ?? {}, observations: r.observations ?? [], source: r.source, sourceRef: r.source_ref ?? null,
  isSynthetic: !!r.is_synthetic, version: r.version, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
});

const referenceRow = (r: ReturnType<typeof referenceInput.parse>) => ({
  platform: r.platform, account_handle: r.accountHandle, account_name: r.accountName, content_url: r.contentUrl,
  published_at: r.publishedAt, analyzed_at: r.analyzedAt, industry: r.industry, format: r.format, relevance: r.relevance,
  metrics: r.metrics, metrics_at: r.metricsAt, baseline: r.baseline, performance: r.performance, availability: r.availability,
  permissions: r.permissions, analysis_status: r.analysisStatus, limitations: r.limitations, characteristics: r.characteristics,
  observations: r.observations, source: r.source, source_ref: r.sourceRef, is_synthetic: r.isSynthetic,
});

const TECH_COLS_BASE = "id, name, category, description, purpose, use_cases, avoid_cases, industries, formats, platforms, objectives, examples, mistakes, capabilities, related, conflicts, evaluation, hook, style, evidence, evidence_class, confidence, status, version, reviewed_at, created_at, updated_at, is_synthetic";
/**
 * With the two columns supabase/editing-knowledge-seed.sql adds: `reach` (types.ts TECHNIQUE_REACHES) and `detail`
 * (types.ts DETAIL_FIELDS, the fields added 2026-12-07, one jsonb object).
 */
const OPTIONAL_COLS = ["reach", "detail"] as const;
/**
 * A column the database does not have yet (the seed SQL that adds it has not been run). Without `reach` every
 * technique is read as `text`, which is what each one was before the column existed, and none as an editor rule;
 * without `detail` a technique has none of the fields it holds, which is what every technique was before it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const missingCol = (error: any, col: string): boolean => Boolean(error) && new RegExp(`\\b${col}\\b`).test(String(error?.message ?? "")) && /column|does not exist|schema cache/i.test(String(error?.message ?? ""));
/** A read of techniques, with each optional column where it exists and without it where it does not. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readTechniques(run: (cols: string) => PromiseLike<{ data: any; error: any }>): Promise<{ data: any; error: any }> {
  let cols: string[] = [...OPTIONAL_COLS];
  for (;;) {
    const res = await run([TECH_COLS_BASE, ...cols].join(", "));
    const gone = cols.find((c) => missingCol(res.error, c));
    if (!gone) return res;
    cols = cols.filter((c) => c !== gone);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toTechnique = (r: any): Technique => ({
  id: r.id, name: r.name, category: r.category, description: r.description, purpose: r.purpose, useCases: r.use_cases ?? [],
  avoidCases: r.avoid_cases ?? [], industries: r.industries ?? [], formats: r.formats ?? [], platforms: r.platforms ?? [],
  objectives: r.objectives ?? [], examples: r.examples ?? [], mistakes: r.mistakes ?? [], capabilities: r.capabilities ?? [],
  related: r.related ?? [], conflicts: r.conflicts ?? [], evaluation: r.evaluation ?? [], hook: r.hook ?? null, style: r.style ?? {},
  evidence: r.evidence ?? [], evidenceClass: r.evidence_class, confidence: r.confidence, status: r.status, version: r.version,
  reviewedAt: iso(r.reviewed_at), createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!, isSynthetic: !!r.is_synthetic,
  // Only a stored `editor_rule` or `staged` is one; anything else (no column, null, a value this code does not know) is `text`.
  // A stored `staged` is staged (types.ts TECHNIQUE_REACHES), and set aside by retrieval until released.
  ...(r.reach === "editor_rule" || r.reach === "staged" ? { reach: r.reach as "editor_rule" | "staged" } : {}),
  // The fields in `detail` that are there, each as stored (written through the schema, so already valid).
  ...detailOf(r.detail),
});

/** The `detail` column's fields (DETAIL_FIELDS); anything else in it, or a value that is not an object, is ignored. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function detailOf(d: any): Partial<Technique> {
  if (!d || typeof d !== "object" || Array.isArray(d)) return {};
  const out: Record<string, unknown> = {};
  for (const k of DETAIL_FIELDS) if (d[k] !== undefined && d[k] !== null) out[k] = d[k];
  return out as Partial<Technique>;
}

/** The `detail` column for a technique: its DETAIL_FIELDS that are set, or null when none is. */
export function detailRow(t: Partial<Record<(typeof DETAIL_FIELDS)[number], unknown>>): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const k of DETAIL_FIELDS) if (t[k] !== undefined) out[k] = t[k];
  return Object.keys(out).length ? out : null;
}

const techniqueRow = (t: ReturnType<typeof techniqueInput.parse>) => ({
  id: t.id, name: t.name, category: t.category, description: t.description, purpose: t.purpose, use_cases: t.useCases,
  avoid_cases: t.avoidCases, industries: t.industries, formats: t.formats, platforms: t.platforms, objectives: t.objectives,
  examples: t.examples, mistakes: t.mistakes, capabilities: t.capabilities, related: t.related, conflicts: t.conflicts,
  evaluation: t.evaluation, hook: t.hook, style: t.style, evidence: t.evidence, evidence_class: t.evidenceClass,
  confidence: t.confidence, status: t.status, reviewed_at: t.reviewedAt, is_synthetic: t.isSynthetic,
  // Written only when the input names it, so a technique saved without one writes no column the database may lack yet.
  ...(t.reach !== undefined ? { reach: t.reach } : {}),
  // Likewise `detail`: written only when the technique has one of its fields.
  ...(detailRow(t) ? { detail: detailRow(t) } : {}),
});

function iso(v: unknown): string | null {
  if (v == null) return null;
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

/** The fields of a stored preference, as an input to validate a change against. */
const preferenceAsInput = (p: Preference): PreferenceInput => ({
  category: p.category, name: p.name, value: p.value, formats: p.formats, platforms: p.platforms, kind: p.kind, source: p.source,
  confidence: p.confidence, evidence: p.evidence, observations: p.observations, projectId: p.projectId, confirmedAt: p.confirmedAt,
  isSynthetic: p.isSynthetic,
});

const referenceAsInput = (r: ReferenceVideo): ReferenceInput => {
  const { id: _id, userId: _u, workspaceId: _w, discoveredAt: _d, version: _v, createdAt: _c, updatedAt: _up, ...rest } = r;
  return rest;
};

// ---------------------------------------------------------------------------
// Library 1: preferences (per brand)
// ---------------------------------------------------------------------------

export async function createPreference(ctx: BrandCtx, input: PreferenceInput, reason?: string): Promise<StoreResult<Preference>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active, so there is nowhere to keep this preference.");
  const parsed = preferenceInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  // A preference for one of the brand's own kinds of video is not written while that is switched off (./kindsFlag.ts).
  if (hasKindScope(parsed.data.formats) && !kindsOn()) return fail("invalid", KINDS_NOT_ON);
  const { data, error } = await ctx.client.from("editing_preferences")
    .insert({ ...preferenceRow(parsed.data), user_id: b.owner, workspace_id: b.ws, change_reason: reason ?? null, change_by: actor(ctx) })
    .select(PREF_COLS).single();
  if (error || !data) return dbError(error);
  return { ok: true, data: toPreference(data) };
}

export async function getPreference(ctx: BrandCtx, id: string): Promise<StoreResult<Preference>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  const { data, error } = await ctx.client.from("editing_preferences").select(PREF_COLS)
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail("not_found", "That preference is not part of this brand.");
  return { ok: true, data: toPreference(data) };
}

export type PreferenceFilter = { category?: StyleCategory; includeInactive?: boolean };

/** The brand's preferences, active ones only unless asked. */
export async function listPreferences(ctx: BrandCtx, filter: PreferenceFilter = {}): Promise<StoreResult<Preference[]>> {
  const b = brand(ctx);
  if (!b) return { ok: true, data: [] };
  let q = ctx.client.from("editing_preferences").select(PREF_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  if (filter.category) q = q.eq("category", filter.category);
  if (!filter.includeInactive) q = q.eq("status", "active");
  const { data, error } = await q.order("updated_at", { ascending: false });
  if (error) return dbError(error);
  return { ok: true, data: (data ?? []).map(toPreference) };
}

/**
 * Changes a preference; the database bumps its version and keeps the old one
 * in the history with the reason. An observation or inference never replaces
 * what the customer stated (refused here and by the database).
 */
export async function updatePreference(
  ctx: BrandCtx, id: string, patch: PreferencePatch, opts: { reason: string; change?: Extract<ChangeKind, "update" | "correct" | "override"> },
): Promise<StoreResult<Preference>> {
  const p = preferencePatch.safeParse(patch);
  if (!p.success) return fail("invalid", zodMessage(p.error));
  // Nor is an existing preference given a kind scope while that is off. (A patch that names no formats is not
  // stopped here, so one that already has a kind scope can be renamed or removed. A change that is made by writing a
  // copy of it, as My Editing Style does for a preference from outside the profile, is a new write and is refused.)
  if (hasKindScope(p.data.formats) && !kindsOn()) return fail("invalid", KINDS_NOT_ON);
  const cur = await getPreference(ctx, id);
  if (!cur.ok) return cur;
  const now = cur.data;
  // The database's rule (socia_ek_no_downgrade), checked first for a clear
  // answer. The database also refuses when an EARLIER version was stated (a
  // step down through temporary first); that refusal maps to "downgrade" too.
  const stated = now.kind === "explicit" || now.kind === "rejected" || now.confidence === "confirmed";
  if (stated && (p.data.kind === "observed" || p.data.kind === "inferred")) {
    return fail("downgrade", DOWNGRADE);
  }
  const merged = preferenceInput.safeParse({ ...preferenceAsInput(now), ...stripUndefined(p.data) });
  if (!merged.success) return fail("invalid", zodMessage(merged.error));
  return writePreference(ctx, id, preferenceRow(merged.data), opts.reason, opts.change ?? "update");
}

/** Keeps the preference, marked deprecated, with the reason in its history. */
export async function deprecatePreference(ctx: BrandCtx, id: string, reason: string): Promise<StoreResult<Preference>> {
  return writePreference(ctx, id, { status: "deprecated" }, reason, null);
}

/** Marks the preference removed: it is no longer used, and the history records who removed it and why. */
export async function removePreference(ctx: BrandCtx, id: string, reason: string): Promise<StoreResult<Preference>> {
  return writePreference(ctx, id, { status: "removed" }, reason, null);
}

async function writePreference(ctx: BrandCtx, id: string, row: Record<string, unknown>, reason: string, change: ChangeKind | null): Promise<StoreResult<Preference>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  if (!reason?.trim()) return fail("invalid", "Say why the preference changed; the history keeps the reason.");
  const { data, error } = await ctx.client.from("editing_preferences")
    .update({ ...row, change_reason: reason.trim(), change_by: actor(ctx), ...(change ? { change_kind: change } : {}) })
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).select(PREF_COLS).maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail("not_found", "That preference is not part of this brand.");
  return { ok: true, data: toPreference(data) };
}

// ---------------------------------------------------------------------------
// Library 3: reference videos (per brand)
// ---------------------------------------------------------------------------

/**
 * Stores a reference for the brand, or returns the one already stored for the
 * same platform and link (a reference is never analysed twice). A reference
 * that claims what SOCIA could not see or hear is refused.
 */
export async function saveReference(ctx: BrandCtx, input: ReferenceInput, reason?: string): Promise<StoreResult<ReferenceVideo & { created: boolean }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active, so there is nowhere to keep this reference.");
  const parsed = referenceInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  const existing = await ctx.client.from("reference_videos").select(REF_COLS)
    .eq("user_id", b.owner).eq("workspace_id", b.ws).eq("platform", parsed.data.platform).eq("content_url", parsed.data.contentUrl).maybeSingle();
  if (existing.error) return dbError(existing.error);
  if (existing.data) return { ok: true, data: { ...toReference(existing.data), created: false } };
  const { data, error } = await ctx.client.from("reference_videos")
    .insert({ ...referenceRow(parsed.data), user_id: b.owner, workspace_id: b.ws, change_reason: reason ?? null, change_by: actor(ctx) })
    .select(REF_COLS).single();
  if (error || !data) return dbError(error);
  return { ok: true, data: { ...toReference(data), created: true } };
}

export async function getReference(ctx: BrandCtx, id: string): Promise<StoreResult<ReferenceVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  const { data, error } = await ctx.client.from("reference_videos").select(REF_COLS)
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail("not_found", "That reference is not part of this brand.");
  return { ok: true, data: toReference(data) };
}

export type ReferenceFilter = { platform?: string; format?: string; industry?: string; includeOutdated?: boolean };

export async function listReferences(ctx: BrandCtx, filter: ReferenceFilter = {}): Promise<StoreResult<ReferenceVideo[]>> {
  const b = brand(ctx);
  if (!b) return { ok: true, data: [] };
  let q = ctx.client.from("reference_videos").select(REF_COLS).eq("user_id", b.owner).eq("workspace_id", b.ws);
  if (filter.platform) q = q.eq("platform", filter.platform);
  if (filter.format) q = q.eq("format", filter.format);
  if (filter.industry) q = q.eq("industry", filter.industry);
  const { data, error } = await q.order("discovered_at", { ascending: false });
  if (error) return dbError(error);
  const rows = (data ?? []).map(toReference);
  return { ok: true, data: filter.includeOutdated ? rows : rows.filter((r: ReferenceVideo) => r.analysisStatus !== "outdated") };
}

/** Changes what is known about a reference. Platform and link identify it and do not change. */
export async function updateReference(
  ctx: BrandCtx, id: string, patch: Partial<Omit<ReferenceInput, "platform" | "contentUrl">>,
  opts: { reason: string; change?: Extract<ChangeKind, "update" | "correct" | "override"> },
): Promise<StoreResult<ReferenceVideo>> {
  const cur = await getReference(ctx, id);
  if (!cur.ok) return cur;
  const merged = referenceInput.safeParse({ ...referenceAsInput(cur.data), ...stripUndefined(patch), platform: cur.data.platform, contentUrl: cur.data.contentUrl });
  if (!merged.success) return fail("invalid", zodMessage(merged.error));
  const issues = metadataOnlyIssues(merged.data);
  if (issues.length) return fail("invalid", issues.join(" "));
  return writeReference(ctx, id, referenceRow(merged.data), opts.reason, opts.change ?? "update");
}

/** Marks the reference outdated: kept, not used for new edits until analysed again. */
export async function deprecateReference(ctx: BrandCtx, id: string, reason: string): Promise<StoreResult<ReferenceVideo>> {
  return writeReference(ctx, id, { analysis_status: "outdated" }, reason, "deprecate");
}

/** Deletes the reference from the brand's library; the history records the removal. */
export async function removeReference(ctx: BrandCtx, id: string): Promise<StoreResult<{ id: string }>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  // A delete carries no values, so the database function takes the person and
  // sets them for this one delete (editing-knowledge.sql
  // socia_ek_remove_reference); nothing is written onto the row first. A
  // session is recorded as itself whatever it passes.
  const { data, error } = await ctx.client.rpc("socia_ek_remove_reference", {
    p_id: id, p_owner: b.owner, p_workspace: b.ws, p_by: actor(ctx),
  });
  if (error) return dbError(error);
  if (!data) return fail("not_found", "That reference is not part of this brand.");
  return { ok: true, data: { id: String(data) } };
}

async function writeReference(ctx: BrandCtx, id: string, row: Record<string, unknown>, reason: string, change: ChangeKind): Promise<StoreResult<ReferenceVideo>> {
  const b = brand(ctx);
  if (!b) return fail("no_brand", "No brand is active.");
  if (!reason?.trim()) return fail("invalid", "Say why the reference changed; the history keeps the reason.");
  const { data, error } = await ctx.client.from("reference_videos")
    .update({ ...row, change_reason: reason.trim(), change_kind: change, change_by: actor(ctx) })
    .eq("id", id).eq("user_id", b.owner).eq("workspace_id", b.ws).select(REF_COLS).maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail("not_found", "That reference is not part of this brand.");
  return { ok: true, data: toReference(data) };
}

// ---------------------------------------------------------------------------
// Library 2: techniques (shared; service role only)
// ---------------------------------------------------------------------------

export async function getTechnique(svc: Supa, id: string): Promise<StoreResult<Technique>> {
  const { data, error } = await readTechniques((cols) => svc.from("editing_techniques").select(cols).eq("id", id).maybeSingle());
  if (error) return dbError(error);
  if (!data) return fail("not_found", "No technique has that id.");
  return { ok: true, data: toTechnique(data) };
}

export async function listTechniques(svc: Supa, filter: { category?: string; includeDeprecated?: boolean } = {}): Promise<StoreResult<Technique[]>> {
  const { data, error } = await readTechniques((cols) => {
    let q = svc.from("editing_techniques").select(cols);
    if (filter.category) q = q.eq("category", filter.category);
    if (!filter.includeDeprecated) q = q.eq("status", "active");
    return q.order("id", { ascending: true });
  });
  if (error) return dbError(error);
  return { ok: true, data: (data ?? []).map(toTechnique) };
}

/**
 * Adds a technique, or revises it: the database bumps the version and keeps
 * the old one in the history with the reason.
 */
export async function upsertTechnique(
  svc: Supa, input: TechniqueInput, opts: { reason: string; change?: Extract<ChangeKind, "update" | "correct" | "override">; by?: string },
): Promise<StoreResult<Technique & { created: boolean }>> {
  const parsed = techniqueInput.safeParse(input);
  if (!parsed.success) return fail("invalid", zodMessage(parsed.error));
  if (!opts.reason?.trim()) return fail("invalid", "Say why the technique changed; the history keeps the reason.");
  // A combination is checked against the library on write, as the seed's test checks the seed (combinations.ts
  // combinationMemberIssues): every member is stored, none is a combination, and no two conflict unless it says why.
  const combo = parsed.data.combination;
  if (combo) {
    const ids = combo.members.map((m) => m.id);
    const read = await readTechniques((cols) => svc.from("editing_techniques").select(cols).in("id", ids));
    if (read.error) return dbError(read.error);
    const library = new Map<string, Technique>((read.data ?? []).map(toTechnique).map((t: Technique) => [t.id, t]));
    const issues = combinationMemberIssues(parsed.data, library);
    if (issues.length) return fail("invalid", issues.join(" "));
  }
  const row = techniqueRow(parsed.data);
  const cur = await svc.from("editing_techniques").select("id").eq("id", row.id).maybeSingle();
  if (cur.error) return dbError(cur.error);
  const { id, ...rest } = row;
  // An update with none of the detail fields clears what an earlier version stored there, so the stored technique is the
  // one given. A database without the column has nothing to clear: the write is made again without it.
  const clear = Boolean(cur.data) && !detailRow(parsed.data);
  const write = (withClear: boolean) => readTechniques((cols) => cur.data
    ? svc.from("editing_techniques").update({ ...rest, ...(withClear ? { detail: null } : {}), change_reason: opts.reason.trim(), change_kind: opts.change ?? "update", change_by: opts.by || null }).eq("id", id).select(cols).single()
    : svc.from("editing_techniques").insert({ ...row, change_reason: opts.reason.trim(), change_by: opts.by || null }).select(cols).single());
  let res = await write(clear);
  if (clear && missingCol(res.error, "detail")) res = await write(false);
  if (res.error || !res.data) return dbError(res.error);
  return { ok: true, data: { ...toTechnique(res.data), created: !cur.data } };
}

// ---------------------------------------------------------------------------
// History (service role only)
// ---------------------------------------------------------------------------

const HIST_COLS = "id, library, entry_id, workspace_id, version, snapshot, change, reason, changed_by, changed_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toHistory = (r: any): HistoryEntry => ({
  id: r.id, library: r.library, entryId: r.entry_id, workspaceId: r.workspace_id ?? null, version: r.version, snapshot: r.snapshot,
  change: r.change, reason: r.reason ?? null, changedBy: r.changed_by, changedAt: iso(r.changed_at)!,
});

/**
 * The earlier versions of one entry, oldest first. For a brand's own entries
 * (preferences, references, patterns) `brandCtx` is required and only that
 * brand's history is returned; techniques have no brand. A pattern's history
 * row carries the brand from its workspace_id or its scope (the database
 * fills it in, editing-knowledge.sql socia_ek_pattern_workspace).
 *
 * A pattern whose scope names no workspace of its owner (a shared pattern, or
 * a scope that is not "owner" or "owner:workspace") has no brand: its history
 * rows keep a null workspace_id and this function does not return them. That
 * is deliberate for now (no brand may read them, and nothing in SOCIA shows
 * them yet); reading them needs a separate server-only path when it is built.
 */
export async function listHistory(
  svc: Supa, library: HistoryEntry["library"], entryId: string, brandCtx?: Pick<BrandCtx, "ownerId" | "workspace">,
): Promise<StoreResult<HistoryEntry[]>> {
  let q = svc.from("editing_knowledge_history").select(HIST_COLS).eq("library", library).eq("entry_id", entryId);
  if (library !== "techniques") {
    const ws = brandCtx?.workspace?.id;
    if (!ws || !brandCtx?.ownerId) return fail("no_brand", "A brand's history is read for that brand only.");
    q = q.eq("workspace_id", ws);
  }
  const { data, error } = await q.order("changed_at", { ascending: true }).order("version", { ascending: true });
  if (error) return dbError(error);
  return { ok: true, data: (data ?? []).map(toHistory) };
}

function stripUndefined<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
