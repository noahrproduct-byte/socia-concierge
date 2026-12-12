// A run of Personal Editing DNA (lib/editingDna/run.ts) on the real migrations (PGlite), with the service-role
// client the server uses. No file is fetched and no tool is run: the reader is a stand-in that answers as told, so
// what is tested is the run itself: who holds it, what it writes, and that its progress is a count of rows.
// Every video is synthetic ("TEST").

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { profileView } from "@/lib/editingDna/profileView";
import { RUN, RUN_NOTES, instagramFiles, instagramGone, nothingRead, outcome, runSlice, startRun, type RunDeps } from "@/lib/editingDna/run";
import type { FileReading, ReadResult } from "@/lib/editingDna/readFile";
import { runView } from "@/lib/editingDna/runView";
import { KIND_NOTES } from "@/lib/editingDna/kindPatterns";
import { PATTERN_NOTES } from "@/lib/editingDna/patterns";
import { ROW_BUSY, SAME_ID_OTHER_PLATFORM, brandPatterns, brandPatternsByKind, confirmProfile, getProfile, listVideoForStudy, listVideos, requeueVideo, saveReadFailure, saveVideo, setVideoExcluded, updateProfileAt } from "@/lib/editingDna/store";
import { LISTING_NOTES } from "@/lib/editingDna/types";
import { analysisProgress, readyForReview, type DnaProfile } from "@/lib/editingDna/types";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const brand = (owner: string, ws: string, viewer?: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
const T0 = Date.parse("2026-12-02T15:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms);
const FILE = (id: string) => `https://scontent.cdninstagram.com/v/${id}.mp4`;
const media = (n: number, prefix = "TEST-r") => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${String(i).padStart(2, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(Date.UTC(2026, 10, 1) - i * 86_400_000).toISOString(),
  media_url: FILE(`${prefix}${String(i).padStart(2, "0")}`), like_count: 10 + i, comments_count: 1, insights: { views: 500 + i * 10 },
}));
const sources = (n: number, prefix?: string) => ({ instagram: { media: media(n, prefix), collectedAt: new Date(T0 - 60_000).toISOString() } });
const whole = (url: string, over: Partial<FileReading> = {}): ReadResult => ({ ok: true, data: {
  status: "completed", fingerprint: Buffer.from(url).toString("hex").padEnd(64, "0").slice(-64), had: { footage: true, audio: true },
  measurements: { durationSec: 12, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true, silenceShare: 0.2 },
  limitations: ["TEST cuts are found where the picture changes sharply"], cost: { seconds: 1.5, bytes: 1000 }, ...over } });
/** A reader that answers each address as told (default: a whole reading), and remembers what it was asked. */
const reader = (answers: Record<string, ReadResult | ((url: string) => ReadResult | Promise<ReadResult>)> = {}) => {
  const asked: string[] = [];
  const read: RunDeps["read"] = async (url) => { asked.push(url); const a = Object.entries(answers).find(([k]) => url.includes(k))?.[1]; return typeof a === "function" ? a(url) : a ?? whole(url); };
  return { read, asked };
};
const deps = (n: number, r: ReturnType<typeof reader>, ms: number, prefix?: string, over: Partial<RunDeps> = {}): RunDeps => ({ read: r.read, fileFor: instagramFiles(media(n, prefix)), now: () => at(ms), ...over });
const profile = async (b: BrandCtx): Promise<DnaProfile> => { const p = await getProfile(b); if (!p.ok || !p.data) throw new Error("no profile"); return p.data; };
const newBrand = async (id: string, owner: string = U.B) => { await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST run', false)`, [id, owner]); return brand(owner, id, owner); };
const statuses = async (b: BrandCtx) => { const v = await listVideos(b); if (!v.ok) throw new Error(v.error); return v.data.map((x) => x.analysisStatus).sort(); };
/** Runs pick-ups, each later than the lease, until the run ends; returns how many it took. */
const toTheEnd = async (b: BrandCtx, n: number, r: ReturnType<typeof reader>, prefix?: string, from = 1) => {
  for (let i = from; i < from + 20; i++) {
    const s = await runSlice(b, deps(n, r, i * 300_000, prefix));
    if (!s.ok) throw new Error(s.error);
    if (!s.data.ran) throw new Error(`pick-up ${i} did not run: ${s.data.reason}`);
    if (s.data.ended) return { slices: i - from + 1, last: s.data };
  }
  throw new Error("the run did not end");
};

/**
 * The service client, with `hook` run just before a chosen write reaches the database: what someone else does
 * between this code's read and its write. `when` picks the write by table, kind and what is being written.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hooked = (when: (table: string, op: "update" | "upsert", row: any) => boolean, hook: () => Promise<unknown>, times = 1): any => {
  let left = times;
  return {
    rpc: svc.rpc.bind(svc),
    from(table: string) {
      const q = svc.from(table);
      for (const op of ["update", "upsert"] as const) {
        const real = q[op].bind(q);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        q[op] = (...args: any[]) => {
          const w = real(...args);
          if (left > 0 && when(table, op, args[0])) {
            // However the write is awaited (as one row, as maybe one row, or as it is), the hook runs first, once.
            const before = async () => { if (left > 0) { left--; await hook(); } };
            for (const how of ["maybeSingle", "single"] as const) { const run = w[how].bind(w); w[how] = async () => { await before(); return run(); }; }
            const then = w.then.bind(w);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            w.then = (ok: any, bad: any) => before().then(() => new Promise((res, rej) => then(res, rej))).then(ok, bad);
          }
          return w;
        };
      }
      return q;
    },
  };
};

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("starting a run", () => {
  const ws = "99999999-3333-4000-8000-000000000001";

  it("takes the run, lists the sample as rows, and leaves it waiting with progress that counts what was done", async () => {
    const b = await newBrand(ws);
    const started = await startRun(b, sources(30), { now: at(0) });
    if (!started.ok) throw new Error(started.error);
    if (!started.data.started) throw new Error("not started");
    expect([started.data.listed, started.data.toRead, started.data.refused]).toEqual([15, 15, []]);
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisStartedAt, p.analysisFinishedAt, p.analysisError]).toEqual(["queued", at(0).toISOString(), null, null]);
    expect(analysisProgress.safeParse(p.progress).success).toBe(true);
    expect(p.progress!.steps.retrieving).toMatchObject({ state: "done", done: 30, total: 30, note: "30 videos found: instagram 30." });
    expect(p.progress!.steps.sampling).toMatchObject({ state: "done", done: 15, total: 30, note: "15 of 30 videos listed to study." });
    expect(p.progress!.steps.footage).toEqual({ state: "waiting", done: 0, total: 15 });
    for (const s of ["audio", "patterns", "profile", "recommendations", "review"] as const) expect(p.progress!.steps[s]).toEqual({ state: "waiting" });
    expect([p.sampling.chosenTotal, p.sampling.considered]).toEqual([15, 30]);
    expect(await statuses(b)).toEqual(Array(15).fill("pending"));
    // Nothing has been read, so nothing is counted as cost and the profile cannot be confirmed.
    expect(p.cost).toEqual({});
    expect((await confirmProfile(b)).ok).toBe(false);
  });

  it("a run already under way is left alone, whoever asks and however long it has waited to be picked up", async () => {
    const b = brand(U.B, ws, U.B);
    const before = await profile(b);
    for (const ms of [1000, RUN.leaseMs * 3]) {
      const again = await startRun(b, sources(30), { now: at(ms) });
      expect(again.ok && again.data).toEqual({ started: false, reason: "already_running" });
    }
    expect(await profile(b)).toEqual(before);
  });

  it("while a start is still listing its sample the run is held: a pick-up that arrives then leaves it alone", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000014");
    let arrived: unknown;
    const r = reader();
    // Just before the first video is listed, a pick-up comes along.
    const starting = { ...b, client: hooked((table, op) => table === "editing_dna_videos" && op === "upsert", async () => { arrived = await runSlice(b, deps(5, r, 500)); }) };
    const started = await startRun(starting, sources(5), { now: at(0) });
    expect(arrived).toMatchObject({ ok: true, data: { ran: false, reason: "held" } });
    expect(r.asked).toEqual([]);
    expect(started.ok && started.data.started && [started.data.listed, started.data.toRead]).toEqual([5, 5]);
    expect((await profile(b)).analysisStatus).toBe("queued");
  });

  it("two starts at the same moment make one run", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000002");
    const [x, y] = await Promise.all([startRun(b, sources(12), { now: at(0) }), startRun(b, sources(12), { now: at(0) })]);
    if (!x.ok || !y.ok) throw new Error("setup");
    expect([x.data.started, y.data.started].sort()).toEqual([false, true]);
    expect(await statuses(b)).toEqual(Array(12).fill("pending"));
    expect((await profile(b)).analysisStatus).toBe("queued");
  });
});

describe("picking a run up", () => {
  const ws = "99999999-3333-4000-8000-000000000001";
  const b = () => brand(U.B, ws, U.B);

  it("reads a few files, saves each reading on its row, and leaves the run waiting with the count as the rows stand", async () => {
    const r = reader();
    const s = await runSlice(b(), deps(30, r, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: RUN.sliceVideos, unread: 0, left: 15 - RUN.sliceVideos, ended: false, status: "queued" });
    expect(r.asked).toHaveLength(RUN.sliceVideos);
    const p = await profile(b());
    expect(p.analysisStatus).toBe("queued");
    expect(p.progress!.steps.footage).toMatchObject({ state: "running", done: 4, total: 15, startedAt: at(1000).toISOString() });
    expect(p.progress!.steps.audio).toEqual({ state: "waiting" });
    expect([p.progress!.slices, p.progress!.cost]).toEqual([1, { seconds: 6, bytes: 4000 }]);
    // The run's cost is not on the profile's total until the run ends.
    expect(p.cost).toEqual({});
    const rows = await listVideos(b());
    if (!rows.ok) throw new Error(rows.error);
    const read = rows.data.filter((v) => v.analysisStatus === "completed");
    expect(read).toHaveLength(4);
    expect(read.every((v) => v.access === "audiovisual" && v.measurements.cuts === 2 && v.cost.seconds === 1.5 && v.sampleReasons.length > 0 && v.metrics.views != null)).toBe(true);
  });

  it("runs to the end over as many pick-ups as it takes, reads each file once, and says which steps are not built", async () => {
    const r = reader();
    const { slices, last } = await toTheEnd(b(), 30, r);
    expect([slices, last]).toEqual([3, { ran: true, read: 3, unread: 0, left: 0, ended: true, status: "completed" }]);
    expect(new Set(r.asked).size).toBe(11);
    const p = await profile(b());
    expect([p.analysisStatus, p.analysisError, p.analysisFinishedAt]).toEqual(["completed", null, at(3 * 300_000).toISOString()]);
    expect(analysisProgress.safeParse(p.progress).success).toBe(true);
    expect(p.progress!.steps.footage).toMatchObject({ state: "done", done: 15, total: 15, note: "15 of 15 files read." });
    expect(p.progress!.steps.audio).toMatchObject({ state: "done", done: 15, total: 15 });
    // Patterns were really looked for, in the rows the run had just read, and the step says what was found then.
    expect(p.progress!.steps.patterns).toEqual({ state: "done", done: 13, total: 13, startedAt: at(3 * 300_000).toISOString(), endedAt: at(3 * 300_000).toISOString(), note: "Looked at 13 measures of length, pace, picture and sound across 15 videos: 8 with a usual value, 0 that vary, 5 with too few videos to say." });
    for (const s of ["profile", "recommendations"] as const) expect(p.progress!.steps[s]).toMatchObject({ state: "skipped", note: RUN_NOTES.notBuilt });
    expect(p.progress!.steps.review).toMatchObject({ state: "skipped", note: RUN_NOTES.noReview });
    // Nothing is called ready for review: there is no profile to review yet.
    expect(readyForReview(p.progress)).toBe(false);
    // The whole run's cost is on the profile's total once: 15 files at 1.5 s and 1,000 bytes.
    expect(p.cost).toMatchObject({ seconds: 22.5, bytes: 15000, runs: 1, lastRun: { seconds: 22.5, bytes: 15000 } });
    expect(await statuses(b())).toEqual(Array(15).fill("completed"));
    // With videos actually read, the profile can be confirmed.
    expect((await confirmProfile(b())).ok).toBe(true);
    // And there is nothing left to pick up.
    expect((await runSlice(b(), deps(30, r, 99 * 300_000))).ok && (await runSlice(b(), deps(30, r, 99 * 300_000)))).toMatchObject({ data: { ran: false, reason: "no_run" } });
  });

  it("a second run does not read again what was read: it ends at once and says nothing was left", async () => {
    const r = reader();
    const again = await startRun(b(), sources(30), { now: at(50 * 300_000) });
    if (!again.ok || !again.data.started) throw new Error("not started");
    expect([again.data.listed, again.data.toRead]).toEqual([15, 0]);
    const p = again.data.profile;
    expect([p.analysisStatus, p.progress!.steps.footage]).toEqual(["completed", { state: "skipped", note: RUN_NOTES.nothingToRead, endedAt: at(50 * 300_000).toISOString() }]);
    expect(r.asked).toEqual([]);
    // No new cost: the total and the count of runs that cost something are as they were.
    expect(p.cost).toMatchObject({ seconds: 22.5, runs: 1 });
  });
});

describe("who holds a run", () => {
  it("a run someone is working on is not picked up; one not heard from for the lease is", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000003");
    await startRun(b, sources(6), { now: at(0) });
    // A pick-up takes the run and, mid-file, another one comes along.
    let inner: unknown;
    const slow = reader({ "TEST-r00": async (url) => { inner = await runSlice(b, deps(6, reader(), 5000)); return whole(url); } });
    const first = await runSlice(b, deps(6, slow, 1000));
    expect(inner).toMatchObject({ ok: true, data: { ran: false, reason: "held" } });
    expect(first.ok && first.data).toMatchObject({ ran: true, read: 4, left: 2, status: "queued" });
    // A pick-up that died mid-run leaves the run "running". Until the lease has passed it is held; after, it is taken.
    await db.query(`update public.editing_dna_profiles set analysis_status = 'running' where workspace_id = $1`, [b.workspace!.id]);
    const heard = Date.parse((await profile(b)).progress!.updatedAt) - T0;
    expect((await runSlice(b, deps(6, reader(), heard + RUN.leaseMs - 1))).ok && (await runSlice(b, deps(6, reader(), heard + RUN.leaseMs - 1)))).toMatchObject({ data: { ran: false, reason: "held" } });
    const taken = await runSlice(b, deps(6, reader(), heard + RUN.leaseMs));
    expect(taken.ok && taken.data).toMatchObject({ ran: true, read: 2, left: 0, ended: true, status: "completed" });
  });

  it("two pick-ups at the same moment: one has the run, the other finds it held, and no file is read twice", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000004");
    await startRun(b, sources(4), { now: at(0) });
    const r = reader();
    const [x, y] = await Promise.all([runSlice(b, deps(4, r, 1000)), runSlice(b, deps(4, r, 1000))]);
    if (!x.ok || !y.ok) throw new Error("setup");
    expect([x.data.ran, y.data.ran].sort()).toEqual([false, true]);
    expect(r.asked.length).toBe(new Set(r.asked).size);
    expect((await profile(b)).cost).toMatchObject({ runs: 1, seconds: 6 });
  });

  it("a pick-up that was too slow and lost the run stops writing: the run's progress and cost are the other's", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000005");
    await startRun(b, sources(3), { now: at(0) });
    const other = reader();
    let took: unknown;
    // While the first pick-up is still on its first file, the lease passes and another pick-up takes the run and ends it.
    const slow = reader({ "TEST-r00": async (url) => { took = await runSlice(b, deps(3, other, 1000 + RUN.leaseMs)); return whole(url, { cost: { seconds: 99, bytes: 1 } }); } });
    const first = await runSlice(b, deps(3, slow, 1000));
    expect(took).toMatchObject({ ok: true, data: { ran: true, ended: true, status: "completed", read: 3 } });
    expect(first.ok && first.data).toEqual({ ran: false, reason: "held" });
    // It stopped at once: it did not go on to the files it had meant to read.
    expect(slow.asked).toHaveLength(1);
    const p = await profile(b);
    // Ended once, by the pick-up that held it. The slow one's 99 seconds are on its video's row (it did read the
    // file) but not on the run: the run was no longer its to write.
    expect([p.analysisStatus, p.cost.runs, p.cost.seconds, p.progress!.slices]).toEqual(["completed", 1, 4.5, 2]);
    expect(await statuses(b)).toEqual(Array(3).fill("completed"));
  });
});

describe("a run lost at the very end", () => {
  it("is not ended twice and its cost is not added twice", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000015");
    await startRun(b, sources(2), { now: at(0) });
    // This pick-up reads both files. Just before it writes the end of the run, the profile is changed by someone
    // else (as another pick-up taking the run would), so its last write does not land.
    const bump = () => db.query(`update public.editing_dna_profiles set analysis_error = 'TEST changed by another' where workspace_id = $1`, [b.workspace!.id]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ending = { ...b, client: hooked((table, op, row: any) => table === "editing_dna_profiles" && op === "update" && row.analysis_finished_at != null, bump) };
    const s = await runSlice(ending, deps(2, reader(), 1000));
    expect(s.ok && s.data).toEqual({ ran: false, reason: "held" });
    const p = await profile(b);
    // Not ended by the pick-up that lost it, and nothing added to the profile's total by it.
    expect([p.analysisStatus, p.analysisFinishedAt, p.analysisError, p.cost]).toEqual(["running", null, "TEST changed by another", {}]);
    // The readings themselves are kept, each on its row, with its own cost.
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.map((v) => [v.analysisStatus, v.cost.seconds])).toEqual([["completed", 1.5], ["completed", 1.5]]);
    // Whoever picks the run up next ends it, once, with the cost the run had measured.
    const next = await runSlice(b, deps(2, reader(), 1000 + RUN.leaseMs));
    expect(next.ok && next.data).toEqual({ ran: true, read: 0, unread: 0, left: 0, ended: true, status: "completed" });
    expect((await profile(b)).cost).toMatchObject({ runs: 1, seconds: 3, bytes: 2000 });
  });
});

describe("files that cannot be read", () => {
  it("each is recorded with its reason and cost, the others are read, and the run says it is partial", async () => {
    // One post is held with no file at all; the others are answered as below.
    const files = instagramFiles(media(6).map((m) => (m.id === "TEST-r00" ? { ...m, media_url: undefined } : m)));
    const b2 = await newBrand("99999999-3333-4000-8000-000000000007");
    await startRun(b2, sources(6), { now: at(0) });
    const r2 = reader({
      "TEST-r01": { ok: false, reason: "fetch_failed", detail: "The file could not be fetched (status 403).", cost: { seconds: 0.2 } },
      "TEST-r02": { ok: false, reason: "not_allowed", detail: "SOCIA may not fetch a file from this address.", cost: { seconds: 0 } },
      "TEST-r03": { ok: false, reason: "undecodable", detail: "The file's picture could not be decoded to the end, so it was not measured.", cost: { seconds: 2, bytes: 500 } },
      // A reading the row cannot hold: called completed without being whole.
      "TEST-r04": (url) => whole(url, { measurements: { durationSec: 12 } }),
      "TEST-r05": (url) => whole(url, { status: "partial", had: { footage: true, audio: false }, measurements: { durationSec: 12, cutTimes: [], cuts: 0, avgShotSec: 12, hasAudio: true }, limitations: ["TEST the sound could not be read"] }),
    });
    const one = await runSlice(b2, { read: r2.read, fileFor: files, now: () => at(300_000) });
    expect(one.ok && one.data).toEqual({ ran: true, read: 0, unread: 4, left: 2, ended: false, status: "queued" });
    // The step counts the videos no longer waiting, read or not: four were tried, none was read.
    expect((await profile(b2)).progress!.steps.footage).toMatchObject({ state: "running", done: 4, total: 6 });
    const two = await runSlice(b2, { read: r2.read, fileFor: files, now: () => at(600_000) });
    // What went wrong inside is handed back for the server's log, and only there.
    expect(two.ok && two.data).toEqual({ ran: true, read: 1, unread: 5, left: 0, ended: true, status: "partial", trouble: [expect.stringMatching(/^reading of [0-9a-f-]{36} not kept: A reading is completed only when/)] });
    // The post with no file was never asked for.
    expect(r2.asked.some((u) => u.includes("TEST-r00"))).toBe(false);
    const rows = await listVideos(b2);
    if (!rows.ok) throw new Error(rows.error);
    const by = new Map(rows.data.map((v) => [v.sourceRef, v]));
    expect([by.get("TEST-r00")!.analysisStatus, by.get("TEST-r00")!.limitations]).toEqual(["unavailable", [RUN_NOTES.noFile]]);
    expect([by.get("TEST-r01")!.analysisStatus, by.get("TEST-r01")!.limitations, by.get("TEST-r01")!.cost]).toEqual(["failed", ["The file could not be fetched (status 403)."], { seconds: 0.2 }]);
    expect(by.get("TEST-r02")!.analysisStatus).toBe("unavailable");
    expect([by.get("TEST-r03")!.analysisStatus, by.get("TEST-r03")!.cost]).toEqual(["failed", { seconds: 2, bytes: 500 }]);
    expect(by.get("TEST-r04")!.analysisStatus).toBe("failed");
    // The row says it in plain words; what the store answered is not written on it.
    expect(by.get("TEST-r04")!.limitations).toEqual([RUN_NOTES.notKept]);
    // The file was read, so what that cost is on its row even though the reading could not be kept.
    expect(by.get("TEST-r04")!.cost).toEqual({ seconds: 1.5, bytes: 1000 });
    expect([by.get("TEST-r05")!.analysisStatus, by.get("TEST-r05")!.availability.audio]).toEqual(["partial", false]);
    const p = await profile(b2);
    expect([p.analysisStatus, p.analysisError]).toEqual(["partial", null]);
    expect(p.progress!.steps.footage).toMatchObject({ state: "done", done: 6, total: 6, note: "1 of 6 files read." });
    expect(p.progress!.steps.audio).toMatchObject({ state: "done", done: 0, total: 1, note: "Sound was read in 0 of the 1 file read." });
    // Every try's cost is on the run, read or not: 0.2 + 0 + 2 + 1.5 + 1.5.
    expect(p.cost).toMatchObject({ seconds: 5.2, bytes: 2500, runs: 1 });
  });

  it("when none could be read the run has failed and says so; a later run tries them again", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000008");
    await startRun(b, sources(3), { now: at(0) });
    const bad = reader({ "TEST-r": { ok: false, reason: "fetch_failed", detail: "The file could not be fetched.", cost: { seconds: 0.1 } } });
    const s = await runSlice(b, deps(3, bad, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 0, unread: 3, left: 0, ended: true, status: "failed" });
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["failed", RUN_NOTES.noneRead]);
    expect((await confirmProfile(b)).ok).toBe(false);
    // The next run puts them back in line, without the old reason, and this time they are read.
    const again = await startRun(b, sources(3), { now: at(10 * 300_000) });
    expect(again.ok && again.data.started && [again.data.listed, again.data.toRead]).toEqual([3, 3]);
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.every((v) => v.analysisStatus === "pending" && v.limitations.length === 0)).toBe(true);
    const done = await runSlice(b, deps(3, reader(), 11 * 300_000));
    expect(done.ok && done.data).toMatchObject({ read: 3, unread: 0, ended: true, status: "completed" });
    expect((await profile(b)).cost).toMatchObject({ runs: 2, seconds: 4.8 });
  });

  it("when the tool is not there at all the run stops, the videos stay waiting, and nothing is called unreadable", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000009");
    await startRun(b, sources(5), { now: at(0) });
    const first = reader({ "TEST-r01": { ok: false, reason: "no_ffmpeg", detail: "The tool that reads video files is not available here.", cost: { seconds: 0.3 } } });
    const s = await runSlice(b, deps(5, first, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 1, unread: 0, left: 4, ended: true, status: "partial" });
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["partial", RUN_NOTES.noTool]);
    expect(p.progress!.steps.footage).toMatchObject({ state: "failed", done: 1, total: 5, note: RUN_NOTES.noTool });
    expect(p.progress!.steps.audio).toEqual({ state: "waiting" });
    expect(await statuses(b)).toEqual(["completed", "pending", "pending", "pending", "pending"]);
    // What the stopped try measured is on the run's total with the file that was read: 1.5 + 0.3.
    expect(p.cost).toMatchObject({ seconds: 1.8, runs: 1 });
    // With nothing read at all, the same stop is a failed run.
    const c = await newBrand("99999999-3333-4000-8000-00000000000a");
    await startRun(c, sources(2), { now: at(0) });
    const none = await runSlice(c, deps(2, reader({ "TEST-r": { ok: false, reason: "no_ffmpeg", detail: "x", cost: {} } }), 1000));
    expect(none.ok && none.data).toMatchObject({ ended: true, status: "failed", left: 2 });
  });
});

describe("a run that goes on too long", () => {
  it("is stopped after too many pick-ups, with what it read kept, and after too long whatever it read", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000000b");
    await startRun(b, sources(8), { now: at(0) });
    const first = await runSlice(b, deps(8, reader(), 1000));
    expect(first.ok && first.data).toMatchObject({ read: 4, left: 4 });
    // It has somehow been picked up as many times as a run may be.
    await db.query(`update public.editing_dna_profiles set progress = jsonb_set(progress, '{slices}', $2::jsonb) where workspace_id = $1`, [b.workspace!.id, String(RUN.maxSlices)]);
    const r = reader();
    const stopped = await runSlice(b, deps(8, r, 2 * 300_000));
    expect(stopped.ok && stopped.data).toEqual({ ran: true, read: 0, unread: 0, left: 4, ended: true, status: "partial" });
    expect(r.asked).toEqual([]);
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["partial", RUN_NOTES.stopped]);
    expect(p.progress!.steps.footage).toMatchObject({ state: "failed", done: 4, total: 8, note: RUN_NOTES.stopped });
    expect(p.cost).toMatchObject({ runs: 1, seconds: 6 });
    // A run begun longer ago than a run may last is stopped by the next pick-up, and a new start may replace it.
    const c = await newBrand("99999999-3333-4000-8000-00000000000c");
    await startRun(c, sources(3), { now: at(0) });
    const late = await runSlice(c, deps(3, reader(), RUN.maxAgeMs + 1));
    expect(late.ok && late.data).toMatchObject({ ended: true, status: "failed", read: 0, left: 3 });
    const d = await newBrand("99999999-3333-4000-8000-00000000000d");
    await startRun(d, sources(3), { now: at(0) });
    expect((await startRun(d, sources(3), { now: at(RUN.maxAgeMs) })).ok && (await profile(d)).analysisStartedAt).toBe(at(0).toISOString());
    const replaced = await startRun(d, sources(3), { now: at(RUN.maxAgeMs + 1) });
    expect(replaced.ok && replaced.data.started).toBe(true);
    expect((await profile(d)).analysisStartedAt).toBe(at(RUN.maxAgeMs + 1).toISOString());
  });

  it("a pick-up with little time reads what it can and leaves the rest waiting", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000000e");
    await startRun(b, sources(4), { now: at(0) });
    let t = 1000;
    const r = reader({ "TEST-r": (url) => { t += 40_000; return whole(url); } });
    const s = await runSlice(b, { read: r.read, fileFor: instagramFiles(media(4)), now: () => at(t), budgetMs: 60_000 });
    expect(s.ok && s.data).toMatchObject({ ran: true, read: 2, left: 2, ended: false, status: "queued" });
  });
});

describe("what there is to read", () => {
  it("platforms that give no file: the run lists their posts, reads nothing, and says only published details are listed", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000000f");
    const started = await startRun(b, { instagram: null, published: [{ platform: "youtube", collectedAt: at(0).toISOString(), posts: Array.from({ length: 6 }, (_, i) => ({ id: `TEST-y${i}`, views: 100 + i })) }] }, { now: at(0) });
    if (!started.ok || !started.data.started) throw new Error("not started");
    const p = started.data.profile;
    // No file was read, so the run has failed, and says it is because none could be opened: the same as when every file fails.
    expect([p.analysisStatus, p.analysisError, started.data.listed, started.data.toRead]).toEqual(["failed", RUN_NOTES.noFiles, 6, 0]);
    for (const s of ["footage", "audio", "patterns", "profile", "recommendations", "review"] as const) expect(p.progress!.steps[s]).toMatchObject({ state: "skipped", note: RUN_NOTES.noFiles });
    expect(analysisProgress.safeParse(p.progress).success).toBe(true);
    expect((await runSlice(b, deps(0, reader(), 1000))).ok && (await runSlice(b, deps(0, reader(), 1000)))).toMatchObject({ data: { ran: false, reason: "no_run" } });
    expect((await confirmProfile(b)).ok).toBe(false);
  });

  it("no videos at all: the run has failed and says there is nothing to study", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000010");
    const started = await startRun(b, { instagram: { media: [], collectedAt: null } }, { now: at(0) });
    if (!started.ok || !started.data.started) throw new Error("not started");
    expect([started.data.profile.analysisStatus, started.data.profile.analysisError]).toEqual(["failed", RUN_NOTES.noVideos]);
    expect(started.data.profile.progress!.steps.retrieving).toMatchObject({ state: "done", done: 0, total: 0, note: RUN_NOTES.noVideos });
  });

  it("only the videos this run chose are read: a row waiting from elsewhere is left waiting", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000013");
    // A row listed outside any run, with a file that could be read.
    const stray = await listVideoForStudy(b, { origin: "connected", platform: "instagram", sourceRef: "TEST-r09", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, isSynthetic: true });
    expect(stray.ok).toBe(true);
    await startRun(b, sources(3), { now: at(0) });
    const r = reader();
    const s = await runSlice(b, deps(10, r, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 3, unread: 0, left: 0, ended: true, status: "completed" });
    expect(r.asked.some((u) => u.includes("TEST-r09"))).toBe(false);
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.find((v) => v.sourceRef === "TEST-r09")?.analysisStatus).toBe("pending");
    expect((await profile(b)).progress!.steps.footage).toMatchObject({ done: 3, total: 3 });
  });

  it("a video the customer excluded is not studied, and the files are only ever taken from addresses SOCIA may read", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000011");
    await startRun(b, sources(4), { now: at(0) });
    const r = reader();
    await runSlice(b, deps(4, r, 1000));
    const rows = await listVideos(b);
    if (!rows.ok) throw new Error(rows.error);
    await setVideoExcluded(b, rows.data.find((v) => v.sourceRef === "TEST-r00")!.id, true);
    const again = await startRun(b, sources(5), { now: at(10 * 300_000) });
    expect(again.ok && again.data.started && [again.data.listed, again.data.toRead]).toEqual([4, 1]);
    const files = instagramFiles([...media(2), { id: "TEST-x1", media_url: "https://example.com/TEST.mp4" }, { id: "TEST-x2" }, { media_url: FILE("none") }]);
    expect([files({ platform: "instagram", sourceRef: "TEST-r00" }), files({ platform: "instagram", sourceRef: "TEST-x1" }), files({ platform: "instagram", sourceRef: "TEST-x2" }), files({ platform: "youtube", sourceRef: "TEST-r00" }), files({ platform: null, sourceRef: "TEST-r01" })])
      .toEqual([FILE("TEST-r00"), null, null, null, null]);
  });
});

describe("what a crash leaves", () => {
  /** A client whose chosen write throws instead of landing: the process dying at that line. */
  const dying = (when: Parameters<typeof hooked>[0], after = 0) => { let n = 0; return hooked((t, o, r) => when(t, o, r) && n++ >= after, async () => { throw new Error("TEST the process died"); }, 1); };

  it("a start that dies while listing its sample is closed as that, by the next pick-up or the next start, and can be started again", async () => {
    for (const closer of ["pick-up", "start"] as const) {
      const b = await newBrand(closer === "pick-up" ? "99999999-3333-4000-8000-000000000020" : "99999999-3333-4000-8000-000000000021");
      // The start dies on its third video.
      await expect(startRun({ ...b, client: dying((t, o) => t === "editing_dna_videos" && o === "upsert", 2) }, sources(6), { now: at(0) })).rejects.toThrow("TEST the process died");
      const left = await profile(b);
      expect([left.analysisStatus, left.progress!.steps.retrieving.state, left.progress!.steps.sampling.state, left.sampling.chosenTotal]).toEqual(["running", "done", "running", 6]);
      expect(await statuses(b)).toEqual(["pending", "pending"]);
      // While the lease lasts it is held: nobody touches it.
      expect((await runSlice(b, deps(6, reader(), 1000))).ok && (await startRun(b, sources(6), { now: at(1000) }))).toMatchObject({ data: { started: false } });
      const r = reader();
      if (closer === "pick-up") {
        const s = await runSlice(b, deps(6, r, RUN.leaseMs));
        expect(s.ok && s.data).toEqual({ ran: true, read: 0, unread: 0, left: 0, ended: true, status: "failed" });
        const p = await profile(b);
        expect([p.analysisStatus, p.analysisError, p.analysisFinishedAt]).toEqual(["failed", RUN_NOTES.startStopped, at(RUN.leaseMs).toISOString()]);
        // The ended run's progress says where it stopped: nothing is left "running" on a run that is over.
        expect(p.progress!.steps.sampling).toMatchObject({ state: "failed", note: RUN_NOTES.startStopped });
        expect(p.progress!.steps.footage).toEqual({ state: "waiting" });
        expect(analysisProgress.safeParse(p.progress).success).toBe(true);
        expect(r.asked).toEqual([]);
      }
      // A new start takes over (closing the old one first when nothing has yet) and the run then goes to its end.
      const again = await startRun(b, sources(6), { now: at(RUN.leaseMs + 1000) });
      expect(again.ok && again.data.started && [again.data.listed, again.data.toRead]).toEqual([6, 6]);
      const end = await toTheEnd(b, 6, r, undefined, 2);
      expect(end.last).toMatchObject({ ended: true, status: "completed", left: 0 });
      expect((await profile(b)).cost).toMatchObject({ runs: 1, seconds: 9 });
    }
  });

  it("after an earlier finished run, a start that dies is not picked up with the old run's sample", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000022");
    await startRun(b, sources(2), { now: at(0) });
    await runSlice(b, deps(2, reader(), 1000));
    expect((await profile(b)).analysisStatus).toBe("completed");
    // A second start, over more videos, dies as it takes the run: before it has recorded its sample.
    await expect(startRun({ ...b, client: dying((t, o, row) => t === "editing_dna_profiles" && o === "update" && row.sampling != null) }, sources(6), { now: at(10 * 300_000) })).rejects.toThrow();
    const r = reader();
    const s = await runSlice(b, deps(6, r, 10 * 300_000 + RUN.leaseMs));
    expect(s.ok && s.data).toMatchObject({ ended: true, status: "failed", read: 0 });
    expect(r.asked).toEqual([]);
    expect((await profile(b)).analysisError).toBe(RUN_NOTES.startStopped);
  });

  it("what a try cost is on the run before its reading is saved, so a reading lost to a crash is still counted, and the file is read again", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000023");
    await startRun(b, sources(1), { now: at(0) });
    // The pick-up reads the file and dies before the reading is saved on its row.
    await expect(runSlice({ ...b, client: dying((t, o, row) => t === "editing_dna_videos" && o === "update" && row.fingerprint != null) }, deps(1, reader(), 1000))).rejects.toThrow();
    const mid = await profile(b);
    expect([mid.analysisStatus, mid.progress!.cost, await statuses(b)]).toEqual(["running", { seconds: 1.5, bytes: 1000 }, ["pending"]]);
    const s = await runSlice(b, deps(1, reader(), 1000 + RUN.leaseMs));
    expect(s.ok && s.data).toMatchObject({ read: 1, ended: true, status: "completed" });
    // Two tries were made and both are on the total; the row holds the one reading it has.
    const rows = await listVideos(b);
    expect([(await profile(b)).cost, rows.ok && rows.data[0].cost]).toEqual([{ seconds: 3, bytes: 2000, runs: 1, lastRun: { seconds: 3, bytes: 2000 } }, { seconds: 1.5, bytes: 1000 }]);
  });

  it("the run's cost goes onto the total in the write that ends it: there is no second write to miss", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000024");
    await startRun(b, sources(2), { now: at(0) });
    let rpcs = 0;
    const counting = { ...b, client: { from: svc.from.bind(svc), rpc: async (...a: unknown[]) => { rpcs++; return svc.rpc(...a); } } };
    const s = await runSlice(counting, deps(2, reader(), 1000));
    expect(s.ok && s.data).toMatchObject({ ended: true, status: "completed" });
    expect(rpcs).toBe(0);
    const p = await profile(b);
    expect([p.analysisStatus, p.cost]).toEqual(["completed", { seconds: 3, bytes: 2000, runs: 1, lastRun: { seconds: 3, bytes: 2000 } }]);
  });

  it("a start that replaces a run begun too long ago closes it first, with what it cost and what it read", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000025");
    await startRun(b, sources(8), { now: at(0) });
    await runSlice(b, deps(8, reader(), 1000));
    expect((await profile(b)).progress!.cost).toEqual({ seconds: 6, bytes: 4000 });
    const again = await startRun(b, sources(8), { now: at(RUN.maxAgeMs + 1) });
    expect(again.ok && again.data.started && [again.data.listed, again.data.toRead]).toEqual([8, 4]);
    // The old run's cost is on the total, counted as one run, before the new one has read anything.
    expect((await profile(b)).cost).toEqual({ seconds: 6, bytes: 4000, runs: 1, lastRun: { seconds: 6, bytes: 4000 } });
    const end = await runSlice(b, deps(8, reader(), RUN.maxAgeMs + 2000));
    expect(end.ok && end.data).toMatchObject({ read: 4, ended: true, status: "completed" });
    expect((await profile(b)).cost).toEqual({ seconds: 12, bytes: 8000, runs: 2, lastRun: { seconds: 6, bytes: 4000 } });
  });

  it("a run whose rows can no longer be read is still stopped in the end, not left running for ever", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000026");
    await startRun(b, sources(3), { now: at(0) });
    /** A client that cannot read the brand's videos: every read of that table comes back as an error. */
    const blind = { ...b, client: { rpc: svc.rpc.bind(svc), from(table: string) {
      const q = svc.from(table);
      if (table !== "editing_dna_videos") return q;
      const down = { data: null, error: { message: "TEST the videos cannot be read" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const broken: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(down).then(ok) : k === "maybeSingle" || k === "single" ? async () => down : () => broken) });
      q.select = () => broken;
      return q;
    } } };
    for (let i = 1; i <= RUN.maxSlices; i++) {
      const s = await runSlice(blind, deps(3, reader(), i * 300_000));
      expect(s.ok, `pick-up ${i}`).toBe(false);
      expect((await profile(b)).progress!.slices).toBe(i);
    }
    const last = await runSlice(blind, deps(3, reader(), (RUN.maxSlices + 1) * 300_000));
    expect(last.ok && last.data).toEqual({ ran: true, read: 0, unread: 0, left: 0, ended: true, status: "failed" });
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["failed", RUN_NOTES.stopped]);
    expect(p.progress!.steps.footage).toMatchObject({ state: "failed", note: RUN_NOTES.stopped });
  });

  it("is picked up as many times as a run may be, and stopped by the pick-up after that", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000027");
    await startRun(b, sources(3), { now: at(0) });
    await db.query(`update public.editing_dna_profiles set progress = jsonb_set(progress, '{slices}', $2::jsonb) where workspace_id = $1`, [b.workspace!.id, String(RUN.maxSlices - 1)]);
    const s = await runSlice(b, deps(3, reader(), 1000));
    expect(s.ok && s.data).toMatchObject({ read: 3, ended: true, status: "completed" });
    expect((await profile(b)).progress!.slices).toBe(RUN.maxSlices);
  });
});

