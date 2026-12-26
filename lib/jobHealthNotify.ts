// Tells the admins when a scheduled job has stopped or keeps failing
// (lib/jobHealth.ts decides which). Called from two jobs on different timers,
// the account sync (every ten minutes) and the AI poll (every minute), so one
// of them stopping is seen by the other. Looks at most once every ten minutes
// per server instance. One bell alert per job per day; it links to
// /admin/jobs. Never throws. Server only.
//
// Known limit: if every timer stops (pg_cron itself, or the secret no longer
// matches), nothing calls this. Only a check from outside SOCIA can see that.
import type { SupabaseClient } from "@supabase/supabase-js";
import { assessJobs, jobNotices, loadJobHealth } from "./jobHealth";
import { raiseAdminAlarm } from "./providerAlarm";

const LOOK_EVERY_MS = 10 * 60 * 1000;
let lastLook: number | null = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function notifyJobHealth(svc: SupabaseClient<any, any, any>, now = new Date()): Promise<void> {
  if (lastLook != null && now.getTime() - lastLook < LOOK_EVERY_MS) return;
  lastLook = now.getTime();
  try {
    const { ready, failed, rows } = await loadJobHealth(svc);
    if (!ready || failed) return;
    for (const n of jobNotices(assessJobs(rows, now), now)) {
      await raiseAdminAlarm({ fingerprint: n.fingerprint, platform: "jobs", title: n.title, body: n.body, link: "/admin/jobs", now });
    }
  } catch (e) {
    console.error("[job-health] notices not sent:", (e as Error)?.message ?? e);
  }
}
