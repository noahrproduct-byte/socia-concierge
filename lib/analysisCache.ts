// Analyse once, reuse everywhere (docs/finance/analysis-reuse-map.md): what a
// model or a recogniser already found about a piece of content, kept under the
// content's own identity so the next request for the same content does not pay
// again. Server only: every call takes the service client.
//
// The rows live in niche_trends, the key/value cache SOCIA already has
// (supabase/schema.sql), so this needs no new table. Its row policy lets a
// signed-in session touch only keys that start with its own id
// (supabase/plans-security-fix.sql), and none of these keys do: only the
// service role reads or writes them.
//
// Every key belongs to one customer: "<prefix>:<version>:<owner>:<scope...>:<subject>", where the subject is
// "ig:<short code>" (an Instagram post) or "file:<fingerprint>" (a file). The owner and any scope (a brand) are
// always taken from the request's signed-in context, never from what a request sends; the subject may come from a
// request, so it is held to a strict pattern first. A row is therefore only ever read for the customer whose
// request made it: nothing one customer sends can reach another's answer.
// The version is part of every key: a changed prompt or shape is a new key, so
// it is paid for again and the old rows age out.
//
// Only a good result is written: a failed or unreadable attempt leaves nothing,
// so it is tried again next time. Rows past their age are not read, and are
// deleted every night (pruneAnalysisCache, from app/api/jobs/studio-purge).

import { trackEvent } from "@/lib/events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

const SHORT_CODE = /^[A-Za-z0-9_-]{5,40}$/;
const FINGERPRINT = /^[a-f0-9]{16,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PART = /^[a-z0-9_-]{1,40}$/i;

/** The subject of a key: an Instagram short code, else a content fingerprint; null when neither is valid. */
export function subjectOf(v: { code?: unknown; fingerprint?: unknown }): string | null {
  if (typeof v.code === "string" && SHORT_CODE.test(v.code)) return `ig:${v.code}`;
  if (typeof v.fingerprint === "string" && FINGERPRINT.test(v.fingerprint)) return `file:${v.fingerprint}`;
  return null;
}

/**
 * One customer's key: prefix, version, the owner, any scope parts (a brand, a hash), then the subject (subjectOf).
 * Null when any part is not what it should be, so nothing badly formed is ever asked for or written.
 */
export function ownerKey(prefix: string, version: string, ownerId: string | null | undefined, scope: string[], subject: string | null): string | null {
  if (!PART.test(prefix) || !PART.test(version) || !ownerId || !UUID.test(ownerId) || !subject) return null;
  if (!scope.every((s) => PART.test(s))) return null;
  if (!/^(ig:[A-Za-z0-9_-]{5,40}|file:[a-f0-9]{16,128})$/.test(subject)) return null;
  return [prefix, version, ownerId.toLowerCase(), ...scope, subject].join(":");
}

/** Read in parts: the keys travel in the request's address. */
const READ_AT_ONCE = 50;

/**
 * The rows on record for `keys`, younger than `maxAgeMs`, by key. Anything that can't be read (no table, no
 * service client, an error) is an empty answer: the caller then pays, as it did before this cache.
 */
export async function readAnalysisCache<T>(svc: Svc | null, keys: string[], maxAgeMs: number, now: Date = new Date()): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  const wanted = Array.from(new Set(keys.filter(Boolean)));
  if (!svc || !wanted.length) return out;
  const cut = now.getTime() - maxAgeMs;
  try {
    for (let i = 0; i < wanted.length; i += READ_AT_ONCE) {
      const { data, error } = await svc.from("niche_trends").select("niche, data, updated_at").in("niche", wanted.slice(i, i + READ_AT_ONCE));
      if (error) return out;
      for (const r of (data ?? []) as { niche: string; data: unknown; updated_at: string | null }[]) {
        const at = r.updated_at ? Date.parse(r.updated_at) : NaN;
        if (!Number.isFinite(at) || at < cut || r.data == null) continue;
        out.set(r.niche, r.data as T);
      }
    }
  } catch {
    return out;
  }
  return out;
}

/** Keeps good results. Best effort: a row that can't be written is paid for again next time, nothing else. */
export async function writeAnalysisCache(svc: Svc | null, rows: { key: string; data: unknown }[], now: Date = new Date()): Promise<boolean> {
  const good = rows.filter((r) => r.key && r.data != null && typeof r.data === "object");
  if (!svc || !good.length) return false;
  try {
    const at = now.toISOString();
    const { error } = await svc.from("niche_trends").upsert(good.map((r) => ({ niche: r.key, data: r.data, updated_at: at })), { onConflict: "niche" });
    return !error;
  } catch {
    return false;
  }
}

/** Every prefix kept here, and how long a row is kept: rows carrying an owner's id are gone within this plus a day. */
export const ANALYSIS_CACHE_PREFIXES = ["cover-style", "ref-breakdown"] as const;
export const ANALYSIS_CACHE_MAX_AGE_MS = 30 * 86_400_000;

/**
 * Deletes every row of every prefix older than ANALYSIS_CACHE_MAX_AGE_MS (all versions). Run from the nightly job
 * (app/api/jobs/studio-purge, supabase/studio-purge-cron.sql), so expiry does not depend on traffic. The reads above
 * already ignore rows past their age. Returns the prefixes that could not be pruned (empty when all were).
 */
export async function pruneAnalysisCache(svc: Svc | null, now: Date = new Date()): Promise<string[]> {
  if (!svc) return [...ANALYSIS_CACHE_PREFIXES];
  const before = new Date(now.getTime() - ANALYSIS_CACHE_MAX_AGE_MS).toISOString();
  const failed: string[] = [];
  for (const prefix of ANALYSIS_CACHE_PREFIXES) {
    try {
      const { error } = await svc.from("niche_trends").delete().like("niche", `${prefix}:%`).lt("updated_at", before);
      if (error) failed.push(prefix);
    } catch {
      failed.push(prefix);
    }
  }
  return failed;
}

/**
 * Notes that a request was answered from what was kept, with no provider call, so the savings can be counted
 * (product_events "analysis_reused", props.reused = true). Best effort, never throws.
 */
export function noteReused(ownerId: string | null | undefined, feature: string, props: Record<string, unknown> = {}): void {
  if (!ownerId) return;
  void trackEvent(null, ownerId, "analysis_reused", { reused: true, feature, ...props }).catch(() => undefined);
}