describe("a reader or a look-up that throws", () => {
  it("is that file's failure: the others are still read and the run ends", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000028");
    await startRun(b, sources(4), { now: at(0) });
    const r = reader({ "TEST-r01": () => { throw new Error("TEST the reader blew up"); } });
    const files = instagramFiles(media(4));
    const s = await runSlice(b, { read: r.read, fileFor: (v) => { if (v.sourceRef === "TEST-r02") throw new Error("TEST the look-up blew up"); return files(v); }, now: () => at(1000) });
    expect(s.ok && s.data).toEqual({ ran: true, read: 2, unread: 2, left: 0, ended: true, status: "partial" });
    const rows = await listVideos(b);
    if (!rows.ok) throw new Error(rows.error);
    const by = new Map(rows.data.map((v) => [v.sourceRef, v]));
    expect([by.get("TEST-r01")!.analysisStatus, by.get("TEST-r01")!.limitations]).toEqual(["failed", [RUN_NOTES.readStopped]]);
    expect([by.get("TEST-r02")!.analysisStatus, by.get("TEST-r02")!.limitations]).toEqual(["failed", [RUN_NOTES.lookupFailed]]);
    expect([by.get("TEST-r00")!.analysisStatus, by.get("TEST-r03")!.analysisStatus]).toEqual(["completed", "completed"]);
  });
});

