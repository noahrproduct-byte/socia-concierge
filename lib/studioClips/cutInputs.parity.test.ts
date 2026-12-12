// A live cut's request carries its honest inputs (roadmap 6f; lib/editingKnowledge/cut.ts filledInputs) only with the
// decision step on. With editing knowledge ON for a listed account and the decision step's setting
// (CREATIVE_DECISION_ENGINE) OFF, what the editing model is sent and what is saved are byte for byte main's, on the cuts
// where the request could be filled: footage measured as talk (which fills nothing), a kind of video the person chose, a cut started
// from a public Reel whose reference row the brand holds, and an opportunity's cut over talking footage.
//
// The expected files (__snapshots__/cutInputs.*.json) were written by THIS test at main 22f1af8b, on branch ws-inputs
// before any of its changes (the branch was main then; the file was added first and run once, so they were written by
// main's code). `knowledge.startedReel` is a field main does not know and ignores. Only the save time and the model's
// own time are left out. @/lib/anthropic is mocked: no model is called. Retrieval runs for real over in-memory TEST
// libraries. Every record is synthetic ("TEST").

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
      // The Reel the person started from, held by the brand (as "make a video like this" writes it, with a look's
      // values a scan could have put on it), and a competitor's Reel of the brand's industry.
      const refs = [
        ref(a.wsId!, {
          platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTstart01/", accountHandle: null, accountName: null, industry: "cafe",
          source: "user_selected", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
          characteristics: { pacing: { avgShotSec: { min: 1.4, max: 1.4 } }, typography: { background: { kind: "box", color: "#c1121f", opacity: 0.8 } } },
          observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: "TEST started Reel: white words on a red box", basis: "described" }],
        }, { id: "eeeeeeee-6f00-4000-8000-000000000001" }),
        ref(a.wsId!, {
          platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTother01/", accountHandle: null, accountName: null, industry: "cafe",
          source: "competitor", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
          observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: "TEST competitor Reel: a close-up of the plate", basis: "described" }],
        }, { id: "eeeeeeee-6f00-4000-8000-000000000002" }),
      ];
      return real.knowledgeForCut(a, deps({ prefs: brandAPrefs(), refs }), { ...o, svc: rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) });
    },
    decisionStepFor: async (a: { ownerId: string; wsId: string | null }) => real.decisionStepFor(a, { svc: rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) }),
  };
});

import { buildFromBrief, buildOpportunity, type ProjectRow } from "./server";
import { FIXTURE_OPP } from "./opportunityEdl.fixtures";
import type { AccountContext } from "./analysis";
import type { ReferenceBreakdown } from "./reference";
import type { ClipCard, TranscriptWord } from "./types";

// These tests pin the model calls a cut made before the director's check (lib/studioClips/storyCheck.ts); its own tests are in editQuality.test.ts.
process.env.STUDIO_STORY_CHECK = "0";
process.env.STUDIO_REQUEST_CHECK = "0";

type Row = Record<string, unknown>;
const OWNER = "u-test", WS = "aaaaaaaa-1111-4000-8000-000000000001", T = "2026-11-29T00:00:00.000Z";
const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: "TEST lessons: close-ups beat the median", playbook: "TEST playbook: the niche opens on the plate", audio: "TEST sound line" };
const project: ProjectRow = { id: "p-test", user_id: OWNER, workspace_id: WS, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null, yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T };

