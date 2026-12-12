// M1: this branch's code over the cost-ledger.sql that is in production (main's, `git show origin/main:
// supabase/cost-ledger.sql`, kept as fixtures/cost-ledger-7234ac9c.sql) writes exactly the rows main writes.
// The same calls run twice against two fresh databases with main's SQL: once with the guard in shadow (the
// default), once with it off (the code paths main has). A Claude call, a transcription, a music track, a
// voiceover line, a Higgsfield finish, a Vizard acceptance and a Microlink capture: the rows must be the same.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { installLedger } from "./costLedgerInstall";

const h = vi.hoisted(() => ({ db: null as unknown, project: null as string | null, slowReserveMs: 0 }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => {
    if (!h.db) return null;
    const c = pgClient(h.db as Db, { role: "service_role" });
    // A database that answers a reservation only after the caller gave up (2.3 s), and still commits it.
    const rpc = c.rpc.bind(c);
    return { ...c, from: c.from.bind(c), rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "socia_cost_guard_reserve" && h.slowReserveMs) await new Promise((r) => setTimeout(r, h.slowReserveMs));
      return rpc(fn, args);
    } };
  },
  serviceConfigured: () => true,
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => { throw new Error("outside a request"); } }));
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
      submitJob: async () => ({ providerJobId: h.project ?? "vz-main-1" }),
      getJobStatus: async () => ({ status: "processing" }),
      getClips: async () => [],
    }),
  };
});

import { retryOnMaxTokens } from "@/lib/anthropic";
import { recordAiUsage, recordMusic, recordTranscription, recordVoice } from "@/lib/aiUsage";
import { composeMusic } from "@/lib/music/elevenMusic";
import { speakLine } from "@/lib/voiceover/elevenlabs";
import { withTranscriptionCost } from "@/lib/transcribe/cost";
import { finishGenerationJob, type GenerationJobRow } from "@/lib/generation/server";
import { submitClipJob, type ClipJobRow } from "@/lib/clipper/server";
import { clipCostScope, recordAccepted } from "@/lib/clipper/cost";
import { withCostContext } from "@/lib/costLedger/guard";
import { pageCapture } from "@/lib/studioClips/pageCapture";
import { resetLedgerState } from "@/lib/costLedger/store";
import { resetGuardState } from "@/lib/costLedger/guard";

const MAIN_SQL = readFileSync(join(__dirname, "fixtures", "cost-ledger-7234ac9c.sql"), "utf8");
const OWNER = "00000000-0000-0000-0000-00000000f0a1";
const GEN = "00000000-0000-4000-8000-00000000f0b1";
const CLIP = "00000000-0000-4000-8000-00000000f0c1";
const svcRole = { role: "service_role" } as const;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

type Row = Record<string, unknown>;

async function mainDatabase(sql: "main" | "branch" = "main"): Promise<Db> {
  const { db } = await freshDatabase();
  await db.exec(`insert into auth.users (id, email) values ('${OWNER}', 'owner@example.com')`);
  if (sql === "main") await db.exec(MAIN_SQL);
  else await installLedger(db);
  const svc = pgClient(db, svcRole);
  await svc.from("generation_jobs").insert({ id: GEN, user_id: OWNER, kind: "text_to_video", model: "kling-3.0-standard", prompt: "a prompt", input: { durationSec: 5, quotedUsd: 0.357 }, status: "processing", credits_reserved: 6 });
  await svc.from("clip_jobs").insert({
    id: CLIP, user_id: OWNER, source_kind: "youtube", source_url: "https://youtu.be/main-1", source_minutes: 12,
    options: { clipModel: "clip_v2", maxClips: 3, lengths: ["auto"], captions: true, headline: true, lang: "en", clipType: "best" },
    provider: "vizard", status: "queued", credits_reserved: 113,
  });
  return db;
}