describe("what a run counts as done", () => {
  it("a chosen video that could not be listed keeps the run from being called completed, and the start says so", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000029");
    // As the first video is listed, another writer makes a row for the third video's id as a post on another platform.
    const other = () => listVideoForStudy(b, { origin: "connected", platform: "tiktok", sourceRef: "TEST-r02", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, isSynthetic: true });
    const started = await startRun({ ...b, client: hooked((t, o) => t === "editing_dna_videos" && o === "upsert", other) }, sources(3), { now: at(0) });
    if (!started.ok || !started.data.started) throw new Error("not started");
    expect([started.data.listed, started.data.toRead, started.data.refused]).toEqual([2, 2, [{ ref: "TEST-r02", error: SAME_ID_OTHER_PLATFORM }]]);
    const p = await profile(b);
    expect(p.progress!.steps.sampling).toMatchObject({ state: "done", done: 2, total: 3, note: "2 of 3 videos listed to study; 1 more was chosen and could not be listed." });
    expect(p.sampling.chosenTotal).toBe(3);
    const s = await runSlice(b, deps(3, reader(), 1000));
    // Both listed files were read whole, and the run is still partial: one chosen video was never read.
    expect(s.ok && s.data).toEqual({ ran: true, read: 2, unread: 0, left: 0, ended: true, status: "partial" });
    expect((await profile(b)).progress!.steps.footage).toMatchObject({ state: "done", done: 2, total: 2 });
    // The other platform's row under that id is another post: the run did not choose it and did not touch it.
    const all = await listVideos(b);
    expect(all.ok && all.data.find((v) => v.sourceRef === "TEST-r02")).toMatchObject({ platform: "tiktok", analysisStatus: "pending", limitations: [] });
    expect((await profile(b)).sampling.chosen!.every((c) => c.platform === "instagram")).toBe(true);
  });

  it("a file read only in part makes the run partial, with no failure at all", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000002a");
    await startRun(b, sources(2), { now: at(0) });
    const r = reader({ "TEST-r01": (url) => whole(url, { status: "partial", measurements: { durationSec: 12, cutTimes: [], cuts: 0, avgShotSec: 12, hasAudio: true }, limitations: ["TEST the sound stopped short"] }) });
    const s = await runSlice(b, deps(2, r, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 2, unread: 0, left: 0, ended: true, status: "partial" });
    expect((await profile(b)).analysisError).toBeNull();
  });

  it("never studies more videos than the sample kept on the profile can name, whatever is asked for", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000002b");
    const started = await startRun(b, sources(90), { now: at(0), config: { target: 80, ceiling: 80 } });
    if (!started.ok || !started.data.started) throw new Error("not started");
    expect([started.data.listed, started.data.toRead]).toEqual([RUN.maxSample, RUN.maxSample]);
    const p = await profile(b);
    expect([p.sampling.chosenTotal, p.sampling.chosen!.length, p.progress!.steps.footage.total]).toEqual([RUN.maxSample, RUN.maxSample, RUN.maxSample]);
    // A setting that is not a size falls back to the usual one.
    const c = await newBrand("99999999-3333-4000-8000-00000000002c");
    const usual = await startRun(c, sources(90), { now: at(0), config: { ceiling: Number.NaN } });
    expect(usual.ok && usual.data.started && usual.data.listed).toBe(15);
  });

  it("is told from the chosen videos and their rows, not from how many rows there are", () => {
    const rows = (...s: string[]) => s.map((analysisStatus, i) => ({ sourceRef: `r${i}`, analysisStatus })) as Parameters<typeof outcome>[1];
    expect(outcome(["r0", "r1"], rows("completed", "completed"))).toBe("completed");
    expect(outcome(["r0", "r1"], rows("completed", "partial"))).toBe("partial");
    expect(outcome(["r0", "r1"], rows("completed", "failed"))).toBe("partial");
    expect(outcome(["r0", "r1"], rows("completed", "pending"))).toBe("partial");
    expect(outcome(["r0", "r1", "r2"], rows("completed", "completed"))).toBe("partial");
    expect(outcome(["r0", "r1"], rows("failed", "unavailable"))).toBe("failed");
    expect(outcome(["r0"], [])).toBe("failed");
    expect(outcome([], [])).toBe("failed");
    // A video the customer has since excluded is not one the run was to read.
    expect(outcome(["r0", "r1"], rows("completed"), new Set(["r1"]))).toBe("completed");
    expect(outcome(["r0", "r1"], rows("completed", "completed"), new Set(["r0"]))).toBe("completed");
    expect(outcome(["r0"], [], new Set(["r0"]))).toBe("failed");
    // A row that is not one of the chosen videos says nothing about the run.
    expect(outcome(["r5"], rows("completed"))).toBe("failed");
  });

  it("a sample record that names no platform for a chosen video still finds its row", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000046");
    await startRun(b, sources(2), { now: at(0) });
    // As a record kept before platforms were named, and one that names none.
    await db.query(`update public.editing_dna_profiles set sampling = jsonb_set(sampling, '{chosen}', (select jsonb_agg(case when (c->>'ref') = 'TEST-r00' then c - 'platform' else jsonb_set(c, '{platform}', 'null') end) from jsonb_array_elements(sampling->'chosen') c)) where workspace_id = $1`, [b.workspace!.id]);
    const s = await runSlice(b, deps(2, reader(), 1000));
    expect(s.ok && s.data).toMatchObject({ read: 2, left: 0, ended: true, status: "completed" });
  });
});

