"use client";

// Goals and platforms (/dashboard/goals): goals and connected platforms first, then today's recommendations, what's
// working (with SOCIA's summary of the account), the posting streak and posts worth sharing. Moved off Home on
// 2026-12-21; simplified on 2026-12-23 (Noah: "simple, understandable, professional"): the Video ideas card and the
// two repost cards left this page on his word. Reusing a posted video stays on the Calendar and the post panel
// (components/ReuseVideo.tsx); the Video ideas card (components/VideoIdeasCard.tsx) is no longer shown anywhere.
// The same data as before (lib/dashboardLoad.ts); nothing new is computed here.
import "@/app/(app)/dashboard/dashboard.css";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ButtonLink, Card, CardHeader, PlatformMark, Skeleton, TableWrap, Unavailable, type Platform } from "@/components/system";
import Mounted from "@/components/ov/Mounted";
import Momentum, { type MomentumData } from "./Momentum";
import ShareWins from "./ShareWins";
import { AngleSections, BriefingLines, GoalBars, GoalNotes, WorksBars, WorksNotes } from "./IntelSections";
import TodayCard, { useTodaySummary } from "@/components/TodayCard";
import DateRangeSelector from "@/components/DateRangeSelector";
import AccountSwitcher from "@/components/AccountSwitcher";
import { Details } from "./motion";
import { fmtNum } from "@/lib/overview";
import type { DashboardData } from "./Dashboard";

/** `perks`: a made-up streak for the lab (app/dev/goals-lab); the real page reads it from /api/perks. */
export default function GoalsPage({ d, perks }: { d: DashboardData; perks?: MomentumData }) {
  const nothingConnected = !d.summaries.some((s) => s.connected);
  const todayView = useTodaySummary(d.today.facts);
  return (
    <div className="dash-stack">
      <header className="dash-head">
        <div className="dash-hello">
          <Link href="/dashboard" className="s-link dash-back"><ArrowLeft aria-hidden size={14} /> Home</Link>
          <h1>Goals and platforms</h1>
        </div>
        {!nothingConnected && (
          <div className="dash-head-actions">
            <Mounted fallback={<Skeleton variant="value" width={150} />}>
              <AccountSwitcher />
              <DateRangeSelector maxDays={d.maxDays} />
            </Mounted>
          </div>
        )}
      </header>

      <div className="dash-duo">
        <Card>
          <CardHeader title="Goals" actions={<Link href="/settings#growth" className="s-link">Edit</Link>} />
          <GoalBars goals={d.intel.goals} ready={d.intel.goalsReady} />
          {d.intel.goals.length > 0 && <Details label="Details" openLabel="Less"><GoalNotes goals={d.intel.goals} /></Details>}
        </Card>

        <Card>
          <CardHeader title="Platforms" period={d.rangeLabel} />
          <ul className="dash-plats">
            {[...d.summaries].sort((a, b) => Number(b.connected) - Number(a.connected)).map((s) => (
              <li key={s.platform} className={s.connected ? "is-on" : undefined}>
                <PlatformMark platform={s.platform as Platform} brand={s.connected} />
                <span className="dash-plat-body">
                  <b title={s.label}>{s.label}</b>
                  <small>{s.connected ? (s.audience != null ? `${fmtNum(s.audience)} ${s.audienceLabel || "audience"}` : "Connected") : "Not connected"}</small>
                </span>
                {!s.connected && (
                  <span className="dash-plat-act"><ButtonLink href={s.platform === "instagram" ? d.connectHref : "/settings#accounts"} size="sm">Connect</ButtonLink></span>
                )}
              </li>
            ))}
          </ul>
          <Details label="All numbers" openLabel="Less">
            <TableWrap>
              <table className="s-table s-table--stack">
                <thead>
                  <tr><th>Platform</th><th className="num">Posted</th><th className="num">Audience</th><th className="num">Views</th><th className="num">Engagement</th><th className="act" /></tr>
                </thead>
                <tbody>
                  {d.summaries.map((s) => (
                    <tr key={s.platform}>
                      <td className="id"><b>{s.label}</b><span className="sub">{s.connected ? "Connected" : "Not connected"}</span></td>
                      <td className="num key" data-label="Posted">{s.connected ? s.contentPublished != null ? fmtNum(s.contentPublished) : <Unavailable reason="Not reported for this period" compact /> : <Unavailable reason={`Connect ${s.label}`} compact />}</td>
                      <td className="num" data-label="Audience">{s.connected ? s.audience != null ? fmtNum(s.audience) : <Unavailable reason="Not reported" compact /> : <Unavailable reason={`Connect ${s.label}`} compact />}</td>
                      <td className="num" data-label="Views">{s.connected ? s.views != null ? fmtNum(s.views) : <Unavailable reason={s.viewsNote ?? "Not reported by the platform"} compact /> : <Unavailable reason={`Connect ${s.label}`} compact />}</td>
                      <td className="num" data-label="Engagement">{s.connected ? s.engagement != null ? fmtNum(s.engagement) : <Unavailable reason="Not reported for this period" compact /> : <Unavailable reason={`Connect ${s.label}`} compact />}</td>
                      <td className="act">{s.connected ? <Link href={`/analytics?platform=${s.platform}`} className="s-link">Analytics</Link> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <p className="dash-note">Each platform reports its own metrics. A dash means the platform did not report that number for this period, not zero.</p>
          </Details>
        </Card>
      </div>

      {/* Today's recommendations (Growth and up; a plan note below that). */}
      {!nothingConnected && <TodayCard {...d.today} view={todayView} />}

      {!nothingConnected && (
        <Card>
          <CardHeader title="What's working" />
          {/* SOCIA's summary of the account, then formats (when there is more than one to compare), hooks, topics and
              niche trends. */}
          <BriefingLines b={d.intel.briefing} />
          <div className={d.intel.briefing.lines.length || d.intel.briefing.missing.length ? "dash-sect" : undefined}>
            {(d.intel.works.length > 0 || !d.intel.angles.length) && <WorksBars works={d.intel.works} gap={d.intel.worksGap} />}
            <AngleSections intel={d.intel} />
          </div>
          {(d.intel.works.length > 0 || d.intel.angles.length > 0 || d.intel.nicheRead) && (
            <Details label="Details" openLabel="Less"><WorksNotes works={d.intel.works} themes={d.intel.themes} postsRead={d.intel.postsRead} nicheRead={d.intel.nicheRead} /></Details>
          )}
        </Card>
      )}

      {/* The first-week list for a new account and the posting streak (lib/perks); renders nothing when neither applies. */}
      <Momentum initial={perks} />

      {/* Posts that beat the account's usual result, with an image to share (lib/share). */}
      <ShareWins />
    </div>
  );
}
