// The look a study takes at the text on screen in each video it reads (lib/editingDna/studyLook.ts, wired through
// lib/editingDna/run.ts and runJob.ts), on the real migrations (PGlite) with the real store of what was seen.
// Every still and every model answer here is made up ("TEST"): no file is fetched and no model is called.
//
// Noah, 2026-12-05: "Estimate the cost of model-based analysis before paid execution. Do not introduce new customer
// credit charges. Keep Personal Editing DNA disabled for customers. Do not ... run paid live evaluations ... without
// approval." "The same authorized video should not require repeated paid analysis simply because multiple SOCIA
// features need to understand it."

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { claudeMicros } from "@/lib/aiSpend";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { planFrames } from "@/lib/editingDna/framePlan";
import type { FileReading, ReadResult } from "@/lib/editingDna/readFile";
import { instagramFiles, runSlice, startRun, type RunDeps } from "@/lib/editingDna/run";
import { JOB, pickUpRuns, type JobDeps } from "@/lib/editingDna/runJob";
import { getProfile, listVideos, setVideoExcluded } from "@/lib/editingDna/store";
import { STUDY_LOOK, STUDY_LOOK_NOTES, lookMaxUsd, studyKey, studyLook, studyLookOn, type StudyLookDeps } from "@/lib/editingDna/studyLook";
import { estimateLook } from "@/lib/videoObservations/cost";
import { OBSERVATION_KINDS, type ObservationKind } from "@/lib/videoObservations/keys";
import { lookBudget } from "@/lib/videoObservations/look";
import { fileKey } from "@/lib/videoObservations/keys";
import type { TakenFrame } from "@/lib/videoObservations/look";
import { TYPOGRAPHY_NOTES } from "@/lib/videoObservations/typography";

const realRead = vi.fn();
vi.mock("@/lib/editingDna/readFile", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/readFile")>()), readVideoFile: (...a: unknown[]) => realRead(...a) }));
// The product's own pieces, as lib/editingDna/runDeps.ts hands them to a look: the day's ceiling, the day's total and
// the model call with its time limit. Stand-ins, so the wiring itself can be held by a test.
const product = { spent: vi.fn(async (_job: string) => false), add: vi.fn(async (_micros: number) => undefined), ask: vi.fn(), within: vi.fn(), model: "claude-sonnet-5-5" };
vi.mock("@/lib/jobBudget", async (orig) => ({ ...(await orig<typeof import("@/lib/jobBudget")>()), jobBudgetSpent: (job: string) => product.spent(job), addJobSpend: (micros: number) => product.add(micros) }));
vi.mock("@/lib/videoObservations/askModel", () => ({ JOB_LOOK: { askWithin: (ms: number) => { product.within(ms); return product.ask; }, get model() { return product.model; } } }));
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: vi.fn(async () => { throw new Error("TEST the model is never called in a test"); }) } }, FAST_MODEL: "claude-sonnet-5-5", effortFor: () => ({}) }));

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = Date.parse("2026-12-05T15:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms);
const MODEL = "claude-sonnet-5-5";
const USAGE = { input_tokens: 7000, output_tokens: 400 };
const PAID = claudeMicros(MODEL, USAGE);
const FILE = (id: string) => `https://scontent.cdninstagram.com/v/${id}.mp4`;
const media = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({
  id: `${prefix}${String(i).padStart(2, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(Date.UTC(2026, 10, 1) - i * 86_400_000).toISOString(),
  media_url: FILE(`${prefix}${String(i).padStart(2, "0")}`), like_count: 10 + i, comments_count: 1, insights: { views: 500 + i * 10 },
}));
const sources = (n: number, prefix: string) => ({ instagram: { media: media(n, prefix), collectedAt: new Date(T0 - 60_000).toISOString() } });
const MEASURED = { durationSec: 12, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true, silenceShare: 0.2 };
const PLAN = planFrames(MEASURED).frames.map((f) => f.atSec);
const fingerprintOf = (url: string) => Buffer.from(url).toString("hex").padEnd(64, "0").slice(-64);
const still = (atSec: number): TakenFrame => ({ atSec, media_type: "image/jpeg", data: "VEVTVA==" });
const caption = { role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell", highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high" };

/**
 * A reader that does what the real one does with the `stills` option (lib/editingDna/readFile.ts): asks for the
 * moments once the file is measured, and hands back a still for each. It remembers what it was asked.
 */
const reader = (o: { measurements?: FileReading["measurements"]; during?: (url: string) => Promise<unknown> } = {}) => {
  const calls: { url: string; asked: boolean; times: number[] | null }[] = [];
  const read: RunDeps["read"] = async (url, opts) => {
    const data: FileReading = { status: "completed", fingerprint: fingerprintOf(url), had: { footage: true, audio: true }, measurements: o.measurements ?? MEASURED, limitations: ["TEST"], cost: { seconds: 1.5, bytes: 1000 } };
    let times: number[] | null = null;
    if (opts?.stills) { times = await opts.stills({ measurements: data.measurements, fingerprint: data.fingerprint }); data.stills = { asked: times.length, taken: times.map(still) }; }
    calls.push({ url, asked: Boolean(opts?.stills), times });
    await o.during?.(url);
    return { ok: true, data } as ReadResult;
  };
  return { read, calls };
};
const ALL = [...OBSERVATION_KINDS];
/** The kinds a prompt asks about, by the keys it names. */
const kindsIn = (prompt: string) => ALL.filter((k) => prompt.includes(`"${k}":`));
/** A made-up answer with a part for each kind the words ask about, describing each frame that was sent. */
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
/** The look's dependencies: switched on, with time and budget, and a model that answers about every kind it is asked about. */
const looking = (over: Partial<StudyLookDeps> = {}) => {
  const ask = vi.fn(async (prompt: string, frames: TakenFrame[], _opts?: { maxOutputTokens?: number }) => ({ answer: answerFor(prompt, frames), model: MODEL, usage: USAGE as { input_tokens: number; output_tokens: number } | null }));
  const askWithin = vi.fn((_ms: number) => ask);
  const addSpend = vi.fn(async (_micros: number) => undefined);
  const d: StudyLookDeps = { svc, on: () => true, askWithin, model: MODEL, spent: async () => false, addSpend, leftMs: () => 200_000, now: () => at(0), ...over };
  return { d, ask, askWithin, addSpend };
};
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
let made = 0;
const newBrand = async (owner: string = U.B) => { const id = `99999999-5555-4000-8000-${String(++made).padStart(12, "0")}`; await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST look', false)`, [id, owner]); return brand(owner, id); };
const started = async (owner: string, n: number, prefix: string) => { const b = await newBrand(owner); const s = await startRun(b, sources(n, prefix), { now: at(0) }); if (!s.ok) throw new Error(s.error); return b; };
const slice = async (b: BrandCtx, n: number, prefix: string, r: ReturnType<typeof reader>, look?: RunDeps["look"]) => {
  const s = await runSlice(b, { read: r.read, fileFor: instagramFiles(media(n, prefix)), now: () => at(1000), ...(look ? { look } : {}) });
  if (!s.ok) throw new Error(s.error);
  if (!s.data.ran) throw new Error(`did not run: ${s.data.reason}`);
  return s.data;
};
/** What is on record for each video whose key matches: its kinds together (their states, and what they cost in all). */
const rows = async (like: string) => {
  const all = (await db.query<{ video_key: string; kind: string; status: string; cost_micros: string; owner_id: string | null }>(`select video_key, kind, status, cost_micros, owner_id from public.video_observations where video_key like $1 order by video_key, kind`, [like])).rows;
  const keys = Array.from(new Set(all.map((x) => x.video_key)));
  return keys.map((video_key) => {
    const mine = all.filter((x) => x.video_key === video_key);
    const states = Array.from(new Set(mine.map((x) => x.status)));
    return { video_key, kinds: mine.map((x) => x.kind), status: states.length === 1 ? states[0] : states.sort().join("+"), cost_micros: String(mine.reduce((n, x) => n + Number(x.cost_micros), 0)), owner_id: mine[0].owner_id };
  });
};
const runCost = async (b: BrandCtx) => { const p = await getProfile(b); if (!p.ok || !p.data) throw new Error("no profile"); return p.data.progress?.cost ?? p.data.cost ?? {}; };
const readStatuses = async (b: BrandCtx) => { const v = await listVideos(b); if (!v.ok) throw new Error(v.error); return v.data.map((x) => x.analysisStatus).sort(); };

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);
afterEach(() => { vi.unstubAllEnvs(); });

