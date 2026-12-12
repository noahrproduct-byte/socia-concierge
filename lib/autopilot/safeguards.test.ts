import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sumCost, compareWithPrice, passAllowed, MAX_PASSES_PER_DAY, buildCostRef, discoverCostRef, measureVerdict } from "./cost";
import { capFetch, ceilingMicros, CapRefused, MEASURE_CEILING_USD, sharedBudget, measureLine } from "./measure";
import { emailOn, noticeEmail } from "./email";
import { plannedPostResults } from "./learning";
import { resultsDue, RESULTS_EVERY_MS } from "./run";
import { cleanMemory, cleanNotify } from "./types";

describe("cost of a build, from the ledger", () => {
  it("adds settled and held calls by provider and says when the figure is still an upper one", () => {
    const c = sumCost([
      { provider: "anthropic", status: "settled", reserved_micro_usd: 900_000, micro_usd: 120_000 },
      { provider: "anthropic", status: "reserved", reserved_micro_usd: 300_000, micro_usd: null },
      { provider: "assemblyai", status: "settled", reserved_micro_usd: 50_000, micro_usd: "20000" },
      { provider: "anthropic", status: "released", reserved_micro_usd: 999_000, micro_usd: null },
    ]);
    expect(c.micros).toBe(440_000);
    expect(c.pending).toBe(1);
    expect(c.byProvider[0]).toEqual({ provider: "anthropic", micros: 420_000, calls: 3 });
  });
  it("compares with the price by the existing pricing rule, never changing it", () => {
    const cheap = compareWithPrice({ micros: 10_000, byProvider: [], pending: 0, calls: 1 }, 3);
    expect(cheap.covered).toBe(true);
    const dear = compareWithPrice({ micros: 400_000, byProvider: [], pending: 0, calls: 4 }, 3);
    expect(dear.covered).toBe(false);
    expect(dear.ruleCredits).toBeGreaterThan(3);
  });
  it("names a build by the same reference as its credit spend", () => {
    expect(buildCostRef("ws:o:1")).toEqual({ kind: "autopilot_build", id: "ws:o:1" });
  });
});

describe("background limits", () => {
  it("allows a fixed number of discovery passes per brand per UTC day", () => {
    const now = new Date("2026-12-12T15:00:00Z");
    expect(passAllowed({ passes: null }, now)).toEqual({ ok: true, next: { day: "2026-12-12", n: 1 } });
    expect(passAllowed({ passes: { day: "2026-12-12", n: MAX_PASSES_PER_DAY } }, now).ok).toBe(false);
    expect(passAllowed({ passes: { day: "2026-12-11", n: 99 } }, now).ok).toBe(true);
  });
  it("keeps the counters through the memory sanitizer and drops malformed ones", () => {
    expect(cleanMemory({ passes: { day: "2026-12-12", n: 3 }, resultsAt: "2026-12-12T10:00:00.000Z" })).toMatchObject({ passes: { day: "2026-12-12", n: 3 }, resultsAt: "2026-12-12T10:00:00.000Z" });
    expect(cleanMemory({ passes: { day: "yesterday", n: 3 }, resultsAt: "nope" })).toMatchObject({ passes: null, resultsAt: null });
  });
  it("works results out again once a day", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(resultsDue({ resultsAt: null }, now)).toBe(true);
    expect(resultsDue({ resultsAt: new Date(now - RESULTS_EVERY_MS + 1000).toISOString() }, now)).toBe(false);
    expect(resultsDue({ resultsAt: new Date(now - RESULTS_EVERY_MS).toISOString() }, now)).toBe(true);
  });
});

