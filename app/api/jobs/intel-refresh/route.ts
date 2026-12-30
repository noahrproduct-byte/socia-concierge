import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { runDailyInsights } from "@/lib/intel/dailyRun";
import { trackJob } from "@/lib/jobHealth";
import { dailyInsightsFailed } from "@/lib/jobVerdicts";
import { isCronRequest } from "@/lib/cronAuth";
import { budgetedJob } from "@/lib/jobBudget";

export const runtime = "nodejs";
// The run continues after the response is sent (next/server `after`), up to
// this limit; it stops starting new brands at 240 s.
export const maxDuration = 300;

// Scheduled intelligence refresh (supabase/intel-refresh-cron.sql). Answers at
// once and does the work in the background, so the caller's short timeout
// does not matter. ?sync=1 waits for the result.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });

  const now = new Date();
  if (new URL(req.url).searchParams.get("sync") === "1") {
    return NextResponse.json(await trackJob(svc, "intel-refresh", () => budgetedJob("daily insights", () => runDailyInsights(svc, now, 240_000), now), { failed: dailyInsightsFailed }));
  }
  after(async () => {
    const result = await trackJob(svc, "intel-refresh", () => budgetedJob("daily insights", () => runDailyInsights(svc, now, 240_000), now), { failed: dailyInsightsFailed }).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    console.log("[intel-refresh]", JSON.stringify(result));
  });
  return NextResponse.json({ started: true }, { status: 202 });
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
