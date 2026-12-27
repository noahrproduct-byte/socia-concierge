"use client";

// TikTok analytics, in the same frame and sections as every other platform
// (components/analytics/AnalyticsFrame.tsx). Built only from what TikTok's
// developer API gives: profile counts and per-video lifetime totals. Sections
// TikTok can't fill say why (lib/analyticsSections.ts); no daily chart is drawn
// because TikTok gives no daily series, and withheld counts show as NOT_REPORTED.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Users, Heart, Eye, Film, BarChart3, ExternalLink, Play, ArrowRight, RefreshCw } from "lucide-react";
import StatTile from "./ov/StatTile";
import FollowerChart from "./ov/FollowerChart";
import OverviewChart from "./ov/OverviewChart";
import { useAnalyticsSection, PlatformLimit, NOT_REPORTED } from "./analytics/AnalyticsFrame";
import { Locked, type AnalyticsGate } from "./AnalyticsV3";
import { CAPABILITIES, tileBasis } from "@/lib/analyticsSections";
import { fmtNum } from "@/lib/overview";
import type { FollowerGranularity } from "@/lib/followers";
import type { Granularity } from "@/lib/overview";
import type { TikTokAnalyticsData, TtStat, TtTopVideo } from "@/lib/metrics/tiktok";
import "./planRange.css";
import "./platformAnalytics.css";

const TILE: Record<string, { Icon: typeof Users; tone: string }> = {
  followers: { Icon: Users, tone: "info" },
  likes: { Icon: Heart, tone: "pink" },
  videos: { Icon: Film, tone: "primary" },
  typical: { Icon: Eye, tone: "primary" },
  avg: { Icon: BarChart3, tone: "success" },
};

/** The account now, then what a recent video does. The number of videos is in the header. */
const TILES = ["followers", "typical", "avg", "likes"];

const CAP = CAPABILITIES.tiktok;
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const count = (n: number | null) => (n != null ? fmtNum(n) : NOT_REPORTED);

/**
 * TikTok's picture links are signed and stop working after some hours. Every sync brings new ones, so a dead link means
 * the numbers are old too: the placeholder takes its place rather than a broken image.
 */
function Cover({ src }: { src: string | null }) {
  const [dead, setDead] = useState(false);
  if (!src || dead) return <span className="yt-vid-ph tt-cover" aria-hidden><Play size={14} /></span>;
  // A link can fail before React attaches onError (the page is server-rendered), so the first look checks too.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="tt-cover" src={src} alt="" width={36} height={48} loading="lazy" onError={() => setDead(true)} ref={(el) => { if (el?.complete && el.naturalWidth === 0) setDead(true); }} />;
}

function Avatar({ src, name }: { src: string | null; name: string }) {
  const [dead, setDead] = useState(false);
  if (!src || dead) return <span className="pa-avatar pa-avatar-ph" aria-hidden>{name.trim().charAt(0) || "t"}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pa-avatar" src={src} alt="" width={40} height={40} onError={() => setDead(true)} ref={(el) => { if (el?.complete && el.naturalWidth === 0) setDead(true); }} />;
}

