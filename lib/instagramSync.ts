// Instagram data sync: pull the connected account's real profile + recent
// posts and cache them on the user's instagram_connections row. Runs
// automatically right after OAuth connects, and re-runs when the cache
// goes stale. If the cache columns don't exist yet, the fetched snapshot
// is still returned in-memory so pages render real data either way.

import { timedFn } from "@/lib/timing";
import { scheduleBackground, onceEvery } from "@/lib/background";
import { hasSnapshot, writeDailySnapshot } from "./snapshotJob";
import { recordReelHistory } from "./reelHistory";
import { fetchCollabMedia, mergeCollab } from "./igCollab";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

// Media-level insights (Instagram Insights API; professional accounts).
// A key is present ONLY when Meta actually returned it — absence means
// "not provided", never zero.
export type IgMediaInsights = {
  views?: number;
  reach?: number;
  saved?: number; // media insight name is `saved` (account-level uses `saves`)
  shares?: number;
  total_interactions?: number;
  /** Reels only: average time a view lasted, in milliseconds. */
  ig_reels_avg_watch_time?: number;
  /** Reels only: percent of views that scrolled past within the first 3 seconds. Meta still marks it in development. */
  reels_skip_rate?: number;
};

/**
 * The numbers Instagram gives only for Reels (asked of a feed post, each is refused). Checked on a real account
 * 2026-12-21: watch time in milliseconds, skip rate as a percentage. Skip rate is still marked in development in
 * Meta's docs, so IG_SKIP_RATE=0 stops asking for it; a refusal costs one retry and the other numbers are kept.
 */
export function reelOnlyMetrics(env: Record<string, string | undefined> = process.env): string[] {
  return ["ig_reels_avg_watch_time", ...(env.IG_SKIP_RATE === "0" ? [] : ["reels_skip_rate"])];
}

export type IgMediaItem = {
  id?: string;
  caption?: string;
  media_type?: string;
  like_count?: number;
  comments_count?: number;
  timestamp?: string;
  permalink?: string;
  media_url?: string;
  thumbnail_url?: string; // video poster frame
  media_product_type?: string;
  /** Set on a collab post another account posted and this one joined as a
   *  collaborator (lib/igCollab.ts): that account's username. Its caption is
   *  theirs, and its numbers are the post's totals as shared with a collaborator. */
  collab_owner?: string;
  insights?: IgMediaInsights;
};

export type IgSnapshot = {
  /** Instagram user id of the account this snapshot describes. Pages use it
   *  to scope snapshot-history reads so accounts never mix. */
  ig_user_id: string | null;
  username: string | null;
  name: string | null;
  followers_count: number | null;
  media_count: number | null;
  biography: string | null;
  profile_picture_url: string | null;
  media: IgMediaItem[];
  last_synced_at: string | null;
  /** When Instagram last answered the posts read. Null when the last sync kept the posts it already had, or nobody noted it. */
  media_read_at?: string | null;
  /** false = the token lacks insights permission (reconnect needed);
   *  null = not checked yet. */
  insights_ok: boolean | null;
};

/** How old an account's data may get. Pages refresh it on view once it is
 *  older, and the background job (lib/igSyncJob.ts) keeps every account within
 *  it whether or not anyone opens SOCIA. */
export const SYNC_EVERY_MS = 30 * 60 * 1000;
const STALE_MS = SYNC_EVERY_MS;

/** Record today's exact follower total (one row per day) so follower history
 *  is real observations, never reconstructed.
 *
 *  Deliberately narrow. Account-level activity metrics (views, likes,
 *  comments, saves, shares) are NOT recorded here: `/me/insights` with
 *  `period=day` returns the value for the day *so far*, so a read taken at
 *  whatever time a sync happens is not a comparable daily total — charting a
 *  series of them would invent a trend out of sync timing. A follower count
 *  is a point-in-time total, which is valid whenever it is read, so that is
 *  the one thing this writes. True per-day activity comes only from Meta's
 *  historical daily series (see fetchDailySeries).
 *
 *  Best-effort: the table/columns may not exist yet. */
async function recordSnapshot(
  supabase: Supa,
  userId: string,
  igUserId: string | null,
  followers: number | null,
  extra: { follows?: number | null; media_count?: number | null } = {},
) {
  if (followers == null) return;
  const day = new Date().toISOString().slice(0, 10);
  try {
    // The first observation of a UTC day is the day's value (the scheduled
    // job takes it just after midnight), so a later page view never moves it.
    if (await hasSnapshot(supabase, userId, igUserId, day)) return;
    await writeDailySnapshot(supabase, userId, igUserId, day, {
      followers,
      follows: extra.follows ?? null,
      media_count: extra.media_count ?? null,
    });
  } catch {
    // history simply starts once the table exists
  }
}

