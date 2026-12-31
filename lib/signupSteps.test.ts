import { describe, expect, it } from "vitest";
import type { AuthUserFact } from "./adminUsers";
import { biggestStop, parsePeriod, signupSteps, type SignupFacts } from "./signupSteps";

const now = new Date("2026-12-31T12:00:00Z");
const user = (id: string, createdAt = "2026-12-30T00:00:00Z") => ({ id, email: `${id}@example.com`, createdAt, lastSignInAt: createdAt as string | null });
const setup = (userId: string, step: string, completedAt: string | null = null, updatedAt = "2026-12-30T01:00:00Z") => ({ userId, step, completedAt, updatedAt });
const facts = (ids: string[], f: Partial<SignupFacts> = {}): SignupFacts & { users: AuthUserFact[] } => ({
  profiles: [], connected: new Set<string>(), setup: [], planned: new Set<string>(), checkout: new Set<string>(), members: new Set<string>(), ...f, users: ids.map((i) => user(i)),
});
const profile = (userId: string, plan: string, subscriptionStatus: string | null, niche: string | null = null) => ({ userId, plan, subscriptionStatus, niche });
const run = (f: ReturnType<typeof facts>, period: 7 | 30 | 90 | 0 = 30, admins: string[] = []) => signupSteps(f, period, admins, now);