/** Every paid call once, as the app makes them, then the ledger's rows without ids and times. */
async function runEverything(db: Db, mode: "shadow" | "off"): Promise<Row[]> {
  h.db = db;
  vi.stubEnv("COST_GUARD_MODE", mode);
  vi.stubEnv("ELEVENLABS_API_KEY", "k");
  vi.stubEnv("MICROLINK_API_KEY", "m");
  resetLedgerState();
  resetGuardState();
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("/v1/music")) return new Response(new Uint8Array(4000), { status: 200 });
    if (url.includes("/text-to-speech/")) return Response.json({ audio_base64: Buffer.from("mp3").toString("base64"), alignment: null });
    if (url.includes("microlink")) return new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } });
    throw new Error(`unexpected fetch ${url}`);
  }));
  const svc = pgClient(db, svcRole);

  // Claude, through the shared client's wrapper, then recorded by its call site.
  const client = { messages: { create: vi.fn(async () => ({ id: "msg_main_1", model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: { input_tokens: 1000, output_tokens: 200 } })) } } as unknown as Anthropic;
  retryOnMaxTokens(client);
  const res = await client.messages.create({ model: "claude-sonnet-5-5", max_tokens: 1000, messages: [] } as never);
  recordAiUsage(OWNER, "caption", res, { task: "caption" });

  // Transcription: submitted through the wrapper, recorded by its call site.
  const stt = withTranscriptionCost({ name: "assemblyai", configured: () => true, submit: async () => ({ provider: "assemblyai", id: "t-main" }), poll: async () => ({ status: "processing" }) });
  await stt.submit("https://audio", { ownerId: OWNER, costSeconds: 60 });
  recordTranscription(OWNER, "studio_clip", 60);

  // Music and a voiceover line, recorded by their routes.
  await composeMusic({ prompt: "calm", seconds: 30, ownerId: OWNER });
  recordMusic(OWNER, 30);
  await speakLine({ text: "Hello there", voiceId: "v1", ownerId: OWNER });
  recordVoice(OWNER, 11);

  // A Higgsfield generation finishing, a Vizard project accepted, a Microlink capture.
  const { data: gen } = await svc.from("generation_jobs").select("*").eq("id", GEN).single();
  await finishGenerationJob(svc, gen as GenerationJobRow, []);
  const { data: clip } = await svc.from("clip_jobs").select("*").eq("id", CLIP).single();
  await clipCostScope(clip as ClipJobRow, () => submitClipJob(svc, clip as ClipJobRow), svc);
  await pageCapture("https://example.com/pricing", OWNER);

  // Everything is fire and forget: wait until the seven rows have landed and nothing more arrives.
  // (Over this branch's SQL a call's reservation is its row; one released by a recorder that wrote first doesn't count.)
  await vi.waitFor(async () => expect((((await svc.from("cost_ledger").select("id, status")).data ?? []) as Row[]).filter((r: Row) => r.status === "settled")).toHaveLength(7), { timeout: 5000, interval: 25 });
  await new Promise((r) => setTimeout(r, 100));
  const { data } = await svc.from("cost_ledger").select("user_id, workspace_id, provider, feature, model, source, job, status, reserved_micro_usd, micro_usd, cost_unknown, units, ref_kind, ref_id, idempotency_key, credits, owner_deleted");
  return ((data ?? []) as Row[]).map((r): Row => ({ ...r, units: Object.fromEntries(Object.entries(r.units as Row).filter(([k]) => k !== "duration_ms")) }))
    .sort((a, b) => `${a.provider}${a.feature}`.localeCompare(`${b.provider}${b.feature}`));
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("this branch over main's cost-ledger.sql (production today)", () => {
  let shadow: Row[];
  let off: Row[];
  beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    off = await runEverything(await mainDatabase(), "off");
    shadow = await runEverything(await mainDatabase(), "shadow");
  }, 240_000);

  it("writes in shadow exactly the rows main writes: one per call, nothing missing, nothing extra", () => {
    expect(off.map((r) => `${r.provider}:${r.feature}`)).toEqual([
      "anthropic:caption", "assemblyai:transcribe", "elevenlabs:music_track", "elevenlabs:voiceover", "higgsfield:ai_studio", "microlink:page_capture", "vizard:clipper",
    ]);
    expect(shadow).toEqual(off);
  });

  it("over this branch's SQL in shadow, each call is still one settled row, at the same cost main records", async () => {
    const branch = (await runEverything(await mainDatabase("branch"), "shadow")).filter((r) => r.status === "settled");
    expect(branch.map((r) => `${r.provider}:${r.feature}:${r.user_id}:${Number(r.micro_usd)}`))
      .toEqual(off.map((r) => `${r.provider}:${r.feature}:${r.user_id}:${Number(r.micro_usd)}`));
  }, 120_000);

  it("writes them as main's recorders do: settled, at their prices, with main's keys", () => {
    const by = (p: string) => off.find((r) => r.provider === p)!;
    expect(by("higgsfield")).toMatchObject({ status: "settled", idempotency_key: `generation_job:${GEN}`, micro_usd: 357000 });
    expect(by("vizard")).toMatchObject({ status: "settled", idempotency_key: "vizard:vz-main-1", ref_id: CLIP });
    for (const r of off) expect(r.status).toBe("settled");
  });
});