describe("measurement ceiling", () => {
  const body = JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 1000, messages: [{ role: "user", content: "x".repeat(2000) }] });
  it("needs a ceiling, and never above the hard maximum", () => {
    expect(ceilingMicros(null)).toHaveProperty("error");
    expect(ceilingMicros("0")).toHaveProperty("error");
    expect(ceilingMicros(String(MEASURE_CEILING_USD + 1))).toHaveProperty("error");
    expect(ceilingMicros("2")).toEqual({ micros: 2_000_000 });
  });
  it("prices each AI request at its most and stops before one that could pass the ceiling", async () => {
    const inner = vi.fn(async () => new Response("{}"));
    const state = { spentMicros: 0, calls: 0, refused: null as string | null };
    const f = capFetch(inner as unknown as typeof fetch, 40_000, ["db.example.co"], state);
    await f("https://api.anthropic.com/v1/messages", { method: "POST", body });
    expect(state.calls).toBe(1);
    const first = state.spentMicros;
    expect(first).toBeGreaterThan(0);
    // Keep sending until the next one could pass the ceiling: it is refused and never sent.
    let refused = false;
    for (let i = 0; i < 50 && !refused; i++) {
      try { await f("https://api.anthropic.com/v1/messages", { method: "POST", body }); } catch (e) { refused = e instanceof CapRefused; }
    }
    expect(refused).toBe(true);
    expect(state.spentMicros).toBeLessThanOrEqual(40_000);
    expect(inner).toHaveBeenCalledTimes(state.calls);
  });
  it("refuses other paid providers and unpriced requests, lets the database through", async () => {
    const inner = vi.fn(async () => new Response("{}"));
    const state = { spentMicros: 0, calls: 0, refused: null as string | null };
    const f = capFetch(inner as unknown as typeof fetch, 1_000_000, ["db.example.co"], state);
    await expect(f("https://api.assemblyai.com/v2/transcript", { method: "POST" })).rejects.toBeInstanceOf(CapRefused);
    await expect(f("https://api.anthropic.com/v1/messages", { method: "POST" })).rejects.toBeInstanceOf(CapRefused);
    await f("https://db.example.co/rest/v1/x");
    expect(inner).toHaveBeenCalledTimes(1);
  });
});

describe("email, prepared and off", () => {
  it("is off unless switched on and configured", () => {
    expect(emailOn({})).toBe(false);
    expect(emailOn({ RESEND_API_KEY: "k", AUTOPILOT_FROM_EMAIL: "a@sociaos.com" })).toBe(false);
    expect(emailOn({ AUTOPILOT_EMAIL: "1", RESEND_API_KEY: "k" })).toBe(false);
    expect(emailOn({ AUTOPILOT_EMAIL: "1", RESEND_API_KEY: "k", AUTOPILOT_FROM_EMAIL: "a@sociaos.com" })).toBe(true);
  });
  it("writes the notice's own words, escaped, with a link into SOCIA and how to stop them", () => {
    const e = noticeEmail({ title: "Your next Reel is ready!", body: "I made <a> 12-second video", entityRef: "/studio?mode=edit&project=1" });
    expect(e.subject).toBe("Your next Reel is ready!");
    expect(e.html).toContain("&lt;a&gt;");
    expect(e.html).toContain("https://sociaos.com/studio?mode=edit&amp;project=1");
    expect(e.text).toMatch(/Turn these emails off/);
    expect(e.text).not.toMatch(/—/);
  });
  it("keeps the email preference, on by default", () => {
    expect(cleanNotify({}).email).toBe(true);
    expect(cleanNotify({ email: false }).email).toBe(false);
  });
});

describe("videos posted outside SOCIA", () => {
  const project = "p1";
  const opp = { kind: "process" as const, status: "created" as const, projectId: project, planRef: { planId: "plan1", index: 2, title: "Dough" } };
  const item = (posted: Record<string, unknown> | null) => [{}, {}, { autopilot: { project }, posted }];
  it("measures only a post the person chose from their own account on the planned post holding the draft", () => {
    const got = plannedPostResults([opp], new Map([["plan1", item({ source: "platform", platform: "instagram", mediaId: "m1", publishedAt: "2026-12-01T10:00:00Z" })]]));
    expect(got).toHaveLength(1);
    expect(got[0].d).toMatchObject({ platform: "instagram", externalPostId: "m1", publishedAt: "2026-12-01T10:00:00Z" });
  });
  it("never matches a pasted link, a mark without a post, another draft or a different idea", () => {
    expect(plannedPostResults([opp], new Map([["plan1", item({ source: "manual", url: "https://instagram.com/p/x" })]]))).toEqual([]);
    expect(plannedPostResults([opp], new Map([["plan1", item({ source: "platform", platform: "instagram" })]]))).toEqual([]);
    expect(plannedPostResults([opp], new Map([["plan1", [{}, {}, { autopilot: { project: "other" }, posted: { source: "platform", platform: "instagram", mediaId: "m1" } }]]]))).toEqual([]);
    expect(plannedPostResults([{ ...opp, status: "ready" as const }], new Map([["plan1", item({ source: "platform", platform: "instagram", mediaId: "m1" })]]))).toEqual([]);
  });
});

