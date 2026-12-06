// The job that moves Personal Editing DNA's runs (lib/editingDna/runJob.ts) on the real migrations (PGlite), with
// stand-ins for what it reaches outside: the account switch, the brand's Instagram media and the file reader.
// Every video is synthetic ("TEST").

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import type { FileReading, ReadResult } from "@/lib/editingDna/readFile";
import { READ_LIMITS, READ_MAX_MS } from "@/lib/editingDna/readFile";
import { RUN, RUN_NOTES, runSlice, startRun, stopRun } from "@/lib/editingDna/run";
import { JOB, OFF_NOTE, pickUpRuns, startBrandRun, waitingRuns, type Brand, type JobDeps } from "@/lib/editingDna/runJob";
import { getProfile, listVideos } from "@/lib/editingDna/store";
import { analysisProgress } from "@/lib/editingDna/types";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = Date.parse("2026-12-02T15:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms);
const FILE = (id: string) => `https://scontent.cdninstagram.com/v/${id}.mp4`;
const media = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${String(i).padStart(2, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(Date.UTC(2026, 10, 1) - i * 86_400_000).toISOString(),
  media_url: FILE(`${prefix}${String(i).padStart(2, "0")}`), like_count: 10 + i, comments_count: 1, insights: { views: 500 + i * 10 },
}));
const whole = (url: string): ReadResult => ({ ok: true, data: {
  status: "completed", fingerprint: Buffer.from(url).toString("hex").padEnd(64, "0").slice(-64), had: { footage: true, audio: true },
  measurements: { durationSec: 12, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true, silenceShare: 0.2 },
  limitations: ["TEST cuts are found where the picture changes sharply"], cost: { seconds: 1.5, bytes: 1000 } } as FileReading });
const ctxOf = (b: Brand): BrandCtx => ({ client: svc, ownerId: b.ownerId, workspace: { id: b.wsId } });
const prefixOf = (b: Brand) => `TEST-${b.wsId.slice(-4)}-`;
/** Stand-ins: every brand switched on unless named in `off`; each brand's media named after it; a reader that remembers what it was asked. */
const stand = (ms: number, o: { off?: string[]; videos?: number; noInstagram?: string[]; mediaThrows?: string[]; throwFor?: string[]; clock?: () => Date } = {}) => {
  const asked: string[] = [];
  const checked: string[] = [];
  const deps: JobDeps = {
    svc,
    enabled: async (b) => { checked.push(b.wsId); if (o.throwFor?.includes(b.wsId)) throw new Error("TEST the switch could not be read"); return !o.off?.includes(b.wsId); },
    instagram: async (b) => { if (o.mediaThrows?.includes(b.wsId)) throw new Error("TEST the media could not be loaded"); return o.noInstagram?.includes(b.wsId) ? null : { media: media(o.videos ?? 3, prefixOf(b)), collectedAt: new Date(T0 - 60_000).toISOString() }; },
    read: async (url) => { asked.push(url); return whole(url); },
    now: o.clock ?? (() => at(ms)),
  };
  return { deps, asked, checked };
};
const newBrand = async (n: number, owner: string = U.B): Promise<Brand> => {
  const wsId = `99999999-4444-4000-8000-${String(n).padStart(12, "0")}`;
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST job', false)`, [wsId, owner]);
  return { ownerId: owner, wsId };
};
const status = async (b: Brand) => { const p = await getProfile(ctxOf(b)); if (!p.ok || !p.data) return null; return p.data; };
const clear = () => db.query(`update public.editing_dna_profiles set analysis_status = 'completed' where analysis_status in ('queued', 'running')`);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("starting a brand's run for the person who asked", () => {
  it("lists the brand's videos when its account is switched on, and reads no file", async () => {
    const b = await newBrand(1);
    const s = stand(0);
    const started = await startBrandRun(s.deps, b, U.B);
    expect(started.ok && started.data.started && [started.data.listed, started.data.toRead]).toEqual([3, 3]);
    expect(s.asked).toEqual([]);
    expect((await status(b))?.analysisStatus).toBe("queued");
  });

  it("does nothing at all when the account is not switched on, or when the switch cannot be read", async () => {
    for (const [n, o] of [[2, { off: true }], [3, { throws: true }]] as const) {
      const b = await newBrand(n);
      const s = stand(0, "off" in o ? { off: [b.wsId] } : { throwFor: [b.wsId] });
      const refused = await startBrandRun(s.deps, b, U.B);
      expect(refused).toEqual({ ok: false, code: "off", error: "Personal Editing DNA is not available for this account." });
      expect(await status(b)).toBeNull();
      const rows = await listVideos(ctxOf(b));
      expect(rows.ok && rows.data).toEqual([]);
    }
  });

  it("with no Instagram connected there is nothing to study, and the run says so", async () => {
    const b = await newBrand(4);
    const started = await startBrandRun(stand(0, { noInstagram: [b.wsId] }).deps, b, U.B);
    expect(started.ok && started.data.started).toBe(true);
    const p = await status(b);
    expect([p?.analysisStatus, p?.analysisError]).toEqual(["failed", "There are no videos to study yet."]);
  });

  it("media that could not be loaded is not taken for a brand with no videos: nothing is started, and it says so", async () => {
    const b = await newBrand(6);
    const s = stand(0, { mediaThrows: [b.wsId] });
    expect(await startBrandRun(s.deps, b, U.B)).toEqual({ ok: false, code: "no_media", error: "TEST the media could not be loaded" });
    expect(await status(b)).toBeNull();
    const rows = await listVideos(ctxOf(b));
    expect(rows.ok && rows.data).toEqual([]);
  });

  it("starts nothing for a brand under someone who does not own it", async () => {
    const b = await newBrand(5);
    const wrong = { ownerId: U.A, wsId: b.wsId };
    const refused = await startBrandRun(stand(0).deps, wrong, U.A);
    expect(refused.ok).toBe(false);
    expect(await status(b)).toBeNull();
  });
});

