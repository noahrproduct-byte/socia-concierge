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

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CutKnowledgeArgs, CutKnowledge } from "@/lib/editingKnowledge/cut";
import type { RetrievalDeps } from "@/lib/editingKnowledge/retrieve";

const h = vi.hoisted(() => ({
  create: vi.fn(),
  deps: null as RetrievalDeps | null,
  seen: [] as CutKnowledgeArgs[],
  got: [] as (CutKnowledge | null)[],
  rollout: null as unknown,
  personal: null as null | { governs: "legacy" | "dna"; reason: string },
  asked: [] as unknown[][],
  tamper: null as null | ((k: CutKnowledge) => void),
  recordThrows: false,
  decideThrows: false,
  executeThrows: false,
  planThrows: false,
  planChecksThrow: false,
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
      // The account list (lib/editingKnowledge/flag.ts): unless a test sets h.rollout, the cut's owner owns the brand and is listed.
      const { rolloutClient } = await import("@/lib/editingKnowledge/testFixtures");
      const k = await real.knowledgeForCut(a, deps, { ...o, svc: h.rollout ?? rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) });
      if (k && h.tamper) h.tamper(k);
      h.got.push(k);
      return k;
    },
    // The decision step's account check, over the same in-memory account list as above (h.rollout, else the owner listed).
    decisionStepFor: async (a: { ownerId: string; wsId: string | null }) => {
      const { rolloutClient } = await import("@/lib/editingKnowledge/testFixtures");
      return real.decisionStepFor(a, { svc: h.rollout ?? rolloutClient({ listed: [a.ownerId], brands: a.wsId ? { [a.wsId]: a.ownerId } : {} }) });
    },
  };
});
const patternScopes: (string | null)[] = [];
// Which style system governs a cut (lib/editingDna/cutAuthority.ts): the real answer (the existing behaviour here, as
// this test has no server access), unless a test sets h.personal. Every ask is kept.
vi.mock("@/lib/editingDna/cutAuthority", async (orig) => {
  const real = await orig<typeof import("@/lib/editingDna/cutAuthority")>();
  return { ...real, personalStyleFor: async (...a: Parameters<typeof real.personalStyleFor>) => { h.asked.push(a); return h.personal ?? real.personalStyleFor(...a); } };
});

// The record's builders, made to throw on demand (a record must never cost a customer their cut).
vi.mock("@/lib/creativeDecision/record", async (orig) => {
  const real = await orig<typeof import("@/lib/creativeDecision/record")>();
  return { ...real, decisionRecordFrom: (...a: Parameters<typeof real.decisionRecordFrom>) => { if (h.recordThrows) throw new Error("TEST record builder threw"); return real.decisionRecordFrom(...a); } };
});

// The decision step's two calls, made to throw on demand (the cut must fall back to the switch-off path, never be lost).
vi.mock("@/lib/creativeDecision/decide", async (orig) => {
  const real = await orig<typeof import("@/lib/creativeDecision/decide")>();
  return {
    ...real,
    decideCut: (...a: Parameters<typeof real.decideCut>) => { if (h.decideThrows) throw new Error("TEST decideCut threw"); return real.decideCut(...a); },
    executeDecided: (...a: Parameters<typeof real.executeDecided>) => { if (h.executeThrows) throw new Error("TEST executeDecided threw"); return real.executeDecided(...a); },
  };
});

// The technique plan's two steps, made to throw on demand (a plan must never cost or change a customer's cut).
vi.mock("@/lib/creativeDecision/plan", async (orig) => {
  const real = await orig<typeof import("@/lib/creativeDecision/plan")>();
  return {
    ...real,
    planTechniques: (...a: Parameters<typeof real.planTechniques>) => { if (h.planThrows) throw new Error("TEST planTechniques threw"); return real.planTechniques(...a); },
    planAfterCut: (...a: Parameters<typeof real.planAfterCut>) => { if (h.planChecksThrow) throw new Error("TEST planAfterCut threw"); return real.planAfterCut(...a); },
  };
});

import { buildFromBrief, buildOpportunity, regenerateBuild, wholeFromBrief, type ProjectRow } from "./server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";
import { styleLines, templateById } from "./styleTemplates";
import type { ReferenceBreakdown } from "./reference";
import type { BriefParts } from "./briefParts";
import { BLOCK_HEADING, INTRO, INTRO_NO_KEY_WORDS, KEY_WORDS_LINE, contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { CUT_LIMITS } from "@/lib/editingKnowledge/cut";
import { everyItem as everyItemOf } from "@/lib/editingKnowledge/budgetChecks";
import { P1, WS_A, WS_B, brandAPrefs, brandBPrefs, deps, pref, rolloutClient as rolloutFixture, stated } from "@/lib/editingKnowledge/testFixtures";
import { DEFAULT_STYLE, captionEdgeDrawn } from "./style";
import { HELD_UNTIL_CONFIRMED } from "@/lib/editingDna/cutAuthority";
import { DECISION_SOURCE } from "@/lib/editingDna/decisions";
import type { AccountContext } from "./analysis";
import type { Edl } from "./types";
import type { VoiceoverAsk } from "./types";
import { edlDurationSec } from "./edl";
import { revalidateEdl } from "./edl";
import { saveBuildEdl } from "./server";
import { readDecision } from "@/lib/creativeDecision/record";
import { isLengthNote, lengthAimOf, lengthNote } from "@/lib/editingKnowledge/lengthAim";

// These tests pin the model calls a cut made before the director's check (lib/studioClips/storyCheck.ts); its own tests are in editQuality.test.ts.
process.env.STUDIO_STORY_CHECK = "0";
process.env.STUDIO_REQUEST_CHECK = "0";

type Row = Record<string, unknown>;
const OWNER = "u-test";
const SCOPE = `${OWNER}:${WS_A}`;

// TEST Brand A and TEST Brand B (lib/editingKnowledge/testFixtures.ts): each differs from the clean default for a new
// cut (DEFAULT_STYLE) and from the other in every value personalised. A: Playfair on a light box, Subtitle captions at
// the top on a box, no key words. B: Anton on a dark box, Highlight captions in the middle, key words in #ff3366.
const BRAND_A = brandAPrefs();
const BRAND_B = brandBPrefs();

const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: null, playbook: null, audio: "TEST sound line" };
const T = "2026-11-29T00:00:00.000Z";
const project: ProjectRow = {
  id: "p-test", user_id: OWNER, workspace_id: WS_A, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null,
  yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T,
};
const clipRow = (i: number, p: ProjectRow = project): Row => {
  const c = FIXTURE_CLIPS[i];
  return {
    id: c.id, project_id: p.id, user_id: p.user_id, workspace_id: p.workspace_id, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1,
    duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null,
    transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T,
  };
};

/** Enough of the query builder for the cut functions: selects filter, inserts and upserts are kept. */
function fakeDb(p: ProjectRow = project) {
  const tables: Record<string, Row[]> = { studio_clips: [clipRow(0, p), clipRow(1, p)], studio_builds: [] };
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
  h.tamper = null; h.recordThrows = false; h.decideThrows = false; h.executeThrows = false; h.planThrows = false; h.planChecksThrow = false;
  h.create.mockReset();
  h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
  h.deps = deps({ prefs: BRAND_A });
  h.seen.length = 0; h.got.length = 0; patternScopes.length = 0; h.rollout = null; h.personal = null; h.asked.length = 0;
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the cut functions with EDITING_KNOWLEDGE=1", () => {
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("buildFromBrief: the model is sent the brand's block, and the saved cut has the brand's confirmed look", async () => {
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const text = sentTexts()[0];
    expect(text).toContain(BLOCK_HEADING);
    expect(text).toContain("TEST Brand A serif lines on a light box");
    const edl = saved(tables);
    expect(edl.style).toMatchObject({ textBox: "light", font: "playfair", captions: { box: true, preset: "subtitle", position: "top" } });
    // The cut starts from the clean default (main 43e49e7c, PR #439); every one of Brand A's values differs from it, so
    // the note names each change.
    // The person typed words for this video, so Brand A's "no key words" was stated to the model, not applied: the
    // model's key word stays and the note does not claim otherwise.
    expect(h.got[0]!.keyWords).toBe("stated");
    expect(text).toContain(KEY_WORDS_LINE);
    expect(edl.emphasis).toContain("morning");
    expect(edl.notes.at(-1)).toBe("SOCIA used the editing choices confirmed for this brand: font Playfair Display; text background Light box; caption style Subtitle; captions at the top; captions on a box.");
    // The brand's niche scan scope reached the pattern loader; the industry is the niche.
    expect(patternScopes).toEqual([SCOPE]);
    expect(h.seen[0]).toMatchObject({ wsId: WS_A, industry: "TEST cafe", patternScope: SCOPE, projectId: project.id });
  });

  it("buildOpportunity: the same, with no words of the person's (the post is SOCIA's suggestion)", async () => {
    const { client, tables } = fakeDb();
    await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    const text = sentTexts()[0];
    expect(text).toContain(BLOCK_HEADING);
    expect(text).toContain("TEST Brand A calm boxed captions at the top");
    expect(saved(tables).style).toMatchObject({ textBox: "light", font: "playfair", captions: { box: true, preset: "subtitle", position: "top" } });
    // Brand A turned key words off and nobody typed anything here: the editor removes the model's key word.
    expect(h.got[0]!.keyWords).toBe("enforced");
    expect(text).not.toContain(KEY_WORDS_LINE);
    expect(saved(tables).emphasis).toBeUndefined();
    expect(h.seen[0].brief).toBeNull();
    expect(patternScopes).toEqual([SCOPE]);
  });

  describe("which style system governs the personal side of the cut (Phase 3)", () => {
    const MINE = () => pref(WS_A, { ...stated, source: DECISION_SOURCE.added, category: "transitions", name: "TEST made in My Editing Style: cuts only", value: { transitions: { preferred: ["cut"], frequency: "minimal" } } });
    const FONT = () => pref(WS_A, { ...stated, source: DECISION_SOURCE.added, category: "typography", name: "TEST made in My Editing Style: Anton", value: { typography: { font: { category: "display", weight: 400, match: "exact", supportedFontId: "anton" } } } });
    const DNA = { governs: "dna" as const, reason: "The customer confirmed this brand's editing profile." };
    const heldBack = (k: CutKnowledge | null) => k!.pkg.filtered.counts.filter((c) => c.inventory === "D62");

    it("the existing behaviour, on both build paths: what was made in My Editing Style is not sent to the model and sets nothing, and the cut's record says it was held back", async () => {
      h.deps = deps({ prefs: [MINE(), FONT()] });
      const a = fakeDb();
      await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
      const b = fakeDb();
      await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      expect(h.seen.map((x) => x.holdBack)).toEqual([HELD_UNTIL_CONFIRMED, HELD_UNTIL_CONFIRMED]);
      for (const text of sentTexts()) expect(text).not.toContain("My Editing Style");
      for (const k of h.got) expect(k ? heldBack(k) : [{ count: 2 }]).toMatchObject([{ count: 2 }]);
      for (const t of [a.tables, b.tables]) expect(saved(t).style!.font).toBe(DEFAULT_STYLE.font);
      // Decided once for each cut, for the cut's own owner and brand.
      expect(h.asked.map((x) => x[1])).toEqual([{ ownerId: OWNER, wsId: WS_A }, { ownerId: OWNER, wsId: WS_A }]);
    });

    it("the confirmed profile governs, on both build paths: the same preferences are sent to the model and the confirmed font is set", async () => {
      h.deps = deps({ prefs: [MINE(), FONT()] });
      h.personal = DNA;
      const a = fakeDb();
      await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
      const b = fakeDb();
      await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      expect(h.seen.map((x) => x.holdBack)).toEqual([null, null]);
      for (const text of sentTexts()) expect(text).toContain("TEST made in My Editing Style: cuts only");
      for (const k of h.got) expect(heldBack(k)).toEqual([]);
      for (const t of [a.tables, b.tables]) expect(saved(t).style!.font).toBe("anton");
    });

    it("the route's one decision is the build's: handed in, it is not asked again", async () => {
      h.deps = deps({ prefs: [MINE()] });
      const { client } = fakeDb();
      await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE, personal: DNA } });
      expect(h.asked).toEqual([]);
      expect(h.seen[0].holdBack).toBeNull();
      expect(sentTexts()[0]).toContain("TEST made in My Editing Style: cuts only");
    });

    it("a brand with nothing from My Editing Style gets the same cut under either: the same text to the model and the same saved cut", async () => {
      const run = async (personal: typeof DNA | null) => {
        h.create.mockClear(); h.personal = personal;
        const { client, tables } = fakeDb();
        await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
        return { text: sentTexts()[0], edl: saved(tables) };
      };
      const [legacy, dna] = [await run(null), await run(DNA)];
      expect(dna.text).toBe(legacy.text);
      expect({ ...dna.edl, id: undefined }).toEqual({ ...legacy.edl, id: undefined });
    });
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
    // style preset does), so this cut has the clean default. What shows the preferences were not applied: the cut is
    // the one made with the switch off, key words included (Brand A says none), none of Brand A's values set.
    expect(edl.emphasis?.length).toBeGreaterThan(0);
    expect(edl.style).toMatchObject({ font: DEFAULT_STYLE.font, textBox: DEFAULT_STYLE.textBox, captions: { preset: DEFAULT_STYLE.captions.preset, position: DEFAULT_STYLE.captions.position, box: false } });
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

