"use client";

// Goals and platforms (/dashboard/goals): goals, connected platforms, the posting streak and first week, video ideas
// and posts worth sharing again, moved off Home on 2026-12-21 so Home answers only "what do I do today". The same
// pieces and the same data as before (lib/dashboardLoad.ts); nothing new is computed here.
import "@/app/(app)/dashboard/dashboard.css";
import Link from "next/link";
import { ArrowLeft, Film, Image as ImageIcon } from "lucide-react";
import { ButtonLink, Card, CardHeader, PlatformMark, Skeleton, TableWrap, Unavailable, type Platform } from "@/components/system";
import Mounted from "@/components/ov/Mounted";
import Momentum from "./Momentum";
import ShareWins from "./ShareWins";
import VideoIdeasCard from "@/components/VideoIdeasCard";
import RepurposeCard from "@/components/RepurposeCard";
import { AngleSections, BriefingLines, GoalBars, GoalNotes, WorksBars, WorksNotes } from "./IntelSections";
import TodayCard, { useTodaySummary } from "@/components/TodayCard";
import DateRangeSelector from "@/components/DateRangeSelector";
import AccountSwitcher from "@/components/AccountSwitcher";
import { Details } from "./motion";
import { fmtNum } from "@/lib/overview";
import type { DashboardData } from "./Dashboard";

export default function GoalsPage({ d }: { d: DashboardData }) {
  const nothingConnected = !d.summaries.some((s) => s.connected);
  const todayView = useTodaySummary(d.today.facts);
  return (
    <div className="dash-stack">
      <header className="dash-head">
        <div className="dash-hello">
          <Link href="/dashboard" className="s-link"><ArrowLeft aria-hidden size={14} /> Home</Link>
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

      {/* Today's recommendations (Growth+) and what SOCIA read this week, moved from Home on 2026-12-21. */}
      {!nothingConnected && (
        <Card>
          <CardHeader title="Recommendations" />
          <BriefingLines b={d.intel.briefing} />
          <TodayCard {...d.today} view={todayView} />
        </Card>
      )}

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
                  <b>{s.label}</b>
                  {s.connected ? (
                    <small>{s.audience != null ? `${fmtNum(s.audience)} ${s.audienceLabel || "audience"}` : "Connected"}</small>
                  ) : (
                    <ButtonLink href={s.platform === "instagram" ? d.connectHref : "/settings#accounts"} size="sm">Connect</ButtonLink>
                  )}
                </span>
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

      {!nothingConnected && (
        <Card>
          <CardHeader title="What's working" />
          {/* Formats when there is more than one to compare; hooks, topics and niche trends always. */}
          {(d.intel.works.length > 0 || !d.intel.angles.length) && <WorksBars works={d.intel.works} gap={d.intel.worksGap} />}
          <AngleSections intel={d.intel} />
          {(d.intel.works.length > 0 || d.intel.angles.length > 0 || d.intel.nicheRead) && (
            <Details label="Details" openLabel="Less"><WorksNotes works={d.intel.works} themes={d.intel.themes} postsRead={d.intel.postsRead} nicheRead={d.intel.nicheRead} /></Details>
          )}
        </Card>
      )}

      {/* The first-week list for a new account and the posting streak (lib/perks); renders nothing when neither applies. */}
      <Momentum />

      <div className="dash-trio">
        {!nothingConnected && (
          <Card>
            <CardHeader title="Video ideas" />
            <p className="dash-line">Ideas in the theme of your own posts, with a shot plan.</p>
            <Details label="Open" openLabel="Close"><div className="dash-nested"><VideoIdeasCard /></div></Details>
          </Card>
        )}
        {(d.reposts?.length ?? 0) > 0 && (
          <Card>
            <CardHeader title="Ready to post again" />
            <p className="dash-line">Your best posts old enough to share again. Each becomes a draft for you to approve.</p>
            <Details label="Open" openLabel="Close"><div className="dash-nested"><RepurposeCard candidates={d.reposts!} variant="again" /></div></Details>
          </Card>
        )}
        {d.repurpose.length > 0 && (
          <Card>
            <CardHeader title="Worth posting again" />
            <ul className="dash-thumbs" aria-label="Posts worth reposting">
              {d.repurpose.slice(0, 4).map((c) => (
                <li key={c.key} title={c.title}>
                  {c.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.thumb} alt={c.title} width={56} height={56} loading="lazy" />
                  ) : (
                    <span className="dash-thumb-ph" aria-label={c.title}>{c.kind === "video" ? <Film aria-hidden /> : <ImageIcon aria-hidden />}</span>
                  )}
                </li>
              ))}
            </ul>
            <Details label="Open" openLabel="Close"><div className="dash-nested"><RepurposeCard candidates={d.repurpose} /></div></Details>
          </Card>
        )}
      </div>

      {/* Posts that beat the account's usual result, with an image to share (lib/share). */}
      <ShareWins />
    </div>
  );
}
