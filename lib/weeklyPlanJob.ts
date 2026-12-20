// The Sunday plan. Every Sunday at 6 PM in the person's own time zone (Noah,
// 2026-10-30), SOCIA builds the coming week's Content Plan for owners on a
// paid plan, from the same evidence a person gets by clicking Generate (their
// Growth Strategy, posts, formats, what became of the last plan), and leaves a
// "your plan is ready" alert in the bell. One plan credit per owner, metered
// exactly like a manual plan. Service role, from the plan cron, which calls
// every 15 minutes from Sunday to Tuesday UTC (every time zone's Sunday
// evening falls inside it); each call builds only the plans now due.
//
// Who gets one: owners on a paid plan whose active workspace has a connected
// Instagram account with at least MIN_POSTS synced posts, at Sunday 6 PM
// their time or later (until Monday noon, for a run that was missed), with no
// plan made since the Thursday before. Everything else is skipped and
// counted, never guessed. The plan after onboarding (lib/initialPlan.ts) uses
// the same inputs.
import { jobBudgetSpent } from "./jobBudget";
import { raiseAdminAlarm } from "./providerAlarm";
import { rateHit } from "./oauth/runtime";
import { allRows } from "./supabase/allRows";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveWorkspace, listWorkspaces, competitorScopeId, type Workspace } from "./workspaces";
import { brandWorkspace } from "./context";
import { getEntitlements, canUseFeature } from "./entitlements";
import { requireUsage } from "./planGuard";
import { aiBudgetDenied } from "./aiSpend";
import { getIgSnapshot, type IgSnapshot } from "./instagramSync";
import { getProfile, type BrandDetail } from "./profile";
import { loadEvidence, type Evidence } from "./planEvidence";
import { recentPlanOutcomes } from "./planOutcomesLoad";
import { generatePlan } from "./planGenerate";
import { placePlanOnEmptyWeek } from "./planAutoPlace";
import { alertsEnabled, recordAlerts } from "./alerts";
import { planReadyAlert, planReminderAlert } from "./alertDetectors";
import type { GenerateInput } from "./schema";
import { startingMix } from "./planMixLoad";
import { primaryPlatform, type PlanPlatform } from "./planPlatform";
import { biggestConnected } from "./planPlatformLoad";
import { openGate, type Gate } from "./backgroundAi/load";
import type { RunCounts } from "./backgroundAi/rule";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** Synced posts a plan needs to reason over (the Content Plan page's own rule). */
export const MIN_POSTS = 5;
/** Local hour on Sunday the plan is due; a missed run catches up until Monday at MONDAY_CUTOFF. */
export const SUNDAY_HOUR = 18;
export const MONDAY_CUTOFF = 12;
/** Automatic plan tries per account per day (UTC). A plan that builds is never tried again that week. */
export const PLAN_TRIES_PER_DAY = 2;
const DAY_MS = 86400000;

export type WeeklyPlanRun = {
  owners: number;
  due: number;
  generated: number;
  /** Owners sent the Sunday reminder to plan their week (plans are built by hand now). */
  reminded: number;
  skipped: Record<"not_due" | "not_entitled" | "already_this_week" | "no_account" | "too_few_posts" | "no_credit" | "over_budget" | "out_of_time" | "gave_up" | "job_budget" | "not_in_use", number>;
  errors: number;
  /** A forced run's pass through the active-brand rule (lib/backgroundAi); why each "not_in_use" was skipped. */
  gated?: RunCounts;
};

// ---------------------------------------------------------------------------
// The person's clock (pure)
// ---------------------------------------------------------------------------

export function isTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Weekday (0 = Sunday), hour and minute at `now` in `tz`. */
export function localClock(now: Date, tz: string): { weekday: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), hour: Number(get("hour")), minute: Number(get("minute")) };
}

/**
 * Is the coming week's plan due now, in this time zone? From Sunday 6 PM to
 * Monday noon, unless a plan was already made since Thursday 00:00 local (a
 * plan made Thursday or later is already for the coming week, the same rule
 * the Content Plan uses when it puts a plan on the Calendar). Counted in
 * local hours, so across a daylight-saving change that boundary can be an
 * hour off.
 */
export function sundayPlanDue(now: Date, tz: string, lastPlanAt: string | null): boolean {
  const c = localClock(now, isTimeZone(tz) ? tz : "UTC");
  const inWindow = (c.weekday === 0 && c.hour >= SUNDAY_HOUR) || (c.weekday === 1 && c.hour < MONDAY_CUTOFF);
  if (!inWindow) return false;
  if (!lastPlanAt) return true;
  const hoursSinceThursday = (c.weekday === 0 ? 72 : 96) + c.hour + c.minute / 60;
  return now.getTime() - Date.parse(lastPlanAt) >= hoursSinceThursday * 3_600_000;
}

