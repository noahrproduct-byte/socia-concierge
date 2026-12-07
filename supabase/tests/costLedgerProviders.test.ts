// The providers outside Claude, recorded in the cost ledger against the real
// migrations and supabase/cost-ledger.sql: an AI Studio generation (and a
// storyboard drawing) finished by both the webhook and the poller records
// once; every project Vizard accepts records once, including a job cancelled
// while its submit was in flight and a job submitted twice; none of them
// reaches ai_spend. The provider APIs themselves are test doubles.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installLedger } from "./costLedgerInstall";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";

const h = vi.hoisted(() => ({
  db: null as unknown,
  inner: null as null | { submitJob: (s: unknown, o: unknown) => Promise<{ providerJobId: string }> },
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => (h.db ? pgClient(h.db as Db, { role: "service_role" }) : null),
  serviceConfigured: () => true,
}));
vi.mock("@/lib/oauth/runtime", () => ({ rateHit: async () => "ok" }));
vi.mock("@/lib/aiStudio/media", async (orig) => ({
  ...(await orig<typeof import("@/lib/aiStudio/media")>()),
  copyUrlToBucket: async () => ({ path: "copied.jpg" }),
  signedUrl: async () => "https://storage.example/signed",
  removePaths: async () => undefined,
}));
vi.mock("@/lib/clipper/vizard", async (orig) => {
  const real = await orig<typeof import("@/lib/clipper/vizard")>();
  const { withCostRecording } = await import("@/lib/clipper/cost");
  return {
    ...real,
    clipperProvider: () => withCostRecording({
      name: "vizard",
      submitJob: (s, o) => h.inner!.submitJob(s, o),
      getJobStatus: async () => ({ status: "processing" }),
      getClips: async () => [],
    }),
  };
});

import { applyGenerationStatus, finishGenerationJob, type GenerationJobRow } from "@/lib/generation/server";
import { submitClipJob, type ClipJobRow } from "@/lib/clipper/server";
import { clipCostScope, recordAccepted } from "@/lib/clipper/cost";
import { resetLedgerState } from "@/lib/costLedger/store";

const OWNER = "00000000-0000-0000-0000-00000000d0a1";
const svcRole = { role: "service_role" } as const;
let db: Db;

type LedgerRow = { user_id: string | null; provider: string; feature: string; model: string | null; micro_usd: number | null; cost_unknown: boolean; units: Record<string, unknown>; idempotency_key: string; ref_id: string | null };
// Every read and write goes through pgClient, whose queue keeps each request's transaction whole while
// fire-and-forget ledger writes are still landing.
const svc = () => pgClient(db, svcRole);
const rows = async <T>(table: string, cols: string, col: string, value: unknown): Promise<T[]> => {
  const { data, error } = await svc().from(table).select(cols).eq(col, value);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
};
const ledger = (key: string) => rows<LedgerRow>("cost_ledger", "user_id, provider, feature, model, micro_usd, cost_unknown, units, idempotency_key, ref_id", "idempotency_key", key);
/** Ledger writes are fire and forget: wait until the rows for `key` have landed. */
const settled = async (key: string, n: number) => {
  await vi.waitFor(async () => expect(await ledger(key)).toHaveLength(n), { timeout: 3000, interval: 20 });
  await new Promise((r) => setTimeout(r, 50)); // and no late second write
  return ledger(key);
};

async function genJob(id: string, over: Record<string, unknown> = {}): Promise<GenerationJobRow> {
  const { data, error } = await svc().from("generation_jobs").insert({
    id, user_id: OWNER, kind: over.kind ?? "text_to_video", model: over.model ?? "kling-3", prompt: "a prompt",
    input: over.input ?? { durationSec: 5, quotedUsd: 0.357 }, idea: over.idea ?? null, status: "processing", credits_reserved: 6,
  }).select("*").single();
  if (error) throw new Error(error.message);
  return data as GenerationJobRow;
}

