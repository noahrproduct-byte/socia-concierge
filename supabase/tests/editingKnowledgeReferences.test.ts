// Phase 5 (competitive editing intelligence) on the real migrations (PGlite): a niche scan's studied Reels, a trend
// watch's watched Reels and a started "make a video like this" Reel become the brand's reference videos, its patterns
// name them, no row crosses brands, each source's retention holds, and a competitor Reel's look is one shared row
// under its public key that holds nothing about any brand, paid for once for every brand. Every Reel, still and model answer here
// is made up ("TEST"): nothing is fetched and nothing is paid for.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

const budget = { spent: vi.fn(async (_job: string) => false), add: vi.fn(async (_micros: number) => undefined) };
vi.mock("@/lib/jobBudget", async (orig) => ({ ...(await orig<typeof import("@/lib/jobBudget")>()), jobBudgetSpent: (job: string) => budget.spent(job), addJobSpend: (m: number) => budget.add(m) }));

import { listReferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { removeStaleReferences, removeStaleScanReferences, saveReferences, saveScanReferences, saveStartedReference, saveWatchReferences } from "@/lib/editingKnowledge/references/save";
import { lookAtCompetitorReel, readCompetitorLook, type CompetitorLookDeps } from "@/lib/editingKnowledge/references/look";
import { LOOK_MARK } from "@/lib/editingKnowledge/references/lookMap";
import { runScanLooks, scanLookQueue, type ScanLookState } from "@/lib/editingKnowledge/references/scanLook";
import type { Watch } from "@/lib/trendWatch";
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
// Marker strings in every free-text field the scan holds: none may reach a saved row.
const MARKERS = ["MARKERNAME", "MARKERSCREEN", "MARKERSTYLE", "MARKERFRAMING", "MARKERCAPTION", "MARKERBASIS"];
const reel = (code: string, handle: string, over: Partial<WatchedReel> = {}): WatchedReel => ({
  id: code, url: `https://www.instagram.com/reel/${code}/`, platform: "instagram", account: `MARKERNAME ${handle}`, handle, thumb: null, caption: "MARKERCAPTION", publishedAt: "2026-12-01T09:00:00.000Z",
  views: 9000, likes: 400, comments: 12, multiplier: 2, basis: "MARKERBASIS", proven: true, format: "process",
  onScreenText: "MARKERSCREEN watch this", textSeen: true, hook: "watch this", cta: { kind: "none", text: null }, textStyle: "MARKERSTYLE bold", framing: "MARKERFRAMING close", read: "frames", editing: EDIT, ...over,
});
const WATCHED_A = [
  reel("TESTa00001", "test_one"), reel("TESTa00002", "test_two"), reel("TESTa00003", "test_three"),
  reel("TESTa00004", "test_slow", { weak: true, proven: false, multiplier: 0.4 }),
  reel("TESTa00005", "test_caption", { read: "caption", editing: null, onScreenText: null }),
  reel("TESTy00001", "test_yt", { platform: "youtube", url: "https://www.youtube.com/shorts/TESTy00001" }),
];
const refRows = (ws: string) => rowsAs<Record<string, unknown> & { id: string; content_url: string }>(db, { role: "service_role" }, "select * from public.reference_videos where workspace_id = $1 order by content_url", [ws]);
// The switch as a cut reads it (lib/editingKnowledge/flag.ts): the master setting, and the owner on the account list.
const listAccount = (uid: string) => db.query("insert into public.editing_knowledge_accounts (user_id, note) values ($1, 'TEST') on conflict do nothing", [uid]);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);
afterAll(() => { vi.unstubAllEnvs(); });

describe("the knowledge switch decides whether a scan writes any reference", () => {
  it("off on the server: nothing is written, even for a listed account", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    await listAccount(U.A);
    const r = await saveScanReferences(jobCtx(U.A, W.WA), WATCHED_A, "TEST pizza", NOW);
    expect([r.on, r.created]).toEqual([false, 0]);
    expect(await refRows(W.WA)).toEqual([]);
  });

  it("on on the server but the account not listed: nothing is written", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const r = await saveScanReferences(jobCtx(U.B, W.WB), WATCHED_A, "TEST cafe", NOW);
    expect([r.on, r.created]).toEqual([false, 0]);
    expect(await refRows(W.WB)).toEqual([]);
  });
});