const IG_V = "v23.0"; // keep on a currently supported Graph version

/** The post list's fields. media_product_type tells a Reel from a feed video, which the Reel-only numbers need. */
export const MEDIA_FIELDS = "id,caption,media_type,media_product_type,like_count,comments_count,timestamp,permalink,media_url,thumbnail_url";

/** What a post's insights request asks for: the usual five, and the Reel-only numbers last, for a Reel. */
export function mediaInsightMetrics(m: Pick<IgMediaItem, "media_product_type">, env?: Record<string, string | undefined>): string[] {
  return ["views", "reach", "saved", "shares", "total_interactions", ...(m.media_product_type === "REELS" ? reelOnlyMetrics(env) : [])];
}

/** Insights, requested tolerantly: try the metric bundle; when Meta rejects a
 *  metric for this account/media type, drop the offending metric and retry.
 *  Returns only the values Meta actually provided (empty data ≠ zero), plus
 *  the last permission-style error, if any. */
export async function fetchInsights(
  path: string,
  metrics: string[],
  extra: Record<string, string>,
  token: string,
): Promise<{ values: Record<string, number>; permissionError: string | null }> {
  let remaining = [...metrics];
  let permissionError: string | null = null;
  // One try per metric at most: a refusal that names no metric drops the last one, so the Reel-only numbers (asked
  // last) go first and the usual ones are kept as they were before those were added.
  for (let attempt = 0; attempt < metrics.length && remaining.length; attempt++) {
    const u = new URL(`https://graph.instagram.com/${IG_V}${path}`);
    u.searchParams.set("metric", remaining.join(","));
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    u.searchParams.set("access_token", token);
    let json: {
      data?: { name?: string; total_value?: { value?: number }; values?: { value?: number }[] }[];
      error?: { message?: string; code?: number };
    } | null = null;
    try {
      const res = await fetch(u, { signal: AbortSignal.timeout(10000) });
      json = await res.json();
    } catch {
      return { values: {}, permissionError };
    }
    if (json?.error) {
      const msg = json.error.message ?? "";
      if (json.error.code === 10 || /permission|scope/i.test(msg)) {
        permissionError = msg.slice(0, 200);
        return { values: {}, permissionError };
      }
      // "metric[N] must be one of ..." style rejection — drop named metrics.
      const bad = remaining.filter((m) => msg.includes(m));
      const next = bad.length ? remaining.filter((m) => !bad.includes(m)) : remaining.slice(0, -1);
      if (next.length === remaining.length) return { values: {}, permissionError };
      remaining = next;
      continue;
    }
    const values: Record<string, number> = {};
    for (const d of json?.data ?? []) {
      const v = d.total_value?.value ?? d.values?.[d.values.length - 1]?.value;
      if (d.name && typeof v === "number") values[d.name] = v;
    }
    return { values, permissionError };
  }
  return { values: {}, permissionError };
}

/** Meta returns a REAL daily time series for account-level metrics when you
 *  pass since/until (max ~30 days per request, ~2 years of retention). This
 *  is genuine per-day activity — not post totals — so it can be charted as a
 *  time series. Returns one entry per day, only for metrics Meta provided. */
export async function fetchDailySeries(
  token: string,
  days = 90,
): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  // Metrics Meta serves as a genuine period=day series. NOTE: `follower_count`
  // is NEW FOLLOWERS PER DAY (gains), not a running total — it is stored as
  // followers_gained and never treated as a follower-count snapshot.
  const METRICS = ["views", "reach", "follower_count"];
  const now = Math.floor(Date.now() / 1000);
  const CHUNK = 30 * 86400;

  for (let back = 0; back < days * 86400; back += CHUNK) {
    const until = now - back;
    const since = Math.max(until - CHUNK, now - days * 86400);
    if (since >= until) break;
    const u = new URL(`https://graph.instagram.com/${IG_V}/me/insights`);
    u.searchParams.set("metric", METRICS.join(","));
    u.searchParams.set("period", "day");
    u.searchParams.set("since", String(since));
    u.searchParams.set("until", String(until));
    u.searchParams.set("access_token", token);
    try {
      const res = await fetch(u, { signal: AbortSignal.timeout(12000) });
      const json = (await res.json()) as {
        data?: { name?: string; values?: { value?: number; end_time?: string }[] }[];
        error?: { message?: string };
      };
      if (json?.error || !json?.data) continue;
      for (const metric of json.data) {
        const name = metric.name;
        if (!name) continue;
        for (const v of metric.values ?? []) {
          if (typeof v.value !== "number" || !v.end_time) continue;
          // end_time is the boundary at the START of the following day (UTC).
          const day = new Date(new Date(v.end_time).getTime() - 43200000)
            .toISOString()
            .slice(0, 10);
          const row = out.get(day) ?? {};
          row[name === "follower_count" ? "followers_gained" : name] = v.value;
          out.set(day, row);
        }
      }
    } catch {
      // partial history is fine — we store whatever Meta returned
    }
  }
  return out;
}

