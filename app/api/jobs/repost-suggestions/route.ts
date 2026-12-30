import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { trackJob } from "@/lib/jobHealth";
import { repostFailed } from "@/lib/jobVerdicts";
import { isCronRequest } from "@/lib/cronAuth";
import { budgetedJob } from "@/lib/jobBudget";
import { runRepostSuggestions } from "@/lib/repostJob";

export const runtime = "nodejs";
export const maxDuration = 300;

// Weekly repost suggestions (supabase/repost-suggestions-cron.sql): at most one repost DRAFT per opted-in brand
// (lib/repostJob.ts). Never schedules or publishes. ?sync=1 waits for the result.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  const now = new Date();
  if (new URL(req.url).searchParams.get("sync") === "1") return NextResponse.json(await trackJob(svc, "repost-suggestions", () => budgetedJob("repost suggestions", () => runRepostSuggestions(svc, now, 240_000), now), { failed: repostFailed }));
  after(async () => {
    const result = await trackJob(svc, "repost-suggestions", () => budgetedJob("repost suggestions", () => runRepostSuggestions(svc, now, 240_000), now), { failed: repostFailed }).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    console.log("[repost-suggestions]", JSON.stringify(result));
  });
  return NextResponse.json({ started: true }, { status: 202 });
}
export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
