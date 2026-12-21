import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ create: vi.fn(), release: vi.fn(async () => undefined), usage: vi.fn(), credits: vi.fn(async () => true), user: { id: "u1" } as { id: string } | null, eqs: [] as [string, unknown][], post: {} as Record<string, unknown>, status: "running", calendar: [] as object[], plan: null as object[] | null, onRead: null as null | ((n: number) => void), reads: 0, audit: "kept", made: null as string | null, saved: [] as { data: { weeklyPlan: { day: string }[]; audit?: string } }[] }));
const beats = ["You sip an espresso and wince", "Coarse grounds next to fine ones", "The grinder dial turned", "A slow shot running"].map((show, i) => ({ label: `S${i}`, from: i * 5, to: i * 5 + 5, show }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: m.user } }) } }) }));
vi.mock("@/lib/context", () => {
  const table = (name: string) => {
    const q = {
      select: () => q, neq: () => q, eq: (k: string, v: unknown) => { m.eqs.push([k, v]); return q; },
      update: (o: (typeof m.saved)[number]) => { m.saved.push(o); m.plan = o.data.weeklyPlan; return q; },
      // The answer is the plan as it is now; onRead then lets a test change it, as if another save landed right after.
      maybeSingle: async () => { const got = { data: { id: "p", created_at: m.made, data: { audit: m.audit, weeklyPlan: m.plan ?? [m.post] } }, error: null }; m.onRead?.(++m.reads); return got; },
      then: (done: (r: unknown) => void) => done({ data: name === "scheduled_posts" ? m.calendar : [{ id: "p" }], error: null }),
    };
    return q;
  };
  return { resolveContext: async () => ({ ownerId: "owner", workspace: null, client: { from: table } }), brandWorkspace: () => null, can: () => true };
});
vi.mock("@/lib/workspaces", () => ({ scopeToWorkspace: (q: unknown) => q }));
vi.mock("@/lib/profile", () => ({ getProfile: async () => ({ brand_name: "Test Cafe", brand_detail: { strategy: { experiments: [{ id: "e1abc", status: m.status, hypothesis: "A claim stops more", test: "t", measure: "m", dimension: "hook", versions: [{ key: "a", label: "Question", does: "" }, { key: "b", label: "Claim", does: "" }] }] } } }) }));
vi.mock("@/lib/prompt", () => ({ brandContext: () => "" }));
vi.mock("@/lib/planGuard", () => ({ requireUsage: m.usage }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: m.create } }, effortFor: () => ({}), modelFor: () => "test", AI_UNAVAILABLE_COPY: { failed: "Not available." }, aiFailure: () => "failed" }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("@/lib/growthEngine/store", () => ({ addExperimentCredits: m.credits }));
vi.mock("@/lib/planOutcomesLoad", () => ({ loadDestinationsLite: async () => [] }));
import { POST, PUT } from "./route";

const PLAN = "11111111-1111-1111-1111-111111111111";
const ask = (o: object = {}) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ planId: PLAN, itemId: "post-0001", experimentId: "e1abc", version: "a", ...o }) }));
const says = (show: string, hook = "I throw away one coffee in three.") => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ versions: [{ key: "b", title: "One in three", hook, concept: "", direction: "", editing: "", beats: [{ label: "Claim", seconds: 5, show, say: "", keep: 0 }] }] }) }] });
const GOOD = says("A full cup emptied into the sink"), SAME = says("You sip an espresso and wince");

beforeEach(() => {
  vi.clearAllMocks(); m.eqs.length = 0; m.user = { id: "u1" }; m.status = "running"; m.calendar = []; m.saved.length = 0; m.plan = null; m.onRead = null; m.reads = 0; m.audit = "kept"; m.made = null;
  m.post = { id: "post-0001", day: "Monday", hook: "Is your espresso sour?", concept: "The grind", beats };
  m.usage.mockResolvedValue({ denied: null, usage: { credits: { balance: 92, cost: 8 } }, release: m.release });
});

