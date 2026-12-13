// What Autopilot learns: the customer's decisions (which kinds of video they dismiss and which they keep) and, once
// Autopilot's videos are published, how they did against the account's own usual post (lib/postResults.ts, the same
// measure the Calendar shows). It is handed to the next discovery pass as patterns, never as rules: an explicit
// preference the customer set always wins, and nothing here claims a cause. A result counts only once it has settled
// (SETTLE_HOURS) and the account has enough posts for a median; two settled videos of a kind before anything is said.
import { goesOut } from "./goingOut";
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

/** A published Autopilot video's own post on one platform, to be measured. */
type Measured = { kind: string; d: DestinationLite };

/**
 * A video posted outside SOCIA, linked by the person: the planned post that holds Autopilot's draft was marked
 * "Already posted" by choosing the post from the connected account (lib/planPosted.ts, source "platform"). That is
 * the person's own match, so it is measured; a pasted link or a mark without a chosen post is not, and nothing is
 * ever matched by guessing. Pure.
 */
export function plannedPostResults(
  opps: Pick<Opportunity, "kind" | "status" | "projectId" | "planRef">[],
  plans: Map<string, { autopilot?: { project: string } | null; posted?: { source?: string; platform?: string; mediaId?: string; publishedAt?: string; at?: string } | null }[]>,
): Measured[] {
  const out: Measured[] = [];
  for (const o of opps) {
    if (o.status !== "created" || !o.projectId || !o.planRef) continue;
    const item = plans.get(o.planRef.planId)?.[o.planRef.index];
    const posted = item?.posted;
    if (!item || item.autopilot?.project !== o.projectId || !posted || posted.source !== "platform" || !posted.mediaId || !posted.platform) continue;
    if (!["instagram", "facebook", "youtube", "tiktok"].includes(posted.platform)) continue;
    out.push({
      kind: o.kind ?? "other",
      d: { postId: `plan:${o.planRef.planId}:${o.planRef.index}`, platform: posted.platform as DestinationLite["platform"], status: "published", externalPostId: posted.mediaId, publishedAt: posted.publishedAt ?? null, permalink: null, deletedAt: null, deletedResult: null },
    });
  }
  return out;
}

/**
 * A draft that isn't part of a plan, linked on the Autopilot page to the post it became: only a post the person chose
 * from the brand's own account (source "platform", checked on the server when linked). Pure.
 */
export function linkedPostResults(opps: Pick<Opportunity, "id" | "kind" | "status" | "posted">[]): Measured[] {
  const out: Measured[] = [];
  for (const o of opps) {
    const p = o.posted;
    if (o.status !== "created" || !p || p.source !== "platform" || !p.mediaId || !p.platform) continue;
    out.push({ kind: o.kind ?? "other", d: { postId: `autopilot:${o.id}`, platform: p.platform, status: "published", externalPostId: p.mediaId, publishedAt: p.publishedAt ?? null, permalink: p.url ?? null, deletedAt: null, deletedResult: null } });
  }
  return out;
}

