// Should SOCIA spend money on automatic AI for this brand now? (Noah, 2026-12-06: "If I have ten connected
// brands but actively manage only two, SOCIA should not automatically perform expensive AI research across
// all ten.") One rule for every scheduled job that calls a paid model on its own: the weekly niche research,
// automatic trend discovery, background comment drafting, forced weekly plans. Syncing, analytics
// and publishing never come here: only paid AI is gated.
//
// A brand is in use when a person opened it in the last ACTIVE_WINDOW_DAYS (lib/backgroundAi/load.ts records
// that once a day, as a product_events "brand_opened" row). The account's default brand counts as in use
// whenever the account was used at all. A brand nobody opened in the window is paused: the job leaves its last
// result in place and the screen that shows it says so, with a way to refresh it on demand. Like the job budget
// (lib/jobBudget.ts), a job that can't see whether a brand is in use doesn't spend.
//
// Pure: no database, no clock of its own.

/** A brand opened by a person within this many days is in use. */
export const ACTIVE_WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;

/** The jobs this rule governs; each one's name in counts, logs and pause notes. */
// Automatic comment replies are not here: the customer turns them on so they work while they are away, so they
// never pause for a brand nobody opens (they still obey a paused brand, their own switch, the plan and ceilings).
export type BackgroundJob = "niche_scan" | "trend_watch" | "inbox_drafts" | "weekly_plan";
export const BACKGROUND_JOBS: BackgroundJob[] = ["niche_scan", "trend_watch", "inbox_drafts", "weekly_plan"];

/**
 * What SOCIA knows about a brand's use. `lastUsedAt`: the last time a person opened this brand.
 * `accountLastUsedAt`: the last time a person opened any of the owner's brands. `coveredSince`: since when
 * opens have been recorded at all (the first record anywhere); before a full window of records exists, "never
 * opened" can't be told apart from "opened before recording began". Times in ms.
 */
export type BrandActivity = { lastUsedAt: number | null; accountLastUsedAt: number | null; coveredSince: number | null };

export type RuleInput = {
  now: Date;
  /** null when the activity couldn't be read. */
  activity: BrandActivity | null;
  /** The account's default brand (the one it had before any Brand Workspace). */
  isDefault: boolean;
  /** The brand or its account is paused (a plan downgrade suspended it) or gone. */
  paused: boolean;
  /** The brand's "Automatic AI analysis" switch is off; null when it couldn't be read. */
  switchOff: boolean | null;
  /**
   * The customer switched this particular automation on themselves (automatic replies, automatic trend
   * discovery): a promise kept while the brand is in use, whatever the general switch says.
   */
  promised?: boolean;
  /** Whether anything new appeared since the last result (new posts, new competitor posts); null when unknown. */
  changed?: boolean | null;
  /** When the result now on screen was made, ms; null when there is none. */
  resultAt?: number | null;
  /** Even with nothing new, a result older than this is made again. */
  maxAgeMs?: number;
  windowDays?: number;
};

export type SkipReason = "paused" | "unreadable" | "switched_off" | "inactive" | "unchanged";
export type Decision =
  | { run: true; why: "in_use" | "default_brand" | "history_short" }
  | { run: false; reason: SkipReason };

/** Unchanged results are made again after this long anyway. */
export const UNCHANGED_MAX_AGE_MS = 28 * DAY_MS;

/** Whether `at` falls inside the window ending `now`. Exactly ACTIVE_WINDOW_DAYS ago still counts. */
export function withinWindow(at: number | null, now: Date, windowDays = ACTIVE_WINDOW_DAYS): boolean {
  return at != null && Number.isFinite(at) && now.getTime() - at <= windowDays * DAY_MS;
}

/** The rule. Pure. */
export function decide(input: RuleInput): Decision {
  const { now, activity } = input;
  const windowDays = input.windowDays ?? ACTIVE_WINDOW_DAYS;
  if (input.paused) return { run: false, reason: "paused" };
  if (!activity) return { run: false, reason: "unreadable" };
  if (!input.promised) {
    if (input.switchOff == null) return { run: false, reason: "unreadable" };
    if (input.switchOff) return { run: false, reason: "switched_off" };
  }
  let why: "in_use" | "default_brand" | "history_short";
  if (withinWindow(activity.lastUsedAt, now, windowDays)) why = "in_use";
  else if (input.isDefault && withinWindow(activity.accountLastUsedAt, now, windowDays)) why = "default_brand";
  // Opens have been recorded for less than a whole window: a brand without one may well be in use. It keeps
  // what it had before this rule, until the records cover the window.
  else if (activity.coveredSince == null || now.getTime() - activity.coveredSince < windowDays * DAY_MS) why = "history_short";
  else return { run: false, reason: "inactive" };
  const maxAge = input.maxAgeMs ?? UNCHANGED_MAX_AGE_MS;
  if (input.changed === false && input.resultAt != null && now.getTime() - input.resultAt < maxAge) return { run: false, reason: "unchanged" };
  return { run: true, why };
}

/** One brand of one owner. "default" for the account's default brand (workspace id null or the default workspace). */
export type BrandRef = { ownerId: string; brand: "default" | string };
export const brandKey = (b: BrandRef): string => `${b.ownerId}:${b.brand}`;

