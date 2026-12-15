// The decision step's record on the two build paths, with the step on for a listed account (branch ws-rules): the cost
// of the cut's model call (lib/studioClips/evals/cutCost.ts decisionCostFrom, from what recordAiUsage is given) and the
// editor rules that applied to the finished cut (lib/creativeDecision/editorRules.ts). Both are data inside
// `edl.decision` only: the same builds with the editor rules' step failing save the same cut, byte for byte, and a
// record that differs in `editorRules` alone. With the step off the record carries neither (the pinned flag-off rows,
// lib/studioClips/cutKnowledge.wiring.test.ts, are unchanged). The whole video, which makes no model call, records a
// cost of nothing spent.
// @/lib/anthropic is stood in: no model is called. Retrieval runs for real over in-memory TEST libraries with the seed.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { CutKnowledgeArgs } from "@/lib/editingKnowledge/cut";
import type { CutDecision } from "@/lib/creativeDecision/types";

const h = vi.hoisted(() => ({ create: vi.fn(), rulesThrow: false }));
vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
const steps = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/studioTrace/record", async (orig) => ({ ...(await orig<Record<string, unknown>>()), cutAfter: (name: string, edl: unknown) => { steps.push(name); return edl; }, noteStep: (name: string) => { steps.push(name); } }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("./storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));
vi.mock("@/lib/editingKnowledge/cut", async (orig) => {
  const real = await orig<typeof import("@/lib/editingKnowledge/cut")>();
  const { brandAPrefs, deps, rolloutClient } = await import("@/lib/editingKnowledge/testFixtures");
  const listed = (a: { ownerId: string; wsId: string | null }) => rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} });
  const prefs = brandAPrefs();
  return {
    ...real,
    knowledgeForCut: async (a: CutKnowledgeArgs, _d?: unknown, o?: object) => real.knowledgeForCut(a, deps({ prefs }), { ...o, svc: listed(a) }),
    decisionStepFor: async (a: { ownerId: string; wsId: string | null }) => real.decisionStepFor(a, { svc: listed(a) }),
  };
});
vi.mock("@/lib/creativeDecision/editorRules", async (orig) => {
  const real = await orig<typeof import("@/lib/creativeDecision/editorRules")>();
  return { ...real, editorRulesFor: (...a: Parameters<typeof real.editorRulesFor>) => { if (h.rulesThrow) throw new Error("TEST editor rules failed"); return real.editorRulesFor(...a); } };
});

import { buildFromBrief, buildOpportunity, wholeFromBrief, type ProjectRow } from "./server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import type { AccountContext } from "./analysis";

// These tests pin the model calls a cut made before the director's check (lib/studioClips/storyCheck.ts); its own tests are in editQuality.test.ts.
process.env.STUDIO_STORY_CHECK = "0";
process.env.STUDIO_REQUEST_CHECK = "0";

type Row = Record<string, unknown>;
const OWNER = "u-test", WS = "aaaaaaaa-1111-4000-8000-000000000001", T = "2026-11-29T00:00:00.000Z";
const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER };
const project: ProjectRow = { id: "p-test", user_id: OWNER, workspace_id: WS, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null, yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T };
const clipRow = (i: number): Row => {
  const c = FIXTURE_CLIPS[i];
  return { id: c.id, project_id: project.id, user_id: OWNER, workspace_id: WS, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1, duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: `TEST/${c.id}.mp4`, frames: [], audio_path: null, facts: null, transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T };
};
function fakeDb() {
  const tables: Record<string, Row[]> = { studio_clips: [clipRow(0), clipRow(1)], studio_builds: [] };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let written: Row | null = null;
    const result = () => (written ? { data: [{ id: "b-test", created_at: T, edl_history: [], ...written }], error: null } : { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null });
    const q: Record<string, unknown> = {
      select: () => q, insert: (r: Row) => { written = r; tables[table]?.push(r); return q; }, upsert: (r: Row) => { written = r; tables[table]?.push(r); return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; }, lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
      gte: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
      single: async () => ({ data: result().data[0] ?? null, error: null }), maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
    };
    return q;
  };
  return { client: { from } as never, tables };
}
const MODEL_EDL = { segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4.5 }, { clipId: "clip-a", in: 4.6, out: 7.8 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: ["morning"], genre: "food_reel" };
const PROMPT = "A short video of me explaining our morning dish, then the plate.";

/** Both build paths, the saved edl of each. */
async function builds(): Promise<Row[]> {
  h.create.mockResolvedValue({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, decision: { style: "none", asks: [] } }) }], usage: { input_tokens: 12_000, output_tokens: 900 } });
  const a = fakeDb(), b = fakeDb();
  await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: PROMPT, reference: null });
  await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT });
  return [...a.tables.studio_builds, ...b.tables.studio_builds].map((r) => r.edl as Row);
}
const rec = (edl: Row) => edl.decision as CutDecision;

afterEach(() => { vi.unstubAllEnvs(); h.rulesThrow = false; h.create.mockReset(); });