describe("the setting", () => {
  it("is on only when it is exactly 1, and no server has it set", () => {
    for (const raw of [undefined, "", "0", "true", "on", "yes", "11", "1.0"]) expect(studyLookOn(raw), String(raw)).toBe(false);
    for (const raw of ["1", " 1 ", "1\n"]) expect(studyLookOn(raw), JSON.stringify(raw)).toBe(true);
    expect(process.env.EDITING_DNA_LOOK).toBeUndefined();
    expect(studyLookOn()).toBe(false);
  });

  it("with it off, the product's own run asks the reader for no still and can reach no model; with it on, a look is made for the call", async () => {
    const { runDeps } = await import("@/lib/editingDna/runDeps");
    expect(runDeps(svc).look!({ leftMs: () => 200_000 })).toBeUndefined();
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    const on = runDeps(svc).look!({ leftMs: () => 200_000 });
    expect(Object.keys(on ?? {}).sort()).toEqual(["choose", "see"]);
    // The product's reader is handed the choice of stills as the slice gives it, and nothing when there is none.
    realRead.mockReset();
    realRead.mockResolvedValue({ ok: false, reason: "not_allowed", detail: "TEST", cost: {} });
    const stills = () => [1];
    await runDeps(svc).read(FILE("TEST-x"), { stills });
    await runDeps(svc).read(FILE("TEST-y"));
    expect(realRead.mock.calls).toEqual([[FILE("TEST-x"), { stills }], [FILE("TEST-y"), undefined]]);
  });

  it("the product's look is under the day's ceiling, adds what it cost to the day's total, gives the model a time limit, and asks the setting every time", async () => {
    const { runDeps } = await import("@/lib/editingDna/runDeps");
    vi.stubEnv("EDITING_DNA_LOOK", "1");
    // 40 seconds of the call left: enough for a look, and less than the look's own limit on the model's time.
    const look = runDeps(svc).look!({ leftMs: () => 40_000 })!;
    const video = { userId: U.O } as never;
    const fingerprint = fingerprintOf(FILE("TEST-wired"));
    const reading: FileReading = { status: "completed", fingerprint, had: { footage: true, audio: true }, measurements: MEASURED, limitations: [], cost: {}, stills: { asked: PLAN.length, taken: PLAN.map(still) } };
    for (const f of [product.spent, product.add, product.ask, product.within]) f.mockReset();
    // The ceiling is reached: no still is chosen and nothing is asked. It is the automatic jobs' own ceiling that is asked.
    product.spent.mockResolvedValue(true);
    expect(await look.choose(video, { measurements: MEASURED, fingerprint })).toEqual([]);
    expect(await look.see(video, reading)).toEqual({ status: "job_budget" });
    expect(product.spent.mock.calls.every((c) => c[0] === "editing-dna-look") && product.spent.mock.calls.length >= 2).toBe(true);
    expect([product.ask.mock.calls.length, product.add.mock.calls.length]).toEqual([0, 0]);
    // Under it: the model is asked once, with a time limit, and what it cost goes on the day's total.
    product.spent.mockResolvedValue(false);
    product.ask.mockImplementation(async (prompt: string, frames: TakenFrame[]) => ({ answer: answerFor(prompt, frames), model: MODEL, usage: USAGE }));
    product.add.mockResolvedValue(undefined);
    expect(await look.choose(video, { measurements: MEASURED, fingerprint })).toEqual(PLAN);
    expect(await look.see(video, reading)).toEqual({ status: "seen", costUsd: PAID / 1e6 });
    // The time the model is given comes from what the job says is left of its call.
    expect([product.ask.mock.calls.length, product.within.mock.calls, product.add.mock.calls]).toEqual([1, [[40_000 - STUDY_LOOK.afterMs]], [[PAID]]]);
    // With too little left of the job's call, the product's look does nothing.
    const late = runDeps(svc).look!({ leftMs: () => STUDY_LOOK.minMs - 1 })!;
    expect(await late.choose(video, { measurements: MEASURED, fingerprint: fingerprintOf(FILE("TEST-wired3")) })).toEqual([]);
    expect(await late.see(video, { ...reading, fingerprint: fingerprintOf(FILE("TEST-wired3")) })).toEqual({ status: "no_time" });
    // The model the estimate is priced at is the one that comes with the call: a video that is over the ceiling
    // on the larger model and under it on the faster one is refused or taken by which of them the call asks.
    const busy = { ...MEASURED, durationSec: 60, cutTimes: Array.from({ length: 59 }, (_, i) => i + 1), cuts: 59 };
    const at16 = (model: string) => estimateLook({ frames: 16, model, ...lookBudget(["typography"]) }).usd;
    expect([at16("claude-sonnet-5-5") <= STUDY_LOOK.maxUsdPerVideo, at16("claude-opus-5-5") <= STUDY_LOOK.maxUsdPerVideo]).toEqual([true, false]);
    product.model = "claude-opus-5-5";
    expect(await runDeps(svc).look!({ leftMs: () => 40_000 })!.choose(video, { measurements: busy, fingerprint: fingerprintOf(FILE("TEST-wired4")) })).toEqual([]);
    product.model = "claude-sonnet-5-5";
    expect(await runDeps(svc).look!({ leftMs: () => 40_000 })!.choose(video, { measurements: busy, fingerprint: fingerprintOf(FILE("TEST-wired4")) })).toHaveLength(16);
    // The setting is read at each use, not when the look was made.
    vi.stubEnv("EDITING_DNA_LOOK", "0");
    expect(await look.choose(video, { measurements: MEASURED, fingerprint: fingerprintOf(FILE("TEST-wired2")) })).toEqual([]);
    expect(await look.see(video, { ...reading, fingerprint: fingerprintOf(FILE("TEST-wired2")) })).toEqual({ status: "off" });
    expect(product.ask).toHaveBeenCalledTimes(1);
  });
});

