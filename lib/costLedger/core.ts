// The cost ledger's pure part (supabase/cost-ledger.sql): what a row holds,
// how a call's numbers become one, the periods a ceiling counts over, and the
// prices SOCIA already knows for the providers that bill outside Claude.
// No I/O; the store (./store.ts) does the writing. Server only by use, but
// nothing here reads a secret.

export type CostProvider = "anthropic" | "assemblyai" | "elevenlabs" | "higgsfield" | "vizard" | "microlink" | "other";
export type CostSource = "user" | "background" | "free";
export type CostStatus = "reserved" | "settled" | "released" | "uncertain";

const PROVIDERS: readonly CostProvider[] = ["anthropic", "assemblyai", "elevenlabs", "higgsfield", "vizard", "microlink", "other"];
const SOURCES: readonly CostSource[] = ["user", "background", "free"];

/**
 * What a call used, in the provider's own units. `estimated` is true when the
 * cost is SOCIA's estimate (a quote, a list price, a placeholder) rather than
 * the provider's bill; `price_basis` says where the number came from.
 */
export type CostUnits = {
  tokens_in?: number; tokens_out?: number; cache_read?: number; cache_write?: number;
  /** How cache_write splits by lifetime (5-minute at 1.25x input, 1-hour at 2x), as lib/aiSpend.ts claudeMicros prices it. */
  cache_write_5m?: number; cache_write_1h?: number;
  /** The registry task (lib/ai/tasks.ts), why the answer stopped, and how long the call took. */
  task?: string; stop_reason?: string; duration_ms?: number;
  web_searches?: number; audio_seconds?: number; characters?: number; clip_minutes?: number;
  requests?: number; images?: number; seconds?: number;
  retried?: boolean; estimated?: boolean;
  price_basis?: string; purpose?: string; tier?: string;
  /** The guard's estimate (lib/costLedger/guard.ts): the request's max_tokens and where the estimate came from. */
  max_tokens?: number; estimate_basis?: string;
};

/** One provider operation, as the code describing it knows it. */
export type CostEntry = {
  ownerId?: string | null;
  workspaceId?: string | null;
  provider: CostProvider;
  feature: string;
  model?: string | null;
  source: CostSource;
  job?: string | null;
  /**
   * Actual cost (record, settle) or the amount to set aside (reserve), millionths of a dollar.
   * null = nobody knows the cost: the row is stored with cost_unknown, never as a confident 0.
   */
  micros: number | null;
  units?: CostUnits;
  ref?: { kind: string; id: string } | null;
  /** One row per key: a retried webhook or poll with the same key records nothing more. */
  key?: string | null;
  credits?: number | null;
};