/** `media` is null when the posts read failed (as opposed to an account with no posts). */
async function fetchFromInstagram(token: string): Promise<{
  profile: Record<string, unknown>;
  media: IgMediaItem[] | null;
} | null> {
  try {
    const profUrl = new URL(`https://graph.instagram.com/${IG_V}/me`);
    profUrl.searchParams.set(
      "fields",
      "username,name,biography,account_type,media_count,followers_count,follows_count,profile_picture_url",
    );
    profUrl.searchParams.set("access_token", token);

    const mediaUrl = new URL(`https://graph.instagram.com/${IG_V}/me/media`);
    mediaUrl.searchParams.set(
      "fields",
      MEDIA_FIELDS,
    );
    mediaUrl.searchParams.set("limit", "50");
    mediaUrl.searchParams.set("access_token", token);

    const [pRes, mRes] = await Promise.all([fetch(profUrl), fetch(mediaUrl)]);
    if (!pRes.ok) return null;
    const profile = await pRes.json();
    let media: IgMediaItem[] | null = null;
    if (mRes.ok) {
      const mJson = await mRes.json();
      media = Array.isArray(mJson.data) ? mJson.data : null;
    }
    return { profile, media };
  } catch {
    return null;
  }
}

function toSnapshot(
  profile: Record<string, unknown>,
  media: IgMediaItem[],
  syncedAt: string,
  igUserId: string | null = null,
): IgSnapshot {
  const status = profile.insights_status as { ok?: boolean } | undefined;
  return {
    insights_ok: typeof status?.ok === "boolean" ? status.ok : null,
    ig_user_id: igUserId,
    username: (profile.username as string) ?? null,
    name: (profile.name as string) ?? null,
    followers_count: (profile.followers_count as number) ?? null,
    media_count: (profile.media_count as number) ?? null,
    biography: (profile.biography as string) ?? null,
    profile_picture_url: (profile.profile_picture_url as string) ?? null,
    media,
    last_synced_at: syncedAt,
    media_read_at: (profile.media_read_at as string | null | undefined) ?? null,
  };
}

/** Daily history rows for ONE account. With multi-account, filtering by
 *  ig_user_id is what keeps two accounts' histories from blending into one
 *  chart; pre-migration (no column, single account) the filter falls away. */
export async function readDailySnapshots<T>(
  supabase: Supa,
  userId: string,
  igUserId: string | null,
  columns: string,
): Promise<T[]> {
  if (igUserId) {
    try {
      const { data, error } = await supabase
        .from("account_snapshots")
        .select(columns)
        .eq("user_id", userId)
        .eq("ig_user_id", igUserId)
        .order("day", { ascending: true })
        .limit(800);
      if (!error) return (data ?? []) as T[];
    } catch {
      // column may not exist yet
    }
  }
  const { data, error } = await supabase
    .from("account_snapshots")
    .select(columns)
    .eq("user_id", userId)
    .order("day", { ascending: true })
    .limit(800);
  if (error) throw error;
  return (data ?? []) as T[];
}

/** Which Brand Workspace the owner `userId` is reading through
 *  (profiles.active_workspace_id). null before the workspaces migration, or
 *  when the row cannot be read. */
async function ownerActiveWorkspaceId(supabase: Supa, userId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.from("profiles").select("active_workspace_id").eq("user_id", userId).maybeSingle();
    if (error) return null;
    return ((data as { active_workspace_id?: string | null } | null)?.active_workspace_id as string | null) ?? null;
  } catch {
    return null;
  }
}