describe("a video the customer excludes while a run is under way", () => {
  const exclude = async (b: BrandCtx, ref: string) => { const rows = await listVideos(b); if (!rows.ok) throw new Error(rows.error); return setVideoExcluded(b, rows.data.find((v) => v.sourceRef === ref)!.id, true); };

  it("before the pick-up: it is not fetched or read, leaves the run's counts, and does not keep the run from ending", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000002d");
    await startRun(b, sources(3), { now: at(0) });
    await exclude(b, "TEST-r00");
    const r = reader();
    const s = await runSlice(b, deps(3, r, 1000));
    expect(r.asked.some((u) => u.includes("TEST-r00"))).toBe(false);
    expect(s.ok && s.data).toEqual({ ran: true, read: 2, unread: 0, left: 0, ended: true, status: "completed" });
    expect((await profile(b)).progress!.steps.footage).toMatchObject({ state: "done", done: 2, total: 2 });
    const after = await listVideos(b);
    expect(after.ok && after.data.find((v) => v.sourceRef === "TEST-r00")?.analysisStatus).toBe("pending");
  });

  it("during the pick-up, while another file is being read: its own file is never fetched", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000040");
    await startRun(b, sources(4), { now: at(0) });
    // While the first file is being read, the customer takes the third video out.
    const r = reader({ "TEST-r00": async (url) => { await exclude(b, "TEST-r02"); return whole(url); } });
    const s = await runSlice(b, deps(4, r, 1000));
    expect(r.asked).toEqual([FILE("TEST-r00"), FILE("TEST-r01"), FILE("TEST-r03")]);
    expect(s.ok && s.data).toEqual({ ran: true, read: 3, unread: 0, left: 0, ended: true, status: "completed" });
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.find((v) => v.sourceRef === "TEST-r02")).toMatchObject({ analysisStatus: "pending", fingerprint: null });
    expect((await profile(b)).progress!.steps.footage).toMatchObject({ done: 3, total: 3 });
  });

  it("while its own file is being read: nothing read from it is kept, and what the try cost is still counted", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000041");
    await startRun(b, sources(2), { now: at(0) });
    const r = reader({ "TEST-r00": async (url) => { await exclude(b, "TEST-r00"); return whole(url); } });
    const s = await runSlice(b, deps(2, r, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 1, unread: 0, left: 0, ended: true, status: "completed" });
    const rows = await listVideos(b);
    const gone = rows.ok ? rows.data.find((v) => v.sourceRef === "TEST-r00")! : null;
    expect(gone).toMatchObject({ analysisStatus: "pending", fingerprint: null, measurements: {}, cost: {}, access: "metadata_only" });
    expect(gone!.excludedAt).not.toBeNull();
    // Both files were fetched and measured, so both tries are on the run's total.
    expect((await profile(b)).cost).toMatchObject({ seconds: 3, bytes: 2000, runs: 1 });
  });

  it("every chosen video excluded: the run ends saying that, not that their files could not be read", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000042");
    await startRun(b, sources(2), { now: at(0) });
    await exclude(b, "TEST-r00");
    await exclude(b, "TEST-r01");
    const r = reader();
    const s = await runSlice(b, deps(2, r, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 0, unread: 0, left: 0, ended: true, status: "failed" });
    expect(r.asked).toEqual([]);
    expect((await profile(b)).analysisError).toBe(RUN_NOTES.allExcluded);
    // When some were excluded and the rest could not be read, it is the reading that failed.
    const c = await newBrand("99999999-3333-4000-8000-000000000043");
    await startRun(c, sources(2), { now: at(0) });
    await exclude(c, "TEST-r00");
    await runSlice(c, deps(2, reader({ "TEST-r01": { ok: false, reason: "fetch_failed", detail: "The file could not be fetched.", cost: {} } }), 1000));
    expect((await profile(c)).analysisError).toBe(RUN_NOTES.noneRead);
  });
});

