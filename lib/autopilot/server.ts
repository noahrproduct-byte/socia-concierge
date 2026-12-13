// Autopilot's reads and writes. Settings and opportunities are written only with the service role, after the route
// or the job checked the plan, the role and the brand (supabase/autopilot.sql gives the browser read access to its
// owner's rows only). Footage is read from studio_clips, scoped to the brand like every Studio read.
import { createServiceClient } from "@/lib/supabase/service";
import { scopeToWorkspace } from "@/lib/workspaces";
import { libraryObservations, isVerdict, type LibraryRow, type Observation, type Verdict } from "./observations";
import { oppFromRow, samePlanTitle, settingsFromRow, type AutopilotSettings, type Opportunity } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** supabase/autopilot.sql hasn't run: the tables or the new columns are missing. */
export const isMissing = (e: unknown): boolean => /relation .* does not exist|PGRST205|PGRST204|Could not find the|column .* does not exist|42703|42P01/i.test(String((e as { message?: string; code?: string })?.message ?? "") + " " + String((e as { code?: string })?.code ?? ""));

export const SETUP_HINT = "Autopilot needs its database tables. Run supabase/autopilot.sql in the Supabase SQL editor.";

/** The exact brand: a row for the default brand (no workspace) is never matched by a workspace's query or the other way round. */
const exactBrand = <T>(q: T, wsId: string | null): T => (wsId ? (q as Supa).eq("workspace_id", wsId) : (q as Supa).is("workspace_id", null));

export function svcOrNull(): Supa | null {
  return createServiceClient();
}

export async function readSettings(client: Supa, ownerId: string, wsId: string | null): Promise<{ settings: AutopilotSettings; id: string | null }> {
  const { data, error } = await exactBrand(client.from("autopilot_settings").select("*").eq("user_id", ownerId), wsId).limit(1);
  if (error) throw error;
  const row = (data ?? [])[0] as Record<string, unknown> | undefined;
  return { settings: settingsFromRow(row), id: row ? String(row.id) : null };
}

/** Insert or update the brand's row. `patch` is snake_case and already bounded (types.ts settingsPatch). */
export async function writeSettings(svc: Supa, ownerId: string, wsId: string | null, patch: Record<string, unknown>): Promise<AutopilotSettings> {
  const now = new Date().toISOString();
  const { id, settings } = await readSettings(svc, ownerId, wsId);
  const turningOn = patch.mode && patch.mode !== "off" && settings.mode === "off";
  const row: Record<string, unknown> = { ...patch, updated_at: now, ...(turningOn ? { enabled_at: now } : {}) };
  // A change of mode, preferences or reuse is an event: the library is looked at again with the new rules.
  if (Object.keys(patch).some((k) => k !== "notify")) row.library_changed_at = now;
  if (id) {
    const { data, error } = await svc.from("autopilot_settings").update(row).eq("id", id).eq("user_id", ownerId).select("*").single();
    if (error) throw error;
    return settingsFromRow(data);
  }
  const { data, error } = await svc.from("autopilot_settings").insert({ user_id: ownerId, workspace_id: wsId, ...row }).select("*").single();
  if (error) throw error;
  return settingsFromRow(data);
}

/**
 * The event hook: footage arrived, finished analysis, was replaced or removed, or results came in. Marks the brand's
 * library changed so the next job run looks at it once; never throws and does nothing while Autopilot is off or not
 * set up, so the Studio routes that call it behave exactly as before.
 */
export async function noteLibraryChanged(ownerId: string, wsId: string | null): Promise<void> {
  try {
    const svc = svcOrNull();
    if (!svc) return;
    await exactBrand(svc.from("autopilot_settings").update({ library_changed_at: new Date().toISOString() }).eq("user_id", ownerId).neq("mode", "off"), wsId);
  } catch { /* Autopilot not set up: nothing to do */ }
}

/** A clip was deleted: it leaves every opportunity that planned to use it (its observations went with the clip row). */
export async function forgetClip(ownerId: string, wsId: string | null, clipId: string): Promise<void> {
  try {
    const svc = svcOrNull();
    if (!svc) return;
    const { data } = await exactBrand(svc.from("autopilot_opportunities").select("id, status, clip_ids, beats").eq("user_id", ownerId).contains("clip_ids", [clipId]), wsId);
    for (const r of (data ?? []) as { id: string; status: string; clip_ids: string[]; beats: { clipId?: string }[] }[]) {
      // An idea waiting to be made loses a clip it needed: it stops being made until discovery looks at it again.
      const open = ["ready", "almost", "needs_footage", "low_quality", "failed"].includes(r.status);
      await svc.from("autopilot_opportunities").update({
        ...(open ? { status: "stale", reason: "A clip it used was deleted. SOCIA will look at it again with your other footage." } : {}),
        clip_ids: r.clip_ids.filter((c) => c !== clipId),
        beats: (Array.isArray(r.beats) ? r.beats : []).filter((b) => b?.clipId !== clipId),
        updated_at: new Date().toISOString(),
      }).eq("id", r.id).eq("user_id", ownerId);
    }
    await noteLibraryChanged(ownerId, wsId);
  } catch { /* not set up */ }
}

