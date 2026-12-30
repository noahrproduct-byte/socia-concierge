import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { trackJob } from "@/lib/jobHealth";
import { autopilotFailed } from "@/lib/jobVerdicts";
import { isCronRequest } from "@/lib/cronAuth";
import { budgetedJob } from "@/lib/jobBudget";
import { brandFromRow, refreshResults, discoverBrand, dueBrands, finishOrphanFootage, lockBrand, unlockBrand } from "@/lib/autopilot/run";
import { isMissing, readLibrary } from "@/lib/autopilot/server";
import { createVideo, readyQueue, recoverStale } from "@/lib/autopilot/create";

export const runtime = "nodejs";
export const maxDuration = 300;
const BUDGET_MS = 285_000;

// The Autopilot job (supabase/autopilot.sql schedules it every 10 minutes). Service role; CRON_SECRET. It works only
// where something happened (lib/autopilot/run.ts): footage whose analysis never started, then brands whose library
// changed since SOCIA last looked, then at most one automatic video (lib/autopilot/create.ts). Runs whether or not anyone has SOCIA open. Under the shared daily job ceiling
// (lib/jobBudget.ts), so a fault can never spend without limit.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  const deadlineAt = Date.now() + BUDGET_MS;
  const out = await trackJob(svc, "autopilot", () => budgetedJob("autopilot", async () => {
    const summary: Record<string, unknown> = { analysed: 0, looked: 0, skipped: 0, errors: 0, recovered: 0, made: null };
    summary.analysed = await finishOrphanFootage(svc, deadlineAt).catch(() => 0);
    const { data, error } = await svc.from("autopilot_settings").select("id, user_id, workspace_id, library_changed_at, discovered_at").neq("mode", "off").not("library_changed_at", "is", null).order("library_changed_at").limit(200);
    if (error) return isMissing(error) ? { ...summary, setup: false } : { ...summary, error: error.message };
    for (const row of dueBrands((data ?? []) as Record<string, unknown>[])) {
      if (Date.now() > deadlineAt - 90_000) break;
      if (!(await lockBrand(svc, String(row.id)))) { summary.skipped = Number(summary.skipped) + 1; continue; }
      try {
        const r = await discoverBrand(svc, await brandFromRow(svc, row));
        if (r.status === "done") summary.looked = Number(summary.looked) + 1; else summary.skipped = Number(summary.skipped) + 1;
      } catch (e) {
        summary.errors = Number(summary.errors) + 1;
        console.error("[autopilot] discovery failed:", (e as Error)?.message ?? e);
      } finally {
        await unlockBrand(svc, String(row.id));
      }
    }
    // Then at most one automatic video per run, for a brand on Auto create, when there is time to make it. Brands held
    // by their own limits are passed over (nothing is claimed or charged for them), so one never blocks the rest.
    summary.recovered = await recoverStale(svc).catch(() => 0);
    // Published results settle days later, often with no new footage: worked out again once a day (reads only).
    if (Date.now() < deadlineAt - 60_000) summary.results = await refreshResults(svc).catch(() => 0);
    const queue = Date.now() < deadlineAt - 210_000 ? await readyQueue(svc).catch(() => []) : [];
    for (const next of queue) {
      if (summary.made === "created" || String(summary.made ?? "") === "failed" || Date.now() >= deadlineAt - 210_000) break;
      {
        const { data: srow } = await (next.wsId ? svc.from("autopilot_settings").select("*").eq("user_id", next.ownerId).eq("workspace_id", next.wsId) : svc.from("autopilot_settings").select("*").eq("user_id", next.ownerId).is("workspace_id", null)).maybeSingle();
        if (srow && (await lockBrand(svc, String(srow.id)))) {
          try {
            const brand = await brandFromRow(svc, srow);
            const lib = await readLibrary(svc, next.ownerId, next.wsId);
            const out = await createVideo({ svc, ownerId: next.ownerId, wsId: next.wsId, settings: brand.settings, observations: new Map(lib.observations.map((o) => [o.clipId, o] as const)) }, next.id);
            summary.made = out.status === "created" ? "created" : out.status === "held" ? `held:${out.why}` : "failed";
          } catch (e) {
            summary.errors = Number(summary.errors) + 1;
            summary.made = "failed";
            console.error("[autopilot] create step failed:", (e as Error)?.message ?? e);
          } finally {
            await unlockBrand(svc, String(srow.id));
          }
        }
      }
    }
    return summary;
  }), { failed: autopilotFailed });
  console.log("[autopilot]", JSON.stringify(out));
  return NextResponse.json(out);
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
