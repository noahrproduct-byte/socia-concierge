// The providers outside Claude, recorded in the cost ledger against the real
// migrations and supabase/cost-ledger.sql: an AI Studio generation (and a
// storyboard drawing) finished by both the webhook and the poller records
// once; every project Vizard accepts records once, including a job cancelled
// while its submit was in flight and a job submitted twice; none of them
// reaches ai_spend. The provider APIs themselves are test doubles.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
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

const SQL = readFileSync(join(__dirname, "..", "cost-ledger.sql"), "utf8");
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

async function clipJob(id: string): Promise<ClipJobRow> {
  const { data, error } = await svc().from("clip_jobs").insert({
    id, user_id: OWNER, source_kind: "youtube", source_url: "https://youtu.be/abcdefg", source_minutes: 12,
    options: { clipModel: "clip_v2", maxClips: 3, lengths: ["auto"], captions: true, headline: true, lang: "en", clipType: "best" },
    provider: "vizard", status: "queued", credits_reserved: 113,
  }).select("*").single();
  if (error) throw new Error(error.message);
  return data as ClipJobRow;
}

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id, email) values ('${OWNER}', 'owner@example.com')`);
  await db.exec(SQL);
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

describe("Vizard in the cost ledger", () => {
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