describe("videos that were read and then taken out", () => {
  const exclude = async (b: BrandCtx, ...refs: string[]) => { const rows = await listVideos(b); if (!rows.ok) throw new Error(rows.error); for (const ref of refs) await setVideoExcluded(b, rows.data.find((v) => v.sourceRef === ref)!.id, true); };

  it("count for nothing, and the reason the run gives never says they were not read", async () => {
    // Four of five are read, then the customer takes all five out.
    const b = await newBrand("99999999-3333-4000-8000-000000000050");
    await startRun(b, sources(5), { now: at(0) });
    await runSlice(b, deps(5, reader(), 1000));
    await exclude(b, "TEST-r00", "TEST-r01", "TEST-r02", "TEST-r03", "TEST-r04");
    const s = await runSlice(b, deps(5, reader(), 300_000));
    expect(s.ok && s.data).toMatchObject({ ended: true, status: "failed", read: 0 });
    const p = await profile(b);
    expect(p.analysisError).toBe(RUN_NOTES.allExcluded);
    expect(p.analysisError).not.toMatch(/before it was read|could not be read/);
    // Four are read and taken out, and the fifth's file cannot be fetched: nothing still in the profile was read.
    const c = await newBrand("99999999-3333-4000-8000-000000000051");
    await startRun(c, sources(5), { now: at(0) });
    await runSlice(c, deps(5, reader(), 1000));
    await exclude(c, "TEST-r00", "TEST-r01", "TEST-r02", "TEST-r03");
    await runSlice(c, deps(5, reader({ "TEST-r04": { ok: false, reason: "fetch_failed", detail: "The file could not be fetched.", cost: {} } }), 300_000));
    const q = await profile(c);
    expect([q.analysisStatus, q.analysisError]).toEqual(["failed", RUN_NOTES.noneRead]);
    expect(RUN_NOTES.noneRead).toMatch(/still in the profile/);
    // The cost of the four readings is on the total all the same: they were made.
    expect(q.cost).toMatchObject({ seconds: 6, runs: 1 });
  });

  it("the two reasons, told from the chosen videos and the ones taken out", () => {
    expect(nothingRead(["a", "b"], new Set(["a", "b"]))).toBe(RUN_NOTES.allExcluded);
    expect(nothingRead(["a", "a"], new Set(["a"]))).toBe(RUN_NOTES.allExcluded);
    expect(nothingRead(["a", "b"], new Set(["a"]))).toBe(RUN_NOTES.noneRead);
    expect(nothingRead(["a"], new Set())).toBe(RUN_NOTES.noneRead);
    // No chosen video at all is not "every chosen video was taken out".
    expect(nothingRead([], new Set(["a"]))).toBe(RUN_NOTES.noneRead);
  });

  it("taken out at the very moment its reading is being saved: the reading is not kept, the run goes on, and its cost is counted", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000052");
    await startRun(b, sources(2), { now: at(0) });
    // Just as the first reading is about to be written to its row, the customer takes that video out.
    const taking = hooked((t, o, row) => t === "editing_dna_videos" && o === "update" && row.fingerprint != null, () => exclude(b, "TEST-r00"));
    const s = await runSlice({ ...b, client: taking }, deps(2, reader(), 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 1, unread: 0, left: 0, ended: true, status: "completed" });
    const rows = await listVideos(b);
    const gone = rows.ok ? rows.data.find((v) => v.sourceRef === "TEST-r00")! : null;
    expect(gone).toMatchObject({ analysisStatus: "pending", fingerprint: null, measurements: {}, limitations: [], cost: {} });
    expect(gone!.excludedAt).not.toBeNull();
    expect((await profile(b)).cost).toMatchObject({ seconds: 3, runs: 1 });
  });
});

describe("the process stopping at any write", () => {
  it("at every write of a start and its pick-ups in turn: the run always ends, its progress is always true to its rows, and its cost is never counted twice", async () => {
    const N = 3;
    /** A client that dies on its k-th write to either table, and counts its writes. */
    const dyingAt = (k: number) => { const c = { writes: 0, died: false }; return { c, client: hooked(() => c.writes++ === k, async () => { c.died = true; throw new Error("TEST the process died"); }, 1) }; };
    let k = 0, ended = 0;
    for (; k < 200; k++) {
      const id = `99999999-3333-4000-8100-${String(k).padStart(12, "0")}`;
      const b = await newBrand(id);
      const r = reader();
      const { c, client } = dyingAt(k);
      // One client for the whole life of the run until it dies: a start, then pick-ups each after the lease.
      let t = 0, died = false;
      try {
        await startRun({ ...b, client }, sources(N), { now: at(t) });
        for (let i = 0; i < 4 && !died; i++) { t += 300_000; const s = await runSlice({ ...b, client }, deps(N, r, t)); if (s.ok && s.data.ran && s.data.ended) break; }
      } catch { died = true; }
      expect(died, `write ${k}`).toBe(c.died);
      if (!c.died) break; // every write has had its turn
      // Whatever it left, pick-ups and, if the run was closed as never started, a new start, finish the job.
      let done = false;
      for (let i = 0; i < 8 && !done; i++) {
        t += 300_000;
        const p = await getProfile(b);
        if (p.ok && p.data && (p.data.analysisStatus === "queued" || p.data.analysisStatus === "running")) { const s = await runSlice(b, deps(N, r, t)); if (!s.ok) throw new Error(`write ${k}: ${s.error}`); }
        else if (!p.ok || !p.data || p.data.analysisStatus !== "completed") { const s = await startRun(b, sources(N), { now: at(t) }); if (!s.ok) throw new Error(`write ${k}: ${s.error}`); }
        const now = await profile(b);
        done = now.analysisStatus === "completed";
      }
      const p = await profile(b);
      expect(p.analysisStatus, `write ${k}`).toBe("completed");
      expect(analysisProgress.safeParse(p.progress).success, `write ${k}`).toBe(true);
      // An ended run has no step still running or waiting to be picked up half way.
      expect(Object.values(p.progress!.steps).some((x) => x.state === "running"), `write ${k}`).toBe(false);
      expect(await statuses(b), `write ${k}`).toEqual(Array(N).fill("completed"));
      // True to its rows: the footage step counts exactly the rows there are, all of them no longer waiting.
      expect(p.progress!.steps.footage, `write ${k}`).toMatchObject({ state: "done", done: N, total: N });
      expect(p.progress!.steps.footage.note, `write ${k}`).toBe(`${N} of ${N} files read.`);
      // Every try the reader made cost 1.5 s. The total is that sum, less at most the one try whose cost was the
      // very write that died; never more.
      const tries = r.asked.length * 1.5;
      const total = p.cost.seconds ?? 0;
      expect(total === tries || total === tries - 1.5, `write ${k}: total ${total}, tries ${tries}`).toBe(true);
      ended++;
    }
    // A start of three videos and its one pick-up make 18 writes; each was stopped once.
    expect(ended).toBe(18);
    expect(k).toBe(ended);
  }, 300_000);
});