describe("a cut that names a kind of video (slice \"kinds\", step 3)", () => {
  // A key and name that appear nowhere else, so finding one in what the model was sent can only be a leak.
  const KEY = "zqkindrecipes";
  const DNA = { governs: "dna" as const, reason: "The customer confirmed this brand's editing profile." };
  // The brand's font for every video, and, for the kind, another one at the same rank (made in My Editing Style).
  const brandFont = () => pref(WS_A, { ...stated, source: DECISION_SOURCE.confirmed, category: "typography", name: "TEST brand font Anton", value: { typography: { font: { category: "display", weight: 400, match: "exact", supportedFontId: "anton" } } } }, { updatedAt: "2026-12-02T00:00:00.000Z" });
  const kindFont = () => pref(WS_A, { ...stated, source: DECISION_SOURCE.confirmed, category: "typography", name: "TEST kind font Playfair", value: { typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } }, formats: [`kind:${KEY}`] } as never, { updatedAt: "2026-12-01T00:00:00.000Z" });
  const brief = async (kind: string | null, personal: typeof DNA | null) => {
    h.create.mockClear(); h.seen.length = 0; h.got.length = 0; h.personal = personal;
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE, ...(kind !== null ? { kind } : {}) } });
    return { text: sentTexts()[0], edl: saved(tables), seen: h.seen[0], k: h.got[0] };
  };

  it("with EDITING_KNOWLEDGE off, a kind handed to the build changes nothing: the model call and the saved cut are the base commit's", async () => {
    delete process.env.EDITING_KNOWLEDGE;
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE, kind: KEY } });
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    expect(h.got).toEqual([null, null]);
    const strip = (r: Row) => ({ ...r, updated_at: "(now)" });
    const out = { params: h.create.mock.calls.map((c) => c[0]), saved: [...a.tables.studio_builds, ...b.tables.studio_builds].map(strip) };
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot("./__snapshots__/cutFunctions.flag-off.json");
  });

  describe("with EDITING_KNOWLEDGE=1", () => {
    beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); h.deps = deps({ prefs: [brandFont(), kindFont()] }); });

    it("the confirmed profile governs: the kind reaches retrieval and is kept on the cut's brief; its preference wins its path on this cut, said as this cut's kind; the kind is never in what the model is sent", async () => {
      const r = await brief(KEY, DNA);
      expect(r.seen.kind).toBe(KEY);
      expect(r.edl.brief?.kind).toBe(KEY);
      expect(r.edl.style!.font).toBe("playfair");
      const d = r.k!.pkg.decisions.find((x) => x.path === "typography.font")!;
      expect(d.rule).toContain("At the same priority the entry for this cut's kind of video comes first, then the newer one.");
      // The block shortens a preference's name to a fixed length (contextBlock.ts), here inside the scope's words.
      expect(r.text).toContain("TEST kind font Playfair (for this cut's kind of");
      expect(r.text).not.toContain(KEY);
      expect(JSON.stringify(r.k!.pkg)).not.toContain(KEY);
      for (const c of h.create.mock.calls) expect(JSON.stringify(c[0])).not.toContain(KEY);
    });

    it("the same brand naming no kind: exactly the cut it had before kinds existed (the brand's font, the format's words, no kind on the brief)", async () => {
      const none = await brief(null, DNA);
      expect("kind" in none.seen).toBe(false);
      expect(none.edl.brief && "kind" in none.edl.brief).toBe(false);
      expect(none.edl.style!.font).toBe("anton");
      // Byte for byte what the brand gives without its kind's preference at all, to the model and in the saved cut.
      h.deps = deps({ prefs: [brandFont()] });
      const without = await brief(null, DNA);
      expect(none.text).toBe(without.text);
      // The decision record is the one difference, and a true one: the kind's preference was read here and lost the
      // font to the brand's, which the record keeps as a loser; there it was never read. The winner is the same value at the same rank (its entry id is the fixture's own).
      expect({ ...none.edl, id: undefined, decision: undefined }).toEqual({ ...without.edl, id: undefined, decision: undefined });
      const font = (e: Edl) => e.decision!.properties.find((p) => p.path === "typography.font")!;
      const sum = (e: Edl) => { const f = font(e); return [f.value, f.source?.rank, f.source?.provenance.source, f.execution]; };
      expect(sum(none.edl)).toEqual(sum(without.edl));
    });

    it("another kind: the kind is kept on the brief, its own preference is not read, the cut is the brand's", async () => {
      const other = await brief("zqkindvlogs", DNA);
      expect(other.edl.style!.font).toBe("anton");
      expect(other.k!.pkg.filtered.items.some((i) => i.inventory === "D66")).toBe(true);
      expect(other.text).not.toContain("TEST kind font Playfair");
    });

    it("under the existing behaviour a kind handed to the build is dropped: not passed to retrieval, not kept on the brief", async () => {
      const legacy = await brief(KEY, null);
      expect("kind" in legacy.seen).toBe(false);
      expect(legacy.edl.brief && "kind" in legacy.edl.brief).toBe(false);
      const plain = await brief(null, null);
      expect(legacy.text).toBe(plain.text);
      expect({ ...legacy.edl, id: undefined }).toEqual({ ...plain.edl, id: undefined });
    });

    it("a malformed key handed to the build is dropped", async () => {
      for (const bad of ["ZQKindRecipes", " zqkindrecipes", "x".repeat(161), ""]) {
        const r = await brief(bad, DNA);
        expect([bad, "kind" in r.seen, r.edl.brief && "kind" in r.edl.brief]).toEqual([bad, false, false]);
      }
    });

    it("a suggested post names no kind", async () => {
      h.personal = DNA;
      const { client, tables } = fakeDb();
      await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      expect("kind" in h.seen[0]).toBe(false);
      expect(saved(tables).style!.font).toBe("anton");
    });
  });
});

describe("the cut functions with EDITING_KNOWLEDGE=1 for an account that is not on the list (lib/editingKnowledge/flag.ts)", () => {
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("send the model and save exactly what they do with the switch off, while another account is listed", async () => {
    // OWNER owns WS_A and is not listed; someone else is.
    h.rollout = rolloutFixture({ listed: ["u-someone-else"], brands: { [WS_A]: OWNER } });
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    expect(h.got).toEqual([null, null]);
    expect(patternScopes).toEqual([]);
    const strip = (r: Row) => ({ ...r, updated_at: "(now)" });
    const out = { params: h.create.mock.calls.map((c) => c[0]), saved: [...a.tables.studio_builds, ...b.tables.studio_builds].map(strip) };
    await expect(JSON.stringify(out, null, 2)).toMatchFileSnapshot("./__snapshots__/cutFunctions.flag-off.json");
  });

  it("a listed account's id given for a brand it does not own reads nothing", async () => {
    h.rollout = rolloutFixture({ listed: [OWNER], brands: { [WS_A]: "u-someone-else" } });
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    expect(h.got).toEqual([null]);
    expect(sentTexts()[0]).not.toContain(BLOCK_HEADING);
  });
});

// ===========================================================================
// Personalisation (Noah, 2026-12-01): "ensure the two test brands have deliberately different, supported editing
// preferences that cannot both be satisfied by the system defaults." Each of his six points has its own test, named
// after it. The real build paths (buildOpportunity, buildFromBrief) with the stand-in model client: the same clips,
// the same model answer and, for buildFromBrief, the same four brief parts for both brands.
//
// What test "4." shows is only that with the switch unset both cuts are identical to each other and to the default.
// That these tests notice when personalisation is broken was checked by hand, not by a test: each change below was made
// in lib/studioClips/server.ts, this file run, and the change undone.
//   By the author on 2026-12-01, against this file as it is now (18 tests):
//   - the `personalized(...)` call removed in both build paths (`const mine = themed`): 10 red;
//   - the line that removes key words a brand turned off (`if (mine !== themed && !mine.emphasis) delete
//     edl.emphasis;`) removed in both: 5 red, among them the no-words key-words test;
//   - personalisation moved after asNewCut in both (`personalized(asNewCut(themed), ...)`): 1 red, "asNewCut runs
//     last", on its first, observable assertion;
//   - the key-words rule not passed to personalisation (`keyWords: knowledge.keyWords` removed): 3 red, among them
//     the typed-words key-words test.
//   Earlier, against the 17 tests before the key-words rule: 9 red and 7 red for the first two changes.
//   By the reviewer, on `buildOpportunity` only: 5 red and 5 red for the first two changes, 1 red for the order.
// ===========================================================================

const WS_C = "cccccccc-1111-4000-8000-000000000003";
// TEST Brand C: only "no shadow", for the order check (asNewCut last): its captions lose their soft shadow.
const BRAND_C = [pref(WS_C, { ...stated, category: "typography", name: "TEST Brand C no shadow", value: { typography: { shadow: false } } })];
const OTHER_OWNER = "u-test-other";
const PARTS: BriefParts = { prompt: TYPED, expanded: "TEST fuller version SOCIA wrote of the morning dish", chosen: "TEST-CHOSEN keep it short", guide: "TEST SOCIA guide: show the plate last" };
const projectFor = (ws: string, owner = OWNER, id = `p-${ws.slice(0, 8)}`): ProjectRow => ({ ...project, id, user_id: owner, workspace_id: ws });

/** One cut on the real build path; the package retrieval made for it. */
async function cutFor(kind: "brief" | "opportunity", ws: string, o: { owner?: string; projectId?: string; parts?: BriefParts; lookChosen?: boolean } = {}) {
  const p = projectFor(ws, o.owner, o.projectId);
  const db = fakeDb(p);
  const before = h.got.length;
  if (kind === "brief") await buildFromBrief(db.client, { ownerId: p.user_id, wsId: ws, project: p, acct: { ...ACCT, ownerId: p.user_id }, ...(o.parts ?? PARTS), reference: null, knowledge: { patternScope: null, lookChosen: o.lookChosen } });
  else await buildOpportunity(db.client, { ownerId: p.user_id, wsId: ws, project: p, idx: 0, acct: { ...ACCT, ownerId: p.user_id }, knowledge: { patternScope: null } });
  return { edl: saved(db.tables), pkg: h.got.length > before ? h.got.at(-1)?.pkg ?? null : null };
}

/** The supported editing properties a cut is personalised in (lib/editingKnowledge/personalize.ts). */
const look = (e: Edl) => ({ font: e.style!.font, textBox: e.style!.textBox, captionStyle: e.style!.captions.preset, captionPosition: e.style!.captions.position, captionBox: e.style!.captions.box, highlight: e.style!.captions.highlight, keyWords: e.emphasis ?? null });
const ids = (ps: { id: string }[]) => ps.map((x) => x.id);
const decision = (pkg: NonNullable<Awaited<ReturnType<typeof cutFor>>["pkg"]>, path: string) => pkg.decisions.find((d) => d.path === path)!;

