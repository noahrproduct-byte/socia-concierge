import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { runDailySnapshots } from "@/lib/snapshotJob";
import { runFacebookDailySnapshots } from "@/lib/platformSnapshots";
import { runYouTubeDailySnapshots } from "@/lib/youtubeSnapshots";
import { runAlertDetection } from "@/lib/alertRun";
import { recordCompetitorSnapshots } from "@/lib/competitorHistory";
import { runTikTokDailySync } from "@/lib/tiktokSync";
import { trackJob } from "@/lib/jobHealth";
import { dailySnapshotFailed } from "@/lib/jobVerdicts";
import { isCronRequest } from "@/lib/cronAuth";

export const runtime = "nodejs";
// The steps below are budgeted at 120 s between them, so the function must be allowed longer than that.
export const maxDuration = 300;

// Daily snapshot job. The publisher already calls runDailySnapshots on every
// cron tick, so this route is optional: a dedicated pg_cron job can hit it at
// a fixed hour (see supabase/daily-snapshot-cron.sql). Same secret as the
// publisher.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  const now = new Date();
  return NextResponse.json(await trackJob(svc, "daily-snapshot", () => dailyWork(svc, now), { failed: dailySnapshotFailed }));
}

async function dailyWork(svc: NonNullable<ReturnType<typeof createServiceClient>>, now: Date) {
  // A step that fails is still skipped, as before, but now it is named so the job's record shows it.
  const failed: string[] = [];
  const step = <T,>(name: string, p: Promise<T>): Promise<T | null> => p.catch(() => { failed.push(name); return null; });
  const result = await runDailySnapshots(svc, now, 40000);
  const facebook = await step("Facebook snapshots", runFacebookDailySnapshots(svc, now, 12000));
  const youtube = await step("YouTube snapshots", runYouTubeDailySnapshots(svc, now, 20000));
  // TikTok counts were read once at connect and never again; refresh them here.
  const tiktok = await step("TikTok sync", runTikTokDailySync(svc, now, 8000));
  const alerts = await step("alert detection", runAlertDetection(svc, now, 15000, { phase2: true }));
  const competitors = await step("competitor snapshots", recordCompetitorSnapshots(svc, now, 25000));
  return { ...result, facebook, youtube, alerts, competitors, tiktok, ...(failed.length ? { error: `These steps failed: ${failed.join(", ")}` } : {}) };
}
export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
