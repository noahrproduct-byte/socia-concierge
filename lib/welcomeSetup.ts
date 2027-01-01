// The welcome's setup (Noah, 2027-01-01, docs/plans/welcome-setup-2027-01-01.md): each step the welcome shows, and
// its real state from what is saved. His rule: a step is done only when the work behind it has finished; a step
// that is still working says so; a step that can't happen now says why. Nothing here is a timer or an estimate:
// the one count (the niche scan's) is the scan's own. The reads are in lib/welcomeSetupLoad.ts; this file is pure.
//
// The screen reads GET /api/welcome/setup (and POST, which starts what is missing first):
//   { data: { name, steps: [{ id, state, detail, progress }], ready } }
import { PHASE_LABEL, type ScanCounts, type ScanPhase, type ScanSize } from "./nicheScan/plan";
import type { ContentPreferences } from "./preferences";

export const SETUP_STEPS = ["presence", "brand", "content", "trends", "preferences", "manager", "workspace"] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];
/** none: it can't happen now, and the detail says why. */
export type SetupState = "done" | "running" | "waiting" | "none";
export type SetupStep = { id: SetupStepId; state: SetupState; detail: string | null; progress: { done: number; total: number } | null };
export type SetupView = { name: string | null; steps: SetupStep[]; ready: boolean };

export type Platform = "instagram" | "youtube" | "tiktok" | "facebook";
/** The order a handle is taken in for the name, and accounts are listed in. */
export const PLATFORM_ORDER: Platform[] = ["instagram", "youtube", "tiktok", "facebook"];
export const PLATFORM_NAME: Record<Platform, string> = { instagram: "Instagram", youtube: "YouTube", tiktok: "TikTok", facebook: "Facebook" };

/** A connected account: `synced` when SOCIA has read it at least once (a finished sync). */
export type AccountFact = { platform: Platform; handle: string | null; synced: boolean; connectedAt: string | null };
/** An intelligence_jobs row as far as a step needs it. */
export type JobFact = { status: "queued" | "running" | "done" | "failed"; createdAt: string; startedAt: string | null; finishedAt: string | null; found?: number | null };
export type ScanFact = JobFact & { size: ScanSize | null; phase: ScanPhase | null; counts: ScanCounts | null };

export type SetupFacts = {
  brandName: string | null;
  accounts: AccountFact[];
  /** The brand read (brand_detail.growth.understanding) is saved. */
  brandRead: boolean;
  /** A Growth Strategy is saved (brand_detail.strategy). */
  strategy: boolean;
  /** The latest findings run on the brand's own posts (kind refresh_insights). */
  insights: JobFact | null;
  /** The latest niche scan. */
  scan: ScanFact | null;
  /** A stored playbook young enough to stand (lib/nicheScan/playbook.ts isFresh). */
  playbookFresh: boolean;
  niche: string | null;
  /** The plan now includes the full scan (lib/nicheScan/run.ts planSize); null when not asked. */
  fullScanAllowed: boolean | null;
  preferences: ContentPreferences | null;
  /** Posts SOCIA can measure now (lib/preferences.ts measurablePosts), so a stale reading is worked out again. */
  postsNow: number;
  /** The Manager's first note job (kind manager_note), the latest. */
  note: JobFact | null;
  /** The AI can be called (a key is set). */
  aiAvailable: boolean;
  /** This month's AI is used up (lib/aiSpend.ts); null when it couldn't be read or wasn't asked. */
  aiOver: boolean | null;
  /** The latest weekly plan: whether one exists and whether the Planner is still making it day by day. */
  plan: { building: boolean } | null;
  /** SOCIA's first plan for this brand was written (product_events initial_plan). */
  firstPlanGiven: boolean;
  /** A first plan was started within the last two hours (its hourly limiter counted one). */
  firstPlanStarted: boolean;
};

/** Longer than this "running" without an end, a job has died: it reads as stopped. */
export const INSIGHTS_STALE_MS = 10 * 60_000;
export const NOTE_STALE_MS = 10 * 60_000;
/** lib/nicheScan/run.ts JOB_MAX_AGE_MS: a scan not finished after six hours is failed. */
export const SCAN_STALE_MS = 6 * 3_600_000;
/** A connection not read within this long after it was made isn't being read. */
export const SYNC_WAIT_MS = 10 * 60_000;

const open = (j: JobFact | null, staleMs: number, now: Date): boolean =>
  Boolean(j && (j.status === "queued" || j.status === "running") && now.getTime() - Date.parse(j.startedAt ?? j.createdAt) < staleMs);
