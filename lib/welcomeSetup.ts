// The welcome's setup (Noah, 2027-01-01, docs/plans/welcome-setup-2027-01-01.md): each step the welcome shows, and
// its real state from what is saved. His rule: a step is done only when the work behind it has finished; a step
// that is still working says so; a step that can't happen now says why. Nothing here is a timer or an estimate:
// the one count (the niche scan's) is the scan's own. The reads are in lib/welcomeSetupLoad.ts; this file is pure.
//
// "waiting" is said only when real work is about to start: a step before it is running, or the brand owner's POST
// starts it now. Anything else that isn't done or running is "none", with a true detail and a machine `reason`.
//
// The screen reads GET /api/welcome/setup (and POST, which starts what is missing first):
//   { data: { name, steps: [{ id, state, detail, reason, progress }], ready } }
import { PHASE_LABEL, type ScanCounts, type ScanPhase, type ScanSize } from "./nicheScan/plan";
import { PREFS_MIN_POSTS, preferencesOld, type ContentPreferences } from "./preferences";

export const SETUP_STEPS = ["presence", "brand", "content", "trends", "preferences", "manager", "workspace"] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];
/** none: it can't happen now, and the detail says why. */
export type SetupState = "done" | "running" | "waiting" | "none";

/**
 * Why a step stands as it does, for a screen to act on (the detail is for people). null when done.
 *   no_account     no account is connected at all
 *   not_read       an account is connected but SOCIA hasn't read it (or the brand) yet
 *   reading        running: SOCIA is reading or writing it now
 *   upstream       waiting for a step before it that is running
 *   starting       waiting: the owner's POST starts it now
 *   not_owner      only the brand's owner's welcome starts it
 *   not_started    it couldn't be started just now (its start was refused or already used)
 *   failed         it was tried and didn't finish
 *   too_few_posts  too few posts to measure anything
 *   no_pattern     enough posts, and nothing in them leads
 *   no_niche       no niche is saved to research
 *   no_ai          SOCIA's AI isn't available
 *   ai_used_up     this month's AI is used up
 *   no_basis       too little is saved about the brand to write from
 *   no_plan        no weekly plan, and nothing is writing one
 */
export type SetupReason =
  | "no_account" | "not_read" | "reading" | "upstream" | "starting" | "not_owner" | "not_started" | "failed"
  | "too_few_posts" | "no_pattern" | "no_niche" | "no_ai" | "ai_used_up" | "no_basis" | "no_plan";

export type SetupStep = { id: SetupStepId; state: SetupState; detail: string | null; reason: SetupReason | null; progress: { done: number; total: number } | null };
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

/** The starts POST makes, each with its own once-only counter. */
export type StartId = "insights" | "scan" | "note";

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
  /** What the preferences would be worked out from now (lib/preferences.ts preferencesKey). */
  prefsKey: string;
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
  /** The viewer is the brand's owner: only their welcome starts work. */
  canStart: boolean;
  /** A start's counter is used up for now, so POST would not start it. */
  spent: Record<StartId, boolean>;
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
const step = (id: SetupStepId, state: SetupState, detail: string | null, reason: SetupReason | null = null, progress: SetupStep["progress"] = null): SetupStep => ({ id, state, detail, reason, progress });

const NOT_OWNER = "Your brand's owner starts this";
const NOT_STARTED = "Couldn't start just now";
const UPSTREAM_ACCOUNTS = "Waiting for your accounts to be read";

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

function presence(f: Pick<SetupFacts, "accounts">, now: Date): SetupStep {
  if (!f.accounts.length) return step("presence", "none", "No account connected yet", "no_account");
  const names = (ok: boolean) => PLATFORM_ORDER.filter((p) => f.accounts.some((a) => a.platform === p && a.synced === ok)).map((p) => PLATFORM_NAME[p]);
  const synced = names(true);
  if (synced.length) return step("presence", "done", `${list(synced)} connected`);
  const reading = f.accounts.some((a) => a.connectedAt && now.getTime() - Date.parse(a.connectedAt) < SYNC_WAIT_MS);
  return reading
    ? step("presence", "running", `Reading your ${list(names(false))} account`, "reading")
    : step("presence", "none", `${list(names(false))} is connected but hasn't been read yet`, "not_read");
}

/** The first weekly plan is being written right now (so its strategy is too). */
const firstPlanRunning = (f: SetupFacts) => !f.plan && !f.firstPlanGiven && f.firstPlanStarted;

function brand(f: SetupFacts): SetupStep {
  if (f.brandRead) return step("brand", "done", f.strategy ? "Brand read and strategy saved" : "Brand read from your accounts");
  if (f.strategy) return step("brand", "done", "Strategy saved");
  if (firstPlanRunning(f)) return step("brand", "running", "Writing your strategy", "reading");
  return f.accounts.length ? step("brand", "none", "Not read yet", "not_read") : step("brand", "none", "No account connected yet", "no_account");
}

