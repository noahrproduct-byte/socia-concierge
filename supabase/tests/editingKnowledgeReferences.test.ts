// Phase 5 (competitive editing intelligence) on the real migrations (PGlite): a niche scan's studied Reels become
// the scanning brand's reference videos, its patterns name them, no row crosses brands, and a competitor Reel's look
// is one shared row under its public key that holds nothing about any brand. Every Reel, still and model answer here
// is made up ("TEST"): nothing is fetched and nothing is paid for.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

const budget = { spent: vi.fn(async (_job: string) => false), add: vi.fn(async (_micros: number) => undefined) };
vi.mock("@/lib/jobBudget", async (orig) => ({ ...(await orig<typeof import("@/lib/jobBudget")>()), jobBudgetSpent: (job: string) => budget.spent(job), addJobSpend: (m: number) => budget.add(m) }));

import { listReferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { saveScanReferences } from "@/lib/editingKnowledge/references/save";
import { lookAtCompetitorReel, readCompetitorLook, type CompetitorLookDeps } from "@/lib/editingKnowledge/references/look";
import { loadBrandPatterns } from "@/lib/editingKnowledge/patternStore";
import { scanPatterns } from "@/lib/editPatterns/fromScan";
import { saveScanPatterns } from "@/lib/editPatterns/store";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { LOOK_KINDS, type LookKind } from "@/lib/videoObservations/keys";
import type { TakenFrame } from "@/lib/videoObservations/look";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-07T10:00:00.000Z");
const SCOPE_A = `${U.A}:${W.WA}`;
const SCOPE_B = `${U.B}:${W.WB}`;
/**
 * The test client takes one row per insert; saveScanPatterns inserts a scan's patterns in one call, as the app's
 * client does. This splits such a call into one insert per row.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const batching = (c: any): any => ({
  ...c,
  from: (t: string) => {
    const q = c.from(t);
    return new Proxy(q, {
      get(target, p) {
        if (p === "insert") {
          return async (rows: unknown) => {
            for (const r of Array.isArray(rows) ? rows : [rows]) { const { error } = await c.from(t).insert(r); if (error) return { error }; }
            return { error: null };
          };
        }
        const v = target[p];
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
  },
});
// As the niche scan's job runs: the service role, acting for the brand's owner, recorded as no person.
const jobCtx = (ownerId: string, ws: string): BrandCtx => ({ client: svc, ownerId, workspace: { id: ws } });
const EDIT = { durationSec: 12, measuredSec: 12, cuts: [2, 5, 9], cutsPer10s: 2.5, medianShotSec: 3, firstCutSec: 2 };
const reel = (code: string, handle: string, over: Partial<WatchedReel> = {}): WatchedReel => ({
  id: code, url: `https://www.instagram.com/reel/${code}/`, platform: "instagram", account: `TEST ${handle}`, handle, thumb: null, caption: "TEST", publishedAt: "2026-12-01T09:00:00.000Z",
  views: 9000, likes: 400, comments: 12, multiplier: 2, basis: "views vs this account's median", proven: true, format: "process",
  onScreenText: "TEST watch this", textSeen: true, hook: "TEST watch this", cta: { kind: "none", text: null }, textStyle: null, framing: null, read: "frames", editing: EDIT, ...over,
});
const WATCHED_A = [
  reel("TESTa00001", "test_one"), reel("TESTa00002", "test_two"), reel("TESTa00003", "test_three"),
  reel("TESTa00004", "test_slow", { weak: true, proven: false, multiplier: 0.4 }),
  reel("TESTa00005", "test_caption", { read: "caption", editing: null, onScreenText: null }),
];

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("a niche scan leaves reference rows for its own brand (5a, 5b)", () => {
  let ids: Map<string, string>;
  beforeAll(async () => {
    const r = await saveScanReferences(jobCtx(U.A, W.WA), WATCHED_A, "TEST pizza", NOW);
    expect([r.created, r.failed, r.skipped]).toEqual([5, 0, 0]);
    ids = r.ids;
  });

  it("each with measured pace where the video was measured, and no visual value where it was not", async () => {
    const rows = await rowsAs<{ content_url: string; workspace_id: string; user_id: string; availability: Record<string, boolean>; characteristics: Record<string, unknown>; observations: { basis: string; kind: string }[]; change_by: string | null }>(
      db, { role: "service_role" }, "select content_url, workspace_id, user_id, availability, characteristics, observations, change_by from public.reference_videos order by content_url");
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.workspace_id === W.WA && r.user_id === U.A)).toBe(true);
    const measured = rows.find((r) => r.content_url.includes("TESTa00001"))!;
    expect(measured.characteristics.pacing).toMatchObject({ cutsPerMin: { min: 15, max: 15 }, openingShotSec: { min: 2, max: 2 }, avgShotSec: { min: 3, max: 3 } });
    expect(measured.observations.filter((o) => o.basis === "measured").map((o) => o.kind)).toEqual(["shot", "shot", "shot", "shot"]);
    const captionOnly = rows.find((r) => r.content_url.includes("TESTa00005"))!;
    expect(captionOnly.availability.footage).toBe(false);
    expect(captionOnly.characteristics).toEqual({});
    expect(captionOnly.observations).toEqual([]);
  });

  it("the database refuses a visual value without footage, whatever writes it", async () => {
    const r = await refused(db, { role: "service_role" },
      `insert into public.reference_videos (user_id, workspace_id, platform, content_url, availability, characteristics, source)
       values ($1, $2, 'instagram', 'https://www.instagram.com/reel/TESTbad001/', '{"metadata":true,"thumbnail":true,"footage":false,"audio":false,"transcript":false}'::jsonb, '{"pacing":{"avgShotSec":{"min":2,"max":2}}}'::jsonb, 'competitor')`, [U.A, W.WA]);
    expect(r.refused).toBe(true);
  });

  it("a second scan of the same Reels writes nothing new and gives the same ids", async () => {
    const again = await saveScanReferences(jobCtx(U.A, W.WA), WATCHED_A, "TEST pizza", NOW);
    expect([again.created, again.existing]).toEqual([0, 5]);
    expect([...again.ids.entries()]).toEqual([...ids.entries()]);
  });

  it("the patterns name the references they were counted from and what went against them (5c)", async () => {
    expect(await saveScanPatterns(batching(svc), SCOPE_A, scanPatterns(WATCHED_A, "TEST pizza", NOW, ids))).toBe(true);
    const [p] = (await loadBrandPatterns(svc, SCOPE_A, W.WA)).filter((x) => x.source === "scan");
    // Four did better than usual (one of them read from its caption only, so counted but not measured); one went against it.
    expect(p.observed).toMatchObject({ reels: 4, measured: 3 });
    expect(p.referenceIds).toEqual(["TESTa00001", "TESTa00002", "TESTa00003", "TESTa00005", "TESTa00004"].map((c) => ids.get(`https://www.instagram.com/reel/${c}/`)));
    expect(p.contradictions?.map((c) => c.account)).toEqual(["@test_slow"]);
  });
});

describe("no row crosses brands (isolation)", () => {
  beforeAll(async () => {
    const r = await saveScanReferences(jobCtx(U.B, W.WB), [reel("TESTa00001", "test_one"), reel("TESTb00001", "test_b")], "TEST cafe", NOW);
    expect(r.created).toBe(2);
  });

  it("the same public Reel is two rows, one per brand, and each brand reads only its own", async () => {
    const A: BrandCtx = { client: pgClient(db, { role: "authenticated", uid: U.A }), ownerId: U.A, workspace: { id: W.WA } };
    const B: BrandCtx = { client: pgClient(db, { role: "authenticated", uid: U.B }), ownerId: U.B, workspace: { id: W.WB } };
    const a = await listReferences(A);
    const b = await listReferences(B);
    expect(a.ok && a.data.every((r) => r.workspaceId === W.WA)).toBe(true);
    expect(b.ok && b.data.map((r) => r.contentUrl).sort()).toEqual(["https://www.instagram.com/reel/TESTa00001/", "https://www.instagram.com/reel/TESTb00001/"]);
    // Even asked straight, a session sees no row of another brand.
    expect(await rowsAs(db, { role: "authenticated", uid: U.B }, "select id from public.reference_videos where workspace_id = $1", [W.WA])).toEqual([]);
    expect(await rowsAs(db, { role: "anon" }, "select id from public.reference_videos").catch(() => [])).toEqual([]);
  });

  it("a scan cannot write a reference into a brand its owner does not own", async () => {
    // The job writes with the service role, which the database's workspace guard lets through: the writer checks.
    const r = await saveScanReferences(jobCtx(U.B, W.WA), [reel("TESTx00001", "test_x")], "TEST", NOW);
    expect([r.created, r.skipped]).toEqual([0, 1]);
    expect(await rowsAs(db, { role: "service_role" }, "select id from public.reference_videos where content_url like '%TESTx00001%'")).toEqual([]);
  });

  it("another brand's patterns name none of this brand's references", async () => {
    await saveScanPatterns(batching(svc), SCOPE_B, scanPatterns([reel("TESTb00001", "x"), reel("TESTb00002", "y"), reel("TESTb00003", "z")], "TEST cafe", NOW));
    const b = await loadBrandPatterns(svc, SCOPE_B, W.WB);
    const aIds = new Set((await rowsAs<{ id: string }>(db, { role: "service_role" }, "select id from public.reference_videos where workspace_id = $1", [W.WA])).map((r) => r.id));
    expect(b.flatMap((p) => p.referenceIds ?? []).some((id) => aIds.has(id))).toBe(false);
  });
});

describe("a competitor Reel's look is one shared row under its public key (5d, stand-ins)", () => {
  const caption = { role: "caption", frames: [0], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high" };
  const answerFor = (prompt: string, frames: TakenFrame[]): unknown => {
    const each = frames.map((_, i) => i);
    const whole: Record<LookKind, unknown> = {
      typography: { hasText: true, elements: [caption] },
      composition: { frames: each.map((frame) => ({ frame, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) },
      techniques: { frames: each.map((frame) => ({ frame, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) },
      color: { palette: ["#c8a064"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "medium" },
    };
    return Object.fromEntries(LOOK_KINDS.filter((k) => prompt.includes(`"${k}":`)).map((k) => [k, whole[k]]));
  };
  const MEASURED = { durationSec: 12, cutTimes: [3, 7], cutScanSec: 12 };
  const stills = (times: number[]): TakenFrame[] => times.map((atSec) => ({ atSec, media_type: "image/jpeg", data: "VEVTVA==" }));
  const looking = () => {
    const ask = vi.fn(async (prompt: string, frames: TakenFrame[]) => ({ answer: answerFor(prompt, frames), model: "claude-sonnet-5-5", usage: { input_tokens: 7000, output_tokens: 400 } }));
    const d: CompetitorLookDeps = { svc, askWithin: () => ask, model: "claude-sonnet-5-5", leftMs: () => 200_000, now: () => NOW };
    return { d, ask };
  };
  beforeAll(() => { vi.stubEnv("EDITING_DNA_LOOK", "1"); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it("looked at once for every brand: the second brand is given the same row and nobody pays again", async () => {
    const { planFrames } = await import("@/lib/editingDna/framePlan");
    const taken = stills(planFrames(MEASURED).frames.map((f) => f.atSec));
    const first = looking();
    expect((await lookAtCompetitorReel(first.d, { shortCode: "TESTa00001", measurements: MEASURED, taken })).status).toBe("seen");
    expect(first.ask).toHaveBeenCalledTimes(1);
    expect(budget.add).toHaveBeenCalledTimes(1);
    const second = looking();
    expect((await lookAtCompetitorReel(second.d, { shortCode: "TESTa00001", measurements: MEASURED, taken })).status).toBe("nothing_open");
    expect(second.ask).not.toHaveBeenCalled();
    const read = await readCompetitorLook(svc, "TESTa00001");
    expect(read?.key).toBe("ig:TESTa00001");
    expect(read?.typography).toMatchObject({ hasText: true });
    expect(read?.composition?.frames.length).toBeGreaterThan(0);
    expect(await readCompetitorLook(svc, "TESTnever1")).toEqual({ key: "ig:TESTnever1", typography: null, composition: null });
  });

  it("the shared row holds nothing about any brand, and no customer session can read it", async () => {
    const rows = await rowsAs<{ video_key: string; owner_id: string | null }>(db, { role: "service_role" }, "select video_key, owner_id from public.video_observations where video_key = 'ig:TESTa00001'");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.owner_id === null)).toBe(true);
    const cols = (await rowsAs<{ column_name: string }>(db, { role: "service_role" }, "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'video_observations'")).map((c) => c.column_name);
    expect(cols.some((c) => /workspace|brand|preference/.test(c))).toBe(false);
    for (const uid of [U.A, U.B]) expect(await rowsAs(db, { role: "authenticated", uid }, "select video_key from public.video_observations").catch(() => [])).toEqual([]);
  });
});