describe("a study with no look is what it was", () => {
  it("the reader is asked for no still, and the run's cost has no money in it", async () => {
    const b = await started(U.B, 3, "TEST-n");
    const r = reader();
    const s = await slice(b, 3, "TEST-n", r);
    expect(s).toMatchObject({ ran: true, read: 3, ended: true, status: "completed" });
    expect(r.calls.map((c) => [c.asked, c.times])).toEqual([[false, null], [false, null], [false, null]]);
    expect(await runCost(b)).toEqual({ seconds: 4.5, bytes: 3000 });
  });
});

describe("a study that looks", () => {
  it("takes each video's stills in its read, at moments chosen from that video's own measurements, looks at each video once, and counts what the looks really cost", async () => {
    const b = await started(U.B, 3, "TEST-a");
    const r = reader();
    const L = looking();
    const s = await slice(b, 3, "TEST-a", r, studyLook(L.d));
    expect(s).toMatchObject({ ran: true, read: 3, ended: true, status: "completed" });
    expect(s.trouble).toBeUndefined();
    // The moments are the frame plan's for those measurements.
    expect(PLAN.length).toBeGreaterThanOrEqual(3);
    expect(r.calls.map((c) => c.times)).toEqual([PLAN, PLAN, PLAN]);
    // One call of the model for each video, with that video's stills, about all four kinds at once, and nothing more.
    expect(L.ask).toHaveBeenCalledTimes(3);
    for (const call of L.ask.mock.calls) expect([call[1].map((f) => f.atSec), kindsIn(call[0]), call[2]?.maxOutputTokens]).toEqual([PLAN, ALL, lookBudget(ALL).outputTokens]);
    expect((await rows(`file:${U.B}:%`)).map((x) => x.kinds)).toEqual([[...ALL].sort(), [...ALL].sort(), [...ALL].sort()]);
    // What was seen is kept once, under the customer and the file, with what it really cost.
    const kept = await rows(`file:${U.B}:%`);
    expect(kept.map((x) => [x.video_key, x.status, Number(x.cost_micros), x.owner_id])).toEqual(media(3, "TEST-a").map((m) => [fileKey(U.B, fingerprintOf(m.media_url)), "ok", PAID, U.B]).sort());
    // The job's total for the day and the run's own cost both have it; nothing else was spent.
    expect(L.addSpend.mock.calls.map((c) => c[0])).toEqual([PAID, PAID, PAID]);
    expect(await runCost(b)).toEqual({ seconds: 4.5, bytes: 3000, vision: Math.round(3 * PAID) / 1e6 });
    expect(await readStatuses(b)).toEqual(["completed", "completed", "completed"]);
  });

  it("a second study of the same files, in another of the customer's brands, takes no still, asks no model and pays nothing", async () => {
    const b = await started(U.B, 3, "TEST-a");
    const r = reader();
    const L = looking();
    await slice(b, 3, "TEST-a", r, studyLook(L.d));
    expect(r.calls.map((c) => c.times)).toEqual([[], [], []]);
    expect(L.ask).not.toHaveBeenCalled();
    expect(L.addSpend).not.toHaveBeenCalled();
    expect(await runCost(b)).toEqual({ seconds: 4.5, bytes: 3000 });
    expect(await rows(`file:${U.B}:%`)).toHaveLength(3);
  });

  it("another customer's same files are theirs: looked at for them, on rows of their own", async () => {
    const b = await started(U.A, 2, "TEST-a");
    const L = looking();
    await slice(b, 2, "TEST-a", reader(), studyLook(L.d));
    expect(L.ask).toHaveBeenCalledTimes(2);
    expect((await rows(`file:${U.A}:%`)).map((x) => x.owner_id)).toEqual([U.A, U.A]);
    expect(studyKey({ userId: U.A }, fingerprintOf(FILE("TEST-a00")))).not.toBe(studyKey({ userId: U.B }, fingerprintOf(FILE("TEST-a00"))));
    expect([studyKey({ userId: U.A }, null), studyKey({ userId: U.A }, "not a fingerprint")]).toEqual([null, null]);
  });
});

