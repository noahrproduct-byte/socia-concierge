// With editing knowledge ON for a listed account and the decision step's setting (CREATIVE_DECISION_ENGINE) OFF, what
// the editing model is sent for both build paths is byte for byte what main sends. The expected file
// (__snapshots__/cutFunctions.knowledge-on.switch-off.json) was written by THIS test run in a worktree of origin/main
// ac9fc2e0 (refs/remotes/origin/main when it was last written), with nothing of the branch in it but this file:
//   git worktree add --detach <tmp>/main-wt origin/main && ln -s <repo>/node_modules <tmp>/main-wt/node_modules
//   cp lib/studioClips/cutKnowledgeOn.parity.test.ts <tmp>/main-wt/lib/studioClips/
//   (cd <tmp>/main-wt && npx vitest run lib/studioClips/cutKnowledgeOn.parity.test.ts -u)
//   cp <tmp>/main-wt/lib/studioClips/__snapshots__/cutFunctions.knowledge-on.switch-off.json lib/studioClips/__snapshots__/
// Only the params are pinned: the saved cut carries the decision record on the branch and none on main.
// @/lib/anthropic is mocked: no model is called. Retrieval runs for real over in-memory TEST libraries.

import { describe, expect, it, vi } from "vitest";
import type { CutKnowledgeArgs } from "@/lib/editingKnowledge/cut";

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("./storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));
vi.mock("@/lib/editingKnowledge/cut", async (orig) => {
  const real = await orig<typeof import("@/lib/editingKnowledge/cut")>();
  const { brandAPrefs, deps, ref, rolloutClient, seen } = await import("@/lib/editingKnowledge/testFixtures");
  return {
    ...real,
    knowledgeForCut: async (a: CutKnowledgeArgs, _d?: unknown, o?: object) => {
      // Competitors' references in the brand's industry, enough that the package's budget cuts some.
      const refs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ref(a.wsId!, {
        platform: "instagram", contentUrl: `https://www.instagram.com/reel/TEST_ref_${i}/`, accountHandle: `TEST_ref_${i}`, accountName: `TEST competitor ${i}`,
        industry: "cafe", source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
        observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: `TEST reference ${i}: white captions on a black box, a close-up of the plate, then the steam rising over the cup`, basis: "described" }],
      }));
      return real.knowledgeForCut(a, deps({ prefs: brandAPrefs(), refs }), { ...o, svc: rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) });
    },
    // The decision step's account check, over the same in-memory account list (the owner listed). With
    // CREATIVE_DECISION_ENGINE unset it reads nothing, as in the first case below.
    decisionStepFor: async (a: { ownerId: string; wsId: string | null }) => real.decisionStepFor(a, { svc: rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) }),
  };
});

import { buildFromBrief, buildOpportunity, type ProjectRow } from "./server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import type { AccountContext } from "./analysis";

// These tests pin the model calls a cut made before the director's check (lib/studioClips/storyCheck.ts); its own tests are in editQuality.test.ts.
process.env.STUDIO_STORY_CHECK = "0";
process.env.STUDIO_REQUEST_CHECK = "0";

type Row = Record<string, unknown>;
const OWNER = "u-test", WS = "aaaaaaaa-1111-4000-8000-000000000001", T = "2026-11-29T00:00:00.000Z";
const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: "TEST lessons: close-ups beat the median", playbook: "TEST playbook: the niche opens on the plate", audio: "TEST sound line" };
const project: ProjectRow = { id: "p-test", user_id: OWNER, workspace_id: WS, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null, yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T };
const clipRow = (i: number): Row => {
  const c = FIXTURE_CLIPS[i];
  return { id: c.id, project_id: project.id, user_id: OWNER, workspace_id: WS, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1, duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null, transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T };
};
function fakeDb() {
  const tables: Record<string, Row[]> = { studio_clips: [clipRow(0), clipRow(1)], studio_builds: [] };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let written: Row | null = null;
    const result = () => (written ? { data: [{ id: "b-test", created_at: T, edl_history: [], ...written }], error: null } : { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null });
    const q: Record<string, unknown> = {
      select: () => q, insert: (r: Row) => { written = r; return q; }, upsert: (r: Row) => { written = r; return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; }, lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
      gte: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
      single: async () => ({ data: result().data[0] ?? null, error: null }), maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
    };
    return q;
  };
  return { from } as never;
}
const MODEL_EDL = { segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4.5 }, { clipId: "clip-a", in: 4.6, out: 7.8 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: ["morning"] };