/** What this request did about each start: started, or tried and refused (its counter, or its job couldn't be made). */
export type Started = Partial<Record<"preferences" | "content" | "trends" | "manager", "started" | "refused">>;

/** Why the owner's POST wouldn't start `id` now, or null when it would. */
function cantStart(f: SetupFacts, id: StartId | null): { detail: string; reason: SetupReason } | null {
  if (!f.canStart) return { detail: NOT_OWNER, reason: "not_owner" };
  if (id && f.spent[id]) return { detail: NOT_STARTED, reason: "not_started" };
  return null;
}

function content(f: SetupFacts, now: Date, started: Started["content"]): SetupStep {
  if (!f.accounts.length) return step("content", "none", "No account connected yet", "no_account");
  if (started === "started" || open(f.insights, INSIGHTS_STALE_MS, now)) return step("content", "running", "Reading your posts", "reading");
  if (f.insights?.status === "done") {
    const n = f.insights.found ?? 0;
    return step("content", "done", n ? `${plural(n, "finding")} from your posts` : "Nothing stood out yet");
  }
  if (started === "refused") return step("content", "none", NOT_STARTED, "not_started");
  const p = presence(f, now).state;
  if (p === "running") return step("content", "waiting", UPSTREAM_ACCOUNTS, "upstream");
  if (p !== "done") return step("content", "none", "Your accounts haven't been read yet", "not_read");
  const no = cantStart(f, "insights");
  const failed = stopped(f.insights, INSIGHTS_STALE_MS, now);
  if (no) return failed ? step("content", "none", "Your posts couldn't be read just now", "failed") : step("content", "none", no.detail, no.reason);
  return step("content", "waiting", failed ? "Reading your posts again" : "Starting", "starting");
}

function trends(f: SetupFacts, now: Date, started: Started["trends"]): SetupStep {
  if (started === "started") return step("trends", "running", PHASE_LABEL.discover, "reading");
  const s = f.scan;
  if (s && open(s, SCAN_STALE_MS, now)) {
    const phase = s.phase && s.phase !== "done" ? s.phase : "discover";
    const c = s.counts;
    // The one real count: Reels studied of those picked, once the scan has picked them.
    const progress = c && c.toWatch > 0 && (phase === "watch" || phase === "write") ? { done: Math.min(c.watched, c.toWatch), total: c.toWatch } : null;
    return step("trends", "running", PHASE_LABEL[phase], "reading", progress);
  }
  if (s?.status === "done") {
    const c = s.counts;
    const read = c && c.reelsRead ? `${plural(c.reelsRead, "Reel")} read from ${plural(c.accountsRead, "account")}` : "Research saved";
    return step("trends", "done", s.size === "lite" ? `${read}, in the smaller scan` : read);
  }
  if (s && stopped(s, SCAN_STALE_MS, now)) return step("trends", "none", "The research stopped before it finished", "failed");
  if (f.playbookFresh) return step("trends", "done", "Research saved");
  return f.niche ? step("trends", "none", "Not started yet", "not_started") : step("trends", "none", "No niche saved yet", "no_niche");
}

/** The saved preferences no longer match what they'd be worked out from (or are old): worked out again. */
export function restatePreferences(f: Pick<SetupFacts, "preferences" | "prefsKey" | "accounts">, now: Date): boolean {
  if (!f.preferences) return false;
  if (presence(f, now).state === "running") return false;
  return f.preferences.key !== f.prefsKey || preferencesOld(f.preferences, now);
}

function savedPreferences(p: ContentPreferences): SetupStep {
  const posts = p.items.some((i) => i.source === "posts"), told = p.items.some((i) => i.source === "told");
  const fewPosts = p.posts < PREFS_MIN_POSTS;
  if (!posts && !told) return fewPosts ? step("preferences", "none", "Too few posts to learn from yet", "too_few_posts") : step("preferences", "none", "No clear pattern in your posts yet", "no_pattern");
  if (posts) return step("preferences", "done", told ? "From your posts and your answers" : "From your posts");
  return step("preferences", "done", fewPosts ? "From your answers; too few posts to measure yet" : "From your answers; no clear pattern in your posts yet");
}

function preferences(f: SetupFacts, now: Date, started: Started["preferences"]): SetupStep {
  const p = f.preferences;
  // Saved and current, or saved and nobody here may work them out again: as saved.
  if (p && (!restatePreferences(f, now) || !f.canStart)) return savedPreferences(p);
  if (started === "refused") return p ? savedPreferences(p) : step("preferences", "none", "Couldn't be saved just now", "not_started");
  if (presence(f, now).state === "running") return step("preferences", "waiting", "Waiting for your posts to be read", "upstream");
  const no = cantStart(f, null);
  if (no) return step("preferences", "none", no.detail, no.reason);
  return step("preferences", "waiting", "Starting", "starting");
}