describe("what holds a look back: nothing is taken, asked or paid", () => {
  const none = async (prefix: string, over: Partial<StudyLookDeps>) => {
    const b = await started(U.B, 2, prefix);
    const r = reader();
    const L = looking(over);
    const s = await slice(b, 2, prefix, r, studyLook(L.d));
    // The files are read and their readings kept all the same.
    expect([prefix, s.read, s.status, await readStatuses(b)]).toEqual([prefix, 2, "completed", ["completed", "completed"]]);
    expect(r.calls.map((c) => c.times), prefix).toEqual([[], []]);
    expect(L.ask, prefix).not.toHaveBeenCalled();
    expect(L.addSpend, prefix).not.toHaveBeenCalled();
    expect(await rows(`file:${U.B}:${fingerprintOf(FILE(`${prefix}00`))}`), prefix).toEqual([]);
    expect(await runCost(b), prefix).toEqual({ seconds: 3, bytes: 2000 });
  };

  it("the setting turned off while a run is under way", async () => {
    await none("TEST-off", { on: () => false });
    // Off, nothing at all is looked up: not the store of what was seen, and not the day's total.
    const untouched = { from: vi.fn(() => { throw new Error("TEST the store must not be read"); }) };
    const spent = vi.fn(async () => false);
    const off = studyLook(looking({ on: () => false, svc: untouched as never, spent }).d);
    expect(await off.choose({ userId: U.B } as never, { measurements: MEASURED, fingerprint: "a".repeat(64) })).toEqual([]);
    expect([untouched.from.mock.calls.length, spent.mock.calls.length]).toEqual([0, 0]);
    // Turned off between a video's stills being taken and its look: the stills are dropped and nothing is asked.
    const b = await started(U.B, 1, "TEST-offlate");
    let on = true;
    const L = looking({ on: () => on });
    const r = reader({ during: async () => { on = false; } });
    const s = await slice(b, 1, "TEST-offlate", r, studyLook(L.d));
    expect([r.calls.map((c) => c.times), L.ask.mock.calls.length, s.read, s.trouble]).toEqual([[PLAN], 0, 1, undefined]);
    expect(await rows(`file:${U.B}:${fingerprintOf(FILE("TEST-offlate00"))}`)).toEqual([]);
  });

  it("today's ceiling on automatic jobs' AI spending is reached, or cannot be read", async () => {
    await none("TEST-cap", { spent: async () => true });
    await none("TEST-blind", { spent: async () => { throw new Error("TEST the total could not be read"); } });
  });

  it("too little of the job's call is left", async () => {
    await none("TEST-late", { leftMs: () => STUDY_LOOK.minMs - 1 });
  });

  it("the look's own estimate is over the most one video may cost", async () => {
    // Sixteen frames on the larger model is about 14 cents by the estimate; the most a video may cost is 10.
    const busy = { ...MEASURED, durationSec: 60, cutTimes: Array.from({ length: 59 }, (_, i) => i + 1), cuts: 59 };
    expect(planFrames(busy).frames).toHaveLength(16);
    const b = await started(U.B, 1, "TEST-dear");
    const r = reader({ measurements: busy });
    const L = looking({ model: "claude-opus-5-5" });
    await slice(b, 1, "TEST-dear", r, studyLook(L.d));
    expect([r.calls.map((c) => c.times), L.ask.mock.calls.length]).toEqual([[[]], 0]);
    // The same video on the faster model is under it.
    const again = await started(U.A, 1, "TEST-dear");
    const cheap = reader({ measurements: busy });
    const F = looking();
    await slice(again, 1, "TEST-dear", cheap, studyLook(F.d));
    expect([cheap.calls[0].times?.length, F.ask.mock.calls.length]).toEqual([16, 1]);
    expect(STUDY_LOOK.maxUsdPerVideo).toBe(0.1);
  });

  it("the ceiling for one video is a setting that can only lower it: a lower one leaves the later kinds for another time, and nothing raises it", async () => {
    for (const raw of [undefined, "", " ", "abc", "0", "-1", "0.1", "0.5", "5", "Infinity", "NaN"]) expect([raw, lookMaxUsd(raw)]).toEqual([raw, STUDY_LOOK.maxUsdPerVideo]);
    expect([lookMaxUsd("0.05"), lookMaxUsd(" 0.06 "), lookMaxUsd("0.0999")]).toEqual([0.05, 0.06, 0.0999]);
    // This video's look for all four kinds is estimated over five cents; for the text on screen alone it is under.
    const [one, all] = [estimateLook({ frames: PLAN.length, model: MODEL, ...lookBudget(["typography"]) }).usd, estimateLook({ frames: PLAN.length, model: MODEL, ...lookBudget(ALL) }).usd];
    expect([one <= 0.05, all > 0.05, all <= STUDY_LOOK.maxUsdPerVideo]).toEqual([true, true, true]);
    const b = await started(U.A, 1, "TEST-low");
    const L = looking({ maxUsd: () => 0.05 });
    await slice(b, 1, "TEST-low", reader(), studyLook(L.d));
    // One call, with the answer sized for the text on screen alone, and that kind alone is on record. (The text's
    // own shape has a "color" property, so the kinds are told from the answer's size and the rows, not the prompt.)
    expect(L.ask.mock.calls.map((c) => [c[0].includes('"composition":'), c[0].includes('"techniques":'), c[2]?.maxOutputTokens])).toEqual([[false, false, lookBudget(["typography"]).outputTokens]]);
    const key = `file:${U.A}:${fingerprintOf(FILE("TEST-low00"))}`;
    expect((await rows(key)).map((r) => [r.kinds, r.status])).toEqual([[["typography"], "ok"]]);
    // A ceiling lower than any look: nothing is asked and no still is taken.
    const c = await started(U.A, 1, "TEST-lower");
    const N = looking({ maxUsd: () => 0.01 });
    const none = reader();
    await slice(c, 1, "TEST-lower", none, studyLook(N.d));
    expect([none.calls.map((x) => x.times), N.ask.mock.calls.length]).toEqual([[[]], 0]);
    // A setting that asks for more than the built-in ceiling changes nothing: the dearer model is still refused.
    const busy = { ...MEASURED, durationSec: 60, cutTimes: Array.from({ length: 59 }, (_, i) => i + 1), cuts: 59 };
    for (const [i, more] of [5, Number.POSITIVE_INFINITY, Number.NaN, -1, 0].entries()) {
      const d = await started(U.A, 1, `TEST-raise${i}`);
      const R = looking({ maxUsd: () => more, model: "claude-opus-5-5" });
      const r = reader({ measurements: busy });
      await slice(d, 1, `TEST-raise${i}`, r, studyLook(R.d));
      expect([more, r.calls.map((x) => x.times), R.ask.mock.calls.length]).toEqual([more, [[]], 0]);
    }
  });

  it("a video with no length has no frame to look at", async () => {
    const b = await started(U.B, 1, "TEST-nolen");
    const r = reader({ measurements: { hasAudio: false } });
    const L = looking();
    await slice(b, 1, "TEST-nolen", r, studyLook(L.d));
    expect([r.calls.map((c) => c.times), L.ask.mock.calls.length]).toEqual([[[]], 0]);
  });

  it("the stills were taken and then the time ran out, or the ceiling was reached: the stills are dropped and nothing is asked", async () => {
    for (const [prefix, over] of [
      ["TEST-gone1", (() => { let n = 0; return { leftMs: () => (n++ === 0 ? 200_000 : STUDY_LOOK.minMs - 1) }; })()],
      ["TEST-gone2", (() => { let n = 0; return { spent: async () => n++ > 0 }; })()],
    ] as [string, Partial<StudyLookDeps>][]) {
      const b = await started(U.B, 1, prefix);
      const r = reader();
      const L = looking(over);
      const s = await slice(b, 1, prefix, r, studyLook(L.d));
      expect([prefix, r.calls.map((c) => c.times), L.ask.mock.calls.length, s.read, s.trouble]).toEqual([prefix, [PLAN], 0, 1, undefined]);
      expect(await rows(`file:${U.B}:${fingerprintOf(FILE(`${prefix}00`))}`)).toEqual([]);
    }
  });
});