/** The Monday the plan is for, as "Nov 3", in the person's time zone. */
export function comingWeekLabel(now: Date, tz: string): string {
  const c = localClock(now, isTimeZone(tz) ? tz : "UTC");
  const monday = new Date(now.getTime() + (c.weekday === 0 ? DAY_MS : 0));
  return monday.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: isTimeZone(tz) ? tz : "UTC" });
}

// ---------------------------------------------------------------------------
// Inputs shared with the plan after onboarding
// ---------------------------------------------------------------------------

export type PlanInputs = { input: GenerateInput; brand: BrandDetail | null; evidence: Evidence; snap: IgSnapshot | null; /** Which platform the plan is for, and why. */ platform: PlanPlatform };

/** What a plan for this brand is written from: the brand's profile and strategy, and the evidence SOCIA holds. Null when there is nothing to name the account by. */
export async function planInputsFor(svc: Supa, ownerId: string, ws: Workspace | null, snap: IgSnapshot | null): Promise<PlanInputs | null> {
  const wsId = ws?.id ?? null;
  const brandWs = brandWorkspace({ workspace: ws });
  const [profile, biggest] = await Promise.all([getProfile(svc, ownerId, brandWs).catch(() => null), biggestConnected(svc, ownerId, ws)]);
  // The brand's biggest connected audience (Noah, 2026-12-20). The list a person chose is one per account, so it
  // only decides when no count can be read.
  const platform: PlanPlatform = biggest ?? { name: primaryPlatform(profile?.platforms, { instagramConnected: Boolean(snap) }), why: null, audience: null, audienceLabel: null };
  const input: GenerateInput = {
    clientHandle: (brandWs?.brand_name || profile?.brand_name || snap?.name || (snap?.username ? `@${snap.username}` : "")) ?? "",
    niche: (brandWs?.niche || profile?.niche) ?? "",
    platform: platform.name,
    brandVoice: "",
    recentPosts: "",
    competitors: "",
    goal: (brandWs?.goals || profile?.goals) ?? "",
  };
  if (!input.clientHandle && !input.niche) return null;
  const outcomes = await recentPlanOutcomes(svc, ownerId, wsId).catch(() => []);
  const evidence = await loadEvidence(svc, ownerId, snap, await competitorScopeId(svc, wsId), { outcomes, strategy: profile?.brand_detail?.strategy ?? null, location: profile?.brand_detail?.location ?? null, brandWorkspaceId: wsId, targetPerWeek: profile?.brand_detail?.growth?.routine?.post_days ?? null, timeZone: profile?.brand_detail?.timezone ?? null, discover: (profile?.brand_detail as { discover?: unknown } | null | undefined)?.discover });
  // The week follows the brand's own way of posting: its last plan's mix of filmed and animated posts (lib/planMix.ts).
  const start = await startingMix(svc, ownerId, wsId, profile?.brand_detail ?? null).catch(() => null);
  if (start) Object.assign(input, { onCamera: start.mix.onCamera, animated: start.mix.animated });
  return { input, brand: profile?.brand_detail ?? null, evidence, snap, platform };
}

async function lastPlanAt(svc: Supa, ownerId: string, workspaceId: string | null): Promise<string | null | "unreadable"> {
  try {
    let q = svc.from("plans").select("created_at").eq("user_id", ownerId).order("created_at", { ascending: false }).limit(1);
    if (workspaceId) q = q.eq("workspace_id", workspaceId);
    const { data, error } = await q;
    if (error) throw error;
    return ((data ?? [])[0] as { created_at?: string } | undefined)?.created_at ?? null;
  } catch {
    // If the plans table can't be read there is nothing to generate into.
    return "unreadable";
  }
}

/** The person's own time zone, from their profile row; UTC until their browser has reported one. */
async function ownerTimeZone(svc: Supa, ownerId: string): Promise<string> {
  try {
    const { data } = await svc.from("profiles").select("brand_detail").eq("user_id", ownerId).maybeSingle();
    const tz = (data as { brand_detail?: { timezone?: string } } | null)?.brand_detail?.timezone;
    return tz && isTimeZone(tz) ? tz : "UTC";
  } catch {
    return "UTC";
  }
}

