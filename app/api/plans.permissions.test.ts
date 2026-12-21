import { MEMBER_PLAN_REFUSAL } from "@/lib/planEditRole";
// Weekly plans are protected on the server (lib/planPermissions.ts): a Member can't start a plan for a week the
// workspace already has one for, and can't change a plan the owner or an admin made, on every route that creates
// or changes a plan. The owner and admins can.

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 60_000 });
import { PLAN_COPY } from "@/lib/planPermissions";

type Role = "owner" | "admin" | "member";
let role: Role = "member";
/** The plans this workspace has: made this week by the owner, unless a test says otherwise. */
let plans: { id: string; created_at: string; data: Record<string, unknown>; created_by: string | null }[] = [];
const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const writes: string[] = [];
/** Filming tasks on the plan (plan_tasks), read through team work when a test turns it on. */
let tasks: { plan_item_id: string; shot: number; shot_label: string | null; assignee_id: string }[] = [];
let teamOn = false;
/** What each write sent, to check what a save would store. */
const payloads: unknown[] = [];

function dbClient() {
  // plan_tasks: the hand-outs (lib/planPermissionsServer.ts plansHandedOut reads them through the service client).
  return { from: (table: string) => tableQuery(table === "plans" ? plans : table === "plan_tasks" ? tasks.map((t) => ({ ...t, plan_id: PLAN_ID })) : []), rpc: () => tableQuery([]), storage: { from: () => tableQuery([]) }, auth: { getUser: async () => ({ data: { user: { id: "viewer-1", email: "v@example.com" } } }) } };
}
function tableQuery(rows: unknown[]) {
  const one = () => rows[0] ?? null;
  const q: Record<string, unknown> = {};
  const self: Record<string, unknown> = new Proxy(q, {
    get(_t, prop) {
      if (prop === "then") return (res: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(res);
      if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve({ data: one(), error: null });
      if (prop === "update" || prop === "delete" || prop === "insert" || prop === "upsert") return (v?: unknown) => { writes.push(String(prop)); payloads.push(v); return self; };
      return () => self;
    },
  });
  return self;
}
const ctxFor = (r: Role) => ({ viewerId: "viewer-1", ownerId: "owner-1", workspace: { id: "ws-1", name: "Brand", isDefault: true }, role: r, client: dbClient(), isOwner: r === "owner" });

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => dbClient() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => dbClient() }));
vi.mock("@/lib/context", async (orig) => ({ ...(await orig<typeof import("@/lib/context")>()), resolveContext: async () => ctxFor(role) }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
// The team feature follows teamOn, as teamWorkFor does above (plansHandedOut reads it on its own).
vi.mock("@/lib/entitlements", async (orig) => {
  const real = await orig<typeof import("@/lib/entitlements")>();
  return { ...real, getEntitlements: async () => ({ plan: "pro" }) as unknown as Awaited<ReturnType<typeof real.getEntitlements>>, canUseFeature: (e: Parameters<typeof real.canUseFeature>[0], f: Parameters<typeof real.canUseFeature>[1]) => (f === "team" ? teamOn : real.canUseFeature(e, f)) };
});
vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
const startStepPlan = vi.fn(async () => ({ plan: { id: PLAN_ID, created_at: new Date().toISOString(), data: {} }, usage: null }));
const editStep = vi.fn(async () => ({ id: PLAN_ID }));
vi.mock("@/lib/planStepsServer", () => ({ startStepPlan, editStep, acceptStep: vi.fn(), retryStep: vi.fn(), rewriteStep: vi.fn(), stepPlan: vi.fn(), pickEarlierStep: vi.fn() }));
vi.mock("@/lib/weeklyPlanJob", async (orig) => ({ ...(await orig<typeof import("@/lib/weeklyPlanJob")>()), planInputsFor: async () => ({ input: {}, platform: null }) }));
vi.mock("@/lib/instagramSync", () => ({ getIgSnapshot: async () => null }));
vi.mock("@/lib/guidedCreationServer", () => ({ ownedFootage: async (_c: unknown, _o: unknown, _w: unknown, items: unknown[]) => items }));
const footageAdded = vi.fn(async () => undefined);
vi.mock("@/lib/teamWorkServer", () => ({ teamWorkFor: async () => (teamOn ? { from: (t: string) => tableQuery(t === "plan_tasks" ? tasks : []) } : null), footageAdded }));

const post = (body: unknown, method = "POST") => new Request("https://sociaos.com/x", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const ownersPlan = (createdBy: string | null = "owner-1") => [{ id: PLAN_ID, created_at: new Date().toISOString(), data: { weeklyPlan: [{ id: "item-aaaaaaaa", day: "Monday", concept: "C", hook: "H", format: "Reel", rationale: "R" }] }, created_by: createdBy }];
const edited = { id: PLAN_ID, weeklyPlan: [{ id: "item-aaaaaaaa", day: "Monday", concept: "Rewritten", hook: "H", format: "Reel", rationale: "R" }] };

beforeEach(() => {
  writes.length = 0; startStepPlan.mockClear(); editStep.mockClear(); footageAdded.mockClear();
  tasks = []; teamOn = false;
  process.env.ANTHROPIC_API_KEY = "test-key-not-real";
});

describe("starting a plan", () => {
  it("is refused for a Member when the week already has a plan, on every route that makes one", async () => {
    role = "member"; plans = ownersPlan();
    const steps = await import("./plan/steps/route");
    const r1 = await steps.POST(post({ action: "start", clientHandle: "@brand", niche: "pizza" }));
    expect(r1.status).toBe(403);
    expect((await r1.json()).error).toMatch(/already has a plan for the week of/);
    const manager = await import("./manager/plan/route");
    const r2 = await manager.POST(post({ week: null, force: true }));
    expect(r2.status).toBe(403);
    const generate = await import("./generate/route");
    const r3 = await generate.POST(post({ clientHandle: "@brand", niche: "pizza" }));
    expect(r3.status).toBe(403);
    expect(startStepPlan).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("checks the week the plan will really be saved for, not a week the browser names that the save would drop", async () => {
    role = "member"; plans = ownersPlan();
    // A Monday well outside the weeks a plan may be asked for: the plan would be saved for this week.
    const monday = (days: number) => {
      const d = new Date(Date.now() + days * 86_400_000);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      return d.toISOString().slice(0, 10);
    };
    const steps = await import("./plan/steps/route");
    for (const weekOf of [monday(-35), monday(70)]) {
      const r = await steps.POST(post({ action: "start", clientHandle: "@brand", niche: "pizza", weekOf }));
      expect(r.status).toBe(403);
    }
    const manager = await import("./manager/plan/route");
    const r2 = await manager.POST(post({ week: "next", today: monday(90), force: true }));
    expect(r2.status).toBe(403);
    expect(startStepPlan).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("is allowed for a Member when the week has none", async () => {
    role = "member"; plans = [];
    const steps = await import("./plan/steps/route");
    expect((await steps.POST(post({ action: "start", clientHandle: "@brand", niche: "pizza" }))).status).toBe(200);
    expect(startStepPlan).toHaveBeenCalledTimes(1);
  });

  it("is allowed for the owner and an admin to replace the week's plan", async () => {
    for (const r of ["owner", "admin"] as const) {
      role = r; plans = ownersPlan();
      const steps = await import("./plan/steps/route");
      expect((await steps.POST(post({ action: "start", clientHandle: "@brand", niche: "pizza" }))).status).toBe(200);
    }
    expect(startStepPlan).toHaveBeenCalledTimes(2);
  });
});

describe("changing a plan", () => {
  it("is refused for a Member on a plan the owner made, or one made before plans had a maker", async () => {
    // Combined rule (Noah, 2026-12-21): nothing on the plan is handed out, so the save is a Member's making
    // (lib/planEditRole.ts): the change to the plan itself is refused and never stored.
    role = "member";
    for (const by of ["owner-1", null]) {
      plans = ownersPlan(by);
      payloads.length = 0;
      const { PATCH } = await import("./plans/route");
      const r = await PATCH(post(edited, "PATCH"));
      expect(r.status).toBe(403);
      expect((await r.json()).error).toBe(MEMBER_PLAN_REFUSAL);
      expect(JSON.stringify(payloads)).not.toContain("Rewritten");
      const steps = await import("./plan/steps/route");
      const s = await steps.POST(post({ action: "edit", plan: PLAN_ID, day: 0, idea: { title: "Mine now" } }));
      expect(s.status).toBe(403);
    }
    expect(editStep).not.toHaveBeenCalled();
  });

  it("is allowed for a Member on a plan they made", async () => {
    role = "member"; plans = ownersPlan("viewer-1");
    const { PATCH } = await import("./plans/route");
    expect((await PATCH(post(edited, "PATCH"))).status).toBe(200);
    expect(writes).toContain("update");
  });

  it("is allowed for the owner and an admin on any plan", async () => {
    for (const r of ["owner", "admin"] as const) {
      role = r; plans = ownersPlan("viewer-2");
      const { PATCH } = await import("./plans/route");
      expect((await PATCH(post(edited, "PATCH"))).status).toBe(200);
    }
  });
});

describe("a member's footage on the owner's plan", () => {
  const CLIP = "11111111-1111-4111-8111-111111111111";
  it("saves footage on the video handed to them, and nothing else", async () => {
    role = "member"; plans = ownersPlan(); teamOn = true;
    tasks = [{ plan_item_id: "item-aaaaaaaa", shot: -1, shot_label: null, assignee_id: "viewer-1" }];
    const plansRoute = await import("./plans/route");
    const withFootage = { id: PLAN_ID, weeklyPlan: [{ ...ownersPlan()[0].data.weeklyPlan[0], footage: CLIP }] };
    const ok = await plansRoute.PATCH(post(withFootage, "PATCH"));
    expect(ok.status).toBe(200);
    expect(writes).toEqual(["update"]);
    writes.length = 0;
    const alsoEdits = { id: PLAN_ID, weeklyPlan: [{ ...edited.weeklyPlan[0], footage: CLIP }] };
    const refused = await plansRoute.PATCH(post(alsoEdits, "PATCH"));
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe(PLAN_COPY.footageOnly);
    expect(writes).toEqual([]);
  });

  it("keeps a Member's footage on every post while nothing on the plan is handed out, and refuses a plan change with it", async () => {
    // Combined rule (Noah, 2026-12-21): team work off means nothing is handed out, so D5 applies (lib/planEditRole.ts).
    role = "member"; plans = ownersPlan(); teamOn = false; payloads.length = 0;
    const plansRoute = await import("./plans/route");
    const r = await plansRoute.PATCH(post({ id: PLAN_ID, weeklyPlan: [{ ...ownersPlan()[0].data.weeklyPlan[0], footage: CLIP }] }, "PATCH"));
    expect(r.status).toBe(200);
    expect(JSON.stringify(payloads)).toContain(CLIP);
    payloads.length = 0;
    const r2 = await plansRoute.PATCH(post({ id: PLAN_ID, weeklyPlan: [{ ...ownersPlan()[0].data.weeklyPlan[0], concept: "Rewritten", footage: CLIP }] }, "PATCH"));
    expect(r2.status).toBe(403);
    expect(JSON.stringify(payloads)).not.toContain("Rewritten");
  });
  it("counts old hand-outs as none once the owner's plan has no team feature (the re-check's case)", async () => {
    role = "member"; plans = ownersPlan(); teamOn = false; payloads.length = 0;
    tasks = [{ plan_item_id: "item-other", shot: -1, shot_label: null, assignee_id: "someone-else" }];
    const plansRoute = await import("./plans/route");
    const r = await plansRoute.PATCH(post({ id: PLAN_ID, weeklyPlan: [{ ...ownersPlan()[0].data.weeklyPlan[0], footage: CLIP }] }, "PATCH"));
    expect(r.status).toBe(200);
    expect(JSON.stringify(payloads)).toContain(CLIP);
  });
  it("refuses a Member's footage on a post not handed to them once something on the plan is handed out", async () => {
    // Another post on the plan is handed out, so this post's footage is not the Member's to add. (The test database
    // ignores filters, so the hand-out reads as on this plan; the footage merge is what must refuse it.)
    role = "member"; plans = ownersPlan(); teamOn = true; payloads.length = 0;
    tasks = [{ plan_item_id: "item-other", shot: -1, shot_label: null, assignee_id: "someone-else" }];
    const plansRoute = await import("./plans/route");
    const r = await plansRoute.PATCH(post({ id: PLAN_ID, weeklyPlan: [{ ...ownersPlan()[0].data.weeklyPlan[0], footage: CLIP }] }, "PATCH"));
    expect(r.status).not.toBe(500);
    expect(JSON.stringify(payloads)).not.toContain(CLIP);
  });
});