describe("personalisation: TEST Brand A and TEST Brand B, with EDITING_KNOWLEDGE=1", () => {
  beforeEach(() => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    // One store holding every brand's rows: what each brand gets back is retrieval's own filtering.
    h.deps = deps({ prefs: [...BRAND_A, ...BRAND_B, ...BRAND_C] });
  });

  it("the two brands' preferences differ from the clean default and from each other in every value personalised", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const plain = look((await cutFor("opportunity", WS_A)).edl);
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const a = look((await cutFor("opportunity", WS_A)).edl);
    const b = look((await cutFor("opportunity", WS_B)).edl);
    // The clean default (DEFAULT_STYLE) is what a new cut has with the switch off.
    expect(plain).toMatchObject({ font: DEFAULT_STYLE.font, textBox: DEFAULT_STYLE.textBox, captionStyle: DEFAULT_STYLE.captions.preset, captionPosition: DEFAULT_STYLE.captions.position, captionBox: DEFAULT_STYLE.captions.box, highlight: DEFAULT_STYLE.captions.highlight });
    expect(a).toEqual({ font: "playfair", textBox: "light", captionStyle: "subtitle", captionPosition: "top", captionBox: true, highlight: DEFAULT_STYLE.captions.highlight, keyWords: null });
    expect(b).toEqual({ font: "anton", textBox: "dark", captionStyle: "highlight", captionPosition: "middle", captionBox: false, highlight: "#ff3366", keyWords: plain.keyWords });
    // Each brand's own values: none is the default's, none is the other brand's.
    const setA = ["font", "textBox", "captionStyle", "captionPosition", "captionBox", "keyWords"] as const;
    const setB = ["font", "textBox", "captionStyle", "captionPosition", "highlight"] as const;
    for (const k of setA) { expect(a[k], `A ${k} vs default`).not.toEqual(plain[k]); expect(a[k], `A ${k} vs B`).not.toEqual(b[k]); }
    for (const k of setB) { expect(b[k], `B ${k} vs default`).not.toEqual(plain[k]); expect(b[k], `B ${k} vs A`).not.toEqual(a[k]); }
  });

  it("1. each brand retrieves its own preferences", async () => {
    for (const [ws, own, other] of [[WS_A, BRAND_A, BRAND_B], [WS_B, BRAND_B, BRAND_A]] as const) {
      const { pkg } = await cutFor("opportunity", ws);
      const dna = pkg!.parts.personal_dna.map((i) => i.provenance.entryId);
      expect(dna.sort()).toEqual(ids(own).sort());
      expect(dna.some((x) => ids(other).includes(x!))).toBe(false);
      expect(h.seen.at(-1)!.wsId).toBe(ws);
    }
  });

  it("2. identical footage and instructions produce different supported editing properties", async () => {
    for (const kind of ["brief", "opportunity"] as const) {
      const a = await cutFor(kind, WS_A);
      const b = await cutFor(kind, WS_B);
      // The same clips in the same order, and the same brief parts sent for both.
      expect(a.edl.segments).toEqual(b.edl.segments);
      if (kind === "brief") expect(h.seen.at(-1)!.brief).toEqual(h.seen.at(-2)!.brief);
      const la = look(a.edl), lb = look(b.edl);
      // With the person's words in the brief, key words are the model's on both cuts (Brand A's "none" is stated to the
      // model, not applied), so they are compared only where nobody typed anything.
      const keys = (Object.keys(la) as (keyof typeof la)[]).filter((k) => kind === "opportunity" || k !== "keyWords");
      for (const k of keys) expect(la[k], `${kind}: ${k}`).not.toEqual(lb[k]);
    }
  });

  it("3. those differences originate from retrieved brand knowledge", async () => {
    const textBoxOf: Record<string, string> = { "#ffffff": "light", "#000000": "dark" };
    for (const [ws, own] of [[WS_A, BRAND_A], [WS_B, BRAND_B]] as const) {
      const { edl, pkg } = await cutFor("brief", ws);
      const from = (path: string) => {
        const d = decision(pkg!, path);
        // Won by the brand's stored preference that holds this path: its id, version and rank, confirmed, and the
        // preference is in the package's Personal Editing DNA with the same provenance.
        const holder = own.find((x) => path.split(".").reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], x.value) !== undefined)!;
        expect(d.winner, `${ws} ${path}`).toMatchObject({ rank: "confirmed_preference", provenance: { library: "preferences", entryId: holder.id, version: holder.version, evidence: "confirmed_preference", confidence: "confirmed" } });
        expect(pkg!.parts.personal_dna.find((i) => i.provenance.entryId === holder.id)!.provenance).toMatchObject({ entryId: holder.id, source: holder.source });
        return d.winner.value as Record<string, unknown> & { [k: string]: unknown };
      };
      expect(edl.style!.font).toBe(from("typography.font").supportedFontId);
      expect(edl.style!.textBox).toBe(textBoxOf[from("typography.background").color as string]);
      expect(edl.style!.captions.preset).toBe(from("captions.style"));
      expect(edl.style!.captions.position).toBe(from("captions.placement").slot);
      const hl = from("captions.highlight");
      if (ws === WS_A) {
        expect(edl.style!.captions.box).toBe(from("captions.background").kind !== "none");
        expect(hl.mode).toBe("none");
        // The person typed words here, so the brand's "none" was stated to the model (the block's key-words line) and
        // the model's mark stays; the record says so.
        expect(h.got.at(-1)!.keyWords).toBe("stated");
        expect(h.got.at(-1)!.block).toContain(KEY_WORDS_LINE);
        expect(edl.emphasis).toContain("morning");
      } else {
        expect(hl.mode).toBe("selective");
        expect(edl.style!.captions.highlight).toBe(hl.color);
        expect(edl.emphasis?.length).toBeGreaterThan(0);
      }
    }
  });

  it("4. with EDITING_KNOWLEDGE unset, both cuts are identical to each other and to the default", async () => {
    delete process.env.EDITING_KNOWLEDGE;
    for (const kind of ["brief", "opportunity"] as const) {
      const a = await cutFor(kind, WS_A);
      const b = await cutFor(kind, WS_B);
      expect(a.pkg).toBeNull(); expect(b.pkg).toBeNull();
      expect(a.edl).toEqual(b.edl);
      // The clean default, with the caption style's own animation written in (the theme does, as on main).
      expect(a.edl.style).toEqual({ ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, animation: "none" } });
      expect(a.edl.notes.join(" ")).not.toContain("confirmed for this brand");
    }
  });

  it("5. no preferences leak between brands, also when both brands belong to the same owner", async () => {
    const valuesOf = (ps: typeof BRAND_A) => ps.flatMap((x) => [x.id, x.name]);
    // Same owner, two workspaces (the default here); then Brand B under another owner.
    for (const ownerB of [OWNER, OTHER_OWNER]) {
      const a = await cutFor("brief", WS_A);
      const b = await cutFor("brief", WS_B, { owner: ownerB });
      const aText = JSON.stringify({ pkg: a.pkg, edl: a.edl, sent: sentTexts().at(-2) });
      const bText = JSON.stringify({ pkg: b.pkg, edl: b.edl, sent: sentTexts().at(-1) });
      for (const v of valuesOf(BRAND_B)) expect(aText, `A holds B's ${v}`).not.toContain(v);
      for (const v of valuesOf(BRAND_A)) expect(bText, `B holds A's ${v}`).not.toContain(v);
      for (const v of valuesOf(BRAND_C)) { expect(aText).not.toContain(v); expect(bText).not.toContain(v); }
      // B's values are not on A's cut, and the reverse.
      expect(a.edl.style).not.toMatchObject({ font: "anton" });
      expect([a.edl.style!.captions.preset, a.edl.style!.captions.highlight, a.edl.style!.captions.position]).not.toContain("highlight");
      expect(a.edl.style!.captions.highlight).not.toBe("#ff3366");
      expect(b.edl.style!.font).not.toBe("playfair");
      expect([b.edl.style!.textBox, b.edl.style!.captions.preset, b.edl.style!.captions.position]).toEqual(["dark", "highlight", "middle"]);
    }
  });

  // What this shows, and only this: an explicit instruction overrides a stored preference for (a) a preference the
  // person stated for this project only (kind "temporary" with its project, rank project_instruction), and (b) a look
  // the person chose for this video (a ready-made style; a reference video works the same way, "finding 2" above),
  // which is not personalised at all. Nothing in the product creates a project-only preference or `projectOverrides`
  // yet: (a) is the engine's rule, tested with a stored row. Typed words about properties the editor applies by rule
  // (caption style, fonts, text background) do not override the brand's stored preferences: no rule turns words into
  // a style value (no keyword detector, by design). The one place typed words do override a stored preference is key
  // words, which the model marks: "the person's typed words keep the model's key words over the brand's 'none'" below.
  it("6. explicit customer instructions override ordinary saved preferences", async () => {
    const forProject = pref(WS_B, { kind: "temporary", confidence: "confirmed", source: "TEST customer instruction for this project", isSynthetic: true, projectId: P1, category: "captions", name: "TEST Brand B captions at the bottom for this video", value: { captions: { placement: { slot: "bottom" } } } });
    h.deps = deps({ prefs: [...BRAND_A, ...BRAND_B, forProject] });
    const { edl, pkg } = await cutFor("brief", WS_B, { projectId: P1 });
    // The cut follows the instruction, not the brand's stored "middle".
    expect(edl.style!.captions.position).toBe("bottom");
    const d = decision(pkg!, "captions.placement");
    expect(d.winner).toMatchObject({ rank: "project_instruction", value: { slot: "bottom" }, provenance: { entryId: forProject.id } });
    const stored = BRAND_B.find((x) => x.name === "TEST Brand B selective word highlighting")!;
    expect(d.losers).toEqual([expect.objectContaining({ rank: "confirmed_preference", value: { slot: "middle" }, provenance: expect.objectContaining({ entryId: stored.id }) })]);
    expect(d.rule).toMatch(/^Rule 2/);
    // The rest of the brand's stored look still applies, and on another project the stored preference stands.
    expect(edl.style).toMatchObject({ font: "anton", captions: { preset: "highlight" } });
    expect((await cutFor("brief", WS_B)).edl.style!.captions.position).toBe("middle");
    // A look the person chose for this cut wins over the brand's stored look: nothing of it is applied.
    const chosen = await cutFor("brief", WS_B, { lookChosen: true });
    expect(look(chosen.edl)).toMatchObject({ font: DEFAULT_STYLE.font, textBox: DEFAULT_STYLE.textBox, captionStyle: DEFAULT_STYLE.captions.preset, highlight: DEFAULT_STYLE.captions.highlight });
  });

  // A brief with no words of the person's: chosen settings and SOCIA's guide only.
  const NO_WORDS: BriefParts = { prompt: null, expanded: null, chosen: "TEST-CHOSEN keep it short", guide: "TEST SOCIA guide: show the plate last" };

  it("a brand that turned key words off gets a cut with none when the brief has no words of the person's, on both build paths", async () => {
    for (const [kind, parts] of [["brief", NO_WORDS], ["opportunity", undefined]] as const) {
      const { edl, pkg } = await cutFor(kind, WS_A, { parts });
      expect(MODEL_EDL.emphasis.length).toBeGreaterThan(0);
      expect(decision(pkg!, "captions.highlight").winner.value).toEqual({ mode: "none" });
      // Applied by the editor, and the record and the note say so; the block does not ask the model.
      expect(h.got.at(-1)!.keyWords, kind).toBe("enforced");
      expect(h.got.at(-1)!.block, kind).not.toContain(KEY_WORDS_LINE);
      expect(edl.emphasis, kind).toBeUndefined();
      expect(edl.notes.at(-1), kind).toMatch(/no key words highlighted\.$/);
    }
  });

  it("the person's typed words keep the model's key words over the brand's 'none' (B4), with the prompt or SOCIA's version they accepted", async () => {
    // The model marks "morning" (MODEL_EDL), as it would for "highlight the word morning". The engine reads no words.
    for (const parts of [{ ...PARTS, prompt: "TEST highlight the word morning" }, { ...NO_WORDS, expanded: "TEST SOCIA's fuller version the person accepted" }]) {
      const { edl, pkg } = await cutFor("brief", WS_A, { parts });
      expect(decision(pkg!, "captions.highlight").winner.value).toEqual({ mode: "none" });
      expect(h.got.at(-1)!.keyWords).toBe("stated");
      // The block states the preference to the model, as the brand's, with its provenance.
      expect(h.got.at(-1)!.block).toContain(KEY_WORDS_LINE);
      expect(sentTexts().at(-1)).toContain(KEY_WORDS_LINE);
      expect(edl.emphasis).toContain("morning");
      expect(edl.notes.join(" ")).not.toContain("no key words highlighted");
      // The rest of Brand A's look is still applied by the editor.
      expect(look(edl)).toMatchObject({ font: "playfair", textBox: "light", captionStyle: "subtitle", captionPosition: "top", captionBox: true });
    }
  });

  it("asNewCut runs last, after personalisation, on both build paths", async () => {
    // asNewCut pins the captions' face and edge onto the theme from the style it is given. Brand C's "no shadow"
    // changes the captions' edge, so the saved theme carries "None" only when personalisation ran before asNewCut.
    for (const kind of ["brief", "opportunity"] as const) {
      const { edl } = await cutFor(kind, WS_C);
      expect(edl.style!.captions.textBox, kind).toBe("plain");
      expect(captionEdgeDrawn(edl.style!), kind).toBe("plain");
      const ty = (edl.theme?.overrides as { typography?: Record<string, unknown> } | undefined)?.typography;
      expect(ty?.captionTextBox, kind).toBe(edl.style!.captions.textBox);
      expect(ty?.captionFont, kind).toBe(edl.style!.captions.font);
      expect(edl.textLook, kind).toBe("clean");
    }
    for (const kind of ["brief", "opportunity"] as const) {
      const { edl } = await cutFor(kind, WS_A);
      const ty = (edl.theme?.overrides as { typography?: Record<string, unknown> } | undefined)?.typography;
      expect(ty?.captionTextBox).toBe(edl.style!.captions.textBox);
    }
    // Second check, on the source: in each build path the personalised cut is what asNewCut is given, and nothing
    // after it but the removal of turned-off key words and, on a post SOCIA suggests only, the note about a confirmed
    // length (which assigns the cut's notes and nothing else); between them only comments. (personalized also returns
    // what it did, for the decision record, which is written after these steps and changes nothing in them.)
    const src = readFileSync(new URL("./server.ts", import.meta.url), "utf8");
    const LENGTH_LINE = "if (aim) edl.notes = [...edl.notes.filter((n) => !isLengthNote(n)), lengthNote(aim, edlDurationSec(edl))];";
    const steps = src.match(/const \{ edl: mine, done \} = personalized\(themed[^\n]*\n\s*Object\.assign\(edl, asNewCut\(mine[^\n]*\n(?:\s*\/\/[^\n]*\n)*(?:\s*if \(aim\) edl\.notes = \[\.\.\.edl\.notes\.filter\(\(n\) => !isLengthNote\(n\)\), lengthNote\(aim, edlDurationSec\(edl\)\)\];\n(?:\s*\/\/[^\n]*\n)*)?\s*if \(mine !== themed && !mine\.emphasis\) delete edl\.emphasis;/g);
    expect(steps).toHaveLength(2);
    // The first is buildFromBrief's, with no length note; the second buildOpportunity's, with it.
    expect(steps!.map((x) => [x.includes("asNewCut(mine, { brief: asked })"), x.includes(LENGTH_LINE)])).toEqual([[true, false], [false, true]]);
  });
});

// ===========================================================================
// What the person saved for the captions' edge stands (review of d7c11bae, item 1). The brand video style's text box
// "None" is the lines' (EdlStyle.textBox); the captions have their own edge (Caption edge). A no-shadow from the lines'
// text box reaches the captions only when no caption edge was saved; a general "no shadow" reaches them unless the
// saved caption edge ranks as high or higher. Real build paths, switch on.
// ===========================================================================

describe("the shadow: lines' text box, saved caption edge, general preference", () => {
  const brandStyle = (style: Record<string, unknown>) => ({ video: { brand: { style, width: 1080, height: 1920 } } });
  const LINES_NONE_CAPTIONS_SOFT = brandStyle({ font: "montserrat", textBox: "plain", captions: { textBox: "none" } });
  const LINES_NONE = brandStyle({ font: "montserrat", textBox: "plain" });
  const CAPTIONS_SOFT = brandStyle({ captions: { textBox: "none" } });
  const general = (kind: "explicit" | "temporary" | "observed") => pref(WS_A, {
    kind, confidence: kind === "observed" ? "medium" : "confirmed", source: `TEST ${kind} no shadow`, isSynthetic: true, category: "typography",
    name: `TEST general no shadow (${kind})`, value: { typography: { shadow: false } }, ...(kind === "temporary" ? { projectId: P1 } : {}),
  });
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("lines 'None' with a saved caption edge 'Soft shadow': the lines lose the shadow, the captions keep theirs, on both build paths", async () => {
    h.deps = deps({ detail: LINES_NONE_CAPTIONS_SOFT, detailWorkspace: WS_A });
    for (const kind of ["brief", "opportunity"] as const) {
      const { edl } = await cutFor(kind, WS_A);
      expect(edl.style!.textBox, kind).toBe("plain");
      expect(captionEdgeDrawn(edl.style!), kind).toBe("shadow");
      expect(edl.notes.at(-1), kind).toContain("the soft shadow removed from the text lines (text background None)");
      expect(edl.notes.join(" "), kind).not.toMatch(/removed from [^.]*captions/);
    }
    // As with the switch off: the caption keeps its soft shadow.
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    expect(captionEdgeDrawn((await cutFor("opportunity", WS_A)).edl.style!)).toBe("shadow");
  });

  it("lines 'None' with no caption edge saved: the captions follow the lines, both lose the shadow, on both build paths", async () => {
    h.deps = deps({ detail: LINES_NONE, detailWorkspace: WS_A });
    for (const kind of ["brief", "opportunity"] as const) {
      const { edl } = await cutFor(kind, WS_A);
      expect(edl.style!.textBox, kind).toBe("plain");
      expect(captionEdgeDrawn(edl.style!), kind).toBe("plain");
      expect(edl.notes.at(-1), kind).toContain("the soft shadow removed from the text lines and the captions (text background None, caption edge None)");
    }
  });

  it("a general 'no shadow' over a saved caption 'Soft shadow' of lower rank (this project's instruction): the higher rank wins, recorded", async () => {
    const p = general("temporary");
    h.deps = deps({ prefs: [p], detail: CAPTIONS_SOFT, detailWorkspace: WS_A });
    const { edl, pkg } = await cutFor("brief", WS_A, { projectId: P1 });
    expect(decision(pkg!, "typography.shadow").winner).toMatchObject({ rank: "project_instruction", value: false, provenance: { entryId: p.id } });
    expect(pkg!.filtered.items).toContainEqual(expect.objectContaining({ entryId: "brand_detail.video.brand.style.captions.textBox", rank: "confirmed_preference" }));
    expect(captionEdgeDrawn(edl.style!)).toBe("plain");
    expect(edl.notes.at(-1)).toContain("the soft shadow removed from the text lines and the captions");
  });

  it("a general 'no shadow' under a saved caption 'Soft shadow' of the same or higher rank: the caption edge stands, recorded", async () => {
    for (const kind of ["explicit", "observed"] as const) {
      const p = general(kind);
      h.deps = deps({ prefs: [p], detail: CAPTIONS_SOFT, detailWorkspace: WS_A });
      const { edl } = await cutFor("opportunity", WS_A);
      expect(captionEdgeDrawn(edl.style!), kind).toBe("shadow");
      expect(edl.notes.join(" "), kind).not.toMatch(/removed from [^.]*captions/);
      if (kind === "explicit") {
        // Same rank: the lines lose their shadow, the more specific caption edge stands.
        expect(edl.style!.textBox).toBe("plain");
        expect(edl.notes.at(-1)).toContain("the soft shadow removed from the text lines (text background None)");
      } else expect(edl.style!.textBox).toBe("none");
    }
  });
});

// ===========================================================================
// The block on a real cut: its record of what it left out, the protected key-words line, and an introduction that is
// true in both key-word cases (review of d7c11bae, items 2 to 4). Production limits throughout (CUT_LIMITS).
// ===========================================================================

describe("the knowledge block on the real cut path", () => {
  const crowd = (n: number) => Array.from({ length: n }, (_, i) => pref(WS_A, { ...stated, category: "storytelling", name: `TEST Brand A story rule ${i} with a fairly long name`, value: { storytelling: { opening: `TEST opening ${i} ${"in some detail ".repeat(4)}` } } }));
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("a crowded block leaves a record naming each omitted line, where it came from and why; kept plus omitted is every line", async () => {
    h.deps = deps({ prefs: [...BRAND_A, ...crowd(30)] });
    await cutFor("opportunity", WS_A);
    const k = h.got.at(-1)!;
    expect(k.blockRecord.maxChars).toBe(CUT_LIMITS.blockChars);
    expect(k.block.length).toBeLessThanOrEqual(CUT_LIMITS.blockChars);
    expect(k.blockRecord.omitted.length).toBeGreaterThan(0);
    const ids = new Set(everyItemOf(k.pkg).map((i) => i.provenance.entryId));
    for (const o of k.blockRecord.omitted) {
      expect(o).toMatchObject({ stage: "block", reason: expect.any(String) });
      expect(Number.isInteger(o.priority)).toBe(true);
      // Each names its source in the package: an item's entry, a decision's path or a constraint's kind.
      expect(Boolean((o.from.entryId && ids.has(o.from.entryId)) || o.from.path || o.from.constraint || o.from.part), JSON.stringify(o)).toBe(true);
      expect(k.block).not.toContain(o.text);
    }
    const all = contextBlock(k.pkg, { keyWords: k.keyWords, maxChars: Infinity }); // limit-test: the unlimited count is the reference
    expect(k.blockRecord.kept.length + k.blockRecord.omitted.length).toBe(all.kept.length);
  });

  it("the key-words line is kept at the production limit when the person typed words, however crowded the block", async () => {
    h.deps = deps({ prefs: [...BRAND_A, ...crowd(30)] });
    const { edl } = await cutFor("brief", WS_A);
    const k = h.got.at(-1)!;
    expect(k.keyWords).toBe("stated");
    expect(k.blockRecord.omitted.length).toBeGreaterThan(0);
    expect(k.block).toContain(KEY_WORDS_LINE);
    expect(k.blockRecord.omitted.some((o) => o.from.path === "captions.highlight")).toBe(false);
    expect(edl.notes.join(" ")).not.toContain("key words");
  });

  it("the introduction says who handles key words: the model marks them, or the editor removes them as the brand set none", async () => {
    h.deps = deps({ prefs: [...BRAND_A, ...BRAND_B] });
    await cutFor("brief", WS_A);
    expect(h.got.at(-1)!.block).toContain(INTRO);
    expect(INTRO).toContain("You decide cuts and lines and mark key words");
    await cutFor("opportunity", WS_A);
    expect(h.got.at(-1)!.keyWords).toBe("enforced");
    expect(h.got.at(-1)!.block).toContain(INTRO_NO_KEY_WORDS);
    expect(INTRO_NO_KEY_WORDS).toContain("removes key words as the brand set none");
    expect(INTRO_NO_KEY_WORDS).not.toContain("mark key words");
    // A brand with no "none" (Brand B): the model marks them, typed words or not.
    for (const kind of ["brief", "opportunity"] as const) {
      await cutFor(kind, WS_B);
      expect(h.got.at(-1)!.block, kind).toContain(INTRO);
    }
  });
});

// ===========================================================================
// The saved caption edge is applied (review of 8a55d6b3): whatever the person saved for the captions' edge is what
// the cut's captions draw, with the lines' text box None or Soft shadow, on both build paths; the note names the
// caption edge only when it changed what the captions draw.
// ===========================================================================

describe("the saved caption edge is what the captions draw", () => {
  const DRAWN: Record<string, string> = { none: "shadow", outline: "outline", plain: "plain", box: "box" };
  const LABEL: Record<string, string> = { none: "Soft shadow", outline: "Outline", plain: "None" };
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  for (const lines of ["plain", "none"] as const) for (const saved of ["outline", "plain", "none", "box"] as const) {
    it(`lines ${lines === "plain" ? "None" : "Soft shadow"}, saved caption ${saved === "box" ? "box" : `edge ${LABEL[saved]}`}: drawn as saved, the note true, on both build paths`, async () => {
      const captions = saved === "box" ? { box: true } : { textBox: saved };
      h.deps = deps({ detail: { video: { brand: { style: { font: "montserrat", textBox: lines, captions }, width: 1080, height: 1920 } } }, detailWorkspace: WS_A });
      for (const kind of ["brief", "opportunity"] as const) {
        const { edl } = await cutFor(kind, WS_A);
        expect(captionEdgeDrawn(edl.style!), kind).toBe(DRAWN[saved]);
        const note = edl.notes.join(" ");
        // The caption edge is named only when it changed what the captions draw (the clean default draws the soft shadow).
        if (saved === "outline" || saved === "plain") expect(note, kind).toContain(`caption edge ${LABEL[saved]}`);
        else expect(note, kind).not.toMatch(/caption edge/);
        if (saved === "box") expect(note, kind).toContain("captions on a box");
        // The shadow note never claims the captions lost a shadow they did not lose.
        if (saved !== "plain") expect(note, kind).not.toMatch(/removed from [^.(]*captions/);
        expect(note, kind).not.toMatch(/keep/);
      }
    });
  }
});

// ===========================================================================
// A confirmed length for the brand's videos (lib/editingKnowledge/lengthAim.ts, Phase 3 workstream D, item D1), on
// the real build paths with the switch on. Held only on a post SOCIA suggests from the footage (buildOpportunity):
// its target is the range, a cut longer than its top is trimmed toward it with the opening shot kept whole, nothing
// is added to a shorter one, and one note written last says what the cut runs. A cut made from a brief is never held
// to it, whoever wrote the brief: it is made exactly as with no range. The model is asked exactly as often as with no
// range. The fixture footage is 14 s (clip-a 8 s, clip-b 6 s); the model's cut (MODEL_EDL) runs 10.9 s.
// ===========================================================================

describe("a confirmed length for the brand's videos, on the real build paths", () => {
  const LEN = (min: number, max: number, o: { source?: string } = {}) => pref(WS_A, { ...stated, ...(o.source ? { source: o.source } : {}), category: "pacing", name: `TEST length ${min} to ${max}`, value: { pacing: { durationSec: { min, max } } } });
  const DNA = { governs: "dna" as const, reason: "The customer confirmed this brand's editing profile." };
  const lengthNotes = (e: Edl) => e.notes.filter(isLengthNote);
  /** A post SOCIA suggests, with these preferences; how many times the model was asked. */
  const suggested = async (prefs: ReturnType<typeof pref>[]) => { h.deps = deps({ prefs }); h.create.mockClear(); const r = await cutFor("opportunity", WS_A); return { ...r, calls: h.create.mock.calls.length }; };
  /** buildFromBrief with any parts, a reference or a voiceover; what the model was sent with the knowledge block taken out, the block, and how many times it was asked. */
  async function briefWith(o: { parts: BriefParts; reference?: { name: string; breakdown: ReferenceBreakdown; brief: string } | null; voiceover?: VoiceoverAsk }) {
    const p = projectFor(WS_A);
    const db = fakeDb(p);
    h.create.mockClear();
    await buildFromBrief(db.client, { ownerId: OWNER, wsId: WS_A, project: p, acct: ACCT, ...o.parts, reference: o.reference ?? null, ...(o.voiceover ? { voiceover: o.voiceover } : {}), knowledge: { patternScope: null } });
    const block = h.got.at(-1)?.block ?? "";
    return { edl: saved(db.tables), sent: sentTexts().map((t) => (block ? t.replace(block, "(the knowledge block)") : t)), block, calls: h.create.mock.calls.length };
  }
  const REFERENCE = { name: "TEST.mp4", brief: "TEST reference brief", breakdown: { summary: "TEST reference", hook: "a spoken line", pace: "quick", ending: "the plate", beats: [], text: { position: "top", box: "dark", uppercase: true, size: "l", font: "bebas", accent: "#ff3366" }, captions: false, transitions: "hard cuts", textPattern: "per_shot" } as ReferenceBreakdown };
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("a cut made from a brief is never held to the range, whoever wrote the brief: the saved cut, what the model is sent outside the knowledge block and the number of model calls are those made with no range", async () => {
    const typed = (prompt: string): BriefParts => ({ prompt, expanded: null, chosen: null, guide: null });
    const cases: { name: string; o: Parameters<typeof briefWith>[0] }[] = [
      { name: "typed words and chosen settings", o: { parts: PARTS } },
      { name: "typed words with a length", o: { parts: typed("TEST a video of the morning dish, about 15 seconds") } },
      { name: "a 4 second video", o: { parts: typed("TEST a 4 second video") } },
      { name: "make it short", o: { parts: typed("TEST make it short") } },
      { name: "a one minute video", o: { parts: typed("TEST a one minute video") } },
      { name: "a 15 minute video", o: { parts: typed("TEST a 15 minute video") } },
      { name: "typed words with no length", o: { parts: typed("TEST the morning dish, then the plate") } },
      { name: "a length only in the chosen settings", o: { parts: { prompt: null, expanded: "TEST SOCIA's brief: the morning dish", chosen: "TEST Length: 45 seconds", guide: null } } },
      { name: "chosen settings with no length", o: { parts: { prompt: null, expanded: "TEST SOCIA's brief: the morning dish", chosen: "TEST Pace: calm", guide: null } } },
      { name: "a reference", o: { parts: PARTS, reference: REFERENCE } },
      { name: "a voiceover", o: { parts: PARTS, voiceover: { on: true, notes: null } } },
      // SOCIA's own text with nothing typed or chosen: a brief handed over from another screen (Ask SOCIA, a planned
      // post, Discover) still carries what the person asked there, so it is not held either.
      { name: "SOCIA's text only", o: { parts: { prompt: null, expanded: "TEST SOCIA's brief: the morning dish, then the plate", chosen: null, guide: "TEST SOCIA guide: show the plate last" } } },
      { name: "SOCIA's text asking a one minute video", o: { parts: { prompt: null, expanded: "TEST SOCIA's brief: a one minute video of the morning dish", chosen: null, guide: null } } },
      { name: "SOCIA's guide with a length", o: { parts: { prompt: null, expanded: "TEST SOCIA's brief: the morning dish", chosen: null, guide: "TEST SOCIA guide: a 15 second video" } } },
    ];
    for (const [min, max] of [[20, 30], [4, 6]]) {
      for (const { name, o } of cases) {
        h.deps = deps({ prefs: BRAND_A });
        const without = await briefWith(o);
        h.deps = deps({ prefs: [...BRAND_A, LEN(min, max)] });
        const withRange = await briefWith(o);
        const what = `${name} ${min}-${max}`;
        // The cut is the same; its decision record is not, and says why: the range was read and given to the model only.
        expect({ ...withRange.edl, decision: undefined }, what).toEqual({ ...without.edl, decision: undefined });
        expect(withRange.edl.decision!.properties.find((p) => p.path === "pacing.durationSec"), what).toMatchObject({ execution: "guidance" });
        expect(without.edl.decision!.properties.find((p) => p.path === "pacing.durationSec"), what).toBeUndefined();
        expect(withRange.sent, what).toEqual(without.sent);
        expect([what, withRange.calls]).toEqual([what, without.calls]);
        expect(withRange.edl.targetSec, what).not.toEqual({ min, max });
        expect(lengthNotes(withRange.edl), what).toEqual([]);
        // The range is still guidance: the knowledge block the model reads holds it.
        expect(withRange.block, what).toContain(`TEST length ${min} to ${max} (explicit, confirmed): pacing.durationSec ${min}-${max}`);
        expect(without.block, what).not.toContain("pacing.durationSec");
      }
    }
  });

  it("a suggested post that runs longer than the range: its target is the range, it is trimmed to the top from the end (never the opening shot), and one note says what it runs", async () => {
    const before = (await suggested(BRAND_A)).edl;
    expect(edlDurationSec(before)).toBe(10.9);
    const { edl, pkg } = await suggested([...BRAND_A, LEN(9, 10)]);
    expect(lengthAimOf(pkg)).toMatchObject({ min: 9, max: 10 });
    expect(edl.targetSec).toEqual({ min: 9, max: 10 });
    expect(edlDurationSec(edl)).toBe(9.7);
    // The opening shot is the model's; the last one gave up the time.
    expect(edl.segments[0]).toEqual(before.segments[0]);
    expect(edl.segments.map((s) => [s.clipId, s.in, s.out])).toEqual([["clip-a", 0.4, 4.65], ["clip-b", 1, 4.5], ["clip-a", 4.65, 6.57]]);
    expect(lengthNotes(edl)).toEqual(["Your editing style says your videos run 9 to 10 seconds. This cut runs 9.7 seconds."]);
    expect(lengthNotes(edl)).toEqual([lengthNote({ min: 9, max: 10 }, edlDurationSec(edl))]);
    // The note is the last one, written after asNewCut.
    expect(edl.notes.at(-1)).toBe(lengthNotes(edl)[0]);
    // The validator's "under the recommended" line is not on a cut held to the customer's range.
    expect(edl.notes.some((n) => /under the recommended/.test(n))).toBe(false);
    // Brand A's look is applied as before: the length changes the length only.
    expect(look(edl)).toEqual(look(before));
  });

  it("a suggested post shorter than the range is not made longer: the same shots as with no range, and the note says it is shorter", async () => {
    const before = (await suggested(BRAND_A)).edl;
    for (const [min, max] of [[12, 20], [20, 30]]) {
      const { edl } = await suggested([...BRAND_A, LEN(min, max)]);
      expect(edl.targetSec).toEqual({ min, max });
      expect(edl.segments).toEqual(before.segments);
      expect(edl.notes.some((n) => /^SOCIA added /.test(n))).toBe(false);
      expect(lengthNotes(edl)).toEqual([`Your editing style says your videos run ${min} to ${max} seconds. This cut runs 10.9 seconds, which is shorter.`]);
      expect(edl.notes.some((n) => /under the recommended/.test(n))).toBe(false);
    }
  });

  it("a range under what the trim can reach: the opening shot kept whole, the cut ends past the top, and the note says it is longer; the note's number is the saved cut's for every range", async () => {
    // A range of 4 to 6 s: shaped trims the model's cut to 6 s, the pacing pass then lets the last shot run from 0.8
    // to 1.5 s (6.7 s), and the check takes out the replayed moment (6.4 s).
    const { edl } = await suggested([...BRAND_A, LEN(4, 6)]);
    expect(edl.segments.map((s) => [s.clipId, s.in, s.out])).toEqual([["clip-a", 0.4, 4.65], ["clip-b", 1, 1.93], ["clip-a", 4.65, 5.85]]);
    expect(edlDurationSec(edl)).toBe(6.4);
    expect(lengthNotes(edl)).toEqual(["Your editing style says your videos run 4 to 6 seconds. This cut runs 6.4 seconds, which is longer."]);
    for (const [min, max] of [[4, 6], [5, 6], [3, 3], [9, 10], [12, 20], [20, 30], [3, 3600]]) {
      const got = (await suggested([...BRAND_A, LEN(min, max)])).edl;
      expect([min, max, lengthNotes(got)]).toEqual([min, max, [lengthNote({ min, max }, edlDurationSec(got))]]);
    }
  });

  it("a confirmed length never adds a model call: for every range, a suggested post asks the model as often as with no range", async () => {
    const base = await suggested(BRAND_A);
    expect(base.calls).toBe(1);
    const measured: Record<string, number> = {};
    for (const [min, max] of [[4, 6], [5, 6], [3, 3], [0, 3], [9, 10], [12, 20], [20, 30], [3, 3600]]) {
      const got = await suggested([...BRAND_A, LEN(min, max)]);
      measured[`${min}-${max}`] = got.calls;
      expect([min, max, got.calls]).toEqual([min, max, base.calls]);
      // Each range is held (the bottom of the target is at least 1 s, as shaped sets it): the count is not equal because nothing was done.
      expect([min, max, got.edl.targetSec]).toEqual([min, max, { min: Math.max(1, min), max }]);
    }
    expect(Object.values(measured)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it("where a suggested post with no range is asked for again (a first cut far shorter than its footage allows), it still is, once, with the same words", async () => {
    // The model's first answer is one 2 s shot from 14 s of footage: under the floor (7 s), so it is asked again.
    const SHORT = { ...MODEL_EDL, segments: [{ clipId: "clip-a", in: 0.4, out: 2.4 }] };
    const run = async (prefs: ReturnType<typeof pref>[]) => {
      h.deps = deps({ prefs });
      h.create.mockReset();
      h.create.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(SHORT) }], usage: {} });
      h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} });
      const { edl } = await cutFor("opportunity", WS_A);
      // The retry's words, wherever in the second call's message they are.
      const second = h.create.mock.calls[1] ? JSON.stringify(h.create.mock.calls[1][0]) : "";
      return { n: h.create.mock.calls.length, retry: second.match(/Your first cut was only [^"]*?uses all the clips\./)?.[0] ?? null, edl };
    };
    const base = await run(BRAND_A);
    expect(base.n).toBe(2);
    // The 2 s shot as shaped with no range runs 2.2 s.
    expect(base.retry).toBe("Your first cut was only 2.2 seconds long, from 14 seconds of footage. That is far too short. Make a cut of at least 7 seconds that uses all the clips.");
    for (const [min, max] of [[4, 6], [9, 10], [20, 30]]) {
      const got = await run([...BRAND_A, LEN(min, max)]);
      expect([min, max, got.n]).toEqual([min, max, 2]);
      // The retry's words are read from the cut as shaped with no range, exactly as without one.
      expect([min, max, got.retry]).toEqual([min, max, base.retry]);
      // The longer of the two, both held to the range, is kept: the second answer here.
      expect([min, max, got.edl.targetSec]).toEqual([min, max, { min, max }]);
      expect(got.edl.segments.length).toBeGreaterThan(1);
    }
  });

  it("not done for a range that is not the customer's confirmed one: observed, rejected, or made in My Editing Style before the profile is confirmed; the last holds once it is", async () => {
    const before = (await suggested(BRAND_A)).edl;
    const observed = pref(WS_A, { kind: "observed", confidence: "high", category: "pacing", name: "TEST length observed", value: { pacing: { durationSec: { min: 4, max: 6 } } }, source: "TEST scan", observations: 9, isSynthetic: true });
    const rejected = pref(WS_A, { ...stated, kind: "rejected", category: "pacing", name: "TEST length rejected", value: { pacing: { durationSec: { min: 4, max: 6 } } } });
    for (const extra of [[observed], [observed, rejected], [LEN(4, 6, { source: DECISION_SOURCE.added })]]) {
      const { edl } = await suggested([...BRAND_A, ...extra]);
      expect(edl.segments, extra.map((x) => x.name).join(", ")).toEqual(before.segments);
      expect(edl.targetSec).toEqual(before.targetSec);
      expect(lengthNotes(edl)).toEqual([]);
    }
    h.personal = DNA;
    expect((await suggested([...BRAND_A, LEN(4, 6, { source: DECISION_SOURCE.added })])).edl.targetSec).toEqual({ min: 4, max: 6 });
    h.personal = null;
  });

  it("the note is of the cut as it was made: a save after an edit drops it and keeps every other note", async () => {
    h.deps = deps({ prefs: [...BRAND_A, LEN(9, 10)] });
    const p = projectFor(WS_A);
    const db = fakeDb(p);
    await buildOpportunity(db.client, { ownerId: OWNER, wsId: WS_A, project: p, idx: 0, acct: ACCT, knowledge: { patternScope: null } });
    const row = db.tables.studio_builds.at(-1)!;
    row.id = "b-test";
    const made = row.edl as Edl;
    expect(lengthNotes(made)).toHaveLength(1);
    // revalidateEdl itself: the length note goes, as the validator's own "This cut runs" line always did; the others stay.
    const others = made.notes.filter((n) => !isLengthNote(n) && !/^This cut runs/.test(n));
    expect(others.length).toBeGreaterThan(0);
    const forEdl = FIXTURE_CLIPS.map((c) => ({ id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length) }));
    expect(revalidateEdl(made, forEdl).edl.notes).toEqual(others);
    // The save path, with the last shot shortened by hand: the saved cut has no length note, and the rest of its notes.
    const updates: Row[] = [];
    const client = { from: (t: string) => { const q = (db.client as unknown as { from: (t: string) => Record<string, unknown> }).from(t); q.update = (r: Row) => { if ("edl_history" in r) updates.push(r); const u: Record<string, unknown> = { eq: () => u, is: () => u, select: () => u, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "b-test" }], error: null }).then(ok) }; return u; }; return q; } } as never;
    const edited: Edl = { ...made, segments: made.segments.map((s, i) => (i === made.segments.length - 1 ? { ...s, out: s.out - 0.5 } : s)) };
    const build = await saveBuildEdl(client, OWNER, WS_A, "b-test", edited);
    expect(updates).toHaveLength(1);
    const savedEdl = updates[0].edl as Edl;
    expect(lengthNotes(savedEdl)).toEqual([]);
    expect(savedEdl.notes).toEqual(others);
    expect(lengthNotes(build.edl as Edl)).toEqual([]);
  });

  it("on the source: a brief cut reads no length; a suggested post reads it once, passes it to the cut's shaping and writes the note after asNewCut; the second model call is decided as with no range; making a cut again reads none", () => {
    const src = readFileSync(new URL("./server.ts", import.meta.url), "utf8");
    const body = (name: string) => { const at = src.indexOf(`export async function ${name}(`); expect(at, name).toBeGreaterThan(-1); const end = src.indexOf("\n}\n", at); return src.slice(at, end); };
    const brief = body("buildFromBrief"), opp = body("buildOpportunity"), again = body("regenerateBuild");
    expect(brief).not.toMatch(/\baim\b|lengthAimOf|lengthNote|isLengthNote/);
    expect(brief).toMatch(/await edlWithFloor\([^\n]*, forEdl, footageSec, acct, pick, said, true, asked, null, storyReview\([^\n]*\)\);/);
    expect(brief).toContain("Math.min(briefFloorSec(footageSec), ...kindFloor(ownerId, edl.read)), { maxSec: edl.targetSec.max");
    expect(opp).toContain("const aim = lengthAimOf(knowledge?.pkg);");
    expect(opp).toMatch(/await edlWithFloor\([^\n]*, forEdl, footageSec, acct, pick, undefined, false, null, aim, storyReview\([^\n]*\)\);/);
    expect(opp).not.toMatch(/fillCut\(/);
    const NOTE = "if (aim) edl.notes = [...edl.notes.filter((n) => !isLengthNote(n)), lengthNote(aim, edlDurationSec(edl))];";
    const made = opp.indexOf("Object.assign(edl, asNewCut(mine));"), note = opp.indexOf(NOTE);
    expect([made > -1, note > made]).toEqual([true, true]);
    expect(opp.match(/lengthNote\(/g)).toHaveLength(1);
    // Making a cut again from an existing one reads no knowledge, and no length aim.
    expect(again).not.toMatch(/\baim\b|lengthAim|lengthNote|knowledgeForCut/);
    // edlWithFloor: all three shapings (the first, the longer one, the remake after the director's check) held to the
    // aim; whether to ask again read from the cut shaped with no aim; the second kept only when longer than the first as kept.
    const floor = src.slice(src.indexOf("async function edlWithFloor("), src.indexOf("\n}\n", src.indexOf("async function edlWithFloor(")));
    expect(floor.match(/shaped\([^\n]*, person, aim\)/g)).toHaveLength(3);
    expect(floor).toContain("const len = edlDurationSec(aim ? shaped(first.raw, forEdl, acct, asked, pick.id, pick, briefed, person) : edl);");
    expect(floor).toContain("if (edlDurationSec(second) > edlDurationSec(edl)) { edl = second; model = again.model; }");
  });
});