describe("which runs are waiting for someone", () => {
  it("queued runs, and running ones not heard from for the lease; never one someone is working on or one that has ended", async () => {
    await clear();
    const [queued, working, died, ended, never] = [await newBrand(10), await newBrand(11), await newBrand(12), await newBrand(13), await newBrand(14)];
    for (const b of [queued, working, died, ended]) await startBrandRun(stand(0).deps, b, U.B);
    // One is being worked on right now (heard from at 1000), one was left running by a pick-up that died at 1000.
    for (const b of [working, died]) await db.query(`update public.editing_dna_profiles set analysis_status = 'running', progress = jsonb_set(progress, '{updatedAt}', to_jsonb($2::text)) where workspace_id = $1`, [b.wsId, at(1000).toISOString()]);
    await db.query(`update public.editing_dna_profiles set analysis_status = 'completed' where workspace_id = $1`, [ended.wsId]);
    const soon = await waitingRuns(svc, at(2000));
    expect(soon.map((b) => b.wsId)).toEqual([queued.wsId]);
    const later = await waitingRuns(svc, at(1000 + RUN.leaseMs));
    expect(later.map((b) => b.wsId).sort()).toEqual([queued.wsId, working.wsId, died.wsId].sort());
    expect(later.some((b) => b.wsId === never.wsId || b.wsId === ended.wsId)).toBe(false);
    expect(later.every((b) => b.ownerId === U.B)).toBe(true);
    expect(await waitingRuns(svc, at(1000 + RUN.leaseMs), 1)).toHaveLength(1);
  });

  it("a database that cannot be read, or has no such table yet, has none: the job is quiet, not broken", async () => {
    const broken = { from: () => { throw new Error("TEST no database"); } };
    expect(await waitingRuns(broken, at(0))).toEqual([]);
    const gone = { data: null, error: { message: 'relation "editing_dna_profiles" does not exist' } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) });
    const missing = { from: () => q };
    expect(await waitingRuns(missing, at(0))).toEqual([]);
    expect(await pickUpRuns({ ...stand(0).deps, svc: missing })).toEqual([]);
  });
});