describe("progress while a pick-up is at work", () => {
  it("after each file the stored progress is the count of rows at that moment, not the count the pick-up began with", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000044");
    await startRun(b, sources(4), { now: at(0) });
    const seen: unknown[] = [];
    const look = async (url: string) => { const p = await profile(b); seen.push([p.analysisStatus, p.progress!.steps.footage.state, p.progress!.steps.footage.done, p.progress!.steps.footage.total, p.progress!.cost?.seconds ?? 0]); return whole(url); };
    await runSlice(b, deps(4, reader({ "TEST-r": look }), 1000));
    // Seen as each file's read began: nothing done, then one, two and three done, with each try's cost already on the run.
    expect(seen).toEqual([["running", "waiting", 0, 4, 0], ["running", "running", 1, 4, 1.5], ["running", "running", 2, 4, 3], ["running", "running", 3, 4, 4.5]]);
  });
});

describe("a brand that has been studied for a long time", () => {
  it("can still end a run when its total passes what one reading may cost", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000045");
    await startRun(b, sources(2), { now: at(0) });
    // Its total so far is already more than a day of reading, and more bytes than fit in 32 bits.
    await db.query(`update public.editing_dna_profiles set cost = $2::jsonb where workspace_id = $1`, [b.workspace!.id, JSON.stringify({ seconds: 86_399.5, bytes: 9_000_000_000, runs: 40, lastRun: { seconds: 90_000 } })]);
    const s = await runSlice(b, deps(2, reader(), 1000));
    expect(s.ok && s.data).toMatchObject({ read: 2, ended: true, status: "completed" });
    expect((await profile(b)).cost).toEqual({ seconds: 86_402.5, bytes: 9_000_002_000, runs: 41, lastRun: { seconds: 3, bytes: 2000 } });
  });
});

describe("the rows a run works from", () => {
  it("are the brand's connected videos only: a reference or an upload with a chosen video's id is not read", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000002e");
    for (const origin of ["selected_reference", "own_upload"] as const) expect((await saveVideo(b, { origin, platform: "instagram", sourceRef: "TEST-r00", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, isSynthetic: true })).ok).toBe(true);
    await startRun(b, sources(2), { now: at(0) });
    const r = reader();
    const s = await runSlice(b, deps(2, r, 1000));
    expect(s.ok && s.data).toMatchObject({ read: 2, left: 0, ended: true, status: "completed" });
    expect(r.asked).toHaveLength(2);
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.filter((v) => v.origin !== "connected").map((v) => v.analysisStatus)).toEqual(["pending", "pending"]);
  });

  it("a video whose file was unavailable last time is tried again, like one whose read failed, and keeps what the listing said of its numbers", async () => {
    const b = await newBrand("99999999-3333-4000-8000-00000000002f");
    // The numbers came with no date, so each row carries the listing's note about that.
    const src2 = { instagram: { media: media(2), collectedAt: null } };
    await startRun(b, src2, { now: at(0) });
    const none = await runSlice(b, { read: reader().read, fileFor: () => null, now: () => at(1000) });
    expect(none.ok && none.data).toMatchObject({ unread: 2, ended: true, status: "failed" });
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.map((v) => [v.analysisStatus, v.limitations])).toEqual([["unavailable", [LISTING_NOTES.noNumbersDate, RUN_NOTES.noFile]], ["unavailable", [LISTING_NOTES.noNumbersDate, RUN_NOTES.noFile]]]);
    const again = await startRun(b, src2, { now: at(10 * 300_000) });
    expect(again.ok && again.data.started && again.data.toRead).toBe(2);
    const back = await listVideos(b);
    expect(back.ok && back.data.map((v) => [v.analysisStatus, v.limitations])).toEqual([["pending", [LISTING_NOTES.noNumbersDate]], ["pending", [LISTING_NOTES.noNumbersDate]]]);
  });

  it("a video that cannot be put back in line is named, and the run is not called complete without it", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000030");
    await startRun(b, sources(1), { now: at(0) });
    await runSlice(b, { read: reader().read, fileFor: () => null, now: () => at(1000) });
    // Every time the start tries to put the row back, someone else has just changed it.
    let n = 0;
    const rows = await listVideos(b);
    if (!rows.ok) throw new Error(rows.error);
    const busy = hooked((t, o, row) => t === "editing_dna_videos" && o === "update" && row.analysis_status === "pending", () => db.query(`update public.editing_dna_videos set label = $2 where id = $1`, [rows.data[0].id, `TEST busy ${++n}`]), 99);
    const again = await startRun({ ...b, client: busy }, sources(1), { now: at(10 * 300_000) });
    if (!again.ok || !again.data.started) throw new Error("not started");
    expect(again.data.refused).toEqual([{ ref: "TEST-r00", error: `It could not be put back in line: ${ROW_BUSY}` }]);
    expect([again.data.toRead, again.data.profile.analysisStatus, again.data.profile.analysisError]).toEqual([0, "failed", RUN_NOTES.noneRead]);
  });
});

describe("the two writes a run is built on", () => {
  it("a profile write on a known version lands only for the brand's owner, on that version, and may carry the cost total", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000031");
    await startRun(b, sources(1), { now: at(0) });
    const p = await profile(b);
    // Someone else naming this brand, and this owner naming another brand, write nothing.
    for (const wrong of [brand(U.A, b.workspace!.id, U.A), brand(U.B, W.WA, U.B)]) {
      const r = await updateProfileAt(wrong, p.version, { analysisError: "TEST theirs" });
      expect(r.ok && r.data).toBeNull();
    }
    expect((await updateProfileAt(b, p.version - 1, { analysisError: "TEST stale" })).ok && (await profile(b)).analysisError).toBeNull();
    expect((await updateProfileAt(b, p.version, {})).ok).toBe(false);
    for (const cost of [{ seconds: -1 }, { runs: 1.5 }, { runs: -1 }, { lastRun: { seconds: -2 } }, { dollars: 3 } as never]) expect((await updateProfileAt(b, p.version, { cost })).ok, JSON.stringify(cost)).toBe(false);
    // More runs than a count can be: refused here, by name, before the database is asked.
    expect(await updateProfileAt(b, p.version, { cost: { runs: 1_000_000_001 } })).toMatchObject({ ok: false, code: "invalid", error: expect.stringMatching(/^runs: /) });
    expect(await profile(b)).toEqual(p);
    const landed = await updateProfileAt(b, p.version, { analysisError: "TEST mine", cost: { seconds: 2, runs: 1, lastRun: { seconds: 2 } } });
    expect(landed.ok && landed.data && [landed.data.analysisError, landed.data.cost, landed.data.version]).toEqual(["TEST mine", { seconds: 2, runs: 1, lastRun: { seconds: 2 } }, p.version + 1]);
    // A total has no upper bound, in what it sums or in the last run it remembers: more than a day of reading is kept as it is.
    const large = { seconds: 500_000, bytes: 9_000_000_000_000, vision: 250_000, runs: 9000, lastRun: { seconds: 100_000, bytes: 5_000_000_000 } };
    const kept = await updateProfileAt(b, p.version + 1, { cost: large });
    expect(kept.ok && kept.data?.cost).toEqual(large);
  });

  it("putting a failed video back in line is the brand's own to do, and keeps what the listing said", async () => {
    const b = await newBrand("99999999-3333-4000-8000-000000000032");
    const row = await listVideoForStudy(b, { origin: "connected", platform: "instagram", sourceRef: "TEST-q1", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, performance: "typical", isSynthetic: true });
    if (!row.ok) throw new Error(row.error);
    await saveReadFailure(b, row.data.id, { status: "failed", reason: "TEST the file could not be fetched", cost: { seconds: 0.5 } });
    // To anyone else, and to this owner's other brand, the video is simply not there.
    for (const wrong of [brand(U.A, b.workspace!.id, U.A), brand(U.B, W.WB, U.B), brand(U.A, W.WA, U.A)]) expect(await requeueVideo(wrong, row.data.id)).toMatchObject({ ok: false, code: "not_found" });
    const back = await requeueVideo(b, row.data.id);
    expect(back.ok && [back.data.requeued, back.data.analysisStatus, back.data.limitations, back.data.cost]).toEqual([true, "pending", [LISTING_NOTES.classNumberNotKept], { seconds: 0.5 }]);
    const again = await requeueVideo(b, row.data.id);
    expect(again.ok && [again.data.requeued, again.data.analysisStatus]).toEqual([false, "pending"]);
  });
});

describe("one brand's run is that brand's", () => {
  it("starting and picking up a run never reads, lists or changes another brand's videos or profile, the same owner's included", async () => {
    const mine = await newBrand("99999999-3333-4000-8000-000000000012", U.O);
    const other = brand(U.O, W.W1, U.O);
    const stranger = brand(U.A, W.WA, U.A);
    await startRun(other, sources(3, "TEST-o"), { now: at(0) });
    await startRun(stranger, sources(3, "TEST-s"), { now: at(0) });
    const before = [await profile(other), await profile(stranger), await listVideos(other), await listVideos(stranger)];
    await startRun(mine, sources(3, "TEST-m"), { now: at(0) });
    const r = reader();
    const s = await runSlice(mine, deps(3, r, 1000, "TEST-m"));
    expect(s.ok && s.data).toMatchObject({ read: 3, ended: true });
    expect(r.asked.every((u) => u.includes("TEST-m"))).toBe(true);
    expect([await profile(other), await profile(stranger), await listVideos(other), await listVideos(stranger)]).toEqual(before);
    // A context that names a brand under someone who does not own it has no run to pick up and cannot start one.
    const wrong = brand(U.A, mine.workspace!.id, U.A);
    expect((await runSlice(wrong, deps(3, r, 2000, "TEST-m"))).ok && (await runSlice(wrong, deps(3, r, 2000, "TEST-m")))).toMatchObject({ data: { ran: false, reason: "no_run" } });
    expect((await startRun(wrong, sources(3, "TEST-m"), { now: at(0) })).ok).toBe(false);
  });
});

describe("what a person can be shown of a run never holds what the database said", () => {
  it("a start that cannot read the brand's rows ends the run in plain words, and hands the database's words back to its caller only", async () => {
    const b = await newBrand("99999999-3333-4000-8200-000000000001");
    // The profile is written as usual; the read of the brand's videos is refused.
    const refusing = { rpc: svc.rpc.bind(svc), from: (table: string) => {
      const q = svc.from(table);
      if (table !== "editing_dna_videos") return q;
      const refused = { data: null, error: { message: "permission denied for table editing_dna_videos (TEST internal)" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dead: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(refused).then(ok) : () => dead) });
      return dead;
    } };
    const started = await startRun({ ...b, client: refusing }, sources(3), { now: at(0) });
    expect(started.ok).toBe(false);
    expect(!started.ok && started.error).toMatch(/permission denied/);
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["failed", RUN_NOTES.rowsNotRead]);
    expect(p.progress!.steps.retrieving).toMatchObject({ state: "failed", note: RUN_NOTES.rowsNotRead });
    const shown = JSON.stringify(runView(p));
    expect(shown).not.toMatch(/permission denied|TEST internal|editing_dna_videos|couldn't save/);
    expect(runView(p).problem).toBe(RUN_NOTES.rowsNotRead);
  });
});