// M1 (round 4): the Clipper's create route, as app/api/clipper/jobs/route.ts runs it: a cost context with the owner
// and the source's minutes, createClipJob's submission inside a scope without the job, then recordAccepted with
// the job createClipJob returned. Whether or not the guard could find the job, the project is recorded once, at
// its real price, over both SQL versions.
describe.each(["main", "branch"] as const)("the Clipper's create route in shadow, over %s's SQL", (sql) => {
  let db: Db;
  beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    db = await mainDatabase(sql);
  }, 120_000);

  async function route(jobId: string, url: string, project: string, opts: { twin?: boolean; brokenLookup?: boolean; mode?: "shadow" | "enforce" } = {}) {
    h.db = db;
    h.project = project;
    vi.stubEnv("COST_GUARD_MODE", opts.mode ?? "shadow");
    resetLedgerState();
    resetGuardState();
    const svc = pgClient(db, svcRole);
    const insert = (id: string) => svc.from("clip_jobs").insert({
      id, user_id: OWNER, source_kind: "youtube", source_url: url, source_minutes: 12,
      options: { clipModel: "clip_v2", maxClips: 3, lengths: ["auto"], captions: true, headline: true, lang: "en", clipType: "best" },
      provider: "vizard", status: "queued", credits_reserved: 113,
    }).select("*").single();
    const { data: job } = await insert(jobId);
    // Two queued jobs for the same link: the guard can't tell which one this is.
    if (opts.twin) await insert(jobId.replace(/.$/, "f"));
    const lookupSvc = opts.brokenLookup ? { from: () => { throw new Error("read failed"); } } : null;
    const { accepted } = await withCostContext({ ownerId: OWNER, creditsPaid: true, mediaSeconds: 12 * 60 },
      () => clipCostScope(null, () => submitClipJob(svc, job as ClipJobRow), lookupSvc, { ownerId: OWNER }));
    recordAccepted(job as ClipJobRow, accepted, svc);
    // The project's cost in the ledger, once the fire-and-forget writes have landed.
    const settledFor = async () => {
      const { data } = await svc.from("cost_ledger").select("status, micro_usd, idempotency_key, ref_id").eq("provider", "vizard");
      return ((data ?? []) as Row[]).filter((r) => r.status === "settled" && (r.ref_id === jobId || r.idempotency_key === `vizard:${project}`));
    };
    await vi.waitFor(async () => expect(await settledFor()).toHaveLength(1), { timeout: 5000, interval: 25 });
    await new Promise((r) => setTimeout(r, 150));
    return settledFor();
  }

  it("records the project once at its real price when the job is found", { timeout: 20_000 }, async () => {
    const rows = await route("00000000-0000-4000-8000-00000000f1a1", "https://youtu.be/route-1", "vz-route-1");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].micro_usd)).toBe(750_000);
  });

  it("records it once at its real price when two queued jobs share the link (the guard can't tell them apart)", { timeout: 20_000 }, async () => {
    const rows = await route("00000000-0000-4000-8000-00000000f1b1", "https://youtu.be/route-2", "vz-route-2", { twin: true });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ idempotency_key: "vizard:vz-route-2", ref_id: "00000000-0000-4000-8000-00000000f1b1" });
    expect(Number(rows[0].micro_usd)).toBe(750_000);
  });

  it("records it once at its real price when the lookup fails", { timeout: 20_000 }, async () => {
    const rows = await route("00000000-0000-4000-8000-00000000f1c1", "https://youtu.be/route-3", "vz-route-3", { brokenLookup: true });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ idempotency_key: "vizard:vz-route-3" });
    expect(Number(rows[0].micro_usd)).toBe(750_000);
  });

  it.each([
    ["shadow", "twin"], ["shadow", "brokenLookup"], ["enforce", "twin"], ["enforce", "brokenLookup"],
  ] as const)("counts the project once when the reservation answers after the caller gave up (%s, %s), and leaves nothing open after the sweep (M1-a)", { timeout: 30_000 }, async (mode, kind) => {
    if (sql === "main") return;
    h.slowReserveMs = 2300;
    try {
      const n = `${mode === "shadow" ? 1 : 2}${kind === "twin" ? "a" : "b"}`;
      const rows = await route(`00000000-0000-4000-8000-00000000e${n}1`, `https://youtu.be/late-${n}`, `vz-late-${n}`, { mode, [kind]: true });
      expect(rows).toHaveLength(1);
      expect(Number(rows[0].micro_usd)).toBe(750_000);
      // Let the late reservation commit, then age everything past the placeholders' 30 minutes and sweep.
      await new Promise((r) => setTimeout(r, 2600));
      const svc = pgClient(db, svcRole);
      await db.query(`update public.cost_ledger set created_at = created_at - interval '2 hours', expires_at = now() - interval '1 hour' where provider = 'vizard' and status in ('reserved', 'uncertain')`);
      const { sweepAndReconcile } = await import("@/lib/costLedger/sweep");
      await sweepAndReconcile(Date.now(), svc);
      const { data } = await svc.from("cost_ledger").select("status, cost_unknown, micro_usd, guard_note").eq("provider", "vizard");
      const all = (data ?? []) as Row[];
      expect(all.filter((r) => r.status === "reserved" || r.status === "uncertain")).toEqual([]);
      expect(all.filter((r) => r.status === "settled" && r.cost_unknown)).toEqual([]);
      // And the placeholder of this run is there, released.
      expect(all.some((r) => r.guard_note === "placeholder" && r.status === "released")).toBe(true);
    } finally {
      h.slowReserveMs = 0;
    }
  });

  it("leaves no placeholder counting: every unknown-job reservation is released", async () => {
    if (sql === "main") return;
    const svc = pgClient(db, svcRole);
    await vi.waitFor(async () => {
      const { data } = await svc.from("cost_ledger").select("status, ref_id, reservation_key").eq("provider", "vizard");
      const placeholders = ((data ?? []) as Row[]).filter((r) => r.reservation_key && !r.ref_id);
      expect(placeholders.length).toBeGreaterThan(0);
      expect(placeholders.every((r) => r.status === "released")).toBe(true);
    }, { timeout: 5000, interval: 25 });
  });
});