// ===========================================================================
// The decision record on the saved cut (roadmap 6a, wired by workstream D): written by both build paths from what
// they did, carried through a person's save, and never taken from the browser.
describe("the decision record on the saved cut", () => {
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); h.deps = deps({ prefs: BRAND_A }); });

  it("both build paths write it from what they did: the package read, what personalisation applied, the readers that classified", async () => {
    for (const kind of ["brief", "opportunity"] as const) {
      const p = projectFor(WS_A);
      const db = fakeDb(p);
      if (kind === "brief") await buildFromBrief(db.client, { ownerId: OWNER, wsId: WS_A, project: p, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
      else await buildOpportunity(db.client, { ownerId: OWNER, wsId: WS_A, project: p, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      const r = saved(db.tables).decision!;
      expect(r.madeBy, kind).toBe("separate_readers");
      expect(r.inputs.personal_dna.status, kind).toBe("present");
      expect(r.classification, kind).toMatchObject({ scheme: "edit_style", by: "pick_style" });
      // The brand's confirmed font was applied by the editor, from what personalizeEdl returned.
      expect(r.properties.find((x) => x.path === "typography.font"), kind).toMatchObject({ execution: "applied", value: expect.anything(), applied: { changed: true } });
      expect(JSON.stringify(r), kind).not.toContain(TYPED);
    }
  });

  it("a person's save keeps the stored record, and a record sent from the browser is never taken", async () => {
    const p = projectFor(WS_A);
    const db = fakeDb(p);
    await buildFromBrief(db.client, { ownerId: OWNER, wsId: WS_A, project: p, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const row = db.tables.studio_builds.at(-1)!;
    row.id = "b-test";
    const made = row.edl as Edl;
    const stored = made.decision!;
    const updates: Row[] = [];
    const client = { from: (t: string) => { const q = (db.client as unknown as { from: (t: string) => Record<string, unknown> }).from(t); q.update = (r: Row) => { if ("edl_history" in r) updates.push(r); const u: Record<string, unknown> = { eq: () => u, is: () => u, select: () => u, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "b-test" }], error: null }).then(ok) }; return u; }; return q; } } as never;
    const forged = { ...stored, madeBy: "decision_step" as const, properties: [] };
    await saveBuildEdl(client, OWNER, WS_A, "b-test", { ...made, decision: forged, segments: made.segments.map((s, i) => (i === 0 ? { ...s, out: s.out - 0.2 } : s)) });
    expect((updates[0].edl as Edl).decision).toEqual(stored);
    // A cut with no record (made before it existed) is saved with none, whatever the browser sends.
    row.edl = { ...made, decision: undefined };
    await saveBuildEdl(client, OWNER, WS_A, "b-test", { ...made, decision: forged });
    expect("decision" in (updates[1].edl as Edl)).toBe(false);
  });

  const updating = (db: ReturnType<typeof fakeDb>, updates: Row[]) => ({ from: (t: string) => { const q = (db.client as unknown as { from: (t: string) => Record<string, unknown> }).from(t); q.update = (r: Row) => { if ("edl_history" in r) updates.push(r); const u: Record<string, unknown> = { eq: () => u, is: () => u, select: () => u, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "b-test" }], error: null }).then(ok) }; return u; }; return q; } }) as never;

  it("why no library was read is said: off, or the retrieval that took too long", async () => {
    delete process.env.EDITING_KNOWLEDGE;
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    expect(saved(a.tables).decision!.inputs.personal_dna).toMatchObject({ status: "not_read", notRead: "off" });
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const slow = deps({ prefs: BRAND_A });
    h.deps = { ...slow, loadPreferences: () => new Promise((r) => setTimeout(() => r(BRAND_A as never), 2500)) };
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    expect(saved(b.tables).decision!.inputs.personal_dna).toMatchObject({ status: "not_read", notRead: "timed_out" });
  });

  it("making a cut again writes what happened there: no library read, nothing personalised again, the style kept with the earlier record's reader, or the person's", async () => {
    const p = projectFor(WS_A);
    const db = fakeDb(p);
    db.tables.studio_projects = [p as unknown as Row];
    await buildOpportunity(db.client, { ownerId: OWNER, wsId: WS_A, project: p, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    const row = db.tables.studio_builds.at(-1)!;
    row.id = "b-test";
    const before = (row.edl as Edl).decision!;
    const updates: Row[] = [];
    await regenerateBuild(updating(db, updates), { ownerId: OWNER, wsId: WS_A, buildId: "b-test", directive: "faster", acct: ACCT });
    const again = (updates[0].edl as Edl).decision!;
    expect(again.madeBy).toBe("separate_readers");
    for (const k of ["personal_dna", "professional", "competitive"] as const) expect(again.inputs[k].status).toBe("not_read");
    expect(again.properties).toEqual([]);
    expect(again.classification).toEqual(before.classification);
    await regenerateBuild(updating(db, updates), { ownerId: OWNER, wsId: WS_A, buildId: "b-test", directive: "restyle", acct: ACCT, style: "calm" });
    expect((updates[1].edl as Edl).decision!.classification).toEqual({ scheme: "edit_style", value: "calm", by: "person", basis: "asked" });
  });

  // Independent review, 2026-12-18: a remake told the model the old guess "wins", whatever kind of video it read.
  it("making a cut again keeps a style somebody asked for; one SOCIA guessed gives way to the kind of video (STUDIO_CRAFT)", async () => {
    const read = { kind: "skit", also: null, carrier: "joke", aim: "laugh", why: "TEST a setup and a turn" };
    h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, read }) }], usage: {} });
    const p = projectFor(WS_A), db = fakeDb(p);
    db.tables.studio_projects = [p as unknown as Row];
    await buildOpportunity(db.client, { ownerId: OWNER, wsId: WS_A, project: p, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    const row = db.tables.studio_builds.at(-1)!, made = row.edl as Edl;
    row.id = "b-test";
    const again = async (edl: Edl, x: { directive: "faster" | "restyle"; style?: "calm"; ask?: string }) => {
      row.edl = edl;
      const updates: Row[] = [];
      await regenerateBuild(updating(db, updates), { ownerId: OWNER, wsId: WS_A, buildId: "b-test", acct: ACCT, ...x });
      return { sent: sentTexts().at(-1)!, edl: updates[0].edl as Edl };
    };
    const wins = "this style wins";
    expect((await again(made, { directive: "faster" })).sent).toContain(wins);
    vi.stubEnv("STUDIO_CRAFT", "1");
    const guessed = await again(made, { directive: "faster" });
    expect(guessed.sent).not.toContain(wins);
    expect(guessed.edl.read?.kind).toBe("skit");
    expect(guessed.edl.decision!.classification).toMatchObject({ scheme: "edit_style", value: guessed.edl.editStyle });
    const asked = await again(made, { directive: "restyle", style: "calm" });
    expect([asked.sent.includes(wins), asked.edl.editStyle]).toEqual([true, "calm"]);
    // And that choice stands the next time.
    const next = await again(asked.edl, { directive: "faster" });
    expect([next.sent.includes(wins), next.edl.editStyle]).toEqual([true, "calm"]);
    // Nothing above it contradicts that: the kind of video decides only what the person left open.
    expect(asked.sent).toContain("The person asked for this style, so it is part of the request");
    // A style typed when making it again is asked for too, and the record says who chose it.
    const typed = await again(made, { directive: "faster", ask: "Make it calm and premium" });
    expect([typed.sent.includes(wins), typed.edl.editStyle]).toEqual([true, "calm"]);
    expect(typed.edl.decision!.classification).toMatchObject({ value: "calm", basis: "asked" });
    expect(typed.edl.notes.join(" ")).not.toContain("because of the kind of video");
  });

  it("a clip left out of a joke is not put in after the laugh, nor is the joke run on, and the notes say what was left out (STUDIO_CRAFT)", async () => {
    vi.stubEnv("STUDIO_CRAFT", "1");
    const build = async (read: object) => {
      h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, read, segments: [{ clipId: "clip-a", in: 0.4, out: 6.4 }] }) }], usage: {} });
      const db = fakeDb();
      await buildFromBrief(db.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
      return db.tables.studio_builds.at(-1)!.edl as Edl;
    };
    const joke = await build({ kind: "skit", also: null, carrier: "joke", aim: "laugh", why: "TEST a setup and a turn" });
    expect(new Set(joke.segments.map((s) => s.clipId))).toEqual(new Set(["clip-a"]));
    expect(joke.segments.at(-1)!.out).toBeLessThanOrEqual(6.5);
    expect(joke.notes.join(" ")).toContain("not in the video, so nothing comes between the joke and the laugh");
    const day = await build({ kind: "day", also: null, carrier: "action", aim: "live it", why: "TEST a shift" });
    expect(new Set(day.segments.map((s) => s.clipId)).size).toBeGreaterThan(1);
  });

  it("a whole joke of six seconds is not asked for again as far too short; anything shorter is, in the kind's words (STUDIO_CRAFT)", async () => {
    const read = { kind: "skit", also: null, carrier: "joke", aim: "laugh", why: "TEST a setup and a turn" };
    const cutOf = (sec: number) => h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, read, segments: [{ clipId: "clip-a", in: 0.4, out: 0.4 + sec }] }) }], usage: {} });
    const calls = async (sec: number) => { h.create.mockClear(); cutOf(sec); await buildFromBrief(fakeDb().client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } }); return sentTexts(); };
    expect(await calls(6)).toHaveLength(2);
    vi.stubEnv("STUDIO_CRAFT", "1");
    expect(await calls(6)).toHaveLength(1);
    const short = await calls(2);
    expect(short).toHaveLength(2);
    expect(short[1]).toContain("shows what this kind of video is for, whole");
    expect(short[1]).not.toContain("that uses all the clips");
  });

  it("making a cut again leaves who places the captions as it was: the person's place, the one they ask for now, or SOCIA; with the switch off a cut without either gets nothing new", async () => {
    const p = projectFor(WS_A), db = fakeDb(p);
    db.tables.studio_projects = [p as unknown as Row];
    await buildOpportunity(db.client, { ownerId: OWNER, wsId: WS_A, project: p, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    const row = db.tables.studio_builds.at(-1)!, made = row.edl as Edl;
    row.id = "b-test";
    const again = async (captionPlaces: Edl["captionPlaces"], x: { directive: "faster" | "restyle"; style?: "calm"; ask?: string }) => {
      const updates: Row[] = [];
      row.edl = { ...made, ...(captionPlaces ? { captionPlaces } : {}) };
      await regenerateBuild(updating(db, updates), { ownerId: OWNER, wsId: WS_A, buildId: "b-test", acct: ACCT, ...x });
      return updates[0].edl as Edl;
    };
    for (const director of ["1", ""]) {
      vi.stubEnv("STUDIO_DIRECTOR", director);
      const own = { from: "top" as const, at: {}, own: true as const };
      for (const x of [{ directive: "faster" as const }, { directive: "restyle" as const, style: "calm" as const }]) {
        const e = await again(own, x);
        expect([e.captionPlaces, e.style!.captions.position]).toEqual([own, "top"]);
      }
      // Saying it again keeps it theirs.
      expect((await again(own, { directive: "faster", ask: "Make it faster and keep the captions at the top" })).captionPlaces).toEqual(own);
      const asked = await again(own, { directive: "faster", ask: "Put the captions at the bottom" });
      expect([asked.captionPlaces, asked.style!.captions.position]).toEqual([{ from: "bottom", at: {}, held: true, asked: true }, "bottom"]);
      expect((await again({ from: "top", at: {}, held: true }, { directive: "faster" })).captionPlaces).toMatchObject({ held: true });
      const plain = (await again(undefined, { directive: "faster" })).captionPlaces;
      if (director) expect(plain).toMatchObject({ held: true });
      else expect(plain).toBeUndefined();
    }
  });

  it("the whole video, finished as asked: the style's reader, and no model or library read", async () => {
    delete process.env.EDITING_KNOWLEDGE;
    const p = projectFor(WS_A);
    const db = fakeDb(p);
    for (const r of db.tables.studio_clips) r.source_path = "TEST/path.mp4";
    await wholeFromBrief(db.client, { ownerId: OWNER, wsId: WS_A, project: p, prompt: "add captions", music: false, acct: ACCT });
    const r = saved(db.tables).decision!;
    expect(r.madeBy).toBe("separate_readers");
    expect(r.classification).toMatchObject({ scheme: "edit_style", by: "pick_style" });
    expect(r.inputs.brand).toEqual({ status: "not_read", count: null, unit: null });
    expect(r.inputs.personal_dna.status).toBe("not_read");
    expect(r.inputs.instruction).toEqual({ status: "present", count: 1, unit: "parts" });
    expect(h.create).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// Roadmap 6d: with CREATIVE_DECISION_ENGINE=1 retrieval is given the footage, the clips' roles, the lessons and the
// playbook; the lessons and the playbook become labelled items of the package. Off, the request is what it was.
describe("what retrieval is given for the decision step (6d)", () => {
  const LEARNED = "TEST-LESSONS-LINE: close-ups beat the median";
  const PLAY = "TEST-PLAYBOOK-LINE: the niche opens on the plate";
  const acct: AccountContext = { ...ACCT, learned: LEARNED, playbook: PLAY };
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); h.deps = deps({ prefs: BRAND_A }); });

  it("off: no footage, roles, lessons or playbook reach retrieval, and the lessons and playbook go as free text as before", async () => {
    delete process.env.CREATIVE_DECISION_ENGINE;
    const { client } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    for (const k of ["footage", "lessons", "playbook"]) expect(k in h.seen[0]).toBe(false);
    expect(h.got[0]!.pkg.sections.footageUnderstanding.status).toBe("empty");
    expect(sentTexts()[0]).toContain(`# How this account's earlier Content Studio posts did\n${LEARNED}`);
    expect(sentTexts()[0]).toContain(`# ${PLAY}`);
  });

  it("on, on both build paths: counted footage, roles and the two texts as items with their provenance; no transcript words; no second copy as free text", async () => {
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    for (const kind of ["brief", "opportunity"] as const) {
      h.seen.length = 0; h.got.length = 0; h.create.mockClear();
      const { client } = fakeDb();
      if (kind === "brief") await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
      else await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct, knowledge: { patternScope: SCOPE } });
      const a = h.seen[0];
      expect(a.footage!.counts, kind).toEqual({ clips: 2, seconds: 14, withSpeech: 1, silent: 1, unread: 0, repeats: 0 });
      // No clip here is a repeated take, and no other role is known: no role is claimed.
      expect(a.footage!.assets, kind).toEqual([]);
      // The clips' words are never in the summary (the fixture's transcript says "every single morning").
      expect(a.footage!.summary, kind).not.toMatch(/every single morning/);
      const pkg = h.got[0]!.pkg;
      expect(pkg.sections.footageUnderstanding, kind).toMatchObject({ status: "filled", items: [expect.objectContaining({ part: "footage_analysis", kind: "data" })] });
      expect(pkg.sections.contentClassification.emptyReason, kind).toMatch(/decision step/);
      expect(pkg.sections.editingExecution.emptyReason, kind).toMatch(/decision record/);
      expect(pkg.parts.brand.find((i) => i.text.includes("TEST-LESSONS-LINE"))?.provenance, kind).toMatchObject({ library: "brand", evidence: "statistical_association" });
      expect(pkg.parts.competitive.find((i) => i.text.includes("TEST-PLAYBOOK-LINE"))?.provenance, kind).toMatchObject({ library: "patterns" });
      // Brand A's block is full: a line the block leaves out for length is still sent as free text, so each text
      // reaches the model exactly once, in the block or beside it.
      const text = sentTexts()[0];
      const inBlock = (t: string) => text.split(BLOCK_HEADING)[1].includes(t);
      expect([inBlock("TEST-LESSONS-LINE"), text.includes("# How this account's earlier Content Studio posts did")], kind).toContain(true);
      expect(inBlock("TEST-LESSONS-LINE") !== text.includes("# How this account's earlier Content Studio posts did"), kind).toBe(true);
      expect(inBlock("TEST-PLAYBOOK-LINE") !== text.includes(`# ${PLAY}`), kind).toBe(true);
    }
  });

  it("on, with room in the block: both texts move into it, under the data heading, and are not sent beside it", async () => {
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    h.deps = deps({ prefs: [] });
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const text = sentTexts()[0];
    const block = text.split(BLOCK_HEADING)[1];
    expect(block).toContain("TEST-LESSONS-LINE");
    expect(block).toContain("TEST-PLAYBOOK-LINE");
    expect(text).not.toContain("# How this account's earlier Content Studio posts did");
    expect(text).not.toContain(`# ${PLAY}`);
    // The record says each moved, how long it was, and that the block sent it shortened.
    const r = saved(tables).decision!;
    expect(r.properties.find((p) => p.path === "input.lessons")).toMatchObject({ value: { chars: LEARNED.length, shortened: true }, execution: "guidance" });
    expect(r.properties.find((p) => p.path === "input.playbook")).toMatchObject({ value: { chars: PLAY.length, shortened: true } });
  });
});

