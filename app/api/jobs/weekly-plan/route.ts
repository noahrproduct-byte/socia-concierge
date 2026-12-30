import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { runWeeklyPlans } from "@/lib/weeklyPlanJob";
import { trackJob } from "@/lib/jobHealth";
import { weeklyPlansFailed } from "@/lib/jobVerdicts";
import { isCronRequest } from "@/lib/cronAuth";
import { runAsJob } from "@/lib/jobBudget";

export const runtime = "nodejs";
// A plan takes one to three minutes per owner; the run continues after the
// response is sent (next/server `after`), up to this limit.
export const maxDuration = 300;

// Sunday plan job (supabase/weekly-plan-cron.sql, every 15 minutes Sunday to
// Tuesday UTC): since 2026-11-23 it reminds owners whose plan is due, at 6 PM
// Sunday in their time zone, to plan the week (plans are built one day at a
// time by the person); ?force=1 still builds full plans (lib/weeklyPlanJob.ts). Answers at once and does the work in the
// background, so the caller's short timeout does not matter. ?force=1 builds
// for everyone eligible regardless of the day (manual trigger); ?sync=1 waits
// for the result.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  const url = new URL(req.url);
  const force = url.searchParams.get("force") === "1";
  // Only a forced run builds plans (the Sunday run sends reminders, no AI).
  if (force && !process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "ANTHROPIC_API_KEY is not set." }, { status: 503 });
  const now = new Date();
  if (url.searchParams.get("sync") === "1") {
    const result = await trackJob(svc, "weekly-plan", () => runAsJob("weekly plans", () => runWeeklyPlans(svc, now, 280_000, force)), { failed: weeklyPlansFailed });
    return NextResponse.json(result);
  }
  after(async () => {
    const result = await trackJob(svc, "weekly-plan", () => runAsJob("weekly plans", () => runWeeklyPlans(svc, now, 280_000, force)), { failed: weeklyPlansFailed }).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    console.log("[weekly-plan]", JSON.stringify(result));
  });
  return NextResponse.json({ started: true, force }, { status: 202 });
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
