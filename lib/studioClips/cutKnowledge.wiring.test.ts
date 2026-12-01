// The editing knowledge wired into the two cut functions (lib/studioClips/server.ts buildFromBrief and
// buildOpportunity), driven end to end: an in-memory database, @/lib/anthropic mocked (no model is called),
// signed URLs stubbed, and retrieval run for real over in-memory TEST libraries (the store is the only part
// replaced). What is checked is what the model was sent and what was saved:
//   - with EDITING_KNOWLEDGE=1 the model call holds the brand's block and the saved cut carries the brand's
//     confirmed preferences in the editor's fields;
//   - the brief's parts (lib/studioClips/briefParts.ts) reach retrieval kept apart: only `prompt` and `chosen` are the
//     person's; SOCIA's fuller version (`expanded`) and its guidance (`guide`) go as SOCIA guidance;
//   - a look the person chose for this cut (a reference video, a ready-made style) is not overridden;
//   - the brand's niche scan scope reaches the pattern loader;
//   - off, the model call and the saved cut are byte-identical to the code before the integration
//     (__snapshots__/cutFunctions.flag-off.json, written by this test against main 43e49e7c's own server.ts,
//     analysis.ts and brief route, put in place with `git show 43e49e7c:<path>`; there `h.got` is empty, as
//     main never calls knowledgeForCut, and that one assertion was relaxed for the run).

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
import { styleLines, templateById } from "./styleTemplates";
import type { ReferenceBreakdown } from "./reference";
import type { BriefParts } from "./briefParts";
import { BLOCK_HEADING } from "@/lib/editingKnowledge/contextBlock";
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
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const text = sentTexts()[0];
    expect(text).toContain(BLOCK_HEADING);
    expect(text).toContain("TEST Brand A clean white typography");
    const edl = saved(tables);
    expect(edl.style).toMatchObject({ textBox: "none", font: "montserrat", captions: { box: false } });
    expect(edl.emphasis).toBeUndefined();
    // Since main 43e49e7c (PR #439) the typed words no longer switch the cut's graphics, so it starts from the clean
    // default, which already has Brand A's font, text background and box-less captions; the note names only what
    // changed (the field-by-field changes are in lib/editingKnowledge/aiEditor.test.ts).
    expect(edl.notes.at(-1)).toBe("SOCIA used the editing choices confirmed for this brand: no key words highlighted.");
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

  it("finding 1: SOCIA's style lines (the guide) are never the person's words", async () => {
    const lines = styleLines(SHEET, { name: "The style SOCIA read from this account's videos", hasDirection: false });
    expect(lines).toContain("TEST sheet note");
    const { client } = fakeDb();
    // As the brief route sends it for a style SOCIA read from the account's videos: the lines are its guide.
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, guide: lines, reference: null, knowledge: { patternScope: SCOPE } });
    expect(h.seen[0].brief).toEqual({ prompt: TYPED, expanded: null, chosen: null, guide: lines.trim() });
    const pkg = h.got[0]!.pkg;
    const asked = pkg.parts.customer_instructions;
    expect(asked.map((i) => i.kind)).toEqual(["customer_instruction"]);
    expect(asked.some((i) => i.text.includes("TEST sheet note"))).toBe(false);
    expect(pkg.parts.socia_guidance.some((i) => i.kind === "internal_guidance" && i.text.includes("TEST sheet note"))).toBe(true);
  });

  it("the brief's four parts: only prompt and chosen reach retrieval as the person's; expanded and guide only as SOCIA guidance", async () => {
    const parts: BriefParts = {
      prompt: "TEST-PROMPT-WORDS explain the morning dish",
      expanded: "TEST-EXPANDED-ZEBRA a fuller version SOCIA wrote",
      chosen: "TEST-CHOSEN-SETTING pace quick",
      guide: "TEST-GUIDE-OKAPI show the making in the order it happens",
    };
    const { client } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, ...parts, reference: null, knowledge: { patternScope: SCOPE } });
    const pkg = h.got[0]!.pkg;
    const asked = pkg.parts.customer_instructions.map((i) => i.text).join("\n");
    // The person's words and their choices, and nothing of SOCIA's.
    expect(pkg.parts.customer_instructions.map((i) => i.text)).toEqual([expect.stringMatching(/^The person's own words: .*TEST-PROMPT-WORDS/), expect.stringMatching(/^Settings the person chose for this video: .*TEST-CHOSEN-SETTING/)]);
    expect(asked).not.toMatch(/TEST-EXPANDED-ZEBRA|TEST-GUIDE-OKAPI/);
    // SOCIA's fuller version and its guide are there, each as SOCIA guidance, the fuller version labelled as such.
    const guidance = pkg.parts.socia_guidance.filter((i) => i.kind === "internal_guidance");
    expect(guidance.find((i) => i.text.includes("TEST-EXPANDED-ZEBRA"))?.text).toMatch(/^SOCIA's fuller version of the person's words/);
    expect(guidance.find((i) => i.text.includes("TEST-GUIDE-OKAPI"))?.text).toMatch(/^SOCIA's own guidance/);
    // Nowhere else in the package: every item that holds them is SOCIA guidance.
    const holders = Object.entries(pkg.parts).flatMap(([part, items]) => (items as { text: string }[]).filter((i) => /TEST-EXPANDED-ZEBRA|TEST-GUIDE-OKAPI/.test(i.text)).map(() => part));
    expect(holders).toEqual(["socia_guidance", "socia_guidance"]);
  });

  it("finding 2: a reference video's look is kept; the brand's preferences are not applied over it", async () => {
    const breakdown: ReferenceBreakdown = {
      summary: "TEST reference", hook: "a spoken line", pace: "quick", ending: "the plate", beats: [],
      text: { position: "top", box: "dark", uppercase: true, size: "l", font: "bebas", accent: "#ff3366" }, captions: false, transitions: "hard cuts", textPattern: "per_shot",
    };
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: { name: "TEST.mp4", breakdown, brief: "TEST reference brief" }, knowledge: { patternScope: SCOPE } });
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
    const { client, tables } = fakeDb();
    // As the brief route sends it: a style the person picked goes with the settings they chose.
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, chosen: lines, reference: null, knowledge: { lookChosen: true, patternScope: SCOPE } });
    const edl = saved(tables);
    // Since main 43e49e7c (PR #439) a style's lines no longer change the cut's graphics (only the control or a chosen
    // style preset does), so this cut has the clean default, which shares Brand A's font and text background. What
    // shows the preferences were not applied: the cut is the one made with the switch off, key words included
    // (Brand A says none).
    expect(edl.emphasis?.length).toBeGreaterThan(0);
    expect(edl.notes.join(" ")).not.toContain("confirmed for this brand");
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const off = fakeDb();
    await buildFromBrief(off.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, chosen: lines, reference: null, knowledge: { lookChosen: true, patternScope: SCOPE } });
    const plain = saved(off.tables);
    expect({ style: edl.style, theme: edl.theme, emphasis: edl.emphasis, notes: edl.notes }).toEqual({ style: plain.style, theme: plain.theme, emphasis: plain.emphasis, notes: plain.notes });
    expect(h.seen[0].brief).toMatchObject({ prompt: TYPED, guide: null, chosen: expect.stringContaining(`${template.label} style`) });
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
    // Off is the variable left unset, as on a server that never set it.
    delete process.env.EDITING_KNOWLEDGE;
    expect("EDITING_KNOWLEDGE" in process.env).toBe(false);
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    expect(h.got).toEqual([null, null]);
    const strip = (r: Row) => ({ ...r, updated_at: "(now)" });
    const out = { params: h.create.mock.calls.map((c) => c[0]), saved: [...a.tables.studio_builds, ...b.tables.studio_builds].map(strip) };
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot("./__snapshots__/cutFunctions.flag-off.json");
  });
});