// ===========================================================================
// Roadmap 6c: the separate readers replaced behind CREATIVE_DECISION_ENGINE=1, end to end with a stand-in model.
describe("the decision step behind the switch (6c)", () => {
  const reply = (extra: Record<string, unknown>) => h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, ...extra }) }], usage: {} });
  type P = { output_config: { format: { schema: { properties: Record<string, unknown> } } } };
  const schemas = () => h.create.mock.calls.map((c) => Object.keys((c[0] as P).output_config.format.schema.properties));
  const briefCut = async () => { const { client, tables } = fakeDb(); await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } }); return saved(tables); };
  const postCut = async () => { const { client, tables } = fakeDb(); await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } }); return saved(tables); };
  beforeEach(() => { vi.stubEnv("CREATIVE_DECISION_ENGINE", "1"); vi.stubEnv("EDITING_KNOWLEDGE", "1"); });

  it("a brief: one call asking for the reading; the person's words as read decide the style; the disagreeing genre does not shape the cut; the record explains", async () => {
    reply({ genre: "food_reel", decision: { style: "demo", asks: [] } });
    const edl = await briefCut();
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(schemas()[0]).toContain("decision");
    // The prompt names no style: the footage is not measured as talk, and no word reader was consulted for it.
    expect(sentTexts()[0]).not.toContain("This video's editing style:");
    expect(edl.editStyle).toBe("demo");
    expect(edl.genre).toBeUndefined();
    expect(edl.notes.some((n) => /^SOCIA's read of the footage and its editing style disagree/.test(n))).toBe(false);
    const r = edl.decision!;
    expect(r.madeBy).toBe("decision_step");
    expect(r.classification).toEqual({ scheme: "edit_style", value: "demo", by: "decision_step", basis: "asked" });
    expect(r.otherClassifications).toEqual(expect.arrayContaining([expect.objectContaining({ by: "pick_style" }), { scheme: "house_genre", value: "food_reel", by: "model_genre" }]));
    expect(r.properties.find((p) => p.path === "classification.house_genre")).toMatchObject({ execution: "not_applied" });
    expect(r.direction).toMatchObject({ id: "demo", by: "decision_step" });
  });

  it("no reading in the answer: today's readers decide (pickStyle's style, the genre acted on), and the record says so", async () => {
    reply({ genre: "talking_head_reel" });
    const edl = await briefCut();
    expect(edl.genre).toBe("talking_head_reel");
    expect(edl.decision!.classification).toMatchObject({ by: "pick_style" });
    expect(edl.decision!.madeBy).toBe("decision_step");
  });

  it("a suggested post: no reading is asked for; never the business type: the model's genre decides over the default", async () => {
    reply({ genre: "sports_montage" });
    const edl = await postCut();
    expect(schemas()[0]).not.toContain("decision");
    expect(edl.editStyle).toBe("energetic");
    expect(edl.decision!.classification).toEqual({ scheme: "edit_style", value: "energetic", by: "model_genre", basis: "footage" });
    reply({});
    const plain = await postCut();
    // ACCT is a cafe: today's reader says food and process from the business type; the step says so only as its default.
    expect(plain.decision!.classification).toMatchObject({ value: "process", basis: "default", by: "decision_step" });
  });

  it("Rule A on the real path: key words named in a grounded two-word quote are set over the brand's confirmed none only because main's keyWordsRule lets the typed words decide this cut", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    h.deps = deps({ prefs: BRAND_A });
    reply({ decision: { style: "none", asks: [{ target: "key_words", operation: "change", scope: "whole", words: ["dish"], quote: "morning dish" }] } });
    const edl = await briefCut();
    expect(edl.emphasis).toContain("dish");
    expect(edl.decision!.properties.find((p) => p.path === "captions.highlight")).toMatchObject({ execution: "applied", source: { rank: "project_instruction" } });
    // A pace ask leaves main's rule as it is: the model's marks stay, as with the switch off.
    reply({ decision: { style: "none", asks: [{ target: "pace", operation: "change", scope: "whole", quote: "morning dish" }] } });
    expect((await briefCut()).emphasis).toContain("morning");
  });

  it("on only for an account the editing knowledge rollout is on for: off with the setting and an unlisted owner, off with the owner listed and the setting unset", async () => {
    reply({ decision: { style: "calm", asks: [] } });
    expect((await briefCut()).decision!.madeBy).toBe("decision_step");
    // The setting "1", the owner not on the list (another account is): the cut is the separate readers' and the model is not asked.
    h.rollout = rolloutFixture({ listed: ["u-someone-else"], brands: { [WS_A]: OWNER } });
    h.create.mockClear();
    const unlisted = await briefCut();
    expect(unlisted.decision!.madeBy).toBe("separate_readers");
    expect(schemas()[0]).not.toContain("decision");
    // The owner listed, EDITING_KNOWLEDGE=1, the setting unset: off (decide.test.ts shows nothing is read for it).
    h.rollout = null;
    delete process.env.CREATIVE_DECISION_ENGINE;
    const unset = await briefCut();
    expect(unset.decision!.madeBy).toBe("separate_readers");
    // The setting "1" and the owner listed, but the master switch off: off.
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    delete process.env.EDITING_KNOWLEDGE;
    expect((await briefCut()).decision!.madeBy).toBe("separate_readers");
  });
});