/** The connection every read and write goes through: the account in the
 *  active Brand Workspace.
 *
 *  A workspace holds one Instagram account, so `workspace_id` names the row
 *  and is the source of truth. `is_active` is only the pointer that
 *  socia_set_active_workspace keeps in step with it, and is never trusted on
 *  its own: a workspace without an Instagram account leaves every row
 *  inactive, and a stale pointer would otherwise surface ANOTHER workspace's
 *  account here. Pass `workspaceId` when there is a request context
 *  (ctx.workspace?.id ?? null); leave it undefined to look the owner's active
 *  workspace up.
 *
 *  An account paused by a plan downgrade (plan_suspended_at set) is never
 *  returned: its data is kept but not read. Tolerant of the pre-migration
 *  worlds where workspace_id, plan_suspended_at, or is_active does not exist
 *  yet and a user has exactly one row. */
export async function getActiveConnection(
  supabase: Supa,
  userId: string,
  fields: string,
  workspaceId?: string | null,
): Promise<Record<string, unknown> | null> {
  // 1) Brand Workspaces: the row in the active workspace, or nothing. There is
  //    deliberately no fallback to a row from another workspace — a new
  //    workspace starts with no Instagram account until one is connected in it.
  const wsId = workspaceId === undefined ? await ownerActiveWorkspaceId(supabase, userId) : workspaceId;
  if (wsId) {
    try {
      const { data, error } = await supabase
        .from("instagram_connections")
        .select(fields)
        .eq("user_id", userId)
        .eq("workspace_id", wsId)
        .is("plan_suspended_at", null)
        .limit(1);
      if (!error) return data?.[0] ?? null;
    } catch {
      // workspace_id is not on this table yet (migration half-run): the
      // pre-workspaces paths below still answer
    }
  }
  // 2) Pre-workspaces, post-is_active: the active, not-suspended row. When no
  //    row is flagged active, mirror the legacy single-row fallback, still
  //    never a paused one.
  try {
    const { data, error } = await supabase
      .from("instagram_connections")
      .select(fields)
      .eq("user_id", userId)
      .eq("is_active", true)
      .is("plan_suspended_at", null)
      .limit(1);
    if (error) throw error;
    if (data?.length) return data[0];
    const { data: any1, error: err1 } = await supabase
      .from("instagram_connections")
      .select(fields)
      .eq("user_id", userId)
      .is("plan_suspended_at", null)
      .limit(1);
    if (err1) throw err1;
    return any1?.[0] ?? null;
  } catch {
    // plan_suspended_at may not exist yet: fall through
  }
  // 3) is_active exists but plan_suspended_at does not.
  try {
    const { data, error } = await supabase
      .from("instagram_connections")
      .select(fields)
      .eq("user_id", userId)
      .eq("is_active", true)
      .limit(1);
    if (!error && data?.length) return data[0];
    if (error) throw error;
  } catch {
    // is_active may not exist yet — fall through to the single-row world
  }
  // 4) Pre-migration single-row world.
  const { data } = await supabase
    .from("instagram_connections")
    .select(fields)
    .eq("user_id", userId)
    .limit(1);
  return data?.[0] ?? null;
}

/** Fetch fresh data from Instagram and cache it. Returns the snapshot, or null
 *  if there's no usable connection. Cache write is best-effort. */