describe("one budget shared with every paid run", () => {
  it("counts every call id once at its latest line and allows only what is left", () => {
    const ledger = [
      { callId: "eval:1", usd: 0.4 },
      { callId: "autopilot-measure:a", usd: 0.9 },
      { callId: "autopilot-measure:a", usd: 0.3 },
    ];
    const b = sharedBudget(ledger, 2_000_000);
    expect(b.spentUsd).toBeCloseTo(0.7);
    expect(b.leftMicros).toBe(1_300_000);
    expect(b.error).toBeNull();
  });
  it("refuses to start when the ledger already uses up --max-usd", () => {
    const b = sharedBudget([{ callId: "eval:1", usd: 2 }], 2_000_000);
    expect(b.leftMicros).toBe(0);
    expect(b.error).toMatch(/Nothing was run/);
  });
  it("never allows more than the hard maximum for one build", () => {
    expect(sharedBudget([], 50_000_000).leftMicros).toBe(MEASURE_CEILING_USD * 1_000_000);
  });
  it("records the worst case before each request is sent", async () => {
    const lines: number[] = [];
    const inner = vi.fn(async () => { expect(lines.length).toBe(inner.mock.calls.length); return new Response("{}"); });
    const state = { spentMicros: 0, calls: 0, refused: null as string | null };
    const f = capFetch(inner as unknown as typeof fetch, 1_000_000, [], state, (s) => lines.push(s.spentMicros));
    await f("https://api.anthropic.com/v1/messages", { method: "POST", body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 100, messages: [] }) });
    expect(lines).toHaveLength(1);
    expect(measureLine("r1", 0.12, "usage", 3)).toMatchObject({ callId: "autopilot-measure:r1", usd: 0.12, status: "answered" });
  });
});

describe("a measurement is judged only from a complete ledger", () => {
  const c = (micros: number, calls: number, pending = 0) => ({ micros, byProvider: [], pending, calls });
  it("gives no figure and no verdict when the ledger is missing calls (never $0 covered)", () => {
    expect(measureVerdict(c(0, 0), 5, 3)).toMatchObject({ complete: false });
    expect(measureVerdict(c(50_000, 4), 5, 3)).toMatchObject({ complete: false });
    expect(measureVerdict(c(50_000, 5, 1), 5, 3)).toMatchObject({ complete: false });
    expect(measureVerdict(c(0, 0), 0, 3)).toMatchObject({ complete: false });
  });
  it("judges a complete one", () => {
    const v = measureVerdict(c(20_000, 5), 5, 3);
    expect(v.complete).toBe(true);
  });
  it("keeps discovery references apart per owner", () => {
    const at = new Date("2026-12-12T00:00:00Z");
    expect(discoverCostRef("u1", "default", at).id).not.toBe(discoverCostRef("u2", "default", at).id);
  });
});

describe("the measurement script's load order", () => {
  it("installs the cap before it imports anything else (lib/anthropic takes fetch when it loads)", () => {
    const src = readFileSync(join(__dirname, "../../scripts/autopilot/measure-build.ts"), "utf8");
    const imports = [...src.matchAll(/await import\("([^"]+)"\)/g)].map((m) => ({ path: m[1], at: m.index ?? 0 }));
    const install = src.indexOf("globalThis.fetch = capFetch(");
    expect(install).toBeGreaterThan(0);
    expect(imports[0].path).toBe("../../lib/autopilot/measure");
    for (const i of imports.slice(1)) expect(i.at).toBeGreaterThan(install);
    expect(src).not.toMatch(/^import /m);
  });
  it("starts at a ceiling of 0 until the budget is read", async () => {
    const inner = vi.fn(async () => new Response("{}"));
    const state = { spentMicros: 0, calls: 0, refused: null as string | null, maxMicros: 0 };
    const f = capFetch(inner as unknown as typeof fetch, 5_000_000, [], state);
    const body = JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 10, messages: [] });
    await expect(f("https://api.anthropic.com/v1/messages", { method: "POST", body })).rejects.toBeInstanceOf(CapRefused);
    state.maxMicros = 1_000_000;
    await f("https://api.anthropic.com/v1/messages", { method: "POST", body });
    expect(inner).toHaveBeenCalledTimes(1);
  });
});
