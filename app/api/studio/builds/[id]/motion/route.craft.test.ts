// The design route's own record-keeping with STUDIO_CRAFT on, over an in-memory row and counters; every model step is stood in for.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ row: {} as Record<string, unknown>, hits: new Map<string, number>(), review: vi.fn(), explore: vi.fn() }));
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx: { client: client(), ownerId: "o1", workspace: null } }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", buildMissing: () => new Response("{}", { status: 404 }) }));
vi.mock("@/lib/oauth/runtime", () => ({ rateHit: async (k: string) => { const n = (h.hits.get(k) ?? 0) + 1; h.hits.set(k, n); return n > 1 ? "limited" : "ok"; } }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/studioTrace/record", async (orig) => ({ ...(await orig<object>()), withSteps: (_n: string, f: unknown) => f, recordFor: () => undefined, cutAfter: (_n: string, e: unknown) => e }));
vi.mock("@/lib/motionSpec/server", async (orig) => ({ ...(await orig<object>()), motionSpecOn: () => true, explore: h.explore, reviewMoments: h.review, placeMotion: (_e: unknown, s: unknown) => s }));
vi.mock("@/lib/studioClips/server", async (orig) => ({ ...(await orig<object>()), buildPlayerData: async () => ({ build: { projectId: "p1", edl: h.row.edl }, sources: [], motionDesign: true }) }));
import type { Edl } from "@/lib/studioClips/types";
import { runOf } from "@/lib/motionSpec/run";
import { POST } from "./route";

function client() {
  return { from: (t: string) => {
    let up: object | null = null;
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in", "order", "limit", "is", "maybeSingle", "single"]) q[op] = () => q;
    q.update = (v: object) => { up = v; return q; };
    q.then = (ok: (v: unknown) => unknown) => { if (up) h.row = { ...h.row, ...up }; return Promise.resolve({ data: t === "studio_builds" ? [h.row] : [], error: null }).then(ok); };
    return q;
  } };
}
const design = (id: string, atSec: number) => ({ id, kind: "line", text: id, atSec, dur: 1, motion: { v: 1, why: id } });
const edl = (run: object, ...scenes: object[]) => ({ version: 1, fps: 30, width: 1080, height: 1920, segments: [{ id: "s1", clipId: "a", in: 0, out: 6, role: "opener", note: "" }], text: [], notes: [], caption: "", captions: null, enhance: [], audio: [], targetSec: { min: 5, max: 30 }, scenes, motionRun: { at: new Date().toISOString(), ...run } });
const ask = async (body: object) => (await (POST as unknown as (r: Request, c: object) => Promise<Response>)(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "b1" }) })).json();
const FRAMES = [{ t: 1.5, why: "x", data: "/9j/AAAA" }, { t: 3.5, why: "x", data: "/9j/AAAA" }];
const store = (e: object) => { h.row = { id: "b1", project_id: "p1", user_id: "o1", opportunity_idx: 0, edl: e, edl_history: [] }; };
beforeEach(() => { h.hits.clear(); h.review.mockReset(); h.explore.mockReset(); vi.stubEnv("STUDIO_CRAFT", "1"); vi.stubEnv("ANTHROPIC_API_KEY", "test"); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it("a design brought back by a later make, never looked at, gets a review of its own; the same one never gets two", async () => {
  h.review.mockImplementation(async (d: { id: string }[]) => d.map((s) => ({ id: s.id, verdict: "keep", note: "" })));
  store(edl({ state: "designed" }, design("a", 1)));
  expect((await ask({ step: "review", frames: FRAMES })).edl.scenes[0].motion.reviewed).toBe(true);
  const [a] = (h.row.edl as Edl).scenes!;
  store(edl({ state: "designed" }, a, design("b", 3)));
  const r = await ask({ step: "review", frames: FRAMES });
  expect(r.edl.scenes.every((s: { motion: { reviewed?: true } }) => s.motion.reviewed)).toBe(true);
  expect(h.review).toHaveBeenCalledTimes(2);
  expect([...h.hits.values()]).toEqual([1, 1]);
});
it("a review that fails is over: the next make does not wait for it", async () => {
  h.review.mockRejectedValue(new Error("overloaded"));
  store(edl({ state: "designed" }, design("a", 1)));
  expect((await ask({ step: "review", frames: FRAMES })).error).toBeTruthy();
  expect(runOf(h.row.edl as Edl)?.state).toBe("done");
  expect(await ask({ step: "review", frames: FRAMES })).toEqual({ done: true });
});
it("a review that was cut off is found to be over within seconds, not waited for every time", async () => {
  vi.useFakeTimers();
  const { drawingsKey } = await import("@/lib/motionSpec/carry");
  const e = edl({ state: "designed", at: new Date(Date.now() - 20 * 60_000).toISOString() }, design("a", 1));
  store(e); h.hits.set(`build:b1:motion_review:${drawingsKey(e.scenes as never)}`, 1);
  const answer = ask({ step: "review", frames: FRAMES });
  await vi.advanceTimersByTimeAsync(5000);
  expect(await answer).toEqual({ done: true });
  expect(runOf(h.row.edl as Edl)?.state).toBe("done");
});
it("a design step that was cut off is said to have failed, never passed over in silence", async () => {
  store(edl({ state: "running", at: new Date(Date.now() - 20 * 60_000).toISOString() }));
  expect(await ask({ step: "design" })).toEqual({ done: true, failed: "before" });
});