// ===========================================================================
// Roadmap 6e: what the person's words ask, done where the editor has the field, end to end with a stand-in model.
describe("instruction scope behind the switch (6e), never more permissive than main", () => {
  const replyFor = (asks: unknown[]) => h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, decision: { style: "none", asks } }) }], usage: {} });
  const briefCut = async (prompt: string | null = TYPED, extra: Partial<BriefParts> = {}) => { const { client, tables } = fakeDb(); await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt, ...extra, reference: null, knowledge: { patternScope: SCOPE } } as never); return saved(tables); };
  const look = (e: Edl) => ({ captions: e.captions, captionsOff: e.captionsOff ?? null, emphasis: e.emphasis ?? null, scenes: e.scenes ?? null });
  beforeEach(() => { vi.stubEnv("CREATIVE_DECISION_ENGINE", "1"); vi.stubEnv("EDITING_KNOWLEDGE", "1"); h.deps = deps({ prefs: BRAND_A }); });

  it("the reviewer's table: each leaves the captions, key words and graphics as the switch-off path does for the same inputs", async () => {
    const rows: { prompt: string; ask: Record<string, unknown> }[] = [
      { prompt: "make it punchy", ask: { target: "captions", operation: "remove", scope: "whole", quote: "it" } },
      { prompt: "show the dish", ask: { target: "key_words", operation: "add", scope: "whole", quote: "the" } },
      { prompt: "make it punchy", ask: { target: "captions", operation: "remove", scope: "whole", quote: "make it punchy" } },
      { prompt: "show the dish", ask: { target: "key_words", operation: "add", scope: "whole", quote: "show the dish" } },
      { prompt: "make it punchy", ask: { target: "key_words", operation: "remove", scope: "whole", quote: "make it punchy" } },
      { prompt: "make it punchy", ask: { target: "graphics", operation: "add", scope: "whole", amount: "many", quote: "make it punchy" } },
    ];
    for (const { prompt, ask } of rows) {
      vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
      replyFor([ask]);
      const on = await briefCut(prompt);
      delete process.env.CREATIVE_DECISION_ENGINE;
      const off = await briefCut(prompt);
      expect([prompt, ask, look(on)]).toEqual([prompt, ask, look(off)]);
      expect(on.decision!.madeBy, JSON.stringify(ask)).toBe("decision_step");
    }
  });

  it("key words: add keeps the cut's marks and adds the named word; only replaces them; a range changes only marks said inside it", async () => {
    const PROMPT = "TEST please highlight dish in this one";
    const keyWords = async (ask: Record<string, unknown> | null) => {
      if (ask) { vi.stubEnv("CREATIVE_DECISION_ENGINE", "1"); replyFor([{ quote: "highlight dish", ...ask }]); }
      else { delete process.env.CREATIVE_DECISION_ENGINE; replyFor([]); }
      return (await briefCut(PROMPT)).emphasis;
    };
    const add = { target: "key_words", operation: "add", words: ["dish"] };
    for (const prefs of [[], BRAND_A]) {
      // Nothing stored, then Brand A's confirmed "none" with keyWordsRule saying `stated` (typed words): the same.
      h.deps = deps({ prefs });
      const off = await keyWords(null);
      expect(off).toEqual(["morning", "six"]);
      expect(await keyWords({ ...add, scope: "whole" })).toEqual([...off!, "dish"]);
      expect(await keyWords({ ...add, scope: "range", fromSec: 0, toSec: 5 })).toEqual(["morning", "six", "dish"]);
    }
    h.deps = deps({ prefs: [] });
    // "Only these words": what main computes had the model marked only "dish" (pickEmphasis adds the number word).
    expect(await keyWords({ target: "key_words", operation: "change", scope: "whole", words: ["dish"] })).toEqual(["dish", "six"]);
    // Only inside 0 to 2.5 s ("dish" is said at 1.5 s; "morning" and "six" after 3 s): the marks outside stay as they were.
    expect(await keyWords({ target: "key_words", operation: "change", scope: "range", fromSec: 0, toSec: 2.5, words: ["dish"] })).toEqual(["morning", "six", "dish"]);
  });

  it("a part is recorded as not done; graphics asked for are recorded as not done by the cut", async () => {
    replyFor([{ target: "captions", operation: "remove", scope: "range", fromSec: 0, toSec: 2, quote: "morning dish" }, { target: "graphics", operation: "add", scope: "whole", amount: "many", quote: "morning dish" }]);
    const edl = await briefCut();
    expect(edl.captions).toEqual({ source: "transcript" });
    expect(edl.decision!.unsupported).toEqual([expect.objectContaining({ path: "captions.shown", reason: "scope" }), expect.objectContaining({ path: "graphics.amount", reason: "no_field" })]);
  });

  it("asks read from SOCIA's text alone are never followed", async () => {
    replyFor([{ target: "key_words", operation: "change", scope: "whole", words: ["dish"], quote: "TEST SOCIA brief" }]);
    const edl = await briefCut(null, { expanded: "TEST SOCIA brief: mark dish" });
    expect(edl.emphasis).not.toContain("dish");
    expect(edl.decision!.properties.find((p) => p.path === "instruction.not_grounded")).toMatchObject({ execution: "not_applied" });
  });

  it("if the step throws, the cut is made by the switch-off path and the record says the step failed; never lost", async () => {
    replyFor([]);
    delete process.env.CREATIVE_DECISION_ENGINE;
    const off = await briefCut();
    vi.stubEnv("CREATIVE_DECISION_ENGINE", "1");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const which of ["decideThrows", "executeThrows"] as const) {
      h.decideThrows = which === "decideThrows"; h.executeThrows = which === "executeThrows";
      const edl = await briefCut();
      expect({ segments: edl.segments, style: edl.style, ...look(edl) }, which).toEqual({ segments: off.segments, style: off.style, ...look(off) });
      // The record says what the cut carries: today's readers' style where the step failed before deciding, the step's
      // own (which shaped the cut) where it failed after.
      expect(edl.decision!.madeBy, which).toBe(which === "decideThrows" ? "separate_readers" : "decision_step");
      expect(edl.decision!.classification!.value, which).toBe(edl.editStyle);
      expect(edl.decision!.properties.find((p) => p.path === "decision_step"), which).toMatchObject({ execution: "not_applied" });
    }
  });
});