const LIBRARY_COLS = "id, project_id, fingerprint, name, duration_s, created_at, updated_at, card, frames, feedback, status, purged_at";
export const LIBRARY_LIMIT = 300;

/** A project's state, as far as reading its clips goes. */
export type ReadState = { status: string | null; autopilot: string | null; progressAt: string | null; updatedAt: string | null; error: string | null; hasYield: boolean };

/** How long a reading run may go without writing progress before it is taken as stopped. */
export const READING_STALE_MS = 10 * 60_000;
/** How long Autopilot footage may wait for the job to start reading it (after 10 minutes, about one batch a run), from its last upload. */
export const QUEUE_MS = 60 * 60_000;
/** How long a clip may stay registered (its upload under way) before it is taken as never uploaded. */
export const UPLOAD_GRACE_MS = 30 * 60_000;
/** Uploads that never finished are mentioned for a week, then left alone. */
const NOT_UPLOADED_FOR_MS = 7 * 24 * 3_600_000;

/** `next`: what Content Studio offers for that project ("again": Add more clips, then Understand again; "start": Understand this footage; "stopped": a run that stopped partway, then Read again. Content Studio offers that after 90 s without progress, sooner than READING_STALE_MS here). */
export type Unread = { count: number; projects: { id: string; count: number; failed: boolean; error: string | null; next: "again" | "start" | "stopped" }[] };
export type ReadingSplit = { pending: number; unread: Unread; notUploaded: number };

/**
 * Clips without a card, by what is happening to them. Reading (`pending`): their project's run is writing progress
 * now, or they are Autopilot footage the job starts within its window. Not read (`unread`): everything else that was
 * uploaded, such as clips a run ran out of time for, couldn't read, or a run that failed; nothing reads those again
 * on its own. Not uploaded: registered clips whose upload never finished (no reading can read them). A clip still
 * uploading is in none. Every "reading" ends within a fixed window, so the page never says it forever. Pure.
 */
export function readingSplit(rows: (Pick<LibraryRow, "card" | "status" | "project_id" | "created_at" | "fingerprint"> & { updated_at?: string | null })[], projects: Map<string, ReadState>, now = Date.now()): ReadingSplit {
  let pending = 0, notUploaded = 0;
  // Footage that did arrive somewhere (re-added after a failed upload): its failed copy is not mentioned.
  const arrived = new Set(rows.filter((r) => r.card || r.status === "uploaded" || r.status === "ready").map((r) => r.fingerprint));
  const unread = new Map<string, number>();
  const ago = (iso: string | null | undefined) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? now - t : Infinity; };
  for (const r of rows) {
    if (r.card) continue;
    if (r.status === "registered") { const a = ago(r.created_at); if (a >= UPLOAD_GRACE_MS && a < NOT_UPLOADED_FOR_MS && !arrived.has(r.fingerprint)) notUploaded++; continue; }
    if (r.status !== "uploaded" && r.status !== "ready") continue;
    const p = projects.get(r.project_id);
    const running = p?.status === "understanding" && ago(p.progressAt) < READING_STALE_MS;
    const queued = p?.autopilot === "footage" && p.status === "collecting" && Math.min(ago(p.updatedAt), ago(r.updated_at)) < QUEUE_MS;
    if (running || queued) pending++;
    else unread.set(r.project_id, (unread.get(r.project_id) ?? 0) + 1);
  }
  const list = Array.from(unread.entries()).map(([id, count]) => {
    const p = projects.get(id);
    const next = p?.status === "understanding" ? "stopped" as const : p?.hasYield ? "again" as const : "start" as const;
    return { id, count, failed: p?.status === "failed", error: p?.status === "failed" ? p.error ?? null : null, next };
  }).sort((a, b) => b.count - a.count);
  return { pending, notUploaded, unread: { count: list.reduce((n, x) => n + x.count, 0), projects: list.slice(0, 5) } };
}

/**
 * The brand's footage library as observations: every understood clip of the brand (Studio's and Autopilot's), one
 * per piece of footage, without the copies Autopilot put in the videos it made. Also how many videos each piece of
 * footage is already in (any project with a made video counts).
 */
