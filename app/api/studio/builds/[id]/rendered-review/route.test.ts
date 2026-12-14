// The review route: who may call it, when it is off, what it refuses before any paid call, and what the automatic
// check may change (safe corrections on SOCIA's own unchanged cut, once). The model and the database are stand-ins.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "bbbbbbbb-0000-4000-8000-000000000002";
const BUILD = "cccccccc-0000-4000-8000-000000000003";
const JPEG = "/9j/" + "A".repeat(100);
const PNG = "iVBORw0KGgo" + "A".repeat(100);

const cut = () => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, segments: [{ id: "s1", clipId: "c1", in: 0, out: 3, role: "opener", note: "" }, { id: "s2", clipId: "c1", in: 3, out: 6, role: "body", note: "" }], text: [{ id: "t1", at: 0.5, end: 2.5, text: "Hot", role: "opening" }], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [] });

const s = {
  auth: "ok" as "ok" | "anon" | "viewer",
  owner: OWNER,
  limited: null as null | "rate" | "budget",
  build: null as null | { autoQc?: true; edl: ReturnType<typeof cut> & { qc?: unknown }; ownerId: string },
  notes: [] as unknown[],
  modelFails: false,
  ops: [] as unknown[],
  calls: { review: 0, ops: 0, save: [] as unknown[], mark: [] as unknown[], limit: 0, order: [] as string[] },
};

vi.mock("@/lib/studioClips/auth", () => ({
  studioRequest: async () => (s.auth === "anon" ? { ok: false, res: NextResponse.json({ error: "Sign in" }, { status: 401 }) } : { ok: true, ctx: { client: {}, ownerId: s.owner, workspace: null, isOwner: true, role: s.auth === "viewer" ? "viewer" : "owner" }, viewerId: s.owner }),
  requireMutate: (ctx: { role: string }) => (ctx.role === "viewer" ? NextResponse.json({ error: "View only" }, { status: 403 }) : null),
  isMissingTable: () => false, MIGRATION_HINT: "", buildMissing: () => NextResponse.json({ error: "Not found" }, { status: 404 }),
}));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async (owner: string, bucket: string) => {
  s.calls.limit++;
  expect(owner).toBe(s.owner);
  expect(bucket).toBe("studio_rendered_review");
  return s.limited === "rate" ? NextResponse.json({ error: "hourly" }, { status: 429 }) : s.limited === "budget" ? NextResponse.json({ error: "monthly AI" }, { status: 402 }) : null;
} }));
vi.mock("@/lib/anthropic", () => ({ aiFailure: () => "failed", anthropic: {}, effortFor: () => ({}), modelFor: () => "m" }));
vi.mock("@/lib/studioClips/server", () => ({
  // Owner-scoped like the real one: another owner's build is not found.
  buildPlayerData: async (_c: unknown, ownerId: string) => (s.build && s.build.ownerId === ownerId ? { build: { projectId: "p", edl: s.build.edl }, sources: [{ clipId: "c1", position: 0, durationSec: 8, words: [], moments: [] }], ...(s.build.autoQc ? { autoQc: true } : {}) } : null),
  clipRows: async () => [{ id: "c1", card: null }],
  reviewClips: () => [{ id: "c1", position: 0, durationSec: 8, words: [] }],
  saveBuildEdl: async (_c: unknown, _o: string, _w: unknown, _id: string, edl: unknown) => { s.calls.save.push(edl); return { edl }; },
  markQc: async (_c: unknown, _o: string, _w: unknown, _id: string, qc: { pending?: true }) => { s.calls.mark.push(qc); s.calls.order.push(qc.pending ? "claim" : "record"); },
}));
vi.mock("@/lib/music/tracks", () => ({ trackProfiles: async () => new Map(), playlistForEdit: async () => [] }));
vi.mock("@/lib/studioClips/instructModel", () => ({ opsFor: async () => { s.calls.ops++; return { ops: s.ops, reply: "", rejected: 0 }; } }));
vi.mock("@/lib/studioClips/renderedReview", async (orig) => ({
  ...(await orig<typeof import("@/lib/studioClips/renderedReview")>()),
  reviewRendered: async () => { s.calls.review++; s.calls.order.push("review"); if (s.modelFails) throw new Error("boom"); return s.notes; },
}));