async function clipJob(id: string, url = "https://youtu.be/abcdefg"): Promise<ClipJobRow> {
  const { data, error } = await svc().from("clip_jobs").insert({
    id, user_id: OWNER, source_kind: "youtube", source_url: url, source_minutes: 12,
    options: { clipModel: "clip_v2", maxClips: 3, lengths: ["auto"], captions: true, headline: true, lang: "en", clipType: "best" },
    provider: "vizard", status: "queued", credits_reserved: 113,
  }).select("*").single();
  if (error) throw new Error(error.message);
  return data as ClipJobRow;
}

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id, email) values ('${OWNER}', 'owner@example.com')`);
  await installLedger(db);
  h.db = db;
  resetLedgerState();
}, 180_000);

describe("generations in the cost ledger", () => {
  it("records once when the webhook and the poller both finish the job, at the provider's quote", async () => {
    const job = await genJob("00000000-0000-4000-8000-0000000000a1");
    await applyGenerationStatus(svc(), job, { status: "done", outputs: [] }); // the webhook
    await finishGenerationJob(svc(), job, []); // the poller, with the row it read before
    const rows = await settled(`generation_job:${job.id}`, 1);
    expect(rows[0]).toMatchObject({ user_id: OWNER, provider: "higgsfield", feature: "ai_studio", model: "kling-3", micro_usd: 357000, cost_unknown: false, ref_id: job.id });
    expect(rows[0].units).toMatchObject({ seconds: 5, estimated: true, price_basis: "provider_quote" });
  });

  it("labels a storyboard drawing, and stores a missing quote as unknown, not 0", async () => {
    const drawing = await genJob("00000000-0000-4000-8000-0000000000b2", { kind: "text_to_image", model: "soul-2-standard", input: { quotedUsd: 0.0032 }, idea: { id: "storyboard", hook: "Storyboard, shot 1" } });
    await finishGenerationJob(svc(), drawing, []);
    expect((await settled(`generation_job:${drawing.id}`, 1))[0]).toMatchObject({ feature: "storyboard_draw", micro_usd: 3200, units: { images: 1, estimated: true } });

    const unpriced = await genJob("00000000-0000-4000-8000-0000000000b3", { input: { durationSec: 5 } });
    await finishGenerationJob(svc(), unpriced, []);
    expect((await settled(`generation_job:${unpriced.id}`, 1))[0]).toMatchObject({ micro_usd: null, cost_unknown: true, units: { price_basis: "unknown" } });
  });
});

describe("Vizard in the cost ledger (the recorder, with the guard off)", () => {
  beforeEach(() => { vi.stubEnv("COST_GUARD_MODE", "off"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("records a project the moment Vizard accepts it, even when the job was cancelled meanwhile", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000c1");
    h.inner = {
      submitJob: async () => {
        // The person cancels while the submit is in flight: the job update after it matches nothing.
        await svc().from("clip_jobs").update({ status: "cancelled" }).eq("id", job.id);
        return { providerJobId: "vz-cancel-1" };
      },
    };
    const { value } = await clipCostScope(job, () => submitClipJob(svc(), job), svc());
    expect(value?.status).toBe("cancelled");
    expect(value?.provider_job_id).toBeNull();
    const [row] = await settled("vizard:vz-cancel-1", 1);
    expect(row).toMatchObject({ user_id: OWNER, provider: "vizard", feature: "clipper", model: "clip_v2", micro_usd: 750_000, ref_id: job.id });
    expect(row.units).toMatchObject({ clip_minutes: 12, estimated: true, price_basis: "socia_placeholder" });
  });

  it("records both projects when the create route and the poller submit the same job", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000c2");
    let n = 0;
    h.inner = { submitJob: async () => ({ providerJobId: `vz-double-${++n}` }) };
    // The create route: the job doesn't exist yet when its scope opens, so the route records what was accepted.
    const route = clipCostScope(null, () => submitClipJob(svc(), job));
    // The poller, with the job in hand, at the same moment.
    const poller = clipCostScope(job, () => submitClipJob(svc(), job), svc());
    const [r, p] = await Promise.all([route, poller]);
    recordAccepted(job, r.accepted, svc());
    expect([...r.accepted, ...p.accepted].sort()).toEqual(["vz-double-1", "vz-double-2"]);
    expect(await settled("vizard:vz-double-1", 1)).toHaveLength(1);
    expect(await settled("vizard:vz-double-2", 1)).toHaveLength(1);
    // Recording the route's projects again (a retry) adds nothing.
    recordAccepted(job, r.accepted, svc());
    expect(await settled(`vizard:${r.accepted[0]}`, 1)).toHaveLength(1);
  });

  it("records a submit outside any scope with its owner and cost unknown, never as 0", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000c3");
    h.inner = { submitJob: async () => ({ providerJobId: "vz-loose-1" }) };
    await submitClipJob(svc(), job);
    expect((await settled("vizard:vz-loose-1", 1))[0]).toMatchObject({ user_id: null, micro_usd: null, cost_unknown: true });
  });

  it("refused submissions record nothing", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000c4");
    const { ClipperError } = await import("@/lib/clipper/provider");
    h.inner = { submitJob: async () => { throw new ClipperError("busy", "4003", true); } };
    await clipCostScope(job, () => submitClipJob(svc(), job), svc());
    await new Promise((r) => setTimeout(r, 100));
    expect(await rows("cost_ledger", "id", "ref_id", job.id)).toEqual([]);
  });
});

describe("an owner deleted mid-flight", () => {
  it("keeps the row without the owner, and recording carries on", async () => {
    const { recordCost } = await import("@/lib/costLedger/store");
    const gone = "00000000-0000-4000-8000-00000000dead";
    const r = await recordCost({ ownerId: gone, provider: "microlink", feature: "page_capture", source: "user", micros: 1065, units: { requests: 1 }, key: "gone:1" }, svc());
    expect(r?.created ?? true).toBe(true);
    // Written anonymous: no owner, workspace, ref or key (so it is found by its marker, not its key).
    const anon = await rows<Record<string, unknown>>("cost_ledger", "*", "owner_deleted", true);
    expect(anon).toHaveLength(1);
    const row = anon[0];
    expect(row).toMatchObject({ user_id: null, workspace_id: null, ref_id: null, idempotency_key: null, owner_deleted: true, units: { requests: 1 } });
    // The deleted account's id is nowhere in the row: not in a column, not in units.
    expect(JSON.stringify(row)).not.toContain(gone);
    // The foreign-key error was not mistaken for a missing ledger: the next write still lands.
    await recordCost({ ownerId: OWNER, provider: "microlink", feature: "page_capture", source: "user", micros: 1065, key: "gone:2" }, svc());
    expect(await settled("gone:2", 1)).toHaveLength(1);
  });
});

describe("outside Claude, nothing reaches ai_spend", () => {
  it("leaves the monthly AI counter untouched", async () => {
    expect((await rows("cost_ledger", "id", "provider", "higgsfield")).length).toBe(3);
    expect((await rows("cost_ledger", "id", "provider", "vizard")).length).toBe(4);
    const { data } = await svc().from("ai_spend").select("user_id");
    expect(data).toEqual([]);
  });
});

describe("Vizard through the cost guard", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  type Guarded = { status: string; micro_usd: number | null; reserved_micro_usd: number; would_refuse: string | null; idempotency_key: string; guard_mode: string; user_id: string | null };
  const reservations = (jobId: string) => rows<Guarded>("cost_ledger", "status, micro_usd, reserved_micro_usd, would_refuse, idempotency_key, guard_mode, user_id", "ref_id", jobId);

  it("in shadow reserves before Vizard is asked and settles that row when it accepts: one row, no second record", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000e1", "https://youtu.be/guard-1");
    const seen: string[] = [];
    h.inner = { submitJob: async () => { seen.push(...(await reservations(job.id)).map((r) => r.status)); return { providerJobId: "vz-guard-1" }; } };
    await clipCostScope(job, () => submitClipJob(svc(), job), svc());
    // While Vizard was being asked, the reservation was already there.
    expect(seen).toEqual(["reserved"]);
    await vi.waitFor(async () => expect((await reservations(job.id))[0]?.status).toBe("settled"), { timeout: 3000, interval: 20 });
    const [row] = await reservations(job.id);
    expect(row).toMatchObject({ idempotency_key: `reserve:vizard:clip_job:${job.id}#1`, micro_usd: 750_000, reserved_micro_usd: 750_000, guard_mode: "shadow", user_id: OWNER });
    expect(await ledger("vizard:vz-guard-1")).toEqual([]);
  });

  it("in shadow lets the create route and the poller both submit, the second under a row flagged duplicate", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000e2", "https://youtu.be/guard-2");
    let n = 0;
    h.inner = { submitJob: async () => ({ providerJobId: `vz-guard-2-${++n}` }) };
    const route = clipCostScope(null, () => submitClipJob(svc(), job), null, { ownerId: OWNER });
    const poller = clipCostScope(job, () => submitClipJob(svc(), job), svc());
    const [r, p] = await Promise.all([route, poller]);
    // The guard settled both, so the route has nothing left to record.
    expect([...r.accepted, ...p.accepted]).toEqual([]);
    await vi.waitFor(async () => expect((await reservations(job.id)).filter((x) => x.status === "settled")).toHaveLength(2), { timeout: 3000, interval: 20 });
    expect((await reservations(job.id)).map((x) => x.would_refuse).sort()).toEqual(["duplicate", null]);
  });

  it("in enforce lets only one of them submit: the other leaves the job queued", async () => {
    vi.stubEnv("COST_GUARD_MODE", "enforce");
    const job = await clipJob("00000000-0000-4000-8000-0000000000e3", "https://youtu.be/guard-3");
    let n = 0;
    h.inner = { submitJob: async () => ({ providerJobId: `vz-guard-3-${++n}` }) };
    const route = clipCostScope(null, () => submitClipJob(svc(), job), null, { ownerId: OWNER });
    const poller = clipCostScope(job, () => submitClipJob(svc(), job), svc());
    await Promise.all([route, poller]);
    expect(n).toBe(1);
    await vi.waitFor(async () => expect((await reservations(job.id)).map((x) => x.status)).toEqual(["settled"]), { timeout: 3000, interval: 20 });
  });

  it("releases the reservation when Vizard refuses the submission (busy)", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000e4", "https://youtu.be/guard-4");
    const { ClipperError } = await import("@/lib/clipper/provider");
    h.inner = { submitJob: async () => { throw new ClipperError("busy", "4003", true); } };
    await clipCostScope(job, () => submitClipJob(svc(), job), svc());
    await vi.waitFor(async () => expect((await reservations(job.id)).map((x) => [x.status, Number(x.micro_usd)])).toEqual([["released", 0]]), { timeout: 3000, interval: 20 });
  });
});