/** The ceilings a reservation is checked against, in millionths of a dollar. */
export type CostCeilings = { accountMicros?: number | null; systemMicros?: number | null; period?: "month" | "day" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUM_UNITS = ["tokens_in", "tokens_out", "cache_read", "cache_write", "cache_write_5m", "cache_write_1h", "duration_ms", "web_searches", "audio_seconds", "characters", "clip_minutes", "requests", "images", "seconds", "max_tokens"] as const;
const BOOL_UNITS = ["retried", "estimated"] as const;
const TEXT_UNITS = ["price_basis", "purpose", "tier", "task", "stop_reason", "estimate_basis"] as const;

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\p{C}]/gu, "").trim().slice(0, max);
  return t || null;
};
const whole = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/** Only known units, numbers non-negative and finite, short text. Pure. */
export function cleanUnits(units: CostUnits | null | undefined): CostUnits {
  const out: Record<string, unknown> = {};
  const u = (units ?? {}) as Record<string, unknown>;
  for (const k of NUM_UNITS) {
    const v = u[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.round(v * 1000) / 1000;
  }
  for (const k of BOOL_UNITS) if (typeof u[k] === "boolean") out[k] = u[k];
  for (const k of TEXT_UNITS) {
    const t = text(u[k], 60);
    if (t) out[k] = t;
  }
  return out as CostUnits;
}

/** The arguments the record and reserve functions take, cleaned so the database's checks never refuse a row. Pure. */
export function costRow(e: CostEntry): {
  p_user: string | null; p_workspace: string | null; p_provider: CostProvider; p_feature: string; p_model: string | null;
  p_source: CostSource; p_job: string | null; p_units: CostUnits; p_ref_kind: string | null; p_ref_id: string | null;
  p_key: string | null; p_credits: number | null; micros: number | null;
} {
  const ref = e.ref && text(e.ref.kind, 40) && text(e.ref.id, 120) ? e.ref : null;
  return {
    p_user: e.ownerId && UUID.test(e.ownerId) ? e.ownerId : null,
    p_workspace: e.workspaceId && UUID.test(e.workspaceId) ? e.workspaceId : null,
    p_provider: PROVIDERS.includes(e.provider) ? e.provider : "other",
    p_feature: text(e.feature, 80) ?? "unknown",
    p_model: text(e.model, 120),
    p_source: SOURCES.includes(e.source) ? e.source : "user",
    p_job: text(e.job, 80),
    p_units: cleanUnits(e.units),
    p_ref_kind: ref ? text(ref.kind, 40) : null,
    p_ref_id: ref ? text(ref.id, 120) : null,
    p_key: text(e.key, 200),
    p_credits: typeof e.credits === "number" && Number.isFinite(e.credits) && e.credits >= 0 ? Math.round(e.credits) : null,
    micros: e.micros == null || !Number.isFinite(e.micros) ? null : whole(e.micros),
  };
}

/** Who caused a call: an automatic job when one is running, otherwise a person (a free feature says so itself). Pure. */
export const sourceFor = (job: string | null | undefined, free = false): CostSource => (job ? "background" : free ? "free" : "user");

/** The first moment (UTC) of the month or day `now` falls in, as the database counts it. Pure. */
export function periodStart(period: "month" | "day", now = new Date()): string {
  const d = period === "day"
    ? Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  return new Date(d).toISOString();
}

/**
 * What a row counts toward a ceiling, as supabase/cost-ledger.sql socia_cost_counted does: its reservation
 * while pending, its cost once settled (its reservation when that cost is unknown), nothing once released. Pure.
 */
export function countedMicros(r: { status: CostStatus; reserved_micro_usd: number; micro_usd: number | null; cost_unknown?: boolean }): number {
  if (r.status === "reserved" || r.status === "uncertain") return r.reserved_micro_usd;
  if (r.status === "settled") return r.cost_unknown ? r.reserved_micro_usd : (r.micro_usd ?? 0);
  return 0;
}

/**
 * How a response's cache write splits by lifetime, by the same rule lib/aiSpend.ts claudeMicros prices it:
 * the 1-hour part from usage.cache_creation, everything else written counted as 5-minute. Empty when nothing
 * was written. Pure.
 */
export function cacheWriteSplit(usage: {
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_1h_input_tokens?: number | null } | null;
} | null | undefined): Pick<CostUnits, "cache_write_5m" | "cache_write_1h"> {
  const n = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? v : 0);
  const written = n(usage?.cache_creation_input_tokens);
  if (!written) return {};
  const hour = Math.min(written, n(usage?.cache_creation?.ephemeral_1h_input_tokens));
  return { cache_write_5m: written - hour, cache_write_1h: hour };
}

/**
 * The ledger row for one call that lib/aiUsage.ts records (the same props it
 * writes to product_events): Claude tokens and searches with the task, stop
 * reason, the max_tokens retry marker and the duration; transcription
 * seconds, music seconds, voice characters. `extra` adds units the props
 * don't carry (the cache write split). Pure.
 */
export function usageEntry(
  ownerId: string | null | undefined, props: Record<string, unknown>, micros: number, job: string | null,
  /** Whether lib/aiSpend.ts has the model's own list price (hasListPrice); otherwise it was priced at the fallback. */
  listPriced: (model: string | null) => boolean = () => true,
  extra: CostUnits = {},
): CostEntry {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const provider = props.provider === "assemblyai" || props.provider === "elevenlabs" ? props.provider : "anthropic";
  const units: CostUnits = provider === "anthropic"
    ? {
      tokens_in: n(props.input_tokens), tokens_out: n(props.output_tokens),
      cache_read: n(props.cache_read_input_tokens), cache_write: n(props.cache_creation_input_tokens),
      web_searches: n(props.web_search_requests),
      ...extra,
      // From lib/aiUsage.ts usageProps (PR #502): the shared client's second call after a max_tokens stop is
      // marked retried (both calls' usage is in the row), plus the task, stop reason and duration.
      ...(props.retried === true ? { retried: true } : {}),
      task: typeof props.task === "string" ? props.task : undefined,
      stop_reason: typeof props.stop_reason === "string" ? props.stop_reason : undefined,
      duration_ms: n(props.duration_ms),
    }
    : { audio_seconds: n(props.audio_seconds), characters: n(props.characters), purpose: typeof props.purpose === "string" ? props.purpose : undefined };
  const model = typeof props.model === "string" ? props.model : null;
  // A Claude model without its own list price is priced like the most expensive one (lib/aiSpend.ts FALLBACK): an estimate.
  const fallback = provider === "anthropic" && !listPriced(model);
  return {
    ownerId: ownerId ?? null,
    provider,
    feature: typeof props.feature === "string" ? props.feature : "unknown",
    model,
    source: sourceFor(job),
    job,
    micros,
    // Prices come from lib/aiSpend.ts list prices applied to the provider's own usage numbers.
    units: fallback ? { ...units, estimated: true, price_basis: "fallback_price" } : { ...units, price_basis: "list_price" },
  };
}

