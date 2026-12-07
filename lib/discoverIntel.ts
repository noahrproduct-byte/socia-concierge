// Two things Discover's background read (lib/discoverRead.ts) now does after reading and judging accounts
// (Noah, 2026-11-24):
//   topUpCompetitors   adds accounts SOCIA found to the roster, as many as the person added (lib/competitorTopUp.ts);
//   judgeTrending      says which recent Reels belong to the brand's niche, for Trending (lib/trendNiche.ts).
// Neither charges the person's credits: what they cost is SOCIA's, counted in the owner's AI spend and stopped by
// the plan's monthly AI ceiling like every other background read. Server only.
import type { Ctx } from "@/lib/context";
import { brandWorkspace } from "@/lib/context";
import { canUseFeature, getEntitlements, getLimit } from "@/lib/entitlements";
import { listTracked } from "@/lib/trackedCompetitors";
import { competitorScopeId } from "@/lib/workspaces";
import { igCompetitorRows } from "@/lib/igCompetitorData";
import { createServiceClient } from "@/lib/supabase/service";
import { dismissedHandles } from "@/lib/competitorAutoPick";
import { brandKind } from "@/lib/discoverRules";
import { median } from "@/lib/metrics";
import { getProfile, type BrandDetail } from "@/lib/profile";
import { currentDetail, freshDetail } from "@/lib/intel/understandLoad";
import { updateWorkspace } from "@/lib/workspaces";
import { ownAccounts } from "@/lib/ownAccounts";
import { isOwnAccount } from "@/lib/ownAccounts";
import { aiBudgetDenied } from "@/lib/aiSpend";
import { anthropic, modelFor, effortFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { fitOf, sameStyle, styleKey, type StyleMemory } from "@/lib/discoverStyle";
import { chooseTopUp, openAutoSlots, topUpReason, type TopUpCandidate } from "@/lib/competitorTopUp";
import { NICHE_SCHEMA, NICHE_SYSTEM, TERMS_SCHEMA, TERMS_SYSTEM, judgmentsFrom, nicheInput, nicheTerms, sanitizeNiche, termsDue, termsFrom, toJudge, withJudgments, withTerms, type NicheInput, type TrendNicheStore } from "@/lib/trendNiche";
import { recentPool, trendingFor } from "@/lib/discoverTrending";
import { businessFrom } from "@/lib/discoverAdaptServer";
import { profileKey } from "@/lib/discoverAdapt";

const DAY = 86_400_000;

/**
 * Add SOCIA's picks to the roster: accounts it has read and judged to fit, past the quality bar, never one the
 * person removed, never past the plan's limit. Returns the handles added. Best effort.
 */
export async function topUpCompetitors(ctx: Ctx, memory: StyleMemory, candidates: string[], now: Date): Promise<string[]> {
  const svc = createServiceClient();
  if (!svc || !candidates.length) return [];
  try {
    const cwid = await competitorScopeId(ctx.client, ctx.workspace?.id);
    // Without the removals table a removal can't be respected, so nothing is added (as autoPickCompetitors does).
    const dismissed = await dismissedHandles(svc, ctx.ownerId, cwid);
    if (!dismissed) return [];
    const [ent, tracked, mine, profile] = await Promise.all([
      getEntitlements(ctx.client, ctx.ownerId),
      listTracked<{ handle: string; platform: string; added_by: string | null }>(ctx.client, ctx.ownerId, "handle, platform, added_by", { workspaceId: cwid }),
      ownAccounts(ctx.client, ctx.ownerId).catch(() => null),
      getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
    ]);
    const limit = getLimit(ent, "competitors");
    const auto = tracked.filter((t) => t.added_by === "socia").length;
    const open = openAutoSlots(tracked.length - auto, auto, limit);
    if (open <= 0) return [];
    const g = profile?.brand_detail?.growth;
    const app = brandKind({ accountType: g?.account_type ?? null, name: profile?.brand_name ?? null, niche: profile?.niche ?? null, about: [profile?.brand_detail?.description, g?.business?.offer] }).app;
    const rows = await igCompetitorRows(ctx.client, ctx.ownerId, candidates, false, { max: candidates.length, cacheOnly: true });
    const since = now.getTime() - 60 * DAY;
    const list: TopUpCandidate[] = rows.competitors.filter((c) => c.found).map((c) => {
      const media = c.media ?? [];
      const videos = media.filter((m) => m.mediaType === "VIDEO");
      const views = videos.map((m) => m.views).filter((v): v is number => v != null);
      const usual = views.length >= 3 ? median(views) : null;
      const key = styleKey("instagram", c.handle);
      return {
        handle: c.handle, name: c.displayName ?? null, fit: fitOf(memory, key, now), followers: c.followers ?? null,
        medianViews: usual, engagement: c.engagementRate ?? null, postsPerWeek: c.postsPerWeek ?? null,
        recentReels: videos.filter((m) => !m.timestamp || Date.parse(m.timestamp) >= since).length,
        breakouts: usual ? views.filter((v) => v >= usual * 3).length : 0,
        sameStyle: sameStyle(memory.accounts[key], memory.own), app,
      };
    }).filter((c) => !(mine && isOwnAccount(mine, { handle: c.handle, name: c.name })));
    const skip = new Set([...tracked.map((t) => t.handle.toLowerCase()), ...dismissed]);
    const added: string[] = [];
    for (const c of chooseTopUp(list, open, skip)) {
      // The same privileged add the Track button uses: the plan's limit is checked in the same call.
      const { data, error } = await svc.rpc("socia_add_competitor", cwid
        ? { p_user: ctx.ownerId, p_workspace: cwid, p_platform: "instagram", p_handle: c.handle, p_limit: limit }
        : { p_user: ctx.ownerId, p_platform: "instagram", p_handle: c.handle, p_limit: limit });
      if (error) break;
      const row = (Array.isArray(data) ? data[0] : data) as { added?: boolean } | null;
      if (!row?.added) break;
      let mark = svc.from("tracked_competitors").update({ added_by: "socia", pick_reason: topUpReason(c) })
        .eq("user_id", ctx.ownerId).eq("platform", "instagram").eq("handle", c.handle);
      if (cwid) mark = mark.eq("workspace_id", cwid);
      await mark;
      added.push(c.handle);
    }
    if (added.length) console.log(`[discover/top-up] ${ctx.ownerId} added ${added.length} (open ${open})`);
    return added;
  } catch (e) {
    console.error("[discover/top-up]", (e as Error)?.message ?? e);
    return [];
  }
}

/** The accounts that stand for the brand's niche: its tracked competitors, and suggestions judged in its niche. */
export function nicheHandlesFrom(tracked: string[], others: string[], memory: StyleMemory | null, now: Date): Set<string> {
  const h = (x: string) => x.replace(/^@/, "").toLowerCase();
  const fits = (x: string) => { const f = memory ? fitOf(memory, styleKey("instagram", h(x)), now) : null; return f === "competitor" || f === "niche"; };
  return new Set([...tracked.map(h), ...others.filter(fits).map(h)]);
}

/** The brand's Trending niche judgments, word list and business profile key, for ranking (lib/trendNiche.ts). */
export function trendNicheOf(detail: BrandDetail | null, niche: string | null, name: string | null, nicheHandles: Set<string>): NicheInput & { business: string[] } {
  const business = businessFrom(detail, niche, name);
  const profile = profileKey(business);
  const store = sanitizeNiche((detail as { trendNiche?: unknown } | null)?.trendNiche);
  return { store, profile, business, terms: nicheTerms(store, profile, niche), nicheHandles };
}

async function saveNiche(ctx: Ctx, change: (store: TrendNicheStore | null) => TrendNicheStore): Promise<void> {
  // The 2026-11-24 adaptability scores (trendFit) are no longer read: dropped when the niche checks are saved.
  const { trendFit: _old, ...fresh } = (await freshDetail(ctx)) as BrandDetail & { trendFit?: unknown };
  const next = { ...fresh, trendNiche: change(sanitizeNiche((fresh as { trendNiche?: unknown }).trendNiche)) } as BrandDetail;
  const ws = brandWorkspace(ctx);
  if (ws) await updateWorkspace(ctx.client, ctx.ownerId, ws.id, { brand_detail: next });
  else await ctx.client.from("profiles").upsert({ user_id: ctx.ownerId, brand_detail: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
}

async function jsonCall(ctx: Ctx, kind: "trend_niche" | "trend_terms", system: string, schema: unknown, content: string): Promise<unknown> {
  // The usage row's feature and the registry task have the same name here.
  const model = modelFor(kind);
  const res = await anthropic.messages.create({
    model, max_tokens: TASKS[kind].maxTokens, system,
    output_config: { format: { type: "json_schema", schema }, ...effortFor(model, TASKS[kind].effort) },
    messages: [{ role: "user", content }],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  recordAiUsage(ctx.ownerId, kind, res, { task: kind });
  const r = res as { content: { type: string; text?: string }[]; stop_reason?: string; usage?: { input_tokens?: number; output_tokens?: number } };
  console.log(`[discover/${kind}] in=${r.usage?.input_tokens ?? 0} out=${r.usage?.output_tokens ?? 0} stop=${r.stop_reason ?? ""}`);
  if (r.stop_reason === "max_tokens") return null;
  const block = r.content.find((b) => b.type === "text");
  try { return JSON.parse((block?.text ?? "").replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()); } catch { return null; }
}

/**
 * Trending's niche check for this brand (lib/trendNiche.ts): the niche's word list when it's missing or old, then
 * one fast, text-only call on the recent Reels not judged yet, kept on the brand row. Skipped when the owner's
 * monthly AI ceiling is reached. Returns how many Reels were judged.
 */
export async function judgeTrending(ctx: Ctx, nicheHandles: Set<string>, now: Date): Promise<number> {
  if (!process.env.ANTHROPIC_API_KEY) return 0;
  if (await aiBudgetDenied(ctx.ownerId).catch(() => null)) return 0;
  try {
    // Trending is a paid-plan section: nothing is checked for a brand that can't see it.
    if (!canUseFeature(await getEntitlements(ctx.client, ctx.ownerId), "niche_intelligence")) return 0;
    const [detail, profile, mine] = await Promise.all([
      currentDetail(ctx).catch(() => null),
      getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
      ownAccounts(ctx.client, ctx.ownerId).catch(() => null),
    ]);
    let n = trendNicheOf(detail, profile?.niche ?? null, profile?.brand_name ?? null, nicheHandles);
    if (!n.business.length) return 0;
    if (termsDue(n.store, n.profile, now)) {
      const terms = termsFrom(await jsonCall(ctx, "trend_terms", TERMS_SYSTEM, TERMS_SCHEMA, `# The business\n${n.business.join("\n")}`));
      if (terms.length) {
        await saveNiche(ctx, (s) => withTerms(s, n.profile, terms, now));
        n = { ...n, store: withTerms(n.store, n.profile, terms, now), terms };
      }
    }
    const pool = await recentPool(now, { ownerId: ctx.ownerId });
    const reels = toJudge(trendingFor(pool.reels, { mine }), pool.obs, n, now);
    if (!reels.length) return 0;
    const add = judgmentsFrom(await jsonCall(ctx, "trend_niche", NICHE_SYSTEM, NICHE_SCHEMA, nicheInput(n.business, reels, nicheHandles)), reels, now);
    const count = Object.keys(add).length;
    if (!count) return 0;
    await saveNiche(ctx, (s) => withJudgments(s, n.profile, add));
    return count;
  } catch (e) {
    console.error("[discover/trend-niche]", (e as Error)?.message ?? e);
    return 0;
  }
}
