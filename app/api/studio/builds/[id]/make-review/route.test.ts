// The route that watches a made video: who may call it, when it is off, what it refuses before any paid call, what it
// sends back, and that an answer nobody can read is an error, never a pass. The model and the database are stand-ins.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001", OTHER = "bbbbbbbb-0000-4000-8000-000000000002", BUILD = "cccccccc-0000-4000-8000-000000000003";
const JPEG = "/9j/" + "A".repeat(100);
const words = "no expensive agencies and no setup".split(" ").map((text, i) => ({ text, startMs: i * 500, endMs: i * 500 + 400, timestampMs: null, confidence: 1 }));
const cut = () => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 3, role: "opener", note: "" }, { id: "s2", clipId: "c1", in: 3, out: 6, role: "body", note: "" }], text: [{ id: "t1", at: 0.5, end: 2.5, text: "25% off", role: "opening" }, { id: "t2", at: 3, end: 5, text: "No agencies", role: "mid" }], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] });

const s = { auth: "ok" as "ok" | "anon" | "viewer", owner: OWNER, limit: [] as string[], limited: "" as string, look: null as unknown, designs: false, fails: false, asks: [] as { asked: string; stage: string; frames: { label: string }[]; sound: string[]; before: unknown }[], marked: [] as unknown[] };
vi.mock("@/lib/studioClips/auth", () => ({
  studioRequest: async () => (s.auth === "anon" ? { ok: false, res: NextResponse.json({}, { status: 401 }) } : { ok: true, ctx: { client: {}, ownerId: s.owner, workspace: null, role: s.auth } }),
  requireMutate: (ctx: { role: string }) => (ctx.role === "viewer" ? NextResponse.json({}, { status: 403 }) : null),
  isMissingTable: () => false, MIGRATION_HINT: "", buildMissing: () => NextResponse.json({}, { status: 404 }),
}));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async (key: string, bucket: string, _n: number, _w: string, owner?: string) => { s.limit.push(`${bucket} ${key}${owner ? ` pays ${owner}` : ""}`); return s.limited && key.includes(s.limited) ? NextResponse.json({}, { status: 429 }) : null; } }));
vi.mock("@/lib/anthropic", () => ({ aiFailure: () => "failed", anthropic: {}, effortFor: () => ({}), modelFor: () => "m" }));
vi.mock("@/lib/studioClips/server", () => ({
  buildPlayerData: async (_c: unknown, owner: string) => (owner === OWNER ? { ...(s.designs ? { motionDesign: true } : {}), build: { projectId: "p", edl: cut() }, sources: [{ clipId: "c1", position: 0, durationSec: 8, words, moments: [] }] } : null),
  clipRows: async () => [{ id: "c1", card: null }],
  markQc: async (_c: unknown, _o: unknown, _w: unknown, _id: string, qc: unknown) => { s.marked.push(qc); },
}));
vi.mock("@/lib/music/tracks", () => ({ trackProfiles: async () => new Map(), playlistForEdit: async () => [] }));
vi.mock("@/lib/studioClips/makeReviewModel", async (orig) => ({ ...(await orig<typeof import("@/lib/studioClips/makeReviewModel")>()), lookAtMade: async (_o: string, a: (typeof s.asks)[number]) => { s.asks.push(a); if (s.fails) throw new Error("boom"); return s.look; } }));

