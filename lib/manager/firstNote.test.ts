// The Manager's first note: what the model writes is kept only as far as the facts hold it, and it is written once,
// into the Manager's conversation, with its job finished as done or failed. The model is faked; nothing is paid for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  reply: { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }] } as unknown,
  throws: null as Error | null,
  over: false,
  calls: 0,
  finished: [] as { id: string | null; ok: boolean; error?: string }[],
  thread: null as { id: string; messages: unknown[] } | null,
  writes: 0,
}));
vi.hoisted(() => { process.env.ANTHROPIC_API_KEY = "test"; });

vi.mock("@/lib/anthropic", () => ({
  anthropic: { messages: { create: async () => { s.calls++; if (s.throws) throw s.throws; return s.reply; } } },
  modelFor: () => "claude-sonnet-5-5",
  effortFor: () => ({}),
  aiFailureKind: () => "unavailable",
}));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("@/lib/aiSpend", () => ({ aiBudgetDenied: async () => (s.over ? new Response("over", { status: 429 }) : null) }));
vi.mock("@/lib/intel/insightStore", () => ({
  finishJob: async (_c: unknown, id: string | null, o: { ok: boolean; error?: string }) => { s.finished.push({ id, ok: o.ok, error: o.error }); },
}));
vi.mock("@/lib/strategyLoad", () => ({ readStrategy: async () => null }));
vi.mock("@/lib/manager/store", () => ({
  readState: async () => ({ niche: "Food & Restaurant", brand_name: "Salvo's Pizza", goals: null, detail: { growth: { main_goal: "followers" } } }),
}));

function client() {
  const q = (table: string) => {
    let op: "select" | "update" | "insert" = "select";
    let payload: Record<string, unknown> = {};
    const b: Record<string, unknown> = {
      select: () => b, eq: () => b, order: () => b, limit: () => b,
      update: (p: Record<string, unknown>) => ((op = "update"), (payload = p), b),
      insert: (p: Record<string, unknown>) => ((op = "insert"), (payload = p), b),
      then: (res: (v: unknown) => unknown) => {
        if (table === "plans") return Promise.resolve({ data: [{ data: { headline: "Show the oven", weeklyPlan: [{ day: "Monday", title: "The dough at 6am", format: "Reel" }] } }], error: null }).then(res);
        if (op === "select") return Promise.resolve({ data: s.thread ? [s.thread] : [], error: null }).then(res);
        s.writes++;
        s.thread = { id: "c1", messages: payload.messages as unknown[] };
        return Promise.resolve({ error: null }).then(res);
      },
    };
    return b;
  };
  return { from: q };
}

const { cleanNote, firstNoteFacts } = await import("./firstNote");
const { writeFirstNote } = await import("./firstNoteLoad");
const ctx = { viewerId: "u1", ownerId: "u1", workspace: null, role: "owner", client: client(), isOwner: true } as never;
const known = { name: "Salvo's Pizza", accounts: [{ platform: "instagram", handle: "salvoshermitage" }] };
const say = (text: string) => { s.reply = { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ text }) }] }; };

beforeEach(() => {
  Object.assign(s, { throws: null, over: false, calls: 0, finished: [], thread: null, writes: 0 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the note's words", () => {
  const facts = "# The business: Salvo's Pizza\n- Format that did best so far: Reels, with a median 105 interactions on 4 posts, against 63 on all 8";

  it("keeps sentences the facts hold, and drops a number they don't or a claim that something was done", () => {
    const out = cleanNote("Salvo's Pizza posts Reels that did best so far, a median 105 interactions. Your Reels reach 40,000 people. I've scheduled your first post.\n\nNext, we make Monday's Reel together.", facts);
    expect(out).toBe("Salvo's Pizza posts Reels that did best so far, a median 105 interactions.\n\nNext, we make Monday's Reel together.");
  });
  it("makes dashes plain and takes out exclamation marks", () => {
    expect(cleanNote("We start with the oven — your best subject so far! Then we plan the week together, one post at a time.", facts))
      .toBe("We start with the oven, your best subject so far. Then we plan the week together, one post at a time.");
  });
  it("is nothing when too little is left", () => {
    expect(cleanNote("I've saved your plan. From now on I'll post daily.", facts)).toBeNull();
  });
  it("keeps SOCIA's reading apart from what the customer said, in the facts", () => {
    const f = firstNoteFacts({ today: "2027-01-01", name: "Salvo's Pizza", niche: null, accounts: [], growth: { main_goal: "followers" }, understanding: null, strategy: null, preferences: null, plan: null });
    expect(f).toMatch(/# What they told SOCIA \(their own answers\)\n- Main goal: Gain followers/);
    expect(f).toMatch(/# SOCIA's reading of their own posts \(from your posts; measured by SOCIA, not said by them\)\nNothing measured yet\./);
    expect(f).toContain("No plan yet.");
  });
});

describe("writing the first note", () => {
  it("writes it once into the Manager's conversation as SOCIA's message, and finishes its job as done", async () => {
    say("We run Salvo's Pizza's social media together from today. Your main goal is to gain followers.\n\nFirst, we make Monday's Reel: The dough at 6am.");
    expect(await writeFirstNote(ctx, "job1", known)).toBe(true);
    expect(s.finished).toEqual([{ id: "job1", ok: true, error: undefined }]);
    const msgs = s.thread!.messages as { role: string; text: string; data?: { welcome?: boolean } }[];
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ role: "manager", data: { welcome: true } });
    expect(msgs[0].text).toContain("Monday's Reel");
    // Asked again (a retried job), the note already there is kept, not written twice.
    expect(await writeFirstNote(ctx, "job2", known)).toBe(true);
    expect(s.writes).toBe(1);
  });

  it("fails its job, never done, when the model fails or writes nothing usable", async () => {
    s.throws = new Error("overloaded");
    expect(await writeFirstNote(ctx, "job1", known)).toBe(false);
    s.throws = null;
    say("I've published your posts.");
    expect(await writeFirstNote(ctx, "job2", known)).toBe(false);
    s.reply = { stop_reason: "max_tokens", content: [{ type: "text", text: "{\"text\": \"We" }] };
    expect(await writeFirstNote(ctx, "job3", known)).toBe(false);
    expect(s.finished.map((f) => f.ok)).toEqual([false, false, false]);
    expect(s.writes).toBe(0);
  });

  it("makes no model call past the month's AI ceiling", async () => {
    s.over = true;
    expect(await writeFirstNote(ctx, "job1", known)).toBe(false);
    expect(s.calls).toBe(0);
    expect(s.finished[0]).toMatchObject({ ok: false, error: "ai_budget" });
  });
});