const stopped = (j: JobFact | null, staleMs: number, now: Date): boolean => Boolean(j && (j.status === "failed" || ((j.status === "queued" || j.status === "running") && !open(j, staleMs, now))));

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] ?? "");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const step = (id: SetupStepId, state: SetupState, detail: string | null, progress: SetupStep["progress"] = null): SetupStep => ({ id, state, detail, progress });

/** brand_name when set, else the first connected handle with "@", else null. */
export function setupName(f: Pick<SetupFacts, "brandName" | "accounts">): string | null {
  const brand = f.brandName?.trim();
  if (brand) return brand;
  for (const p of PLATFORM_ORDER) {
    const h = f.accounts.find((a) => a.platform === p && a.handle?.replace(/^@+/, "").trim())?.handle;
    if (h) return `@${h.replace(/^@+/, "").trim()}`;
  }
  return null;
}

function presence(f: SetupFacts, now: Date): SetupStep {
  if (!f.accounts.length) return step("presence", "none", "No account connected yet");
  const names = (ok: boolean) => PLATFORM_ORDER.filter((p) => f.accounts.some((a) => a.platform === p && a.synced === ok)).map((p) => PLATFORM_NAME[p]);
  const synced = names(true);
  if (synced.length) return step("presence", "done", `${list(synced)} connected`);
  const reading = f.accounts.some((a) => a.connectedAt && now.getTime() - Date.parse(a.connectedAt) < SYNC_WAIT_MS);
  return reading
    ? step("presence", "running", `Reading your ${list(names(false))} account`)
    : step("presence", "none", `${list(names(false))} is connected but hasn't been read yet`);
}

/** The first weekly plan is being written right now (so its strategy is too). */
const firstPlanRunning = (f: SetupFacts) => !f.plan && !f.firstPlanGiven && f.firstPlanStarted;

function brand(f: SetupFacts): SetupStep {
  if (f.brandRead) return step("brand", "done", f.strategy ? "Brand read and strategy saved" : "Brand read from your accounts");
  if (f.strategy) return step("brand", "done", "Strategy saved");
  if (firstPlanRunning(f)) return step("brand", "running", "Writing your strategy");
  return step("brand", "none", f.accounts.length ? "Not read yet" : "No account connected yet");
}

function content(f: SetupFacts, now: Date, started: boolean): SetupStep {
  if (!f.accounts.length) return step("content", "none", "No account connected yet");
  if (started || open(f.insights, INSIGHTS_STALE_MS, now)) return step("content", "running", "Reading your posts");
  if (f.insights?.status === "done") {
    const n = f.insights.found ?? 0;
    return step("content", "done", n ? `${plural(n, "finding")} from your posts` : "Nothing stood out yet");
  }
  if (stopped(f.insights, INSIGHTS_STALE_MS, now)) return step("content", "none", "Your posts couldn't be read just now");
  const p = presence(f, now).state;
  if (p === "running") return step("content", "waiting", "Waiting for your accounts to be read");
  if (p !== "done") return step("content", "none", "Your accounts haven't been read yet");
  return step("content", "waiting", "Waiting to start");
}

function trends(f: SetupFacts, now: Date): SetupStep {
  const s = f.scan;
  if (s && open(s, SCAN_STALE_MS, now)) {
    const phase = s.phase && s.phase !== "done" ? s.phase : "discover";
    const c = s.counts;
    // The one real count: Reels studied of those picked, once the scan has picked them.
    const progress = c && c.toWatch > 0 && (phase === "watch" || phase === "write") ? { done: Math.min(c.watched, c.toWatch), total: c.toWatch } : null;
    return step("trends", "running", PHASE_LABEL[phase], progress);
  }
  if (s?.status === "done") {
    const c = s.counts;
    const read = c && c.reelsRead ? `${plural(c.reelsRead, "Reel")} read from ${plural(c.accountsRead, "account")}` : "Research saved";
    return step("trends", "done", s.size === "lite" ? `${read}, in the smaller scan` : read);
  }
  if (s && stopped(s, SCAN_STALE_MS, now)) return step("trends", "none", "The research stopped before it finished");
  if (f.playbookFresh) return step("trends", "done", "Research saved");
  return step("trends", "none", f.niche ? "Not started yet" : "No niche saved yet");
}

function preferences(f: SetupFacts, now: Date): SetupStep {
  const p = f.preferences;
  if (p && !restatePreferences(f, now)) {
    const posts = p.items.some((i) => i.source === "posts"), told = p.items.some((i) => i.source === "told");
    if (!posts && !told) return step("preferences", "none", "Too few posts to learn from yet");
    return step("preferences", "done", posts && told ? "From your posts and your answers" : posts ? "From your posts" : p.thin ? "From your answers; too few posts to measure yet" : "From your answers");
  }
  if (presence(f, now).state === "running") return step("preferences", "waiting", "Waiting for your posts to be read");
  return step("preferences", "waiting", "Waiting to start");
}