describe("the job picking runs up", () => {
  it("reads a few files of each waiting run, each brand from its own media, and carries a run to its end over several calls", async () => {
    await clear();
    const [a, b] = [await newBrand(20), await newBrand(21, U.O)];
    for (const x of [a, b]) await startBrandRun(stand(0, { videos: 6 }).deps, x, x.ownerId);
    const s = stand(1000, { videos: 6 });
    const first = await pickUpRuns(s.deps);
    expect(first.map((p) => [p.brand.wsId, p.outcome, p.slice && p.slice.ran && [p.slice.read, p.slice.left]])).toEqual([[a.wsId, "slice", [4, 2]], [b.wsId, "slice", [4, 2]]]);
    // Each file asked for belongs to the brand whose run it was read for.
    expect(s.asked.filter((u) => u.includes(prefixOf(a)))).toHaveLength(4);
    expect(s.asked.filter((u) => u.includes(prefixOf(b)))).toHaveLength(4);
    expect(s.checked).toEqual([a.wsId, b.wsId]);
    const second = await pickUpRuns(stand(2000, { videos: 6 }).deps);
    expect(second.map((p) => p.slice && p.slice.ran && [p.slice.read, p.slice.ended, p.slice.status])).toEqual([[2, true, "completed"], [2, true, "completed"]]);
    for (const x of [a, b]) expect((await status(x))?.cost).toMatchObject({ seconds: 9, runs: 1 });
    expect(await pickUpRuns(stand(3000).deps)).toEqual([]);
  });

  it("an account switched off since its run began: the run is stopped, saying so, and no file of it is fetched", async () => {
    await clear();
    const [on, off] = [await newBrand(30), await newBrand(31)];
    for (const x of [on, off]) await startBrandRun(stand(0).deps, x, U.B);
    const s = stand(1000, { off: [off.wsId] });
    const picked = await pickUpRuns(s.deps);
    expect(picked.map((p) => [p.brand.wsId, p.outcome])).toEqual([[on.wsId, "slice"], [off.wsId, "stopped_off"]]);
    expect(s.asked.some((u) => u.includes(prefixOf(off)))).toBe(false);
    const p = await status(off);
    expect([p?.analysisStatus, p?.analysisError, p?.analysisFinishedAt]).toEqual(["failed", OFF_NOTE, at(1000).toISOString()]);
    expect(p?.progress?.steps.footage).toMatchObject({ state: "failed", note: OFF_NOTE });
    expect(analysisProgress.safeParse(p?.progress).success).toBe(true);
    const rows = await listVideos(ctxOf(off));
    expect(rows.ok && rows.data.every((v) => v.analysisStatus === "pending")).toBe(true);
    // Switched off part way: what was read is kept and the run says it is partial.
    const part = await newBrand(32);
    await startBrandRun(stand(0, { videos: 6 }).deps, part, U.B);
    await pickUpRuns(stand(2000, { videos: 6 }).deps);
    const stopped = await pickUpRuns(stand(3000, { videos: 6, off: [part.wsId] }).deps);
    expect(stopped.find((x) => x.brand.wsId === part.wsId)?.outcome).toBe("stopped_off");
    const q = await status(part);
    expect([q?.analysisStatus, q?.analysisError, q?.cost.seconds]).toEqual(["partial", OFF_NOTE, 6]);
  });

  it("one brand's trouble is that brand's alone: the switch that cannot be read counts as off, and the next brand is still picked up", async () => {
    await clear();
    const [bad, good] = [await newBrand(40), await newBrand(41)];
    for (const x of [bad, good]) await startBrandRun(stand(0).deps, x, U.B);
    const s = stand(1000, { throwFor: [bad.wsId] });
    const picked = await pickUpRuns(s.deps);
    expect(picked.map((p) => [p.brand.wsId, p.outcome])).toEqual([[bad.wsId, "stopped_off"], [good.wsId, "slice"]]);
    expect(s.asked.every((u) => u.includes(prefixOf(good)))).toBe(true);
    // Instagram no longer connected: the run's videos have no file to find, which is recorded video by video.
    const noMedia = await newBrand(42);
    await startBrandRun(stand(0).deps, noMedia, U.B);
    const t = stand(2000, { noInstagram: [noMedia.wsId] });
    const again = await pickUpRuns(t.deps);
    const mine = again.find((x) => x.brand.wsId === noMedia.wsId);
    expect(mine?.slice && mine.slice.ran && [mine.slice.read, mine.slice.unread, mine.slice.status]).toEqual([0, 3, "failed"]);
    expect(t.asked.some((u) => u.includes(prefixOf(noMedia)))).toBe(false);
    // Each video says why: not that the platform gave no file, but that Instagram is no longer connected.
    const rows = await listVideos(ctxOf(noMedia));
    expect(rows.ok && rows.data.map((v) => [v.analysisStatus, v.limitations])).toEqual(Array(3).fill(["unavailable", [RUN_NOTES.notConnected]]));
  });

  it("media that could not be loaded: no video is marked and no reason invented; the run waits, and reads when the media loads", async () => {
    await clear();
    const [blind, fine] = [await newBrand(43), await newBrand(44)];
    for (const x of [blind, fine]) await startBrandRun(stand(0).deps, x, U.B);
    const s = stand(1000, { mediaThrows: [blind.wsId] });
    const picked = await pickUpRuns(s.deps);
    expect(picked.map((p) => [p.brand.wsId, p.outcome, p.error ?? null])).toEqual([[blind.wsId, "no_media", "TEST the media could not be loaded"], [fine.wsId, "slice", null]]);
    expect(picked[0].slice).toEqual({ ran: true, read: 0, unread: 0, left: 3, ended: false, status: "queued" });
    expect(s.asked.every((u) => u.includes(prefixOf(fine)))).toBe(true);
    const rows = await listVideos(ctxOf(blind));
    expect(rows.ok && rows.data.map((v) => [v.analysisStatus, v.limitations])).toEqual(Array(3).fill(["pending", []]));
    const p = await status(blind);
    expect([p?.analysisStatus, p?.analysisError, p?.progress?.slices]).toEqual(["queued", null, 1]);
    // The media loads again: the same run is read to its end.
    const later = await pickUpRuns(stand(2000).deps);
    expect(later.map((x) => [x.brand.wsId, x.outcome, x.slice && x.slice.ran && [x.slice.read, x.slice.status]])).toEqual([[blind.wsId, "slice", [3, "completed"]]]);
  });

  it("media that never loads does not keep a run waiting for ever: it is stopped as one that went on too long, with no video marked", async () => {
    await clear();
    const b = await newBrand(47);
    await startBrandRun(stand(0).deps, b, U.B);
    let calls = 0;
    for (; calls < RUN.maxSlices + 2; calls++) {
      const picked = await pickUpRuns(stand((calls + 1) * 60_000, { mediaThrows: [b.wsId] }).deps);
      if (!picked.length) break;
      expect(picked[0].outcome).toBe("no_media");
    }
    // As many pick-ups as a run may have, and the one after them, which stops it.
    expect(calls).toBe(RUN.maxSlices + 1);
    const p = await status(b);
    expect([p?.analysisStatus, p?.analysisError]).toEqual(["failed", RUN_NOTES.stopped]);
    const rows = await listVideos(ctxOf(b));
    expect(rows.ok && rows.data.map((v) => [v.analysisStatus, v.limitations])).toEqual(Array(3).fill(["pending", []]));
  });

  it("an error nobody expected while picking one brand up is recorded for that brand, and the next is still picked up", async () => {
    await clear();
    const [first, second] = [await newBrand(45), await newBrand(46)];
    for (const x of [first, second]) await startBrandRun(stand(0).deps, x, U.B);
    // The database gives way on the second thing asked of it: the first brand's own profile.
    let asked = 0;
    const flaky = { rpc: svc.rpc.bind(svc), from: (table: string) => { if (++asked === 2) throw new Error("TEST the database gave way"); return svc.from(table); } };
    const s = stand(1000);
    const picked = await pickUpRuns({ ...s.deps, svc: flaky });
    expect(picked.map((p) => [p.brand.wsId, p.outcome, p.error ?? null])).toEqual([[first.wsId, "error", "TEST the database gave way"], [second.wsId, "slice", null]]);
    expect(s.asked.every((u) => u.includes(prefixOf(second)))).toBe(true);
    // Nothing of the first brand's run was lost: the next call picks it up.
    const again = await pickUpRuns(stand(2000).deps);
    expect(again.map((p) => [p.brand.wsId, p.outcome])).toEqual([[first.wsId, "slice"]]);
  });

  it("picks up no more runs than a call may", async () => {
    await clear();
    const brands = [await newBrand(50), await newBrand(51), await newBrand(52), await newBrand(53), await newBrand(54)];
    for (const x of brands) await startBrandRun(stand(0).deps, x, U.B);
    expect(await pickUpRuns(stand(1000).deps)).toHaveLength(JOB.runs);
    expect(await pickUpRuns(stand(2000).deps, { runs: 1 })).toHaveLength(1);
  });

  it("the time a call may take: the longest read begun at the last allowed moment still ends inside the route's limit", () => {
    // Every timed step of a read is in the sum: a step added to the reader without its limit here would let a call run over.
    const timed = Object.entries(READ_LIMITS).filter(([k]) => k.endsWith("Ms"));
    expect(timed.map(([k]) => k).sort()).toEqual(["extentMs", "fetchMs", "listenMs", "lookMs", "loudMs", "scanMs"]);
    expect(READ_MAX_MS).toBe(READ_LIMITS.fetchMs + 2 * READ_LIMITS.extentMs + READ_LIMITS.scanMs + READ_LIMITS.lookMs + READ_LIMITS.listenMs + READ_LIMITS.loudMs);
    expect([READ_MAX_MS, JOB.limitMs, JOB.marginMs, JOB.startWithinMs]).toEqual([195_000, 300_000, 30_000, 75_000]);
    expect(JOB.startWithinMs + READ_MAX_MS + JOB.marginMs).toBe(JOB.limitMs);
    // A run is heard from after every file, so its lease has to outlast the longest one file can take, with the
    // same margin for what a read does between its timed steps: a step added to the reader, or a limit raised,
    // that let one file outlast the lease would let a second pick-up take a run that is still being worked on.
    expect(RUN.leaseMs).toBeGreaterThanOrEqual(READ_MAX_MS + JOB.marginMs);
    expect(RUN.leaseMs).toBeLessThan(JOB.limitMs);
  });

  it("begins no file after the time allowed, counting the time the switch and the media took, and no run after it either", async () => {
    await clear();
    const [a, b] = [await newBrand(55), await newBrand(56)];
    for (const x of [a, b]) await startBrandRun(stand(0, { videos: 6 }).deps, x, U.B);
    // A clock the stand-ins move: asking the switch takes 30 s, each file 25 s.
    let t = 10_000;
    const began = t;
    const begun: number[] = [];
    const s = stand(0, { videos: 6, clock: () => at(t) });
    const deps: JobDeps = {
      ...s.deps,
      enabled: async () => { t += 30_000; return true; },
      read: async (url) => { begun.push(t - began); t += 25_000; return s.deps.read(url); },
    };
    const picked = await pickUpRuns(deps);
    // 75 s in all. The switch took 30, so the pick-up had 45: files begun at 30 and 55, none at 80. No time is left for the second run.
    expect(JOB.startWithinMs).toBe(75_000);
    expect(begun).toEqual([30_000, 55_000]);
    expect(begun.every((ms) => ms < JOB.startWithinMs)).toBe(true);
    expect(picked.map((p) => [p.brand.wsId, p.outcome, p.slice && p.slice.ran && [p.slice.read, p.slice.left]])).toEqual([[a.wsId, "slice", [2, 4]]]);
    expect((await status(b))?.analysisStatus).toBe("queued");
    // A call may ask for less time than the job's own, never more.
    expect(await pickUpRuns(stand(900_000).deps, { startWithinMs: 0 })).toEqual([]);
    let u = 0;
    const slow: number[] = [];
    const q = stand(0, { videos: 6, clock: () => at(2_000_000 + u) });
    await pickUpRuns({ ...q.deps, read: async (url) => { slow.push(u); u += 50_000; return q.deps.read(url); } }, { startWithinMs: 10 * JOB.limitMs });
    // Asked for ten times the limit, it still keeps to its own 75 s: files begun at 0 and 50 s, none at 100.
    expect(slow).toEqual([0, 50_000]);
  });

  it("the time the media takes is counted too, and a brand left with no time is reported as that, untouched", async () => {
    await clear();
    const [a, b] = [await newBrand(58), await newBrand(59)];
    for (const x of [a, b]) await startBrandRun(stand(0, { videos: 6 }).deps, x, U.B);
    let t = 20_000;
    const began = t;
    const begun: number[] = [];
    const loaded: string[] = [];
    const s = stand(0, { videos: 6, clock: () => at(t) });
    // Loading the media takes 50 s for the first brand, and each file 15 s; for the second brand it takes the rest.
    const deps: JobDeps = {
      ...s.deps,
      instagram: async (x) => { loaded.push(x.wsId); t += x.wsId === a.wsId ? 50_000 : 40_000; return s.deps.instagram(x); },
      read: async (url) => { begun.push(t - began); t += 15_000; return s.deps.read(url); },
    };
    const picked = await pickUpRuns(deps);
    // 75 s in all. The media took 50, so the first pick-up had 25: files begun at 50 and 65, none at 80.
    expect(begun).toEqual([50_000, 65_000]);
    // No time is left when the second brand comes up, so nothing of it is asked or loaded.
    expect(s.checked).toEqual([a.wsId]);
    expect(loaded).toEqual([a.wsId]);
    expect(picked.map((p) => [p.brand.wsId, p.outcome])).toEqual([[a.wsId, "slice"]]);

    // The window runs out while a brand's media loads: no file of it is begun, and it is reported as out of time.
    await clear();
    const c = await newBrand(61);
    await startBrandRun(stand(0).deps, c, U.B);
    let u = 0;
    const q = stand(0, { clock: () => at(3_000_000 + u) });
    const late = await pickUpRuns({ ...q.deps, instagram: async (x) => { u += JOB.startWithinMs; return q.deps.instagram(x); } });
    expect(late.map((p) => [p.brand.wsId, p.outcome])).toEqual([[c.wsId, "no_time"]]);
    expect(q.asked).toEqual([]);
    const p = await status(c);
    expect([p?.analysisStatus, p?.progress?.slices ?? 0]).toEqual(["queued", 0]);
  });

  it("media that could not be loaded for a run someone else holds is not reported as a pick-up without media", async () => {
    await clear();
    const b = await newBrand(62);
    await startBrandRun(stand(0).deps, b, U.B);
    const s = stand(1000, { mediaThrows: [b.wsId] });
    // Between the job finding the run waiting and its pick-up, another pick-up takes it.
    const deps: JobDeps = { ...s.deps, enabled: async () => {
      await db.query(`update public.editing_dna_profiles set analysis_status = 'running', progress = jsonb_set(progress, '{updatedAt}', to_jsonb($2::text)) where workspace_id = $1`, [b.wsId, at(1000).toISOString()]);
      return true;
    } };
    const picked = await pickUpRuns(deps);
    expect(picked.map((p) => [p.outcome, p.slice, p.error])).toEqual([["slice", { ran: false, reason: "held" }, "TEST the media could not be loaded"]]);
  });

  it("an account not switched on whose run someone else holds: nothing is stopped, and it is reported as held, not as stopped", async () => {
    await clear();
    const b = await newBrand(57);
    await startBrandRun(stand(0).deps, b, U.B);
    // Between the job finding the run waiting and asking the switch, another pick-up takes it.
    const s = stand(1000);
    const deps: JobDeps = { ...s.deps, enabled: async () => {
      await db.query(`update public.editing_dna_profiles set analysis_status = 'running', progress = jsonb_set(progress, '{updatedAt}', to_jsonb($2::text)) where workspace_id = $1`, [b.wsId, at(1000).toISOString()]);
      return false;
    } };
    expect((await pickUpRuns(deps)).map((p) => p.outcome)).toEqual(["held"]);
    expect((await status(b))?.analysisStatus).toBe("running");
  });

  it("a run someone else is working on is left to them", async () => {
    await clear();
    const b = await newBrand(60);
    await startBrandRun(stand(0, { videos: 6 }).deps, b, U.B);
    // A pick-up is at work (heard from just now); the job, looking for waiting runs, does not find it.
    await db.query(`update public.editing_dna_profiles set analysis_status = 'running', progress = jsonb_set(progress, '{updatedAt}', to_jsonb($2::text)) where workspace_id = $1`, [b.wsId, at(5000).toISOString()]);
    const s = stand(6000, { videos: 6 });
    expect(await pickUpRuns(s.deps)).toEqual([]);
    expect(s.asked).toEqual([]);
    expect(await stopRun(ctxOf(b), "TEST stop", at(6000))).toEqual({ ok: true, data: { stopped: false, why: "held" } });
  });
});