/**
 * A brand's activity from the "brand_opened" rows read for the window. Rows carry the owner as user_id and
 * the brand in props.brand. Pure.
 */
export function activityIndex(rows: { user_id: string | null; created_at: string; props: unknown }[]): { brands: Map<string, number>; accounts: Map<string, number> } {
  const brands = new Map<string, number>();
  const accounts = new Map<string, number>();
  for (const r of rows) {
    const t = Date.parse(r.created_at);
    const brand = (r.props as { brand?: unknown } | null)?.brand;
    if (!r.user_id || !Number.isFinite(t) || typeof brand !== "string" || !brand) continue;
    const k = brandKey({ ownerId: r.user_id, brand });
    brands.set(k, Math.max(brands.get(k) ?? 0, t));
    accounts.set(r.user_id, Math.max(accounts.get(r.user_id) ?? 0, t));
  }
  return { brands, accounts };
}

/** What a job run did, for the log line and the product_events "background_ai_run" row. */
export type RunCounts = { considered: number; ran: number; skippedInactive: number; skippedUnchanged: number; skippedSwitchedOff: number; skippedPaused: number; skippedUnreadable: number };
export const emptyCounts = (): RunCounts => ({ considered: 0, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 });

/** Count one decision. Mutates and returns `c`. Pure. */
export function count(c: RunCounts, d: Decision): RunCounts {
  c.considered++;
  if (d.run) c.ran++;
  else if (d.reason === "inactive") c.skippedInactive++;
  else if (d.reason === "unchanged") c.skippedUnchanged++;
  else if (d.reason === "switched_off") c.skippedSwitchedOff++;
  else if (d.reason === "paused") c.skippedPaused++;
  else c.skippedUnreadable++;
  return c;
}

/**
 * Whether anything new was posted by the brand's tracked Instagram competitors since `since` (the last
 * research). true: a post newer than it. false: every tracked account was read after it and none posted. null:
 * not known (no tracked accounts, or some not read since). Pure.
 */
export function competitorsChanged(handles: string[], snaps: { handle: string; fetched_at: string | null; media: unknown }[], since: string | null): boolean | null {
  const t0 = since ? Date.parse(since) : NaN;
  if (!handles.length || !Number.isFinite(t0)) return null;
  const by = new Map(snaps.map((s) => [s.handle.replace(/^@/, "").toLowerCase(), s]));
  let allReadSince = true;
  for (const h of handles) {
    const s = by.get(h.replace(/^@/, "").toLowerCase());
    const media = Array.isArray(s?.media) ? (s!.media as { timestamp?: unknown }[]) : [];
    if (media.some((m) => typeof m?.timestamp === "string" && Date.parse(m.timestamp) > t0)) return true;
    if (!s?.fetched_at || !(Date.parse(s.fetched_at) > t0)) allReadSince = false;
  }
  return allReadSince ? false : null;
}

/** A skipped brand's result is looked at again after this long, not on every run of a frequent job. */
export const RECHECK_MS = 6 * 3_600_000;

/**
 * A job's last decision that the brand is not in use, kept for the screen that shows its result. Only "not in
 * use" is kept: the switch is read where it's shown, never copied (so the two can't disagree), and a decision
 * that found the brand in use, or a person opening it, clears the note.
 */
export type PauseNote = { since: string };
export type PauseNotes = Partial<Record<BackgroundJob, PauseNote>>;

/**
 * The notes after one decision. Not in use: noted once (so "since" stays true). In use (it ran, or it was
 * skipped for the switch or for nothing new, which are only decided for a brand in use): cleared. Paused or
 * unreadable say nothing about use: left as they are. Returns null when nothing changes. Pure.
 */
export function nextNotes(prev: PauseNotes, job: BackgroundJob, d: Decision, now: Date): PauseNotes | null {
  const had = prev[job];
  if (!d.run && d.reason === "inactive") return had ? null : { ...prev, [job]: { since: now.toISOString() } };
  if (!d.run && (d.reason === "paused" || d.reason === "unreadable")) return null;
  if (!had) return null;
  const next = { ...prev };
  delete next[job];
  return next;
}

/** What a screen says about a gated job's result: the brand's switch is off, the brand wasn't in use, or nothing. */
export type PauseState = "switched_off" | "inactive" | null;

/** The state to show: the switch as read now wins (null when it couldn't be read), then a "not in use" note. Pure. */
export function pauseState(switchOn: boolean | null, note: PauseNote | null | undefined, switchApplies = true): PauseState {
  if (switchApplies && switchOn === false) return "switched_off";
  return note ? "inactive" : null;
}

/**
 * The one line a screen shows for a paused job: why, and when the result was made (`lastUpdated`, already
 * formatted by the screen, e.g. "Nov 20"). No em dashes, sentence case. Pure.
 */
export function pauseLine(state: PauseState, opts: { what?: string; next?: string; lastUpdated?: string | null } = {}): string | null {
  if (!state) return null;
  const what = opts.what ?? "Automatic updates";
  const tail = opts.lastUpdated ? ` Last updated ${opts.lastUpdated}.` : "";
  return state === "switched_off"
    ? `${what} are off for this brand, so this updates only when you ask.${tail}`
    : `${what} were paused because this brand hadn't been used lately. They restart with ${opts.next ?? "the next update"} now that you're back.${tail}`;
}
