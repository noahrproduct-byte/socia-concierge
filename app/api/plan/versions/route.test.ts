import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ create: vi.fn(), release: vi.fn(async () => undefined), usage: vi.fn(), credits: vi.fn(async () => true), user: { id: "u1" } as { id: string } | null, eqs: [] as [string, unknown][], post: {} as Record<string, unknown>, status: "running" }));
const beats = ["You sip an espresso and wince", "Coarse grounds next to fine ones", "The grinder dial turned", "A slow shot running"].map((show, i) => ({ label: `S${i}`, from: i * 5, to: i * 5 + 5, show }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: m.user } }) } }) }));
vi.mock("@/lib/context", () => {
  const q = { select: () => q, eq: (k: string, v: unknown) => { m.eqs.push([k, v]); return q; }, maybeSingle: async () => ({ data: { id: "p", data: { weeklyPlan: [m.post] } }, error: null }) };
  return { resolveContext: async () => ({ ownerId: "owner", workspace: null, client: { from: () => q } }), brandWorkspace: () => null };
});
vi.mock("@/lib/workspaces", () => ({ scopeToWorkspace: (q: unknown) => q }));
vi.mock("@/lib/profile", () => ({ getProfile: async () => ({ brand_name: "Test Cafe", brand_detail: { strategy: { experiments: [{ id: "e1abc", status: m.status, hypothesis: "A claim stops more", test: "t", measure: "m", dimension: "hook", versions: [{ key: "a", label: "Question", does: "" }, { key: "b", label: "Claim", does: "" }] }] } } }) }));
vi.mock("@/lib/prompt", () => ({ brandContext: () => "" }));
vi.mock("@/lib/planGuard", () => ({ requireUsage: m.usage }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: m.create } }, effortFor: () => ({}), modelFor: () => "test", AI_UNAVAILABLE_COPY: { failed: "Not available." }, aiFailure: () => "failed" }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("@/lib/growthEngine/store", () => ({ addExperimentCredits: m.credits }));
import { POST } from "./route";

const PLAN = "11111111-1111-1111-1111-111111111111";
const ask = (o: object = {}) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ planId: PLAN, itemId: "post-0001", experimentId: "e1abc", version: "a", ...o }) }));
const says = (show: string, hook = "I throw away one coffee in three.") => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ versions: [{ key: "b", title: "One in three", hook, concept: "", direction: "", editing: "", beats: [{ label: "Claim", seconds: 5, show, say: "", keep: 0 }] }] }) }] });
const GOOD = says("A full cup emptied into the sink"), SAME = says("You sip an espresso and wince");

beforeEach(() => {
  vi.clearAllMocks(); m.eqs.length = 0; m.user = { id: "u1" }; m.status = "running";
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
});