describe("stopping a run", () => {
  it("ends it with the reason given and what it cost, keeps what it read, and is a quiet no when there is nothing to stop", async () => {
    const b = await newBrand(70);
    expect(await stopRun(ctxOf(b), "TEST stop", at(0))).toEqual({ ok: true, data: { stopped: false, why: "no_run" } });
    await startRun(ctxOf(b), { instagram: { media: media(6, prefixOf(b)), collectedAt: null } }, { now: at(0) });
    const s = stand(1000, { videos: 6 });
    await runSlice(ctxOf(b), { read: s.deps.read, fileFor: (v) => FILE(v.sourceRef), now: () => at(1000) });
    const stopped = await stopRun(ctxOf(b), "  TEST the account was closed  ", at(2000));
    expect(stopped).toEqual({ ok: true, data: { stopped: true, status: "partial" } });
    const p = await status(b);
    expect([p?.analysisStatus, p?.analysisError, p?.cost]).toEqual(["partial", "TEST the account was closed", { seconds: 6, bytes: 4000, runs: 1, lastRun: { seconds: 6, bytes: 4000 } }]);
    expect(p?.progress?.steps.footage).toMatchObject({ state: "failed", done: 4, total: 6, note: "TEST the account was closed" });
    const rows = await listVideos(ctxOf(b));
    expect(rows.ok && rows.data.map((v) => v.analysisStatus).sort()).toEqual(["completed", "completed", "completed", "completed", "pending", "pending"]);
    expect(await stopRun(ctxOf(b), "TEST again", at(3000))).toEqual({ ok: true, data: { stopped: false, why: "no_run" } });
    // Another owner naming this brand stops nothing.
    await startRun(ctxOf(b), { instagram: { media: media(6, prefixOf(b)), collectedAt: null } }, { now: at(4000) });
    expect(await stopRun({ client: svc, ownerId: U.A, workspace: { id: b.wsId } }, "TEST theirs", at(5000))).toEqual({ ok: true, data: { stopped: false, why: "no_run" } });
    expect((await status(b))?.analysisStatus).toBe("queued");
    void W;
  });
});