describe("Vizard in the cost ledger with the guard in shadow (the default): the recorder's guarantees still hold", () => {
  type Settled = { status: string; micro_usd: number | null; cost_unknown: boolean; user_id: string | null; ref_id: string | null; units: Record<string, unknown> };
  const settledFor = async (jobId: string) => (await rows<Settled>("cost_ledger", "status, micro_usd, cost_unknown, user_id, ref_id, units", "ref_id", jobId)).filter((r) => r.status === "settled");

  it("records a project the moment Vizard accepts it, even when the job was cancelled meanwhile", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000d1", "https://youtu.be/shadow-1");
    h.inner = { submitJob: async () => { await svc().from("clip_jobs").update({ status: "cancelled" }).eq("id", job.id); return { providerJobId: "vz-shadow-1" }; } };
    const { value } = await clipCostScope(job, () => submitClipJob(svc(), job), svc());
    expect(value?.status).toBe("cancelled");
    await vi.waitFor(async () => expect(await settledFor(job.id)).toHaveLength(1), { timeout: 3000, interval: 20 });
    const [row] = await settledFor(job.id);
    expect(row).toMatchObject({ user_id: OWNER, cost_unknown: false });
    expect(Number(row.micro_usd)).toBe(750_000);
  });

  it("records a submit outside any scope, its cost unknown, never as 0", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000d2", "https://youtu.be/shadow-2");
    h.inner = { submitJob: async () => ({ providerJobId: "vz-shadow-2" }) };
    await submitClipJob(svc(), job);
    // Outside a scope nothing names the job: the row is found by its unknown cost and no-estimate flag.
    await vi.waitFor(async () => {
      const all = await rows<Settled & { would_refuse: string | null }>("cost_ledger", "status, micro_usd, cost_unknown, user_id, ref_id, units, would_refuse", "provider", "vizard");
      expect(all.filter((r) => r.status === "settled" && r.cost_unknown && r.micro_usd === null && r.would_refuse === "no_estimate")).toHaveLength(1);
    }, { timeout: 3000, interval: 20 });
  });

  it("records nothing for a refused submission (its reservation is released, at 0)", async () => {
    const job = await clipJob("00000000-0000-4000-8000-0000000000d3", "https://youtu.be/shadow-3");
    const { ClipperError } = await import("@/lib/clipper/provider");
    h.inner = { submitJob: async () => { throw new ClipperError("busy", "4003", true); } };
    await clipCostScope(job, () => submitClipJob(svc(), job), svc());
    await new Promise((r) => setTimeout(r, 200));
    expect(await settledFor(job.id)).toEqual([]);
  });
});