/** Something the Manager's note would be written from. */
const noteHasBasis = (f: SetupFacts) => f.brandRead || f.strategy || Boolean(f.preferences?.items.length);

function manager(f: SetupFacts, now: Date, started: boolean): SetupStep {
  if (f.note?.status === "done") return step("manager", "done", "Its first note is ready");
  if (started || open(f.note, NOTE_STALE_MS, now)) return step("manager", "running", "Writing its first note");
  if (stopped(f.note, NOTE_STALE_MS, now)) return step("manager", "none", "Its first note couldn't be written just now");
  const blocked = noteBlocked(f, now);
  if (blocked) return step("manager", "none", blocked);
  const wait = noteWaitsFor(f, now);
  return step("manager", "waiting", wait ?? "Waiting to start");
}

/** Why the note can't be written now, or null. */
function noteBlocked(f: SetupFacts, now: Date): string | null {
  if (!f.aiAvailable) return "SOCIA's AI isn't available right now";
  if (f.aiOver) return "This month's AI is used up";
  if (!noteHasBasis(f) && !noteWaitsFor(f, now)) return "Not enough is saved about your brand yet";
  return null;
}

/** What the note waits for before it is written, so it rests on more than the first read: null when nothing. */
function noteWaitsFor(f: SetupFacts, now: Date): string | null {
  if (presence(f, now).state === "running") return "Waiting for your accounts to be read";
  if (brand(f).state === "running") return "Waiting for your strategy";
  if (!f.preferences || restatePreferences(f, now)) return "Waiting for your preferences";
  return null;
}

function workspace(f: SetupFacts): SetupStep {
  if (f.plan) return f.plan.building ? step("workspace", "running", "Your first plan is being made") : step("workspace", "done", "Your first weekly plan is ready");
  if (firstPlanRunning(f)) return step("workspace", "running", "Writing your first weekly plan");
  // lib/initialPlan.ts writes it once per brand, after the strategy step of onboarding. Given already, or a strategy
  // saved with no first plan being written: nothing is going to write one now.
  if (f.firstPlanGiven || f.strategy) return step("workspace", "none", "No weekly plan yet");
  return step("workspace", "waiting", "Starts after your strategy");
}

/** Saved preferences that no longer match the posts SOCIA can measure: worked out again once the accounts are read. */
export function restatePreferences(f: Pick<SetupFacts, "preferences" | "postsNow" | "accounts">, now: Date): boolean {
  if (!f.preferences) return false;
  if (presence(f as SetupFacts, now).state === "running") return false;
  return f.preferences.posts !== f.postsNow;
}

/** What this request started, so a step shows running before its job row can be read. */
export type Started = Partial<Record<SetupStepId, true>>;

export function setupView(f: SetupFacts, now: Date, started: Started = {}): SetupView {
  const trendsStep = started.trends ? step("trends", "running", PHASE_LABEL.discover) : trends(f, now);
  const steps = [presence(f, now), brand(f), content(f, now, Boolean(started.content)), trendsStep, preferences(f, now), manager(f, now, Boolean(started.manager)), workspace(f)];
  return { name: setupName(f), steps, ready: steps.every((s) => s.state !== "running" && s.state !== "waiting") };
}

/** What POST starts, from the facts as read: each only when its result is missing and nothing is running for it. */
export type ToStart = { preferences: boolean; content: boolean; fullScan: boolean; manager: boolean };
export function whatToStart(f: SetupFacts, now: Date): ToStart {
  const presenceStep = presence(f, now);
  return {
    // No AI: worked out when missing, or again when the posts it was worked out from have changed.
    preferences: presenceStep.state !== "running" && (!f.preferences || restatePreferences(f, now)),
    // No AI: the findings on their own posts, when none have been found and none are being found.
    content: f.accounts.length > 0 && presenceStep.state === "done" && f.insights?.status !== "done" && !open(f.insights, INSIGHTS_STALE_MS, now),
    // Paid: a full scan only when the latest scan finished as the small one and the plan now includes the full one.
    fullScan: f.scan?.status === "done" && f.scan.size === "lite" && f.fullScanAllowed === true,
    // Paid, once per brand: nothing written, nothing being written, no earlier try, and nothing it waits for.
    manager: !f.note && !noteBlocked(f, now) && !noteWaitsFor(f, now) && noteHasBasis(f),
  };
}
