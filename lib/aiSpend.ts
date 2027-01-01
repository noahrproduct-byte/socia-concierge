// What each account's AI costs SOCIA this month, and the ceiling its plan
// sets (lib/plans.ts aiSpendCapUsd). Every Claude response, transcription
// and music track adds its price (supabase/ai-spend.sql); before an AI
// action starts, the account's month so far is checked against its plan's
// ceiling. Past it, AI features pause until the 1st of next month, so no
// account can cost more than its plan brings in, whatever the meters allow.
//
// Prices are the list prices SOCIA pays (per million tokens; transcription
// per audio hour; music per minute). Before ai-spend.sql has run nothing is
// counted and nothing is paused (logged once per process).
//
// Server only.

import { NextResponse } from "next/server";
import { createServiceClient } from "./supabase/service";
import { getEntitlements, type Entitlements } from "./entitlements";
import { PLANS, formatPrice, nextPlan, pricingHref } from "./plans";
import { bonusCapUsd } from "./referrals/core";
import { BOOST_CAP_USD } from "./retention/core";
import { PERK_CAP_USD } from "./perks/core";
import { trialCapUsd, trialStart } from "./trial";
import { CREDIT_USD, MARGIN, MONTHLY_CREDITS, planCredits } from "./credits/config";

/** USD per million input / output tokens, by model family. */
const TOKEN_PRICES: { match: RegExp; input: number; output: number }[] = [
  // OpenAI's models, for the tasks SOCIA_MODEL_OVERRIDES moves there (lib/ai/openaiBridge.ts). The prices the
  // stage 2 benchmark's ledger used (2026-12-21). A cached read is priced at 0.1x here, above OpenAI's own rate.
  { match: /^gpt-[\d.]+-astra/i, input: 8, output: 40 },
  { match: /^gpt-[\d.]+-sol/i, input: 2, output: 10 },
  { match: /^gpt-[\d.]+-terra/i, input: 1, output: 5 },
  { match: /^gpt-[\d.]+-luna/i, input: 0.1, output: 0.5 },
  { match: /opus/i, input: 4, output: 20 },
  { match: /sonnet/i, input: 2, output: 10 },
  { match: /haiku/i, input: 0.1, output: 0.5 },
];
/** An unknown model is priced like the most expensive one, never as free. */
const FALLBACK = { input: 4, output: 20 };
/**
 * Claude Haiku 5.5 past 100,000 prompt tokens (input plus cache reads and writes, all read from the usage): this
 * price for the whole request, the way long-context prices apply. Below it, the haiku row above.
 */
const HAIKU_55 = /haiku-5-5/i;
export const HAIKU_55_LONG_FROM = 100_000;
const HAIKU_55_LONG = { input: 0.5, output: 2.5 };

/**
 * A model's list price in USD per million tokens: the usual card, and the long-prompt card with the prompt size
 * it starts after, for a model that has one (Haiku 5.5). The same table claudeMicros prices from. Pure.
 */
export function listPrice(model: string | null | undefined): { input: number; output: number; long?: { input: number; output: number; fromTokens: number } } {
  const p = TOKEN_PRICES.find((x) => x.match.test(model ?? "")) ?? FALLBACK;
  return { input: p.input, output: p.output, ...(HAIKU_55.test(model ?? "") ? { long: { ...HAIKU_55_LONG, fromTokens: HAIKU_55_LONG_FROM } } : {}) };
}
/**
 * Whether a model has its own row in TOKEN_PRICES (false = listPrice and claudeMicros price it at FALLBACK, an
 * estimate; listPrice alone can't say so, since it hands back FALLBACK's numbers like any other card). Pure.
 */
export const hasListPrice = (model: string | null | undefined): boolean => TOKEN_PRICES.some((x) => x.match.test(model ?? ""));
const WEB_SEARCH_USD = 0.01;
export const TRANSCRIBE_USD_PER_HOUR = 0.21;
export const MUSIC_USD_PER_MINUTE = 0.15;
/** ElevenLabs text to speech, per 1,000 characters (Multilingual v2 and v3; elevenlabs.io/pricing/api, 2026-11-11). */
export const VOICE_USD_PER_1K_CHARS = 0.08;