export async function readLibrary(client: Supa, ownerId: string, wsId: string | null): Promise<{ observations: Observation[]; pending: number; unread: Unread; notUploaded: number; rows: LibraryRow[] }> {
  const videoProjects = await scopeToWorkspace(client.from("studio_projects").select("id").eq("user_id", ownerId).eq("autopilot", "video"), wsId)
    .then((r: { data: { id: string }[] | null; error: unknown }) => (r.error ? [] : (r.data ?? []).map((x) => x.id)), () => []);
  const skip = new Set<string>(videoProjects);
  let q = scopeToWorkspace(client.from("studio_clips").select(LIBRARY_COLS).eq("user_id", ownerId).is("purged_at", null), wsId).order("created_at", { ascending: false }).limit(LIBRARY_LIMIT);
  let res = await q;
  if (res.error && isMissing(res.error)) {
    // Before supabase/autopilot.sql: no feedback column yet.
    q = scopeToWorkspace(client.from("studio_clips").select(LIBRARY_COLS.replace(", feedback", "")).eq("user_id", ownerId).is("purged_at", null), wsId).order("created_at", { ascending: false }).limit(LIBRARY_LIMIT);
    res = await q;
  }
  if (res.error) throw res.error;
  const rows = ((res.data ?? []) as LibraryRow[]).filter((r) => !skip.has(r.project_id));
  const { data: builds } = await scopeToWorkspace(client.from("studio_builds").select("project_id").eq("user_id", ownerId), wsId).limit(2000);
  const madeIn = new Map<string, number>();
  for (const b of (builds ?? []) as { project_id: string }[]) madeIn.set(b.project_id, (madeIn.get(b.project_id) ?? 0) + 1);
  const { data: allClips } = madeIn.size
    ? await client.from("studio_clips").select("project_id, fingerprint").eq("user_id", ownerId).in("project_id", Array.from(madeIn.keys()).slice(0, 500))
    : { data: [] };
  const used = new Map<string, number>();
  const counted = new Set<string>();
  for (const c of (allClips ?? []) as { project_id: string; fingerprint: string }[]) {
    const k = `${c.fingerprint}:${c.project_id}`;
    if (counted.has(k)) continue;
    counted.add(k);
    used.set(c.fingerprint, (used.get(c.fingerprint) ?? 0) + 1);
  }
  // Whether each card-less clip is being read: its project's state. Unreadable: nothing is claimed either way.
  const waiting = Array.from(new Set(rows.filter((r) => !r.card).map((r) => r.project_id)));
  const states = new Map<string, ReadState>();
  let split: ReadingSplit = { pending: 0, notUploaded: 0, unread: { count: 0, projects: [] } };
  if (waiting.length) {
    const { data: ps, error: pe } = await client.from("studio_projects").select("id, status, autopilot, progress, updated_at, error, has_yield:yield->summary").eq("user_id", ownerId).in("id", waiting.slice(0, 300));
    if (!pe) {
      for (const p of (ps ?? []) as { id: string; status?: string | null; autopilot?: string | null; progress?: { updatedAt?: string } | null; updated_at?: string | null; error?: string | null; has_yield?: unknown }[]) {
        states.set(p.id, { status: p.status ?? null, autopilot: p.autopilot ?? null, progressAt: p.progress?.updatedAt ?? null, updatedAt: p.updated_at ?? null, error: p.error ?? null, hasYield: p.has_yield != null });
      }
      split = readingSplit(rows, states);
    }
  }
  return { observations: libraryObservations(rows, used), ...split, rows };
}

export async function readOpportunities(client: Supa, ownerId: string, wsId: string | null): Promise<Opportunity[]> {
  const { data, error } = await exactBrand(client.from("autopilot_opportunities").select("*").eq("user_id", ownerId), wsId).order("updated_at", { ascending: false }).limit(100);
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(oppFromRow);
}

/** The brand's newest plan, its posts as the discovery prompt lists them. */
export async function latestPlan(client: Supa, ownerId: string, wsId: string | null): Promise<{ planId: string; posts: { index: number; title: string; hook: string; format: string }[] } | null> {
  const { data } = await scopeToWorkspace(client.from("plans").select("id, data").eq("user_id", ownerId), wsId).order("created_at", { ascending: false }).limit(1);
  const row = (data ?? [])[0] as { id: string; data?: { weeklyPlan?: { title?: string; concept?: string; hook?: string; format?: string }[] } } | undefined;
  if (!row?.data?.weeklyPlan?.length) return null;
  return {
    planId: row.id,
    posts: row.data.weeklyPlan.slice(0, 14).map((p, index) => ({ index, title: String(p.title ?? p.concept ?? "").slice(0, 120), hook: String(p.hook ?? "").slice(0, 160), format: String(p.format ?? "").slice(0, 40) })),
  };
}

/**
 * Put the draft Autopilot made on the planned post it matches, so the Planner links to it. Only when the post at
 * that index still carries the planned title and has no Autopilot draft yet; best effort, never throws.
 */
