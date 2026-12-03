// A run of Personal Editing DNA (lib/editingDna/run.ts) on the real migrations (PGlite), with the service-role
// client the server uses. No file is fetched and no tool is run: the reader is a stand-in that answers as told, so
// what is tested is the run itself: who holds it, what it writes, and that its progress is a count of rows.
// Every video is synthetic ("TEST").

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { RUN, RUN_NOTES, instagramFiles, runSlice, startRun, type RunDeps } from "@/lib/editingDna/run";
import type { FileReading, ReadResult } from "@/lib/editingDna/readFile";
import { confirmProfile, getProfile, listVideoForStudy, listVideos, setVideoExcluded } from "@/lib/editingDna/store";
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
            const run = w.maybeSingle.bind(w);
            w.maybeSingle = async () => { if (left > 0) { left--; await hook(); } return run(); };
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
    expect(p.progress!.steps.sampling).toMatchObject({ state: "done", done: 15, total: 30, note: "15 of 30 videos chosen to study." });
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
    for (const s of ["patterns", "profile", "recommendations"] as const) expect(p.progress!.steps[s]).toMatchObject({ state: "skipped", note: RUN_NOTES.notBuilt });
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
    // One post has no file at all; the others are answered as below.
    const files = instagramFiles(media(6).filter((m) => m.id !== "TEST-r00"));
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
    expect(two.ok && two.data).toEqual({ ran: true, read: 1, unread: 5, left: 0, ended: true, status: "partial" });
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
    expect(by.get("TEST-r04")!.limitations[0]).toMatch(/^The reading could not be kept: A reading is completed only when/);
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
    const first = reader({ "TEST-r01": { ok: false, reason: "no_ffmpeg", detail: "The tool that reads video files is not available here.", cost: { seconds: 0 } } });
    const s = await runSlice(b, deps(5, first, 1000));
    expect(s.ok && s.data).toEqual({ ran: true, read: 1, unread: 0, left: 4, ended: true, status: "partial" });
    const p = await profile(b);
    expect([p.analysisStatus, p.analysisError]).toEqual(["partial", RUN_NOTES.noTool]);
    expect(p.progress!.steps.footage).toMatchObject({ state: "failed", done: 1, total: 5, note: RUN_NOTES.noTool });
    expect(p.progress!.steps.audio).toEqual({ state: "waiting" });
    expect(await statuses(b)).toEqual(["completed", "pending", "pending", "pending", "pending"]);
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
    expect([p.analysisStatus, p.analysisError, started.data.listed, started.data.toRead]).toEqual(["partial", null, 6, 0]);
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
