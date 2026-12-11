"use client";

// Discover's Reels as two feeds (lib/discoverFeed.ts, Noah 2026-11-24): "Recommended for you", every relevant
// Reel in one ranked grid with a small badge for where it comes from, and "Trending" (lib/trendNiche.ts, P28),
// recent Reels in the brand's niche with a lifecycle status counted from Instagram's numbers, early ones first,
// with "Adapt to my business". Browsing costs nothing; an adaptation is written only when asked
// (app/api/discover/adapt) and opens in a side panel, so the page and its scroll position stay put.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Clapperboard, Copy, ExternalLink, Lock, Plus, RefreshCw, Shuffle, ThumbsUp, TrendingUp } from "lucide-react";
import { Button, Drawer, Skeleton } from "@/components/system";
import PlanNotice from "@/components/PlanNotice";
import { isPlanError, type PlanError } from "@/lib/planErrors";
import { FEED_BADGE, FEED_PAGE, type FeedReel } from "@/lib/discoverFeed";
import { ADAPTATIONS_PER_REEL, adaptationPrompt, adaptationText, type Adaptation } from "@/lib/discoverAdapt";
import { reelKey } from "@/lib/discoverStyle";
import { STATUS_LABEL, STATUS_MEANS } from "@/lib/trendMomentum";
import { handFiles } from "@/lib/studioClips/handoff";
import { servedVideoOf, sourceOfReel } from "@/lib/studioClips/referenceSource";
import { planReferenceHref } from "@/lib/planReferences";
import { refOf } from "@/lib/trendSignals";
import { PLATFORM, ago, brief, makeLikeReel, metricLine } from "@/components/competitors/TrendingNiche";
import "./reel-feed.css";

type Props = {
  recommended: FeedReel[];
  trending: FeedReel[];
  trendingNext: number | null;
  /** Recent Reels SOCIA can still check against the niche (they show once checked). */
  trendingWaiting: number;
  /** Automatic trend discovery for this brand, when its trends were last updated, and who may change the setting. */
  trendAuto: boolean;
  trendUpdatedAt: string | null;
  /** Automatic discovery paused for this brand because nobody used it lately (lib/backgroundAi): the line to show, or null. */
  trendPaused?: string | null;
  trendCanManage: boolean;
  /** Reels with a saved adaptation for the current business profile (their keys). */
  adapted: string[];
  now: string;
  nicheAccess: boolean;
  nicheUpgrade: string | null;
  /** Why Recommended can be empty. */
  emptyWhy: string;
};

const keyOf = (r: FeedReel) => reelKey(r.url) ?? r.url;
const multLabel = (m: number) => `${m >= 10 ? m.toFixed(0) : m.toFixed(1)}× their usual`;

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

function ReelCard({ r, now, badge, metrics, trend, children }: { r: FeedReel; now: Date; badge: string | null; metrics?: string; trend?: React.ReactNode; children: React.ReactNode }) {
  const posted = ago(r.publishedAt, now);
  const meta = [metrics ?? metricLine(r), posted ? `posted ${posted}` : null].filter(Boolean).join(" | ");
  return (
    <article className="rf-card">
      <a href={r.url} target="_blank" rel="noopener noreferrer" className="rf-thumb" aria-label={`Open the ${r.format} by ${r.accountName} on ${PLATFORM[r.platform] ?? r.platform}`}>
        {r.thumb
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
          : <span className="rf-noimg">{r.format}</span>}
        {badge && <span className="rf-badge">{badge}</span>}
        {r.multiplier != null && <b className="rf-mult">{multLabel(r.multiplier)}</b>}
        <ExternalLink size={13} className="rf-open" aria-hidden />
      </a>
      <div className="rf-body">
        <span className="rf-acct">{r.accountHandle ? `@${r.accountHandle.replace(/^@/, "")}` : r.accountName}</span>
        {(r.line ?? r.title) && <p className="rf-line">{r.line ? `“${r.line}”` : r.title}</p>}
        {meta && <small className="rf-meta">{meta}</small>}
        {trend}
        <div className="rf-actions">{children}</div>
      </div>
    </article>
  );
}

