// The editing knowledge wired into the two cut functions (lib/studioClips/server.ts buildFromBrief and
// buildOpportunity), driven end to end: an in-memory database, @/lib/anthropic mocked (no model is called),
// signed URLs stubbed, and retrieval run for real over in-memory TEST libraries (the store is the only part
// replaced). What is checked is what the model was sent and what was saved:
//   - with EDITING_KNOWLEDGE=1 the model call holds the brand's block and the saved cut carries the brand's
//     confirmed preferences in the editor's fields;
//   - only what the person typed reaches retrieval as their words; SOCIA's style lines go as its guidance;
//   - a look the person chose for this cut (a reference video, a ready-made style) is not overridden;
//   - the brand's niche scan scope reaches the pattern loader;
//   - off, the model call and the saved cut are byte-identical to the code before the integration
//     (__snapshots__/cutFunctions.flag-off.json, written by this test against origin/editing-knowledge-3).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CutKnowledgeArgs, CutKnowledge } from "@/lib/editingKnowledge/cut";
import type { RetrievalDeps } from "@/lib/editingKnowledge/retrieve";

const h = vi.hoisted(() => ({
  create: vi.fn(),
  deps: null as RetrievalDeps | null,
  seen: [] as CutKnowledgeArgs[],
  got: [] as (CutKnowledge | null)[],
}));

vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("./storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));
// The real knowledgeForCut (switch, request, retrieval, block, time limit) over in-memory libraries instead of the store.
vi.mock("@/lib/editingKnowledge/cut", async (orig) => {
  const real = await orig<typeof import("@/lib/editingKnowledge/cut")>();
  return {
    ...real,
    knowledgeForCut: async (a: CutKnowledgeArgs, _d?: unknown, o?: { timeoutMs?: number }) => {
      h.seen.push(a);
      const deps = h.deps ? { ...h.deps, loadPatterns: () => { patternScopes.push(a.patternScope ?? null); return h.deps!.loadPatterns(); } } : null;
      const k = await real.knowledgeForCut(a, deps, o);
      h.got.push(k);
      return k;
    },
  };
});
const patternScopes: (string | null)[] = [];

import { buildFromBrief, buildOpportunity, type ProjectRow } from "./server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import { styleLines, withStyle, templateById } from "./styleTemplates";
import { PROMPT_MAX, type ReferenceBreakdown } from "./reference";
import { BLOCK_HEADING } from "@/lib/editingKnowledge/contextBlock";
import { briefKnowledgeParts } from "@/lib/editingKnowledge/cut";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { AccountContext } from "./analysis";
import type { Edl } from "./types";

type Row = Record<string, unknown>;
const OWNER = "u-test";
const SCOPE = `${OWNER}:${WS_A}`;

// TEST Brand A: no text box, captions without a box, Montserrat, no key words marked.
const BRAND_A = [
  pref(WS_A, { ...stated, category: "typography", name: "TEST Brand A clean white typography", value: { typography: { background: { kind: "none" }, font: { category: "sans", weight: 500, match: "exact", supportedFontId: "montserrat" } } } }),
  pref(WS_A, { ...stated, category: "captions", name: "TEST Brand A transparent captions", value: { captions: { background: { kind: "none" }, highlight: { mode: "none" } } } }),
];

const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: null, playbook: null, audio: "TEST sound line" };
const T = "2026-11-29T00:00:00.000Z";
const project: ProjectRow = {
  id: "p-test", user_id: OWNER, workspace_id: WS_A, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null,
  yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T,
};
const clipRow = (i: number): Row => {
  const c = FIXTURE_CLIPS[i];
  return {
    id: c.id, project_id: project.id, user_id: OWNER, workspace_id: WS_A, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1,
    duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null,
    transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T,
  };
};

