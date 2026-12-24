// The admin research status page's body (app/(app)/admin/research), drawn from lib/research/status.ts. Read only.
import { Card, CardHeader, CardSource, CardGrid, KpiStrip, KpiCell, TableWrap, Unavailable } from "@/components/system";
import { FAILURE_WORDS, type FailureCount, type ResearchStatus } from "@/lib/research/status";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", timeZoneName: "short" });
const pct = (n: number) => `${Math.round(n * 100)}%`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });

function Switch({ label, on, unknown, note }: { label: string; on: boolean | null; unknown?: string; note: string }) {
  return (
    <tr>
      <td>{label}</td>
      <td>{on == null ? <Unavailable reason={unknown ?? "Couldn't be checked."} compact /> : on ? "On" : "Off"}</td>
      <td>{note}</td>
    </tr>
  );
}

function Failures({ rows, empty }: { rows: FailureCount[]; empty: string }) {
  if (!rows.length) return <p>{empty}</p>;
  return (
    <TableWrap>
      <table className="s-table">
        <thead><tr><th>Why frames couldn&apos;t be read</th><th className="num">Reels</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.reason}><td>{FAILURE_WORDS[r.reason]}</td><td className="num">{r.count}</td></tr>)}</tbody>
      </table>
    </TableWrap>
  );
}