describe("a look has only so long", () => {
  it("the model is waited for no longer than the look's own limit, or what is left of the call less the writes after it", async () => {
    for (const [prefix, left, want] of [["TEST-t1", 200_000, STUDY_LOOK.askMs], ["TEST-t2", 40_000, 40_000 - STUDY_LOOK.afterMs], ["TEST-t3", STUDY_LOOK.minMs, STUDY_LOOK.minMs - STUDY_LOOK.afterMs]] as [string, number, number][]) {
      const b = await started(U.B, 1, prefix);
      const L = looking({ leftMs: () => left });
      await slice(b, 1, prefix, reader(), studyLook(L.d));
      expect([prefix, L.askWithin.mock.calls.map((c) => c[0])]).toEqual([prefix, [want]]);
    }
    expect(STUDY_LOOK.minMs - STUDY_LOOK.afterMs).toBeGreaterThanOrEqual(15_000);
  });

  it("the job gives a look what is left of its whole call before the margin, counted from when the call began", async () => {
    let now = 0;
    const lefts: number[] = [];
    const deps: JobDeps = {
      svc, enabled: async () => true, instagram: async () => null, read: reader().read, now: () => at(now),
      look: ({ leftMs }) => { lefts.push(leftMs()); now += 100_000; lefts.push(leftMs()); now += 200_000; lefts.push(leftMs()); return undefined; },
    };
    await pickUpRuns(deps, { runs: 0 });
    expect(lefts).toEqual([JOB.limitMs - JOB.marginMs, JOB.limitMs - JOB.marginMs - 100_000, JOB.limitMs - JOB.marginMs - 300_000]);
    expect(lefts[2]).toBeLessThan(STUDY_LOOK.minMs);
  });

  it("the job hands the look it made to every run it picks up, and none when it made none", async () => {
    await db.query(`update public.editing_dna_profiles set analysis_status = 'completed' where analysis_status in ('queued', 'running')`);
    const b = await started(U.B, 2, "TEST-job");
    const L = looking();
    const r = reader();
    const base: JobDeps = { svc, enabled: async () => true, instagram: async () => ({ media: media(2, "TEST-job"), collectedAt: new Date(T0 - 60_000).toISOString() }), read: r.read, now: () => at(1000) };
    const picked = await pickUpRuns({ ...base, look: ({ leftMs }) => studyLook({ ...L.d, leftMs }) });
    expect(picked.map((p) => [p.brand.wsId, p.outcome, p.slice?.ran && p.slice.read])).toEqual([[b.workspace!.id, "slice", 2]]);
    expect([r.calls.map((c) => c.times), L.ask.mock.calls.length]).toEqual([[PLAN, PLAN], 2]);
    // The time the model was given came from the job's own clock: all of the look's limit, with 269 seconds left.
    expect(L.askWithin.mock.calls.map((c) => c[0])).toEqual([STUDY_LOOK.askMs, STUDY_LOOK.askMs]);
    // A job with no look: the reader is asked for no still.
    const c = await started(U.B, 1, "TEST-job2");
    const plain = reader();
    const again = await pickUpRuns({ ...base, instagram: async () => ({ media: media(1, "TEST-job2"), collectedAt: new Date(T0 - 60_000).toISOString() }), read: plain.read, look: () => undefined });
    expect([again.map((p) => p.brand.wsId), plain.calls.map((x) => x.asked)]).toEqual([[c.workspace!.id], [false]]);
  });
});

