import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { activeByPlatform, getEntitlements, listConnectedAccounts, workspacesInUse } from "@/lib/entitlements";
import { listTracked } from "@/lib/trackedCompetitors";
import { competitorScopeId } from "@/lib/workspaces";
import { readStrategy } from "@/lib/strategyLoad";
import { getProfile } from "@/lib/profile";
import { brandWorkspace } from "@/lib/context";
import { PLANS, SALE_ORDER, checkoutAvailable, formatPrice } from "@/lib/plans";
import { creditsBuy, creditsOnSale, planCredits, type CreditAction } from "@/lib/credits/config";
import { priceIdFor } from "@/lib/stripe";
import { YEARLY_ON_SALE, YEARLY_PER_MONTH, isPaidPlanId } from "@/lib/yearly";
import { recommendPlan } from "@/lib/planRecommend";
import type { GrowthProfile } from "@/lib/growth";
import { readBillingInfo } from "@/lib/billing";
import { TRIAL_PLAN, trialEligible } from "@/lib/trial";
import { launchLeft } from "@/lib/launch";

export const runtime = "nodejs";

/** Posts a week assumed when no strategy has been written yet; the screen says it is an assumption. */
const ASSUMED_POSTS = 3;

// Onboarding's last step: the plans on sale and the one that fits this
// brand's strategy (lib/planRecommend.ts), with the reasons. Everything is
// read from the saved strategy, the tracked competitors, the connected
// accounts and the plans' own numbers.
//   GET -> { currentPlan, checkout, yearly, launchLeftMs, trial, assumed, recommendation, plans: [...] }
// trial: the plan this person can start a free trial of (lib/trial.ts), by their own billing history; null when none.
// launchLeftMs: how long the launch offer has left (0: over), so the prices on the screen follow the server's time.
// yearly: yearly plans are on sale (lib/yearly.ts YEARLY_ON_SALE) and all four yearly prices are set, as on the pricing page.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const [ent, strategy, accounts, profile, cwid, billing] = await Promise.all([
    getEntitlements(supabase, ctx.ownerId),
    readStrategy(ctx).catch(() => null),
    listConnectedAccounts(ctx.client, ctx.ownerId).catch(() => []),
    getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null),
    competitorScopeId(ctx.client, ctx.workspace?.id).catch(() => null),
    // The person's own billing (checkout is theirs, whichever brand is open).
    readBillingInfo(supabase, user.id).catch(() => null),
  ]);
  const tracked = await listTracked(ctx.client, ctx.ownerId, "handle", { workspaceId: cwid }).catch(() => []);
  const platforms = Object.values(activeByPlatform(accounts)).filter((n) => n > 0).length;
  const growth = (profile?.brand_detail?.growth ?? null) as GrowthProfile | null;
  const recommendation = recommendPlan({
    postsPerWeek: strategy?.frequency.posts_per_week ?? ASSUMED_POSTS,
    competitors: tracked.length,
    platforms,
    brands: Math.max(1, workspacesInUse(accounts)),
    mainGoal: growth?.main_goal ?? null,
  });
  return NextResponse.json({
    currentPlan: ent.plan,
    checkout: checkoutAvailable(),
    yearly: YEARLY_ON_SALE && SALE_ORDER.filter(isPaidPlanId).every((id) => priceIdFor(id, "year")),
    launchLeftMs: launchLeft(),
    trial: billing && trialEligible(billing) ? TRIAL_PLAN : null,
    assumed: strategy ? null : ASSUMED_POSTS,
    recommendation,
    plans: SALE_ORDER.map((id) => {
      const p = PLANS[id];
      const has = (a: CreditAction) => (p.meters[a] ?? 0) > 0;
      const yearlyCredits = isPaidPlanId(id) ? planCredits(id, Math.round(YEARLY_PER_MONTH[id] * 100)) : null;
      return {
        id, name: p.name, price: formatPrice(p), priceMonthly: p.priceMonthly, tagline: p.tagline,
        credits: creditsOnSale(id),
        // A yearly plan gets the credits of its monthly share (lib/credits/config.ts planCredits).
        yearlyCredits,
        yearlyBuys: yearlyCredits == null ? null : creditsBuy(yearlyCredits, has),
        buys: creditsBuy(creditsOnSale(id), has),
        competitors: p.limits.competitors, workspaces: p.limits.workspaces,
      };
    }),
  });
}