describe("POST /api/plan/versions", () => {
  it("returns the other versions, charges once, notes the credits on the test, and reads only the owner's plan", async () => {
    m.create.mockResolvedValueOnce(GOOD);
    const r = await ask();
    expect(r.status).toBe(200);
    expect((await r.json()).versions.map((v: { key: string }) => v.key)).toEqual(["b"]);
    expect([m.usage.mock.calls.length, m.release.mock.calls.length]).toEqual([1, 0]);
    expect(m.credits).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "e1abc" }), 8);
    expect(m.eqs).toContainEqual(["user_id", "owner"]);
  });
  it("writes a near-copy once more, with the reason, for the same price", async () => {
    m.create.mockResolvedValueOnce(SAME).mockResolvedValueOnce(GOOD);
    expect((await ask()).status).toBe(200);
    expect(m.create.mock.calls[1][0].messages[0].content).toContain("same shot");
    expect(m.usage).toHaveBeenCalledTimes(1);
  });
  it("gives the credits back when both answers are near-copies, or the writer fails", async () => {
    m.create.mockResolvedValue(SAME);
    const r = await ask();
    expect([r.status, (await r.json()).error.includes("Nothing was charged")]).toEqual([502, true]);
    expect([m.create.mock.calls.length, m.release.mock.calls.length, m.credits.mock.calls.length]).toEqual([2, 1, 0]);
    m.create.mockReset().mockRejectedValue(new Error("down"));
    expect((await ask()).status).toBe(502);
    expect(m.release).toHaveBeenCalledTimes(2);
  });
  it("spends nothing on a request it can't serve", async () => {
    const codes = [(await ask({ version: "z" })).status, (await ask({ itemId: "post-9999" })).status];
    m.post = { ...m.post, animated: true }; codes.push((await ask()).status);
    m.post = { ...m.post, animated: undefined, experiment: "e9zzz" }; codes.push((await ask()).status);
    m.status = "done"; codes.push((await ask()).status);
    m.user = null; codes.push((await ask()).status);
    expect(codes).toEqual([400, 404, 400, 409, 409, 401]);
    expect([m.usage.mock.calls.length, m.create.mock.calls.length]).toEqual([0, 0]);
  });
  it("gives the credits back when time runs out, and starts no second answer", async () => {
    vi.useFakeTimers();
    let answer = (_: unknown) => {};
    m.create.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    const asked = ask();
    await vi.advanceTimersByTimeAsync(180_000);
    const r = await asked;
    vi.useRealTimers();
    expect([r.status, m.release.mock.calls.length, m.credits.mock.calls.length]).toEqual([504, 1, 0]);
    answer(SAME);
    await new Promise((done) => setTimeout(done, 5));
    expect(m.create).toHaveBeenCalledTimes(1);
  });
  it("won't start from a post SOCIA already published, or a plan with no free day", async () => {
    m.calendar = [{ id: "s1", plan_day: "Monday", status: "published", created_at: "2026-12-20" }];
    expect((await ask()).status).toBe(409);
    m.calendar = [];
    m.plan = [m.post, ...["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => ({ day, hook: "h", concept: "c" }))];
    expect((await ask()).status).toBe(409);
    expect(m.usage).not.toHaveBeenCalled();
  });
});

describe("POST /api/plan/versions, days", () => {
  it("counts filmed Calendar posts before charging, and sends the free days with the versions", async () => {
    m.calendar = ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => ({ id: `s${i}`, plan_day: d, status: "scheduled", created_at: "2026-12-20" }));
    const r = await ask(), j = await r.json();
    expect([r.status, j.days, m.usage.mock.calls.length, m.create.mock.calls.length]).toEqual([409, [], 0, 0]);
    m.calendar = [{ id: "s9", plan_day: "Friday (animated)", status: "scheduled", created_at: "2026-12-20" }, { id: "s8", plan_day: "Tuesday", status: "scheduled", created_at: "2026-12-20" }];
    m.create.mockResolvedValueOnce(GOOD);
    expect((await (await ask()).json()).days).toEqual(["Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
  });
  it("counts the days already over before charging (the third review's case)", async () => {
    // A plan made for a week long gone: every free day is over, so nothing is written or charged.
    m.made = "2020-01-06T09:00:00Z";
    const r = await ask(), j = await r.json();
    expect([r.status, j.days, m.usage.mock.calls.length, m.create.mock.calls.length]).toEqual([409, [], 0, 0]);
  });
});

describe("POST and PUT read the days on the person's clock", () => {
  // The fourth review's case: a plan made Wednesday evening in Chicago (Thursday in UTC), opened Friday morning there.
  const chicago = { zone: "America/Chicago" };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
    m.made = "2026-12-17T02:00:00Z";
    m.plan = ["Monday", "Wednesday", "Saturday"].map((d, i) => ({ ...m.post, id: `post-000${i + 1}`, day: d }));
    m.calendar = [{ id: "s1", plan_day: "Sunday", status: "scheduled", created_at: "2026-12-17" }];
  });
  afterEach(() => vi.useRealTimers());
  it("offers only the days left in the person's own week, and refuses a day over as over", async () => {
    m.create.mockResolvedValueOnce(GOOD);
    const r = await ask(chicago), j = await r.json();
    expect([r.status, j.days]).toEqual([200, ["Friday"]]);
    const put = (days: string[], o: object = chicago) => PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ planId: PLAN, itemId: "post-0001", experimentId: "e1abc", version: "a", versions: j.versions, days, ...o }) }));
    const over = await put(["Tuesday"]);
    expect([over.status, (await over.json()).error, m.saved.length]).toEqual([409, "Tuesday is already over. Choose another day.", 0]);
    expect((await (await put(["Friday"])).json()).added).toBe(1);
  });
  it("reads a zone it doesn't know as no zone: the server's own clock, not an error", async () => {
    m.create.mockResolvedValueOnce(GOOD).mockResolvedValueOnce(GOOD);
    const unknown = await ask({ zone: "Not/AZone" }), none = await ask();
    expect([unknown.status, (await unknown.json()).days]).toEqual([none.status, (await none.json()).days]);
  });
});