process.env.ANTHROPIC_API_KEY = "test";
const { POST } = await import("./route");
const { opSchema } = await import("@/lib/studioClips/instruct");
const call = (body: unknown) => POST(new Request("https://sociaos.com/x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: BUILD }) });
const frames = (n: number, data = JPEG) => Array.from({ length: n }, (_, i) => ({ t: i * 0.5, why: "a frame", data }));
const ISSUE = { area: "typography", verdict: "issue", note: "The line sits over the face.", at: 1, fix: "Move text line 1 to the top" };

beforeEach(() => {
  process.env.STUDIO_RENDERED_REVIEW = "accounts";
  process.env.STUDIO_RENDERED_REVIEW_ACCOUNTS = OWNER;
  Object.assign(s, { auth: "ok", owner: OWNER, limited: null, build: { ownerId: OWNER, edl: cut() }, notes: [ISSUE], modelFails: false, ops: [], calls: { review: 0, ops: 0, save: [], mark: [], limit: 0, order: [] } });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("who may ask, and when it is off", () => {
  it("signed out: refused", async () => { s.auth = "anon"; expect((await call({ edl: cut(), frames: frames(2) })).status).toBe(401); expect(s.calls.review).toBe(0); });
  it("view-only member: refused", async () => { s.auth = "viewer"; expect((await call({ edl: cut(), frames: frames(2) })).status).toBe(403); expect(s.calls.review).toBe(0); });
  it("switched off, or on for other accounts only: answers off, no limit used, no paid call", async () => {
    delete process.env.STUDIO_RENDERED_REVIEW;
    expect(await (await call({ edl: cut(), frames: frames(2) })).json()).toEqual({ off: true });
    process.env.STUDIO_RENDERED_REVIEW = "accounts";
    s.owner = OTHER;
    expect(await (await call({ edl: cut(), frames: frames(2) })).json()).toEqual({ off: true });
    expect(s.calls).toMatchObject({ review: 0, limit: 0 });
  });
  it("another owner's build: not found, nothing reviewed", async () => {
    s.build!.ownerId = OTHER;
    expect((await call({ edl: cut(), frames: frames(2) })).status).toBe(404);
    expect(s.calls.review).toBe(0);
  });
});

describe("refused before any paid call", () => {
  it("no cut, a cut too large, or no JPEG frames", async () => {
    expect((await call({ frames: frames(2) })).status).toBe(400);
    expect((await call({ edl: { ...cut(), segments: Array(81).fill(cut().segments[0]) }, frames: frames(2) })).status).toBe(400);
    expect((await call({ edl: cut(), frames: frames(2, PNG) })).status).toBe(400);
    expect(s.calls.review).toBe(0);
  });
  it("footage no longer in the project", async () => {
    expect((await call({ edl: { ...cut(), segments: [{ ...cut().segments[0], clipId: "gone" }] }, frames: frames(2) })).status).toBe(409);
    expect(s.calls.review).toBe(0);
  });
  it("the hourly limit and the monthly AI ceiling", async () => {
    s.limited = "rate";
    expect((await call({ edl: cut(), frames: frames(2) })).status).toBe(429);
    s.limited = "budget";
    expect((await call({ edl: cut(), frames: frames(2) })).status).toBe(402);
    expect(s.calls.review).toBe(0);
  });
});

describe("the review of an export", () => {
  it("claims only the frames it was really sent, and changes nothing", async () => {
    const j = await (await call({ edl: cut(), frames: [...frames(3), ...frames(2, PNG)] })).json();
    expect(j.looked).toEqual({ frames: 3, sound: false });
    expect(s.calls.save).toEqual([]);
    expect(s.calls.mark).toEqual([]);
    expect(s.calls.ops).toBe(0);
  });
  it("a failed model call is said plainly", async () => {
    s.modelFails = true;
    const res = await call({ edl: cut(), frames: frames(2) });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("SOCIA couldn't review the video this time.");
  });
});

describe("SOCIA's automatic check", () => {
  it("not due (already checked, or a cut the person made): answers what it found, no paid call, no review used up", async () => {
    const j = await (await call({ edl: cut(), frames: frames(2), mode: "auto" })).json();
    expect(j.done).toBe(true);
    expect(s.calls).toMatchObject({ review: 0, limit: 0 });
  });
  it("the video is claimed before the paid call, and a failed review leaves the claim: it never runs again", async () => {
    s.build!.autoQc = true;
    s.modelFails = true;
    expect((await call({ edl: cut(), frames: frames(2), mode: "auto" })).status).toBe(500);
    expect(s.calls.order).toEqual(["claim", "review"]);
  });
  it("the person changed the cut: reviewed, no fixes worked out, nothing saved, recorded", async () => {
    s.build!.autoQc = true;
    const edited = { ...cut(), text: [{ ...cut().text[0], text: "Mine" }] };
    const j = await (await call({ edl: edited, frames: frames(2), mode: "auto" })).json();
    expect(j.qc.skippedForEdits).toBe(true);
    expect(j.edl).toBeUndefined();
    expect(s.calls.ops).toBe(0);
    expect(s.calls.order).toEqual(["claim", "review", "record"]);
  });
  it("a server-side change since the editor loaded (the automatic voiceover's captions) counts as changed", async () => {
    s.build!.autoQc = true;
    s.build!.edl = { ...cut(), captions: { source: "transcript" } } as never;
    const j = await (await call({ edl: cut(), frames: frames(2), mode: "auto" })).json();
    expect(j.qc.skippedForEdits).toBe(true);
    expect(s.calls.ops).toBe(0);
  });
  it("the same cut with its keys in another order, and the server's own record, is still the same cut", async () => {
    s.build!.autoQc = true;
    s.notes = [{ area: "hook", verdict: "good", note: "Strong." }];
    s.build!.edl = { qc: { v: 1 }, ...Object.fromEntries(Object.entries(cut()).reverse()) } as never;
    expect((await (await call({ edl: cut(), frames: frames(2), mode: "auto" })).json()).qc.skippedForEdits).toBeUndefined();
  });
  it("the motion design's record written since the editor loaded (a design that left the cut clean) is no edit", async () => {
    s.build!.autoQc = true;
    s.notes = [{ area: "hook", verdict: "good", note: "Strong." }];
    s.build!.edl = { ...cut(), motionRun: { state: "done", at: "2026-12-14T10:00:00Z" } } as never;
    expect((await (await call({ edl: cut(), frames: frames(2), mode: "auto" })).json()).qc.skippedForEdits).toBeUndefined();
  });
  it("on the unchanged cut: safe fixes sent back (not saved here), a change of words held with the whole request", async () => {
    s.build!.autoQc = true;
    s.ops = [opSchema.parse({ op: "text_edit", index: 1, slot: "top" }), opSchema.parse({ op: "text_edit", index: 1, text: "Hotter" })];
    const j = await (await call({ edl: cut(), frames: frames(2), mode: "auto" })).json();
    expect(s.calls.ops).toBe(1);
    expect(s.calls.save).toEqual([]);
    expect(j.edl.text[0]).toMatchObject({ text: "Hot", slot: "top" });
    expect(j.qc.held).toEqual([{ label: "reword text line 1", ask: 'Change text line 1 to "Hotter"' }]);
    expect(j.qc.safe.length).toBeGreaterThan(0);
    expect(s.calls.mark.at(-1)).toEqual(j.qc);
  });
  it("no issues: nothing to turn into changes, only the record", async () => {
    s.build!.autoQc = true;
    s.notes = [{ area: "hook", verdict: "good", note: "Strong." }];
    const j = await (await call({ edl: cut(), frames: frames(2), mode: "auto" })).json();
    expect(s.calls.ops).toBe(0);
    expect(j.qc.safe).toEqual([]);
    expect(j.edl).toBeUndefined();
  });
});