type Usage = {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  /** How a cache write splits by lifetime, when the API reports it. */
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

/**
 * Cache prices as a multiple of the input price: a read, a 5-minute write and a 1-hour write. A read costs 0.05x
 * on Claude Opus 5.5 and Sonnet 5.5 ($0.20 and $0.10 per million tokens) and 0.1x on every other model.
 */
export const CACHE_READ_X = 0.1;
export const CACHE_READ_55_X = 0.05;
const READ_55 = /claude-(opus|sonnet)-5-5/i;
export const CACHE_WRITE_5M_X = 1.25;
export const CACHE_WRITE_1H_X = 2;
/** What a cache read costs on `model`, as a multiple of its input price. Pure. */
export const cacheReadX = (model: string | null | undefined): number => (READ_55.test(model ?? "") ? CACHE_READ_55_X : CACHE_READ_X);

/** One Claude response's cost in millionths of a dollar. Pure. */
export function claudeMicros(model: string | null | undefined, usage: Usage | null | undefined): number {
  if (!usage) return 0;
  const n = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? v : 0);
  const prompt = n(usage.input_tokens) + n(usage.cache_read_input_tokens) + n(usage.cache_creation_input_tokens);
  const card = listPrice(model);
  const p = card.long && prompt > card.long.fromTokens ? card.long : card;
  // A cache write costs 1.25x on the 5-minute lifetime and 2x on the 1-hour one (lib/planStepsServer.ts uses
  // the hour). The split comes from usage.cache_creation; tokens it doesn't account for are priced as 5-minute.
  const written = n(usage.cache_creation_input_tokens);
  const hour = Math.min(written, n(usage.cache_creation?.ephemeral_1h_input_tokens));
  // Per million tokens, so a token costs `price` micro-dollars.
  const usd =
    n(usage.input_tokens) * p.input +
    n(usage.cache_read_input_tokens) * p.input * cacheReadX(model) +
    (written - hour) * p.input * CACHE_WRITE_5M_X +
    hour * p.input * CACHE_WRITE_1H_X +
    n(usage.output_tokens) * p.output +
    n(usage.server_tool_use?.web_search_requests) * WEB_SEARCH_USD * 1_000_000;
  return Math.round(usd);
}

export const transcriptionMicros = (seconds: number) => Math.round(Math.max(0, seconds) / 3600 * TRANSCRIBE_USD_PER_HOUR * 1_000_000);
export const musicMicros = (seconds: number) => Math.round(Math.max(0, seconds) / 60 * MUSIC_USD_PER_MINUTE * 1_000_000);
export const voiceMicros = (chars: number) => Math.round(Math.max(0, chars) / 1000 * VOICE_USD_PER_1K_CHARS * 1_000_000);