const n = (v: number) => (v >= 999_950 ? `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : v >= 1000 ? `${Math.round(v / 100) / 10}K` : String(v));

/** Views and every engagement number Instagram gave. */
function allMetrics(r: FeedReel): string {
  return [r.views != null ? `${n(r.views)} views` : null, r.likes != null ? `${n(r.likes)} likes` : null, r.comments != null ? `${n(r.comments)} comments` : null].filter(Boolean).join(", ");
}

/**
 * Trending's lines on a card: the status, then what SOCIA counted (Instagram's numbers, its readings, the niche
 * accounts it reads), then, set apart and
 * labelled, SOCIA's read of the caption (why it fits the niche, a version for this business).
 */
function TrendLines({ r }: { r: FeedReel }) {
  const t = r.trend;
  if (!t) return null;
  return (
    <div className="rf-trend">
      <span className={`rf-status is-${t.status}`}>{STATUS_LABEL[t.status]}</span>
      {t.evidence[0] && (
        <div className="rf-group">
          <small className="rf-src">What SOCIA counted</small>
          <p className="rf-why">{t.evidence[0]}</p>
        </div>
      )}
      {t.watch && (
        <div className="rf-group rf-read">
          <small className="rf-src">What SOCIA saw in the video</small>
          <p className="rf-why"><b>{t.watch.format}.</b> {t.watch.opening}</p>
          {t.watch.editing && <p className="rf-why">{t.watch.editing}</p>}
          {t.watch.onScreen.length > 0 && <p className="rf-why">On screen: {t.watch.onScreen.map((w) => `\u201c${w}\u201d`).join(", ")}</p>}
          {t.watch.formatLine && <p className="rf-why">{t.watch.formatLine}</p>}
        </div>
      )}
      {(t.why || t.adapt) && (
        <div className="rf-group rf-read">
          <small className="rf-src">SOCIA&apos;s read of the caption</small>
          {t.why && <p className="rf-why"><b>Fits your niche:</b> {t.why}</p>}
          {t.adapt && <p className="rf-why"><b>Your version:</b> {t.adapt}</p>}
        </div>
      )}
      <details className="rf-more-why">
        <summary>How SOCIA knows</summary>
        <p className="rf-src"><b>{STATUS_LABEL[t.status]}:</b> {STATUS_MEANS[t.status]}</p>
        <p className="rf-src">Counted from Instagram&apos;s numbers, SOCIA&apos;s earlier readings of this Reel and the niche accounts SOCIA reads for you:</p>
        <ul>{t.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
        {t.watch && <p className="rf-src">&ldquo;What SOCIA saw&rdquo; comes from frames of the video, without its sound.</p>}
        <p className="rf-src">&ldquo;Fits your niche&rdquo; and &ldquo;Your version&rdquo; are SOCIA&apos;s read of the caption and account.</p>
      </details>
    </div>
  );
}

function SkeletonCards({ n }: { n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="rf-card rf-skel" aria-hidden>
          <Skeleton variant="block" className="rf-skel-thumb" />
          <div className="rf-body"><Skeleton variant="meta" width="50%" /><Skeleton width="90%" /><Skeleton width="70%" /></div>
        </div>
      ))}
    </>
  );
}

/** "Updated 3 hours ago", from when the brand's trends were last refreshed. */
function updatedLine(iso: string | null, now: Date): string {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (!Number.isFinite(mins)) return "";
  if (mins < 2) return "Updated just now";
  if (mins < 60) return `Updated ${mins} minutes ago`;
  const h = Math.round(mins / 60);
  if (h < 36) return `Updated ${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `Updated ${d} days ago`;
}

/** Trending's own controls: automatic discovery On / Off, when trends were last updated, and Refresh. */
function TrendControls({ auto: firstAuto, updatedAt, paused, canManage, now: serverNow, onRefreshed }: { auto: boolean; updatedAt: string | null; paused?: string | null; canManage: boolean; now: Date; onRefreshed: () => void }) {
  const router = useRouter();
  // "Updated ... ago" follows the viewer's clock, so a tab left open doesn't keep saying "just now".
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const [auto, setAuto] = useState(firstAuto);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const toggle = async (on: boolean) => {
    setSaving(true); setNote(null);
    try {
      const res = await fetch("/api/discover/trending/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auto: on }) });
      const j = (await res.json().catch(() => ({}))) as { auto?: boolean; error?: string };
      if (!res.ok) throw new Error(j.error || "That couldn't be saved just now.");
      setAuto(j.auto === true);
    } catch (e) {
      setNote({ text: (e as Error).message, error: true });
    } finally {
      setSaving(false);
    }
  };
  const refresh = async () => {
    setRefreshing(true); setNote(null);
    try {
      const res = await fetch("/api/discover/trending/refresh", { method: "POST" });
      const j = (await res.json().catch(() => ({}))) as { error?: string; note?: string; updated?: boolean };
      if (!res.ok) throw new Error(j.error || "SOCIA couldn't refresh trends just now.");
      if (j.note) setNote({ text: j.note, error: false });
      if (j.updated) { onRefreshed(); router.refresh(); }
    } catch (e) {
      setNote({ text: (e as Error).message, error: true });
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <div className="rf-controls">
      {canManage ? (
        <label className="rf-auto">
          <input type="checkbox" role="switch" checked={auto} disabled={saving} onChange={(e) => toggle(e.target.checked)} aria-describedby={updatedAt ? "rf-auto-note" : undefined} />
          <span>Automatic trend discovery: {auto ? "On" : "Off"}</span>
        </label>
      ) : (
        <span className="rf-auto">Automatic trend discovery: {auto ? "On" : "Off"}<small className="rf-updated">Set by the workspace owner or an admin</small></span>
      )}
      {(refreshing || updatedAt) && <small id="rf-auto-note" className="rf-updated">{refreshing ? "Refreshing trends. This can take a minute." : updatedLine(updatedAt, now)}</small>}
      <Button size="sm" variant="ghost" busy={refreshing} disabled={refreshing} onClick={refresh}><RefreshCw size={13} aria-hidden /> Refresh</Button>
      {paused && auto && !refreshing && !note && <p className="rf-note">{paused}</p>}
      {note && <p className={note.error ? "rf-error" : "rf-note"} role={note.error ? "alert" : "status"}>{note.text}</p>}
    </div>
  );
}

export default function ReelFeed({ recommended, trending: firstTrending, trendingNext, trendingWaiting, trendAuto, trendUpdatedAt, trendPaused, trendCanManage, adapted, now: nowIso, nicheAccess, nicheUpgrade, emptyWhy }: Props) {
  const router = useRouter();
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const [shown, setShown] = useState(FEED_PAGE);
  const [trending, setTrending] = useState(firstTrending);
  // A refresh brings new server data: show it (the first page again, and its "Load more" position).
  // New server data replaces the list only after Trending's own Refresh, or while nobody has loaded more: a
  // background refresh of the page never drops the Reels a person loaded with "Load more".
  const resetOnData = useRef(false);
  const loadedMore = useRef(false);
  useEffect(() => {
    if (!resetOnData.current && loadedMore.current) return;
    resetOnData.current = false;
    loadedMore.current = false;
    setTrending(firstTrending);
    setNext(trendingNext);
  }, [firstTrending, trendingNext]);
  const [next, setNext] = useState(trendingNext);
  const [loading, setLoading] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // The panel: which Reel, the adaptations written for it, which one is shown.
  const [open, setOpen] = useState<FeedReel | null>(null);
  const [versions, setVersions] = useState<Record<string, Adaptation[]>>({});
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; plan?: PlanError } | null>(null);
  const [hasSaved] = useState(() => new Set(adapted));
  const asking = useRef(false);


  const loadMore = useCallback(async () => {
    if (next == null || loading) return;
    setLoading(true); setMoreError(null);
    try {
      const res = await fetch(`/api/discover/trending?offset=${next}`);
      const j = (await res.json().catch(() => ({}))) as { reels?: FeedReel[]; next?: number | null; error?: string };
      if (!res.ok) { setMoreError(j.error ?? "SOCIA couldn't load more Reels. Try again."); return; }
      loadedMore.current = true;
      setTrending((t) => { const have = new Set(t.map((r) => r.url)); return [...t, ...(j.reels ?? []).filter((r) => !have.has(r.url))]; });
      setNext(j.next ?? null);
    } catch {
      setMoreError("Couldn't reach SOCIA. Try again.");
    } finally { setLoading(false); }
  }, [next, loading]);

  const copyBrief = async (id: string, text: string) => {
    if (await copyText(text)) { setCopied(id); setTimeout(() => setCopied((c) => (c === id ? null : c)), 2000); }
    else window.prompt("Copy this brief", text);
  };

  /** Ask for adaptations: the saved ones first (free); a new one only when there are none, or when `again`. */
  const adapt = useCallback(async (r: FeedReel, again: boolean) => {
    if (asking.current) return;
    asking.current = true; setBusy(true); setError(null);
    const k = keyOf(r);
    try {
      const have = versions[k]?.length ?? 0;
      let list: Adaptation[] | null = null;
      if (!again && !have && hasSaved.has(k)) {
        const res = await fetch(`/api/discover/adapt?url=${encodeURIComponent(r.url)}`);
        const j = (await res.json().catch(() => ({}))) as { adaptations?: Adaptation[] };
        if (res.ok && j.adaptations?.length) list = j.adaptations;
      }
      if (!list) {
        const res = await fetch("/api/discover/adapt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reel: r, again, have }) });
        const j = (await res.json().catch(() => ({}))) as { adaptations?: Adaptation[]; error?: string };
        if (!res.ok || !j.adaptations?.length) { setError(isPlanError(j) ? { text: j.error ?? "", plan: j } : { text: j.error ?? "SOCIA couldn't write the adaptation. Try again; nothing was used." }); return; }
        list = j.adaptations;
      }
      setVersions((v) => ({ ...v, [k]: list! }));
      hasSaved.add(k);
      setPick(list.length - 1);
    } catch {
      setError({ text: "Couldn't reach SOCIA. Try again; nothing was used." });
    } finally { asking.current = false; setBusy(false); }
  }, [versions, hasSaved]);

  const openPanel = (r: FeedReel) => {
    setOpen(r); setError(null);
    const k = keyOf(r);
    setPick(Math.max(0, (versions[k]?.length ?? 1) - 1));
    if (!versions[k]?.length) void adapt(r, false);
  };

  // Make this video: the adaptation is the brief, and the original Reel goes with it as the reference (its pace,
  // shots and text style), fetched by the editor through SOCIA; the person's own clips make the video.
  const make = (r: FeedReel, a: Adaptation) => {
    const reference = { url: servedVideoOf(r), name: `${r.accountHandle ? `@${r.accountHandle}` : r.accountName} ${r.format}.mp4`, reel: sourceOfReel(r) };
    handFiles("edit", [], { prompt: adaptationPrompt(a), reference });
    router.push("/studio?mode=edit");
  };

  if (!nicheAccess) {
    return (
      <section className="ov-card cx2-card rf" aria-labelledby="rf-rec">
        <div className="cx2-card-head"><h2 id="rf-rec"><Lock size={14} aria-hidden /> Recommended for you</h2></div>
        <p className="rf-empty">Reels to copy and adapt are on {nicheUpgrade ? `the ${nicheUpgrade[0].toUpperCase()}${nicheUpgrade.slice(1)} plan` : "a paid plan"}. <Link href={`/pricing${nicheUpgrade ? `?plan=${nicheUpgrade}` : ""}`}>See plans</Link></p>
      </section>
    );
  }

  const rec = recommended.slice(0, shown);
  const panelKey = open ? keyOf(open) : null;
  const list = panelKey ? versions[panelKey] ?? [] : [];
  const a = list[Math.min(pick, list.length - 1)] ?? null;

  return (
    <>
      <section className="ov-card cx2-card rf" aria-labelledby="rf-rec">
        <div className="cx2-card-head">
          <h2 id="rf-rec"><ThumbsUp size={14} aria-hidden /> Recommended for you</h2>
          {recommended.length > 0 && <span className="cx2-micro">{recommended.length} Reels</span>}
        </div>
        {recommended.length === 0 ? <p className="rf-empty">{emptyWhy}</p> : (
          <>
            <div className="rf-grid">
              {rec.map((r) => (
                <ReelCard key={r.url} r={r} now={now} badge={FEED_BADGE[r.source]}>
                  <Button size="sm" variant="primary" onClick={() => makeLikeReel(r, (href) => router.push(href))} title="Opens the video editor with a brief written from this Reel; you add your clips.">
                    <Clapperboard size={13} aria-hidden /> Make a video like this
                  </Button>
                  <span className="rf-row">
                    {/* The Reel goes to the plan form as a reference, never as words in Your ideas (lib/planReferences.ts). */}
                    {planReferenceHref(refOf(r)) && <Link href={planReferenceHref(refOf(r))!} className="ov-btn outline small"><Plus size={13} aria-hidden /> Add to my plan</Link>}
                    <button type="button" className="ov-btn ghost small" onClick={() => copyBrief(r.url, brief(r))}>
                      {copied === r.url ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />} {copied === r.url ? "Copied" : "Copy brief"}
                    </button>
                  </span>
                </ReelCard>
              ))}
            </div>
            {shown < recommended.length && (
              <button type="button" className="ov-btn ghost small rf-more" onClick={() => setShown((n) => n + FEED_PAGE)}>Load more Reels</button>
            )}
          </>
        )}
      </section>

      <section className="ov-card cx2-card rf" aria-labelledby="rf-trend">
        <div className="cx2-card-head">
          <h2 id="rf-trend"><TrendingUp size={14} aria-hidden /> Trending Reels</h2>
        </div>
        {nicheAccess && <TrendControls auto={trendAuto} updatedAt={trendUpdatedAt} paused={trendPaused} canManage={trendCanManage} now={now} onRefreshed={() => { resetOnData.current = true; }} />}
        <p className="rf-lead">Reels in your niche taking off now: early trends first, then ones already crowded or slowing. Instagram Reels from the accounts SOCIA reads; TikTok can&apos;t be searched.</p>
        {trending.length === 0 ? (
          <p className="rf-empty">{trendingWaiting > 0
            ? `SOCIA is checking ${trendingWaiting === 1 ? "a recent Reel" : `${trendingWaiting} recent Reels`} against your niche. Open Discover again in a minute to see what fits.`
            : "Nothing in your niche is taking off right now that SOCIA can see. It checks again each time it reads the accounts in your niche."}</p>
        ) : (
          <div className="rf-grid">
            {trending.map((r) => {
              const saved = Boolean(versions[keyOf(r)]?.length) || hasSaved.has(keyOf(r));
              return (
                <ReelCard key={r.url} r={r} now={now} badge={null} metrics={allMetrics(r)} trend={<TrendLines r={r} />}>
                  <Button size="sm" variant="primary" onClick={() => openPanel(r)}>
                    <Shuffle size={13} aria-hidden /> {saved ? "See my adaptation" : "Adapt to my business"}
                  </Button>
                </ReelCard>
              );
            })}
            {loading && <SkeletonCards n={4} />}
          </div>
        )}
        {moreError && <p className="rf-error" role="alert">{moreError}</p>}
        {next != null && !loading && <button type="button" className="ov-btn ghost small rf-more" onClick={loadMore}>Load more Reels</button>}
        <small className="cx2-foot">Numbers are what Instagram published for each Reel, against that account&apos;s own usual. A status describes what already happened to other accounts&apos; Reels, not a forecast for yours.</small>
      </section>

      <Drawer open={open != null} onOpenChange={(o) => { if (!o) setOpen(null); }} title="Adapt to my business" width={560}>
        {open && (
          <div className="rf-panel">
            <a href={open.url} target="_blank" rel="noopener noreferrer" className="rf-orig">
              {open.thumb
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={open.thumb} alt="" referrerPolicy="no-referrer" />
                : <span className="rf-noimg">{open.format}</span>}
              <span>
                <b>{open.accountHandle ? `@${open.accountHandle.replace(/^@/, "")}` : open.accountName}</b>
                {(open.line ?? open.title) && <span className="rf-line">{open.line ?? open.title}</span>}
                <small>{[metricLine(open), open.multiplier != null ? multLabel(open.multiplier) : null].filter(Boolean).join(" | ")}</small>
              </span>
            </a>
            <p className="rf-note">SOCIA read this Reel&apos;s caption, numbers and cover, not the video itself.</p>

            {busy && !a && <div className="rf-writing" role="status"><Skeleton variant="title" width="80%" /><Skeleton width="95%" /><Skeleton width="90%" /><Skeleton width="60%" /><span className="s-sr">Writing your adaptation</span></div>}
            {error && (error.plan ? <PlanNotice error={error.plan} compact /> : (
              <p className="rf-error" role="alert">{error.text} <Button size="sm" variant="ghost" onClick={() => adapt(open, list.length > 0)}>Try again</Button></p>
            ))}

            {a && (
              <div className="rf-adapt" aria-busy={busy}>
                {list.length > 1 && (
                  <div className="rf-versions" role="group" aria-label="Adaptations">
                    {list.map((_, i) => <button key={i} type="button" className={`rf-ver${i === pick ? " is-on" : ""}`} aria-pressed={i === pick} onClick={() => setPick(i)}>Version {i + 1}</button>)}
                  </div>
                )}
                <h3>{a.concept}</h3>
                {a.hook && <p className="rf-hook">&ldquo;{a.hook}&rdquo;</p>}
                <dl className="rf-facts">
                  <div><dt>Length</dt><dd>About {a.durationSec} seconds</dd></div>
                  {a.cta && <div><dt>Call to action</dt><dd>{a.cta}</dd></div>}
                </dl>
                {a.keeps && <p className="rf-keeps"><b>From the original:</b> {a.keeps}</p>}
                <h4>How to film it</h4>
                <ol className="rf-steps">{a.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                {a.shots.length > 0 && (<><h4>Shots</h4><ul className="rf-list">{a.shots.map((s, i) => <li key={i}>{s}</li>)}</ul></>)}
                {a.editing && (<><h4>Editing</h4><p>{a.editing}</p></>)}
                {a.onScreenText.length > 0 && (<><h4>On-screen text</h4><ul className="rf-list">{a.onScreenText.map((s, i) => <li key={i}>&ldquo;{s}&rdquo;</li>)}</ul></>)}
                {a.why && (<><h4>Why it could work</h4><p>{a.why}</p></>)}
                <div className="rf-panel-actions">
                  <Button variant="primary" onClick={() => make(open, a)}><Clapperboard size={14} aria-hidden /> Make this video</Button>
                  {planReferenceHref(refOf(open)) && <Link href={planReferenceHref(refOf(open))!} className="ov-btn outline small"><Plus size={13} aria-hidden /> Add to my plan</Link>}
                  <button type="button" className="ov-btn ghost small" onClick={() => copyBrief(`a:${panelKey}:${pick}`, adaptationText(a, open))}>
                    {copied === `a:${panelKey}:${pick}` ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />} {copied === `a:${panelKey}:${pick}` ? "Copied" : "Copy brief"}
                  </button>
                  <Button size="sm" variant="ghost" busy={busy} disabled={busy || list.length >= ADAPTATIONS_PER_REEL} onClick={() => adapt(open, true)} title={list.length >= ADAPTATIONS_PER_REEL ? "You've had the most adaptations for this Reel. Pick one of them." : undefined}>
                    <RefreshCw size={13} aria-hidden /> Try another adaptation ({ADAPTATIONS_PER_REEL - list.length} left)
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