process.env.ANTHROPIC_API_KEY = "test";
const { POST } = await import("./route");
const { lookPlan } = await import("@/lib/studioClips/makeReview");
const call = (body: unknown) => POST(new Request("https://sociaos.com/x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: BUILD }) });
/** Every frame the cut is looked at by. */
const frames = (n = 99, data = JPEG) => lookPlan(cut() as never, { c1: words }).slice(0, n).map((p) => ({ ...p, data }));
const PASS = { summary: "Fine.", issues: [], ops: [] };
const WRONG = { summary: "A figure sits over other words.", issues: [{ severity: "critical", at: 1, what: "25% off shows while agencies are named.", cause: "the line moved" }], ops: [{ op: "text_remove", index: 1 }] };

beforeEach(() => {
  process.env.STUDIO_MAKE_REVIEW = "accounts"; process.env.STUDIO_MAKE_REVIEW_ACCOUNTS = OWNER;
  Object.assign(s, { auth: "ok", owner: OWNER, limit: [], limited: "", look: PASS, fails: false, asks: [], marked: [], designs: false });
});

describe("who and when", () => {
  it("is off unless its own switch is on for this account; the editor review's switch does nothing here", async () => {
    process.env.STUDIO_RENDERED_REVIEW = "1";
    for (const v of ["", "0", "true"]) { process.env.STUDIO_MAKE_REVIEW = v; expect(await (await call({ edl: cut(), frames: frames() })).json()).toEqual({ off: true }); }
    process.env.STUDIO_MAKE_REVIEW = "accounts"; s.owner = OTHER;
    expect(await (await call({ edl: cut(), frames: frames() })).json()).toEqual({ off: true });
    expect(s.asks).toHaveLength(0);
    delete process.env.STUDIO_RENDERED_REVIEW;
  });
  it("refuses a signed-out visitor, a viewer and another owner's video", async () => {
    s.auth = "anon"; expect((await call({ edl: cut(), frames: frames() })).status).toBe(401);
    s.auth = "viewer"; expect((await call({ edl: cut(), frames: frames() })).status).toBe(403);
    s.auth = "ok"; s.owner = OTHER; process.env.STUDIO_MAKE_REVIEW = "1"; expect((await call({ edl: cut(), frames: frames() })).status).toBe(404);
    expect(s.asks).toHaveLength(0);
  });
  it("refuses a bad request before any paid call or count", async () => {
    expect((await call({})).status).toBe(400);
    expect((await call({ edl: cut(), frames: [] })).status).toBe(400);
    expect((await call({ edl: cut(), frames: frames(99, "iVBORw0KGgo") })).status).toBe(400);
    expect((await call({ edl: { ...cut(), segments: [{ ...cut().segments[0], clipId: "other" }] }, frames: frames() })).status).toBe(409);
    // Part of the video, or one frame of it that can't be read at the start: not a look at the video.
    expect((await call({ edl: cut(), frames: frames(3) })).status).toBe(422);
    expect((await call({ edl: cut(), frames: frames().map((f, i) => (i ? f : { ...f, data: "x" })) })).status).toBe(422);
    expect([s.asks.length, s.limit.length]).toEqual([0, 0]);
  });
  it("counts each look for the account and for this one video, both paid by the owner", async () => {
    await call({ edl: cut(), frames: frames() });
    expect(s.limit).toEqual([`studio_make_review ${OWNER}`, `studio_make_review ${OWNER}:${BUILD} pays ${OWNER}`]);
    s.limited = BUILD;
    expect((await call({ edl: cut(), frames: frames() })).status).toBe(429);
    expect(s.asks).toHaveLength(1);
  });
});

describe("one look", () => {
  it("gives the model the request, and each frame beside what is on screen and being said", async () => {
    await call({ edl: cut(), asked: "Make an ad", frames: frames(), stage: "draft" });
    expect(s.asks[0]).toMatchObject({ asked: "Make an ad", stage: "draft", sound: [] });
    expect(s.asks[0].frames.map((f) => f.label).join("\n")).toMatch(/25% off.*being said: "no expensive agencies/);
  });
  it("sends SOCIA's corrections back unsaved, with what was done", async () => {
    s.look = WRONG;
    const j = await (await call({ edl: cut(), frames: frames() })).json();
    expect(j.edl.text.map((t: { text: string }) => t.text)).toEqual(["No agencies"]);
    expect(j.applied).toHaveLength(1);
    expect(s.marked).toHaveLength(0);
  });
  it("changes nothing when only taste was found", async () => {
    s.look = { ...WRONG, issues: [{ ...WRONG.issues[0], severity: "minor" }] };
    const j = await (await call({ edl: cut(), frames: frames() })).json();
    expect(j.edl).toBeUndefined();
    expect(j.applied).toEqual([]);
  });
  it("records the look at the finished file, so the editor doesn't pay for the same question again", async () => {
    await call({ edl: cut(), frames: frames(), stage: "file", sound: [{ rmsDb: -18, peakDb: -3 }] });
    expect(s.asks[0].sound.length).toBeGreaterThan(0);
    expect(s.marked).toMatchObject([{ looked: { frames: frames().length, sound: true } }]);
  });
  it("but not while the video still waits for its designs: they change it, and it is checked after them", async () => {
    s.designs = true;
    expect((await call({ edl: cut(), frames: frames(), stage: "file", sound: [{ rmsDb: -18, peakDb: -3 }] })).status).toBe(200);
    expect(s.marked).toHaveLength(0);
  });
  it("an answer nobody can read, or a failed call, is an error: never an empty list of faults", async () => {
    s.look = null; const a = await call({ edl: cut(), frames: frames() });
    expect(a.status).toBe(502); expect((await a.json()).issues).toBeUndefined();
    s.fails = true; expect((await call({ edl: cut(), frames: frames() })).status).toBe(500);
  });
  it("takes what the look before found as bounded words only", async () => {
    await call({ edl: cut(), frames: frames(), before: { issues: [{ what: "x".repeat(900), severity: "critical", at: 2, ops: "drop" }, 4], applied: ["moved", 7] } });
    const b = s.asks[0].before as { issues: { what: string }[]; applied: string[] };
    expect(b.issues).toHaveLength(1); expect(b.issues[0].what).toHaveLength(240); expect(b.applied).toEqual(["moved"]);
  });
});
