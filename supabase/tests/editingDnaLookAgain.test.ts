// A look at videos that were already read (lib/editingDna/lookAgain.ts, and its pass in the job, runJob.ts
// pickUpLooks), on the real migrations (PGlite) with the real store of what was seen. Every still and every model
// answer here is made up ("TEST"): no file is fetched and no model is called.
//
// Noah, 2026-12-05: "Build a way to visually analyze videos that have already completed technical analysis. Do not
// require the entire study to restart. ... Reuse existing measurements, fingerprints, cached observations and
// authorized media where available. Only execute missing, outdated or explicitly requested analysis. Prevent
// duplicate paid calls and respect configurable cost limits."

import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { claudeMicros } from "@/lib/aiSpend";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { planFrames } from "@/lib/editingDna/framePlan";
import { LOOK_AGAIN, LOOK_AGAIN_NOTES, lookAtReadVideos, type LookAgainDeps } from "@/lib/editingDna/lookAgain";
import type { FileReading, ReadResult, StillsAgain } from "@/lib/editingDna/readFile";
import { instagramFiles, runSlice, startRun, type RunDeps } from "@/lib/editingDna/run";
import { JOB, pickUpLooks, studiedBrands, type JobDeps } from "@/lib/editingDna/runJob";
import { getProfile, listVideos, setVideoExcluded } from "@/lib/editingDna/store";
import { STUDY_LOOK, type StudyLookDeps } from "@/lib/editingDna/studyLook";
import { OBSERVATION_KINDS, OBSERVATION_LIMITS, fileKey, type ObservationKind } from "@/lib/videoObservations/keys";
import { lookAtTypography, lookBudget, type TakenFrame } from "@/lib/videoObservations/look";

vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn(async () => { throw new Error("TEST the model is never called in a test"); }) } }, createOnce: vi.fn(async () => { throw new Error("TEST the model is never called in a test"); }), FAST_MODEL: "claude-sonnet-5-5", effortFor: () => ({}) }));

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = Date.parse("2026-12-06T09:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms);
const MODEL = "claude-sonnet-5-5";
const USAGE = { input_tokens: 7000, output_tokens: 400 };
const PAID = claudeMicros(MODEL, USAGE);
const ALL = [...OBSERVATION_KINDS];
const FILE = (id: string) => `https://scontent.cdninstagram.com/v/${id}.mp4`;
const media = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${String(i).padStart(2, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(Date.UTC(2026, 10, 1) - i * 86_400_000).toISOString(),
  media_url: FILE(`${prefix}${String(i).padStart(2, "0")}`), like_count: 10 + i, comments_count: 1, insights: { views: 500 + i * 10 },
}));
const MEASURED = { durationSec: 12, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true, silenceShare: 0.2 };
const PLAN = planFrames(MEASURED).frames.map((f) => f.atSec);
const fingerprintOf = (url: string) => Buffer.from(url).toString("hex").padEnd(64, "0").slice(-64);
const still = (atSec: number): TakenFrame => ({ atSec, media_type: "image/jpeg", data: "VEVTVA==" });
const caption = { role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell", highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high" };
const kindsIn = (prompt: string) => ALL.filter((k) => prompt.includes(`"${k}":`));
const answerFor = (prompt: string, frames: TakenFrame[]): unknown => {
  const each = frames.map((_, i) => i);
  const whole: Record<ObservationKind, unknown> = {
    typography: { hasText: true, elements: [caption] },
    composition: { frames: each.map((frame) => ({ frame, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) },
    techniques: { frames: each.map((frame) => ({ frame, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) },
    color: { palette: ["#c8a064"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "medium" },
  };
  return Object.fromEntries(kindsIn(prompt).map((k) => [k, whole[k]]));
};
/** A reader with no look: the brand's study as it runs with the setting off. Every file measures `measurements`. */
const reading = (measurements: FileReading["measurements"]): RunDeps["read"] => async (url) => ({ ok: true, data: { status: "completed", fingerprint: fingerprintOf(url), had: { footage: true, audio: true }, measurements, limitations: ["TEST"], cost: { seconds: 1.5, bytes: 1000 } } as FileReading } as ReadResult);
const read = reading(MEASURED);
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
let made = 0;
/** A brand whose study has ended with every file read and nothing looked at. */
const studied = async (owner: string, n: number, prefix: string, read: RunDeps["read"] = reading(MEASURED)) => {
  const id = `99999999-7777-4000-8000-${String(++made).padStart(12, "0")}`;
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST look again', false)`, [id, owner]);
  const b = brand(owner, id);
  const s = await startRun(b, { instagram: { media: media(n, prefix), collectedAt: new Date(T0 - 60_000).toISOString() } }, { now: at(0) });
  if (!s.ok) throw new Error(s.error);
  for (let i = 1; i < 12; i++) {
    const r = await runSlice(b, { read, fileFor: instagramFiles(media(n, prefix)), now: () => at(i * 300_000) });
    if (!r.ok) throw new Error(r.error);
    if (r.data.ran && r.data.ended) return b;
  }
  throw new Error("the study did not end");
};
/** The pass's dependencies: switched on, with time and budget, a model that answers about what it is asked, and stills for any moment. */
const again = (n: number, prefix: string, over: { look?: Partial<StudyLookDeps>; stills?: LookAgainDeps["stills"]; fileFor?: LookAgainDeps["fileFor"] } = {}) => {
  const ask = vi.fn(async (prompt: string, frames: TakenFrame[], _opts?: { maxOutputTokens?: number }) => ({ answer: answerFor(prompt, frames), model: MODEL, usage: USAGE as { input_tokens: number; output_tokens: number } | null }));
  const addSpend = vi.fn(async (_micros: number) => undefined);
  const stills = vi.fn(over.stills ?? (async (_url: string, a: { fingerprint: string; times: number[] }): Promise<StillsAgain> => ({ ok: true, taken: a.times.map(still), asked: a.times.length, cost: { seconds: 2, bytes: 1000 } })));
  const look: StudyLookDeps = { svc, on: () => true, askWithin: () => ask, model: MODEL, spent: async () => false, addSpend, leftMs: () => 250_000, now: () => at(3_600_000), ...over.look };
  const deps: LookAgainDeps = { look, stills, fileFor: over.fileFor ?? instagramFiles(media(n, prefix)) };
  return { deps, ask, addSpend, stills };
};
const run = async (b: BrandCtx, deps: LookAgainDeps, opts: Parameters<typeof lookAtReadVideos>[2] = {}) => { const r = await lookAtReadVideos(b, deps, opts); if (!r.ok) throw new Error(r.error); return r.data; };
const kept = async (owner: string, prefix: string, n: number) => {
  const out: Record<string, string[]> = {};
  for (let i = 0; i < n; i++) {
    const key = fileKey(owner, fingerprintOf(FILE(`${prefix}${String(i).padStart(2, "0")}`)))!;
    out[`${prefix}${String(i).padStart(2, "0")}`] = (await db.query<{ kind: string; status: string; attempts: number; cost_micros: string }>(`select kind, status, attempts, cost_micros from public.video_observations where video_key = $1 order by kind`, [key])).rows.map((r) => `${r.kind}:${r.status}:${r.attempts}:${r.cost_micros}`);
  }
  return out;
};
const frozen = async (b: BrandCtx) => { const [p, v] = [await getProfile(b), await listVideos(b)]; if (!p.ok || !v.ok) throw new Error("not loaded"); return JSON.stringify([p.data?.analysisStatus, p.data?.version, p.data?.progress, v.data.map((x) => [x.id, x.analysisStatus, x.version, x.updatedAt, x.measurements])]); };

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("videos that were read before anyone looked", () => {
  it("are looked at a few at a time, from the file that was read and the measurements on record, without the study being touched", async () => {
    const b = await studied(U.B, 5, "TEST-la");
    const before = await frozen(b);
    const A = again(5, "TEST-la");
    const first = await run(b, A.deps);
    expect([first.needed, first.looked.map((l) => l.status), first.stopped]).toEqual([5, ["seen", "seen", "seen"], "enough"]);
    expect(LOOK_AGAIN.videosPerBrand).toBe(3);
    // The file asked for is the one that was read (its fingerprint), and only the frame plan's moments are taken.
    expect(A.stills.mock.calls.map((c) => [fingerprintOf(c[0]) === c[1].fingerprint, c[1].times])).toEqual([[true, PLAN], [true, PLAN], [true, PLAN]]);
    // One call of the model for each video, about all four kinds, with the answer sized for them.
    expect(A.ask.mock.calls.map((c) => [kindsIn(c[0]), c[1].map((f) => f.atSec), c[2]?.maxOutputTokens])).toEqual([[ALL, PLAN, lookBudget(ALL).outputTokens], [ALL, PLAN, lookBudget(ALL).outputTokens], [ALL, PLAN, lookBudget(ALL).outputTokens]]);
    expect(A.addSpend.mock.calls.map((c) => c[0])).toEqual([PAID, PAID, PAID]);
    expect(first.looked.every((l) => l.costUsd === PAID / 1e6)).toBe(true);
    // The rest at the next call; then there is nothing left to do, and nothing is fetched or asked.
    const B = again(5, "TEST-la");
    const second = await run(b, B.deps);
    expect([second.needed, second.looked.map((l) => l.status), second.stopped, B.ask.mock.calls.length]).toEqual([2, ["seen", "seen"], undefined, 2]);
    const C = again(5, "TEST-la");
    expect([await run(b, C.deps), C.stills.mock.calls.length, C.ask.mock.calls.length]).toEqual([{ looked: [], needed: 0 }, 0, 0]);
    const rows = await kept(U.B, "TEST-la", 5);
    expect(Object.values(rows).every((r) => r.length === 4 && r.every((x) => /:ok:1:\d+$/.test(x)))).toBe(true);
    // Nothing about the study or its readings changed: no status, no version, no measurement.
    expect(await frozen(b)).toBe(before);
  });

  it("only what is missing is asked: a video whose text was already read is asked about the other three, and one fully on record is not fetched", async () => {
    const b = await studied(U.B, 2, "TEST-lb");
    const key0 = fileKey(U.B, fingerprintOf(FILE("TEST-lb00")))!;
    const seen = await lookAtTypography({ svc, frames: async (times) => times.map(still), ask: async () => ({ answer: { hasText: true, elements: [caption] }, model: MODEL, usage: USAGE }), model: MODEL, now: () => at(0) }, { key: key0, measurements: MEASURED, maxUsd: 1 });
    expect(seen.status).toBe("seen");
    const A = again(2, "TEST-lb");
    const r = await run(b, A.deps);
    expect(r.needed).toBe(2);
    const asked = A.ask.mock.calls.map((c) => kindsIn(c[0]).join(","));
    expect(asked.sort()).toEqual(["composition,techniques,color", "typography,composition,techniques,color"].sort());
    expect((await kept(U.B, "TEST-lb", 2))["TEST-lb00"].map((x) => x.split(":").slice(0, 2).join(":"))).toEqual(["color:ok", "composition:ok", "techniques:ok", "typography:ok"]);
  });

  it("what the customer's other brand already paid for is not paid for again, and another customer's look at the same file does not count for this one", async () => {
    // TEST-la's files were looked at for U.B above. Another brand of U.B with the same files needs nothing.
    const mine = await studied(U.B, 5, "TEST-la");
    const A = again(5, "TEST-la");
    expect([await run(mine, A.deps), A.stills.mock.calls.length]).toEqual([{ looked: [], needed: 0 }, 0]);
    // Another customer with the same files: theirs are looked at for them.
    const theirs = await studied(U.A, 2, "TEST-la");
    const T = again(2, "TEST-la");
    const r = await run(theirs, T.deps);
    expect([r.needed, r.looked.map((l) => l.status), T.ask.mock.calls.length]).toEqual([2, ["seen", "seen"], 2]);
  });

  it("a person can ask for one video by name; a video taken out of the profile is not looked at", async () => {
    const b = await studied(U.B, 4, "TEST-lc");
    const videos = await listVideos(b);
    if (!videos.ok) throw new Error(videos.error);
    const byRef = (ref: string) => videos.data.find((v) => v.sourceRef === ref)!;
    await setVideoExcluded(b, byRef("TEST-lc03").id, true);
    const A = again(4, "TEST-lc");
    const one = await run(b, A.deps, { only: [byRef("TEST-lc02").id] });
    expect([one.needed, one.looked.map((l) => [l.video, l.status])]).toEqual([1, [[byRef("TEST-lc02").id, "seen"]]]);
    const rest = await run(b, again(4, "TEST-lc").deps);
    expect([rest.needed, rest.looked.map((l) => l.video).sort()]).toEqual([2, [byRef("TEST-lc00").id, byRef("TEST-lc01").id].sort()]);
    expect((await kept(U.B, "TEST-lc", 4))["TEST-lc03"]).toEqual([]);
  });
});

describe("a file that cannot be had", () => {
  it("is written as a failed try on each kind it needed, at no cost, and is not fetched again until its wait is over; after as many tries it is given up on", async () => {
    const b = await studied(U.B, 1, "TEST-ld");
    const gone: LookAgainDeps["stills"] = async () => ({ ok: false, reason: "fetch_failed", detail: "The file could not be fetched (status 404).", cost: { seconds: 1 } });
    let now = 3_600_000;
    const tryOnce = async () => { const A = again(1, "TEST-ld", { stills: gone, look: { now: () => at(now) } }); const r = await run(b, A.deps); return { r, A }; };
    const first = await tryOnce();
    expect(first.r.looked).toEqual([{ video: first.r.looked[0].video, status: "stills:fetch_failed", note: LOOK_AGAIN_NOTES.stills("The file could not be fetched (status 404).") }]);
    expect([first.A.ask.mock.calls.length, first.A.addSpend.mock.calls.length]).toEqual([0, 0]);
    expect((await kept(U.B, "TEST-ld", 1))["TEST-ld00"]).toEqual(ALL.slice().sort().map((k) => `${k}:failed:1:0`));
    // Straight away again: nothing is needed now, so nothing is fetched.
    const soon = await tryOnce();
    expect([soon.r, soon.A.stills.mock.calls.length]).toEqual([{ looked: [], needed: 0 }, 0]);
    // After the wait it is tried again, and after the last try allowed it is left for good.
    for (let attempt = 2; attempt <= OBSERVATION_LIMITS.maxAttempts; attempt++) {
      now += (OBSERVATION_LIMITS.retryAfterHours * 60 + 1) * 60_000;
      const next = await tryOnce();
      expect([attempt, next.r.needed, next.A.stills.mock.calls.length]).toEqual([attempt, 1, 1]);
    }
    now += (OBSERVATION_LIMITS.retryAfterHours * 60 + 1) * 60_000 * 10;
    const last = await tryOnce();
    expect([last.r, last.A.stills.mock.calls.length]).toEqual([{ looked: [], needed: 0 }, 0]);
    expect((await kept(U.B, "TEST-ld", 1))["TEST-ld00"]).toEqual(ALL.slice().sort().map((k) => `${k}:failed:${OBSERVATION_LIMITS.maxAttempts}:0`));
  });

  it("a file that is no longer the one that was read, one the media does not hold, and one no still could be taken from are each said as what they are, and nothing is asked", async () => {
    const b = await studied(U.B, 3, "TEST-le");
    const videos = await listVideos(b);
    if (!videos.ok) throw new Error(videos.error);
    const refOf = new Map(videos.data.map((v) => [v.id, v.sourceRef]));
    const A = again(3, "TEST-le", {
      fileFor: (v) => (v.sourceRef === "TEST-le01" ? { none: "notHeld" } : FILE(v.sourceRef)),
      stills: async (url, a) => (url.includes("TEST-le00") ? { ok: false, reason: "changed", detail: "The file at this address is not the file that was read, so no still was taken from it.", cost: {} } : { ok: true, taken: [], asked: a.times.length, cost: {} }),
    });
    const r = await run(b, A.deps);
    expect(Object.fromEntries(r.looked.map((l) => [refOf.get(l.video), [l.status, l.note]]))).toEqual({
      "TEST-le00": ["stills:changed", LOOK_AGAIN_NOTES.stills("The file at this address is not the file that was read, so no still was taken from it.")],
      "TEST-le01": ["no_file", LOOK_AGAIN_NOTES.noFile],
      "TEST-le02": ["no_stills", LOOK_AGAIN_NOTES.noStill],
    });
    expect([A.ask.mock.calls.length, A.addSpend.mock.calls.length]).toEqual([0, 0]);
    expect(Object.values(await kept(U.B, "TEST-le", 3)).every((rows) => rows.length === 4 && rows.every((x) => x.endsWith(":failed:1:0")))).toBe(true);
  });
});

describe("what is not the file's fault is not written against it", () => {
  it("a server with no tool to read video, or a fetch so slow that no still could be tried: nothing is written, no other video is tried, and the pass stops for every brand", async () => {
    const b = await studied(U.B, 3, "TEST-lq");
    for (const [reason, detail] of [["no_ffmpeg", "The tool that reads video files is not available here."], ["no_time", "Fetching and opening the file used up the time there was, so no still was tried."]] as const) {
      const A = again(3, "TEST-lq", { stills: async () => ({ ok: false, reason, detail, cost: {} }) });
      const r = await run(b, A.deps);
      expect(r).toEqual({ looked: [{ video: r.looked[0].video, status: `stills:${reason}`, note: LOOK_AGAIN_NOTES.server(detail) }], needed: 3, stopped: "server" });
      expect([A.stills.mock.calls.length, A.ask.mock.calls.length]).toEqual([1, 0]);
    }
    expect(await kept(U.B, "TEST-lq", 3)).toEqual({ "TEST-lq00": [], "TEST-lq01": [], "TEST-lq02": [] });
    // In the job: the brands after it are not opened.
    await studied(U.B, 1, "TEST-lr");
    const A = again(3, "TEST-lq", { stills: async () => ({ ok: false, reason: "no_ffmpeg", detail: "TEST no tool.", cost: {} }) });
    const deps: JobDeps = { svc, enabled: async () => true, instagram: async () => ({ media: [...media(3, "TEST-lq"), ...media(1, "TEST-lr")], collectedAt: null }), read, now: () => at(3_600_000), lookAgain: ({ leftMs }) => ({ look: { ...A.deps.look, leftMs }, stills: A.deps.stills }) };
    const picked = await pickUpLooks(deps, { began: at(3_600_000).getTime() });
    expect([picked.filter((x) => x.needed).length, picked.at(-1)?.stopped, A.stills.mock.calls.length]).toEqual([1, "server", 1]);
  });

  it("a failed try is written only on the kinds that were about to be asked, not on ones the cost ceiling was leaving for another time", async () => {
    const b = await studied(U.B, 1, "TEST-ls");
    // At five cents only the text on screen fits (the study-look tests hold the sums); the file then cannot be fetched.
    const A = again(1, "TEST-ls", { look: { maxUsd: () => 0.05 }, stills: async () => ({ ok: false, reason: "fetch_failed", detail: "The file could not be fetched (status 404).", cost: {} }) });
    const r = await run(b, A.deps);
    expect(r.looked.map((l) => l.status)).toEqual(["stills:fetch_failed"]);
    expect((await kept(U.B, "TEST-ls", 1))["TEST-ls00"]).toEqual(["typography:failed:1:0"]);
  });
});

describe("the same guards as a study's look", () => {
  it("off: nothing is read, fetched or asked; the ceiling reached, or too little time: nothing is fetched or asked and the pass says why it stopped", async () => {
    const b = await studied(U.B, 2, "TEST-lf");
    const off = again(2, "TEST-lf", { look: { on: () => false } });
    expect([await run(b, off.deps), off.stills.mock.calls.length, off.ask.mock.calls.length]).toEqual([{ looked: [], needed: 0, stopped: "off" }, 0, 0]);
    for (const [why, over] of [["job_budget", { spent: async () => true }], ["job_budget", { spent: async () => { throw new Error("TEST unreadable"); } }], ["no_time", { leftMs: () => LOOK_AGAIN.needsMs - 1 }]] as [string, Partial<StudyLookDeps>][]) {
      const A = again(2, "TEST-lf", { look: over });
      expect([why, await run(b, A.deps), A.stills.mock.calls.length, A.ask.mock.calls.length]).toEqual([why, { looked: [], needed: 2, stopped: why }, 0, 0]);
    }
    expect(await kept(U.B, "TEST-lf", 2)).toEqual({ "TEST-lf00": [], "TEST-lf01": [] });
    // A video is begun only with time for the stills and a look after them.
    expect(LOOK_AGAIN.needsMs).toBeGreaterThanOrEqual(65_000 + STUDY_LOOK.minMs);
  });

  it("a model that does not answer fails that video's look and the pass goes on to the next", async () => {
    const b = await studied(U.B, 2, "TEST-lg");
    let n = 0;
    const A = again(2, "TEST-lg", { look: { askWithin: () => async (prompt, frames) => { if (n++ === 0) throw new Error("TEST overloaded"); return { answer: answerFor(prompt, frames), model: MODEL, usage: USAGE }; } } });
    const r = await run(b, A.deps);
    expect(r.looked.map((l) => l.status)).toEqual(["failed", "seen"]);
    expect(r.looked[0].note).toContain("The model could not be asked: TEST overloaded");
  });
});

describe("the pass in the job", () => {
  const jobDeps = (over: Partial<JobDeps> & { prefix: string; n: number; A: ReturnType<typeof again> }): JobDeps => ({
    svc, enabled: async () => true, instagram: async () => ({ media: media(over.n, over.prefix), collectedAt: new Date(T0 - 60_000).toISOString() }), read, now: () => at(3_600_000),
    lookAgain: ({ leftMs }) => ({ look: { ...over.A.deps.look, leftMs }, stills: over.A.deps.stills }),
    ...over,
  });

  it("with no such pass handed in, or the setting off, nothing is read at all", async () => {
    const touched = vi.fn(() => { throw new Error("TEST nothing should be read"); });
    const none: JobDeps = { svc: { from: touched }, enabled: async () => true, instagram: async () => null, read };
    expect(await pickUpLooks(none)).toEqual([]);
    const A = again(1, "TEST-x", { look: { on: () => false } });
    expect(await pickUpLooks({ ...none, lookAgain: () => ({ look: A.deps.look, stills: A.deps.stills }) })).toEqual([]);
    expect(touched).not.toHaveBeenCalled();
  });

  it("finds the brands whose study has ended, passes over one that is switched off or whose media cannot be loaded, and gives a look the time left of the whole call", async () => {
    // Every brand so far is done or given up on; a new one has work.
    const b = await studied(U.B, 2, "TEST-lh");
    const brands = await studiedBrands(svc);
    expect(brands.some((x) => x.wsId === b.workspace!.id)).toBe(true);
    const A = again(2, "TEST-lh");
    const lefts: number[] = [];
    const deps = jobDeps({ prefix: "TEST-lh", n: 2, A, lookAgain: ({ leftMs }) => { lefts.push(leftMs()); return { look: { ...A.deps.look, leftMs }, stills: A.deps.stills }; } });
    const off = await pickUpLooks({ ...deps, enabled: async (x) => x.wsId !== b.workspace!.id }, { began: at(3_600_000).getTime() });
    expect(off.find((x) => x.brand.wsId === b.workspace!.id)).toEqual({ brand: { ownerId: U.B, wsId: b.workspace!.id }, outcome: "off" });
    // Media that cannot be loaded, or an account that is not connected, says nothing about any file: nothing is
    // fetched, asked or written, and the videos still need their look at the next call.
    const noMedia = await pickUpLooks({ ...deps, instagram: async (x) => { if (x.wsId === b.workspace!.id) throw new Error("TEST media not loaded."); return { media: [], collectedAt: null }; } }, { began: at(3_600_000).getTime() });
    expect(noMedia.find((x) => x.brand.wsId === b.workspace!.id)).toEqual({ brand: { ownerId: U.B, wsId: b.workspace!.id }, outcome: "no_media", needed: 2, error: LOOK_AGAIN_NOTES.noMedia("TEST media not loaded.") });
    const gone = await pickUpLooks({ ...deps, instagram: async () => null }, { began: at(3_600_000).getTime() });
    expect(gone.find((x) => x.brand.wsId === b.workspace!.id)).toEqual({ brand: { ownerId: U.B, wsId: b.workspace!.id }, outcome: "no_media", needed: 2, error: LOOK_AGAIN_NOTES.notConnected });
    expect([A.ask.mock.calls.length, A.stills.mock.calls.length, await kept(U.B, "TEST-lh", 2)]).toEqual([0, 0, { "TEST-lh00": [], "TEST-lh01": [] }]);
    // 100 seconds of the call already used by the runs: a look has that much less.
    const done = await pickUpLooks(deps, { began: at(3_600_000).getTime() - 100_000 });
    expect(lefts.at(-1)).toBe(JOB.limitMs - JOB.marginMs - 100_000);
    expect(done.find((x) => x.brand.wsId === b.workspace!.id)).toMatchObject({ outcome: "looked", needed: 2, looked: [{ status: "seen" }, { status: "seen" }] });
    expect(A.ask).toHaveBeenCalledTimes(2);
    // Now that nothing is needed, no brand's media is even loaded.
    const loads = vi.fn(async () => ({ media: media(2, "TEST-lh"), collectedAt: null }));
    const quiet = await pickUpLooks({ ...deps, instagram: loads }, { began: at(3_600_000).getTime() });
    expect([quiet.every((x) => x.outcome === "nothing" && x.needed === 0), quiet.length > 0, loads.mock.calls.length]).toEqual([true, true, 0]);
    // With the call's time used up, nothing is begun.
    const late = again(2, "TEST-lh");
    expect(await pickUpLooks(jobDeps({ prefix: "TEST-lh", n: 2, A: late }), { began: at(3_600_000).getTime() - (JOB.limitMs - JOB.marginMs - LOOK_AGAIN.needsMs + 1) })).toEqual([]);
  });

  it("brands are gone through a page at a time, so the ones that need nothing do not keep a later one waiting; the pages have an end", async () => {
    // The brand studied longest ago is the last in the order. With two brands to a page it is still reached.
    await studied(U.A, 1, "TEST-lp");
    const all = await studiedBrands(svc, 1000);
    const [first, second] = [await studiedBrands(svc, 2), await studiedBrands(svc, 2, 2)];
    expect([...first, ...second]).toEqual(all.slice(0, 4));
    expect(all.length).toBeGreaterThan(4);
    const A = again(1, "TEST-none");
    const deps: JobDeps = { svc, enabled: async () => true, instagram: async () => ({ media: [], collectedAt: null }), read, now: () => at(3_600_000), lookAgain: ({ leftMs }) => ({ look: { ...A.deps.look, leftMs }, stills: A.deps.stills }) };
    const paged = await pickUpLooks(deps, { began: at(3_600_000).getTime(), brands: 2 });
    expect(paged.map((x) => x.brand.wsId)).toEqual(all.map((x) => x.wsId));
    // One brand to a page: no more pages than the limit are gone through in one call.
    expect(all.length).toBeGreaterThan(LOOK_AGAIN.pages);
    const capped = await pickUpLooks(deps, { began: at(3_600_000).getTime(), brands: 1 });
    expect(capped.map((x) => x.brand.wsId)).toEqual(all.slice(0, LOOK_AGAIN.pages).map((x) => x.wsId));
    expect(await studiedBrands(svc, 0)).toEqual([]);
  });

  it("the day's ceiling stops every brand alike", async () => {
    await studied(U.B, 1, "TEST-li");
    await studied(U.B, 1, "TEST-lj");
    const A = again(1, "TEST-li", { look: { spent: async () => true } });
    const r = await pickUpLooks(jobDeps({ prefix: "TEST-li", n: 1, A }), { began: at(3_600_000).getTime() });
    // The first brand with work reports the ceiling, and no brand after it is opened.
    const withWork = r.filter((x) => x.needed);
    expect([withWork.length, withWork[0]?.stopped, r.at(-1)?.stopped, A.stills.mock.calls.length]).toEqual([1, "job_budget", "job_budget", 0]);
  });
});

// Last, so the brand it adds is not among the ones the job's tests above count.
describe("a video read with where its text likely changes", () => {
  it("is looked at again with a frame just after each change, from the measurements on record", async () => {
    const withText = { ...MEASURED, likelyTextChanges: [5] };
    const plan = planFrames(withText).frames.map((f) => f.atSec);
    expect([plan.includes(5.3), PLAN.includes(5.3)]).toEqual([true, false]);
    const b = await studied(U.B, 1, "TEST-lt", reading(withText));
    const A = again(1, "TEST-lt");
    const r = await run(b, A.deps);
    expect(r.looked.map((l) => l.status)).toEqual(["seen"]);
    expect(A.stills.mock.calls.map((c) => c[1].times)).toEqual([plan]);
    expect(A.ask.mock.calls.map((c) => c[1].map((f) => f.atSec))).toEqual([plan]);
  });
});
