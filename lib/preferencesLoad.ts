// The content preferences' reads and writes (the pure part is lib/preferences.ts). Worked out and saved by the
// welcome's POST (lib/welcomeSetupLoad.ts) and by the daily run (lib/intel/dailyRun.ts), so a brand gets them
// whether or not anyone watches the welcome. No AI. The posts column is the one heavy read: it is read only when the
// preferences are missing, or what they rest on (the account's post count and the onboarding answers, lib/preferences.ts
// preferencesKey) changed, or they are older than PREFS_MAX_AGE_DAYS. Server only.
import type { Ctx } from "./context";
import { brandWorkspace } from "./context";
import { scopeToWorkspace } from "./workspaces";
import { buildPreferences, preferencesKey, preferencesOld, readPreferences, type ContentPreferences } from "./preferences";
import type { IgMediaItem } from "./instagramSync";
import type { BrandDetail } from "./profile";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/** Tries at a compare-and-set save before giving up. */
const SAVE_TRIES = 3;

const wsOf = (ctx: Ctx) => ctx.workspace?.id ?? null;
/** The brand's own row: its workspace, or the owner's profile for the default brand. */
const brandRow = (ctx: Ctx) => {
  const ws = brandWorkspace(ctx);
  return { table: ws ? "workspaces" : "profiles", mine: (q: Supa) => (ws ? q.eq("owner_id", ctx.ownerId).eq("id", ws.id) : q.eq("user_id", ctx.ownerId)) };
};

/** The Instagram posts SOCIA holds for the brand's account (`igUserId`, or its only one): the heavy read. */
export async function readIgMedia(ctx: Ctx, igUserId: string | null): Promise<IgMediaItem[]> {
  let q = scopeToWorkspace(ctx.client.from("instagram_connections").select("media").eq("user_id", ctx.ownerId), wsOf(ctx));
  if (igUserId) q = q.eq("ig_user_id", igUserId);
  const { data, error } = await q.limit(1);
  if (error) throw new Error(`posts unreadable: ${error.message}`);
  const media = ((data ?? []) as { media?: unknown }[])[0]?.media;
  return Array.isArray(media) ? (media as IgMediaItem[]) : [];
}

/** The brand's time zone for the posting time: the owner's own, from their browser (brand_detail.timezone). */
export async function brandTimezone(ctx: Ctx, detail: BrandDetail): Promise<string | null> {
  if (!brandWorkspace(ctx)) return detail.timezone ?? null;
  const { data } = await ctx.client.from("profiles").select("brand_detail").eq("user_id", ctx.ownerId).maybeSingle();
  return ((data as { brand_detail?: BrandDetail | null } | null)?.brand_detail?.timezone) ?? null;
}

/**
 * Saves the preferences on the brand's own row. A compare-and-set on the row's updated_at (the repo's pattern,
 * lib/commentDrafts.ts, lib/growthEngine/since.ts): the details are read, the preferences set, and the write lands only
 * if nobody saved the row in between; otherwise it reads again, at most SAVE_TRIES times. A writer that doesn't move
 * updated_at can't be seen by this check; every brand writer in the repo does.
 */
export async function savePreferences(ctx: Ctx, p: ContentPreferences): Promise<boolean> {
  const { table, mine } = brandRow(ctx);
  for (let i = 0; i < SAVE_TRIES; i++) {
    const { data, error } = await mine(ctx.client.from(table).select("brand_detail, updated_at")).maybeSingle();
    if (error || !data) {
      if (error) console.error("[preferences] read", error.message);
      return false;
    }
    const row = data as { brand_detail?: BrandDetail | null; updated_at?: string | null };
    const next: BrandDetail = { ...(row.brand_detail ?? {}), preferences: p };
    const update = mine(ctx.client.from(table).update({ brand_detail: next, updated_at: new Date().toISOString() }));
    const { data: hit, error: werr } = await (row.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", row.updated_at)).select("updated_at");
    if (werr) {
      console.error("[preferences] save", werr.message);
      return false;
    }
    if (((hit ?? []) as unknown[]).length) return true;
  }
  return false;
}

export type PreferencesRefresh = "unchanged" | "saved" | "failed";

/**
 * For the daily run: works out and saves the brand's preferences when they are missing, when what they rest on
 * changed, or when they are old; otherwise reads nothing more than the brand's row and its account's post count.
 */
export async function refreshPreferences(ctx: Ctx, now = new Date()): Promise<PreferencesRefresh> {
  const { table, mine } = brandRow(ctx);
  const [brand, igRes] = await Promise.all([
    mine(ctx.client.from(table).select("brand_detail")).maybeSingle(),
    scopeToWorkspace(ctx.client.from("instagram_connections").select("ig_user_id, media_count, is_active, plan_suspended_at").eq("user_id", ctx.ownerId), wsOf(ctx)).limit(10),
  ]);
  if (brand.error || !brand.data || igRes.error) return "failed";
  const detail = ((brand.data as { brand_detail?: BrandDetail | null }).brand_detail ?? {}) as BrandDetail;
  const rows = ((igRes.data ?? []) as { ig_user_id?: string | null; media_count?: number | null; is_active?: boolean | null; plan_suspended_at?: string | null }[]).filter((r) => !r.plan_suspended_at);
  const ig = rows.find((r) => r.is_active === true) ?? rows[0] ?? null;
  const key = preferencesKey({ mediaCount: typeof ig?.media_count === "number" ? ig.media_count : null, growth: detail.growth ?? null });
  const saved = readPreferences(detail.preferences);
  if (saved && saved.key === key && !preferencesOld(saved, now)) return "unchanged";
  const media = ig ? await readIgMedia(ctx, ig.ig_user_id ?? null) : [];
  const tz = await brandTimezone(ctx, detail).catch(() => null);
  const p = buildPreferences({ media, growth: detail.growth ?? null, tz, now, key });
  return (await savePreferences(ctx, p)) ? "saved" : "failed";
}