describe("the sweep and reconciliation (lib/costLedger/sweep.ts)", () => {
  it("settles an overdue Vizard reservation whose job Vizard accepted, releases one never accepted, and leaves a queued one", async () => {
    const { sweepAndReconcile } = await import("@/lib/costLedger/sweep");
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    const reserveOld = async (jobId: string) => ((await svc().rpc("socia_cost_guard_reserve", {
      p_user: OWNER, p_workspace: null, p_provider: "vizard", p_feature: "clipper", p_model: "clip_v2", p_source: "user", p_job: null,
      p_reserve_micros: 750_000, p_units: {}, p_ref_kind: "clip_job", p_ref_id: jobId, p_key: `reserve:vizard:clip_job:${jobId}#1`, p_credits: null,
      p_limits: [], p_mode: "shadow", p_ttl_seconds: 60, p_flag: null, p_now: hourAgo,
    })).data as { entry_id: string }[])[0].entry_id;
    const accepted = await clipJob("00000000-0000-4000-8000-0000000000f1", "https://youtu.be/sweep-1");
    await svc().from("clip_jobs").update({ provider_job_id: "vz-sweep-1", status: "processing" }).eq("id", accepted.id);
    const never = await clipJob("00000000-0000-4000-8000-0000000000f2", "https://youtu.be/sweep-2");
    await svc().from("clip_jobs").update({ status: "failed" }).eq("id", never.id);
    const queued = await clipJob("00000000-0000-4000-8000-0000000000f3", "https://youtu.be/sweep-3");
    const [a, n, q] = [await reserveOld(accepted.id), await reserveOld(never.id), await reserveOld(queued.id)];
    const out = await sweepAndReconcile(Date.now(), svc());
    expect(out?.toUncertain).toBeGreaterThanOrEqual(3);
    const status = async (id: string) => (await rows<{ status: string; micro_usd: number | null }>("cost_ledger", "status, micro_usd", "id", id))[0];
    expect(await status(a)).toMatchObject({ status: "settled" });
    expect(Number((await status(a)).micro_usd)).toBe(750_000);
    expect(await status(n)).toMatchObject({ status: "released" });
    expect(await status(q)).toMatchObject({ status: "uncertain" });
  });
});
