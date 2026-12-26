import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { trackJob } from "@/lib/jobHealth";
import { isCronRequest } from "@/lib/cronAuth";
import { dbErrorResponse } from "@/lib/dbError";
import { pruneAnalysisCache } from "@/lib/analysisCache";
import { pruneSteps } from "@/lib/studioTrace/record";

export const runtime = "nodejs";
export const maxDuration = 60;

// Raw footage used to expire after a plan's retention days and be purged
// here. Since 2026-11 it is kept until the person deletes it (or its project,
// or their account), within the plan's storage, so it can be posted again or
// used in a new video. This nightly job (supabase/studio-purge-cron.sql) now
// only clears the expiry dates clips were given before that, so nothing
// uploaded earlier is deleted. It also deletes the analyses kept to avoid
// paying twice (lib/analysisCache.ts) once they are 30 days old, so they are
// gone on time whatever the traffic, and the step record of how videos were
// made (lib/studioTrace/record.ts) after the same 30 days. Service role; CRON_SECRET.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  const result = await trackJob(svc, "studio-purge", async () => {
    const { data, error } = await svc
      .from("studio_clips")
      .update({ expires_at: null })
      .not("expires_at", "is", null)
      .is("purged_at", null)
      .select("id");
    // Before the clips' answer, so an error there does not keep old analyses.
    const notPruned = await pruneAnalysisCache(svc);
    const stepsPruned = await pruneSteps(svc).catch(() => false);
    if (error) return { error: error.message, dbError: error };
    return { kept: (data ?? []).length, analysesPruned: notPruned.length === 0, stepsPruned };
  });
  if ("dbError" in result) return dbErrorResponse("studio-purge", result.dbError);
  console.log("[studio-purge]", JSON.stringify(result));
  return NextResponse.json(result);
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