// ---- Providers that bill outside Claude ------------------------------------

const USD = 1_000_000;

/** Microlink Pro: $49 a month for 46,000 requests (docs/finance/provider-prices.md row 6). The free tier costs nothing but is shared. */
export const MICROLINK_USD_PER_REQUEST = 49 / 46_000;

/**
 * A finished AI Studio generation or storyboard drawing, priced at the
 * provider's own quote for exactly this request (stored on the job when it was
 * created). It is a quote, not the bill, so the row says it is an estimate. Pure.
 */
export function generationEntry(job: {
  id: string; user_id: string; workspace_id: string | null; kind: string; model: string;
  input?: { durationSec?: number; quotedUsd?: number } | null; credits_reserved?: number | null; idea?: { id?: unknown } | null;
}, opts: { storyboard?: boolean } = {}): CostEntry {
  const quoted = typeof job.input?.quotedUsd === "number" && job.input.quotedUsd > 0 ? job.input.quotedUsd : 0;
  const seconds = job.kind === "text_to_image" ? undefined : job.input?.durationSec;
  return {
    ownerId: job.user_id, workspaceId: job.workspace_id,
    provider: "higgsfield",
    feature: opts.storyboard ? "storyboard_draw" : "ai_studio",
    model: job.model,
    // A person asked for it, whichever poller or webhook saw it finish.
    source: "user",
    // No quote on the job: the cost is unknown and stored as unknown, never as 0.
    micros: quoted > 0 ? Math.round(quoted * USD) : null,
    units: {
      ...(job.kind === "text_to_image" ? { images: 1 } : { seconds }),
      ...(quoted > 0 ? { estimated: true, price_basis: "provider_quote" } : { price_basis: "unknown" }),
    },
    ref: { kind: "generation_job", id: job.id },
    key: `generation_job:${job.id}`,
    credits: job.credits_reserved ?? null,
  };
}

/**
 * A long video accepted by Vizard, which bills by whole source minute (clip_v2
 * at 1.25x). The per-minute dollar price is SOCIA's placeholder
 * (lib/credits/config.ts CLIP_SOURCE_USD_PER_MINUTE; Vizard publishes none),
 * so the row says it is an estimate. Keyed by Vizard's project id: two
 * accepted submissions of one job are two bills. Pure.
 */
export function vizardEntry(job: {
  id: string; user_id: string; workspace_id: string | null; source_minutes: number; options?: { clipModel?: string } | null; credits_reserved?: number | null;
}, providerJobId: string, price: { usdPerMinute: number; factor: Record<string, number> }): CostEntry {
  const minutes = Math.max(1, Math.ceil(job.source_minutes));
  const model = job.options?.clipModel === "clip_v2" ? "clip_v2" : "clip_v1";
  const usd = minutes * price.usdPerMinute * (price.factor[model] ?? 1);
  return {
    ownerId: job.user_id, workspaceId: job.workspace_id,
    provider: "vizard", feature: "clipper", model,
    // A person asked for it, whichever poller submitted it.
    source: "user",
    micros: Math.round(usd * USD),
    units: { clip_minutes: minutes, estimated: true, price_basis: "socia_placeholder" },
    ref: { kind: "clip_job", id: job.id },
    key: `vizard:${providerJobId}`,
    credits: job.credits_reserved ?? null,
  };
}

/**
 * A Vizard submission seen with no job around it (a code path that submits outside the Clipper's
 * scopes, lib/clipper/cost.ts): the bill is real but its owner and minutes aren't known here, so the
 * cost is stored as unknown rather than guessed. Pure.
 */
export function vizardUnknownEntry(providerJobId: string, clipModel: string | null | undefined, owner: { ownerId?: string | null; workspaceId?: string | null } = {}): CostEntry {
  return {
    ownerId: owner.ownerId ?? null, workspaceId: owner.workspaceId ?? null, provider: "vizard", feature: "clipper", model: clipModel === "clip_v2" ? "clip_v2" : "clip_v1",
    source: "user", micros: null, units: { price_basis: "unknown" }, key: `vizard:${providerJobId}`,
  };
}

/**
 * One page photographed by Microlink. With SOCIA's key it is a share of the
 * Pro plan's monthly fee; without one it is the free tier (no money, a shared
 * daily quota). Either way an estimate: Microlink bills by plan, not by call. Pure.
 */
export function microlinkEntry(ownerId: string | null | undefined, keyed: boolean, job: string | null = null): CostEntry {
  return {
    ownerId: ownerId ?? null,
    provider: "microlink", feature: "page_capture", model: null,
    source: sourceFor(job), job,
    micros: keyed ? Math.round(MICROLINK_USD_PER_REQUEST * USD) : 0,
    units: { requests: 1, estimated: true, tier: keyed ? "pro" : "free", price_basis: keyed ? "plan_share" : "free_tier" },
  };
}