describe("a pick-up that cannot look any file up", () => {
  it("touches no video, is still counted, and the run goes on when the files can be looked up again", async () => {
    const b = await newBrand("99999999-3333-4000-8200-000000000002");
    await startRun(b, sources(3), { now: at(0) });
    const r = reader();
    const blind = await runSlice(b, { read: r.read, fileFor: null, now: () => at(300_000) });
    expect(blind.ok && blind.data).toEqual({ ran: true, read: 0, unread: 0, left: 3, ended: false, status: "queued" });
    expect(r.asked).toEqual([]);
    const rows = await listVideos(b);
    expect(rows.ok && rows.data.map((v) => [v.analysisStatus, v.limitations])).toEqual(Array(3).fill(["pending", []]));
    const p = await profile(b);
    expect([p.analysisStatus, p.progress!.slices, p.progress!.steps.footage]).toEqual(["queued", 1, { state: "running", done: 0, total: 3, startedAt: at(300_000).toISOString() }]);
    const seeing = await runSlice(b, deps(3, r, 600_000));
    expect(seeing.ok && seeing.data).toMatchObject({ ran: true, read: 3, left: 0, ended: true, status: "completed" });
  });

  it("is not left waiting for ever: the pick-up after as many as a run may have stops it, saying it ran too long", async () => {
    const b = await newBrand("99999999-3333-4000-8200-000000000003");
    await startRun(b, sources(3), { now: at(0) });
    const r = reader();
    let last: Awaited<ReturnType<typeof runSlice>> | null = null;
    let n = 0;
    for (; n < RUN.maxSlices + 2; n++) {
      last = await runSlice(b, { read: r.read, fileFor: null, now: () => at((n + 1) * 60_000) });
      if (last.ok && last.data.ran && last.data.ended) break;
    }
    // n counts the pick-ups before the one that stopped it.
    expect(n).toBe(RUN.maxSlices);
    expect(last?.ok && last.data).toMatchObject({ ran: true, read: 0, left: 3, ended: true, status: "failed" });
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["failed", RUN_NOTES.stopped]);
    expect(r.asked).toEqual([]);
    expect(await statuses(b)).toEqual(["pending", "pending", "pending"]);
  });
});

describe("a video removed from the profile while its file is being read", () => {
  it("is not an error: nothing is kept for it, what the try cost is counted, and the run goes on to its end", async () => {
    const b = await newBrand("99999999-3333-4000-8200-000000000004");
    await startRun(b, sources(3), { now: at(0) });
    const gone = async () => { await db.query(`delete from public.editing_dna_videos where workspace_id = $1 and source_ref = 'TEST-r00'`, [b.workspace!.id]); };
    const r = reader();
    const read: typeof r.read = async (url) => { if (url.includes("TEST-r00")) await gone(); return r.read(url); };
    const s = await runSlice(b, { read, fileFor: (v) => FILE(v.sourceRef), now: () => at(300_000) });
    expect(s.ok && s.data).toMatchObject({ ran: true, read: 2, left: 0, ended: true });
    expect(await statuses(b)).toEqual(["completed", "completed"]);
    // Three files were fetched and read; all three tries are on the run's cost.
    expect((await profile(b)).cost.seconds).toBe(4.5);
  });
});

describe("why a video has no file, said as what it is", () => {
  it("a post SOCIA no longer holds, a post held without a file, and Instagram no longer connected are three different notes", async () => {
    const b = await newBrand("99999999-3333-4000-8200-000000000005");
    await startRun(b, sources(3), { now: at(0) });
    // Since the start: r00 has left the posts SOCIA holds, r01 is held but has no file SOCIA may read.
    const held = media(3).filter((m) => m.id !== "TEST-r00").map((m) => (m.id === "TEST-r01" ? { ...m, media_url: "https://example.com/not-instagram.mp4" } : m));
    const r = reader();
    const s = await runSlice(b, { read: r.read, fileFor: instagramFiles(held), now: () => at(300_000) });
    expect(s.ok && s.data).toMatchObject({ ran: true, read: 1, unread: 2, ended: true, status: "partial" });
    expect(r.asked).toHaveLength(1);
    const rows = await listVideos(b);
    if (!rows.ok) throw new Error(rows.error);
    const by = new Map(rows.data.map((v) => [v.sourceRef, [v.analysisStatus, v.limitations]]));
    expect(by.get("TEST-r00")).toEqual(["unavailable", [RUN_NOTES.notHeld]]);
    expect(by.get("TEST-r01")).toEqual(["unavailable", [RUN_NOTES.noFile]]);
    expect(by.get("TEST-r02")![0]).toBe("completed");
    // The look-ups themselves.
    const files = instagramFiles(held);
    expect(files({ platform: "instagram", sourceRef: "TEST-r00" })).toEqual({ none: "notHeld" });
    expect(files({ platform: "instagram", sourceRef: "TEST-r01" })).toBeNull();
    expect(files({ platform: "instagram", sourceRef: "TEST-r02" })).toBe(FILE("TEST-r02"));
    // Another platform's post with the same id is not an Instagram post: no file, and no word about Instagram.
    expect(files({ platform: "tiktok", sourceRef: "TEST-r02" })).toBeNull();
    expect(instagramGone({ platform: "instagram" })).toEqual({ none: "notConnected" });
    expect(instagramGone({ platform: "youtube" })).toBeNull();
    expect(new Set([RUN_NOTES.noFile, RUN_NOTES.notHeld, RUN_NOTES.notConnected, RUN_NOTES.lookupFailed]).size).toBe(4);
  });
});

describe("what went wrong inside is handed back whether or not the run ends", () => {
  it("a reading that could not be kept, with files still waiting: the pick-up says so in what it hands back", async () => {
    const b = await newBrand("99999999-3333-4000-8200-000000000006");
    await startRun(b, sources(6), { now: at(0) });
    const r = reader({ "TEST-r00": (url) => whole(url, { measurements: { durationSec: 12 } }) });
    const s = await runSlice(b, deps(6, r, 300_000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 3, unread: 1, left: 2, ended: false, status: "queued", trouble: [expect.stringMatching(/^reading of [0-9a-f-]{36} not kept: /)] });
  });
});

describe("identifying editing patterns is real work or it is not claimed", () => {
  it("the step counts what it found in the videos as they stood when the run ended; with nothing read it is skipped, saying so", async () => {
    // Two videos read: too few for any pattern, and the step says that, not that patterns were found.
    const few = await newBrand("99999999-3333-4000-8300-000000000001");
    await startRun(few, sources(2), { now: at(0) });
    await toTheEnd(few, 2, reader());
    expect((await profile(few)).progress!.steps.patterns).toMatchObject({ state: "done", done: 13, total: 13, note: "Looked at 13 measures of length, pace, picture and sound across 2 videos: 0 with a usual value, 0 that vary, 13 with too few videos to say." });
    // Nothing could be read: there is nothing to look in.
    const none = await newBrand("99999999-3333-4000-8300-000000000002");
    await startRun(none, sources(3), { now: at(0) });
    const failing = reader(Object.fromEntries(["TEST-r00", "TEST-r01", "TEST-r02"].map((id) => [id, { ok: false, reason: "fetch_failed", detail: "The file could not be fetched (status 403).", cost: { seconds: 0.1 } } as ReadResult])));
    const { last } = await toTheEnd(none, 3, failing);
    expect(last.status).toBe("failed");
    const p = await profile(none);
    expect(p.progress!.steps.patterns).toMatchObject({ state: "skipped", note: PATTERN_NOTES.noVideos });
    expect(analysisProgress.safeParse(p.progress).success).toBe(true);
    expect(readyForReview(p.progress)).toBe(false);
  });

  it("if the brand's rows cannot be read at the very end, nothing is written about patterns and the next pick-up finishes the run", async () => {
    const b = await newBrand("99999999-3333-4000-8300-000000000010");
    await startRun(b, sources(3), { now: at(0) });
    // A client on which the one read of every row of the brand (no origin, no id) fails; every other read and write works.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const wrap = (target: any, st: { select: boolean; write: boolean; narrowed: boolean }): any => new Proxy(target, { get(t, prop) {
      if (prop === "then") {
        if (st.select && !st.write && !st.narrowed) return (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "TEST the rows could not be read" } }).then(ok);
        return typeof t.then === "function" ? t.then.bind(t) : undefined;
      }
      const v = t[prop];
      if (typeof v !== "function") return v;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (...args: any[]) => {
        if (prop === "select") st.select = true;
        if (prop === "update" || prop === "upsert" || prop === "insert" || prop === "delete") st.write = true;
        if (prop === "eq" && (args[0] === "origin" || args[0] === "id")) st.narrowed = true;
        const r = v.apply(t, args);
        return r && typeof r === "object" && typeof r.then === "function" ? wrap(r, st) : r;
      };
    } });
    const failing = { rpc: svc.rpc.bind(svc), from: (table: string) => (table === "editing_dna_videos" ? wrap(svc.from(table), { select: false, write: false, narrowed: false }) : svc.from(table)) };
    const r = reader();
    const stuck = await runSlice({ ...b, client: failing }, deps(3, r, 300_000));
    expect(stuck.ok).toBe(false);
    expect(!stuck.ok && stuck.error).toMatch(/TEST the rows could not be read/);
    // The files were read and kept; the run has not ended, and nothing was written about patterns.
    expect(await statuses(b)).toEqual(["completed", "completed", "completed"]);
    const mid = await profile(b);
    expect([mid.analysisStatus, mid.analysisFinishedAt, mid.progress!.steps.patterns]).toEqual(["running", null, { state: "waiting" }]);
    // The next pick-up, after the lease, reads no file again and ends the run with the patterns step done.
    const done = await runSlice(b, deps(3, r, 600_000));
    expect(done.ok && done.data).toMatchObject({ ran: true, read: 0, ended: true, status: "completed" });
    expect(r.asked).toHaveLength(3);
    const p = await profile(b);
    expect(p.progress!.steps.patterns).toMatchObject({ state: "done", note: "Looked at 13 measures of length, pace, picture and sound across 3 videos: 8 with a usual value, 0 that vary, 5 with too few videos to say." });
    expect(p.cost.seconds).toBe(4.5);
  });

  it("every video the run read was then taken out: the step says that, not that none was read", async () => {
    const b = await newBrand("99999999-3333-4000-8300-000000000011");
    await startRun(b, sources(2), { now: at(0) });
    const r = reader();
    // The customer takes both out while the second file is being read.
    const read: typeof r.read = async (url) => {
      const out = await r.read(url);
      if (url.includes("TEST-r01")) { const rows = await listVideos(b); if (rows.ok) for (const v of rows.data) await setVideoExcluded(b, v.id, true); }
      return out;
    };
    const s = await runSlice(b, { read, fileFor: (v) => FILE(v.sourceRef), now: () => at(300_000) });
    expect(s.ok && s.data).toMatchObject({ ran: true, ended: true });
    const p = await profile(b);
    expect(p.progress!.steps.patterns).toMatchObject({ state: "skipped", note: PATTERN_NOTES.allTakenOut });
    expect(p.progress!.steps.patterns.note).not.toBe(PATTERN_NOTES.noVideos);
  });

  it("the step looks in every video of the brand that counts, not only in the ones this run chose", async () => {
    const b = await newBrand("99999999-3333-4000-8300-000000000005");
    // A video the brand uploaded was read before this run; the run itself chooses and reads two posts.
    const up = await saveVideo(b, {
      origin: "own_upload", sourceRef: "upload:TEST-earlier", fingerprint: "e".repeat(64), label: "TEST earlier upload", isSynthetic: true,
      availability: { metadata: true, thumbnail: false, footage: true, audio: true, transcript: false },
      analysisStatus: "partial", analysisVersion: 1, analyzedAt: at(0).toISOString(),
      measurements: { durationSec: 12, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true },
    });
    if (!up.ok) throw new Error(up.error);
    await startRun(b, sources(2), { now: at(0) });
    await toTheEnd(b, 2, reader());
    expect((await profile(b)).progress!.steps.patterns).toMatchObject({ state: "done", note: "Looked at 13 measures of length, pace, picture and sound across 3 videos: 8 with a usual value, 0 that vary, 5 with too few videos to say." });
    // The footage step still counts this run's own two files only.
    expect((await profile(b)).progress!.steps.footage).toMatchObject({ done: 2, total: 2 });
  });

  it("a brand's patterns are worked out from its rows as they stand: taking a video out changes the count at once, and another brand's videos are never counted", async () => {
    const mine = await newBrand("99999999-3333-4000-8300-000000000003");
    const theirs = await newBrand("99999999-3333-4000-8300-000000000004", U.O);
    await startRun(mine, sources(5), { now: at(0) });
    await toTheEnd(mine, 5, reader());
    await startRun(theirs, sources(9, "TEST-o"), { now: at(0) });
    await toTheEnd(theirs, 9, reader(), "TEST-o");
    const before = await brandPatterns(mine);
    if (!before.ok) throw new Error(before.error);
    expect(before.data.videos).toBe(5);
    const length = before.data.patterns.find((x) => x.path === "pacing.durationSec")!;
    expect([length.seen, length.of, length.confidence, length.says]).toEqual([5, 5, "medium", "Videos run 9 to 15 seconds in 5 of 5 videos."]);
    expect(length.status).toBe("observed");
    // The customer takes one out: it is gone from the evidence the next time it is asked for.
    const rows = await listVideos(mine);
    if (!rows.ok) throw new Error(rows.error);
    await setVideoExcluded(mine, rows.data[0].id, true);
    const after = await brandPatterns(mine);
    if (!after.ok) throw new Error(after.error);
    const now = after.data.patterns.find((x) => x.path === "pacing.durationSec")!;
    expect([after.data.videos, now.seen, now.of, now.confidence]).toEqual([4, 4, 4, "low"]);
    expect([...now.agreeing, ...now.differing]).not.toContain(rows.data[0].id);
    // Nothing was stored by asking: no preference row exists for either brand.
    expect((await db.query(`select count(*)::int as n from public.editing_preferences where workspace_id = any($1)`, [[mine.workspace!.id, theirs.workspace!.id]])).rows).toEqual([{ n: 0 }]);
    // The other brand's nine are its own.
    const other = await brandPatterns(theirs);
    expect(other.ok && other.data.videos).toBe(9);
    // Someone naming this brand under another owner gets nothing of it.
    const wrong = await brandPatterns({ client: svc, ownerId: U.A, workspace: { id: mine.workspace!.id } });
    expect(wrong.ok && wrong.data.videos).toBe(0);
  });
});

