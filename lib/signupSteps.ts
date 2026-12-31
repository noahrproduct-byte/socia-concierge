// The admin sign-ups page (app/(app)/admin/signups): how far each new account
// got, and where people stop. Pure: the reads are in lib/signupStepsLoad.ts
// (server only, service role).
//
// Getting started and paying are counted apart because they are not one line:
// the last setup step offers the paid plans, so a person can open checkout
// before setup is finished. "Stopped here" is counted person by person (did
// the step before, not this one), so it is never a subtraction of two totals.
import { isLiveSubscription, type AuthUserFact, type ProfileFact } from "./adminUsers";
import { STEPS, STEP_LABEL, resumeStep, type Step } from "./onboarding";

export type SetupFact = { userId: string; step: string; completedAt: string | null; updatedAt: string };

/** Every read is null when it failed, so its step says so instead of showing zero. */
export type SignupFacts = {
  users: AuthUserFact[] | null;
  profiles: (ProfileFact & { niche: string | null })[] | null;
  /** Accounts that have a social account connected now. */
  connected: Set<string> | null;
  setup: SetupFact[] | null;
  /** Accounts that have, or were once given, a Content Plan. */
  planned: Set<string> | null;
  /** Accounts that opened checkout for a plan (credit top-ups left out). */
  checkout: Set<string> | null;
  /** Accounts that joined someone else's brand. */
  members: Set<string> | null;
};

export type Count = { n: number; /** Did the step before, but not this one. */ stopped: number | null } | null;
export type PersonRow = { id: string; email: string | null; createdAt: string; got: string | null };

export type SignupSteps = {
  total: number;
  /** Left out: SOCIA's own admins, and people who only joined someone else's brand. */
  leftOut: number;
  connected: Count;
  finished: Count;
  planned: Count;
  checkout: Count;
  paid: Count;
  trials: number | null;
  /** Of the accounts that have not finished setup, the step each would come back to. */
  waiting: { step: Step; label: string; n: number }[] | null;
  people: PersonRow[];
};

export const PERIODS = [7, 30, 90, 0] as const;
export type Period = (typeof PERIODS)[number];
export const periodLabel = (p: Period) => (p === 0 ? "All time" : `Last ${p} days`);
export const parsePeriod = (v: unknown): Period => PERIODS.find((p) => String(p) === v) ?? 30;

const DAY = 24 * 60 * 60 * 1000;

export function signupSteps(f: SignupFacts & { users: AuthUserFact[] }, period: Period, admins: string[], now: Date): SignupSteps {
  const setupBy = new Map<string, SetupFact[]>();
  for (const s of f.setup ?? []) setupBy.set(s.userId, [...(setupBy.get(s.userId) ?? []), s]);
  const profileBy = new Map((f.profiles ?? []).map((p) => [p.userId, p]));

  const recent = f.users.filter((u) => {
    const age = now.getTime() - Date.parse(u.createdAt);
    return Number.isFinite(age) && (period === 0 || age < period * DAY);
  });
  const people = recent
    .filter((u) => {
      if (admins.includes(u.email?.trim().toLowerCase() ?? "")) return false;
      return !(f.members?.has(u.id) && !setupBy.has(u.id) && !f.connected?.has(u.id));
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const done = {
    connected: f.connected && ((id: string) => f.connected!.has(id)),
    // An account with no saved progress finished the setup that came before progress was kept if it has a niche (needsOnboarding).
    finished: f.setup && f.profiles && ((id: string) => {
      const rows = setupBy.get(id);
      return rows ? rows.some((r) => r.completedAt != null) : Boolean(profileBy.get(id)?.niche);
    }),
    planned: f.planned && ((id: string) => f.planned!.has(id)),
    checkout: f.checkout && ((id: string) => f.checkout!.has(id)),
    paid: f.profiles && ((id: string) => {
      const p = profileBy.get(id);
      const plan = p?.plan?.trim().toLowerCase();
      return Boolean(plan && plan !== "free" && isLiveSubscription(p?.subscriptionStatus));
    }),
  };
  type Did = ((id: string) => boolean) | null;
  const count = (did: Did, before: Did): Count =>
    did && { n: people.filter((u) => did(u.id)).length, stopped: before && people.filter((u) => before(u.id) && !did(u.id)).length };

  const { finished, paid } = done;
  const steps = new Map<Step, number>();
  if (finished) {
    for (const u of people) {
      if (finished(u.id)) continue;
      const latest = [...(setupBy.get(u.id) ?? [])].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
      const step = resumeStep(latest ? { step: latest.step, answers: null, completed_at: null } : null);
      steps.set(step, (steps.get(step) ?? 0) + 1);
    }
  }

  const allRead = Object.values(done).every(Boolean);
  const got = (id: string): string | null =>
    !allRead ? null
    : done.paid!(id) ? "Has a paid plan"
    : done.checkout!(id) ? "Opened checkout"
    : done.planned!(id) ? "Got a Content Plan"
    : done.finished!(id) ? "Finished setup"
    : done.connected!(id) ? "Connected an account"
    : "Signed up only";

  return {
    total: people.length,
    leftOut: recent.length - people.length,
    connected: count(done.connected, () => true),
    finished: count(done.finished, done.connected),
    planned: count(done.planned, done.finished),
    checkout: count(done.checkout, null),
    paid: count(done.paid, done.checkout),
    trials: paid && people.filter((u) => paid(u.id) && profileBy.get(u.id)?.subscriptionStatus === "trialing").length,
    waiting: finished && STEPS.map((step) => ({ step, label: STEP_LABEL[step], n: steps.get(step) ?? 0 })).filter((s) => s.n > 0),
    people: people.map((u) => ({ id: u.id, email: u.email, createdAt: u.createdAt, got: got(u.id) })),
  };
}

/** The getting-started step that loses the most people. Null when a step couldn't be read, nobody stopped, or two tie. */
export function biggestStop(s: SignupSteps): { step: string; stopped: number } | null {
  const all = [
    { step: "connecting an account", c: s.connected },
    { step: "finishing setup", c: s.finished },
    { step: "getting a Content Plan", c: s.planned },
  ];
  if (all.some((x) => x.c?.stopped == null)) return null;
  const [a, b] = all.map((x) => ({ step: x.step, stopped: x.c!.stopped! })).sort((x, y) => y.stopped - x.stopped);
  return a.stopped > 0 && a.stopped > b.stopped ? a : null;
}