describe("a niche scan leaves reference rows for its own brand (5a, 5b)", () => {
  let ids: Map<string, string>;
  beforeAll(async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const r = await saveScanReferences(jobCtx(U.A, W.WA), WATCHED_A, "TEST pizza", NOW);
    // Five Instagram Reels; the YouTube Short gives none.
    expect([r.on, r.created, r.failed, r.skipped]).toEqual([true, 5, 0, 0]);
    ids = r.ids;
  });

  it("each with measured pace where the video was measured, no visual value where it was not, and no YouTube Short", async () => {
    const rows = await refRows(W.WA) as unknown as { content_url: string; workspace_id: string; user_id: string; availability: Record<string, boolean>; characteristics: Record<string, unknown>; observations: { basis: string; kind: string }[] }[];
    expect(rows).toHaveLength(5);
    expect(rows.some((r) => r.content_url.includes("youtube"))).toBe(false);
    expect(rows.every((r) => r.workspace_id === W.WA && r.user_id === U.A)).toBe(true);
    const measured = rows.find((r) => r.content_url.includes("TESTa00001"))!;
    expect(measured.characteristics.pacing).toMatchObject({ cutsPerMin: { min: 15, max: 15 }, openingShotSec: { min: 2, max: 2 }, avgShotSec: { min: 3, max: 3 } });
    expect(measured.characteristics.hooks).toEqual({ kinds: ["text"] });
    expect(measured.observations.filter((o) => o.basis === "measured").map((o) => o.kind)).toEqual(["shot", "shot", "shot", "shot"]);
    const captionOnly = rows.find((r) => r.content_url.includes("TESTa00005"))!;
    expect([captionOnly.availability.footage, captionOnly.characteristics, captionOnly.observations]).toEqual([false, {}, []]);
  });

  it("no account name, no words on screen, no caption and no model description is in a saved row or its history", async () => {
    const saved = JSON.stringify(await refRows(W.WA));
    const history = JSON.stringify(await rowsAs(db, { role: "service_role" }, "select * from public.editing_knowledge_history where library = 'references'"));
    for (const m of MARKERS) { expect(saved, m).not.toContain(m); expect(history, m).not.toContain(m); }
    // No account handle either: the link is rebuilt from the Reel's code.
    for (const h of ["test_one", "test_two", "test_three"]) { expect(saved, h).not.toContain(h); expect(history, h).not.toContain(h); }
    expect((await refRows(W.WA)).every((r) => r.account_handle === null && r.account_name === null)).toBe(true);
  });

  it("the database refuses a visual value without footage, whatever writes it", async () => {
    const r = await refused(db, { role: "service_role" },
      `insert into public.reference_videos (user_id, workspace_id, platform, content_url, availability, characteristics, source)
       values ($1, $2, 'instagram', 'https://www.instagram.com/reel/TESTbad001/', '{"metadata":true,"thumbnail":true,"footage":false,"audio":false,"transcript":false}'::jsonb, '{"pacing":{"avgShotSec":{"min":2,"max":2}}}'::jsonb, 'competitor')`, [U.A, W.WA]);
    expect(r.refused).toBe(true);
  });

  it("the patterns name the references they were counted from and what went against them (5c)", async () => {
    expect(await saveScanPatterns(batching(svc), SCOPE_A, scanPatterns(WATCHED_A, "TEST pizza", NOW, ids), { sourced: true })).toBe(true);
    const [p] = (await loadBrandPatterns(svc, SCOPE_A, W.WA)).filter((x) => x.source === "scan");
    // Five did better than usual (one read from its caption only, so not measured; one a YouTube Short, counted as on
    // main but with no reference, so no id); one went against it.
    expect(p.observed).toMatchObject({ reels: 5, measured: 4 });
    expect(p.referenceIds).toEqual(["TESTa00001", "TESTa00002", "TESTa00003", "TESTa00005", "TESTa00004"].map((c) => ids.get(`https://www.instagram.com/reel/${c}/`)));
    expect(p.contradictions?.map((c) => c.account)).toEqual(["@test_slow"]);
  });

  it("a second scan replaces the first: only its own references are left, and its patterns name only those", async () => {
    const second = [reel("TESTa00002", "test_two"), reel("TESTc00001", "test_c1"), reel("TESTc00002", "test_c2")];
    const r = await saveScanReferences(jobCtx(U.A, W.WA), second, "TEST pizza", NOW);
    expect([r.created, r.existing]).toEqual([2, 1]);
    // As the scan does it: the new patterns first, then the last scan's references go.
    expect(await saveScanPatterns(batching(svc), SCOPE_A, scanPatterns(second, "TEST pizza", NOW, r.ids), { sourced: true })).toBe(true);
    expect(await removeStaleScanReferences(jobCtx(U.A, W.WA), r.keep)).toEqual({ removed: 4, failed: 0, left: 0 });
    const rows = await refRows(W.WA);
    expect(rows.map((x) => x.content_url)).toEqual(["TESTa00002", "TESTc00001", "TESTc00002"].map((c) => `https://www.instagram.com/reel/${c}/`));
    // The one Reel in both scans kept its row and id.
    expect(r.ids.get("https://www.instagram.com/reel/TESTa00002/")).toBe(ids.get("https://www.instagram.com/reel/TESTa00002/"));
    const live = new Set(rows.map((x) => x.id));
    const named = (await loadBrandPatterns(svc, SCOPE_A, W.WA)).filter((x) => x.source === "scan").flatMap((x) => x.referenceIds ?? []);
    expect(named.length).toBeGreaterThan(0);
    expect(named.every((id) => live.has(id))).toBe(true);
  });
});