async function owners(svc: Supa): Promise<string[]> {
  try {
    const { data, error } = await allRows<{ owner_id: string }>((from, to) => svc.from("workspaces").select("owner_id").is("plan_suspended_at", null).order("owner_id").order("id").range(from, to));
    if (!error && data) return [...new Set((data as { owner_id: string }[]).map((r) => r.owner_id))];
  } catch {
    /* pre-workspaces */
  }
  try {
    const { data } = await svc.from("instagram_connections").select("user_id");
    return [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  } catch {
    return [];
  }
}

/**
 * Whether the job may try one more automatic plan for this account today: at most PLAN_TRIES_PER_DAY a day
 * (UTC), counted as each try starts. Past that, or when the count can't be kept, it stops and the admins
 * hear which account gave up (once a day).
 */
export async function planTryAllowed(ownerId: string, now: Date): Promise<boolean> {
  const tried = await rateHit(`weekly-plan-try:${ownerId}`, 86_400, PLAN_TRIES_PER_DAY);
  if (tried === "ok") return true;
  raiseAdminAlarm({
    fingerprint: `weekly-plan-gave-up:${ownerId}:${now.toISOString().slice(0, 10)}`,
    platform: "jobs",
    title: "A weekly plan kept failing",
    body: `SOCIA tried to build an automatic weekly plan for one account ${PLAN_TRIES_PER_DAY} times today and it failed each time, so it stopped trying until tomorrow. The account can still make a plan by hand. The reason is in the server log under [weekly-plan] with the account id ${ownerId}.`,
    detail: tried === "limited" ? `weekly plan for ${ownerId} gave up after ${PLAN_TRIES_PER_DAY} tries` : `weekly plan tries for ${ownerId} couldn't be counted`,
    now,
  });
  return false;
}

/** Build and store one owner's plan if it is due (or `force`). Returns a skip reason, "generated", or throws. */
/**
 * The owner's own brand to plan for: their active workspace when they own it. A person whose active workspace
 * is one they were invited into (someone else's brand) gets their own default instead: a plan is built from,
 * charged to and stored for the owner, never into another account's brand. Unpaused only.
 */
export async function ownActiveWorkspace(svc: Supa, ownerId: string): Promise<Workspace | null> {
  const ws = await getActiveWorkspace(svc, ownerId);
  if (!ws || ws.ownerId === ownerId) return ws;
  const own = (await listWorkspaces(svc, ownerId)).filter((w) => !w.suspended);
  return own.find((w) => w.isDefault) ?? own[0] ?? null;
}

export async function generateWeeklyPlanFor(svc: Supa, ownerId: string, now: Date, force = false, gate?: Gate): Promise<keyof WeeklyPlanRun["skipped"] | "generated"> {
  const ws = await ownActiveWorkspace(svc, ownerId);
  const wsId = ws?.id ?? null;
  const [tz, last] = await Promise.all([ownerTimeZone(svc, ownerId), lastPlanAt(svc, ownerId, wsId)]);
  if (last === "unreadable") return "already_this_week";
  if (!force && !sundayPlanDue(now, tz, last)) return "not_due";
  // Nobody asked for this plan: only for a brand someone used lately, with "Automatic niche research" on (lib/backgroundAi).
  if (gate && !(await gate.check({ ownerId, workspaceId: wsId })).run) return "not_in_use";

  const ent = await getEntitlements(svc, ownerId);
  // Free has one plan a month to use by hand; the automatic plan is for paid plans.
  if (ent.plan === "free" || !canUseFeature(ent, "content_plan")) return "not_entitled";
  // The plan is a model call: the owner's month must be under its plan's AI ceiling, as for a plan made by hand.
  if (await aiBudgetDenied(ownerId, ent, now)) return "over_budget";

  const snap = await getIgSnapshot(svc, ownerId, wsId).catch(() => null);
  if (!snap) return "no_account";
  if ((snap.media ?? []).length < MIN_POSTS) return "too_few_posts";

  const inputs = await planInputsFor(svc, ownerId, ws, snap);
  if (!inputs) return "no_account";

  // Every automatic job together stays under today's AI ceiling (lib/jobBudget.ts).
  if (await jobBudgetSpent("weekly plans", now)) return "job_budget";
  // A plan that fails is never left to be tried every 15 minutes all night (2026-11-23).
  if (!force && !(await planTryAllowed(ownerId, now))) return "gave_up";

  // Paid exactly as a plan made by hand is (requireUsage): the plan's credit
  // price from the owner's balance, or the plan allowance before the credit
  // tables exist. Not enough credits: no plan this week, nothing charged.
  const usage = await requireUsage(svc, ownerId, "content_plan", { ent });
  if (usage.denied) return "no_credit";
  try {
    const { data, saved } = await generatePlan({ client: svc, ownerId, workspaceId: wsId, input: inputs.input, brand: inputs.brand, evidence: inputs.evidence });
    // An empty week gets the plan's posts as drafts (lib/planAutoPlace.ts); a week with anything on it is left alone.
    const placed = saved
      ? await placePlanOnEmptyWeek(svc, { ownerId, workspaceId: wsId, planId: saved.id, items: data.weeklyPlan ?? [], igUserId: snap.ig_user_id ?? null, now, tz })
      : 0;
    if (saved && (await alertsEnabled(svc))) {
      await recordAlerts(svc, { userId: ownerId, workspaceId: wsId }, [
        planReadyAlert({ id: saved.id, headline: data.headline ?? "", posts: data.weeklyPlan?.length ?? 0, weekLabel: comingWeekLabel(now, tz), placed }),
      ]);
    }
    return "generated";
  } catch (e) {
    await usage.release().catch(() => null);
    throw e;
  }
}

/**
 * Sunday's reminder instead of an automatic plan (Noah, 2026-11-23: plans are built one day at a time by the
 * person, so SOCIA never writes a plan nobody asked for). An owner whose plan would have been due gets one
 * bell alert a week, which costs no AI. Returns "reminded" or the skip reason.
 */
export async function remindWeeklyPlanFor(svc: Supa, ownerId: string, now: Date): Promise<"reminded" | "not_due" | "already_this_week" | "not_entitled"> {
  const ws = await getActiveWorkspace(svc, ownerId);
  const wsId = ws?.id ?? null;
  const [tz, last] = await Promise.all([ownerTimeZone(svc, ownerId), lastPlanAt(svc, ownerId, wsId)]);
  if (last === "unreadable") return "already_this_week";
  if (!sundayPlanDue(now, tz, last)) return "not_due";
  const ent = await getEntitlements(svc, ownerId);
  if (!canUseFeature(ent, "content_plan")) return "not_entitled";
  if (await alertsEnabled(svc)) {
    const weekLabel = comingWeekLabel(now, tz);
    await recordAlerts(svc, { userId: ownerId, workspaceId: wsId }, [planReminderAlert({ weekLabel, weekKey: `${now.getUTCFullYear()}-${weekLabel}` })]);
  }
  return "reminded";
}

/** One cron call: every owner whose Sunday plan is due now. `force` builds for everyone eligible, on any day (manual trigger). */
export async function runWeeklyPlans(svc: Supa, now: Date = new Date(), budgetMs = 280_000, force = false): Promise<WeeklyPlanRun> {
  const run: WeeklyPlanRun = { owners: 0, due: 0, generated: 0, skipped: { not_due: 0, not_entitled: 0, already_this_week: 0, no_account: 0, too_few_posts: 0, no_credit: 0, over_budget: 0, out_of_time: 0, gave_up: 0, job_budget: 0, not_in_use: 0 }, reminded: 0, errors: 0 };
  // Reminders cost no AI; only a forced run builds plans, and only for brands in use.
  const gate = force ? openGate(svc, "weekly_plan", now) : null;
  const deadline = Date.now() + budgetMs;
  const ids = await owners(svc);
  run.owners = ids.length;
  for (const ownerId of ids) {
    // A plan takes one to three minutes; stop starting new ones near the limit
    // (the next call, 15 minutes on, picks up where this one stopped).
    if (Date.now() > deadline - 180_000) { run.skipped.out_of_time++; continue; }
    try {
      // Plans aren't built automatically any more (only by hand, or ?force=1 for an admin): the due owners get a reminder.
      if (!force) {
        const r = await remindWeeklyPlanFor(svc, ownerId, now);
        if (r !== "not_due") run.due++;
        if (r === "reminded") run.reminded++;
        else run.skipped[r]++;
        continue;
      }
      const r = await generateWeeklyPlanFor(svc, ownerId, now, force, gate ?? undefined);
      if (r !== "not_due") run.due++;
      if (r === "generated") run.generated++;
      else run.skipped[r]++;
    } catch (e) {
      run.errors++;
      console.error(`[weekly-plan] ${ownerId}:`, e instanceof Error ? e.message : e);
    }
  }
  if (gate) run.gated = await gate.finish({ generated: run.generated });
  return run;
}