describe("a look that goes wrong is that look's failure and nothing else's", () => {
  it("a call that was sent and came back with no answer: the reading is kept and the run goes on; what it cost is not known, so the day's total takes the estimate and nothing is written as measured", async () => {
    const b = await started(U.B, 2, "TEST-fail");
    const L = looking({ askWithin: () => async () => { throw new Error("TEST the call was stopped at its time limit"); } });
    const s = await slice(b, 2, "TEST-fail", reader(), studyLook(L.d));
    expect([s.read, s.status, await readStatuses(b)]).toEqual([2, "completed", ["completed", "completed"]]);
    const said = "look at ID failed: typography, composition, techniques, color: The model could not be asked: TEST the call was stopped at its time limit (what the call cost is not known; the estimate was counted toward the day's total)";
    expect(s.trouble?.map((t) => t.replace(/look at [0-9a-f-]{36}/, "look at ID"))).toEqual([said, said]);
    // The estimate for the stills that were sent, on the day's total only: the ceiling errs on the side of stopping.
    const estimate = Math.round(estimateLook({ frames: PLAN.length, model: MODEL, ...lookBudget(ALL) }).usd * 1e6);
    expect(estimate).toBeGreaterThan(PAID);
    expect(L.addSpend.mock.calls.map((c) => c[0])).toEqual([estimate, estimate]);
    // Nothing measured: the run has no money on it and the video's row says the try failed at no known cost.
    expect(await runCost(b)).toEqual({ seconds: 3, bytes: 2000 });
    expect((await rows(`file:${U.B}:${fingerprintOf(FILE("TEST-fail00"))}`)).map((x) => [x.status, Number(x.cost_micros)])).toEqual([["failed", 0]]);
  });

  it("too little time left at the moment of asking: nothing is sent, so nothing is counted anywhere", async () => {
    const b = await started(U.B, 1, "TEST-notime");
    // Time enough when the look begins; by the time the video is claimed and the model would be asked, it is gone.
    let calls = 0;
    const L = looking({ leftMs: () => (calls++ < 2 ? 200_000 : STUDY_LOOK.minAskMs + STUDY_LOOK.afterMs - 1) });
    const s = await slice(b, 1, "TEST-notime", reader(), studyLook(L.d));
    expect(s.trouble?.[0]).toContain(`failed: typography, composition, techniques, color: The model could not be asked: ${STUDY_LOOK_NOTES.noTimeToAsk}`);
    expect(s.trouble?.[0]).not.toContain("not known");
    expect([L.askWithin.mock.calls.length, L.ask.mock.calls.length, L.addSpend.mock.calls.length, s.read]).toEqual([0, 0, 0, 1]);
    expect(STUDY_LOOK.minAskMs).toBe(10_000);
  });

  it("a pick-up that has lost its run while a file was being read pays for no look", async () => {
    const b = await started(U.B, 1, "TEST-lost");
    // Someone else ends the run while the file is being read (its stills already taken).
    const r = reader({ during: async () => { await db.query(`update public.editing_dna_profiles set analysis_status = 'completed' where workspace_id = $1`, [b.workspace!.id]); } });
    const L = looking();
    const s = await runSlice(b, { read: r.read, fileFor: instagramFiles(media(1, "TEST-lost")), now: () => at(1000), look: studyLook(L.d) });
    expect(s.ok && s.data).toEqual({ ran: false, reason: "held" });
    expect([r.calls.map((c) => c.times), L.ask.mock.calls.length, L.addSpend.mock.calls.length]).toEqual([[PLAN], 0, 0]);
    expect(await rows(`file:${U.B}:${fingerprintOf(FILE("TEST-lost00"))}`)).toEqual([]);
  });

  it("what a look cost is on the run at once: a read that fails just after it does not lose it, and a write that fails does not end the pick-up", async () => {
    const answersWithError: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "TEST the database is down" } }) : answersWithError), apply: () => answersWithError });
    /** The brand's own client, failing what it is told to from the moment the look has been paid for. */
    const failing = (fails: (table: string, nth: number) => boolean) => {
      let after = false;
      const seenTables: Record<string, number> = {};
      const client = { ...svc, from: (table: string) => { if (after) { seenTables[table] = (seenTables[table] ?? 0) + 1; if (fails(table, seenTables[table])) return answersWithError; } return svc.from(table); }, rpc: (...a: unknown[]) => svc.rpc(...a) };
      return { client, paid: () => { after = true; } };
    };
    const profileCost = async (ws: string) => ((await db.query<{ progress: { cost?: Record<string, number> } | null }>(`select progress from public.editing_dna_profiles where workspace_id = $1`, [ws])).rows[0].progress?.cost ?? {});

    // The read of the rows that follows the look fails: the pick-up ends in an error, and the cost is on the run.
    const a = await started(U.B, 1, "TEST-atonce");
    const f1 = failing((table) => table === "editing_dna_videos");
    const s1 = await runSlice({ ...a, client: f1.client }, { read: reader().read, fileFor: instagramFiles(media(1, "TEST-atonce")), now: () => at(1000), look: { choose: () => [1], see: async () => { f1.paid(); return { status: "seen", costUsd: 0.0123 }; } } });
    expect(s1.ok).toBe(false);
    expect(await profileCost(a.workspace!.id)).toEqual({ seconds: 1.5, bytes: 1000, vision: 0.0123 });

    // The write of the cost itself fails once: the pick-up goes on, the log is told, and the heartbeat writes it.
    const b = await started(U.B, 1, "TEST-atonce2");
    const f2 = failing((table, nth) => table === "editing_dna_profiles" && nth === 1);
    const s2 = await runSlice({ ...b, client: f2.client }, { read: reader().read, fileFor: instagramFiles(media(1, "TEST-atonce2")), now: () => at(1000), look: { choose: () => [1], see: async () => { f2.paid(); return { status: "seen", costUsd: 0.0123 }; } } });
    expect(s2.ok && s2.data.ran && [s2.data.read, s2.data.ended, s2.data.status]).toEqual([1, true, "completed"]);
    expect(s2.ok && s2.data.ran && s2.data.trouble?.map((t) => t.replace(/[0-9a-f-]{36}/, "ID"))).toEqual(["the cost of the look at ID is not on the run yet: SOCIA couldn't read or save the editing profile: TEST the database is down"]);
    expect(await runCost(b)).toEqual({ seconds: 1.5, bytes: 1000, vision: 0.0123 });
  });

  it("the look checks its own estimate against the ceiling again, whatever chose its stills", async () => {
    const busy = { ...MEASURED, durationSec: 60, cutTimes: Array.from({ length: 59 }, (_, i) => i + 1), cuts: 59 };
    const L = looking({ model: "claude-opus-5-5" });
    const taken = planFrames(busy).frames.map((f) => still(f.atSec));
    const r = await studyLook(L.d).see({ userId: U.B } as never, { status: "completed", fingerprint: "c".repeat(64), had: { footage: true, audio: true }, measurements: busy, limitations: [], cost: {}, stills: { asked: taken.length, taken } });
    // Nothing fits under the ceiling on the larger model at sixteen frames, so nothing is open to look at.
    expect(r).toEqual({ status: "nothing_open" });
    expect([L.ask.mock.calls.length, L.addSpend.mock.calls.length, (await rows(`file:${U.B}:${"c".repeat(64)}`)).length]).toEqual([0, 0, 0]);
  });

  it("an answer that is not in the shape asked for was paid for: it is counted on the row, on the job's total and on the run", async () => {
    const b = await started(U.B, 1, "TEST-odd");
    const L = looking({ askWithin: () => async () => ({ answer: "the captions are bold", model: MODEL, usage: USAGE }) });
    const s = await slice(b, 1, "TEST-odd", reader(), studyLook(L.d));
    expect(s.trouble?.[0]).toContain(`failed: typography, composition, techniques, color: ${TYPOGRAPHY_NOTES.unreadable}`);
    expect(L.addSpend.mock.calls.map((c) => c[0])).toEqual([PAID]);
    expect(await runCost(b)).toEqual({ seconds: 1.5, bytes: 1000, vision: PAID / 1e6 });
    expect((await rows(`file:${U.B}:${fingerprintOf(FILE("TEST-odd00"))}`)).map((x) => [x.status, Number(x.cost_micros)])).toEqual([["failed", PAID]]);
  });

  it("a look that throws, or a choice that throws: the file is read and its reading kept all the same", async () => {
    const b = await started(U.B, 2, "TEST-throw");
    const r = reader();
    const s = await slice(b, 2, "TEST-throw", r, { choose: () => [1, 2], see: async () => { throw new Error("TEST the look broke"); } });
    expect([s.read, s.status, await readStatuses(b)]).toEqual([2, "completed", ["completed", "completed"]]);
    expect(s.trouble?.every((t) => /^look at [0-9a-f-]{36} error: TEST the look broke$/.test(t))).toBe(true);
    // The total for the day could not be added to: the look is not undone by that, and what it cost is still on the run.
    const c = await started(U.B, 1, "TEST-nosum");
    const L = looking({ addSpend: async () => { throw new Error("TEST the total could not be written"); } });
    const t = await slice(c, 1, "TEST-nosum", reader(), studyLook(L.d));
    expect([t.read, t.trouble, (await runCost(c)).vision]).toEqual([1, undefined, PAID / 1e6]);
    // A store that cannot be read is not taken for "never seen": no still is asked for. Whether it throws or
    // answers with an error.
    const answersWithError: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "TEST the store is down" } }) : answersWithError), apply: () => answersWithError });
    for (const [prefix, broken] of [["TEST-blind1", { from: () => { throw new Error("TEST the store is down"); } }], ["TEST-blind2", { from: () => answersWithError }]] as [string, unknown][]) {
      const d = await started(U.B, 1, prefix);
      const blind = reader();
      const B = looking({ svc: broken as never });
      const look = studyLook(B.d);
      expect(await look.choose({ userId: U.B } as never, { measurements: MEASURED, fingerprint: "b".repeat(64) }), prefix).toEqual([]);
      const u = await runSlice(d, { read: blind.read, fileFor: instagramFiles(media(1, prefix)), now: () => at(1000), look: { choose: look.choose, see: async () => ({ status: "TEST not reached" }) } });
      expect([prefix, u.ok && u.data.ran && u.data.read, blind.calls.map((x) => x.times), B.ask.mock.calls.length]).toEqual([prefix, 1, [[]], 0]);
    }
  });

  it("a reading with no stills is not handed to a look at all", async () => {
    const b = await started(U.B, 2, "TEST-nostills");
    const see = vi.fn(async () => ({ status: "TEST" }));
    const s = await slice(b, 2, "TEST-nostills", reader(), { choose: () => [], see });
    expect([s.read, see.mock.calls.length]).toEqual([2, 0]);
  });

  it("a video the customer took out of the profile while its file was being read is not looked at", async () => {
    const b = await started(U.B, 1, "TEST-out");
    const r = reader({ during: async () => { const v = await listVideos(b); if (!v.ok) throw new Error(v.error); await setVideoExcluded(b, v.data[0].id, true); } });
    const L = looking();
    await slice(b, 1, "TEST-out", r, studyLook(L.d));
    // The stills were taken (the choice comes before the customer's change), and nothing was asked of a model.
    expect([r.calls.map((c) => c.times), L.ask.mock.calls.length, L.addSpend.mock.calls.length]).toEqual([[PLAN], 0, 0]);
    expect(await rows(`file:${U.B}:${fingerprintOf(FILE("TEST-out00"))}`)).toEqual([]);
  });

  it("a look is handed only the stills taken at the moments it asks for, and a reading with none is not looked at", async () => {
    const b = await started(U.B, 1, "TEST-extra");
    const L = looking();
    const look = studyLook(L.d);
    // A reader that hands back two stills nobody chose, beside the chosen ones.
    const read: RunDeps["read"] = async (url, opts) => {
      const data: FileReading = { status: "completed", fingerprint: fingerprintOf(url), had: { footage: true, audio: true }, measurements: MEASURED, limitations: [], cost: { seconds: 1, bytes: 10 } };
      const times = await opts!.stills!({ measurements: MEASURED, fingerprint: data.fingerprint });
      data.stills = { asked: times.length, taken: [still(0.01), ...times.map(still), still(11.99)] };
      return { ok: true, data };
    };
    const s = await runSlice(b, { read, fileFor: instagramFiles(media(1, "TEST-extra")), now: () => at(1000), look });
    expect(s.ok && s.data.ran && s.data.read).toBe(1);
    expect(L.ask.mock.calls[0][1].map((f) => f.atSec)).toEqual(PLAN);
    const video = { userId: U.B } as never;
    expect(await look.see(video, { status: "completed", fingerprint: "a".repeat(64), had: { footage: true, audio: true }, measurements: MEASURED, limitations: [], cost: {}, stills: { asked: 3, taken: [] } })).toEqual({ status: "no_stills" });
    expect(await look.see(video, { status: "completed", fingerprint: "a".repeat(64), had: { footage: true, audio: true }, measurements: MEASURED, limitations: [], cost: {} })).toEqual({ status: "no_stills" });
    expect(L.ask).toHaveBeenCalledTimes(1);
  });
});