describe("PUT /api/plan/versions", () => {
  const accept = async (o: object = {}) => {
    m.create.mockResolvedValueOnce(GOOD);
    const { versions } = await (await ask()).json();
    const put = (more: object = {}) => PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ planId: PLAN, itemId: "post-0001", experimentId: "e1abc", version: "a", versions, days: ["Friday"], ...o, ...more }) }));
    return put;
  };
  it("adds the versions to the stored plan once, however often it is sent, for no more credits", async () => {
    const put = await accept();
    m.plan = [m.post, { id: "post-0002", day: "Wednesday", hook: "Added elsewhere", concept: "Meanwhile" }];
    const first = await (await put()).json(), again = await (await put()).json();
    expect([first.added, again.added, m.saved.length, m.usage.mock.calls.length]).toEqual([1, 0, 1, 1]);
    expect([m.saved[0].data.weeklyPlan.map((p) => p.day), m.saved[0].data.audit]).toEqual([["Monday", "Wednesday", "Friday"], "kept"]);
    // The page is sent the post's test mark and its versions only, to add to its own copy.
    expect([first.post.version, first.items.map((p: { day: string; version: string }) => [p.day, p.version]), again.items.length]).toEqual(["a", [["Friday", "b"]], 1]);
  });
  it("a save that lands between reading and writing is kept, with the versions added on top", async () => {
    const put = await accept();
    m.reads = 0;
    // Right after PUT first reads the plan, an upload saves footage on the post and something else changes the plan's notes.
    m.onRead = (n) => { if (n === 1) { m.plan = [{ ...m.post, footage: "11111111-1111-1111-1111-111111111111" }]; m.audit = "changed meanwhile"; } };
    const j = await (await put()).json();
    // Three reads: the first, the one that saw the change, and the one that matched before writing.
    expect([j.added, m.reads, m.saved.length, m.saved[0].data.audit, m.saved[0].data.weeklyPlan.map((p) => [p.day, (p as { footage?: string }).footage ?? null])]).toEqual([1, 3, 1, "changed meanwhile", [["Monday", "11111111-1111-1111-1111-111111111111"], ["Friday", null]]]);
  });
  it("refuses a day taken meanwhile and sends the free days back, and saves nothing for someone signed out", async () => {
    const put = await accept();
    m.calendar = [{ id: "s2", plan_day: "Friday", status: "scheduled", created_at: "2026-12-20" }];
    const r = await put(), j = await r.json();
    expect([r.status, j.error, j.days, m.saved.length]).toEqual([409, "Friday already has a post. Choose another day.", ["Tuesday", "Wednesday", "Thursday", "Saturday", "Sunday"], 0]);
    // An animated Calendar post is matched by its own name and leaves the day free.
    m.calendar = [{ id: "s3", plan_day: "Friday (animated)", status: "scheduled", created_at: "2026-12-20" }];
    expect((await (await put()).json()).added).toBe(1);
    m.user = null;
    expect([(await put({ days: ["Sunday"] })).status, m.saved.length]).toEqual([401, 1]);
  });
});