describe("the decision step's record: cost and editor rules", () => {
  it("with the step on, each cut's record holds its call's cost and the editor rules that applied, with their checks", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    const saved = await builds();
    expect(saved).toHaveLength(2);
    for (const edl of saved) {
      const r = rec(edl);
      expect(r.madeBy).toBe("decision_step");
      // One call, its tokens as the response gave them; no time was given, so none is recorded (never zero in its place).
      expect(r.cost).toEqual({ modelCalls: 1, tokensIn: 12_000, tokensOut: 900 });
      const ids = r.editorRules!.map((x) => x.provenance.entryId);
      expect(ids).toContain("clean-cut-no-glitches");
      expect(ids).not.toContain("sports-montage-build");
      for (const x of r.editorRules!) {
        expect(x.provenance.library).toBe("techniques");
        expect(["met", "not_met", "measured_not_judged", "not_checkable"]).toContain(x.check);
        if (x.check === "met") expect(x.lines.met).toBeGreaterThan(0);
      }
    }
  });

  it("the editor rules change no cut: with their step failing, the same cut is saved and only the record's editorRules differ", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    const withRules = await builds();
    h.rulesThrow = true;
    const without = await builds();
    withRules.forEach((edl, i) => {
      const { decision: d1, ...cut1 } = edl;
      const { decision: d2, ...cut2 } = without[i];
      expect(JSON.stringify(cut1)).toBe(JSON.stringify(cut2));
      const { editorRules, ...r1 } = d1 as CutDecision;
      expect(editorRules!.length).toBeGreaterThan(0);
      expect("editorRules" in (d2 as CutDecision)).toBe(false);
      expect(JSON.stringify(r1)).toBe(JSON.stringify(d2));
    });
  });

  it("with the step off, the record carries neither the cost nor editor rules (the pinned rows are unchanged)", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const saved = await builds();
    for (const edl of saved) {
      expect(rec(edl).madeBy).toBe("separate_readers");
      expect(rec(edl).cost).toEqual({});
      expect("editorRules" in rec(edl)).toBe(false);
    }
  });

  it("the whole video makes no model call and records that nothing was spent", async () => {
    const { client, tables } = fakeDb();
    await wholeFromBrief(client, { ownerId: OWNER, wsId: WS, project, prompt: "Keep the whole video.", music: false, acct: ACCT });
    expect(h.create).not.toHaveBeenCalled();
    expect(rec(tables.studio_builds[0].edl as Row).cost).toEqual({ modelCalls: 0, tokensIn: 0, tokensOut: 0, ms: 0 });
  });
});

describe("a suggested post with a destination", () => {
  const oppWith = async (destination?: () => Promise<{ platform: "instagram"; objective: null; from: "opportunity" }>) => {
    h.create.mockResolvedValue({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, decision: { style: "none", asks: [] } }) }], usage: { input_tokens: 12_000, output_tokens: 900 } });
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT, ...(destination ? { knowledge: { patternScope: null, destination } } : {}) });
    return b.tables.studio_builds[0].edl as Row;
  };
  const dest = async () => ({ platform: "instagram" as const, objective: null, from: "opportunity" as const });

  it("with the step on, its exact platform fills the request and the zone call runs (the editor's zone: no ad, so nothing stamped)", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    const edl = await oppWith(dest);
    expect(rec(edl).request?.platform).toEqual({ value: "instagram", from: "opportunity" });
    expect("safeZone" in edl).toBe(false);
    expect(rec(await oppWith()).request?.platform ?? { value: null }).toMatchObject({ value: null });
  });

  it("with the step off, a destination changes nothing", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const { decision: d1, ...a } = await oppWith(dest);
    const { decision: d2, ...b } = await oppWith();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const strip = (d: unknown) => JSON.stringify(d).replace(/"(createdAt|at|ms)":("[^"]*"|\d+)/g, "");
    expect(strip(d1)).toBe(strip(d2));
  });
});

describe("the step record (lib/studioTrace): each way of making a cut says what it did, in order, ending with the saved cut", () => {
  const SHAPED = ["Fitted to the real clips", "Set the pace", "Applied SOCIA's editing rules", "Joined the shots and checked the cut"];
  it.each([["off", {}], ["on", { EDITING_KNOWLEDGE: "1", CREATIVE_DECISION_ENGINE: "1" }]])("with the decision step %s", async (_s, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    h.create.mockResolvedValue({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, decision: { style: "none", asks: [] } }) }], usage: { input_tokens: 1, output_tokens: 1 } });
    const ran = async (make: () => Promise<unknown>) => { steps.length = 0; await make(); return [...steps]; };
    const brief = await ran(() => buildFromBrief(fakeDb().client, { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: PROMPT, reference: null }));
    expect(brief).toEqual(["Picked the editing style", ...SHAPED, "Fitted every clip in", "Set the look", "Covered footage, numbers and spellings", ...brief.filter((s) => s === "Request check" || s === "Finished-video repairs"), "Saved the cut"]);
    const post = await ran(() => buildOpportunity(fakeDb().client, { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT }));
    expect(post).toEqual(["Picked the editing style", ...SHAPED, "Saved the cut"]);
    expect(await ran(() => wholeFromBrief(fakeDb().client, { ownerId: OWNER, wsId: WS, project, prompt: "add captions", music: false }))).toEqual(["Kept the whole video and did only what was asked"]);
  });
});
