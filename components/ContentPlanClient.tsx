"use client";

import { cleanWeekOf, weekMade } from "@/lib/planWeek";
import { PLATFORM_WORD, plannedDateOf, postKey, postedFromPlatform, strongMatch, type OwnPost, type PostPlatform } from "@/lib/planPosted";
import ImproveDialog from "@/components/plan/ImproveDialog";
import { mergeBeats } from "@/lib/planImprove";
import PostedDialog from "@/components/plan/PostedDialog";
import type { PlanPosted } from "@/lib/planPosted";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/system";
import GuidedShots from "@/components/plan/GuidedShots";
import EvidenceSplitView from "@/components/plan/EvidenceSplitView";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { resultsHref } from "@/lib/resultsLink";
import dynamic from "next/dynamic";
import {
  Compass,
  Target,
  Sparkles,
  CheckCircle2,
  BarChart3,
  Users,
  CalendarCheck2,
  CalendarPlus,
  CalendarDays,
  ArrowRight,
  Clock,
  Activity,
  FileDown,
  Plug,
  Database,
  Trophy,
  PenSquare,
  Plus,
  Clapperboard,
  Film,
  Check,
  Undo2,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  MessageCircle,
  Zap,
  Maximize2,
  Lock, UserRound,
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { AskDrawer } from "@/components/AskSocia";
import type { AskProposal } from "@/lib/ask";
import type { PlanOutcome, PlanOutcomeSummary, ItemOutcome } from "@/lib/planOutcomes";
import CountUp from "@/components/CountUp";
import BestTime from "@/components/BestTime";
import type { Deliverable, GenerateInput, SavedPlan } from "@/lib/schema";
import {
  buildAudience,
  suggestedHour,
  hourLabel,
  mondayOf,
  DAY_MS,
  audienceWindowsText,
  type CalPost,
} from "@/lib/audience";
import { draftsFromPlan, weekdayIndex } from "@/lib/scheduling";
import { isPlanError, type PlanError } from "@/lib/planErrors";
import type { UsageSnapshot } from "@/lib/entitlements";
import { pricingHref, PLANS, minPlanWithFeature } from "@/lib/plans";
import PlanNotice, { UsageLine } from "@/components/PlanNotice";
import { Button, ButtonLink, IconButton, ReelRefNote } from "@/components/system";
import VersionsDialog, { browserZone, type VersionTest } from "@/components/plan/VersionsDialog";
import { canMakeVersions, cannotVersion, isOut, mergeVersions, usableDays, type PostVersion } from "@/lib/planVersions";
import { DecisionTag, ItemDialog, RejectDialog, RejectedNote } from "@/components/plan/PlanItemControls";
import DrawStoryboard from "@/components/plan/DrawStoryboard";
import StepPlan, { stillBuilding } from "@/components/plan/StepPlan";
import { cleanIdeas, MAX_IDEAS_TEXT } from "@/lib/planIdeas";
import { cleanPlanReferences, planReferenceFromParam } from "@/lib/planReferences";
import { refResult } from "@/lib/trendSignals";
import ContentIdeas from "@/components/plan/ContentIdeas";
import VideoWorkspace from "@/components/plan/VideoWorkspace";
import { workspacePostId } from "@/lib/videoWorkspace";
import { PlanTrack, beatsLength, builtOn } from "@/components/plan/PostFocus";
import { clock as shotClock, noteParts } from "@/lib/shotDetail";
import { FilmNotes } from "@/components/plan/ShotPlan";
import { planStage, planStatus, postBuilderHref } from "@/lib/planStage";
import { animatedHour, weekdayOf } from "@/lib/animated/day";

// Loaded on demand: the video preview and renderer are large and only needed once someone presses Make it with AI.
const MakeWithAi = dynamic(() => import("@/components/animated/MakeWithAi"), { ssr: false });
const WeekAnimator = dynamic(() => import("@/components/animated/WeekAnimator"), { ssr: false });
import { PlanTaskRow, PlanTeamSummary, usePlanTasks } from "@/components/plan/PlanTasks";
import { responsibleFor, sameShot, shortName } from "@/lib/teamWork";
import { reasonLabel, wholeSentences } from "@/lib/planItems";
import { Tabs, TabList, Tab, TabPanel } from "@/components/system";
import type { GrowthStrategy } from "@/lib/strategy";
import PlanMixControls, { type MixValue } from "@/components/plan/PlanMixControls";
import PlanCompetitors from "@/components/plan/PlanCompetitors";
import type { PlanCompetitor } from "@/lib/planEvidence";
import type { PlanMix } from "@/lib/planMix";
import { AuditSection, CompetitorSection, OverviewSection, PLAN_SECTIONS, StrategySection, formatLabel, weekOrder, type PlanSectionId } from "@/components/plan/PlanSections";
import FilmingSessions from "@/components/filming/FilmingSessions";
import PlanSummary from "@/components/plan/PlanSummary";
import WeekList from "@/components/plan/WeekList";
import { postOf, stepsAside, weekRows, whoHas } from "@/lib/plannerWeek";
import { plannerSections, type SectionId } from "@/lib/plannerSections";
import { contentStatus, isPhotoPost, type StatusFacts } from "@/lib/contentStatus";
import { formatClock } from "@/lib/publishing/timing";
import { reviewPlan } from "@/lib/planReview";
import { actionCredits } from "@/lib/credits/config";
import { plainRead, plainReason, postNames } from "@/lib/plainReason";

// Server-assembled context: real prefill from the connected account/profile,
// plus the live metrics shown in the preview strip. Nothing here is invented —
// missing values arrive as null and their UI simply doesn't render.
export type PlanContext = {
  prefill: GenerateInput;
  autoNotes: Partial<Record<keyof GenerateInput, string>>;
  /** The brand this page is for (owner and Brand Workspace), so what a browser keeps is kept per brand. */
  brandKey: string;
  /** Saved in the brand's profile: shown, not asked again (change them in Settings). */
  profile: { niche: string | null; goal: string | null; voice: string | null };
  connected: boolean;
  username: string | null;
  syncedAgo: string | null;
  postsAnalyzed: number | null;
  engRate: string | null;
  posts: CalPost[];
  /** What SOCIA will attach to the brief automatically, counted on the server. */
  evidence: { posts: number; competitors: number; winning: number };
  /** The brand's Growth Strategy, for the report's Growth strategy section; null before one is written. */
  strategy: GrowthStrategy | null;
  /** The brand chose "Post animated videos" (Settings): the plan offers Generate animated videos. */
  animatedOn?: boolean;
  /** How many posts of each kind this week starts from: the last plan's mix (lib/planMix.ts). */
  mix: PlanMix;
  /** The plan includes animated videos (its monthly allowance is above zero). */
  animatedAllowed: boolean;
  /** The competitors the plan builds on, from Discover and the Competitors list (lib/planEvidence.ts planCompetitors). */
  competitors: PlanCompetitor[];
  /** Whether this person may add to the Competitors list (owners and admins). */
  canAddCompetitor: boolean;
  /** Whether what the account is about has been confirmed; until it is, the form asks for it. */
  aboutConfirmed?: boolean;
  /** The connected account's profile picture. */
  avatar?: string | null;
};

// Soft guidance limits — counters only, never truncation.
const MAX: Partial<Record<keyof GenerateInput, number>> = {
  goal: 240,
};


/** A line in the sidebar's Research sources: a tick when SOCIA has it, an empty circle when not. */
function Source({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? "ok" : ""}>
      <span className="cpl-src-dot" aria-hidden>{ok ? <Check size={11} /> : null}</span>
      <span>{children}</span>
      <span className="sr-only">{ok ? "Included" : "Missing"}</span>
    </li>
  );
}

/** A competitor's picture in the folded Competitors row, or its first letter. */
function MiniAvatar({ c }: { c: PlanCompetitor }) {
  const [broken, setBroken] = useState(false);
  const letter = (c.name || c.handle).replace(/^@/, "").charAt(0).toUpperCase();
  if (c.avatar && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={c.avatar} alt="" width={22} height={22} referrerPolicy="no-referrer" onError={() => setBroken(true)} ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setBroken(true); }} />;
  }
  return <span>{letter}</span>;
}

/** The plan left open, so leaving the page and coming back shows it again. */
const OPEN_KEY = "socia.plan.open";
const focusKey = (planId: string) => `socia.plan.focus.${planId}`;

