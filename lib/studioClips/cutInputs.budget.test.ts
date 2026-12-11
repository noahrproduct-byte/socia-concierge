// On a filled request (the decision step on, the kind of video "talking head" chosen), when what is protected is over
// the package's budget, SOCIA's fuller version and guidance are shed from the package first (retrieve.ts SHED_ORDER;
// docs/editor/CREATIVE_DECISIONS.md section 20). That loses nothing the model reads: they are never knowledge block
// lines, and the cut's own text carries them under their own headings (reference.ts briefText, partsForModel). This
// runs the real buildFromBrief with the review's scenario (Brand A's four confirmed preferences, a prompt of about
// 1,200 characters, the fuller version, the guidance and the lessons at their quote limits) and shows that the model
// request still carries the guidance, the block still carries the four preferences, and the saved record says the
// guidance was left out for length. @/lib/anthropic is mocked: no model is called. Every record is synthetic ("TEST").

import { describe, expect, it, vi } from "vitest";
import type { CutKnowledgeArgs } from "@/lib/editingKnowledge/cut";

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("./storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));
vi.mock("@/lib/editingKnowledge/cut", async (orig) => {
  const real = await orig<typeof import("@/lib/editingKnowledge/cut")>();
  const { brandAPrefs, deps, pref, rolloutClient, stated } = await import("@/lib/editingKnowledge/testFixtures");
  const kindPref = pref("aaaaaaaa-1111-4000-8000-000000000001", { ...stated, category: "pacing", name: "TEST talking-head pace", formats: ["kind:talking head"], value: { pacing: { rhythm: "fast" } } } as never);
  return {
    ...real,
    knowledgeForCut: async (a: CutKnowledgeArgs, _d?: unknown, o?: object) => real.knowledgeForCut(a, deps({ prefs: [...brandAPrefs(), kindPref] }), { ...o, svc: rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) }),
    decisionStepFor: async (a: { ownerId: string; wsId: string | null }) => real.decisionStepFor(a, { svc: rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) }),
  };
});

import { buildFromBrief, type ProjectRow } from "./server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import type { AccountContext } from "./analysis";

type Row = Record<string, unknown>;
const OWNER = "u-test", WS = "aaaaaaaa-1111-4000-8000-000000000001", T = "2026-11-29T00:00:00.000Z";
const LONG = (w: string, n: number) => Array.from({ length: n }, (_, i) => `${w} ${i}`).join(" ");
const GUIDE = `TEST guidance: ${LONG("keep the plate first", 40)}`.slice(0, 600);
const EXPANDED = `TEST fuller version: ${LONG("the dish and the steam", 40)}`.slice(0, 600);
const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: LONG("TEST lesson", 80), playbook: null, audio: "TEST sound line" };
const project: ProjectRow = { id: "p-test", user_id: OWNER, workspace_id: WS, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null, yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T };
const rows: Row[] = FIXTURE_CLIPS.map((c, i) => ({ id: c.id, project_id: project.id, user_id: OWNER, workspace_id: WS, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1, duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null, transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T }));
function savingDb(out: Row[]) {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let written: Row | null = null;
    const data = () => (written ? [{ id: "b-test", created_at: T, edl_history: [], ...written }] : (table === "studio_clips" ? rows : out).filter((r) => filters.every((f) => f(r))));
    const q: Record<string, unknown> = {
      select: () => q, insert: (r: Row) => { written = r; out.push(r); return q; }, upsert: (r: Row) => { written = r; return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; }, lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
      gte: () => q, order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
      single: async () => ({ data: data()[0] ?? null, error: null }), maybeSingle: async () => ({ data: data()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve({ data: data(), error: null }).then(ok, bad),
    };
    return q;
  };
  return { from } as never;
}
const MODEL_EDL = { segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4.5 }, { clipId: "clip-a", in: 4.6, out: 7.8 }], text: [], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: [], decision: { style: "none", asks: [] } };

describe("a filled request over its budget sheds SOCIA's guidance from the package, and the model still reads it", () => {
  it("the review's scenario through buildFromBrief: the guidance in the model request, the four preferences in the block, the record says left out", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    delete process.env.EDITING_KNOWLEDGE_STAGED;
    h.create.mockReset();
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
    const saved: Row[] = [];
    await buildFromBrief(savingDb(saved), {
      ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: LONG("TEST the morning dish, the plate, the steam", 40).slice(0, 1200), expanded: EXPANDED, guide: GUIDE, reference: null,
      knowledge: { patternScope: `${OWNER}:${WS}`, personal: { governs: "dna", reason: "TEST" }, kind: "talking head" },
    });
    const sent = JSON.stringify(h.create.mock.calls[0][0]);
    // The model reads SOCIA's guidance and fuller version in the cut's own text, under their own headings.
    expect(sent).toContain(GUIDE.slice(0, 200));
    expect(sent).toContain(EXPANDED.slice(0, 200));
    // The block carries the brand's four confirmed preferences.
    for (const name of ["TEST Brand A serif lines on a light box", "TEST Brand A calm boxed captions at the top", "TEST Brand A minimal transitions", "TEST Brand A cinematic pacing"]) expect(sent, name).toContain(name);
    const decision = (saved[0].edl as { decision: { inputs: Record<string, { status: string; count: number | null }>; request?: unknown } }).decision;
    expect(decision.request).toMatchObject({ format: { value: "talking_head", from: "kind" } });
    expect(decision.inputs.guidance).toEqual({ status: "left_out", count: 2, unit: "items" });
    expect(decision.inputs.personal_dna.status).toBe("present");
    vi.unstubAllEnvs();
  });
});