describe("editing knowledge on for a listed account, the decision step's setting off", () => {
  it("the model is sent exactly main's params on both build paths", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    delete process.env.CREATIVE_DECISION_ENGINE;
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
    await buildFromBrief(fakeDb(), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: "A short video of me explaining our morning dish, then the plate.", reference: null, knowledge: { patternScope: `${OWNER}:${WS}` } });
    await buildOpportunity(fakeDb(), { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT, knowledge: { patternScope: `${OWNER}:${WS}` } });
    // A long typed brief (2,000 characters): the package's budget then removes every reference, so the block's data
    // section is emptied by the budget. Main says "Nothing retrieved for: Data" there; a block that named the budget's
    // cut instead (the change at 50d3e293, before it was put behind the decision step) fails this file.
    const long = "A short video of me explaining our morning dish, then the plate. ".repeat(31).slice(0, 2000);
    await buildFromBrief(fakeDb(), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: long, reference: null, knowledge: { patternScope: `${OWNER}:${WS}` } });
    const params = h.create.mock.calls.map((c) => c[0]);
    expect(params).toHaveLength(3);
    expect(JSON.stringify(params[2])).toContain("## Nothing retrieved for: Data.");
    // The knowledge block is in what was sent: this is the knowledge-on path.
    expect(JSON.stringify(params)).toContain("# Editing knowledge for this brand");
    await expect(JSON.stringify(params, null, 2)).toMatchFileSnapshot("./__snapshots__/cutFunctions.knowledge-on.switch-off.json");
    vi.unstubAllEnvs();
  });
});

// The technique plan (lib/creativeDecision/plan.ts) runs only with BOTH switches on: the decision step
// (CREATIVE_DECISION_ENGINE=1, the account listed) and staged release (EDITING_KNOWLEDGE_STAGED=1). With either off, what
// the model is sent and what is saved are main's, byte for byte. Each expected file below was written by THIS test at
// origin/main 0aaab8e9, on branch ws-plan before any of its changes (the branch was main then; the two cases were added
// first and run once, so the files were written by main's code). Saved rows are pinned too here: on main the cut
// carries the decision record as well, so the whole row is comparable. Only the save time is left out.
describe("editing knowledge on, one of the technique plan's two switches off", () => {
  const STAGED_FIX = "2026-11-29T00:00:00.000Z";
  type Saved = Row & { edl?: { decision?: { cost?: Record<string, unknown> } } };
  function savingDb(out: Row[]) {
    const tables: Record<string, Row[]> = { studio_clips: [clipRow(0), clipRow(1)], studio_builds: out };
    const from = (table: string) => {
      const filters: ((r: Row) => boolean)[] = [];
      let written: Row | null = null;
      const result = () => (written ? { data: [{ id: "b-test", created_at: STAGED_FIX, edl_history: [], ...written }], error: null } : { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null });
      const q: Record<string, unknown> = {
        select: () => q, insert: (r: Row) => { written = r; (tables[table] ??= []).push(r); return q; }, upsert: (r: Row) => { written = r; return q; },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; }, lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
        gte: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
        single: async () => ({ data: result().data[0] ?? null, error: null }), maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
      };
      return q;
    };
    return { from } as never;
  }
  // The save time, and the model's own time where the record has one, differ by run: left out.
  const strip = (r: Saved): Row => {
    const edl = r.edl ? { ...r.edl, ...(r.edl.decision ? { decision: { ...r.edl.decision, ...(r.edl.decision.cost ? { cost: { ...r.edl.decision.cost, ms: "(time)" } } : {}) } } : {}) } : r.edl;
    return { ...r, updated_at: "(now)", edl };
  };
  async function bothPaths() {
    h.create.mockReset();
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
    const saved: Row[] = [];
    await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: "A short video of me explaining our morning dish, then the plate.", reference: null, knowledge: { patternScope: `${OWNER}:${WS}` } });
    await buildOpportunity(savingDb(saved), { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT, knowledge: { patternScope: `${OWNER}:${WS}` } });
    return JSON.stringify({ params: h.create.mock.calls.map((c) => c[0]), saved: saved.map((r) => strip(r as Saved)) }, null, 2);
  }

  it("staged release on, the decision step off: main's params and saved rows on both build paths", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
    delete process.env.CREATIVE_DECISION_ENGINE;
    const out = await bothPaths();
    expect(out).toContain("# Editing knowledge for this brand");
    expect(out).not.toContain("professional guidance for this cut");
    await expect(out).toMatchFileSnapshot("./__snapshots__/cutFunctions.knowledge-on.staged-on.step-off.json");
    vi.unstubAllEnvs();
  });

  it("the decision step on, staged release off: main's params and saved rows on both build paths", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    delete process.env.EDITING_KNOWLEDGE_STAGED;
    const out = await bothPaths();
    expect(out).toContain("\"madeBy\": \"decision_step\"");
    expect(out).not.toContain("professional guidance for this cut");
    await expect(out).toMatchFileSnapshot("./__snapshots__/cutFunctions.knowledge-on.step-on.staged-off.json");
    vi.unstubAllEnvs();
  });
});
