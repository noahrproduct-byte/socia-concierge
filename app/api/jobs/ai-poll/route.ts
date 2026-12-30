import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { trackJob } from "@/lib/jobHealth";
import { aiPollFailed } from "@/lib/jobVerdicts";
import { notifyJobHealth } from "@/lib/jobHealthNotify";
import { isCronRequest } from "@/lib/cronAuth";
import { runOpenJobs } from "@/lib/aiStudio/runner";
import { sweepAndReconcile } from "@/lib/costLedger/sweep";

export const runtime = "nodejs";
export const maxDuration = 300;

// Every minute (supabase/ai-studio-cron.sql): submits queued AI jobs within the
// providers' rate limits and polls the ones in progress, so results land even
// when nobody has the page open and a webhook was missed. CRON_SECRET.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  const result = svc ? await trackJob(svc, "ai-poll", () => runOpenJobs(), { failed: aiPollFailed }) : await runOpenJobs();
  console.log("[ai-poll]", JSON.stringify(result));
  // After the response: the cost ledger's overdue and uncertain reservations (lib/costLedger/sweep.ts), held to
  // SWEEP_BUDGET_MS, well under this route's limit. It never delays the poll's own answer.
  after(async () => {
    const ledger = await sweepAndReconcile();
    if (ledger) console.log("[ai-poll] ledger", JSON.stringify(ledger));
    if (svc) await notifyJobHealth(svc);
  });
  return NextResponse.json(result);
}
export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