// ===========================================================================
// Review of PR #516: a record never costs a customer their cut; the reason no package came is the first one given; an
// empty package is not "not read".
describe("the record is contained (review findings 1 and 2)", () => {
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); h.deps = deps({ prefs: BRAND_A }); });
  const both = async () => {
    const a = fakeDb(); await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    const b = fakeDb(); await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
    return [saved(a.tables), saved(b.tables)];
  };

  it("rows with an unlisted evidence word, a null version and an over-long capability: the cut is saved, with a record that reads them tolerantly", async () => {
    h.tamper = (k) => {
      const d = k.pkg.decisions[0];
      d.winner.provenance = { ...d.winner.provenance, evidence: "TEST-unlisted" as never, version: null as never };
      k.pkg.constraints.push({ kind: "unsupported_capability", text: "x", provenance: { library: "editor", entryId: "c".repeat(300), source: "capability map: x", evidence: "technical_fact", confidence: "high" } });
    };
    for (const edl of await both()) {
      expect(edl.segments.length).toBeGreaterThan(0);
      const r = readDecision(edl.decision)!;
      expect(r).not.toBeNull();
      const p = r.properties.find((x) => x.source?.provenance.evidence === "unknown")!;
      expect(p.source!.provenance.version).toBeUndefined();
      expect(r.unsupported.every((u) => (u.capability ?? "").length <= 80)).toBe(true);
    }
  });

  it("a record builder that throws, at each of the four call sites: the cut is saved as it would be minus the record, and the log line is written", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const four = async () => {
      const [brief, post] = await both();
      const p = projectFor(WS_A);
      const db = fakeDb(p);
      db.tables.studio_projects = [p as unknown as Row];
      await buildOpportunity(db.client, { ownerId: OWNER, wsId: WS_A, project: p, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      const row = db.tables.studio_builds.at(-1)!;
      row.id = "b-test";
      const updates: Row[] = [];
      const updating = { from: (t: string) => { const q = (db.client as unknown as { from: (t: string) => Record<string, unknown> }).from(t); q.update = (r: Row) => { if ("edl_history" in r) updates.push(r); const u: Record<string, unknown> = { eq: () => u, is: () => u, select: () => u, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "b-test" }], error: null }).then(ok) }; return u; }; return q; } } as never;
      await regenerateBuild(updating, { ownerId: OWNER, wsId: WS_A, buildId: "b-test", directive: "faster", acct: ACCT });
      const w = fakeDb(p);
      for (const r of w.tables.studio_clips) r.source_path = "TEST/path.mp4";
      await wholeFromBrief(w.client, { ownerId: OWNER, wsId: WS_A, project: p, prompt: "add captions", music: false, acct: ACCT });
      return [brief, post, updates[0].edl as Edl, saved(w.tables)];
    };
    const kept = await four();
    expect(kept.every((e) => e.decision)).toBe(true);
    log.mockClear();
    h.recordThrows = true;
    const lost = await four();
    lost.forEach((edl, i) => {
      expect("decision" in edl, `site ${i}`).toBe(false);
      expect({ ...edl, id: undefined }, `site ${i}`).toEqual({ ...kept[i], decision: undefined, id: undefined });
    });
    const lines = log.mock.calls.map((c) => c.join(" ")).filter((l) => l.includes("decision record"));
    // Five: the four sites, and the suggested post made first so there is a cut to make again (buildOpportunity once more).
    expect(lines).toEqual(Array(5).fill("[studio] the cut's decision record could not be made; the cut is saved without one."));
  });

  it("retrieval that times out and answers late: the reason kept is timed_out (a 1.7 s list read, a 2.5 s model call)", async () => {
    const base = rolloutFixture({ listed: ["u-someone-else"], brands: { [WS_A]: OWNER } });
    const slow = <T extends object>(o: T): T => new Proxy(o, { get(t, k) {
      const v = (t as Record<string | symbol, unknown>)[k];
      if (k === "maybeSingle") return async () => { await new Promise((r) => setTimeout(r, 1700)); return (v as () => Promise<unknown>).call(t); };
      return typeof v === "function" ? (...a: unknown[]) => { const out = (v as (...x: unknown[]) => unknown).apply(t, a); return out && typeof out === "object" ? slow(out as object) : out; } : v;
    } });
    h.rollout = { from: (t: string) => slow(base.from(t)) };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.create.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 2500)); return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(MODEL_EDL) }], usage: {} }; });
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    expect(saved(tables).decision!.inputs.personal_dna).toMatchObject({ status: "not_read", notRead: "timed_out" });
  }, 20000);

  it("a package read with nothing to show is not recorded as not read", async () => {
    h.deps = deps({ prefs: [], techniques: [] });
    const { client, tables } = fakeDb();
    await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } });
    expect(h.got).toEqual([null]);
    const r = saved(tables).decision!;
    expect(r.inputs.personal_dna).toEqual({ status: "absent", count: 0, unit: "items" });
    expect(sentTexts()[0]).not.toContain(BLOCK_HEADING);
  });
});