/** Something the Manager's note would be written from. */
const noteHasBasis = (f: SetupFacts) => f.brandRead || f.strategy || Boolean(f.preferences?.items.length);

/** Why the note can't be written now, or null. */
function noteBlocked(f: SetupFacts): { detail: string; reason: SetupReason } | null {
  if (!f.aiAvailable) return { detail: "SOCIA's AI isn't available right now", reason: "no_ai" };
  if (f.aiOver) return { detail: "This month's AI is used up", reason: "ai_used_up" };
  return null;
}

/** A step before the note that is really running (or starting in this same POST): the note waits for it. */
function noteWaitsFor(f: SetupFacts, now: Date, started: Started): string | null {
  if (presence(f, now).state === "running") return UPSTREAM_ACCOUNTS;
  if (brand(f).state === "running") return "Waiting for your strategy";
  const p = preferences(f, now, started.preferences).state;
  if (p === "waiting") return "Waiting for your preferences";
  return null;
}

function manager(f: SetupFacts, now: Date, all: Started): SetupStep {
  const started = all.manager;
  if (f.note?.status === "done") return step("manager", "done", "Its first note is ready");
  if (started === "started" || open(f.note, NOTE_STALE_MS, now)) return step("manager", "running", "Writing its first note", "reading");
  if (started === "refused") return step("manager", "none", NOT_STARTED, "not_started");
  if (stopped(f.note, NOTE_STALE_MS, now)) return step("manager", "none", "Its first note couldn't be written just now", "failed");
  const owner = cantStart(f, null);
  if (owner) return step("manager", "none", owner.detail, owner.reason);
  const blocked = noteBlocked(f);
  if (blocked) return step("manager", "none", blocked.detail, blocked.reason);
  const wait = noteWaitsFor(f, now, all);
  if (wait) return step("manager", "waiting", wait, "upstream");
  if (!noteHasBasis(f)) return step("manager", "none", "Not enough is saved about your brand yet", "no_basis");
  if (f.spent.note) return step("manager", "none", NOT_STARTED, "not_started");
  return step("manager", "waiting", "Starting", "starting");
}

function workspace(f: SetupFacts): SetupStep {
  if (f.plan) return f.plan.building ? step("workspace", "running", "Your first plan is being made", "reading") : step("workspace", "done", "Your first weekly plan is ready");
  if (firstPlanRunning(f)) return step("workspace", "running", "Writing your first weekly plan", "reading");
  // lib/initialPlan.ts writes it once per brand, after the strategy step of onboarding. Nothing is writing one now.
  return step("workspace", "none", "No weekly plan yet", "no_plan");
}

export function setupView(f: SetupFacts, now: Date, started: Started = {}): SetupView {
  const steps = [
    presence(f, now), brand(f), content(f, now, started.content), trends(f, now, started.trends),
    preferences(f, now, started.preferences), manager(f, now, started), workspace(f),
  ];
  return { name: setupName(f), steps, ready: steps.every((s) => s.state !== "running" && s.state !== "waiting") };
}

/** A small scan is the brand's latest, finished or running, and the plan now includes the full one: an upgrade. */
const upgradeDue = (f: SetupFacts, now: Date) =>
  f.fullScanAllowed === true && f.scan?.size === "lite" && (f.scan.status === "done" || open(f.scan, SCAN_STALE_MS, now));

/**
 * What the owner's POST starts, from the facts as read: each only when its result is missing, nothing is running for
 * it and its counter isn't used up. Nothing for anyone but the owner. The same conditions as the steps' "starting",
 * so a step says it is starting only when this would start it. `started`: what this POST already did.
 */
export type ToStart = { preferences: boolean; content: boolean; fullScan: boolean; manager: boolean };
export function whatToStart(f: SetupFacts, now: Date, started: Started = {}): ToStart {
  if (!f.canStart) return { preferences: false, content: false, fullScan: false, manager: false };
  const presenceStep = presence(f, now);
  return {
    // No AI: worked out when missing, or again when what they rest on has changed or they are old.
    preferences: presenceStep.state !== "running" && (!f.preferences || restatePreferences(f, now)),
    // No AI: the findings on their own posts, when none have been found and none are being found.
    content: presenceStep.state === "done" && f.insights?.status !== "done" && !open(f.insights, INSIGHTS_STALE_MS, now) && !f.spent.insights,
    // Paid: a full scan on an upgrade (the latest scan is the small one, finished or still running), once.
    fullScan: upgradeDue(f, now) && !f.spent.scan,
    // Paid, once per brand: no job yet, nothing it waits for, something to write from.
    manager: !f.note && !noteBlocked(f) && !noteWaitsFor(f, now, started) && noteHasBasis(f) && !f.spent.note,
  };
}
