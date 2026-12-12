import { describe, expect, it } from "vitest";
import { cacheWriteSplit, cleanUnits, costRow, countedMicros, generationEntry, microlinkEntry, MICROLINK_USD_PER_REQUEST, periodStart, sourceFor, usageEntry, vizardEntry, vizardUnknownEntry } from "./core";
import { CLIP_MODEL_FACTOR, CLIP_SOURCE_USD_PER_MINUTE } from "@/lib/credits/config";
import { claudeMicros, hasListPrice } from "@/lib/aiSpend";

const OWNER = "11111111-2222-4333-8444-555555555555";
const WS = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("cost rows", () => {
  it("cleans what goes to the database so its checks never refuse a row", () => {
    const r = costRow({
      ownerId: "not-a-uuid", workspaceId: WS, provider: "openai" as never, feature: "  " + "f".repeat(100), model: "m\u0000odel",
      source: "robot" as never, job: "weekly-plan", micros: -40.6, units: { tokens_in: 12.3456, tokens_out: -1, estimated: true, bogus: 1 } as never,
      ref: { kind: "clip_job", id: "" }, key: "k".repeat(300), credits: -2,
    });
    expect(r).toMatchObject({
      p_user: null, p_workspace: WS, p_provider: "other", p_model: "model", p_source: "user", p_job: "weekly-plan",
      p_units: { tokens_in: 12.346, estimated: true }, p_ref_kind: null, p_ref_id: null, p_credits: null, micros: 0,
    });
    expect(r.p_feature).toHaveLength(80);
    expect(r.p_key).toHaveLength(200);
    expect(costRow({ provider: "anthropic", feature: "", source: "user", micros: 1.6 })).toMatchObject({ p_feature: "unknown", micros: 2, p_key: null });
  });

  it("keeps only known units", () => {
    expect(cleanUnits({ web_searches: 3, retried: true, price_basis: "list_price", seconds: Number.NaN } as never)).toEqual({ web_searches: 3, retried: true, price_basis: "list_price" });
    expect(cleanUnits(null)).toEqual({});
  });

  it("says who caused a call", () => {
    expect(sourceFor("niche-scan")).toBe("background");
    expect(sourceFor(null)).toBe("user");
    expect(sourceFor(null, true)).toBe("free");
    expect(sourceFor("trend-watch", true)).toBe("background");
  });

  it("counts periods in UTC, as the database does", () => {
    const at = new Date("2026-12-31T23:30:00-06:00"); // already January 1 in UTC
    expect(periodStart("month", at)).toBe("2027-01-01T00:00:00.000Z");
    expect(periodStart("day", at)).toBe("2027-01-01T00:00:00.000Z");
    expect(periodStart("month", new Date("2026-12-06T12:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
  });

  it("counts a settled cost, a pending reservation and nothing for a released one", () => {
    expect(countedMicros({ status: "settled", reserved_micro_usd: 900, micro_usd: 300 })).toBe(300);
    expect(countedMicros({ status: "reserved", reserved_micro_usd: 900, micro_usd: null })).toBe(900);
    expect(countedMicros({ status: "uncertain", reserved_micro_usd: 900, micro_usd: null })).toBe(900);
    expect(countedMicros({ status: "released", reserved_micro_usd: 900, micro_usd: 0 })).toBe(0);
    expect(countedMicros({ status: "settled", reserved_micro_usd: 900, micro_usd: null, cost_unknown: true })).toBe(900);
    expect(countedMicros({ status: "settled", reserved_micro_usd: 0, micro_usd: null, cost_unknown: true })).toBe(0);
  });
});

describe("rows from lib/aiUsage.ts", () => {
  it("turns a Claude call's props into tokens and searches, priced at list price", () => {
    const usage = { input_tokens: 2400, output_tokens: 900, cache_read_input_tokens: 100, cache_creation_input_tokens: null, server_tool_use: { web_search_requests: 3 } };
    const micros = claudeMicros("claude-opus-5-5", usage);
    const props = { feature: "competitor_research", model: "claude-opus-5-5", input_tokens: 2400, output_tokens: 900, cache_read_input_tokens: 100, cache_creation_input_tokens: null, web_search_requests: 3 };
    const e = usageEntry(OWNER, props, micros, null);
    expect(e).toMatchObject({ ownerId: OWNER, provider: "anthropic", feature: "competitor_research", model: "claude-opus-5-5", source: "user", job: null, micros });
    expect(cleanUnits(e.units)).toEqual({ tokens_in: 2400, tokens_out: 900, cache_read: 100, web_searches: 3, price_basis: "list_price" });
  });

  it("splits a cache write by lifetime the way claudeMicros prices it", () => {
    expect(cacheWriteSplit({ cache_creation_input_tokens: 3000, cache_creation: { ephemeral_1h_input_tokens: 2000 } })).toEqual({ cache_write_5m: 1000, cache_write_1h: 2000 });
    // Unaccounted tokens are 5-minute; a 1-hour figure above the total is capped.
    expect(cacheWriteSplit({ cache_creation_input_tokens: 500 })).toEqual({ cache_write_5m: 500, cache_write_1h: 0 });
    expect(cacheWriteSplit({ cache_creation_input_tokens: 500, cache_creation: { ephemeral_1h_input_tokens: 900 } })).toEqual({ cache_write_5m: 0, cache_write_1h: 500 });
    expect(cacheWriteSplit({ cache_creation_input_tokens: 0 })).toEqual({});
    expect(cacheWriteSplit(null)).toEqual({});
  });

  it("marks a model without its own list price as priced at the fallback, an estimate", () => {
    const props = { feature: "ask", model: "claude-mystery-9", input_tokens: 10, output_tokens: 10 };
    expect(hasListPrice("claude-mystery-9")).toBe(false);
    expect(hasListPrice("claude-haiku-5-5")).toBe(true);
    expect(usageEntry(OWNER, props, 5, null, hasListPrice).units).toMatchObject({ estimated: true, price_basis: "fallback_price" });
    expect(usageEntry(OWNER, { ...props, model: "claude-opus-5-5" }, 5, null, hasListPrice).units).toMatchObject({ price_basis: "list_price" });
    expect(usageEntry(OWNER, { ...props, model: "claude-opus-5-5" }, 5, null, hasListPrice).units?.estimated).toBeUndefined();
  });

  it("turns transcription, music and voice into their providers' units, and marks background work", () => {
    const t = usageEntry(null, { feature: "transcribe", purpose: "clipper", provider: "assemblyai", audio_seconds: 600 }, 35_000, "trend-watch");
    expect(t).toMatchObject({ ownerId: null, provider: "assemblyai", feature: "transcribe", source: "background", job: "trend-watch" });
    expect(cleanUnits(t.units)).toEqual({ audio_seconds: 600, purpose: "clipper", price_basis: "list_price" });
    const v = usageEntry(OWNER, { feature: "voiceover", provider: "elevenlabs", characters: 1200 }, 96_000, null);
    expect(v).toMatchObject({ provider: "elevenlabs", feature: "voiceover", model: null });
    expect(cleanUnits(v.units)).toEqual({ characters: 1200, price_basis: "list_price" });
  });
});

describe("providers outside Claude", () => {
  const gen = { id: "g1", user_id: OWNER, workspace_id: WS, kind: "text_to_video", model: "kling-3", input: { durationSec: 5, quotedUsd: 0.357 }, credits_reserved: 54, idea: null };

  it("prices a generation at the provider's quote, marked as an estimate, keyed by the job", () => {
    expect(generationEntry(gen)).toEqual({
      ownerId: OWNER, workspaceId: WS, provider: "higgsfield", feature: "ai_studio", model: "kling-3", source: "user",
      micros: 357_000, units: { seconds: 5, estimated: true, price_basis: "provider_quote" },
      ref: { kind: "generation_job", id: "g1" }, key: "generation_job:g1", credits: 54,
    });
    const drawing = generationEntry({ ...gen, kind: "text_to_image", input: { quotedUsd: 0.0032 } }, { storyboard: true });
    expect(drawing).toMatchObject({ feature: "storyboard_draw", micros: 3200, units: { images: 1, estimated: true } });
    // No quote on the job: nothing is invented, the cost is unknown (null), never 0.
    const unpriced = generationEntry({ ...gen, input: {} });
    expect(unpriced.micros).toBeNull();
    expect(unpriced.units).toEqual({ seconds: undefined, price_basis: "unknown" });
    expect(costRow(unpriced).micros).toBeNull();
  });

  it("stores a Vizard project seen without its job as unknown, keyed by the project", () => {
    expect(vizardUnknownEntry("42", "clip_v2", { ownerId: OWNER })).toMatchObject({ ownerId: OWNER, micros: null });
    expect(vizardUnknownEntry("42", "clip_v2")).toEqual({ ownerId: null, workspaceId: null, provider: "vizard", feature: "clipper", model: "clip_v2", source: "user", micros: null, units: { price_basis: "unknown" }, key: "vizard:42" });
  });

  it("prices Vizard by whole source minute with the clip_v2 factor, keyed by Vizard's project", () => {
    const price = { usdPerMinute: CLIP_SOURCE_USD_PER_MINUTE, factor: CLIP_MODEL_FACTOR };
    const job = { id: "c1", user_id: OWNER, workspace_id: null, source_minutes: 12, options: { clipModel: "clip_v2" }, credits_reserved: 113 };
    expect(vizardEntry(job, "998877", price)).toEqual({
      ownerId: OWNER, workspaceId: null, provider: "vizard", feature: "clipper", model: "clip_v2", source: "user",
      micros: Math.round(12 * 0.05 * 1.25 * 1_000_000), units: { clip_minutes: 12, estimated: true, price_basis: "socia_placeholder" },
      ref: { kind: "clip_job", id: "c1" }, key: "vizard:998877", credits: 113,
    });
    expect(vizardEntry({ ...job, options: null, source_minutes: 0.2 }, "1", price)).toMatchObject({ model: "clip_v1", micros: 50_000, units: { clip_minutes: 1 } });
  });

  it("prices a Microlink page as a share of the plan with a key, nothing on the free tier", () => {
    expect(microlinkEntry(OWNER, true)).toMatchObject({ provider: "microlink", feature: "page_capture", source: "user", micros: Math.round(MICROLINK_USD_PER_REQUEST * 1e6), units: { requests: 1, estimated: true, tier: "pro" } });
    expect(microlinkEntry(null, false, "niche-scan")).toMatchObject({ ownerId: null, micros: 0, source: "background", units: { tier: "free", price_basis: "free_tier" } });
  });
});