const card = (over: Partial<ClipCard>): ClipCard => ({
  subject: "a person at a counter", setting: "a small kitchen", action: "talking to camera", people: "one",
  moments: [{ start: 0.5, end: 9, label: "explains the dish", strength: "strong", why: "a spoken hook", sound: true }],
  speech: { present: true, summary: "TEST speaker explains the dish", hookLine: "this is the one" },
  quality: { visual: "ok", audio: "ok", notes: [] }, tags: ["talking head"], openerCandidate: true,
  model: "test", createdAt: T, ...over,
});
// Footage measured as talk (lib/studioClips/profiles.ts TALKING_SHARE): about 9 s of speech in 14 s of footage.
const SAID = "this is the one dish we make every single morning at six and people come in from all over town for it before work every weekday";
const words: TranscriptWord[] = SAID.split(" ").map((text, i) => ({ text, startMs: 500 + i * 360, endMs: 800 + i * 360, confidence: 0.9 }));
const rows: Row[] = [
  { id: "clip-a", position: 1, name: "a.mp4", duration_s: 10, transcript: { provider: "test", language: "en", text: SAID, words, durationMs: 10000, createdAt: T }, card: card({}) },
  { id: "clip-b", position: 2, name: "b.mp4", duration_s: 4, transcript: null, card: card({ action: "plating the dish", people: "none", moments: [{ start: 0.5, end: 3.5, label: "the plate", strength: "strong", why: "the dish", sound: false }], speech: { present: false, summary: "", hookLine: null }, tags: ["b-roll"], openerCandidate: false }) },
].map((r, i) => ({ project_id: project.id, user_id: OWNER, workspace_id: WS, fingerprint: `f${i}`, mime: "video/mp4", bytes: 1, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T, ...r }));

function savingDb(out: Row[]) {
  const tables: Record<string, Row[]> = { studio_clips: rows, studio_builds: out };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let written: Row | null = null;
    const result = () => (written ? { data: [{ id: "b-test", created_at: T, edl_history: [], ...written }], error: null } : { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null });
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

const MODEL_EDL = { segments: [{ clipId: "clip-a", in: 0.4, out: 5.6 }, { clipId: "clip-b", in: 0.5, out: 3.5 }, { clipId: "clip-a", in: 5.6, out: 9.4 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: ["morning"] };
const BREAKDOWN: ReferenceBreakdown = {
  summary: "TEST a person explains a dish to camera, then the plate", hook: "a spoken line", pace: "fast", ending: "the plate",
  beats: [{ start: 0, end: 3, shows: "a person talking", onscreen: "", spoken: "" }, { start: 3, end: 6, shows: "the plate", onscreen: "", spoken: "" }],
  text: { position: "bottom", box: "dark", uppercase: false, size: "m", font: "inter", accent: "#ffffff" }, captions: true, transitions: "hard cuts", textPattern: "per_shot",
};
const PROMPT = "A short video of me explaining our morning dish, then the plate.";
const DNA = { governs: "dna" as const, reason: "TEST the confirmed profile governs" };
type Saved = Row & { edl?: { decision?: { cost?: Record<string, unknown> } } };
const strip = (r: Saved): Row => {
  const edl = r.edl ? { ...r.edl, ...(r.edl.decision ? { decision: { ...r.edl.decision, ...(r.edl.decision.cost ? { cost: { ...r.edl.decision.cost, ms: "(time)" } } : {}) } } : {}) } : r.edl;
  return { ...r, updated_at: "(now)", edl };
};

/** The four cuts, in order: talk only; talk with a kind chosen; started from a Reel the brand holds; an opportunity's cut. */
async function fourCuts() {
  h.create.mockReset();
  h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
  const saved: Row[] = [];
  const scope = `${OWNER}:${WS}`;
  await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: PROMPT, reference: null, knowledge: { patternScope: scope } });
  await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: PROMPT, reference: null, knowledge: { patternScope: scope, personal: DNA, kind: "talking head" } });
  await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: null, reference: { name: "TEST Reel", breakdown: BREAKDOWN, brief: "TEST reference brief" }, knowledge: { patternScope: scope, startedReel: "TESTstart01" } as never });
  await buildOpportunity(savingDb(saved), { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT, knowledge: { patternScope: scope } });
  return JSON.stringify({ params: h.create.mock.calls.map((c) => c[0]), saved: saved.map((r) => strip(r as Saved)) }, null, 2);
}

