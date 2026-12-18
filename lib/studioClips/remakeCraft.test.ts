// Make it again with the craft guide on (regenerateBuild, the model's answer stood in for): what the person types for
// the new version is heard by every step, and what they said not to show stays unseen. Third review, 2026-12-18.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountContext, EdlVariant } from "./analysis";
import { hidesOf } from "./oneClip";
import { edlDurationSec } from "./edl";
import type { Edl, TranscriptWord } from "./types";

let answer: object = {}, variant: EdlVariant | undefined;
vi.mock("./analysis", async (real) => ({ ...(await real<typeof import("./analysis")>()), opportunityEdl: async (_o: unknown, _c: unknown, _a: unknown, v?: EdlVariant) => { variant = v; return { raw: structuredClone(answer), model: "TEST" }; } }));
const OWNER = "aaaaaaaa-0000-4000-8000-000000000001";
const say = (line: string, at: number): TranscriptWord[] => line.split(" ").map((text, i) => ({ text, startMs: Math.round((at + i * 0.31) * 1000), endMs: Math.round((at + i * 0.31 + 0.27) * 1000), confidence: 1 }));
const words = [...say("We make the sauce here every single morning before anyone is up.", 0.2), ...say("And then it goes straight over the noodles for you.", 10)];
const clip = {
  id: "clip-a", project_id: "proj-1", user_id: OWNER, position: 0, name: "a", duration_s: 14, frames: [], status: "ready", source_path: `${OWNER}/proj-1/clip-a/source.mp4`, purged_at: null, facts: null, created_at: "2026-12-01", transcript: { text: "", words },
  card: { subject: "noodles", action: "pouring", setting: "kitchen", people: "one", moments: [{ start: 4, end: 10, label: "pouring the sauce by the notebook", strength: "strong" }], speech: { present: true, summary: "", hookLine: null }, quality: { visual: "ok", audio: "ok", notes: [] }, tags: [], openerCandidate: true, model: "x", createdAt: "x" },
};
let row: Record<string, unknown>;
const project = { id: "proj-1", user_id: OWNER, title: "t", status: "ready", yield: null, created_at: "2026-12-01", updated_at: "2026-12-01" };
const db = () => ({
  from(table: string) {
    let upd: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {};
    for (const op of ["select", "eq", "in", "order", "limit", "is", "or", "gte", "lte", "not", "neq", "maybeSingle", "single"]) q[op] = () => q;
    q.update = (v: Record<string, unknown>) => { upd = v; return q; };
    q.then = (res: (v: unknown) => unknown) => {
      if (upd && table === "studio_builds") row = { ...row, ...upd };
      return Promise.resolve({ data: table === "studio_builds" ? [row] : table === "studio_clips" ? [clip] : table === "studio_projects" ? [project] : [], error: null }).then(res);
    };
    return q;
  },
  storage: { from: () => ({ list: async () => ({ data: [], error: null }), createSignedUrls: async (p: string[]) => ({ data: p.map((x) => ({ path: x, signedUrl: `https://signed/${x}` })), error: null }) }) },
});
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => db() }));
const { regenerateBuild } = await import("./server");

const read = (x: object = {}) => ({ kind: "food", also: "", carrier: "action", aim: "TEST", why: "TEST", hide: [], quiet: [], ...x });
const raw = (r: object) => ({ read: r, targetSec: { min: 10, max: 20 }, segments: [{ clipId: "clip-a", in: 0.1, out: 13.2, role: "opener", note: "" }], text: [], enhance: [], notes: [], caption: "", emphasis: [] });
const again = async (ask?: string) => { await regenerateBuild(db() as never, { ownerId: OWNER, wsId: null, buildId: "b-1", directive: "asked" as never, acct: { ownerId: OWNER, niche: null, brandName: null } as unknown as AccountContext, ...(ask ? { ask } : {}) }); return row.edl as Edl; };
beforeEach(async () => {
  vi.stubEnv("STUDIO_CRAFT", "1"); variant = undefined; answer = raw(read());
  const { validateEdl } = await import("./edl"), { toClipForEdl } = await import("./server");
  row = { id: "b-1", project_id: "proj-1", user_id: OWNER, workspace_id: null, opportunity_idx: -2, regenerations: 0, edl: { ...validateEdl(raw(read()) as never, [toClipForEdl(clip as never)]).edl, brief: { prompt: "Make a Reel. Don't show the notebook.", reference: null, referenceName: null } }, edl_history: [], guide: {}, caption: null, render_path: null, created_at: "2026-12-15", updated_at: "2026-12-15" };
});
afterEach(() => vi.unstubAllEnvs());

describe("made again", () => {
  it("a silent pour stays, and goes when they type that every pause should", async () => {
    const whole = edlDurationSec(await again("more energy"));
    expect(whole).toBeGreaterThan(12);
    for (const ask of ["cut out every pause", "jump cuts please"]) expect([ask, edlDurationSec(await again(ask)) < whole - 4]).toEqual([ask, true]);
  });
  it("what the brief said not to show stays covered in the main picture, until they ask to see it", async () => {
    const covered = (e: Edl) => (e.covers ?? []).some((c) => c.start <= 4 && c.end >= 10);
    const first = await again("make it faster");
    expect([hidesOf(first), covered(first), variant?.hides]).toEqual([["notebook"], true, ["notebook"]]);
    const seen = await again("show the notebook again");
    expect([hidesOf(seen), seen.covers]).toEqual([[], undefined]);
    // The brief still says it; the model reading it again does not bring it back.
    answer = raw(read({ hide: ["notebook"] }));
    const later = await again("faster");
    expect([hidesOf(later), later.covers, variant?.hides]).toEqual([[], undefined, []]);
  });
  it("what the model reads in other words is covered too", async () => {
    answer = raw(read({ hide: ["sauce"] }));
    expect(hidesOf(await again("keep the recipe secret"))).toEqual(["notebook", "sauce"]);
  });
});