/** Someone else's video, for a teammate: what it is and its shots, folded until they want to look. */
function AsideFold({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <details className="pl-more pf-aside"><summary>See the video and its shots</summary>{children}</details>;
}

/** The storyboard, timeline and shot list, folded under one summary when Guided Creation already shows the shots. */

function FoldIf({ on, label, children }: { on: boolean; label: string; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <details className="pl-more pf-allshots"><summary>{label}</summary>{children}</details>;
}

/** `initial` opens with a plan already on screen (the dev lab's fixture). */

export default function ContentPlanClient({ context, canSchedule = true, initial = null }: { context: PlanContext; canSchedule?: boolean; initial?: { data: Deliverable; id: string | null } | null }) {
  const [form, setForm] = useState<GenerateInput>(context.prefill);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planError, setPlanError] = useState<PlanError | null>(null);
  // Known only after a generate response; before that nothing is rendered.
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [result, setResult] = useState<{ data: Deliverable; id: string | null } | null>(initial);
  // Help me make a video: its workspace in place of the weekly plan, which stays as it is.
  const [videoWs, setVideoWs] = useState(false);
  // Where to put focus back when the video workspace closes: the post it was opened from, else Help me make a video.
  const wsReturn = useRef<string | null>(null);
  // The post the video workspace in this browser is filmed on, read after the page is shown (it is kept in this browser).
  const [wsPost, setWsPost] = useState<string | null>(null);
  useEffect(() => { setWsPost(context.brandKey ? workspacePostId(context.brandKey) : null); }, [context.brandKey, videoWs]);
  const openVideoWs = (postId: string | null) => { wsReturn.current = postId; setVideoWs(true); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const closeVideoWs = () => {
    setVideoWs(false);
    const id = wsReturn.current;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = (id ? document.querySelector<HTMLElement>(`[data-video-ws-return="${CSS.escape(id)}"]`) : null) ?? document.querySelector<HTMLElement>("[data-video-ws-return]");
      el?.focus({ preventScroll: false });
    }));
  };
  const [history, setHistory] = useState<SavedPlan[]>([]);
  // What the viewer may do with the plans (GET /api/plans `access`, lib/planPermissions.ts): a member changes only a
  // plan they made and starts one only for a week with none. The server checks again on every change.
  const [access, setAccess] = useState<{ canChange: Record<string, boolean>; startRefused: string | null; handedOut?: Record<string, boolean> } | null>(null);
  // Whether the plan list (and with it who may change each plan) has come back, whatever it said.
  const [accessKnown, setAccessKnown] = useState(false);
  const [outcomes, setOutcomes] = useState<PlanOutcomeSummary[]>([]);
  // This week's mix, starting from the last plan's (lib/planMix.ts).
  const [mix, setMix] = useState<MixValue>({ onCamera: context.mix.onCamera, animated: context.animatedAllowed ? context.mix.animated : 0 });
  const [addOnCamera, setAddOnCamera] = useState(context.mix.onCamera > 0);
  // The competitors this plan builds on; unticked ones are left out of this plan only.
  const [competitors, setCompetitors] = useState<PlanCompetitor[]>(context.competitors);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  // With a plan open the settings step aside; "New plan" brings them back.
  const [setup, setSetup] = useState(false);
  useEffect(() => {
    if (!result?.id) return;
    try { localStorage.setItem(OPEN_KEY, result.id); } catch { /* storage may be off */ }
  }, [result?.id]);

  // Deep links ("Add to Content Plan" from Dashboard / Analytics insights and
  // content drawers) arrive as ?note= and show as a note on the form, which
  // the person can remove before anything is generated.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const note = q.get("note");
      if (note) setForm((f) => ({ ...f, recentPosts: f.recentPosts ? `${f.recentPosts}\n${note}` : note }));
      // "Add to my plan" from Discover: the Reel comes as a reference, kept apart from Your ideas, so it is never read
      // as the person's own idea (lib/planReferences.ts). Shown on the form, where it can be removed.
      const reference = planReferenceFromParam(q.get("reference"));
      if (reference) { setForm((f) => ({ ...f, references: cleanPlanReferences([...(f.references ?? []).filter((r) => r.url !== reference.url), reference]) })); setSetup(true); }
      if (note || reference || q.has("idea")) window.history.replaceState(null, "", "/plan");
    } catch {
      /* no-op */
    }
  }, []);

  useEffect(() => {
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : { plans: [] }))
      .then((j) => {
        const plans: SavedPlan[] = j.plans ?? [];
        setHistory(plans); setOutcomes(Array.isArray(j.outcomes) ? j.outcomes : []);
        if (j.access && typeof j.access === "object") setAccess(j.access);
        setAccessKnown(true);
        // Coming back to the page shows the plan that was open (or the newest one), not an empty stage.
        // A link to one plan (?plan=<id>, from SOCIA Manager) opens it; otherwise the one that was open, or the newest.
        let want: string | null = null;
        let linked: string | null = null;
        try { linked = new URLSearchParams(window.location.search).get("plan"); } catch { /* no-op */ }
        try { want = localStorage.getItem(OPEN_KEY); } catch { /* storage may be off */ }
        const open = plans.find((p) => p.id === linked) ?? plans.find((p) => p.id === want) ?? plans[0];
        // A link to one post of it (?post=<id>&shot=<n>, from Your assigned tasks on Home and the hand-out bell) opens that post at that shot.
        try {
          const q = new URLSearchParams(window.location.search);
          const item = q.get("post");
          const at = linked && item ? (plans.find((p) => p.id === linked)?.data.weeklyPlan ?? []).findIndex((d) => d.id === item) : -1;
          if (linked && item && at >= 0) {
            localStorage.setItem(focusKey(linked), String(at));
            const shot = Number(q.get("shot"));
            if (Number.isInteger(shot) && shot >= 0) localStorage.setItem(`socia.gc.at.${item}`, String(shot));
          }
        } catch { /* storage may be off: the plan opens at its first post */ }
        if (linked && plans.some((p) => p.id === linked)) { setResult({ data: open.data, id: open.id }); window.history.replaceState(null, "", "/plan"); }
        else if (open) setResult((r) => r ?? { data: open.data, id: open.id });
      })
      .catch(() => {})
      .finally(() => setAccessKnown(true));
  }, []);

  function set<K extends keyof GenerateInput>(key: K, value: GenerateInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // "From your connected account" note stays only while the field still holds
  // the prefilled value — once edited, it's the user's text, not SOCIA's.
  function note(key: keyof GenerateInput) {
    const n = context.autoNotes[key];
    if (!n || form[key] !== context.prefill[key] || !form[key]) return null;
    return (
      <small className="cpl-auto">
        <Sparkles size={10} /> {n}
      </small>
    );
  }

  // A plan is built one day at a time (lib/planSteps.ts): starting it writes only the first day's idea.
  async function generate() {
    setLoading(true);
    setError(null);
    setPlanError(null);
    setResult(null);
    try {
      const res = await fetch("/api/plan/steps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Timing is computed here, in the viewer's time zone, from real posts.
        body: JSON.stringify({ action: "start", ...form, ...mix, skipCompetitors: [...skip], audienceWindows: audienceWindowsText(context.posts) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isPlanError(json)) { setPlanError(json); return; }
        throw new Error((json as { error?: string }).error || "The plan couldn't be started just now. It didn't use up a plan. Try again.");
      }
      const saved = (json as { plan: SavedPlan }).plan;
      if ((json as { usage?: unknown }).usage) setUsage((json as { usage: UsageSnapshot }).usage);
      setResult({ data: saved.data, id: saved.id });
      setHistory((h) => [saved, ...h]);
      setSetup(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "The plan couldn't be started just now. Try again.");
    } finally {
      setLoading(false);
    }
  }

  // A member looking at a plan the owner or an admin made: they read it and add footage to the videos given to them.
  const locked = Boolean(result?.id && access && access.canChange[result.id] === false);
  // On someone else's plan a Member films only what was handed to them once anything is (GET /api/plans handedOut).
  const footageLocked = Boolean(locked && result?.id && (access?.handedOut?.[result.id] ?? true));
  const onFile = context.evidence;
  const competitorsUsed = competitors.filter((c) => !skip.has(c.handle)).length;
  const total = mix.onCamera + mix.animated;
  // The person's own ideas fill this week's on-camera posts first (lib/planIdeas.ts).
  const ideaCount = cleanIdeas(form.ideas).length;
  const ideasNote = !ideaCount ? null
    : mix.onCamera === 0 ? "Your ideas go into on-camera posts. Add on-camera posts above to use them."
    : ideaCount > mix.onCamera ? `This week has ${mix.onCamera} on-camera post${mix.onCamera === 1 ? "" : "s"}, so the first ${mix.onCamera} idea${mix.onCamera === 1 ? " is" : "s are"} used. Add posts above to fit more.`
    : `${ideaCount} of this week's ${mix.onCamera} on-camera post${mix.onCamera === 1 ? "" : "s"} will be your idea${ideaCount === 1 ? "" : "s"}.`;
  // The Reels picked as references take the on-camera posts the person's ideas leave (lib/planReferences.ts).
  const refCount = form.references?.length ?? 0;
  const refRoom = Math.max(0, mix.onCamera - Math.min(ideaCount, mix.onCamera));
  const referencesNote = !refCount ? null
    : refRoom === 0 ? "Your ideas take every on-camera post this week, so no post is planned on these Reels. Add on-camera posts above to use them."
    : refCount > refRoom ? `${refRoom} of these Reel${refRoom === 1 ? " is" : "s are"} used this week, after your ideas. Add on-camera posts above to fit more.`
    : `${refCount} of this week's on-camera posts will be planned on ${refCount === 1 ? "this Reel" : "these Reels"}.`;
  // An animated-led account turns on-camera videos on and off as a whole.
  function toggleOnCamera(on: boolean) {
    setAddOnCamera(on);
    setMix((m) => ({ ...m, onCamera: on ? Math.max(1, context.mix.onCamera || 2) : 0 }));
  }

  return (
    <div className={`cpl${result && !loading && !setup ? " pl-solo" : ""}`}>
      {/* header */}
      <PageHeader
        title="Planner"
        status={
          context.connected ? (
            <span className="ov-status">
              <i className="live" />
              Account connected{context.syncedAgo ? ` · Updated ${context.syncedAgo}` : ""}
            </span>
          ) : (
            <span className="ov-status">
              <i />
              No account connected · <Link href="/settings">Connect for live data</Link>
            </span>
          )
        }
      />

      {result && !loading && (
        <div className="pl-bar">
          <button type="button" className="ov-btn ghost small" aria-expanded={setup} onClick={() => setSetup((v) => !v)}>
            {setup ? "Hide plan settings" : "New plan and settings"}
          </button>
        </div>
      )}
      <div className="cpl-grid">
        {/* configuration */}
        <section className="cpl-form">
          <div className="cpl-side">
            <h3>Your account</h3>
            <div className="cpl-acct">
              {context.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="cpl-acct-av" src={context.avatar} alt="" width={44} height={44} referrerPolicy="no-referrer" />
              ) : (
                <span className="cpl-acct-av" aria-hidden>{(form.clientHandle || "?").replace(/^@/, "").charAt(0).toUpperCase()}</span>
              )}
              <div className="cpl-acct-id">
                {context.connected ? (
                  <b>{context.username ? `@${context.username}` : form.clientHandle}</b>
                ) : (
                  <input aria-label="Your account or handle" placeholder="@yourhandle or your brand name" value={form.clientHandle} onChange={(e) => set("clientHandle", e.target.value)} />
                )}
                <select aria-label="Platform" className="cpl-acct-plat" value={form.platform} onChange={(e) => set("platform", e.target.value)}>
                  <option>Instagram</option>
                  <option>Facebook</option>
                  <option>TikTok</option>
                  <option>YouTube Shorts</option>
                </select>
              </div>
            </div>
            {context.profile.niche ? (
              <p className="cpl-fixed">
                <Compass size={12} /> <span>{context.profile.niche}</span>
                <Link href="/settings#brand">Change</Link>
              </p>
            ) : (
              <>
                <input aria-label="Your niche" placeholder="Your niche, e.g. Fitness & health" value={form.niche} onChange={(e) => set("niche", e.target.value)} />
                {note("niche")}
              </>
            )}
            {context.aboutConfirmed === false && (
              <p className="cpl-fixed cpl-about-ask">
                <Sparkles size={12} />
                <span>Check what SOCIA knows about your account first, so the plan is about the right things.</span>
                <Link href="/settings#about">Check it</Link>
              </p>
            )}
          </div>

          <div className="cpl-side">
            <h3>This week</h3>
            <PlanMixControls
              start={context.mix}
              animatedAllowed={context.animatedAllowed}
              value={mix}
              onChange={setMix}
              addOnCamera={addOnCamera}
              onAddOnCamera={toggleOnCamera}
            />
          </div>

          <div className="cpl-side">
            <h3><label htmlFor="cpl-ideas">Your ideas</label></h3>
            <p className="cpl-ideas-help" id="cpl-ideas-help">Videos you want to make this week, one per line. Each one becomes a post, and SOCIA plans the rest around them.</p>
            <textarea
              id="cpl-ideas"
              rows={3}
              aria-describedby="cpl-ideas-help"
              placeholder={"e.g. Behind the scenes of our Saturday rush\nHow we make the dough"}
              value={form.ideas ?? ""}
              maxLength={MAX_IDEAS_TEXT}
              onChange={(e) => set("ideas", e.target.value)}
            />
            {ideasNote && <small className="cpl-auto" role="status">{ideasNote}</small>}
          </div>

          {(form.references?.length ?? 0) > 0 && (
            <div className="cpl-side">
              <h3>Reference Reels</h3>
              <p className="cpl-ideas-help">Reels you picked in Discover for SOCIA to learn from. SOCIA uses them for filmed posts your own ideas leave free, made your way, with your own subject and words. They are other accounts&apos; videos, so they are kept apart from your ideas.</p>
              <ul className="cpl-refs">
                {(form.references ?? []).map((r) => (
                  <li key={r.url} className="cpl-ref">
                    {r.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.thumb} alt="" width={36} height={64} loading="lazy" referrerPolicy="no-referrer" />
                    ) : <span className="cpl-ref-noimg" aria-hidden>Reel</span>}
                    <span className="cpl-ref-text">
                      <a href={r.url} target="_blank" rel="noopener noreferrer">Reel by {r.account}</a>
                      <small>{[r.structure ? `Opens with: ${r.structure}` : null, refResult(r) || null].filter(Boolean).join(". ")}</small>
                    </span>
                    <button type="button" className="ov-btn ghost small" onClick={() => setForm((f) => ({ ...f, references: (f.references ?? []).filter((x) => x.url !== r.url) }))}>
                      Remove<span className="s-sr"> the Reel by {r.account}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {referencesNote && <small className="cpl-auto" role="status">{referencesNote}</small>}
            </div>
          )}

          <div className="cpl-side">
            <h3>Goal</h3>
            {context.profile.goal ? (
              <p className="cpl-fixed">
                <Target size={12} /> <span>{context.profile.goal}</span>
                <Link href="/settings#growth">Change</Link>
              </p>
            ) : (
              <>
                <input aria-label="Your goal" placeholder="e.g. grow to 50k, drive bookings, sell a course" value={form.goal} maxLength={MAX.goal} onChange={(e) => set("goal", e.target.value)} />
                {note("goal")}
              </>
            )}
          </div>

          <div className="cpl-side">
            <h3>Competitors</h3>
            <details className="cpl-cmp-fold">
              <summary>
                <span className="cpl-cmp-stack" aria-hidden>
                  {competitors.slice(0, 5).map((c) => <MiniAvatar key={c.handle} c={c} />)}
                </span>
                <span>{competitors.length ? `Using ${competitorsUsed} of ${competitors.length}` : "None yet"}</span>
                <span className="cpl-cmp-fold-cta">Choose</span>
              </summary>
              <PlanCompetitors list={competitors} onList={setCompetitors} skip={skip} onSkip={setSkip} canAdd={context.canAddCompetitor} platform={form.platform} />
            </details>
          </div>

          <div className="cpl-side">
            <h3>Research sources</h3>
            <ul className="cpl-sources">
              <Source ok={onFile.posts > 0}>{onFile.posts > 0 ? `${onFile.posts} of your recent posts read` : <>No posts read yet. <Link href="/settings#accounts">Connect Instagram</Link></>}</Source>
              <Source ok={competitorsUsed > 0}>{competitorsUsed > 0 ? `${competitorsUsed} competitor${competitorsUsed === 1 ? "" : "s"} selected` : "No competitors selected"}</Source>
              <Source ok={context.aboutConfirmed !== false}>{context.aboutConfirmed !== false ? "What your account is about, confirmed" : <>What your account is about isn&apos;t confirmed. <Link href="/settings#about">Check it</Link></>}</Source>
              {result?.data.evidenceUsed?.references != null && (
                <Source ok={result.data.evidenceUsed.references > 0}>{`${result.data.evidenceUsed.references} post${result.data.evidenceUsed.references === 1 ? "" : "s"} built on Reels that took off`}</Source>
              )}
            </ul>
          </div>

          {form.recentPosts.trim() && (
            <p className="cpl-fixed cpl-added-note">
              <PenSquare size={12} /> <span>Added note: {form.recentPosts.trim()}</span>
              <button type="button" className="cpl-note-x" onClick={() => set("recentPosts", "")}>Remove</button>
            </p>
          )}

          {usage && (
            <small className="cpl-auto">
              <UsageLine meter="content_plan" used={usage.used} limit={usage.limit} resetsOn={usage.resetsOn} credits={usage.credits} always />
            </small>
          )}
          {access?.startRefused && <p className="cpl-auto" role="status">{access.startRefused}</p>}
          <button className="cpl-generate" onClick={generate} disabled={loading || Boolean(access?.startRefused)} type="button">
            {loading ? (
              <>
                <span className="cpl-btn-spin" aria-hidden /> Starting your plan…
              </>
            ) : (
              <>
                <Sparkles size={15} /> Generate my plan
              </>
            )}
          </button>

          {planError && <PlanNotice error={planError} compact />}
          {error && !planError && <div className="cpl-err">{error}</div>}

          {history.length > 0 && (
            <div className="cpl-recent">
              <small className="cpl-sec">Recent plans</small>
              {history.map((h) => (
                <button
                  key={h.id}
                  className="cpl-recent-item"
                  type="button"
                  onClick={() => {
                    setResult({ data: h.data, id: h.id });
                    setError(null);
                  }}
                >
                  <b>{h.client_handle || h.niche || "Untitled plan"}</b>
                  <small>{new Date(h.created_at).toLocaleDateString()}{stillBuilding(h.data) ? ", in progress" : ""}</small>
                  {outcomes.find((o) => o.planId === h.id)?.line && (
                    <span className="cpl-recent-outcome">{outcomes.find((o) => o.planId === h.id)!.line}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* plan stage */}
        <section className="cpl-stage">
          {/* One video at a time (components/plan/ContentIdeas.tsx): above the empty state, under the week once a plan is open; Help me make a video takes the week's place until Back. */}
          {videoWs ? (
            <VideoWorkspace onBack={closeVideoWs} niche={context.profile.niche} brandKey={context.brandKey} planId={result?.id ?? null} planItems={result?.data.weeklyPlan ?? null}
              onPlanSaved={(items) => setResult((r) => (r ? { ...r, data: { ...r.data, weeklyPlan: items as typeof r.data.weeklyPlan } } : r))} />
          ) : (!result || loading) && !locked ? <ContentIdeas onMakeVideo={() => openVideoWs(null)} /> : null}
          {videoWs ? null : loading ? (
            <div className="sp-start" role="status"><span className="cpl-btn-spin" aria-hidden /> Writing the first day&apos;s idea</div>
          ) : result?.id && stillBuilding(result.data) ? (
            <StepPlan planId={result.id} data={result.data} readOnly={locked} noControls={!accessKnown} onChange={(data) => {
              setResult((r) => (r && r.id === result.id ? { ...r, data } : r));
              setHistory((h) => h.map((p) => (p.id === result.id ? { ...p, data } : p)));
            }} />
          ) : result ? (
            <Report data={result.data} planId={result.id} createdAt={((h) => (h ? weekMade(h) : null))(history.find((h) => h.id === result.id))} posts={context.posts} canSchedule={canSchedule} strategy={context.strategy} goal={context.profile.goal} animatedOn={Boolean(context.animatedOn) || result.data.weeklyPlan.some((p) => p.animated)} onUpdate={(data) => setResult((r) => (r ? { ...r, data } : r))} workspacePost={wsPost} onOpenWorkspace={(id) => openVideoWs(id)} locked={locked} footageLocked={footageLocked} />
          ) : (
            <div className="cpl-empty">
              <div className="cpl-empty-ico">
                <CalendarPlus size={34} />
              </div>
              <h2>Your plan appears here.</h2>
              <p>
                Generate a plan of {total} {total === 1 ? "post" : "posts"} one day at a time: SOCIA suggests each day&apos;s
                video, and you keep it, ask for another or change it before the next.
              </p>

              <div className="cpl-caps">
                <div className="cpl-cap">
                  <span className="cpl-cap-ico blue">
                    <BarChart3 size={16} />
                  </span>
                  <b>Data-backed</b>
                  <small>Uses your performance and niche trends</small>
                </div>
                <div className="cpl-cap">
                  <span className="cpl-cap-ico purple">
                    <Users size={16} />
                  </span>
                  <b>Competitor-aware</b>
                  <small>Finds gaps and opportunities</small>
                </div>
                <div className="cpl-cap">
                  <span className="cpl-cap-ico green">
                    <Target size={16} />
                  </span>
                  <b>Goal-focused</b>
                  <small>{form.goal.trim() ? `Aligned to: ${form.goal.trim()}` : "Weighted toward the goal you set"}</small>
                </div>
                <div className="cpl-cap">
                  <span className="cpl-cap-ico amber">
                    <CalendarCheck2 size={16} />
                  </span>
                  <b>Actionable plan</b>
                  <small>{total} {total === 1 ? "post" : "posts"} with hooks, formats &amp; timing</small>
                </div>
              </div>

              {context.connected ? (
                <div className="cpl-ctx">
                  <div className="cpl-ctx-head">
                    <span className="cpl-ctx-check">
                      <CheckCircle2 size={14} />
                    </span>
                    <span>
                      <b>Built for your account</b>
                      <p>
                        SOCIA analyzes your content, audience, competitors, and trends to build a
                        plan that actually works.
                      </p>
                    </span>
                  </div>
                  <div className="cpl-ctx-stats">
                    {context.postsAnalyzed != null && context.postsAnalyzed > 0 && (
                      <div className="cpl-stat">
                        <BarChart3 size={13} />
                        <b>
                          <CountUp value={String(context.postsAnalyzed)} />
                        </b>
                        <small>Posts analyzed</small>
                      </div>
                    )}
                    {onFile.competitors > 0 && (
                      <div className="cpl-stat">
                        <Users size={13} />
                        <b>{onFile.competitors}</b>
                        <small>Competitors on file</small>
                      </div>
                    )}
                    {onFile.winning > 0 && (
                      <div className="cpl-stat">
                        <Trophy size={13} />
                        <b>{onFile.winning}</b>
                        <small>Winning videos found</small>
                      </div>
                    )}
                    {context.engRate && (
                      <div className="cpl-stat">
                        <Activity size={13} />
                        <b>
                          <CountUp value={context.engRate} />
                        </b>
                        <small>Engagement rate</small>
                      </div>
                    )}
                    {context.posts.length >= 3 && (
                      <div className="cpl-stat">
                        <Clock size={13} />
                        <b><BestTime posts={context.posts} /></b>
                        <small>Best time to post</small>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="cpl-ctx">
                  <div className="cpl-ctx-head">
                    <span className="cpl-ctx-check dim">
                      <Plug size={14} />
                    </span>
                    <span>
                      <b>Ground it in live data</b>
                      <p>
                        Connect your Instagram and SOCIA prefills this page from your real posts
                        and performance.
                      </p>
                    </span>
                  </div>
                  <Link href="/settings" className="cpl-ctx-link">
                    Connect account <ArrowRight size={12} />
                  </Link>
                </div>
              )}
            </div>
          )}
          {/* With a plan open, the week comes first and one-off ideas sit under it (docs/plans/planner-redesign.md). */}
          {!videoWs && result && !loading ? (
            <details className="pl-more cpl-ideas-more">
              <summary>Ideas for one more video</summary>
              <ContentIdeas onMakeVideo={() => openVideoWs(null)} />
            </details>
          ) : null}
        </section>
      </div>
    </div>
  );
}

const STATE_LABEL: Record<ItemOutcome["state"], string | null> = {
  unscheduled: null, draft: "Draft on Calendar", scheduled: "Scheduled", publishing: "Publishing", published: "Posted", failed: "Failed",
};

/** Where a planned post got to, and how it did once published. */
function OutcomeTags({ o }: { o: ItemOutcome | null }) {
  if (!o || o.state === "unscheduled") return null;
  const label = STATE_LABEL[o.state];
  const when = o.state === "scheduled" && o.scheduledAt ? ` · ${new Date(o.scheduledAt).toLocaleDateString("en-US", { weekday: "short", hour: "numeric" })}` : "";
  const r = o.result;
  const tone = !r ? null : !r.measured ? "wait" : r.multiplier == null ? "flat" : r.multiplier >= 1.2 ? "up" : r.multiplier < 0.8 ? "down" : "flat";
  return (
    <>
      {/* The state itself is the status word beside it (planStatus); only the scheduled time is added here. */}
      {label && (when || o.state === "failed") && <span className={`cpl-tag state ${o.state}`}>{o.state === "failed" ? label : when.replace(/^ · /, "")}</span>}
      {o.state === "published" && r && (
        o.permalink
          ? <a className={`cpl-tag result ${tone}`} href={o.permalink} target="_blank" rel="noreferrer" title={r.text}>{r.measured ? r.short : "measuring"}</a>
          : <span className={`cpl-tag result ${tone}`} title={r.text}>{r.measured ? r.short : "measuring"}</span>
      )}
    </>
  );
}

function Report({ data, planId, createdAt = null, posts, canSchedule, strategy, goal, animatedOn = false, onUpdate, workspacePost = null, onOpenWorkspace, locked = false, footageLocked = locked }: { data: Deliverable; planId: string | null; createdAt?: string | null; posts: CalPost[]; canSchedule: boolean; strategy: GrowthStrategy | null; goal: string | null; animatedOn?: boolean; onUpdate: (d: Deliverable) => void; /** the post the video workspace in this browser is filmed on */ workspacePost?: string | null; onOpenWorkspace?: (postId: string) => void; /** a member on a plan the owner or an admin made: read it, add footage to their own videos and shots */ locked?: boolean; /** and something on it is handed out: footage only on what was handed to them */ footageLocked?: boolean }) {
  // The read behind the plan, without the codes plans saved before 2026-12-20 still hold.
  const shown = useMemo(() => plainRead(data, postNames((data.weeklyPlan ?? []).flatMap((p) => p.ownPosts ?? []))), [data]);
  const [section, setSection] = useState<PlanSectionId>("week");
  const team = usePlanTasks(planId);
  // A teammate's week opens on what was given to them (the week list's filter).
  const [onlyMine, setOnlyMine] = useState(true);
  // The viewer's own videos and shots on this plan (lib/teamWork.ts): on a locked plan, the only ones they add footage to.
  const me = team.state?.people.find((p) => p.isYou)?.userId ?? null;
  // The viewer's tasks on a post; a shot task whose shot was rewritten or moved since no longer counts (lib/teamWork.ts sameShot).
  const mineOn = (itemId: string | undefined) => {
    const post = itemId ? data.weeklyPlan.find((p) => p.id === itemId) : undefined;
    return itemId && me ? (team.state?.tasks ?? []).filter((t) => t.itemId === itemId && t.assigneeId === me && sameShot(post?.beats, t.shot, t.shotLabel)) : [];
  };
  const wholeMine = (itemId: string | undefined) => mineOn(itemId).some((t) => t.shot < 0);
  // A shot handed to someone else stays theirs, even for the person filming the whole video.
  // Who films shot k when someone else does (the shot's own task, else the whole video's): the shot steps back so the
  // viewer moves on. Unfinished tasks only, on the shot as it was handed out (sameShot).
  const handedTo = (itemId: string | undefined, k: number): string | null => {
    if (!itemId || !team.state?.enabled) return null;
    const post = data.weeklyPlan.find((p) => p.id === itemId);
    const open = team.state.tasks.filter((t) => t.itemId === itemId && t.status !== "done" && sameShot(post?.beats, t.shot, t.shotLabel));
    const t = responsibleFor(open, itemId, k);
    if (!t || t.assigneeId === me) return null;
    // Someone no longer in the workspace films nothing: the shot stays the viewer's to sort out, not crossed out.
    const p = team.state.people.find((x) => x.userId === t.assigneeId);
    return p ? shortName(p.label) : null;
  };
  const takenByOthers = (itemId: string | undefined, k: number) => (team.state?.tasks ?? []).some((t) => t.itemId === itemId && t.shot === k && t.assigneeId !== me);
  // Times are SOCIA's, from the audience data, never the model's guess. The
  // same rule the Calendar uses, so the two never disagree.
  const aud = useMemo(() => buildAudience(posts), [posts]);
  // Ask SOCIA about this plan: proposals come back as a rewritten day the
  // user applies (saved to the plan when it has an id), never auto-applied.
  const [ask, setAsk] = useState<{ q: string | null; day: string | null } | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const onProposal = async (p: AskProposal) => {
    if (p.kind !== "plan_day" || !data.weeklyPlan?.[p.index]) return false;
    // A new concept: the fields written for the old one (title, direction, production) no longer apply.
    const weeklyPlan = data.weeklyPlan.map((d, i) => (i === p.index ? { ...d, concept: p.proposed.concept, hook: p.proposed.hook, format: p.proposed.format || d.format, rationale: p.proposed.rationale, title: undefined, direction: undefined, production: undefined } : d));
    // The user approved it: apply on screen now, persist best-effort.
    onUpdate({ ...data, weeklyPlan });
    setApplied(p.day); setTimeout(() => setApplied(null), 2000);
    if (planId) {
      try {
        const res = await fetch("/api/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan }) });
        const j = await res.json().catch(() => ({}));
        setSaveNote(res.ok ? `${p.day} updated and saved to this plan.` : j.error ?? "Applied on screen, but the plan could not be saved.");
        // Refused on purpose (a Member can't change the plan): the plan as saved goes back on screen.
        if (res.status === 403 && j.refusedPlan && Array.isArray(j.plan?.data?.weeklyPlan)) onUpdate({ ...data, weeklyPlan: j.plan.data.weeklyPlan as Deliverable["weeklyPlan"] });
      } catch { setSaveNote("Applied on screen, but the plan could not be saved."); }
    } else setSaveNote(`${p.day} updated on screen. Generate or open a saved plan to keep changes.`);
    return true;
  };
  // Per-post decisions, edits and added ideas: applied on screen, saved to the plan.
  const [itemBusy, setItemBusy] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<number | null>(null);
  /** The post whose idea is being improved. */
  const [improving, setImproving] = useState<number | null>(null);
  /** The post being marked "Already posted". */
  const [postingIdx, setPostingIdx] = useState<number | null>(null);
  // The brand's recent posts on its connected platforms (lib/ownPostsServer.ts), read once per plan: the Already
  // posted list and the "looks like you've already posted this" suggestion. Read from stored data; no AI, no credits.
  const [own, setOwn] = useState<{ posts: OwnPost[]; connected: PostPlatform[]; taken: string[] } | null>(null);
  useEffect(() => {
    if (!planId) return;
    let live = true;
    fetch("/api/plan/own-posts").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (live) setOwn(j && Array.isArray(j.posts) ? { posts: j.posts, connected: j.connected ?? [], taken: j.taken ?? [] } : { posts: [], connected: [], taken: [] });
    }).catch(() => { if (live) setOwn({ posts: [], connected: [], taken: [] }); });
    return () => { live = false; };
  }, [planId]);
  // YouTube keeps no stored list of uploads, so it is read only once Already posted is opened (lib/ownPostsServer.ts).
  const [ytRead, setYtRead] = useState(false);
  useEffect(() => {
    if (postingIdx == null || ytRead || !planId) return;
    setYtRead(true);
    fetch("/api/plan/own-posts?youtube=1").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j && Array.isArray(j.posts)) setOwn({ posts: j.posts, connected: j.connected ?? [], taken: j.taken ?? [] });
    }).catch(() => undefined);
  }, [postingIdx, ytRead, planId]);
  /** Posts already tied to something: published by SOCIA, or linked to another post of this plan. */
  const takenFor = (i: number) => new Set([...(own?.taken ?? []), ...data.weeklyPlan.flatMap((d, j) => (j !== i && d.posted?.mediaId ? [postKey({ platform: d.posted.platform, mediaId: d.posted.mediaId })] : []))]);
  /** Posts marked filmed outside SOCIA whose shots the person opened anyway, to add footage. */
  const [openShots, setOpenShots] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [making, setMaking] = useState<number | null>(null);
  const [animatingWeek, setAnimatingWeek] = useState(false);
  /** The post being made into versions (lib/planVersions.ts), and the running tests it could join. */
  const [versioning, setVersioning] = useState<string | null>(null);
  const testsFor = (post: Deliverable["weeklyPlan"][number], i: number): VersionTest[] => (!planId || !post.id || cannotVersion(post) || isOut(itemOutcome(i)?.state) ? [] : (strategy?.experiments ?? []).filter(canMakeVersions).filter((e) => !post.experiment || post.experiment === e.id));
  // The post opened under its row in the week list (its index in the saved plan); -1 while the list is closed.
  const [focus, setFocus] = useState(-1);
  // The video left open in this plan is the one shown on the way back.
  useEffect(() => {
    if (!planId) return;
    // Only a post the person opened before: with nothing stored the week starts as a closed list.
    try { const raw = localStorage.getItem(focusKey(planId)); const v = raw === null ? NaN : Number(raw); if (Number.isInteger(v) && v >= 0) setFocus(v); } catch { /* storage may be off */ }
  }, [planId]);
  // Which section the open post was opened in: it stays there until it is closed (lib/plannerSections.ts keep).
  const openIn = useRef<{ index: number; id: SectionId } | null>(null);
  // The post opened by a tap on this visit (a stored one is not reopened when it was handed out).
  const [openedNow, setOpenedNow] = useState(-1);
  useEffect(() => { setOpenedNow(-1); }, [planId]);
  const pickFocus = (i: number) => {
    setFocus(i); setOpenedNow(i);
    if (planId) { try { localStorage.setItem(focusKey(planId), String(i)); } catch { /* storage may be off */ } }
  };
  /**
   * Adds accepted versions on the server, to the plan as it is stored now. The screen keeps its own copy, changes not
   * saved yet included, and takes from the answer only the post's test mark and its versions. Null once saved, else
   * what went wrong (and the days really free, when that was it).
   */
  const saveVersions = async (itemId: string, test: VersionTest, own: string, versions: PostVersion[], days: string[]): Promise<{ error: string; days?: string[] } | null> => {
    try {
      const r = await fetch("/api/plan/versions", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, itemId, experimentId: test.id, version: own, versions, days, zone: browserZone() }) });
      const j = (await r.json().catch(() => null)) as { error?: string; days?: string[]; post?: Deliverable["weeklyPlan"][number]; items?: Deliverable["weeklyPlan"]; added?: number } | null;
      if (!r.ok || !j?.post || !Array.isArray(j.items)) return { error: j?.error ?? "The versions couldn't be saved. Try again.", ...(Array.isArray(j?.days) ? { days: j.days } : {}) };
      onUpdate({ ...data, weeklyPlan: mergeVersions(latestPlan.current, j.post, j.items) });
      const mine = j.items.filter((x) => x.experiment === test.id && versions.some((v) => v.key === x.version));
      const on = mine.map((x) => x.day).join(" and ");
      setSaveNote(!j.added ? `These versions were already in your plan${on ? `: ${on}` : ""}.` : `${mine.length === 1 ? "The version is" : "The versions are"} in your plan: ${on}.`);
      return null;
    } catch {
      return { error: "SOCIA couldn't confirm that the versions were saved. Try again, or reload the page to see if they are in your plan." };
    }
  };
  const persist = async (weeklyPlan: Deliverable["weeklyPlan"], ok: string): Promise<boolean> => {
    onUpdate({ ...data, weeklyPlan });
    if (!planId) { setSaveNote("Changed on screen. Generate or open a saved plan to keep changes."); return false; }
    try {
      const res = await fetch("/api/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan }) });
      const j = await res.json().catch(() => ({}));
      setSaveNote(res.ok ? ok : j.error ?? "Changed on screen, but the plan could not be saved.");
      // A teammate gave this video its footage first: the plan is read again so the next try adds to their project.
      if (res.status === 403 && j.code === "footage_moved") {
        const list = await fetch("/api/plans").then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const fresh = (list?.plans as { id: string; data: Deliverable }[] | undefined)?.find((p) => p.id === planId);
        if (fresh) onUpdate({ ...data, weeklyPlan: fresh.data.weeklyPlan });
        return false;
      }
      // A Member's change to the plan itself is refused on purpose (lib/planEditRole.ts): the plan comes back as saved
      // (their footage kept), and the screen shows that, so no later save carries the refused change again.
      // A footage save that was kept counts as saved (the shot shows it), though the rest of the change was refused.
      if (res.status === 403 && j.refusedPlan && Array.isArray(j.plan?.data?.weeklyPlan)) {
        onUpdate({ ...data, weeklyPlan: j.plan.data.weeklyPlan as Deliverable["weeklyPlan"] });
        return j.kept === true;
      }
      // Refused on purpose (a video still scheduled to publish can't be marked posted): only that mark comes off the
      // screen, and the plan as it is now (with any other change made meanwhile) is saved again without it.
      if (res.status === 409 && typeof j.refused === "string") {
        const without = latestPlan.current.map((d) => (d.posted?.at === j.refused ? (({ posted: _p, ...rest }) => rest)(d) : d)) as Deliverable["weeklyPlan"];
        onUpdate({ ...data, weeklyPlan: without });
        await fetch("/api/plans", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan: without }) }).catch(() => undefined);
        return false;
      }
      // A mark the server kept as the person's report (the post isn't one of this brand's own) shows as saved, matched by the mark itself.
      const saved = (j.plan?.data?.weeklyPlan ?? []) as Deliverable["weeklyPlan"];
      if (res.ok && weeklyPlan.some((d) => d.posted?.source === "platform" && saved.some((x) => x.posted?.at === d.posted!.at && x.posted.source === "manual"))) {
        onUpdate({ ...data, weeklyPlan: weeklyPlan.map((d) => { const x = d.posted ? saved.find((y) => y.posted?.at === d.posted!.at) : undefined; return x?.posted ? { ...d, posted: x.posted } : d; }) });
      }
      return res.ok;
    } catch { setSaveNote("Changed on screen, but the plan could not be saved."); return false; }
  };
  const withItem = (i: number, patch: Partial<Deliverable["weeklyPlan"][number]>) => data.weeklyPlan.map((d, j) => (j === i ? { ...d, ...patch } : d));
  // The plan as it is now, for a save that finishes long after it started (Guided Creation uploads): it changes only its
  // own post and never puts back an older copy of the others.
  const latestPlan = useRef(data.weeklyPlan);
  latestPlan.current = data.weeklyPlan;
  // The week a plan is put on: this one until Wednesday, the next one from Thursday (the same rule as "Schedule this week").
  // The week a plan was made for (made Thursday to Sunday, it is the next week's), said by date once that week is over.
  const oldWeek = (() => {
    if (!createdAt) return null;
    const made = new Date(createdAt);
    if (Number.isNaN(made.getTime())) return null;
    const forWeek = new Date(mondayOf(made).getTime() + (made.getDay() === 0 || made.getDay() >= 4 ? 7 : 0) * DAY_MS);
    return forWeek.getTime() < mondayOf(new Date()).getTime() ? forWeek.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null;
  })();
  // A plan asked for by name ("next week") goes on that week while it is still ahead (lib/planWeek.ts).
  const planWeekStart = (now: Date) => {
    const asked = cleanWeekOf(data.weekOf) ? mondayOf(new Date(`${data.weekOf}T12:00:00.000Z`)) : null;
    if (asked && asked.getTime() >= mondayOf(now).getTime()) return asked;
    return new Date(mondayOf(now).getTime() + (now.getDay() === 0 || now.getDay() >= 4 ? 7 : 0) * DAY_MS);
  };
  const reject = async (i: number, reasons: string[], note: string | null, replace: boolean) => {
    const item = data.weeklyPlan[i];
    setRejecting(null);
    await persist(withItem(i, { decision: { status: "rejected", at: new Date().toISOString(), reasons, note } }), `${item.day}'s idea turned down. The next plan takes it into account.`);
    if (replace) {
      const why = [...reasons.map(reasonLabel), note].filter(Boolean).join("; ");
      setAsk({ q: `Give me a different idea for ${item.day}.${why ? ` I turned this one down: ${why}.` : ""}`, day: item.day });
    }
  };
  const undo = async (i: number) => {
    setItemBusy(i);
    try { await persist(withItem(i, { decision: undefined }), `${data.weeklyPlan[i].day} is back in the plan.`); } finally { setItemBusy(null); }
  };
  const saveItem = async (d: { day: string; title?: string; concept: string; hook: string; format: string; platform?: string }) => {
    const target = editing;
    setEditing(null);
    if (target === "new") {
      const added = { ...d, rationale: "", evidence: "", predictedPerformance: "", source: "own" as const, words: d.concept };
      await persist([...data.weeklyPlan, added], `Your idea for ${d.day} is in the plan.`);
    } else if (typeof target === "number") {
      const cur = data.weeklyPlan[target];
      // A rewritten idea: the production notes written for the old one no longer apply.
      const changed = d.concept.trim() !== cur.concept.trim();
      // Only a post whose whole concept was already the person's (added by them) keeps the edit as their words; an
      // edit to SOCIA's text stays SOCIA's, so it never reaches the editor as theirs.
      const mine = Boolean(cur.words) && cur.words!.trim() === cur.concept.trim();
      // A new day can mean a different Calendar entry: read the statuses again.
      if (await persist(withItem(target, { ...d, ...(changed ? { direction: undefined, production: undefined } : {}), ...(changed && mine ? { words: d.concept } : {}) }), `${d.day} saved.`)) setOutcomeTick((t) => t + 1);
    }
  };
  // The person's own word that a video is filmed or edited, saved on the plan; then on to the next place.
  // Work done outside SOCIA, marked by the person (Noah, 2026-12-12). Saved on the post; no AI, nothing published.
  const markFilmedOnly = (i: number) => persist(withItem(i, { made: { step: "filmed", at: new Date().toISOString() } }), `${data.weeklyPlan[i].day} marked as filmed.`);
  // On a plan not saved yet it changes on screen only (the note says so), which is not a failure of this dialog.
  const markPosted = async (i: number, posted: PlanPosted) => (await persist(withItem(i, { posted }), `${data.weeklyPlan[i].day} marked as posted.`)) || !planId;
  const unpost = (i: number) => persist(data.weeklyPlan.map((d, j) => (j === i ? (({ posted: _p, ...rest }) => rest)(d) : d)) as typeof data.weeklyPlan, `${data.weeklyPlan[i].day} reopened.`);
  const markMade = async (i: number, step: "filmed" | "edited", go: string) => {
    setItemBusy(i);
    try { await persist(withItem(i, { made: { step, at: new Date().toISOString() } }), `${data.weeklyPlan[i].day} marked ${step}.`); } finally { setItemBusy(null); }
    window.location.assign(go);
  };
  // The person's mark that one shot is filmed, from the storyboard, saved on the plan. Nothing else changes. On a
  // saved plan that couldn't be saved, the screen goes back to what the plan holds (the storyboard says so).
  const markShot = async (i: number, shot: number, on: boolean): Promise<boolean> => {
    const beats = data.weeklyPlan[i].beats;
    if (!beats?.[shot]) return false;
    const next = beats.map((b, k) => {
      if (k !== shot) return b;
      const { filmed: _was, ...rest } = b;
      void _was;
      return on ? { ...rest, filmed: true as const } : rest;
    });
    const ok = await persist(withItem(i, { beats: next }), "");
    if (!ok && planId) onUpdate(data);
    return ok || !planId;
  };
  const onCalendar = (i: number) => (postState(i) ?? "unscheduled") !== "unscheduled";

  // The hour a post goes out on its weekday: the audience's best hour; an animated post a few hours either side of it.
  const hourFor = (item: { animated?: boolean; slot?: 1 | 2 }) => (wd: number) => {
    const best = suggestedHour(aud, (wd + 6) % 7);
    return item.animated ? animatedHour(best, item.slot ?? 1) : best;
  };
  const timeFor = (item: { day: string; animated?: boolean; slot?: 1 | 2 }): string | null => {
    const wd = weekdayIndex(item.day);
    return wd == null ? null : hourLabel(hourFor(item)(wd));
  };
  // One plan item into Create Post: the hook as the first line, the concept
  // under it, both as the plan wrote them. planId only when the plan is saved.
  const createHref = (post: { day: string; concept: string; hook: string }): string => postBuilderHref(planId, post);
  const ev = data.evidenceUsed;
  // Shown Monday first; actions keep each post's index in the saved plan.
  const weekIdx = useMemo(() => (data.weeklyPlan ?? []).map((_, i) => i).sort((a, b) => weekOrder(data.weeklyPlan[a].day) - weekOrder(data.weeklyPlan[b].day) || a - b), [data.weeklyPlan]);
  // What became of this plan: each day's state on the Calendar and, once
  // published, the result against the account's own median. Re-read after
  // "Schedule this week" so the chips update at once.
  const [outcome, setOutcome] = useState<PlanOutcome | null>(null);
  const [outcomeTick, setOutcomeTick] = useState(0);
  /** Whether the plan's Calendar posts have been read: the summary never counts a piece as waiting before then. */
  const [outcomeRead, setOutcomeRead] = useState<"loading" | "ok" | "failed">("loading");
  const outcomePlan = useRef<string | null>(null);
  /** The plan that reading belongs to: on the first render of another plan the old one's is still here. */
  const [readPlan, setReadPlan] = useState<string | null>(null);
  // Each post's status facts (the same read as Home) and the brand's time zone, from the same request.
  const [statusFacts, setStatusFacts] = useState<StatusFacts[] | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => {
    if (!planId) { outcomePlan.current = null; setOutcome(null); setStatusFacts(null); setReadPlan(null); setOutcomeRead("ok"); return; }
    // Another plan: forget what was read, so no piece is counted from the old plan's Calendar. A refresh of the same plan
    // keeps its last reading until the new one arrives (the animated maker reads which days to skip from it).
    if (outcomePlan.current !== planId) { outcomePlan.current = planId; setOutcome(null); setStatusFacts(null); setOutcomeRead("loading"); }
    let live = true;
    fetch(`/api/plans/${planId}/outcomes`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("outcomes"))))
      .then((j) => { if (live) { setOutcome(j?.outcome ?? null); setStatusFacts(Array.isArray(j?.status) ? j.status : null); setZone(typeof j?.timeZone === "string" ? j.timeZone : null); setReadPlan(planId); setOutcomeRead("ok"); } })
      .catch(() => { if (live) { setOutcome(null); setStatusFacts(null); setOutcomeRead("failed"); } });
    return () => { live = false; };
  }, [planId, outcomeTick]);
  const itemOutcome = (i: number): ItemOutcome | null => outcome?.items[i] ?? null;
  const factsOf = (i: number): StatusFacts => statusFacts?.[i] ?? { calendar: postOf(itemOutcome(i)) };
  // The Calendar state the post's own buttons and Approve plan act on: the same post the row's status was read from
  // (its entry by id or day, or the post the editor saved its video as), else the outcome read's.
  const postState = (i: number): ItemOutcome["state"] | null => {
    const it = data.weeklyPlan[i];
    return (it ? contentStatus(it, factsOf(i)).post?.state : null) ?? itemOutcome(i)?.state ?? null;
  };
  const [sched, setSched] = useState<{ busy: boolean; ok: boolean; msg: string | null; planError: PlanError | null }>({
    busy: false,
    ok: false,
    msg: null,
    planError: null,
  });

  // When a plan day would post if placed now: the same week and audience hour
  // Approve week uses. null when that day has already passed.
  const whenFor = (i: number): string | null => {
    const item = data.weeklyPlan?.[i];
    if (!item) return null;
    const now = new Date();
    const d = draftsFromPlan([item], planWeekStart(now), hourFor(item)).drafts[0];
    return d && new Date(d.scheduled_at).getTime() > now.getTime() ? d.scheduled_at : null;
  };
  // Days already on the Calendar (a draft included), posted or turned down are not offered for animated videos, so the
  // maker never makes, and charges for, a day that already has one.
  const animatedSkip = (data.weeklyPlan ?? []).map((_, i) => i).filter((i) => onCalendar(i) || data.weeklyPlan[i].decision?.status === "rejected" || Boolean(data.weeklyPlan[i].posted));

  // The plan at a glance (lib/planReview.ts): from the plan and its Calendar posts only.
  const review = reviewPlan(data.weeklyPlan ?? [], postState, (i) => whenFor(i) != null);
  // Once part of the plan is approved, the week leads and the summary follows it (docs/plans/planner-sections-2026-12-27.md).
  // Decided once per plan and visit: approving from the top must not move the summary away from under the person.
  const [sumAt, setSumAt] = useState<{ plan: string | null; below: boolean } | null>(null);
  if (outcomeRead === "ok" && readPlan === planId && (!sumAt || sumAt.plan !== planId)) setSumAt({ plan: planId, below: review.done > 0 });
  const summaryBelow = outcomeRead === "ok" && sumAt?.plan === planId && sumAt.below;
  // Approve plan: the filmed and other pieces go on the Calendar as drafts (approveWeek), then the animated maker opens
  // with its price for the animated pieces still waiting. Nothing is made before the person confirms there.
  async function approvePlan() {
    const animatedLeft = animatedOn && planId ? review.toApprove.animated.length : 0;
    if (review.toApprove.filmed.length) { const ok = await approveWeek(); if (!ok) return; }
    if (animatedLeft) setAnimatingWeek(true);
  }
  // Approve week: every piece still waiting (not animated) goes on the Calendar as a draft, and each day it placed is
  // recorded as approved on the plan, as one-by-one approval does.
  async function approveWeek(): Promise<boolean> {
    setSched({ busy: true, ok: false, msg: null, planError: null });
    try {
      const now = new Date();
      // Thursday or later (or Sunday): most of this week is gone, use next.
      const weekStart = planWeekStart(now);
      // Only days still waiting for a decision: a day turned down never goes
      // on the Calendar, and one already approved or placed is never placed a
      // second time (in a later week, or at a different hour).
      // The same pieces the summary counts (lib/planReview.ts): waiting, not animated, not turned down, not posted, not past.
      const waiting = review.toApprove.filmed.map((i) => data.weeklyPlan[i]);
      if (!waiting.length) {
        setSched({ busy: false, ok: true, planError: null, msg: "Every day of this plan is already approved, turned down or on your Calendar." });
        return true;
      }
      const { drafts, skipped } = draftsFromPlan(waiting, weekStart, (wd) =>
        suggestedHour(aud, (wd + 6) % 7)
      );
      const usable = drafts.filter((d) => new Date(d.scheduled_at).getTime() > now.getTime());
      if (!usable.length) throw new Error("None of the days still waiting land on a future date this week or next.");
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: usable.map((d) => ({ ...d, plan_id: planId })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isPlanError(j)) { setSched({ busy: false, ok: false, msg: null, planError: j }); return false; }
        throw new Error(j.error || "Couldn't add the drafts.");
      }
      const n = (j.posts ?? []).length;
      const already = Number(j.skipped ?? 0);
      setOutcomeTick((t) => t + 1);
      const placed = new Set(usable.map((d) => d.plan_day));
      const decided = (data.weeklyPlan ?? []).map((it) => (it.decision || it.animated || !placed.has(it.day) ? it : { ...it, decision: { status: "approved" as const, at: now.toISOString() } }));
      if (planId && await persist(decided, "")) setSaveNote(null);
      const wk = weekStart.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const notes = [
        skipped.length ? `${skipped.join(", ")} skipped: not a weekday` : null,
        already ? `${already} already on the calendar` : null,
      ].filter(Boolean);
      const noteText = notes.length ? ` (${notes.join("; ")})` : "";
      setSched({
        busy: false,
        ok: true,
        planError: null,
        msg:
          n === 0
            ? `Nothing new to add: this plan's week of ${wk} is already on your Calendar.`
            : canSchedule
              ? `${n} draft${n === 1 ? "" : "s"} added to the week of ${wk}${noteText}. Attach a video to each on the Calendar and they'll post themselves.`
              : `${n} draft${n === 1 ? "" : "s"} saved to the week of ${wk}${noteText}. They stay as drafts on your plan: nothing publishes by itself.`,
      });
      return true;
    } catch (e) {
      setSched({ busy: false, ok: false, msg: e instanceof Error ? e.message : "Couldn't add the drafts.", planError: null });
      return false;
    }
  }

  return (
    <div className="cpl-r">
      <div className="cpl-rhead">
        <div>
          <h1>{oldWeek ? `Week of ${oldWeek}` : "This week"}: {data.weeklyPlan?.length ?? 0} video{data.weeklyPlan?.length === 1 ? "" : "s"}</h1>
          <div className="cpl-rsub">
            {[data.clientHandle, data.niche, data.platform].filter(Boolean).join(", ")}
          </div>
          {oldWeek && <p className="cpl-rsub" role="status">This plan was for the week of {oldWeek}. Make this week&apos;s with New plan and settings.</p>}
        </div>
      </div>

      <Tabs value={section} onValueChange={(v) => setSection(v as PlanSectionId)}>
        {/* Every panel stays mounted (hidden when not chosen) so Export as PDF prints the whole plan. */}
        <TabPanel value="overview" keepMounted className="cpl-panel">
          <OverviewSection data={shown} onCalendar={outcome?.summary.onCalendar ?? null} onOpen={setSection} />
        </TabPanel>
        <TabPanel value="audit" keepMounted className="cpl-panel">
          <AuditSection data={shown} />
        </TabPanel>
        <TabPanel value="competitors" keepMounted className="cpl-panel">
          <CompetitorSection data={shown} />
        </TabPanel>
        <TabPanel value="strategy" keepMounted className="cpl-panel">
          <StrategySection data={shown} strategy={strategy} goal={goal} />
        </TabPanel>
        <TabPanel value="week" keepMounted className="cpl-panel">
      {/* The page shows the week and the next step only (Noah, 2026-12-23): filming sessions, the plan's reasoning and the
          export sit under More about this plan; someone who can't change the plan gets one line instead of the summary. */}
      {data.weeklyPlan?.length > 0 && !locked && !summaryBelow && (
        <PlanSummary review={review} read={outcomeRead} busy={sched.busy} animatedCredits={actionCredits("animated_videos")} canAnimate={Boolean(animatedOn && planId)} onApprove={() => void approvePlan()} onOpen={pickFocus} showAttention={false} />
      )}
      {locked && data.weeklyPlan?.length > 0 && (
        <p className="tw-locked" role="note">
          <Lock size={14} aria-hidden />
          <span>{!footageLocked ? "Only the owner or an admin can change this plan. You can film and add footage." : (team.state?.tasks ?? []).some((t) => t.assigneeId === me) ? "Only the owner or an admin can change this plan. Film what was given to you." : "Only the owner or an admin can change this plan. Nothing is given to you yet."}</span>
        </p>
      )}
      {data.weeklyPlan?.length > 0 && team.state && <PlanTeamSummary state={team.state} items={data.weeklyPlan} onOpen={pickFocus} />}
      {data.weeklyPlan?.length > 0 && (
        <section className="cpl-rsec">
          <div className="cpl-rsec-head">
            {!locked && <button type="button" className="ov-btn ghost small" onClick={() => setAsk({ q: null, day: null })}><Sparkles size={12} /> Ask SOCIA about this plan</button>}
            {animatedOn && planId && !locked && (
              <Button size="sm" onClick={() => setAnimatingWeek(true)} title="SOCIA makes an animated video for each day that suits one; you review them before they're scheduled">
                <Film size={14} aria-hidden /> Generate animated videos
              </Button>
            )}
          </div>
          {sched.planError && <PlanNotice error={sched.planError} compact />}
          {sched.msg && (
            <p className={`cpl-sched-msg${sched.ok ? " ok" : ""}`}>
              {sched.msg}
              {sched.ok && !canSchedule && (
                <>
                  {" "}
                  Scheduling is available on <Link href={pricingHref(minPlanWithFeature("scheduling"))}>{PLANS[minPlanWithFeature("scheduling")].name}</Link>.
                </>
              )}
              {sched.ok && (
                <>
                  {" "}
                  <Link href="/plan/calendar">
                    Open Calendar <ArrowRight size={12} />
                  </Link>
                </>
              )}
            </p>
          )}
          {saveNote && <p className="cpl-sched-msg ok">{saveNote}</p>}
          {data.ideasLeft?.length ? (
            <p className="cpl-sched-msg">
              Not in this plan: {data.ideasLeft.map((t) => `"${t}"`).join(", ")}. {data.ideasLeft.length === 1 ? "It didn't" : "They didn't"} fit this week&apos;s posts. Add {data.ideasLeft.length === 1 ? "it" : "them"} with Add your own idea, or type {data.ideasLeft.length === 1 ? "it" : "them"} in again for next week&apos;s plan.
            </p>
          ) : null}
          {(() => {
            // Posted on the Calendar, or marked posted by the person; never counted twice.
            const byHand = (data.weeklyPlan ?? []).filter((it, k) => it.posted && itemOutcome(k)?.state !== "published").length;
            const posted = (outcome?.summary.published ?? 0) + byHand;
            const total = outcome?.summary.total ?? (data.weeklyPlan ?? []).filter((it) => it.decision?.status !== "rejected").length;
            return !outcome || outcome.summary.onCalendar === 0 ? (byHand > 0 ? <p className="cpl-sched-msg ok" role="status"><b>{posted} of {total}</b> posted</p> : null) : null;
          })()}
          {outcome && outcome.summary.onCalendar > 0 && (
            <div className="cpl-outcome" role="status">
              <span><b>{outcome.summary.published + (data.weeklyPlan ?? []).filter((it, k) => it.posted && itemOutcome(k)?.state !== "published").length} of {outcome.summary.total}</b> posted</span>
              <span><b>{outcome.summary.onCalendar}</b> on the Calendar</span>
              {outcome.summary.best?.result?.multiplier != null && (
                <span>Best: <b>{outcome.summary.best.day}</b> at {outcome.summary.best.result.short}</span>
              )}
              {outcome.summary.published > 0 && outcome.summary.measured === 0 && <small>Results still arriving from the platforms.</small>}
              {outcome.summary.skipped.length > 0 && outcome.summary.skipped.length < outcome.summary.total && (
                <small>Skipped: {outcome.summary.skipped.join(", ")}</small>
              )}
            </div>
          )}
          {weekIdx.length > 0 && (() => {
            // The week as a list; an opened post shows in full under its row (components/plan/WeekList.tsx).
            const rows = weekRows(data.weeklyPlan ?? [], weekIdx, factsOf, new Date());
            // On the Calendar, its real time; otherwise the plan's day and suggested hour, marked when it is the default.
            const whenOf = (k: number) => {
              const at = rows.find((r) => r.index === k)?.result.post?.scheduledAt ?? null;
              if (at && !Number.isNaN(new Date(at).getTime())) {
                const tz = zone ?? undefined;
                return { day: new Date(at).toLocaleDateString("en-US", { weekday: "long", timeZone: tz }), time: `${zone ? formatClock(at, zone) : new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`, suggested: false };
              }
              const it = data.weeklyPlan[k]; const t = timeFor(it);
              return { day: weekdayOf(it.day), time: t || null, suggested: true };
            };
            // Who has each video (team assignments): the open card's shot rule (sameShot), leaving out finished tasks.
            const who = (k: number) => {
              const w = team.state?.enabled ? whoHas(team.state.tasks, team.state.people, data.weeklyPlan[k]) : null;
              // For a teammate who can't hand out work, a video with nothing of theirs on it steps back too, shots handed out included.
              const k2 = data.weeklyPlan[k]?.id;
              return w && team.state && stepsAside(w, { canAssign: team.state.canAssign, locked: footageLocked, hasAnyTask: mineOn(k2).length > 0 }) ? { ...w, aside: true } : w;
            };
            // A teammate who can't hand out work sees what was given to them first: only those rows, with the rest one tap away.
            const mineIdx = weekIdx.filter((k) => who(k)?.mine);
            const canFilter = Boolean(team.state?.enabled && !team.state.canAssign && mineIdx.length > 0);
            const filtering = canFilter && onlyMine;
            // The week grouped by what each post needs (lib/plannerSections.ts), by the days of the brand's time zone.
            const localDay = (d: Date, tz?: string) => d.toLocaleDateString("en-CA", { timeZone: tz });
            const dateOf = (k: number) => {
              const at = rows.find((r) => r.index === k)?.result.post?.scheduledAt ?? null;
              if (at && !Number.isNaN(Date.parse(at))) return localDay(new Date(at), zone ?? undefined);
              const planned = plannedDateOf(createdAt, data.weeklyPlan[k].day);
              return planned ? localDay(planned) : null;
            };
            const today = localDay(new Date(), zone ?? undefined);
            const group = (list: typeof rows) => plannerSections(list, { who, dateOf, today, known: outcomeRead === "ok", attention: (k) => locked ? null : review.attention.find((p) => p.index === k)?.reason ?? null, oldWeek: Boolean(oldWeek), keep: openIn.current });
            // A video handed out to someone else stays a closed row unless it was opened on this visit (Noah, 2026-12-24).
            // The stored post waits for the team read, so a handed-out one never opens and then snaps shut.
            const open = weekIdx.includes(focus) && (openedNow === focus || (team.known && !who(focus)?.aside)) ? focus : -1;
            if (openIn.current?.index !== open) openIn.current = null;
            const shownSections = group(filtering ? rows.filter((r) => mineIdx.includes(r.index) || r.index === open) : rows);
            if (open >= 0 && outcomeRead === "ok" && !openIn.current) {
              const at = shownSections.find((s) => s.rows.some((r) => r.index === open));
              if (at) openIn.current = { index: open, id: at.id };
            }
            // The card's arrows walk the posts in the order the list shows them.
            const navIdx = shownSections.flatMap((s) => s.rows.map((r) => r.index));
            // Moving between posts with the card's arrows: focus follows to the newly opened row, never to the page.
            const goTo = (k: number) => { pickFocus(k); requestAnimationFrame(() => { const el = document.getElementById(`wl-row-${k}`); el?.focus(); el?.scrollIntoView({ block: "nearest" }); }); };
            const card = (i: number) => {
            const post = data.weeklyPlan[i];
            const pos = navIdx.indexOf(i);
            const when = timeFor(post);
            const length = beatsLength(post.beats);
            const duration = post.beats?.length ? shotClock(post.beats[post.beats.length - 1].to) : null;
            const basis = builtOn(post.ref);
            const calState = postState(i);
            const stage = planStage(post, calState);
            // Guided Creation is the one filming view when it shows; the storyboard then folds into All shots.
            // The post's one next step: in its header on wider screens, in a bar kept on screen on a phone (week-list.css).
            // On someone else's plan a Member sees only the posts handed to them: the filming guide, and the post builder for
            // the whole video's person once it is edited (Noah, 2026-12-21). Nothing else on the plan is theirs to change.
            const mineHere = !post.animated && Boolean(planId) && mineOn(post.id).length > 0;
            const headActs = post.decision?.status !== "rejected" && !post.posted && !(post.animated && (!planId || onCalendar(i))) && (!locked || mineHere) ? (<>
                      {locked ? (
                        <>
                          <ButtonLink href={`/studio?mode=guide&plan=${planId}&i=${i}`} title="Hooks, script and shot list for this video">Filming guide</ButtonLink>
                          {stage === 3 && !onCalendar(i) && wholeMine(post.id) && <ButtonLink variant="primary" href={createHref(post)} title="Open the post builder with this hook, add the video and save it as a draft"><CalendarDays size={15} aria-hidden /> Build the post</ButtonLink>}
                        </>
                      ) : post.animated ? (
                        planId && !onCalendar(i) && (
                          <Button variant="primary" onClick={() => setMaking(i)} title="SOCIA writes this post as an animated video you can edit, then saves it as a draft"><Film size={15} aria-hidden /> Make the video</Button>
                        )
                      ) : stage === 1 ? (
                        <>
                          {planId && <ButtonLink href={`/studio?mode=guide&plan=${planId}&i=${i}`} title="Hooks, script and shot list for this video">Filming guide</ButtonLink>}
                          <Button variant="primary" busy={itemBusy === i} onClick={() => markMade(i, "filmed", planId ? `/studio?mode=edit&plan=${encodeURIComponent(planId)}&i=${i}` : "/studio?mode=edit")} title="Marks it filmed and opens the video editor, where you drop in your clips"><Clapperboard size={15} aria-hidden /> I filmed it. Open the editor</Button>
                        </>
                      ) : stage === 2 ? (
                        <>
                          <ButtonLink href={planId ? `/studio?mode=edit&plan=${encodeURIComponent(planId)}&i=${i}` : "/studio?mode=edit"}>Open the editor</ButtonLink>
                          <Button variant="primary" busy={itemBusy === i} onClick={() => markMade(i, "edited", createHref(post))} title="Marks it edited and opens the post builder with this hook"><Check size={15} aria-hidden /> It&apos;s edited. Build the post</Button>
                        </>
                      ) : stage === 3 ? (
                        <ButtonLink variant="primary" href={createHref(post)} title="Open the post builder with this hook, add the video and pick a day"><CalendarDays size={15} aria-hidden /> Build the post</ButtonLink>
                      ) : (
                        <ButtonLink href="/plan/calendar"><CalendarDays size={15} aria-hidden /> On your Calendar</ButtonLink>
                      )}
            </>) : null;
            // A teammate who can't hand out work, on a video where nothing is theirs but something is handed out: the video
            // steps back to who has it, its details one tap away (Noah, 2026-12-24). Owners and admins always see it all.
            const w = who(i);
            const aside = w && team.state && stepsAside(w, { canAssign: team.state.canAssign, locked: footageLocked, hasAnyTask: mineOn(post.id).length > 0 }) ? w : null;
            // The owner or an admin, on a video handed out whole to someone still in the workspace: it steps back the same
            // way, the filming one tap away, who has it and Change / Take back in view (Noah, 2026-12-24).
            const handedWhole = !aside && team.state?.canAssign && w?.handed && !w.mine ? w : null;
            const quiet = aside ?? handedWhole;
            const guided = Boolean(!post.animated && planId && post.beats?.length && post.decision?.status !== "rejected" && !post.posted && (!post.made || openShots.has(i)));
            return (
                <article className={`pf-card${quiet ? " is-aside" : ""}${applied === post.day ? " applied" : ""}${post.decision?.status === "rejected" ? " pi-rejected" : ""}`} aria-label={`${post.day}: ${post.title ?? post.hook}`}>
                  <div className="pf-chips">
                    <span className="pf-pill"><CalendarDays size={14} aria-hidden /> {weekdayOf(post.day)}{when ? `, ${when}` : ""}{when && !aud.enough ? " (default)" : ""}</span>
                    <span className="pf-pill">{post.animated ? <Film size={14} aria-hidden /> : <Clapperboard size={14} aria-hidden />} {[post.platform, post.animated ? "Animated video" : formatLabel(post.format), length].filter(Boolean).join(", ")}</span>
                    {!post.posted && <span className={`pf-pill pf-status is-${planStatus(post, calState).toLowerCase().replace(/\s+/g, "-")}`}>{planStatus(post, calState)}</span>}
                    {(() => { const v = post.version && strategy?.experiments.find((e) => e.id === post.experiment)?.versions?.find((x) => x.key === post.version); return v ? <span className="pf-pill">Test version: {v.label}</span> : null; })()}
                    <DecisionTag item={post} />
                    <OutcomeTags o={itemOutcome(i)} />
                    {basis && (post.ref?.url
                      ? <a className="pf-basis" href={post.ref.url} target="_blank" rel="noopener noreferrer" title="Open the Reel this is built on. Its numbers are another account's result, not a prediction">{basis}</a>
                      : <span className="pf-basis" title="From the numbers SOCIA read for that Reel; another account's result, not a prediction">{basis}</span>)}
                  </div>
                  {(() => {
                    // "It looks like you've already posted this video": one clear match from the account's own posts, asked
                    // once; "Not this one" is remembered on the post so it is never suggested again.
                    if (locked || post.posted || post.decision?.status === "rejected" || (calState && calState !== "draft" && calState !== "unscheduled") || !own) return null;
                    const at = plannedDateOf(createdAt, post.day);
                    if (at && at.getTime() > Date.now() + DAY_MS) return null;
                    const m = strongMatch({ title: post.title, hook: post.hook, concept: post.concept, platform: post.platform }, own.posts, { plannedAt: at, taken: takenFor(i), dismissed: post.postedDismissed });
                    if (!m) return null;
                    const k = postKey(m);
                    return (
                      <div className="pf-match" role="status">
                        <p><b>It looks like you&apos;ve already posted this video.</b> Mark it as completed?</p>
                        <p className="pf-match-post">{PLATFORM_WORD[m.platform]}, {m.timestamp ? new Date(m.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "recently"}: {m.permalink ? <a href={m.permalink} target="_blank" rel="noopener noreferrer" className="s-link">{m.caption || "your post"}</a> : m.caption || "your post"}</p>
                        <span className="pf-match-acts">
                          <Button size="sm" variant="primary" onClick={() => void markPosted(i, postedFromPlatform(m, new Date()))}><Check size={14} aria-hidden /> Yes, mark it posted</Button>
                          <Button size="sm" variant="ghost" onClick={() => void persist(withItem(i, { postedDismissed: [...(post.postedDismissed ?? []), k].slice(-20) }), "")}>Not this one</Button>
                        </span>
                      </div>
                    );
                  })()}
                  {post.posted ? (
                    <p className="pf-posted" role="status">
                      <Check size={16} aria-hidden /> <b>Posted{post.posted.publishedAt ? ` ${new Date(post.posted.publishedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}</b>
                      {post.posted.url && <a href={post.posted.url} target="_blank" rel="noopener noreferrer" className="s-link">View the post</a>}
                      {post.posted.source === "platform"
                        ? <><small>Confirmed on {PLATFORM_WORD[post.posted.platform ?? "instagram"]}.</small> {itemOutcome(i)?.result?.measured ? <span className="pf-posted-result">{itemOutcome(i)!.result!.short}</span> : <small>Results show once {PLATFORM_WORD[post.posted.platform ?? "instagram"]} reports it.</small>} <Link href={resultsHref({ platform: post.posted.platform, mediaId: post.posted.mediaId })} className="s-link">See results</Link></>
                        : <small>{post.posted.url ? "Reported by you. Choose the post from your account to see its results." : "Reported by you, with no post linked, so there are no results for it."}</small>}
                    </p>
                  ) : post.decision?.status !== "rejected" && <PlanTrack stage={stage} status={planStatus(post, calState)} />}
                  {/* The video at a glance (Noah's mockup, 2026-12-05): title and the next step, then goal, audience, length and the ask, then the hook. */}
                  <div className="pf-head">
                    <h2 className="pf-title">{post.title ?? post.hook}</h2>
                    {headActs && !quiet && <div className="pf-head-acts">{headActs}</div>}
                  </div>
                  {quiet && (
                    <p className="pf-aside-line">
                      <UserRound size={14} aria-hidden />
                      <span>{quiet.handed ? `Handed to ${quiet.text}` : quiet.text}{quiet.due ? `. ${quiet.due.text}` : ""}.{aside ? " Nothing here is yours to film." : ""}</span>
                    </p>
                  )}
                  <AsideFold on={Boolean(quiet)}>
                  {quiet && headActs && <div className="pf-head-acts">{headActs}</div>}
                  {(post.successMetric || post.audience || duration || post.cta) && (
                    <ul className="pf-meta" aria-label="About this video">
                      {post.successMetric && <li><Target size={15} aria-hidden /><span><span className="pf-meta-k">Goal:</span> {plainReason(post.successMetric)}</span></li>}
                      {post.audience && <li><Users size={15} aria-hidden /><span><span className="pf-meta-k">Audience:</span> {post.audience}</span></li>}
                      {duration && <li><Clock size={15} aria-hidden /><span><span className="pf-meta-k">Duration:</span> {duration}</span></li>}
                      {post.cta && <li><MessageCircle size={15} aria-hidden /><span><span className="pf-meta-k">The ask:</span> {post.cta}</span></li>}
                    </ul>
                  )}
                  {post.hook.trim() && (
                    <div className="pf-hook"><b><Zap size={15} aria-hidden /> Hook</b><span>{post.hook}</span></div>
                  )}
                  {post.autopilot && !post.posted && (
                    <p className="pf-filmed-note">
                      Autopilot made a draft of this video from your footage.
                      <Link href={`/studio?mode=edit&project=${post.autopilot.project}`}>Open it in the editor</Link>
                    </p>
                  )}
                  <Fold folded={Boolean(post.posted)}>
                  {/* Guided Creation: each shot takes its footage, then the video is built from it (Noah, 2026-12-10). */}
                  {/* Filmed or edited outside SOCIA (the person's own mark): the shots aren't asked for; footage is optional. */}
                  {!post.animated && planId && post.beats?.length && post.decision?.status !== "rejected" && !post.posted && post.made && !openShots.has(i) && (!footageLocked || mineOn(post.id).length > 0) && (
                    <p className="pf-filmed-note">
                      You marked this {post.made.step}. Add its footage here only if you want SOCIA to edit it.
                      <Button size="sm" variant="ghost" onClick={() => setOpenShots((x) => new Set(x).add(i))}>Add footage</Button>
                    </p>
                  )}
                  {guided && post.beats && (!footageLocked || mineOn(post.id).length > 0) && (
                    <>
                    {post.id && post.id === workspacePost && onOpenWorkspace && (
                      <div className="cpl-ws-return">
                        <Button variant="secondary" data-video-ws-return={post.id} onClick={() => onOpenWorkspace(post.id!)}><Maximize2 size={14} aria-hidden /> Continue in the video workspace</Button>
                        <small>Its plan, shots and footage, full screen. Or film it right here.</small>
                      </div>
                    )}
                    <GuidedShots
                      key={`gc-${i}-${post.id ?? ""}`}
                      beats={post.beats}
                      footage={post.footage}
                      built={post.built}
                      resumeKey={post.id}
                      planIds={{ planId, postId: post.id ?? null }}
                      taken={post.footage ? data.weeklyPlan.filter((d, j) => j !== i && d.footage === post.footage).flatMap((d) => (d.beats ?? []).flatMap((x) => x.takes?.clips ?? [])) : undefined}
                      // Only what the person typed for this post goes as their words (PlanItem.words); SOCIA's titles go as the plan.
                      idea={post.words ?? ""}
                      title={post.title || post.hook}
                      direction={post.direction}
                      editing={post.editing}
                      // On a locked plan only the viewer's own shots take footage, and only the whole video's person builds it.
                      filmable={footageLocked ? (k) => mineOn(post.id).some((t) => t.shot === k) || (wholeMine(post.id) && !takenByOthers(post.id, k)) : undefined}
                      canBuildVideo={!footageLocked || wholeMine(post.id)}
                      handedTo={(k) => handedTo(post.id, k)}
                      onFilmed={(k, on) => void markShot(i, k, on)}
                      onSave={(patch) => persist(latestPlan.current.map((d, j) => ((post.id ? d.id === post.id : j === i) ? { ...d, ...(patch.footage !== undefined ? { footage: patch.footage } : {}), ...(patch.beats ? { beats: patch.beats } : {}), ...(patch.built ? { built: patch.built } : {}) } : d)), "")}
                    />
                    </>
                  )}
                  {post.beats?.length ? (
                    <FoldIf on={guided} label="All shots">
                    <DrawStoryboard
                      key={`${i}-${post.id ?? ""}`}
                      beats={post.beats}
                      planId={planId}
                      itemId={post.id}
                      niche={data.niche}
                      canDraw={canSchedule}
                      post={{
                        direction: post.animated ? undefined : post.direction,
                        editing: post.editing,
                        filmLike: post.animated ? undefined : post.filmLike,
                        filmRef: post.animated ? null : post.filmRef,
                        onFilmed: post.animated || post.decision?.status === "rejected" || (footageLocked && !wholeMine(post.id)) ? undefined : (k, on) => markShot(i, k, on),
                      }}
                    />
                    </FoldIf>
                  ) : !post.animated ? (
                    // A filmed post written before plans had shots: its direction and example Reel, as written.
                    <FilmNotes filming={noteParts(post.direction).map((n) => ({ text: n.text, shot: n.shot, last: n.last ?? null, ...(n.list ? { list: n.list } : {}) }))} editing={[]} filmLike={post.filmLike} filmRef={post.filmRef} />
                  ) : post.animated ? (
                    <p className="pf-note">Animated, no filming: SOCIA writes it as a comparison, a counter or words on screen and makes it in this browser. Make it to see every scene before it&apos;s saved.</p>
                  ) : null}
                  </Fold>

                  <details className="pl-more">
                    <summary>Why SOCIA picked this</summary>
                    <p className="pf-concept">{plainReason(post.concept, { bracketedOnly: true })}</p>
                  <Tabs defaultValue="overview" key={i}>
                    <TabList className="pf-tabs" aria-label="About this post">
                      <Tab value="overview">Overview</Tab>
                      {!post.animated && <Tab value="guide">Production guide</Tab>}
                      <Tab value="evidence">Research and evidence</Tab>
                    </TabList>
                    <TabPanel value="overview" className="pf-panel">
                      <dl className="pf-facts">
                        {post.purpose && (<><dt>Purpose</dt><dd>{plainReason(post.purpose)}</dd></>)}
                        {post.audience && (<><dt>For</dt><dd>{post.audience}</dd></>)}
                        {post.rationale.trim() && (<><dt>Why this</dt><dd>{plainReason(post.rationale)}</dd></>)}
                        {post.cta && (<><dt>Call to action</dt><dd>{post.cta}</dd></>)}
                        {post.successMetric && (<><dt>Success measure</dt><dd>{plainReason(post.successMetric)}</dd></>)}
                      </dl>
                      {!post.purpose && !post.audience && !post.rationale.trim() && !post.successMetric && (
                        <p className="pf-note">{post.animated ? "Animated, no filming: SOCIA writes every scene when you make it, and you check them before it's saved." : "This idea has no more detail yet. Edit it to add some."}</p>
                      )}
                    </TabPanel>
                    {!post.animated && (
                      <TabPanel value="guide" className="pf-panel">
                        <dl className="pf-facts">
                          {post.direction && (<><dt>Direction</dt><dd>{wholeSentences(post.direction)}</dd></>)}
                          {post.production ? (<><dt>To make it</dt><dd>{post.production}</dd></>) : formatLabel(post.format) !== post.format.trim() && (<><dt>Production</dt><dd>{post.format}</dd></>)}
                          {post.editing && (<><dt>Editing</dt><dd>{post.editing}</dd></>)}
                        </dl>
                        {planId && post.decision?.status !== "rejected" && (!locked || mineOn(post.id).length > 0) && (
                          <Link href={`/studio?mode=guide&plan=${planId}&i=${i}`} className="ov-link" title="Hooks, script and shot list for this post">
                            <Clapperboard size={11} /> {post.guide ? "Open its full production guide" : "Write the full guide in Studio"}
                          </Link>
                        )}
                      </TabPanel>
                    )}
                    <TabPanel value="evidence" className="pf-panel">
                      {post.evidenceSplit ? (
                        <EvidenceSplitView split={post.evidenceSplit} own={post.ownPosts} />
                      ) : (
                        <dl className="pf-facts">
                          {post.evidence.trim() && (<><dt>Based on</dt><dd>{plainReason(post.evidence, { names: postNames(post.ownPosts) })}</dd></>)}
                          {post.predictedPerformance.trim() && (<><dt>SOCIA&apos;s guess</dt><dd>{post.predictedPerformance} <small>(a guess before posting, not a result)</small></dd></>)}
                        </dl>
                      )}
                      {post.ref && <ReelRefNote r={post.ref} />}
                      {!post.evidence.trim() && !post.ref && <p className="pf-note">{post.animated ? "An animated idea written for your account; it isn't built on a particular Reel." : "No research is attached to this post."}</p>}
                    </TabPanel>
                  </Tabs>

                  </details>
                  </AsideFold>

                  <RejectedNote item={post} />
                  {planId && team.state && post.decision?.status !== "rejected" && <PlanTaskRow planId={planId} item={post} state={team.state} reload={team.reload} />}
                  <div className="pf-actions">
                    {/* The actions a planned video can take, whatever happened outside SOCIA (Noah, 2026-12-12). None of them uses AI or publishes. */}
                    {locked ? null : post.decision?.status === "rejected" ? (
                      <Button variant="ghost" onClick={() => undo(i)} busy={itemBusy === i}><Undo2 size={14} aria-hidden /> Reopen</Button>
                    ) : post.posted ? (
                      <Button variant="ghost" onClick={() => void unpost(i)}><Undo2 size={14} aria-hidden /> Reopen</Button>
                    ) : (
                      <>
                      {/* Past its planned day and not on the Calendar to publish: Already posted is the likely next step, so it is in view. */}
                      {(() => { const at = plannedDateOf(createdAt, post.day); return at && at.getTime() < Date.now() - DAY_MS / 2 && calState !== "scheduled" && calState !== "publishing" && calState !== "published"; })() && (
                        <Button variant="secondary" onClick={() => setPostingIdx(i)}><Check size={14} aria-hidden /> Already posted</Button>
                      )}
                      <Menu>
                        <MenuTrigger render={<Button variant="ghost"><MoreHorizontal size={14} aria-hidden /> More</Button>} />
                        <MenuContent>
                          {!post.made && !post.animated && <MenuItem onClick={() => void markFilmedOnly(i)}>Already filmed</MenuItem>}
                          {post.made && !post.animated && <MenuItem onClick={() => void persist(withItem(i, { made: undefined }), `${post.day} is back to not filmed.`)}>{post.made.step === "edited" ? "Not made yet" : "Not filmed yet"}</MenuItem>}
                          {calState !== "published" && <MenuItem onClick={() => setPostingIdx(i)}>Already posted</MenuItem>}
                          <MenuItem onClick={() => setImproving(i)}>Improve the idea</MenuItem>
                          {testsFor(post, i).length > 0 && <MenuItem onClick={() => setVersioning(post.id!)}>Make versions to test</MenuItem>}
                          {!post.decision && stage < 4 && <MenuItem onClick={() => setEditing(i)}>Replace the idea or move its day</MenuItem>}
                          {!post.decision && stage < 4 && <MenuItem onClick={() => setRejecting(i)}>Skip it</MenuItem>}
                        </MenuContent>
                      </Menu>
                      </>
                    )}
                    {post.decision?.status === "approved" && <span className="pi-hint">On the <Link href="/plan/calendar" className="s-link">Calendar</Link> as a draft.</span>}
                    <span className="pf-actions-end">
                      <IconButton label="Previous post" size="sm" variant="ghost" disabled={pos <= 0} onClick={() => goTo(navIdx[pos - 1])}><ChevronLeft size={16} aria-hidden /></IconButton>
                      {pos >= 0 && <span className="pf-count">{pos + 1} of {navIdx.length}</span>}
                      <IconButton label="Next post" size="sm" variant="ghost" disabled={pos < 0 || pos >= navIdx.length - 1} onClick={() => goTo(navIdx[pos + 1])}><ChevronRight size={16} aria-hidden /></IconButton>
                    </span>
                  </div>
                  {headActs && !quiet && <div className="pf-bar" aria-label="Next step for this post" role="group">{headActs}</div>}
                </article>
            );
            };
            const mineCount = mineIdx.length;
            // Closing a post that only shows because it is open removes its row: focus moves to the filter, never to the page.
            const toggle = (k: number) => {
              const closing = k === open;
              pickFocus(closing ? -1 : k);
              // Closed, the row may now sit in another section or a fold: focus follows it, else the fold or the list's first row.
              if (closing) requestAnimationFrame(() => {
                if (document.activeElement && document.activeElement !== document.body) return;
                (document.getElementById(`wl-row-${k}`) ?? (filtering && !mineIdx.includes(k) ? document.getElementById("wl-filter-mine") : null) ?? document.getElementById("wls-fold") ?? document.querySelector<HTMLElement>(".wl-row"))?.focus();
              });
            };
            return <>
              {canFilter && (
                <div className="wl-filter" role="group" aria-label="Which posts to show">
                  <Button id="wl-filter-mine" size="sm" variant={onlyMine ? "secondary" : "ghost"} aria-pressed={onlyMine} onClick={() => setOnlyMine(true)}>Given to you ({mineCount})</Button>
                  <Button size="sm" variant={onlyMine ? "ghost" : "secondary"} aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>All posts ({rows.length})</Button>
                </div>
              )}
              <WeekList sections={shownSections} today={today} statusKnown={outcomeRead === "ok"} open={open} changedDay={applied} when={whenOf} onToggle={toggle} renderOpen={card} who={who} abilities={(k) => { const it = data.weeklyPlan[k]; return { canAct: !locked || (!it.animated && (!footageLocked || mineOn(it.id).length > 0)), canBuild: !locked || !footageLocked || wholeMine(it.id), photo: isPhotoPost(it.format) }; }} />
            </>;
          })()}
          {summaryBelow && !locked && (
            <PlanSummary review={review} read={outcomeRead} busy={sched.busy} animatedCredits={actionCredits("animated_videos")} canAnimate={Boolean(animatedOn && planId)} onApprove={() => void approvePlan()} onOpen={pickFocus} showAttention={false} />
          )}
          {!locked && <Button className="pi-add" size="sm" onClick={() => setEditing("new")}><Plus size={13} aria-hidden /> Add your own idea</Button>}
          {planId && animatingWeek && (
            <WeekAnimator open onOpenChange={(o) => { if (!o) setAnimatingWeek(false); }} planId={planId} skip={animatedSkip} whenFor={whenFor} canSchedule={canSchedule} onDone={() => setOutcomeTick((t) => t + 1)} />
          )}
          {planId && making != null && data.weeklyPlan[making] && (
            <MakeWithAi key={making} open onOpenChange={(o) => { if (!o) setMaking(null); }} source={{ kind: "plan", planId, index: making, day: data.weeklyPlan[making].day }} />
          )}
          {improving != null && data.weeklyPlan[improving] && (() => {
            const it = data.weeklyPlan[improving];
            return (
              <ImproveDialog
                open
                item={{ title: it.title, hook: it.hook, concept: it.concept, direction: it.direction, editing: it.editing, beats: it.beats?.map((b) => ({ label: b.label, from: b.from, to: b.to, show: b.show, ...(b.say ? { say: b.say } : {}), ...(b.takes?.clips?.length || b.filmed ? { hasFootage: true } : {}) })) }}
                hasProject={Boolean(it.footage)}
                onClose={() => setImproving(null)}
                onAccept={async (p) => (await persist(withItem(improving, { title: p.title || it.title, hook: p.hook, concept: p.concept, ...(p.direction ? { direction: p.direction } : {}), ...(p.editing ? { editing: p.editing } : {}), ...(p.beats ? { beats: mergeBeats(it.beats, p.beats) } : {}) }), `${it.day} has the new version.`)) || !planId}
              />
            );
          })()}
          {planId && versioning != null && (() => {
            const i = data.weeklyPlan.findIndex((d) => d.id === versioning), it = data.weeklyPlan[i], tests = it ? testsFor(it, i) : [];
            return tests.length > 0 && (
              <VersionsDialog
                planId={planId}
                plan={data.weeklyPlan}
                post={it}
                tests={tests}
                days={usableDays(data.weeklyPlan, [], createdAt)}
                onClose={() => setVersioning(null)}
                onAccept={(test, own, versions, days) => saveVersions(versioning, test, own, versions, days)}
              />
            );
          })()}
          {postingIdx != null && data.weeklyPlan[postingIdx] && (
            <PostedDialog
              open
              plan={{ title: data.weeklyPlan[postingIdx].title, hook: data.weeklyPlan[postingIdx].hook, concept: data.weeklyPlan[postingIdx].concept, platform: data.weeklyPlan[postingIdx].platform, day: data.weeklyPlan[postingIdx].day }}
              own={own ? { posts: own.posts, connected: own.connected, taken: takenFor(postingIdx) } : planId ? null : { posts: [], connected: [], taken: new Set() }}
              plannedAt={plannedDateOf(createdAt, data.weeklyPlan[postingIdx].day)}
              scheduledFor={(() => { const o = itemOutcome(postingIdx); return o && (o.state === "scheduled" || o.state === "publishing") ? o.scheduledAt ?? new Date().toISOString() : null; })()}
              onClose={() => setPostingIdx(null)}
              onConfirm={(posted) => markPosted(postingIdx, posted)}
            />
          )}
          <RejectDialog open={rejecting != null} day={rejecting != null ? data.weeklyPlan[rejecting]?.day ?? "" : ""} onClose={() => setRejecting(null)} onConfirm={(r, n, replace) => rejecting != null && reject(rejecting, r, n, replace)} />
          {editing != null && (
            <ItemDialog
              key={String(editing)}
              open
              item={editing === "new" ? null : data.weeklyPlan[editing]}
              dayLocked={typeof editing === "number" && onCalendar(editing)}
              onClose={() => setEditing(null)}
              onSave={saveItem}
            />
          )}
        </section>
      )}
      {!data.weeklyPlan?.length && <p className="cpl-sec-empty">This plan has no posts for the week.</p>}
        </TabPanel>
        <details className="pl-more">
          <summary>More about this plan</summary>
          {/* The latest plan's posts laid out over the person's filming days (lib/filmingPlan.ts). */}
          {data.weeklyPlan?.length > 0 && <FilmingSessions where="plan" />}
        <TabList className="cpl-tabs" aria-label="Plan sections">
          {PLAN_SECTIONS.map((t) => (
            <Tab key={t.id} value={t.id}>
              {t.label}
            </Tab>
          ))}
        </TabList>
          <div className="cpl-evidence" title="What this plan was built from">
        <Database size={12} />
        {ev ? (
          <>
            <span>Built from</span>
            <b>{ev.posts > 0 ? `${ev.posts} of your posts` : "no account posts"}</b>
            <b>{ev.competitors > 0 ? `${ev.competitors} competitor${ev.competitors === 1 ? "" : "s"}` : "no competitors on file"}</b>
            <b>{ev.winning > 0 ? `${ev.winning} winning videos` : "no winning content"}</b>
            <b>{ev.windows ? "your audience windows" : "no timing data"}</b>
            {ev.outcomes != null && ev.outcomes > 0 && <b>{`what became of ${ev.outcomes} planned post${ev.outcomes === 1 ? "" : "s"}`}</b>}
            {ev.trends != null && ev.trends > 0 && <b>{`trends from ${ev.trends} recent niche Reel${ev.trends === 1 ? "" : "s"}`}</b>}
          </>
        ) : (
          <span>Built from the brief you typed. No account data was attached to this plan.</span>
        )}
      </div>

      <div className="cpl-ractions">
        <button className="cpl-export" onClick={() => window.print()} type="button">
          <FileDown size={14} /> Export as PDF
        </button>
      </div>
        </details>
      </Tabs>

      {ask && (
        <AskDrawer open onClose={() => setAsk(null)} context={{ page: "plan", planId: planId ?? undefined, planDay: ask.day ?? undefined }} contextLabel={ask.day ? `Day: ${ask.day}` : `Plan for ${data.clientHandle}`} initialQuestion={ask.q} onProposal={onProposal} title="Ask SOCIA about this plan" />
      )}
    </div>
  );
}

/** On a posted video, the filming and editing sections fold away; open on any other. */
function Fold({ folded, children }: { folded: boolean; children: ReactNode }) {
  return folded ? <details className="pf-folded"><summary>Filming and editing notes</summary>{children}</details> : <>{children}</>;
}