/** One result per post: the same post linked twice (in the Planner and here, or published through SOCIA too) counts once. Pure. */
export function onePerPost(measured: Measured[]): Measured[] {
  const seen = new Set<string>();
  return measured.filter((m) => {
    const k = `${m.d.platform}:${m.d.externalPostId}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Settled results of Autopilot's published videos. Two ways a video is known to be published: through SOCIA (made
 * idea -> its build -> the post it went out as), or outside SOCIA with the person's own link (plannedPostResults
 * for a planned post, linkedPostResults for one linked on the Autopilot page).
 * Each platform a video went to is its own result (a video's best platform never stands in for the others).
 * Anything not yet published, without a publish time, still settling, deleted or without a baseline is left out,
 * never counted as a result. Throws when a read fails, so the caller keeps what it had.
 */
export async function settledResults(svc: Supa, ownerId: string, wsId: string | null, opps: Pick<Opportunity, "id" | "kind" | "status" | "buildId" | "projectId" | "planRef" | "posted">[], now = new Date()): Promise<SettledResult[]> {
  const kindByBuild = new Map<string, string>();
  for (const o of opps) if (o.status === "created" && o.buildId) kindByBuild.set(o.buildId, o.kind ?? "other");
  if (!kindByBuild.size) return [];
  const asked = new Set(Array.from(kindByBuild.keys()).slice(0, 100));
  const { data: builds, error: e1 } = await scopeToWorkspace(svc.from("studio_builds").select("id, post_id").eq("user_id", ownerId).in("id", Array.from(asked)).not("post_id", "is", null), wsId);
  if (e1) throw e1;
  const kindByPost = new Map<string, string>();
  for (const b of (builds ?? []) as { id: string; post_id: string }[]) kindByPost.set(b.post_id, kindByBuild.get(b.id) ?? "other");
  const measured: Measured[] = [];
  let posts: ScheduledPost[] = [];
  if (kindByPost.size) {
    const { data: postRows, error: e2 } = await scopeToWorkspace(svc.from("scheduled_posts").select("*").eq("user_id", ownerId).in("id", Array.from(kindByPost.keys())), wsId);
    if (e2) throw e2;
    posts = (postRows ?? []) as ScheduledPost[];
    const dests = posts.length ? await loadDestinationsLite(svc, posts.map((p) => p.id)) : [];
    for (const p of posts) {
      const published: DestinationLite[] = dests.filter((d) => d.postId === p.id && d.status === "published" && d.externalPostId);
      // A post from before destinations existed: its Instagram media, as the Calendar reads it.
      if (!published.length && p.status === "published" && p.published_media_id) published.push({ postId: p.id, platform: "instagram", status: "published", externalPostId: p.published_media_id, publishedAt: p.updated_at, permalink: p.permalink, deletedAt: p.deleted_at ?? null, deletedResult: null });
      for (const d of published) measured.push({ kind: kindByPost.get(p.id) ?? "other", d });
    }
  }
  // Videos made for a planned post and not published through SOCIA: the person's own "Already posted" link.
  // Built via SOCIA only when its post is going out through SOCIA (lib/autopilot/goingOut.ts): a kept Calendar draft
  // is not, so its own "Already posted" link still counts.
  const statusOf = new Map(posts.map((p) => [p.id, p.status] as const));
  const builtViaSocia = new Set(((builds ?? []) as { id: string; post_id: string }[]).filter((b) => goesOut(statusOf.get(b.post_id))).map((b) => b.id));
  // Only builds that were looked up and found unpublished through SOCIA: one never looked up is never counted twice.
  const unpublished = opps.filter((o) => o.status === "created" && o.buildId && asked.has(o.buildId) && !builtViaSocia.has(o.buildId));
  // A draft linked on the Autopilot page counts from that link; a planned one from the Planner's (one record each).
  measured.push(...linkedPostResults(unpublished));
  const outside = unpublished.filter((o) => !o.posted && o.planRef && o.projectId);
  const planIds = Array.from(new Set(outside.map((o) => o.planRef!.planId))).slice(0, 20);
  if (planIds.length) {
    const { data: planRows, error: e3 } = await scopeToWorkspace(svc.from("plans").select("id, data").eq("user_id", ownerId).in("id", planIds), wsId);
    if (e3) throw e3;
    const plans = new Map(((planRows ?? []) as { id: string; data?: { weeklyPlan?: unknown[] } }[]).map((r) => [r.id, (Array.isArray(r.data?.weeklyPlan) ? r.data!.weeklyPlan : []) as never[]] as const));
    measured.push(...plannedPostResults(outside, plans));
  }
  const unique = onePerPost(measured);
  if (!unique.length) return [];
  const sources = await loadMeasureSources(svc, ownerId, wsId, posts, unique.map((m) => m.d));
  const out: SettledResult[] = [];
  for (const { kind, d } of unique) {
    if (!d.publishedAt || d.deletedAt || !d.externalPostId) continue;
    const r = destinationLine({ ...d, externalPostId: d.externalPostId }, sources, now);
    if (!r.measured || r.early || r.multiplier == null) continue;
    out.push({ kind, platform: d.platform, multiplier: r.multiplier });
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
