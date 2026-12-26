import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { trackJob } from "@/lib/jobHealth";
import { isCronRequest } from "@/lib/cronAuth";
import { budgetedJob } from "@/lib/jobBudget";
import { runAutoDiscovery } from "@/lib/trendWatchServer";

export const runtime = "nodejs";
// The run continues after the response is sent, up to this limit; it stops starting new brands at 240 s.
export const maxDuration = 300;

// Automatic trend discovery (supabase/trend-watch.sql, every six hours): only brands whose owner turned it on,
// most recently opened first, within each brand's and account's daily limits (lib/trendWatchServer.ts).
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  const now = new Date();
  after(async () => {
    const result = await trackJob(svc, "trend-watch", () => budgetedJob("trend watch", () => runAutoDiscovery(svc, now, 240_000), now)).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    console.log("[trend-watch]", JSON.stringify(result));
  });
  return NextResponse.json({ started: true }, { status: 202 });
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
