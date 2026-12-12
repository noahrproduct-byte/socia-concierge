import { redirect } from "next/navigation";
import StarterNote from "@/components/StarterNote";
import { loadReadiness } from "@/lib/starter/load";
import { getViewer } from "@/lib/supabase/server";
import ContentPlanClient, { type PlanContext } from "@/components/ContentPlanClient";
import { getIgSnapshot, type IgMediaItem } from "@/lib/instagramSync";
import type { GenerateInput } from "@/lib/schema";
import { getEntitlements, canUseFeature, getLimit } from "@/lib/entitlements";
import { resolveContext, brandWorkspace, can, type Ctx } from "@/lib/context";
import { competitorScopeId } from "@/lib/workspaces";
import { readStrategy } from "@/lib/strategyLoad";
import { startingMix } from "@/lib/planMixLoad";
import { planCompetitors } from "@/lib/planEvidence";
import type { BrandDetail } from "@/lib/profile";

export const metadata = { title: "Planner | SOCIA" };

const engOf = (m: IgMediaItem) => (m.like_count ?? 0) + (m.comments_count ?? 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

/** Rows on file that the generator attaches to the brief by itself. Counted
 *  here so the form can say so truthfully; zero when a table doesn't exist. */
async function evidenceCounts(supabase: Ctx["client"], userId: string, workspaceId?: string | null) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scope = (q: any) => (workspaceId ? q.eq("workspace_id", workspaceId) : q);
  const count = async (table: string) => {
    try {
      const { count, error } = await scope(supabase
        .from(table)
        .select("user_id", { count: "exact", head: true })
        .eq("user_id", userId));
      return error ? 0 : count ?? 0;
    } catch {
      return 0;
    }
  };
  // Competitors paused by a plan downgrade are not attached to the brief, so
  // they are not counted. The column is new: fall back to all rows when the
  // database has not been migrated yet.
  const countActiveTracked = async () => {
    try {
      const { count, error } = await scope(supabase
        .from("tracked_competitors")
        .select("user_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("is_active", true));
      if (!error) return count ?? 0;
    } catch {
      /* column may not exist yet */
    }
    return count("tracked_competitors");
  };
  const [discovered, tracked, winning] = await Promise.all([
    count("discovered_accounts"),
    countActiveTracked(),
    count("discovered_content"),
  ]);
  return { competitors: Math.min(discovered, 10) + tracked, winning: Math.min(winning, 12) };
}

export default async function ContentPlanPage() {
  const { supabase, user } = await getViewer();
  if (!user) redirect("/login");
  // Everything below reads the active Brand Workspace's owner (the viewer,
  // unless they were invited into someone else's workspace).
  const ctx = await resolveContext(supabase, user.id);

  // Prefill everything SOCIA already knows (all best-effort).
  let brandName: string | null = null;
  let niche: string | null = null;
  let nicheDetected = false;
  let goal: string | null = null;
  let voice: string | null = null;
  let animatedOn = false;
  let brandDetail: BrandDetail | null = null;
  let platform: string | null = null;
  const brandWs = brandWorkspace(ctx);
  try {
    const { data: prof } = await ctx.client
      .from("profiles")
      .select("brand_name, niche, niche_detail, goals, platforms, brand_detail")
      .eq("user_id", ctx.ownerId)
      .maybeSingle();
    // Brand fields come from a non-default workspace; platforms is per-user.
    brandName = brandWs ? brandWs.brand_name : (prof?.brand_name ?? null);
    niche = brandWs ? brandWs.niche : (prof?.niche ?? null);
    nicheDetected = Boolean(brandWs ? brandWs.niche_detail : prof?.niche_detail);
    goal = brandWs ? brandWs.goals : (prof?.goals ?? null);
    const detail = (brandWs ? brandWs.brand_detail : prof?.brand_detail) as { voice?: string; animated?: { on?: boolean } } | null;
    voice = detail?.voice ?? null;
    animatedOn = detail?.animated?.on === true;
    brandDetail = (detail as BrandDetail | null) ?? null;
    platform = (Array.isArray(prof?.platforms) && prof.platforms[0]) || null;
  } catch {
    // profile columns may be mid-migration; the form still works blank
  }

  const snap = await getIgSnapshot(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null);
  const media = snap?.media ?? [];
  const engRate =
    snap?.followers_count && media.length
      ? ((avg(media.map(engOf)) / snap.followers_count) * 100).toFixed(1) + "%"
      : null;

  // Entitlements are the workspace owner's: a member's plans count against
  // the owner's allowance.
  const cwid = await competitorScopeId(ctx.client, ctx.workspace?.id);
  const [counts, ent, strategy, start] = await Promise.all([
    evidenceCounts(ctx.client, ctx.ownerId, cwid),
    getEntitlements(ctx.client, ctx.ownerId),
    readStrategy(ctx).catch(() => null),
    // How many posts of each kind this week starts from: the last plan's mix (lib/planMix.ts).
    startingMix(ctx.client, ctx.ownerId, ctx.workspace?.id ?? null, brandDetail),
  ]);
  // The competitors this plan builds on: the same list as Discover's "Your competitors", up to the plan's limit.
  const competitors = await planCompetitors(ctx.client, ctx.ownerId, cwid, getLimit(ent, "competitors")).catch(() => []);
  const evidence = { posts: Math.min(media.length, 25), ...counts, competitors: competitors.length };
  // Drafts are always saved; whether they can publish themselves is a plan question.
  const canSchedule = canUseFeature(ent, "scheduling");

  // Recent posts and competitors are attached server-side with real numbers
  // when the account is connected; the fields become optional extra notes.
  const prefill: GenerateInput = {
    clientHandle: brandName || snap?.name || (snap?.username ? `@${snap.username}` : ""),
    niche: niche ?? "",
    platform: platform || "Instagram",
    brandVoice: "",
    recentPosts: "",
    competitors: "",
    goal: goal ?? "",
  };

  const autoNotes: PlanContext["autoNotes"] = {};
  if (prefill.clientHandle)
    autoNotes.clientHandle = brandName ? "From your profile" : "From your connected account";
  if (prefill.niche)
    autoNotes.niche = nicheDetected ? "Detected from your content" : "From your profile";
  if (prefill.goal) autoNotes.goal = "From your profile";

  const context: PlanContext = {
    brandKey: `${ctx.ownerId}.${ctx.workspace?.id ?? "default"}`,
    prefill,
    autoNotes,
    // What the Growth Profile already answers; the form shows these instead of asking again.
    profile: { niche: niche || null, goal: goal || null, voice: voice || null },
    connected: Boolean(snap),
    username: snap?.username ?? null,
    avatar: snap?.profile_picture_url ?? null,
    syncedAgo: snap?.last_synced_at ? ago(snap.last_synced_at) : null,
    postsAnalyzed: snap ? media.length : null,
    engRate,
    posts: media.filter((m) => m.timestamp).map((m) => ({ t: m.timestamp!, e: engOf(m) })),
    evidence,
    strategy,
    animatedOn,
    mix: start.mix,
    animatedAllowed: start.animatedAllowed,
    competitors,
    canAddCompetitor: can(ctx, "manage_workspace"),
    // Whether the person has confirmed what the account is about (Settings, What SOCIA knows about your account).
    aboutConfirmed: Boolean(brandDetail?.description?.trim() || brandDetail?.formats?.length),
  };

  // A new or low-data account: say so, and point to the starter strategy.
  const readiness = await loadReadiness(ctx).catch(() => null);
  return (
    <>
      <StarterNote readiness={readiness} />
      <ContentPlanClient context={context} canSchedule={canSchedule} />
    </>
  );
}