/** Enough of the query builder for the cut functions: selects filter, inserts and upserts are kept. */
function fakeDb() {
  const tables: Record<string, Row[]> = { studio_clips: [clipRow(0), clipRow(1)], studio_builds: [] };
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let written: Row | null = null;
    const result = () => {
      if (written) return { data: [{ id: "b-test", created_at: T, edl_history: [], ...written }], error: null };
      return { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (r: Row) => { written = r; (tables[table] ??= []).push(r); return q; },
      upsert: (r: Row) => { written = r; (tables[table] ??= []).push(r); return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
      lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
      gte: (c: string, v: number) => { filters.push((r) => (r[c] as number) >= v); return q; },
      order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
      single: async () => ({ data: result().data[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
    };
    return q;
  };
  return { client: { from } as never, tables };
}

/** The model's cut: both clips, an opening line, one key word. */
const MODEL_EDL = {
  segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4.5 }, { clipId: "clip-a", in: 4.6, out: 7.8 }],
  text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: ["morning"],
};

const sentTexts = (): string[] => h.create.mock.calls.map((c) => (c[0] as { messages: { content: { type: string; text?: string }[] }[] }).messages[0].content[0].text!);
const saved = (tables: Record<string, Row[]>): Edl => tables.studio_builds.at(-1)!.edl as Edl;

const TYPED = "A short video of me explaining our morning dish, then the plate.";
const SHEET = { direction: { pace: "calm" }, notes: ["TEST sheet note: slow push-ins and small clean words."], cutPauses: false };

beforeEach(() => {
  h.create.mockReset();
  h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
  h.deps = deps({ prefs: BRAND_A });
  h.seen.length = 0; h.got.length = 0; patternScopes.length = 0;
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the cut functions with EDITING_KNOWLEDGE=1", () => {
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("buildFromBrief: the model is sent the brand's block, and the saved cut has the brand's confirmed look", async () => {
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { typed: TYPED, patternScope: SCOPE } });
    const text = sentTexts()[0];
    expect(text).toContain(BLOCK_HEADING);
    expect(text).toContain("TEST Brand A clean white typography");
    const edl = saved(tables);
    expect(edl.style).toMatchObject({ textBox: "none", font: "montserrat", captions: { box: false } });
    expect(edl.emphasis).toBeUndefined();
    expect(edl.notes.at(-1)).toBe("SOCIA used the editing choices confirmed for this brand: font Montserrat (CapCut Classic); text background Clean shadow; captions without a box; no key words highlighted.");
    // The brand's niche scan scope reached the pattern loader; the industry is the niche.
    expect(patternScopes).toEqual([SCOPE]);
    expect(h.seen[0]).toMatchObject({ wsId: WS_A, industry: "TEST cafe", patternScope: SCOPE, projectId: project.id });
  });

  it("buildOpportunity: the same, with no words of the person's (the post is SOCIA's suggestion)", async () => {
    const { client, tables } = fakeDb();
    await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    const text = sentTexts()[0];
    expect(text).toContain(BLOCK_HEADING);
    expect(text).toContain("TEST Brand A transparent captions");
    expect(saved(tables).style).toMatchObject({ textBox: "none", font: "montserrat", captions: { box: false } });
    expect(h.seen[0].brief).toBeNull();
    expect(patternScopes).toEqual([SCOPE]);
  });

  it("finding 1: SOCIA's style lines appended to the prompt are never the person's words", async () => {
    const lines = styleLines(SHEET, { name: "Follow this account's style", hasDirection: false });
    const styled = withStyle(TYPED, lines, PROMPT_MAX)!;
    expect(styled).toContain("TEST sheet note");
    const { client } = fakeDb();
    // As the brief route sends it for a style SOCIA read from the account's videos.
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: styled, reference: null, knowledge: { ...briefKnowledgeParts({ typed: TYPED, styled, styleChosen: false }), patternScope: SCOPE } });
    expect(h.seen[0].brief).toEqual({ prompt: TYPED, chosen: null, guide: lines.trim() });
    const pkg = h.got[0]!.pkg;
    const asked = pkg.parts.customer_instructions;
    expect(asked.map((i) => i.kind)).toEqual(["customer_instruction"]);
    expect(asked.some((i) => i.text.includes("TEST sheet note"))).toBe(false);
    expect(pkg.parts.socia_guidance.some((i) => i.kind === "internal_guidance" && i.text.includes("TEST sheet note"))).toBe(true);
    // The model's brief is unchanged by this: it still holds the whole text, as before.
    expect(sentTexts()[0]).toContain(styled);
  });

  it("finding 1: a caller that cannot tell who wrote the prompt sends none of it as the person's words", async () => {
    const { client } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: `${TYPED}\n\nTEST style line from SOCIA`, reference: null });
    expect(h.seen[0].brief).toEqual({ prompt: null, chosen: null, guide: `${TYPED}\n\nTEST style line from SOCIA` });
    expect(h.got[0]!.pkg.parts.customer_instructions).toEqual([]);
  });

  it("finding 2: a reference video's look is kept; the brand's preferences are not applied over it", async () => {
    const breakdown: ReferenceBreakdown = {
      summary: "TEST reference", hook: "a spoken line", pace: "quick", ending: "the plate", beats: [],
      text: { position: "top", box: "dark", uppercase: true, size: "l", font: "bebas", accent: "#ff3366" }, captions: false, transitions: "hard cuts", textPattern: "per_shot",
    };
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: { name: "TEST.mp4", breakdown, brief: "TEST reference brief" }, knowledge: { typed: TYPED, patternScope: SCOPE } });
    const edl = saved(tables);
    expect(edl.style).toMatchObject({ font: "bebas", textBox: "dark", captions: { box: true, position: "top" } });
    expect(edl.notes.join(" ")).not.toContain("confirmed for this brand");
    // The model still reads the brand's knowledge, and the package records the person's choice to follow the reference.
    expect(sentTexts()[0]).toContain(BLOCK_HEADING);
    expect(h.seen[0].brief?.chosen).toMatch(/Follow the reference video they added/);
    expect(h.got[0]!.pkg.parts.customer_instructions.some((i) => /Settings the person chose.*reference video/.test(i.text))).toBe(true);
  });

  it("finding 2: a ready-made style the person picked is kept; its lines go as their choice", async () => {
    const template = templateById("fast")!;
    const lines = styleLines(template, { name: `${template.label} style`, hasDirection: false });
    const styled = withStyle(TYPED, lines, PROMPT_MAX)!;
    const { client, tables } = fakeDb();
    const parts = briefKnowledgeParts({ typed: TYPED, styled, styleChosen: true, styleName: `The ready-made style "${template.label}"` });
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: styled, reference: null, knowledge: { ...parts, lookChosen: true, patternScope: SCOPE } });
    const edl = saved(tables);
    expect(edl.style?.textBox).not.toBe("none");
    expect(edl.style?.font).not.toBe("montserrat");
    expect(edl.notes.join(" ")).not.toContain("confirmed for this brand");
    expect(h.seen[0].brief).toMatchObject({ prompt: TYPED, guide: null, chosen: expect.stringContaining('The ready-made style "Fast and punchy"') });
  });

  it("finding 5: retrieval slower than the limit gives no block; the cut is made as with the switch off", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.deps = { ...deps({ prefs: BRAND_A }), loadPreferences: () => new Promise(() => undefined) };
    const { client } = fakeDb();
    // The real limit (1.5 s), with the clock run forward instead of waited for.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const done = buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      await vi.advanceTimersByTimeAsync(1500);
      await done;
    } finally { vi.useRealTimers(); }
    expect(h.got).toEqual([null]);
    expect(sentTexts()[0]).not.toContain(BLOCK_HEADING);
    expect(log.mock.calls.map((c) => c.join(" ")).join("\n")).toMatch(/longer than 1500 ms/);
  });
});

describe("the cut functions with EDITING_KNOWLEDGE off", () => {
  it("send the model and save exactly what the code before the integration did", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "0");
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { typed: TYPED, patternScope: SCOPE } });
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    expect(h.got).toEqual([null, null]);
    const strip = (r: Row) => ({ ...r, updated_at: "(now)" });
    const out = { params: h.create.mock.calls.map((c) => c[0]), saved: [...a.tables.studio_builds, ...b.tables.studio_builds].map(strip) };
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot("./__snapshots__/cutFunctions.flag-off.json");
  });
});
