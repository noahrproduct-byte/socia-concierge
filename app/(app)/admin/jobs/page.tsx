import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import { Card, TableWrap } from "@/components/system/Card";
import { Empty } from "@/components/system/Empty";
import { assessJobs, loadJobHealth, type JobState } from "@/lib/jobHealth";

export const metadata = { title: "Scheduled jobs | SOCIA" };
export const dynamic = "force-dynamic";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC" : "Never");
const STATE: Record<JobState, { label: string; tone: string }> = {
  ok: { label: "Running", tone: "s-pill s-pill--positive" },
  late: { label: "Stopped", tone: "s-pill s-pill--negative" },
  failing: { label: "Failing", tone: "s-pill s-pill--negative" },
  never: { label: "No run recorded", tone: "s-pill s-pill--outline" },
};

// What each scheduled job last did (lib/jobHealth.ts): the last good finish,
// the last failure and its reason. The "stopped running" bell alert links
// here. Admins only (ADMIN_EMAILS); everyone else gets a 404.
export default async function JobsAdminPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const svc = createServiceClient();
  const { ready, failed, rows } = svc ? await loadJobHealth(svc) : { ready: true, failed: true, rows: [] };
  const jobs = assessJobs(rows, new Date());
  return (
    <>
      <PageHeader title="Scheduled jobs" sub="When each background job last finished, and why it failed if it did. Only admins see this page." />
      <Card>
        {failed ? (
          <Empty>The job records couldn&apos;t be read just now. Reload the page in a minute.</Empty>
        ) : !ready ? (
          <Empty>Run supabase/job-health.sql in Supabase. After that, each job records its runs here.</Empty>
        ) : (
          <TableWrap>
            <table className="s-table">
              <thead><tr><th scope="col">Job</th><th scope="col">Runs</th><th scope="col">State</th><th scope="col">Last finished</th><th scope="col">Last failure</th></tr></thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.job}>
                    <th scope="row">{j.label}</th>
                    <td>{j.schedule}</td>
                    <td><span className={STATE[j.state].tone}>{STATE[j.state].label}</span></td>
                    <td>{when(j.lastSuccessAt)}</td>
                    <td>{j.lastFailureAt ? `${when(j.lastFailureAt)}: ${j.lastError ?? "no reason recorded"}` : "None recorded"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      {ready && !failed && <p className="s-hint">A job with no run recorded is either not scheduled or has not run since recording began. The publisher is read from its own heartbeat.</p>}
    </>
  );
}
