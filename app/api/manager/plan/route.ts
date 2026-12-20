import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { aiFailureKind, AI_UNAVAILABLE_COPY } from "@/lib/aiStatus";
import { APIError } from "@anthropic-ai/sdk";
import { StepError } from "@/lib/planSteps";
import { startStepPlan } from "@/lib/planStepsServer";
import { planInputsFor, isTimeZone } from "@/lib/weeklyPlanJob";
import { getIgSnapshot } from "@/lib/instagramSync";
import { getEntitlements } from "@/lib/entitlements";
import { readNow } from "@/lib/briefingLoad";
import { biggestPlatform, type PlanPlatform } from "@/lib/planPlatform";
import { scopeToWorkspace } from "@/lib/workspaces";
import { planWeekStart } from "@/lib/dailyRecs";
import { weekMade } from "@/lib/planWeek";
import { mondayFor } from "@/lib/manager/route";
import type { Deliverable } from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 120;

// "Give me my content plan for next week": the Planner's own engine (lib/planStepsServer.ts), started from what
// SOCIA already holds about the brand, so the plan is in the Planner from its first day, with the same price, the
// same two-a-week limit and the same review. The screen then accepts each day through /api/plan/steps.
//   POST { week: "this" | "next" | null, today: "YYYY-MM-DD", tz, force? }
//     -> { existing: { id, monday } }   a plan for that week is already there (unless force)
//     -> { plan, monday, platform, usage }
// The plan is for the brand's biggest connected audience (lib/planPlatform.ts), and `platform` says which and why.
const DAY = 86_400_000;
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

export async function POST(req: Request) {
  const cross = refuseCrossSite(req);
  if (cross) return cross;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key }, { status: 503 });
  const ctx = await resolveContext(supabase, user.id);
  const b = (await req.json().catch(() => null)) as { week?: unknown; today?: unknown; tz?: unknown; force?: unknown } | null;
  const week = b?.week === "this" || b?.week === "next" ? b.week : null;
  const tz = typeof b?.tz === "string" && isTimeZone(b.tz) ? b.tz : "UTC";
  const now = new Date();
  const today = typeof b?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.today) ? b.today : new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
  const monday = mondayFor(week, today);
  const wsId = ctx.workspace?.id ?? null;
  // The week a new plan would be for: the one asked for, else the Planner's own rule from today.
  const target = monday ? Math.round(Date.parse(`${monday}T00:00:00Z`) / DAY) : planWeekStart(now.toISOString(), tz);

  try {
    if (b?.force !== true) {
      const { data } = await scopeToWorkspace(ctx.client.from("plans").select("id, created_at, data").eq("user_id", ctx.ownerId).gte("created_at", new Date(now.getTime() - 14 * DAY).toISOString()), wsId)
        .order("created_at", { ascending: false }).limit(6);
      const same = ((data ?? []) as { id: string; created_at: string; data: Deliverable }[]).find((p) => planWeekStart(weekMade(p), tz) === target);
      if (same) return NextResponse.json({ existing: { id: same.id, monday: iso(target), building: same.data?.build?.status === "building" } });
    }
    const limited = await perUserLimit(user.id, "plan_steps", 120, "plan steps", ctx.ownerId);
    if (limited) return limited;
    const [snap, biggest] = await Promise.all([
      getIgSnapshot(ctx.client, ctx.ownerId, wsId).catch(() => null),
      // The same counts the briefing shows. Unreadable: the plan keeps the platform chosen for the account.
      getEntitlements(ctx.client, ctx.ownerId).then((ent) => readNow(ctx, ent)).then((r) => biggestPlatform(r.rows)).catch(() => null),
    ]);
    const inputs = await planInputsFor(ctx.client, ctx.ownerId, ctx.workspace, snap && snap.followers_count != null ? snap : null);
    if (!inputs) return NextResponse.json({ error: "SOCIA needs your business name or niche first. Add it under What SOCIA knows, then ask again." }, { status: 400 });
    const platform: PlanPlatform = biggest ?? { name: inputs.input.platform, why: null, audience: null, audienceLabel: null };
    const started = await startStepPlan(ctx, { ...inputs.input, platform: platform.name, ...(monday ? { weekOf: monday } : {}) }, now);
    return NextResponse.json({ plan: started.plan, monday: iso(planWeekStart(weekMade(started.plan), tz)), platform, usage: started.usage });
  } catch (e) {
    if (e instanceof StepError) {
      const body = (e as StepError & { body?: Record<string, unknown> }).body;
      return NextResponse.json(body ?? { error: e.message }, { status: e.status });
    }
    if (e instanceof APIError) {
      const kind = aiFailureKind(e);
      return NextResponse.json({ error: AI_UNAVAILABLE_COPY[kind], kind }, { status: kind === "rate_limited" ? 429 : 502 });
    }
    console.error("[manager] plan", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA hit an error on its side. Nothing was charged. Try again in a moment." }, { status: 500 });
  }
}