describe("a live cut's honest inputs, with the decision step off: main's params and saved rows", () => {
  it("editing knowledge on, the decision step off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    delete process.env.CREATIVE_DECISION_ENGINE;
    delete process.env.EDITING_KNOWLEDGE_STAGED;
    const out = await fourCuts();
    expect(out).toContain("# Editing knowledge for this brand");
    expect(out).not.toContain("\"madeBy\": \"decision_step\"");
    await expect(out).toMatchFileSnapshot("./__snapshots__/cutInputs.knowledge-on.step-off.json");
    vi.unstubAllEnvs();
  });

  it("editing knowledge on, staged release on, the decision step off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
    delete process.env.CREATIVE_DECISION_ENGINE;
    const out = await fourCuts();
    expect(out).not.toContain("professional guidance for this cut");
    await expect(out).toMatchFileSnapshot("./__snapshots__/cutInputs.knowledge-on.staged-on.step-off.json");
    vi.unstubAllEnvs();
  });

  // Branch ws-exec (2026-12-08): a cut that knows its destination (a plan post's platform and purpose, given as
  // `knowledge.destination`, a field main does not know and ignores) and whose person typed a caption style and place.
  // The expected file was written by THIS test at main c9a6721a, on branch ws-exec before any of its changes.
  it("a destination and typed look words, editing knowledge and staged release on, the decision step off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
    delete process.env.CREATIVE_DECISION_ENGINE;
    h.create.mockReset();
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
    const saved: Row[] = [];
    const destination = async () => ({ platform: "instagram", objective: "TEST more people in for lunch", from: "plan_post" });
    await buildFromBrief(savingDb(saved), { ownerId: OWNER, wsId: WS, project, acct: ACCT, prompt: "Subtitle style captions at the top, please.", reference: null, knowledge: { patternScope: `${OWNER}:${WS}`, personal: DNA, kind: "talking head", destination } as never });
    const out = JSON.stringify({ params: h.create.mock.calls.map((c) => c[0]), saved: saved.map((r) => strip(r as Saved)) }, null, 2);
    expect(out).not.toContain("\"madeBy\": \"decision_step\"");
    await expect(out).toMatchFileSnapshot("./__snapshots__/cutInputs.destination.step-off.json");
    vi.unstubAllEnvs();
  });

  // Branch ws-auto (2026-12-10): a suggested post's cut with BOTH switches on (the decision step and staged release),
  // the kinds setting off, so no kind of the brand's can fill its format. buildOpportunity now runs the same request,
  // look and zone steps as buildFromBrief; here nothing fills and the brand holds no colour look, so the cut must be
  // main's. The expected file was written by THIS test at main c0499d9c, on branch ws-auto before any of its changes.
  it("a suggested post's cut, the decision step and staged release on, nothing to fill: main's params and saved row", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    delete process.env.EDITING_DNA_KINDS;
    h.create.mockReset();
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
    const saved: Row[] = [];
    // savingDb keeps inserted rows only; a suggested post's cut is upserted, so its row is kept here.
    const db = savingDb(saved) as unknown as { from: (t: string) => Record<string, (r: Row) => unknown> };
    const from = db.from;
    db.from = (t: string) => { const q = from(t); const up = q.upsert; q.upsert = (r: Row) => { saved.push(r); return up(r); }; return q; };
    await buildOpportunity(db as never, { ownerId: OWNER, wsId: WS, project, idx: 0, acct: ACCT, knowledge: { patternScope: `${OWNER}:${WS}` } });
    const out = JSON.stringify({ params: h.create.mock.calls.map((c) => c[0]), saved: saved.map((r) => strip(r as Saved)) }, null, 2);
    expect(saved.length).toBe(1);
    await expect(out).toMatchFileSnapshot("./__snapshots__/cutInputs.opportunity.step-on.json");
    vi.unstubAllEnvs();
  });
});