describe("nothing is counted against the customer", () => {
  it("a look writes to no table of the customer's allowance or credits, and the only counter it could move is the job's own", async () => {
    // The tables are named here as the product names them (supabase/ai-spend.sql, ai-studio.sql, ai-assistants.sql):
    // a table that is not there fails the test, it does not pass it.
    const counts = async () => (await db.query<{ t: string; n: string }>(`select 'ai_spend' as t, count(*)::text as n from public.ai_spend union all select 'credit_ledger', count(*)::text from public.credit_ledger union all select 'api_rate_counters', count(*)::text from public.api_rate_counters`)).rows;
    const before = await counts();
    expect(before.map((x) => x.t)).toEqual(["ai_spend", "credit_ledger", "api_rate_counters"]);
    const b = await started(U.B, 2, "TEST-free");
    const L = looking();
    await slice(b, 2, "TEST-free", reader(), studyLook(L.d));
    expect(L.ask).toHaveBeenCalledTimes(2);
    // The stand-in for the job's total was told; nothing in the database's own counters moved.
    expect(L.addSpend).toHaveBeenCalledTimes(2);
    expect(await counts()).toEqual(before);
  });
});

// Last, so the rows it leaves under the customer are not counted by the tests above.
describe("a study that looks, where the text likely changes inside a shot", () => {
  it("where the reader found the text likely changes inside a shot, the stills and the look take a frame just after it", async () => {
    const withText = { ...MEASURED, likelyTextChanges: [5] };
    const plan = planFrames(withText).frames.map((f) => f.atSec);
    expect(plan).toContain(5.3);
    expect(PLAN).not.toContain(5.3);
    const b = await started(U.B, 1, "TEST-text");
    const r = reader({ measurements: withText });
    const L = looking();
    await slice(b, 1, "TEST-text", r, studyLook(L.d));
    expect(r.calls.map((c) => c.times)).toEqual([plan]);
    expect(L.ask.mock.calls.map((c) => c[1].map((f) => f.atSec))).toEqual([plan]);
  });
});