/** The first day of `now`'s month (UTC), as the counter's key. */
export const monthKey = (now = new Date()) => `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
/** The 1st of next month (UTC): when a paused account's AI comes back. */
export const nextMonthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

let warned = false;
const missing = (e: { message?: string; code?: string } | null | undefined) => Boolean(e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST202" || /ai_spend|does not exist|Could not find/i.test(e.message ?? "")));

/** Add a call's cost to the owner's month. Never throws, never blocks the request it describes. */
export async function addSpend(ownerId: string | null | undefined, micros: number, now = new Date()): Promise<void> {
  if (!ownerId || !(micros > 0)) return;
  const svc = createServiceClient();
  if (!svc) return;
  try {
    const { error } = await svc.rpc("socia_ai_spend_add", { p_user: ownerId, p_month: monthKey(now), p_micros: Math.round(micros) });
    if (error && !warned) { warned = true; console.error("[ai-spend] not recorded:", error.message); }
  } catch (e) {
    if (!warned) { warned = true; console.error("[ai-spend] not recorded:", (e as Error)?.message ?? e); }
  }
}

/** What one "ai_usage" row (lib/aiUsage.ts) added to the month: the figure kept on it, or for a row from before that was kept, its usage priced again. Pure. */
export function usageRowMicros(props: Record<string, unknown> | null | undefined): number {
  const n = (k: string) => (typeof props?.[k] === "number" ? (props[k] as number) : 0);
  if (typeof props?.micros === "number") return props.micros;
  if (props?.provider === "assemblyai") return transcriptionMicros(n("audio_seconds"));
  if (props?.provider === "elevenlabs") return n("characters") ? voiceMicros(n("characters")) : musicMicros(n("audio_seconds"));
  if (typeof props?.model !== "string") return 0;
  return claudeMicros(props.model, {
    input_tokens: n("input_tokens"), output_tokens: n("output_tokens"),
    cache_read_input_tokens: n("cache_read_input_tokens"), cache_creation_input_tokens: n("cache_creation_input_tokens"),
    server_tool_use: { web_search_requests: n("web_search_requests") },
  });
}

const ROWS = 1000;
/**
 * For an account in a trial on today's terms: this month's AI cost recorded before the trial started, in
 * millionths of a dollar. It doesn't count toward the trial's limit (Noah, 2026-12-31). 0 for everyone else, and
 * once the month is a later one than the trial's start. Throws when it can't be read.
 */
export async function spentBeforeTrial(svc: NonNullable<ReturnType<typeof createServiceClient>>, ownerId: string, ent: Pick<Entitlements, "trial" | "oldTrial" | "trialEnd">, now = new Date()): Promise<number> {
  const start = trialStart(ent);
  const month = `${monthKey(now)}T00:00:00.000Z`;
  if (!start || start.toISOString() <= month) return 0;
  let micros = 0;
  for (let from = 0; ; from += ROWS) {
    const { data, error } = await svc.from("product_events").select("props").eq("user_id", ownerId).eq("name", "ai_usage")
      .gte("created_at", month).lt("created_at", start.toISOString()).order("id", { ascending: true }).range(from, from + ROWS - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { props: Record<string, unknown> | null }[];
    micros += rows.reduce((s, r) => s + usageRowMicros(r.props), 0);
    if (rows.length < ROWS) return micros;
  }
}

export type SpendState = { spentUsd: number; capUsd: number; over: boolean };

/**
 * Room added to the ceiling for the extra credits a full-price subscriber gets
 * (lib/credits/config.ts FULL_PRICE_CREDITS): what they cost SOCIA, plus the
 * same quarter of headroom the plan ceilings have. 0 for everyone else.
 */
export function fullPriceCapUsd(ent: Pick<Entitlements, "plan" | "priceCents">): number {
  const extra = planCredits(ent.plan, ent.priceCents) - MONTHLY_CREDITS[ent.plan];
  return extra > 0 ? Math.round(((extra * CREDIT_USD) / MARGIN) * 1.25 * 100) / 100 : 0;
}

/**
 * The month's AI ceiling in dollars for an account: the plan's, plus the room for invitations, a stay boost,
 * a perk and full-price credits. The same figure the cost guard holds user work to (lib/costLedger/guard.ts). Pure.
 */
export function capUsdFor(ent: Entitlements): number {
  // A free trial gets its own ceiling in place of the plan's until its first payment (lib/trial.ts).
  const plan = PLANS[ent.plan]?.aiSpendCapUsd ?? 0;
  return (ent.trial ? Math.min(trialCapUsd(ent.oldTrial), plan) : plan) + bonusCapUsd(ent.invites ?? 0) + (ent.boost ? BOOST_CAP_USD : 0) + (ent.perk ? PERK_CAP_USD : 0) + fullPriceCapUsd(ent);
}

/** This month's AI cost against the plan's ceiling (in a trial, the cost since it started); null when it can't be read (before ai-spend.sql). */
export async function spendState(ownerId: string, ent: Entitlements, now = new Date()): Promise<SpendState | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  // The plan's ceiling, plus a little room for each invitation that counts right now (lib/referrals/core.ts)
  // and for a stay boost (lib/retention/core.ts) or a perk (lib/perks/core.ts) that is on.
  const capUsd = capUsdFor(ent);
  const { data, error } = await svc.from("ai_spend").select("micro_usd").eq("user_id", ownerId).eq("month", monthKey(now)).maybeSingle();
  if (error) {
    if (!missing(error)) console.error("[ai-spend] can't read:", error.message);
    return null;
  }
  let micros = Number((data as { micro_usd?: number } | null)?.micro_usd ?? 0);
  try {
    micros = Math.max(0, micros - (await spentBeforeTrial(svc, ownerId, ent, now)));
  } catch (e) {
    console.error("[ai-spend] can't read what came before the trial:", (e as Error)?.message ?? e);
    return null;
  }
  const spentUsd = micros / 1_000_000;
  return { spentUsd, capUsd, over: spentUsd >= capUsd };
}

/** The refusal shown when the month's AI is used up: when it comes back, and what's next. */
export function overCapResponse(ent: Entitlements, now = new Date()): NextResponse {
  const back = nextMonthStart(now).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  // In a free trial the rest of the month's AI opens with the first payment, which may come before the 1st.
  if (ent.trial) {
    const paid = ent.trialEnd ? new Date(ent.trialEnd) : null;
    const opens = paid && paid.getTime() < nextMonthStart(now).getTime()
      ? `The full month's AI opens with your first payment on ${paid.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`
      : `It comes back on ${back}`;
    return NextResponse.json({ error: `You've used the AI included in your ${PLANS[ent.plan]?.name ?? ""} trial. ${opens}.`, code: "ai_budget", upgrade: null }, { status: 429 });
  }
  const up = nextPlan(ent.plan);
  const plan = PLANS[ent.plan]?.name ?? "your";
  const more = up ? ` ${PLANS[up].name} (${formatPrice(PLANS[up])} a month) includes more.` : " Need more? Contact us.";
  return NextResponse.json(
    {
      error: `You've used this month's AI on the ${plan} plan. It comes back on ${back}.${more}`,
      code: "ai_budget",
      upgrade: up ? { plan: up, href: pricingHref(up) } : null,
    },
    { status: 429 },
  );
}

/** A refusal when this owner's month is over its plan's ceiling; null to go ahead (also when it can't be read). */
export async function aiBudgetDenied(ownerId: string, ent?: Entitlements | null, now = new Date()): Promise<NextResponse | null> {
  const svc = createServiceClient();
  if (!svc) return null;
  const e = ent ?? (await getEntitlements(svc, ownerId).catch(() => null));
  if (!e) return null;
  const s = await spendState(ownerId, e, now).catch(() => null);
  return s?.over ? overCapResponse(e, now) : null;
}
