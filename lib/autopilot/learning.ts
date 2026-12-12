// What Autopilot learns: the customer's decisions (which kinds of video they dismiss and which they keep) and, once
// Autopilot's videos are published, how they did against the account's own usual post (lib/postResults.ts, the same
// measure the Calendar shows). It is handed to the next discovery pass as patterns, never as rules: an explicit
// preference the customer set always wins, and nothing here claims a cause. A result counts only once it has settled
// (SETTLE_HOURS) and the account has enough posts for a median; two settled videos of a kind before anything is said.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Opportunity } from "./types";
import { typeLabel } from "./types";
import type { ScheduledPost } from "@/lib/scheduling";
import { loadDestinationsLite, loadMeasureSources } from "@/lib/planOutcomesLoad";
import { destinationLine, PLATFORM_NAME } from "@/lib/postResults";
import type { Platform } from "@/lib/publishing/types";
import type { DestinationLite } from "@/lib/planOutcomes";
import { scopeToWorkspace } from "@/lib/workspaces";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** One published Autopilot video with a settled result against the account's median. */
export type SettledResult = { kind: string; platform: Platform; multiplier: number };

export type Learning = {
  /** kind -> how many the customer dismissed / how many were made (kept) */
  dismissed: Record<string, number>;
  made: Record<string, number>;
  /** "platform|kind" -> settled published videos that did at least as well as that platform's usual post, and those that did less well. Platforms are never pooled: each measures differently. */
  results: Record<string, { above: number; below: number }>;
};

/** A kind needs this many settled results before Autopilot says anything about it. */
export const MIN_RESULTS = 3;

/** "platform|kind" back into a platform name and a kind. */
function splitKey(key: string): { platform: string; kind: string } {
  const i = key.indexOf("|");
  const p = key.slice(0, i) as Platform;
  return { platform: PLATFORM_NAME[p] ?? p, kind: key.slice(i + 1) };
}

export function learningFrom(opps: Pick<Opportunity, "kind" | "status">[], settled: SettledResult[] = []): Learning {
  const dismissed: Record<string, number> = {}, made: Record<string, number> = {};
  for (const o of opps) {
    const k = o.kind ?? "other";
    if (o.status === "dismissed") dismissed[k] = (dismissed[k] ?? 0) + 1;
    if (o.status === "created") made[k] = (made[k] ?? 0) + 1;
  }
  const results: Learning["results"] = {};
  for (const r of settled) {
    const key = `${r.platform}|${r.kind}`;
    const e = results[key] ?? { above: 0, below: 0 };
    if (r.multiplier >= 1) e.above++; else e.below++;
    results[key] = e;
  }
  return { dismissed, made, results };
}

/**
 * Settled results of Autopilot's published videos: made idea -> its build -> the post it was published as -> the
 * platform's numbers SOCIA already stores. Each platform a video went to is its own result (a video's best platform
 * never stands in for the others). Anything not yet published, without a publish time, still settling, deleted or
 * without a baseline is left out, never counted as a result. Throws when a read fails, so the caller keeps what it had.
 */
export async function settledResults(svc: Supa, ownerId: string, wsId: string | null, opps: Pick<Opportunity, "kind" | "status" | "buildId">[], now = new Date()): Promise<SettledResult[]> {
  const kindByBuild = new Map<string, string>();
  for (const o of opps) if (o.status === "created" && o.buildId) kindByBuild.set(o.buildId, o.kind ?? "other");
  if (!kindByBuild.size) return [];
  const { data: builds, error: e1 } = await scopeToWorkspace(svc.from("studio_builds").select("id, post_id").eq("user_id", ownerId).in("id", Array.from(kindByBuild.keys()).slice(0, 100)).not("post_id", "is", null), wsId);
  if (e1) throw e1;
  const kindByPost = new Map<string, string>();
  for (const b of (builds ?? []) as { id: string; post_id: string }[]) kindByPost.set(b.post_id, kindByBuild.get(b.id) ?? "other");
  if (!kindByPost.size) return [];
  const { data: postRows, error: e2 } = await scopeToWorkspace(svc.from("scheduled_posts").select("*").eq("user_id", ownerId).in("id", Array.from(kindByPost.keys())), wsId);
  if (e2) throw e2;
  const posts = (postRows ?? []) as ScheduledPost[];
  if (!posts.length) return [];
  const dests = await loadDestinationsLite(svc, posts.map((p) => p.id));
  const sources = await loadMeasureSources(svc, ownerId, wsId, posts, dests);
  const out: SettledResult[] = [];
  for (const p of posts) {
    const published: DestinationLite[] = dests.filter((d) => d.postId === p.id && d.status === "published" && d.externalPostId);
    // A post from before destinations existed: its Instagram media, as the Calendar reads it.
    if (!published.length && p.status === "published" && p.published_media_id) published.push({ postId: p.id, platform: "instagram", status: "published", externalPostId: p.published_media_id, publishedAt: p.updated_at, permalink: p.permalink, deletedAt: p.deleted_at ?? null, deletedResult: null });
    for (const d of published) {
      if (!d.publishedAt || d.deletedAt) continue;
      const r = destinationLine({ ...d, externalPostId: d.externalPostId! }, sources, now);
      if (!r.measured || r.early || r.multiplier == null) continue;
      out.push({ kind: kindByPost.get(p.id) ?? "other", platform: d.platform, multiplier: r.multiplier });
    }
  }
  return out;
}

/** Decisions always; results only when they could be read (null otherwise, so the last results shown are kept). */
export async function readLearning(svc: Supa, ownerId: string, wsId: string | null, opps: Opportunity[], now = new Date()): Promise<Learning & { resultsRead: boolean }> {
  const settled = await settledResults(svc, ownerId, wsId, opps, now).catch(() => null);
  return { ...learningFrom(opps, settled ?? []), resultsRead: settled != null };
}

/** Lines for the discovery prompt. Two or more of a kind before anything is said: one decision is not a pattern. */
export function learnedLines(l: Learning): string[] {
  const out: string[] = [];
  const dis = Object.entries(l.dismissed).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (dis.length) out.push(`The customer dismissed several ${dis.map(([k, n]) => `${typeLabel(k).toLowerCase()} (${n})`).join(", ")} ideas; propose those only when the footage is clearly strong.`);
  const kept = Object.entries(l.made).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (kept.length) out.push(`Videos the customer kept: ${kept.map(([k, n]) => `${typeLabel(k).toLowerCase()} (${n})`).join(", ")}.`);
  for (const [key, r] of Object.entries(l.results)) {
    const n = r.above + r.below;
    if (n < MIN_RESULTS) continue;
    const { platform, kind } = splitKey(key);
    out.push(`Published ${typeLabel(kind).toLowerCase()} posts from Autopilot on ${platform}: ${r.above} of ${n} did at least as well as the account's usual ${platform} post once settled. Observed in ${n} posts; it shows what happened, not what caused it.`);
  }
  return out;
}

/**
 * The same results for the customer, in plain words, shown with what SOCIA has read about the business. Only kinds
 * with at least MIN_RESULTS settled videos; never a prediction.
 */
export function resultLines(l: Learning): string[] {
  return Object.entries(l.results)
    .filter(([, r]) => r.above + r.below >= MIN_RESULTS)
    .sort((a, b) => (b[1].above + b[1].below) - (a[1].above + a[1].below))
    .slice(0, 6)
    .map(([key, r]) => {
      const n = r.above + r.below;
      const { platform, kind } = splitKey(key);
      return `${typeLabel(kind)} on ${platform}: ${r.above} of ${n} published Autopilot posts did at least as well as your usual ${platform} post.`;
    });
}