export async function linkPlanItem(svc: Supa, ownerId: string, wsId: string | null, ref: { planId: string; index: number; title: string }, projectId: string): Promise<boolean> {
  try {
    const { data } = await scopeToWorkspace(svc.from("plans").select("id, data").eq("user_id", ownerId).eq("id", ref.planId), wsId).limit(1);
    const row = (data ?? [])[0] as { id: string; data?: { weeklyPlan?: Record<string, unknown>[] } } | undefined;
    const items = row?.data?.weeklyPlan;
    const item = Array.isArray(items) ? items[ref.index] : null;
    if (!row || !item || item.autopilot) return false;
    if (!samePlanTitle(ref.title, item.title ?? item.concept)) return false;
    const weeklyPlan = items!.map((p, i) => (i === ref.index ? { ...p, autopilot: { project: projectId, at: new Date().toISOString() } } : p));
    const { error } = await scopeToWorkspace(svc.from("plans").update({ data: { ...row.data, weeklyPlan } }).eq("user_id", ownerId).eq("id", row.id), wsId);
    return !error;
  } catch {
    return false;
  }
}

/** The customer's word on a clip, on every copy of the same footage in this brand. Returns false when the clip isn't theirs. */
export async function setClipFeedback(svc: Supa, ownerId: string, wsId: string | null, clipId: string, verdict: Verdict | null): Promise<boolean> {
  const { data } = await scopeToWorkspace(svc.from("studio_clips").select("fingerprint").eq("user_id", ownerId).eq("id", clipId), wsId).limit(1);
  const fp = (data ?? [])[0]?.fingerprint as string | undefined;
  if (!fp) return false;
  const feedback = verdict && isVerdict(verdict) ? { verdict, at: new Date().toISOString() } : null;
  const { error } = await scopeToWorkspace(svc.from("studio_clips").update({ feedback }).eq("user_id", ownerId).eq("fingerprint", fp), wsId);
  if (error) throw error;
  await noteLibraryChanged(ownerId, wsId);
  return true;
}

/** Credits Autopilot spent for this brand this month (spends less refunds), from the shared credit ledger. */
/**
 * Automatic videos charged since `since`, from the credit ledger: one entry per attempt whose spend falls in the
 * window, net of its own refund (a refund of an earlier spend is ignored). Manual makes ("manual:" refs) never match.
 * Null when the ledger can't be read: callers hold rather than treat it as nothing spent.
 */
async function autoSpends(svc: Supa, ownerId: string, wsId: string | null, since: Date): Promise<number[] | null> {
  const { data, error } = await svc.from("credit_ledger").select("amount, ref_id, created_at").eq("user_id", ownerId).eq("ref_kind", "autopilot").like("ref_id", `${brandKey(wsId)}:%`).gte("created_at", since.toISOString());
  if (error) return null;
  const net = new Map<string, { spent: boolean; sum: number }>();
  for (const r of (data ?? []) as { amount: number; ref_id: string }[]) {
    const e = net.get(r.ref_id) ?? { spent: false, sum: 0 };
    if ((r.amount ?? 0) < 0) e.spent = true;
    e.sum += r.amount ?? 0;
    net.set(r.ref_id, e);
  }
  return Array.from(net.values()).filter((e) => e.spent && e.sum < 0).map((e) => -e.sum);
}

/** Credits automatic videos used this calendar month (UTC); null when the ledger can't be read. */
export async function spentThisMonth(svc: Supa, ownerId: string, wsId: string | null, now = new Date()): Promise<number | null> {
  const rows = await autoSpends(svc, ownerId, wsId, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  return rows == null ? null : rows.reduce((a, n) => a + n, 0);
}

/**
 * The ledger reference of one creation attempt: the brand, the opportunity and the moment the attempt claimed it, so
 * a retried job charges once and a failed attempt is refunded exactly. A video the customer asked for themselves is
 * prefixed "manual:" and doesn't count against the Autopilot budget.
 */
export const brandKey = (wsId: string | null) => wsId ?? "default";
export const creditRefId = (wsId: string | null, oppId: string, startedAt: string, manual = false) => `${manual ? "manual:" : ""}${brandKey(wsId)}:${oppId}:${Date.parse(startedAt) || 0}`;

/** Monday 00:00 UTC of this week. */
export function weekStart(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

/** Automatic videos charged for this brand this week (Monday UTC), refunded ones and manual makes left out; null when unreadable. */
export async function startedThisWeek(svc: Supa, ownerId: string, wsId: string | null, now = new Date()): Promise<number | null> {
  const rows = await autoSpends(svc, ownerId, wsId, weekStart(now));
  return rows == null ? null : rows.length;
}