describe("a brand's patterns by kind of video, on the database", () => {
  it("each kind is read from the rows as they stand, on whose word each video is in it, and a kind the customer sets later is counted as theirs at once", async () => {
    const b = await newBrand("99999999-3333-4000-8300-000000000006");
    // SOCIA's read has grouped the six posts into two kinds.
    await startRun(b, { ...sources(6), readFormats: [{ name: "TEST talking", ids: ["TEST-r00", "TEST-r01", "TEST-r02"] }, { name: "TEST food", ids: ["TEST-r03", "TEST-r04", "TEST-r05"] }], keptFormats: [] }, { now: at(0) });
    await toTheEnd(b, 6, reader());
    const found = await brandPatternsByKind(b);
    if (!found.ok) throw new Error(found.error);
    expect(found.data.all.videos).toBe(6);
    expect(found.data.kinds.map((k) => [k.kind, k.videos, k.byCustomer, k.bySocia, k.notes[0]])).toEqual([
      ["TEST food", 3, 0, 3, KIND_NOTES.suggested], ["TEST talking", 3, 0, 3, KIND_NOTES.suggested],
    ]);
    // The customer says one video is food: that row is theirs, and the kind says so the next time it is asked for.
    const rows = await listVideos(b);
    if (!rows.ok) throw new Error(rows.error);
    const one = rows.data.find((v) => v.sourceRef === "TEST-r03")!;
    await db.query(`update public.editing_dna_videos set format_basis = 'customer' where id = $1`, [one.id]);
    const again = await brandPatternsByKind(b);
    expect(again.ok && again.data.kinds.map((k) => [k.kind, k.byCustomer, k.bySocia])).toEqual([["TEST food", 1, 2], ["TEST talking", 0, 3]]);
    // Asking changed nothing: every row's kind and who named it are as they were.
    const after = await listVideos(b);
    expect(after.ok && after.data.map((v) => [v.sourceRef, v.format, v.formatBasis]).sort()).toEqual([
      ["TEST-r00", "TEST talking", "observed"], ["TEST-r01", "TEST talking", "observed"], ["TEST-r02", "TEST talking", "observed"],
      ["TEST-r03", "TEST food", "customer"], ["TEST-r04", "TEST food", "observed"], ["TEST-r05", "TEST food", "observed"],
    ]);
    // Another owner naming this brand gets nothing of it.
    const wrong = await brandPatternsByKind({ client: svc, ownerId: U.A, workspace: { id: b.workspace!.id } });
    expect(wrong.ok && [wrong.data.all.videos, wrong.data.kinds]).toEqual([0, []]);
    // Every post of the brand is read, not only the one that counts for each file: the customer's word on a later
    // post of a file is that video's kind. (An upload of the same file as TEST-r00, stored later, named by the customer.)
    const first = after.ok ? after.data.find((v) => v.sourceRef === "TEST-r00")! : null;
    const upload = await saveVideo(b, { origin: "own_upload", sourceRef: "upload:TEST-same-file", fingerprint: first!.fingerprint, label: "TEST the same file, uploaded", isSynthetic: true,
      availability: { metadata: true, thumbnail: false, footage: true, audio: true, transcript: false } });
    if (!upload.ok) throw new Error(upload.error);
    await db.query(`update public.editing_dna_videos set format = 'TEST tour', format_basis = 'customer' where id = $1`, [upload.data.id]);
    const moved = await brandPatternsByKind(b);
    expect(moved.ok && moved.data.kinds.map((k) => [k.kind, k.videos, k.byCustomer])).toEqual([["TEST food", 3, 1], ["TEST talking", 2, 0], ["TEST tour", 1, 1]]);
    expect(moved.ok && moved.data.all.videos).toBe(6);
    const whole = await brandPatterns(b);
    expect(moved.ok && whole.ok && moved.data.all).toEqual(whole.ok && whole.data);
    // Rows that cannot be read are a failure, not a brand with no kinds.
    const refused = { rpc: svc.rpc.bind(svc), from: () => { const gone = { data: null, error: { message: "TEST the rows could not be read" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) }); return q; } };
    expect(await brandPatternsByKind({ ...b, client: refused })).toMatchObject({ ok: false });
    expect(await brandPatterns({ ...b, client: refused })).toMatchObject({ ok: false });
  });
});

describe("the profile a person is shown, from the real rows", () => {
  it("holds this brand's study, videos, patterns and preferences, and nothing of another brand or of the same owner's other brand", async () => {
    const mine = await newBrand("99999999-3333-4000-8300-000000000007");
    const sibling = await newBrand("99999999-3333-4000-8300-000000000008");
    const theirs = await newBrand("99999999-3333-4000-8300-000000000009", U.O);
    for (const [b, prefix, count] of [[mine, "TEST-m", 5], [sibling, "TEST-s", 3], [theirs, "TEST-t", 4]] as const) {
      await startRun(b, sources(count, prefix), { now: at(0) });
      await toTheEnd(b, count, reader(), prefix);
    }
    const stated = { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true } as const;
    expect((await createPreference(mine, { ...stated, category: "captions", name: "TEST mine captions top", value: { captions: { placement: { slot: "top" } } } }, "TEST")).ok).toBe(true);
    expect((await createPreference(sibling, { ...stated, category: "captions", name: "TEST sibling captions bottom", value: { captions: { placement: { slot: "bottom" } } } }, "TEST")).ok).toBe(true);
    expect((await createPreference(theirs, { ...stated, category: "pacing", name: "TEST theirs slow", value: { pacing: { rhythm: "slow" } } }, "TEST")).ok).toBe(true);
    const load = async (b: BrandCtx) => {
      const [p, v, f] = [await getProfile(b), await listVideos(b), await listPreferences(b)];
      if (!p.ok || !v.ok || !f.ok) throw new Error("not loaded");
      return profileView(p.data, v.data, f.data);
    };
    const view = await load(mine);
    expect([view.run.status, view.counts, view.run.finishedAt != null]).toEqual(["completed", { own: 5, references: 0, read: 5, excluded: 0, counted: 5 }, true]);
    // The videos shown are exactly this brand's rows, by id, and none of them is a row of either other brand.
    const idsOf = async (b: BrandCtx) => { const r = await listVideos(b); if (!r.ok) throw new Error(r.error); return r.data.map((x) => x.id).sort(); };
    const [mineIds, siblingIds, theirIds] = [await idsOf(mine), await idsOf(sibling), await idsOf(theirs)];
    expect(view.videos.map((x) => x.id).sort()).toEqual(mineIds);
    expect(mineIds.some((id) => siblingIds.includes(id) || theirIds.includes(id))).toBe(false);
    for (const pattern of view.patterns.all) for (const id of [...pattern.agreeing, ...pattern.differing]) expect(mineIds).toContain(id);
    expect(view.patterns.all.find((x) => x.path === "pacing.durationSec")).toMatchObject({ seen: 5, of: 5, status: "observed" });
    expect(view.preferences.map((x) => [x.name, x.standing, x.support.map((m) => m.level)])).toEqual([["TEST mine captions top", "stated", ["set_by_rule"]]]);
    const shown = JSON.stringify(view);
    expect(shown).not.toMatch(/sibling|theirs/);
    for (const id of [...siblingIds, ...theirIds]) expect(shown.includes(id)).toBe(false);
    expect(shown).not.toMatch(new RegExp(`${U.B}|${U.O}|${mine.workspace!.id}`));
    // The other brands see their own.
    expect((await load(sibling)).counts.own).toBe(3);
    expect((await load(theirs)).preferences.map((x) => x.name)).toEqual(["TEST theirs slow"]);
    // Someone naming this brand under another owner is shown an empty profile, not this one.
    const wrong = await load({ client: svc, ownerId: U.A, workspace: { id: mine.workspace!.id } });
    expect([wrong.run.status, wrong.videos, wrong.preferences, wrong.counts.counted]).toEqual(["none", [], [], 0]);
  });
});