async function syncInstagramImpl(supabase: Supa, userId: string, workspaceId?: string | null): Promise<IgSnapshot | null> {
  const conn = (await getActiveConnection(
    supabase,
    userId,
    "access_token, username, ig_user_id",
    workspaceId,
  )) as { access_token?: string; username?: string; ig_user_id?: string } | null;
  if (!conn?.access_token) return null;
  const token = conn.access_token;
  const igId = conn.ig_user_id ?? null;

  const fetched = await fetchFromInstagram(token);
  if (!fetched) return null;
  // A failed posts read keeps the posts from the last good sync rather than
  // storing "no posts", which every screen would show as 0.
  let media = fetched.media;
  if (media == null) {
    const prev = (await getActiveConnection(supabase, userId, "media", workspaceId).catch(() => null)) as { media?: unknown } | null;
    media = Array.isArray(prev?.media) ? (prev.media as IgMediaItem[]) : [];
  }
  const fresh = { profile: fetched.profile, media };

  const now = new Date().toISOString();

  // Per-media insights (views/reach/saved/shares) — tolerant per metric, and
  // a key exists only when Meta returned it (absence ≠ zero).
  let permissionError: string | null = null;
  await Promise.all(
    fresh.media.map(async (m) => {
      if (!m.id) return;
      const r = await fetchInsights(
        `/${m.id}/insights`,
        mediaInsightMetrics(m),
        {},
        token,
      );
      if (r.permissionError) permissionError = r.permissionError;
      if (Object.keys(r.values).length) m.insights = r.values as IgMediaInsights;
    }),
  );

  // Stored with the cached profile so the UI can distinguish "token lacks the
  // insights permission — reconnect" from "metric not provided".
  (fresh.profile as Record<string, unknown>).insights_status = {
    ok: permissionError == null,
    error: permissionError,
    checked_at: now,
  };

  // Kept posts are not today's: whoever dates a post's numbers (lib/planOutcomesLoad.ts) needs to know.
  (fresh.profile as Record<string, unknown>).media_read_at = fetched.media ? now : null;

  // Today's numbers for each recent Reel, kept so its growth can be read later
  // (lib/reelHistory.ts). Before collab posts are merged in: those are not this account's.
  if (fetched.media) await recordReelHistory(supabase, userId, igId ?? null, fresh.media);

  // Collab posts this account joined (another account posted them). Added
  // after the insights pass: their insights belong to the account that posted.
  const collab = await fetchCollabMedia(token);
  if (collab.ok) fresh.media = mergeCollab(fresh.media, collab.media);
  (fresh.profile as Record<string, unknown>).collab_status = collab.ok
    ? { ok: true, count: collab.media.length, checked_at: now }
    : { ok: false, error: collab.error.slice(0, 300), code: collab.code, checked_at: now };
  console.log("[ig-collab]", JSON.stringify({ account: igId, ok: collab.ok, ...(collab.ok ? { count: collab.media.length } : { code: collab.code, error: collab.error.slice(0, 200) }) }));

  const snap = toSnapshot(fresh.profile, fresh.media, now, igId);

  // Persist (best-effort — works once the cache columns exist).
  try {
    let upd = supabase
      .from("instagram_connections")
      .update({
        username: snap.username ?? conn.username,
        profile: fresh.profile,
        media: fresh.media,
        followers_count: snap.followers_count,
        media_count: snap.media_count,
        last_synced_at: now,
      })
      .eq("user_id", userId);
    // Post-migration a user can hold several rows; target this account's.
    if (igId) upd = upd.eq("ig_user_id", igId);
    await upd;
  } catch {
    // cache columns may not exist yet; the in-memory snapshot still serves
  }

  // Backfill Meta's own daily series first, then today's exact snapshot, so
  // the observed follower total (socia_snapshot) always wins for today.
  //
  // Meta's series is the ONLY source of truth for per-day activity, so each
  // backfilled day writes every activity column explicitly — a metric Meta
  // did not return is written as null rather than left alone. That clears
  // values an earlier build recorded from sync-time counter reads, which were
  // never comparable daily totals.
  try {
    // Meta keeps about two years of daily history. Pull a year the first time
    // (or while the stored series is still short), then top up recent days.
    // Counted per account: a second Instagram account (another brand) has
    // its own history, so the first account's days must not skip its backfill.
    let storedDays = 0;
    try {
      let cq = supabase
        .from("account_snapshots")
        .select("day", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("source", "instagram_api");
      if (igId) cq = cq.eq("ig_user_id", igId);
      const { count, error } = await cq;
      storedDays = error ? 0 : count ?? 0;
    } catch {
      // count is only an optimisation
    }
    const series = await fetchDailySeries(token, storedDays < 60 ? 365 : 35);
    if (series.size) {
      const rows = [...series.entries()].map(([day, vals]) => ({
        user_id: userId,
        day,
        views: vals.views ?? null,
        reach: vals.reach ?? null,
        followers_gained: vals.followers_gained ?? null,
        total_interactions: null,
        likes: null,
        comments: null,
        saves: null,
        shares: null,
        profile_views: null,
        accounts_engaged: null,
        source: "instagram_api",
        retrieved_at: now,
      }));
      // Per-account history first; pre-migration falls back to per-user.
      let error = null;
      if (igId) {
        ({ error } = await supabase
          .from("account_snapshots")
          .upsert(rows.map((r) => ({ ...r, ig_user_id: igId })), {
            onConflict: "user_id,ig_user_id,day",
          }));
      }
      if (!igId || error) {
        ({ error } = await supabase
          .from("account_snapshots")
          .upsert(rows, { onConflict: "user_id,day" }));
      }
      if (error) {
        // extended columns may be missing — try the bare shape
        await supabase
          .from("account_snapshots")
          .upsert(
            rows.map((r) => ({ user_id: r.user_id, day: r.day })),
            { onConflict: "user_id,day" },
          );
      }
    }
  } catch {
    // history simply stays as far back as previous syncs recorded
  }

  await recordSnapshot(supabase, userId, igId, snap.followers_count, {
    follows: (fresh.profile.follows_count as number | undefined) ?? null,
    media_count: snap.media_count,
  });

  return snap;
}

/** Read the cached snapshot of the ACTIVE account, auto-syncing when stale
 *  or never synced. */
async function getIgSnapshotImpl(supabase: Supa, userId: string, workspaceId?: string | null): Promise<IgSnapshot | null> {
  // Try the full row first (cache columns may not exist yet).
  const row = (await getActiveConnection(
    supabase,
    userId,
    "ig_user_id, username, access_token, profile, media, followers_count, media_count, last_synced_at",
    workspaceId,
  )) as {
    ig_user_id?: string;
    username?: string;
    access_token?: string;
    profile?: Record<string, unknown> | null;
    media?: unknown;
    followers_count?: number | null;
    media_count?: number | null;
    last_synced_at?: string | null;
  } | null;

  if (row && row.access_token && row.profile === undefined && row.followers_count === undefined) {
    // Cache columns missing entirely — live sync every load.
    return syncInstagram(supabase, userId, workspaceId);
  }
  if (!row?.access_token) {
    // The select may have failed on missing cache columns; last resort.
    const base = await getActiveConnection(supabase, userId, "access_token", workspaceId);
    if (!base?.access_token) return null;
    return syncInstagram(supabase, userId, workspaceId);
  }

  const stale =
    !row.last_synced_at || Date.now() - new Date(row.last_synced_at).getTime() > STALE_MS;
  const neverSynced = !row.profile && row.followers_count == null;
  if (stale) {
    // A page already has a snapshot to render: serve it and refresh after the
    // response (its "updated … ago" stays truthful). Only a connection that
    // has never synced, or a caller with no request to defer to (jobs),
    // waits for Instagram here.
    if (neverSynced) {
      const fresh = await syncInstagram(supabase, userId, workspaceId);
      if (fresh) return fresh;
    } else if (onceEvery(`ig-sync:${userId}:${row.ig_user_id ?? ""}`, 60_000)) {
      if (!scheduleBackground("syncInstagram", () => syncInstagram(supabase, userId, workspaceId))) {
        const fresh = await syncInstagram(supabase, userId, workspaceId);
        if (fresh) return fresh;
      }
    }
    // else: another render within the last minute already refreshed (or is
    // refreshing) this account; the cached snapshot is what there is.
  }

  if (neverSynced) return null; // never synced successfully

  await recordSnapshot(supabase, userId, row.ig_user_id ?? null, row.followers_count ?? null, {
    follows: ((row.profile as Record<string, unknown> | null)?.follows_count as number | undefined) ?? null,
    media_count: row.media_count ?? null,
  });

  const cachedStatus = (row.profile as Record<string, unknown> | null)?.insights_status as
    | { ok?: boolean }
    | undefined;

  return {
    insights_ok: typeof cachedStatus?.ok === "boolean" ? cachedStatus.ok : null,
    ig_user_id: row.ig_user_id ?? null,
    username: row.username ?? null,
    name: (row.profile as Record<string, unknown> | null)?.name as string | null ?? null,
    followers_count: row.followers_count ?? null,
    media_count: row.media_count ?? null,
    biography: (row.profile as Record<string, unknown> | null)?.biography as string | null ?? null,
    profile_picture_url:
      ((row.profile as Record<string, unknown> | null)?.profile_picture_url as string | null) ??
      null,
    media: Array.isArray(row.media) ? (row.media as IgMediaItem[]) : [],
    last_synced_at: row.last_synced_at ?? null,
    media_read_at: ((row.profile as Record<string, unknown> | null)?.media_read_at as string | null | undefined) ?? null,
  };
}

/** getIgSnapshot, logged when slow (lib/timing.ts). */
export const getIgSnapshot = timedFn("getIgSnapshot", getIgSnapshotImpl);

/** syncInstagram, logged when slow (lib/timing.ts). */
export const syncInstagram = timedFn("syncInstagram", syncInstagramImpl);
