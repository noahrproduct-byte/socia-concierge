// A trial's 450 credits and $3 AI limit are for what is used from the moment it starts (Noah, 2026-12-31), not for
// what the account used on Free earlier in the month. Trials on the old terms stay as they were.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTables, type Tables } from "./tables.fake";
import type { Entitlements } from "./entitlements";

let db = fakeTables({});
vi.mock("./supabase/service", () => ({ createServiceClient: () => db.svc }));
const { spendState, spentBeforeTrial, usageRowMicros } = await import("./aiSpend");
const { creditBalance } = await import("./credits/ledger");
const { trialStart } = await import("./trial");

const NOW = new Date("2027-02-12T12:00:00.000Z");
const START = "2027-02-11T12:00:00.000Z";
const END = "2027-02-14T12:00:00.000Z";
const ent = (x: Partial<Entitlements> = {}) => ({ userId: "u1", plan: "growth", priceCents: 3500, trial: true, trialEnd: END, oldTrial: false, ...x }) as Entitlements;
const use = (created_at: string, usd: number, user_id = "u1") => ({ id: created_at, user_id, name: "ai_usage", created_at, props: { feature: "content_plan", micros: usd * 1e6 } });
const month = (usd: number) => [{ user_id: "u1", month: "2027-02-01", micro_usd: usd * 1e6 }];
const set = (t: Tables, x: Parameters<typeof fakeTables>[1] = {}) => { db = fakeTables(t, x); };

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the trial's $3 of AI", () => {
  it("leaves out what onboarding cost before the trial, and counts everything from its first moment", async () => {
    set({ ai_spend: month(4), product_events: [use("2027-02-11T11:00:00.000Z", 1.5), use("2027-02-11T11:59:59.999Z", 0.5), use(START, 1), use("2027-02-12T09:00:00.000Z", 1), use("2027-02-01T10:00:00.000Z", 9, "someone-else")] });
    expect(await spendState("u1", ent(), NOW)).toEqual({ spentUsd: 2, capUsd: 3, over: false });
  });
  it("still stops at $3 used in the trial", async () => {
    set({ ai_spend: month(5), product_events: [use("2027-02-11T11:00:00.000Z", 2), use(START, 3)] });
    expect(await spendState("u1", ent(), NOW)).toEqual({ spentUsd: 3, capUsd: 3, over: true });
  });
  it("counts the whole month, as before, for a trial on the old terms and for everyone not in a trial", async () => {
    const events = [use("2027-02-11T11:00:00.000Z", 5)];
    set({ ai_spend: month(7), product_events: events });
    expect(await spendState("u1", ent({ oldTrial: true }), NOW)).toEqual({ spentUsd: 7, capUsd: 7, over: true });
    expect((await spendState("u1", ent({ trial: false, trialEnd: null }), NOW))?.spentUsd).toBe(7);
  });
  it("has nothing to leave out in the month after the trial's start", async () => {
    vi.setSystemTime(new Date("2027-03-01T10:00:00.000Z"));
    set({ ai_spend: [{ user_id: "u1", month: "2027-03-01", micro_usd: 1e6 }], product_events: [use("2027-02-27T11:00:00.000Z", 2)] });
    expect((await spendState("u1", ent({ trialEnd: "2027-03-03T12:00:00.000Z" }), new Date()))?.spentUsd).toBe(1);
  });
  it("reads every row of a busy month, not only the first thousand", async () => {
    set({ product_events: Array.from({ length: 2300 }, (_, i) => ({ ...use("2027-02-05T10:00:00.000Z", 0.001), id: i })) });
    expect(await spentBeforeTrial(db.svc, "u1", ent(), NOW)).toBe(2_300_000);
  });
  it("is unknown, never a refusal, when what came before can't be read", async () => {
    set({ ai_spend: month(4) }, { down: ["product_events"] });
    expect(await spendState("u1", ent(), NOW)).toBeNull();
  });
  it("prices a row from before the figure was kept on it from its own usage", () => {
    expect(usageRowMicros({ feature: "caption", model: "claude-sonnet-5-5", input_tokens: 1000, output_tokens: 1000 })).toBe(12_000);
    expect(usageRowMicros({ feature: "transcribe", provider: "assemblyai", audio_seconds: 3600 })).toBe(210_000);
    expect(usageRowMicros({ feature: "music_track", provider: "elevenlabs", audio_seconds: 60 })).toBe(150_000);
    expect(usageRowMicros({ feature: "voiceover", provider: "elevenlabs", characters: 1000 })).toBe(80_000);
    // A Clipper job's or a storyboard's row is a count, not a cost in the month's total.
    expect(usageRowMicros({ feature: "clipper_job", minutes: 30, credits: 90 })).toBe(0);
  });
});

describe("the trial's 450 credits", () => {
  const row = (created_at: string, kind: string, amount: number) => ({ user_id: "u1", kind, amount, created_at, month: "2027-02-01" });
  const free = (used: number) => [row("2027-02-03T10:00:00.000Z", "grant", 300), ...(used ? [row("2027-02-04T10:00:00.000Z", "spend", -used)] : [])];
  it("are there from its first moment, whatever was used on Free earlier in the month", async () => {
    for (const used of [0, 120, 300]) {
      set({ credit_ledger: free(used) });
      expect(await creditBalance("u1", ent(), NOW)).toBe(450);
      // Reading it again adds nothing.
      expect(await creditBalance("u1", ent(), NOW)).toBe(450);
    }
  });
  it("are there for someone whose first credits these are, and go down as the trial uses them", async () => {
    set({ credit_ledger: [] });
    expect(await creditBalance("u1", ent(), NOW)).toBe(450);
    set({ credit_ledger: [...free(300), row("2027-02-12T09:00:00.000Z", "spend", -100)] });
    expect(await creditBalance("u1", ent(), NOW)).toBe(350);
  });
  it("don't count work that failed and was given back, or credits bought", async () => {
    set({ credit_ledger: [...free(200), row("2027-02-04T11:00:00.000Z", "refund", 200)] });
    expect(await creditBalance("u1", ent(), NOW)).toBe(450);
    set({ credit_ledger: [...free(0), row("2027-02-04T09:00:00.000Z", "topup", 2000), row("2027-02-04T11:00:00.000Z", "spend", -1000)] });
    expect(await creditBalance("u1", ent(), NOW)).toBe(1300 + 450);
  });
  it("don't raise what the month gives once the first payment is made: 3,300 in all, as for anyone", async () => {
    set({ credit_ledger: free(300) });
    await creditBalance("u1", ent(), NOW);
    await creditBalance("u1", ent({ trial: false, trialEnd: null }), NOW);
    expect(db.tables.credit_ledger.filter((r) => r.kind === "grant").reduce((n, r) => n + Number(r.amount), 0)).toBe(3300);
  });
  it("are the old terms' 800, filled up as before, for a trial that started under them", async () => {
    set({ credit_ledger: free(300) });
    expect(await creditBalance("u1", ent({ oldTrial: true }), NOW)).toBe(500);
  });
  it("are the smaller amount for now when the ledger's past can't be read, never a failure", async () => {
    set({ credit_ledger: free(300) }, { down: ["credit_ledger"] });
    expect(await creditBalance("u1", ent(), NOW)).toBe(150);
  });
});

describe("when a trial started", () => {
  it("is three days before its end, on today's terms only", () => {
    expect(trialStart(ent())?.toISOString()).toBe(START);
    for (const x of [{ oldTrial: true }, { trial: false }, { trialEnd: null }]) expect(trialStart(ent(x))).toBeNull();
  });
});