describe("no row crosses brands (isolation)", () => {
  beforeAll(async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    await listAccount(U.B);
    const r = await saveScanReferences(jobCtx(U.B, W.WB), [reel("TESTa00002", "test_two"), reel("TESTb00001", "test_b")], "TEST cafe", NOW);
    expect(r.created).toBe(2);
  });

  it("the same public Reel is two rows, one per brand, and each brand reads only its own", async () => {
    const A: BrandCtx = { client: pgClient(db, { role: "authenticated", uid: U.A }), ownerId: U.A, workspace: { id: W.WA } };
    const B: BrandCtx = { client: pgClient(db, { role: "authenticated", uid: U.B }), ownerId: U.B, workspace: { id: W.WB } };
    const a = await listReferences(A);
    const b = await listReferences(B);
    expect(a.ok && a.data.every((r) => r.workspaceId === W.WA)).toBe(true);
    expect(b.ok && b.data.map((r) => r.contentUrl).sort()).toEqual(["https://www.instagram.com/reel/TESTa00002/", "https://www.instagram.com/reel/TESTb00001/"]);
    // Even asked straight, a session sees no row of another brand.
    expect(await rowsAs(db, { role: "authenticated", uid: U.B }, "select id from public.reference_videos where workspace_id = $1", [W.WA])).toEqual([]);
    expect(await rowsAs(db, { role: "anon" }, "select id from public.reference_videos").catch(() => [])).toEqual([]);
    // B's replacing scan never removes A's rows.
    expect((await removeStaleScanReferences(jobCtx(U.B, W.WB), [])).removed).toBe(2);
    expect(await refRows(W.WA)).toHaveLength(3);
  });

  it("a scan cannot write a reference into a brand its owner does not own", async () => {
    // The switch check names the workspace's owner; and the writer checks again, as the service role passes the database's guard.
    const r = await saveScanReferences(jobCtx(U.B, W.WA), [reel("TESTx00001", "test_x")], "TEST", NOW);
    expect(r.created).toBe(0);
    expect(await rowsAs(db, { role: "service_role" }, "select id from public.reference_videos where content_url like '%TESTx00001%'")).toEqual([]);
    const direct = await saveReferences(jobCtx(U.B, W.WA), [{ platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTx00002/", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, source: "competitor" }], "TEST");
    expect([direct.created, direct.skipped]).toEqual([0, 1]);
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

describe("a trend watch and a started Reel leave reference rows for their own brand (5a)", () => {
  const watch: Watch = { format: "MARKERWATCH format", opening: "MARKERWATCH opening", editing: "MARKERWATCH cuts", onScreen: ["MARKERSCREEN 3 eggs"], people: "hands only" };
  const watches = (...codes: string[]) => async () => new Map(codes.map((c) => [c, watch] as const));
  const rowsOf = (ws: string, source: string) => rowsAs<{ id: string; content_url: string; source: string; availability: Record<string, boolean>; analysis_status: string; account_handle: string | null }>(db, { role: "service_role" }, "select id, content_url, source, availability, analysis_status, account_handle from public.reference_videos where workspace_id = $1 and source = $2 order by content_url", [ws, source]);
  const session = (uid: string, ws: string): BrandCtx => ({ client: pgClient(db, { role: "authenticated", uid }), ownerId: uid, workspace: { id: ws }, viewerId: uid });
  beforeAll(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it("off on the server: neither writes, and the watches are not even loaded", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const load = vi.fn(watches("TESTw00001"));
    expect((await saveWatchReferences(jobCtx(U.A, W.WA), load, "TEST pizza", NOW)).on).toBe(false);
    expect((await saveStartedReference(session(U.A, W.WA), "TESTs00001", NOW, { svc })).on).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect([...(await rowsOf(W.WA, "discover")), ...(await rowsOf(W.WA, "user_selected"))]).toEqual([]);
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
  });

  it("a trend watch: footage seen by a model, described; no handle and none of the model's words", async () => {
    const r = await saveWatchReferences(jobCtx(U.A, W.WA), watches("TESTw00001", "TESTw00002"), "TEST pizza", NOW);
    expect([r.on, r.created, r.failed]).toEqual([true, 2, 0]);
    const rows = await rowsOf(W.WA, "discover");
    expect(rows.map((x) => [x.content_url, x.availability.footage, x.availability.metadata, x.analysis_status, x.account_handle])).toEqual([
      ["https://www.instagram.com/reel/TESTw00001/", true, false, "partial", null], ["https://www.instagram.com/reel/TESTw00002/", true, false, "partial", null],
    ]);
    expect(JSON.stringify(await refRows(W.WA))).not.toMatch(/MARKER/);
  });

  it("a trend watch run replaces the last run's, and never another source's or another brand's", async () => {
    const r = await saveWatchReferences(jobCtx(U.A, W.WA), watches("TESTw00002", "TESTw00003"), "TEST pizza", NOW);
    expect([r.created, r.existing, r.removed]).toEqual([1, 1, 1]);
    expect((await rowsOf(W.WA, "discover")).map((x) => x.content_url)).toEqual(["TESTw00002", "TESTw00003"].map((c) => `https://www.instagram.com/reel/${c}/`));
    // The scan's references are left alone.
    expect(await rowsOf(W.WA, "competitor")).toHaveLength(3);
    // B's run, with nothing watched, empties B's and leaves A's.
    expect((await saveWatchReferences(jobCtx(U.B, W.WB), watches(), "TEST cafe", NOW)).on).toBe(true);
    expect(await rowsOf(W.WA, "discover")).toHaveLength(2);
    expect(await removeStaleReferences(jobCtx(U.B, W.WB), { source: "discover", keep: [] })).toEqual({ removed: 0, failed: 0, left: 0 });
    expect(await rowsOf(W.WA, "discover")).toHaveLength(2);
  });

  it("a started Reel, written with the person's own session: the link only, pending, recorded as that person", async () => {
    const r = await saveStartedReference(session(U.A, W.WA), "TESTs00001", NOW, { svc });
    expect([r.on, r.created, r.failed]).toEqual([true, 1, 0]);
    const [row] = await rowsOf(W.WA, "user_selected");
    expect([row.content_url, row.availability.metadata, row.availability.footage, row.analysis_status]).toEqual(["https://www.instagram.com/reel/TESTs00001/", false, false, "pending"]);
    const history = await rowsAs<{ changed_by: string; change: string }>(db, { role: "service_role" }, "select changed_by, change from public.editing_knowledge_history where library = 'references' and entry_id = $1", [row.id]);
    expect(history).toEqual([{ changed_by: U.A, change: "create" }]);
  });

  it("a started Reel older than 30 days goes with the next write; the one just started stays", async () => {
    await db.query("update public.reference_videos set discovered_at = $3 where workspace_id = $1 and content_url = $2", [W.WA, "https://www.instagram.com/reel/TESTs00001/", new Date(NOW.getTime() - 31 * 86_400_000).toISOString()]);
    const r = await saveStartedReference(session(U.A, W.WA), "TESTs00002", NOW, { svc });
    expect([r.created, r.removed]).toEqual([1, 1]);
    expect((await rowsOf(W.WA, "user_selected")).map((x) => x.content_url)).toEqual(["https://www.instagram.com/reel/TESTs00002/"]);
  });

  it("brand B can neither write into, read nor remove brand A's references", async () => {
    // B's own session naming A's workspace: the owner check refuses before anything is written.
    const intoA = await saveStartedReference({ ...session(U.B, W.WA), ownerId: U.B }, "TESTs00009", NOW, { svc });
    expect(intoA.created).toBe(0);
    expect(await rowsAs(db, { role: "service_role" }, "select id from public.reference_videos where content_url like '%TESTs00009%'")).toEqual([]);
    expect(await rowsAs(db, { role: "authenticated", uid: U.B }, "select id from public.reference_videos where workspace_id = $1", [W.WA])).toEqual([]);
    const before = (await refRows(W.WA)).length;
    expect((await removeStaleReferences(session(U.B, W.WB), { source: "user_selected", keep: [], now: new Date(NOW.getTime() + 400 * 86_400_000) })).removed).toBe(0);
    expect((await refRows(W.WA)).length).toBe(before);
  });
});

describe("the scan's competitor look: once per public Reel for every brand, onto each brand's own reference (5d, stand-ins)", () => {
  const VIDEO = "https://scontent.cdninstagram.com/v/TEST.mp4";
  const answer = (prompt: string, n: number): unknown => {
    const each = Array.from({ length: n }, (_, i) => i);
    const whole: Record<LookKind, unknown> = {
      typography: { hasText: true, elements: [{ role: "caption", frames: [0], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high" }] },
      composition: { frames: each.map((frame) => ({ frame, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) },
      techniques: { frames: each.map((frame) => ({ frame, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) },
      color: { palette: ["#c8a064"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "medium" },
    };
    return Object.fromEntries(LOOK_KINDS.filter((k) => prompt.includes(`"${k}":`)).map((k) => [k, whole[k]]));
  };
  const ask = vi.fn(async (prompt: string, frames: TakenFrame[]) => ({ answer: answer(prompt, frames.length), model: "claude-sonnet-5-5", usage: { input_tokens: 7000, output_tokens: 400 } }));
  const stills = vi.fn(async (_video: string, times: number[]): Promise<TakenFrame[]> => times.map((atSec) => ({ atSec, media_type: "image/jpeg", data: "VEVTVA==" })));
  // svc is made in the file's beforeAll: read when a step runs, not when this block is defined.
  const lookDeps = { access: async () => true, get look() { return { svc, askWithin: () => ask, model: "claude-sonnet-5-5", leftMs: () => 65_000, now: () => NOW }; }, stills };
  const scanned = (code: string, handle: string) => reel(code, handle, { video: VIDEO });
  const observationRows = (key: string) => rowsAs<{ owner_id: string | null; status: string }>(db, { role: "service_role" }, "select owner_id, status from public.video_observations where video_key = $1", [key]);
  const refOf = (ws: string, code: string) => rowsAs<{ id: string; characteristics: Record<string, Record<string, unknown>>; observations: { kind: string; basis: string; text: string }[]; limitations: string[] }>(db, { role: "service_role" }, "select id, characteristics, observations, limitations from public.reference_videos where workspace_id = $1 and content_url = $2", [ws, `https://www.instagram.com/reel/${code}/`]).then((r) => r[0]);
  const queueFor = async (owner: string, ws: string, code: string, handle: string): Promise<ScanLookState> => {
    const refs = await saveScanReferences(jobCtx(owner, ws), [scanned(code, handle)], "TEST", NOW);
    expect(refs.on).toBe(true);
    return { queue: scanLookQueue([scanned(code, handle)], refs.ids)!, reasons: {} };
  };
  beforeAll(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
  afterAll(() => { vi.unstubAllEnvs(); });

  it("with the look setting off (every server today): nothing is queued, asked, taken or changed", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "");
    budget.add.mockClear();
    const refs = await saveScanReferences(jobCtx(U.A, W.WA), [scanned("TESTp00009", "test_p")], "TEST", NOW);
    expect(scanLookQueue([scanned("TESTp00009", "test_p")], refs.ids)).toBeNull();
    const before = await refOf(W.WA, "TESTp00009");
    const st = await runScanLooks(jobCtx(U.A, W.WA), { queue: scanLookQueue([scanned("TESTp00009", "test_p")], refs.ids, () => true)!, reasons: {} }, lookDeps);
    expect(st.reasons).toEqual({ setting_off: 1 });
    expect(await refOf(W.WA, "TESTp00009")).toEqual(before);
    expect(await observationRows("ig:TESTp00009")).toEqual([]);
    for (const f of [ask, stills, budget.add]) expect(f).not.toHaveBeenCalled();
  });

  it("two brands' scans study the same Reel: the model is asked once, the day's job total counted once, and both references gain the look", async () => {
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    budget.add.mockClear();
    const a = await runScanLooks(jobCtx(U.A, W.WA), await queueFor(U.A, W.WA, "TESTp00001", "test_p"), lookDeps);
    const b = await runScanLooks(jobCtx(U.B, W.WB), await queueFor(U.B, W.WB, "TESTp00001", "test_p"), lookDeps);
    expect(a.reasons).toEqual({ look_seen: 1, mapped: 1 });
    // B's look found it on record: nothing was taken or asked for B.
    expect(b.reasons).toEqual({ mapped: 1 });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(stills).toHaveBeenCalledTimes(1);
    expect(budget.add).toHaveBeenCalledTimes(1);
    for (const ws of [W.WA, W.WB]) {
      const ref = await refOf(ws, "TESTp00001");
      expect(ref.characteristics.captions.seen).toMatchObject({ weight: "bold", grouping: "two_or_three_words" });
      expect(ref.characteristics.composition.seen).toMatchObject({ framing: "close_up" });
      const mine = ref.observations.filter((o) => o.text.startsWith(LOOK_MARK));
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((o) => o.basis === "described" && /a model/.test(o.text) && /confidence/.test(o.text))).toBe(true);
      // The measured pace is still measured, and nothing of the look is.
      expect(ref.observations.filter((o) => o.basis === "measured").every((o) => o.kind === "shot")).toBe(true);
    }
    // A scan of A again: nothing new to pay for and nothing changed on the reference.
    const again = await runScanLooks(jobCtx(U.A, W.WA), await queueFor(U.A, W.WA, "TESTp00001", "test_p"), lookDeps);
    expect(again.reasons).toEqual({ unchanged: 1 });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("the shared rows hold nothing about either brand, and neither brand's session can read them", async () => {
    const rows = await observationRows("ig:TESTp00001");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.owner_id === null && r.status === "ok")).toBe(true);
    const all = JSON.stringify(await rowsAs(db, { role: "service_role" }, "select * from public.video_observations where video_key = 'ig:TESTp00001'"));
    for (const id of [U.A, U.B, W.WA, W.WB, "test_p"]) expect(all, id).not.toContain(id);
    for (const uid of [U.A, U.B]) expect(await rowsAs(db, { role: "authenticated", uid }, "select video_key from public.video_observations").catch(() => [])).toEqual([]);
  });

  it("the knowledge switch off for the account at the step: nothing is asked or written", async () => {
    ask.mockClear();
    const st = await queueFor(U.A, W.WA, "TESTp00002", "test_p");
    const out = await runScanLooks(jobCtx(U.A, W.WA), st, { ...lookDeps, access: async () => false });
    expect(out.reasons).toEqual({ switch_off: 1 });
    expect(ask).not.toHaveBeenCalled();
    expect(await observationRows("ig:TESTp00002")).toEqual([]);
  });
});