export default function ResearchStatusView({ s }: { s: ResearchStatus }) {
  const sw = s.switches;
  return (
    <>
      <Card>
        <CardHeader title="Switches and connections" />
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>What</th><th>State</th><th>What it does</th></tr></thead>
            <tbody>
              <Switch label="Editing knowledge (EDITING_KNOWLEDGE)" on={sw.editingKnowledge} note="Scans write editing patterns and reference videos for each brand." />
              <Switch label="Relevance checks (RELEVANCE_CHECK)" on={sw.relevanceCheck} note="Code checks drop inactive accounts, giveaway-heavy accounts, repost pages and accounts in another language before a scan studies them. The model check is not connected." />
              <Switch label="Shared Reel record (LIBRARY_WRITE)" on={sw.libraryWrite ?? null} unknown="Not reported." note="Each Instagram read is also kept once per Reel in public_reels. Needs supabase/public-reels.sql run first." />
              <Switch label="Playbook history in prompts (LIBRARY_READ)" on={sw.libraryRead ?? null} unknown="Not reported." note="The playbook text says how many scans a format has held up for, and what dropped out." />
              <Switch label="Research account set" on={sw.researchConfigured} note="SOCIA_RESEARCH_USER_ID or SOCIA_RESEARCH_IG_USERNAME." />
              <Switch label="Research account connected" on={sw.researchConnected} unknown="The connection couldn't be read." note="Reads other accounts when a customer's own Page can't, and fetches a fresh link for an expired video." />
              <Switch label="YouTube key set" on={sw.youtubeKey} note="YouTube search and channel reads." />
              <Switch label="Anthropic key set" on={sw.anthropicKey} note="Every study, watch and breakdown." />
            </tbody>
          </table>
        </TableWrap>
        <CardSource>Read from this server&apos;s settings. Only whether a key is set is shown, never its value.</CardSource>
      </Card>

      <CardGrid cols={2} style={{ marginTop: "var(--sp-5)" }}>
        <Card>
          <CardHeader title="Playbooks" />
          {s.playbooks ? (
            <KpiStrip cols={3}>
              <KpiCell label="Brands with a playbook" value={String(s.playbooks.total)} />
              <KpiCell label="Newest built" value={s.playbooks.newest ? day(s.playbooks.newest) : null} reason="No playbook has been built." note={s.playbooks.newest ? when(s.playbooks.newest) : undefined} />
              <KpiCell label="Older than 14 days" value={String(s.playbooks.olderThan14Days)} note="Brands nobody opened lately are skipped on purpose" />
            </KpiStrip>
          ) : <Unavailable reason="The playbooks couldn't be read." />}
          <CardSource>From niche_trends rows ending in :playbook:v1, newest 500.</CardSource>
        </Card>

        <Card>
          <CardHeader title="Reel studies in the cache" />
          {s.studies ? (
            <KpiStrip cols={3}>
              <KpiCell label="Studies kept" value={String(s.studies.total)} />
              <KpiCell label="Read from frames" value={String(s.studies.frames)} />
              <KpiCell label="Cover only" value={s.studies.coverOnlyShare == null ? null : pct(s.studies.coverOnlyShare)} reason="No studies kept yet." note={`${s.studies.cover} of ${s.studies.total}`} />
            </KpiStrip>
          ) : <Unavailable reason="The study cache couldn't be read." />}
          <CardSource>From niche_trends rows starting reelstudy:, newest 3,000. Caption-only studies are never kept.</CardSource>
        </Card>
      </CardGrid>

      <CardGrid cols={2} style={{ marginTop: "var(--sp-5)" }}>
        <Card>
          <CardHeader title="Scheduled job" />
          {s.job ? (
            <KpiStrip cols={3}>
              <KpiCell label="Last refresh run" value={s.job.lastRefreshAt ? day(s.job.lastRefreshAt) : null} reason="No refresh run is recorded." note={s.job.lastRefreshAt ? when(s.job.lastRefreshAt) : undefined} />
              <KpiCell label="Last scan it started" value={s.job.lastStartedScanAt ? day(s.job.lastStartedScanAt) : null} reason="It has started no scan." note={s.job.lastStartedScanAt ? when(s.job.lastStartedScanAt) : undefined} />
              <KpiCell label="Scans open over 6 hours" value={String(s.job.overdueOpen)} note={s.job.overdueOpen ? "The job closes these, so it is not reaching the app" : "The job closes these"} />
            </KpiStrip>
          ) : <Unavailable reason="The scans couldn't be read." />}
          <CardSource>The job runs every two minutes (supabase/niche-scan-cron.sql). From product_events (background_ai_run) and intelligence_jobs, newest 300. A run that looked at no brand is not recorded.</CardSource>
        </Card>

        <Card>
          <CardHeader title="Shared Reel record" />
          {s.library ? (
            <KpiStrip cols={3}>
              <KpiCell label="Reels kept" value={String(s.library.total)} />
              <KpiCell label="No video file" value={s.library.noFileShare == null ? null : pct(s.library.noFileShare)} reason="No Reels kept yet." note={`${s.library.noFile} of ${s.library.total}`} />
              <KpiCell label="Link expired or gone" value={String(s.library.linkExpired + s.library.gone)} />
            </KpiStrip>
          ) : <Unavailable reason="The shared record couldn't be read." />}
          <CardSource>From public_reels. No video file means Instagram gave no file when the account was read. It is not a failed download, and a retry cannot recover it.</CardSource>
        </Card>
      </CardGrid>

      <CardGrid cols={2} style={{ marginTop: "var(--sp-5)" }}>
        <Card>
          <CardHeader title="Trend watch" />
          {s.watches ? (
            <>
              <KpiStrip cols={4}>
                <KpiCell label="Watched" value={String(s.watches.ok)} />
                <KpiCell label="Failed" value={String(s.watches.failed)} />
                <KpiCell label="Waiting" value={String(s.watches.pending)} />
                <KpiCell label="Brands on automatic" value={s.autoWatchBrands == null ? null : String(s.autoWatchBrands)} reason="trend_discovery couldn't be read." />
              </KpiStrip>
              <Failures rows={s.watches.failures} empty="No watch failed for lack of frames." />
            </>
          ) : <Unavailable reason="The trend watch table couldn't be read." />}
          <CardSource>From reel_watches, newest 2,000. Failures before 2026-12-20 have no reason kept.</CardSource>
        </Card>

        <Card>
          <CardHeader title="Frames in the latest scans" />
          {s.scanFrameFailures ? (
            <Failures rows={s.scanFrameFailures} empty="No studied Reel in the latest scans lacked frames, or the scans ran before reasons were kept." />
          ) : <Unavailable reason="The scans couldn't be read." />}
          <CardSource>Each brand&apos;s latest niche scan, from its saved counts.</CardSource>
        </Card>
      </CardGrid>

      <Card style={{ marginTop: "var(--sp-5)" }}>
        <CardHeader title="Latest scan per brand" />
        {s.latestScans ? (
          s.latestScans.length ? (
            <TableWrap>
              <table className="s-table">
                <thead><tr><th>Brand</th><th>Status</th><th>When</th><th>Started by</th><th>Why it stopped</th></tr></thead>
                <tbody>
                  {s.latestScans.map((j) => (
                    <tr key={j.scope}><td><code>{j.scope.slice(0, 14)}</code></td><td>{j.status}</td><td>{when(j.at)}</td><td>{j.trigger ?? ""}</td><td>{j.why ?? "Finished"}</td></tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          ) : <p>No niche scan has run.</p>
        ) : <Unavailable reason="The scans couldn't be read." />}
        <CardSource>From intelligence_jobs (kind niche_scan), newest 300, one row per brand.</CardSource>
      </Card>
    </>
  );
}