/** How current the numbers are, with "Update now"; and when they have stopped updating, why and what to do. */
function Freshness({ data: d, canReconnect, canUpdate }: { data: TikTokAnalyticsData; canReconnect: boolean; canUpdate: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // TikTok's own answer to "Update now" settles it, whatever the dates suggested.
  const [refused, setRefused] = useState(false);
  const f = d.freshness;
  const broken = refused || f.state === "reconnect";
  const update = async () => {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/sync/tiktok", { method: "POST" });
      const j = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      if (res.ok) { setRefused(false); router.refresh(); }
      else if (j?.code === "reconnect") setRefused(true);
      else setError(j?.error ?? "The update didn't work. Try again.");
    } catch {
      setError("The update didn't work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const button = canUpdate && (
    <button type="button" className="tt-update" onClick={update} disabled={busy}>
      <RefreshCw size={13} className={busy ? "spin" : ""} aria-hidden /> {busy ? "Updating" : broken ? "Check again" : "Update now"}
    </button>
  );
  if (!broken && f.state === "fresh") {
    return (
      <div className="tt-fresh">
        <small role="status">{busy ? "Reading TikTok" : error ?? `Updated ${f.lastLabel}${f.nextLabel ? `. Next update ${f.nextLabel}` : ""}`}</small>
        {button}
      </div>
    );
  }
  return (
    <section className="tt-stale" aria-label="TikTok numbers are out of date">
      <div role="status">
        <b>{broken ? "TikTok has stopped sharing new numbers with SOCIA" : "TikTok's numbers are late"}</b>
        <p>
          {f.lastRead ? `Everything below is from ${broken ? fmtDay(f.lastRead) : f.lastLabel}. ` : ""}
          {broken
            ? canReconnect ? "The connection to TikTok has ended. Reconnect the same account to get current numbers. Your history stays." : "The connection to TikTok has ended. Ask the workspace owner or an admin to reconnect it in Settings."
            : "The last tries didn't get through. SOCIA keeps trying every few minutes."}
          {error ? ` ${error}` : ""}
        </p>
      </div>
      <div className="tt-stale-acts">
        {broken && canReconnect && <a className="tt-reconnect" href="/api/auth/tiktok/start">Reconnect TikTok</a>}
        {button}
      </div>
    </section>
  );
}

function VideoTable({ rows, compact = false }: { rows: TtTopVideo[]; compact?: boolean }) {
  return (
    <div className="dsh-tablescroll">
      <table className="dsh-table yt-table">
        <thead>
          <tr>
            <th>Video</th>
            <th className="num">Views</th>
            <th className="num">Likes</th>
            <th className="num">Comments</th>
            {!compact && <th className="num">Shares</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => (
            <tr key={v.id}>
              <td>
                {/* Some videos come without a share link; the row still shows. */}
                <a className="yt-vid" href={v.url ?? undefined} target="_blank" rel="noopener noreferrer">
                  <Cover key={v.cover} src={v.cover} />
                  <span className="yt-vid-meta">
                    <b title={v.title}>{v.title}</b>
                    <small>{v.published ? fmtDay(v.published) : ""}</small>
                  </span>
                  {v.url && <ExternalLink size={12} className="yt-vid-ext" />}
                </a>
              </td>
              <td className="num">{count(v.views)}</td>
              <td className="num">{count(v.likes)}</td>
              <td className="num">{count(v.comments)}</td>
              {!compact && <td className="num">{count(v.shares)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BASIS: Record<TikTokAnalyticsData["rankBasis"], string> = {
  views: "by views, lifetime",
  engagement: "by likes, comments and shares, lifetime",
  recent: "newest first: TikTok didn't report a count for every video",
};

export default function TikTokAnalytics({ data: d, gate, canReconnect = false, canUpdate = false }: { data: TikTokAnalyticsData; gate?: AnalyticsGate; canReconnect?: boolean; canUpdate?: boolean }) {
  const [list, setList] = useState<"top" | "latest">("top");
  const videoCount = d.stats.find((s) => s.key === "videos");
  const { section: tab, setSection } = useAnalyticsSection();
  const [fgran, setFgran] = useState<FollowerGranularity>("day");
  const [vgran, setVgran] = useState<Granularity>("day");
  // Weekly and monthly sums only when every day was measured; otherwise a sum would hide missing days.
  const vgOptions: [Granularity, string][] = d.viewsComplete ? [["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"]] : [["day", "Daily"]];
  const viewsChart = (title: string, id: string) =>
    d.viewsSeries ? (
      <section className="ov-card" aria-labelledby={id}>
        <div className="ov-card-head wrap">
          <div><h2 id={id}>{title}</h2><span className="ov-card-sub">Measured by SOCIA · not reported by TikTok</span></div>
          {vgOptions.length > 1 && (
            <div className="ov-seg" role="group" aria-label="Group by">
              {vgOptions.map(([g, label]) => <button key={g} type="button" className={vgran === g ? "on" : ""} aria-pressed={vgran === g} onClick={() => setVgran(g)}>{label}</button>)}
            </div>
          )}
        </div>
        <div className="av-perf-summary"><b>{fmtNum(d.viewsSeries.total!)}</b> <em className="muted">views measured in the {d.rangeLabel.toLowerCase()}</em></div>
        <OverviewChart series={d.viewsSeries} granularity={d.viewsComplete ? vgran : "day"} showPrevious={d.viewsSeries.prevTotal != null} />
        <p className="pa-note">{d.viewsSeries.note}</p>
      </section>
    ) : null;
  const noHistory = (title: string, id: string) => (
    <section className="ov-card" aria-labelledby={id}>
      <div className="ov-card-head"><h2 id={id}>{title}</h2></div>
      <div className="ov-empty small"><b>{d.history.title}</b><p>{d.history.note}</p></div>
    </section>
  );
  const engagementChart = (id: string) =>
    d.engagementSeries ? (
      <section className="ov-card" aria-labelledby={id}>
        <div className="ov-card-head wrap">
          <div><h2 id={id}>Likes, comments and shares</h2><span className="ov-card-sub">Measured by SOCIA · not reported by TikTok</span></div>
        </div>
        <div className="av-perf-summary">
          <b>{fmtNum(d.engagementSeries.total!)}</b> <em className="muted">gained in the {d.rangeLabel.toLowerCase()}</em>
          {d.engagementTotals.likes != null && d.engagementTotals.comments != null && d.engagementTotals.shares != null && (
            <em className="muted"> · {fmtNum(d.engagementTotals.likes)} likes, {fmtNum(d.engagementTotals.comments)} comments, {fmtNum(d.engagementTotals.shares)} shares</em>
          )}
        </div>
        <OverviewChart series={d.engagementSeries} granularity={d.engagementComplete ? vgran : "day"} showPrevious={d.engagementSeries.prevTotal != null} />
        <p className="pa-note">{d.engagementSeries.note}</p>
      </section>
    ) : null;
  const go = (t: "content" | "growth") => { setSection(t); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return (
    <div className="av yta2" aria-label="TikTok analytics">
      <header className="pa-head">
        <Avatar key={d.profile.avatar} src={d.profile.avatar} name={d.profile.name ?? "TikTok"} />
        <div className="pa-head-meta">
          <h2>{d.profile.name ?? "TikTok"}</h2>
          <small>TikTok{d.profile.username ? ` · @${d.profile.username}` : ""}{d.profile.verified ? " · Verified" : ""}{videoCount?.status === "ok" ? ` · ${videoCount.value} videos` : ""}</small>
        </div>
        {d.freshness.state === "fresh" && <Freshness data={d} canReconnect={canReconnect} canUpdate={canUpdate} />}
      </header>
      {d.freshness.state !== "fresh" && <Freshness data={d} canReconnect={canReconnect} canUpdate={canUpdate} />}

      {d.countsNote && <p className="pa-note" role="status">{d.countsNote}</p>}

      {/* ================================================== OVERVIEW */}
      {tab === "overview" && (
        <>
          <div className="ov-kpis four">
            {TILES.map((k) => d.stats.find((s) => s.key === k)).filter((s): s is TtStat => s != null).map((s) => {
              const t = TILE[s.key] ?? TILE.videos;
              return <StatTile key={s.key} Icon={t.Icon} tone={t.tone} label={s.label} value={s.value} note={s.note} status={s.status} basis={tileBasis("tiktok", s.key, s.status)} />;
            })}
          </div>
          {viewsChart("Performance Over Time", "tt-perf-h") ?? noHistory("Performance Over Time", "tt-perf-h")}
          {d.observations.length > 0 && (
            <section className="ov-card" aria-labelledby="tt-obs-h">
              <div className="ov-card-head"><div><h2 id="tt-obs-h">What stands out</h2><span className="ov-card-sub">From your recent videos&apos; totals{d.freshness.state !== "fresh" && d.freshness.lastRead ? ` on ${fmtDay(d.freshness.lastRead)}` : ""}</span></div></div>
              <ul className="tt-obs">{d.observations.map((o) => <li key={o}>{o}</li>)}</ul>
            </section>
          )}
          <section className="ov-card" aria-labelledby="tt-top-h">
            <div className="ov-card-head">
              <div><h2 id="tt-top-h">Videos</h2><span className="ov-card-sub">{list === "top" ? `${BASIS[d.rankBasis]}, of your ${d.videos.length} most recent` : "newest first, lifetime totals"}</span></div>
              <div className="ov-seg" role="group" aria-label="Which videos">
                {(["top", "latest"] as const).map((k) => <button key={k} type="button" className={list === k ? "on" : ""} aria-pressed={list === k} onClick={() => setList(k)}>{k === "top" ? "Top" : "Latest"}</button>)}
              </div>
              {d.videos.length > d.topVideos.length && <button type="button" className="ov-link" onClick={() => go("content")}>All videos <ArrowRight size={13} /></button>}
            </div>
            {d.topVideos.length ? <VideoTable rows={list === "top" ? d.topVideos : d.latestVideos} compact /> : (
              <div className="ov-empty small"><b>No videos synced yet</b><p>Your recent TikTok videos appear here after the next sync, with the counts TikTok reports.</p></div>
            )}
          </section>
        </>
      )}

      {/* ================================================== CONTENT */}
      {tab === "content" && (
        <section className="ov-card" id="posts" aria-labelledby="tt-ct-h">
          <div className="ov-card-head">
            <div><h2 id="tt-ct-h">Content Performance</h2><span className="ov-card-sub">{CAP.content.note}</span></div>
          </div>
          {d.videos.length ? <VideoTable rows={d.videos} /> : (
            <div className="ov-empty small"><b>No videos synced yet</b><p>Your recent TikTok videos appear here after the next sync.</p></div>
          )}
        </section>
      )}

      {/* ================================================== AUDIENCE */}
      {tab === "audience" && (
        <>
          <section className="ov-card" aria-labelledby="tt-au-h">
            <div className="ov-card-head"><h2 id="tt-au-h">Followers</h2><button type="button" className="ov-link" onClick={() => go("growth")}>Follower history <ArrowRight size={13} /></button></div>
            <div className="au-stats">
              <div><small>Followers now</small><b>{d.followerStats.now != null ? d.followerStats.now.toLocaleString("en-US") : NOT_REPORTED}</b></div>
              <div><small>History</small><b>{d.followerStats.days} day{d.followerStats.days === 1 ? "" : "s"}</b></div>
            </div>
          </section>
          <PlatformLimit title="Audience demographics" cap={CAP.audience} platformName="TikTok" />
        </>
      )}

      {/* ================================================== POSTING TIMES */}
      {tab === "times" && <PlatformLimit title="Posting Times" cap={CAP.times} platformName="TikTok" />}

      {/* ================================================== GROWTH */}
      {tab === "growth" && gate?.growth && (
        <section className="ov-card" aria-labelledby="tt-gr-lock-h">
          <div className="ov-card-head"><h2 id="tt-gr-lock-h">Growth</h2><span className="ov-card-sub">How your followers are trending.</span></div>
          <Locked plan={gate.growth} title="Growth analysis" blurb="Your TikTok follower history, recorded by SOCIA once a day." from="tiktok_growth_tab" />
        </section>
      )}
      {tab === "growth" && !gate?.growth && (
        <>
          <section className="ov-card" aria-labelledby="tt-fol-h">
            <div className="ov-card-head wrap">
              <h2 id="tt-fol-h">Follower history</h2>
              <div className="ov-seg" role="group" aria-label="Group by">
                {(["day", "week", "month"] as const).map((g) => <button key={g} type="button" className={fgran === g ? "on" : ""} aria-pressed={fgran === g} onClick={() => setFgran(g)}>{g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}</button>)}
              </div>
              <span className="ov-range-label">{d.rangeLabel}</span>
            </div>
            <div className="au-stats">
              <div><small>Followers now</small><b>{d.followerStats.now != null ? d.followerStats.now.toLocaleString("en-US") : NOT_REPORTED}</b></div>
              <div><small>Net change</small><b className={d.followerStats.net == null ? "" : d.followerStats.net >= 0 ? "up" : "down"}>{d.followerStats.net == null ? NOT_REPORTED : `${d.followerStats.net >= 0 ? "+" : "−"}${Math.abs(d.followerStats.net).toLocaleString("en-US")}`}</b></div>
              <div><small>History</small><b>{d.followerStats.days} day{d.followerStats.days === 1 ? "" : "s"}</b></div>
            </div>
            {d.followerPoints.length >= 2 ? (
              <FollowerChart points={d.followerPoints} granularity={fgran} height={220} />
            ) : (
              <div className="ov-empty small"><b>Not enough history yet</b><p>SOCIA records your follower count once a day. The chart appears after two days of records.</p></div>
            )}
            <div className="au-note">
              <p>Recorded by SOCIA once a day{d.followerStats.firstDay ? ` since ${fmtDay(d.followerStats.firstDay + "T00:00:00Z")}` : ""}. Counts from before TikTok was connected aren&apos;t available from TikTok and are never estimated.</p>
            </div>
          </section>
          {viewsChart("Views trend", "tt-vt-h") ?? noHistory("Views trend", "tt-vt-h")}
          {engagementChart("tt-eng-h")}
        </>
      )}
    </div>
  );
}