describe("signupSteps", () => {
  it("counts who did each step and who stopped just before it", () => {
    const s = run(facts(["a", "b", "c", "d"], {
      connected: new Set(["b", "c", "d"]),
      setup: [setup("b", "goal"), setup("c", "plan", "2026-12-30T02:00:00Z"), setup("d", "plan", "2026-12-30T02:00:00Z")],
      planned: new Set(["d"]),
    }));
    expect(s).toMatchObject({ total: 4, connected: { n: 3, stopped: 1 }, finished: { n: 2, stopped: 1 }, planned: { n: 1, stopped: 1 } });
    expect(s.waiting).toEqual([{ step: "connect", label: "Connect", n: 1 }, { step: "goal", label: "Your goals", n: 1 }]);
  });

  it("doesn't count people who skipped connecting and carried on as stopped there", () => {
    const s = run(facts(["done", "midway"], { setup: [setup("done", "plan", "2026-12-30T02:00:00Z"), setup("midway", "goal")] }));
    expect(s.connected).toEqual({ n: 0, stopped: 0 });
    expect(s.finished).toEqual({ n: 1, stopped: 1 });
    expect(s.planned).toEqual({ n: 0, stopped: 1 });
  });

  it("counts people who leave on the last setup screens, who already have a Content Plan", () => {
    const s = run(facts(["quit", "skipped", "done"], {
      connected: new Set(["quit", "done"]),
      planned: new Set(["quit", "skipped", "done"]),
      setup: [setup("quit", "plan"), setup("skipped", "strategy"), setup("done", "plan", "2026-12-30T02:00:00Z")],
    }));
    expect(s.finished).toEqual({ n: 1, stopped: 2 });
    expect(s.planned).toEqual({ n: 3, stopped: 0 });
    expect(s.connected?.stopped).toBe(0);
    expect(biggestStop(s)).toEqual({ step: "finishing setup", stopped: 2 });
  });

  it("stops each person at most once, whatever they did", () => {
    const ids = Array.from({ length: 32 }, (_, i) => `u${i}`);
    const has = (bit: number) => new Set(ids.filter((_, i) => i & bit));
    const s = signupSteps({
      ...facts([]), users: ids.map((id, i) => ({ ...user(id), lastSignInAt: i & 1 ? now.toISOString() : null })), connected: has(2), planned: has(4),
      setup: ids.flatMap((id, i) => (i & 8 ? [setup(id, "plan", "2026-12-30T02:00:00Z")] : i & 16 ? [setup(id, "goal")] : [])),
    }, 30, [], now);
    const stopped = [s.signedIn, s.connected, s.finished, s.planned].reduce((n, c) => n + (c?.stopped ?? 0), 0);
    expect(stopped).toBe(ids.filter((_, i) => !(i & 8 && i & 4)).length);
  });

  it("shows a person who skipped connecting and carried on as further than signing in", () => {
    expect(run(facts(["a"], { setup: [setup("a", "goal")] })).people[0].got).toBe("Started setup");
  });

  it("counts people who never signed in apart from the Connect screen", () => {
    const s = run({ ...facts([]), users: [{ ...user("a"), lastSignInAt: null }, user("b")] });
    expect(s.signedIn).toEqual({ n: 1, stopped: 1 });
    expect(s.connected).toEqual({ n: 0, stopped: 1 });
    expect(s.waiting).toEqual([{ step: "connect", label: "Connect", n: 1 }]);
    expect(s.people.map((p) => p.got).sort()).toEqual(["Never signed in", "Signed in"]);
  });

  it("counts checkout apart from setup, and paid as live subscriptions only", () => {
    const s = run(facts(["pays", "trial", "left", "cancelled"], {
      checkout: new Set(["pays", "trial", "left", "cancelled"]),
      profiles: [profile("pays", "pro", "active"), profile("trial", " Growth ", "trialing"), profile("left", "free", null), profile("cancelled", "pro", "canceled")],
    }));
    expect(s.checkout?.n).toBe(4);
    expect(s.paid).toEqual({ n: 2, stopped: 2 });
    expect(s.trials).toBe(1);
    expect(s.finished?.n).toBe(0);
  });

  it("treats an account from before progress was saved as finished when it has a niche", () => {
    expect(run(facts(["old"], { profiles: [profile("old", "free", null, "Barber")] })).finished?.n).toBe(1);
  });

  it("uses the latest brand's step, and any finished brand counts", () => {
    const s = run(facts(["a", "b"], { setup: [setup("a", "connect"), setup("a", "routine", null, "2026-12-30T05:00:00Z"), setup("b", "goal"), setup("b", "plan", "2026-12-30T02:00:00Z")] }));
    expect(s.finished?.n).toBe(1);
    expect(s.waiting).toEqual([{ step: "routine", label: "Your routine", n: 1 }]);
  });

  it("leaves out admins and people who only joined a brand, but keeps members with their own", () => {
    const s = run(facts(["admin", "joined", "own", "x"], { members: new Set(["joined", "own"]), connected: new Set(["own"]) }), 30, ["admin@example.com"]);
    expect(s).toMatchObject({ total: 2, leftOut: 2 });
    expect(s.people.map((p) => p.id).sort()).toEqual(["own", "x"]);
  });

  it("keeps a member who pays, opened checkout or has a plan of their own", () => {
    const s = run(facts(["pays", "plans", "looked", "joined"], { members: new Set(["pays", "plans", "looked", "joined"]), checkout: new Set(["looked"]), planned: new Set(["plans"]), profiles: [profile("pays", "pro", "active")] }));
    expect(s).toMatchObject({ total: 3, leftOut: 1 });
  });

  it("counts members, and says so, when a read failed", () => {
    for (const lost of ["members", "setup", "connected", "planned", "checkout", "profiles"] as const) {
      const s = run(facts(["joined", "own"], { members: new Set(["joined", "own"]), setup: [setup("own", "goal")], [lost]: null }));
      expect(s, lost).toMatchObject({ total: 2, leftOut: 0, joinedKnown: false });
    }
  });

  it("keeps to the period", () => {
    const f = { ...facts([]), users: [user("new"), user("old", "2026-10-01T00:00:00Z")] };
    expect(run(f, 7).total).toBe(1);
    expect(run(f, 0).total).toBe(2);
  });

  it("says a step wasn't read instead of zero", () => {
    const s = run(facts(["a"], { connected: null }));
    expect(s.connected).toBeNull();
    expect(s.finished).toEqual({ n: 0, stopped: null });
    expect(s.people[0].got).toBeNull();
    expect(biggestStop(s)).toBeNull();
  });
});

describe("biggestStop", () => {
  it("names the step that loses the most, and nothing on a tie", () => {
    expect(biggestStop(run(facts(["a", "b"])))).toEqual({ step: "connecting an account", stopped: 2 });
    expect(biggestStop(run(facts(["a", "b"], { connected: new Set(["b"]) })))).toBeNull();
  });
});

it("parsePeriod falls back to 30 days", () => {
  expect([parsePeriod("7"), parsePeriod("0"), parsePeriod("x"), parsePeriod(undefined)]).toEqual([7, 0, 30, 30]);
});