// ===========================================================================
// The technique plan (lib/creativeDecision/plan.ts) behind BOTH switches: the decision step and staged release.
describe("the technique plan, only with the decision step on and staged knowledge released", () => {
  const briefCut = async (acct: AccountContext = ACCT) => { const { client, tables } = fakeDb(); await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct, prompt: TYPED, reference: null, knowledge: { patternScope: SCOPE } }); return saved(tables); };
  const postCut = async () => { const { client, tables } = fakeDb(); await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } }); return saved(tables); };
  const GUIDE = "# SOCIA's professional guidance for this cut";
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); h.deps = deps({ prefs: BRAND_A }); });
  const both = () => { vi.stubEnv("CREATIVE_DECISION_ENGINE", "1"); vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1"); };

  it("both on, both build paths: the guide is its own section after the block, within its cap; the record holds the plan, checked after the cut", async () => {
    both();
    for (const kind of ["brief", "opportunity"] as const) {
      h.seen.length = 0; h.create.mockClear();
      const edl = kind === "brief" ? await briefCut() : await postCut();
      expect(h.seen[0].plan, kind).toBe(true);
      const text = sentTexts()[0];
      const at = text.indexOf(GUIDE);
      expect(at, kind).toBeGreaterThan(text.indexOf(BLOCK_HEADING));
      const guide = text.slice(at).split("\n\n")[0];
      expect(guide.length, kind).toBeLessThanOrEqual(1200);
      expect(guide.split("\n")[1], kind).toMatch(/^Not the person's request\./);
      const plan = edl.decision!.plan!;
      expect(plan.checked, kind).toBe(true);
      expect(plan.guide, kind).toEqual({ chars: guide.length, items: guide.split("\n").filter((l) => l.startsWith("- ")).length });
      // Every item sent is in the guide; nothing kept on the record only is.
      for (const i of plan.items) {
        if (i.fate === "record_only") expect(guide, i.id).not.toContain(`- ${i.id} (`);
        else expect(guide, i.id).toMatch(new RegExp(`- (Combination )?${i.id} \\(`));
        expect(i.check, i.id).toBeDefined();
      }
      // Never the footage's words, the brand's preferences or an editor rule in the guide.
      expect(guide).not.toMatch(/every single morning/);
      for (const p of BRAND_A) expect(guide, p.name).not.toContain(p.name);
      for (const r of h.got[0]!.pkg.editorRules ?? []) expect(guide, r.id).not.toContain(r.id);
    }
  });

  it("the guide is SOCIA's guidance, never the person's words: it is not inside the brief and the brief is not inside it", async () => {
    both();
    await briefCut();
    const text = sentTexts()[0];
    const brief = text.slice(text.indexOf('The brief for this video.'));
    expect(brief).not.toContain(GUIDE);
    expect(text.slice(text.indexOf(GUIDE)).split("\n\n")[0]).not.toContain(TYPED);
  });

  it("either switch off: retrieval is not asked for the plan, no guide is sent, the record holds none", async () => {
    for (const [engine, staged] of [["1", undefined], [undefined, "1"], [undefined, undefined]] as const) {
      h.seen.length = 0; h.create.mockClear();
      if (engine) vi.stubEnv("CREATIVE_DECISION_ENGINE", engine); else delete process.env.CREATIVE_DECISION_ENGINE;
      if (staged) vi.stubEnv("EDITING_KNOWLEDGE_STAGED", staged); else delete process.env.EDITING_KNOWLEDGE_STAGED;
      const edl = await briefCut();
      expect("plan" in h.seen[0], `${engine} ${staged}`).toBe(false);
      expect(h.got[0]!.pkg.planning).toBeUndefined();
      expect(sentTexts()[0]).not.toContain(GUIDE);
      expect(edl.decision!.plan).toBeUndefined();
    }
  });

  it("a plan that throws costs the cut nothing: the same cut is saved as with no plan, no guide sent, no plan recorded", async () => {
    both();
    h.planThrows = true;
    const failed = await briefCut();
    expect(sentTexts()[0]).not.toContain(GUIDE);
    expect(failed.decision!.plan).toBeUndefined();
    expect(failed.decision!.madeBy).toBe("decision_step");
    // The same cut as one made with the decision step on and staged knowledge released, where the plan made nothing.
    h.planThrows = false; h.create.mockClear();
    delete process.env.EDITING_KNOWLEDGE_STAGED;
    const none = await briefCut();
    const { decision: _a, ...a } = failed; const { decision: _b, ...b } = none;
    void _a; void _b;
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    expect({ segments: a.segments, text: a.text, style: a.style, emphasis: a.emphasis, captions: a.captions }).toEqual({ segments: b.segments, text: b.text, style: b.style, emphasis: b.emphasis, captions: b.captions });
  });

  it("a decision step that fails after the guide was sent: the fallback record still holds the plan the model was given", async () => {
    both();
    h.decideThrows = true;
    const edl = await briefCut();
    expect(sentTexts()[0]).toContain(GUIDE);
    expect(edl.decision!.madeBy).toBe("separate_readers");
    expect(edl.decision!.plan!.guide!.chars).toBeGreaterThan(0);
    expect(edl.decision!.properties.some((p) => p.path === "decision_step")).toBe(true);
  });

  // The review's case: the person asks for no highlighted words, the model leaves the key words empty, and the released
  // key-word technique is planned. A technique never rewrites the person's or the model's choice: in no order of events,
  // and not when the step's answer fails, does the cut gain key words.
  describe("the person's own words are never lost to a technique", () => {
    const NO_WORDS = "No highlighted words, please, just the morning dish.";
    const replyWith = (extra: Record<string, unknown>) => h.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...MODEL_EDL, emphasis: [], ...extra }) }], usage: {} });
    const cut = async (prompt: string | null, extra: Record<string, unknown> = {}) => { const { client, tables } = fakeDb(); await buildFromBrief(client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt, ...extra, reference: null, knowledge: { patternScope: SCOPE } } as never); return saved(tables); };
    beforeEach(() => { both(); h.deps = deps({ prefs: [] }); });

    it("no reading in the answer, a grounded ask in it, or the step's answer failing: no key words, and no technique executed", async () => {
      const ask = { target: "key_words", operation: "remove", scope: "whole", quote: "No highlighted words" };
      for (const [name, setup] of [
        ["no reading", () => replyWith({})],
        ["a grounded ask", () => replyWith({ decision: { style: "none", asks: [ask] } })],
        ["the step failing", () => { replyWith({}); h.decideThrows = true; }],
      ] as const) {
        h.decideThrows = false;
        setup();
        const edl = await cut(NO_WORDS);
        // The same cut with staged knowledge not released (no plan): the key words are exactly what main gives (main's
        // pickEmphasis always adds the numbers said, "six" here); the plan adds nothing to them.
        vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "0");
        const main = await cut(NO_WORDS);
        vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "1");
        expect(main.decision!.plan, name).toBeUndefined();
        expect(edl.emphasis ?? [], name).toEqual(main.emphasis ?? []);
        expect(edl.decision!.properties.find((p) => p.path === "captions.highlight")?.source?.provenance.library, name).not.toBe("techniques");
        const plan = edl.decision!.plan!;
        expect(plan.items.filter((i) => i.fate === "execute"), name).toEqual([]);
        for (const i of plan.items) if (i.blocked) expect(["person_spoke", "model_field"], `${name} ${i.id}`).toContain(i.blocked);
        expect(edl.decision!.properties.filter((p) => p.execution === "applied" && p.source?.provenance.library === "techniques"), name).toEqual([]);
      }
      h.decideThrows = false;
    });

    it("settings the person chose, with no typed words: nothing executed either", async () => {
      replyWith({});
      const edl = await cut(null, { chosen: "Captions: on. Pace: calm." });
      expect(edl.decision!.plan!.items.filter((i) => i.fate === "execute")).toEqual([]);
    });

    it("a suggested post whose model marked no key words: the key-word technique does not add any", async () => {
      replyWith({});
      const { client, tables } = fakeDb();
      await buildOpportunity(client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      const edl = saved(tables);
      vi.stubEnv("EDITING_KNOWLEDGE_STAGED", "0");
      const other = fakeDb();
      await buildOpportunity(other.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: SCOPE } });
      expect(edl.emphasis ?? []).toEqual(saved(other.tables).emphasis ?? []);
      for (const i of edl.decision!.plan!.items) if (i.fate === "execute") expect(i.id).not.toBe("selective-word-emphasis");
    });
  });

  it("checks that throw leave the plan on the record unchecked, and the cut exactly as with them", async () => {
    both();
    const ok = await briefCut();
    h.planChecksThrow = true;
    const unchecked = await briefCut();
    expect(unchecked.decision!.plan!.checked).toBe(false);
    expect(unchecked.decision!.plan!.items.every((i) => i.check === undefined)).toBe(true);
    const { decision: _a, ...a } = ok; const { decision: _b, ...b } = unchecked;
    void _a; void _b;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(unchecked.decision!.plan!.items.map((i) => [i.id, i.fate])).toEqual(ok.decision!.plan!.items.map((i) => [i.id, i.fate]));
  });
});
