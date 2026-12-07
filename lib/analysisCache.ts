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
// Two kinds of key, built by the caller from content it already holds, never
// taken from a request as they are:
//   - public:  "<prefix>:<version>:ig:<short code>", a fact about a public
//     Instagram post, one row for every brand and customer. Nothing about a
//     brand may be in it.
//   - private: "<prefix>:<version>:file:<owner>:<fingerprint>", a customer's
//     own file. The owner is part of the key, so it is never read for another.
// The version is part of every key: a changed prompt or shape is a new key, so
// it is paid for again and the old rows age out.
//
// Only a good result is written: a failed or unreadable attempt leaves nothing,
// so it is tried again next time. Rows past their age are not read and are
// pruned (pruneAnalysisCache), at most once an hour per server.

import { trackEvent } from "@/lib/events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Svc = any;

const SHORT_CODE = /^[A-Za-z0-9_-]{5,40}$/;
const FINGERPRINT = /^[a-f0-9]{16,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PART = /^[a-z0-9_-]{1,40}$/i;

/** A public post's key, or null when the code is not an Instagram short code. */
export function publicKey(prefix: string, version: string, shortCode: string | null | undefined): string | null {
  if (!PART.test(prefix) || !PART.test(version) || !shortCode || !SHORT_CODE.test(shortCode)) return null;
  return `${prefix}:${version}:ig:${shortCode}`;
}

/** A customer's own file's key, or null when either part is not what it should be. */
export function privateKey(prefix: string, version: string, ownerId: string | null | undefined, fingerprint: string | null | undefined): string | null {
  if (!PART.test(prefix) || !PART.test(version) || !ownerId || !UUID.test(ownerId) || !fingerprint || !FINGERPRINT.test(fingerprint)) return null;
  return `${prefix}:${version}:file:${ownerId.toLowerCase()}:${fingerprint}`;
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

const lastPrune = new Map<string, number>();
const PRUNE_EVERY_MS = 3_600_000;

/**
 * Deletes this prefix's rows older than `maxAgeMs` (every version), at most once an hour per server and prefix.
 * The read above already ignores them; this keeps the table from holding them.
 */
export async function pruneAnalysisCache(svc: Svc | null, prefix: string, maxAgeMs: number, now: Date = new Date()): Promise<void> {
  if (!svc || !PART.test(prefix)) return;
  const last = lastPrune.get(prefix) ?? 0;
  if (now.getTime() - last < PRUNE_EVERY_MS) return;
  lastPrune.set(prefix, now.getTime());
  try {
    await svc.from("niche_trends").delete().like("niche", `${prefix}:%`).lt("updated_at", new Date(now.getTime() - maxAgeMs).toISOString());
  } catch { /* the next prune tries again */ }
}

/** For tests: forget when each prefix was last pruned. */
export const resetPruneClock = () => lastPrune.clear();

/**
 * Notes that a request was answered from what was kept, with no provider call, so the savings can be counted
 * (product_events "analysis_reused", props.reused = true). Best effort, never throws.
 */
export function noteReused(ownerId: string | null | undefined, feature: string, props: Record<string, unknown> = {}): void {
  if (!ownerId) return;
  void trackEvent(null, ownerId, "analysis_reused", { reused: true, feature, ...props }).catch(() => undefined);
}
