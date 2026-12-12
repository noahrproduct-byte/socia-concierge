// Removal after conflicts, at the level of the whole retrieval (Noah, 2026-11-30): what the person stated, chose or
// confirmed is never removed by a count cap; this video's instructions and the request's requirements are never
// removed at all; only the budget removes ranked items, lowest rank first; every removal is recorded; no free-text
// word changes which ranked item is kept or which value wins. In-memory loaders, no database, no AI call. Every
// preference, technique, reference and pattern here is a synthetic TEST record.
//
// These tests import only retrieve.ts, types.ts and the fixtures, so they also run against the code before
// removal.ts existed (ef4920f3), where the regression tests below fail.

import { describe, expect, it } from "vitest";
import { CAPABILITIES, canExecute } from "./capabilities";
import { hasRejected, leaves, rankIndex } from "./conflicts";
import { existingStylePreferences } from "./existingStyle";
import type { BrandPattern } from "./patternStore";
import { DEFAULT_MAX_CHARS, retrieveEditingContext, type RetrievalDeps, type RetrieveInput } from "./retrieve";
import type { StyleSpec } from "./style";
import {
  PACKAGE_PARTS, type BudgetOmission, type ConflictRank, type EditingContextPackage, type PackageItem, type Preference, type PreferenceInput,
  type ReferenceInput, type ReferenceVideo, type Technique,
} from "./types";
import { P1, P2, WS_A, WS_B, deps, metadataOnly, pref, ref, seedTechniques, seen } from "./testFixtures";

const AT = "2026-11-28T10:00:00.000Z";
const decision = (pkg: EditingContextPackage, path: string) => pkg.decisions.find((d) => d.path === path);
const everyItem = (pkg: EditingContextPackage) => PACKAGE_PARTS.flatMap((p) => pkg.parts[p]);
const ids = (items: PackageItem[]) => items.map((i) => i.provenance.entryId);
const strip = (p: EditingContextPackage) => ({ ...p, stats: { ...p.stats, latencyMs: 0 } });
const MANDATORY_PARTS: readonly string[] = ["customer_instructions", "business_objectives", "platform_requirements"];

const BASE = seedTechniques().find((t) => t.id === "clean-default-text")!;
const tech = (id: string, style: StyleSpec, over: Partial<Technique> = {}): Technique => ({
  ...BASE, id, name: `TEST ${id.replace(/-/g, " ")}`, description: `TEST technique ${id}.`, category: "cutting", industries: [], formats: ["educational"], platforms: [],
  style, capabilities: [], evidenceClass: "professional_principle", confidence: "high", isSynthetic: true, ...over,
});

type Kind = "explicit" | "observed" | "inferred" | "temporary" | "rejected";
const prefOf = (kind: Kind, name: string, value: StyleSpec, over: Partial<PreferenceInput> = {}, ws = WS_A): Preference => {
  const confirmed = kind === "explicit" || kind === "temporary" || kind === "rejected";
  return pref(ws, {
    kind, confidence: confirmed ? "confirmed" : kind === "observed" ? "medium" : "low", source: `TEST ${kind} source`, isSynthetic: true,
    category: Object.keys(value)[0] as PreferenceInput["category"], name, value, ...(kind === "temporary" ? { projectId: P1 } : {}), ...over,
  });
};

const refOf = (tag: string, o: Partial<ReferenceInput> = {}, ws = WS_A): ReferenceVideo => ref(ws, {
  platform: "instagram", contentUrl: `https://www.instagram.com/reel/TEST_${tag}/`, accountHandle: `TEST_${tag}`, industry: null, format: "educational",
  source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", characteristics: {}, ...o,
});

/** A confirmed video style read from the account's Reels (lib/videoStyle.ts shape), as in existingStyle.test.ts. */
const videoStyle = (confirmed_at: string | null) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [1, 2, 3].map((i) => ({ id: String(i), from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 + i })),
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] }, competitors: { seconds: 30, cutsPer10s: 4 } },
  identity: { background: "#111111", text: "#FFFFFF", accent: "#FFD400", palette: ["#111111", "#FFFFFF", "#FFD400"], font: "condensed", type: "Bold condensed capitals", logo: { spot: "top-right", what: "TEST logo" }, characters: "", stage: "", formats: [] },
  structure: { hooks: [], pacing: "fast", spines: [], endings: [] },
});

// ---------------------------------------------------------------------------
// Regression 1: an ordinary brand with an approved sheet, a saved brand video style and a confirmed video style
// ---------------------------------------------------------------------------

describe("regression 1: eleven confirmed brand items are never capped", () => {
  const detail = {
    video: {
      sheet: { direction: { pace: "calm", captions: "clean", animation: "subtle", transitions: "cuts", look: "natural", music: "upbeat" }, notes: ["TEST warm light, close shots"], at: AT },
      brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark", captions: { position: "bottom", size: "m", box: true, uppercase: false, preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 },
    },
    videoStyle: videoStyle(AT),
  };
  const confirmed = existingStylePreferences(detail, WS_A).filter((p) => p.confidence === "confirmed");
  // A professional technique made for the format, competing on the brand's text box and caption case.
  const pro = tech("test-pro-type", { typography: { background: { kind: "none" } }, captions: { case: "upper" } });

  it("the shapes give eleven confirmed items", () => {
    expect(confirmed.map((p) => p.id).sort()).toEqual([
      "brand_detail.video.brand.style.captions", "brand_detail.video.brand.style.text",
      "brand_detail.video.sheet.direction.animation", "brand_detail.video.sheet.direction.captions", "brand_detail.video.sheet.direction.look",
      "brand_detail.video.sheet.direction.pace", "brand_detail.video.sheet.direction.transitions", "brand_detail.video.sheet.notes",
      "brand_detail.videoStyle.identity.logo", "brand_detail.videoStyle.identity.palette", "brand_detail.videoStyle.identity.type",
    ]);
  });

  it("the brand values win typography.background and captions.case, and none of the eleven is removed by a cap", async () => {
    const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", brief: { prompt: "a video" } }, deps({ detail, techniques: [pro] }));
    expect(decision(pkg, "typography.background")!.winner).toMatchObject({ rank: "confirmed_preference", value: { kind: "box", color: "#000000", opacity: 0.72 }, provenance: { entryId: "brand_detail.video.brand.style.text" } });
    expect(decision(pkg, "typography.background")!.losers).toEqual([expect.objectContaining({ rank: "professional_principle", provenance: expect.objectContaining({ entryId: pro.id }) })]);
    expect(decision(pkg, "captions.case")!.winner).toMatchObject({ rank: "confirmed_preference", value: "as_spoken", provenance: { entryId: "brand_detail.video.brand.style.captions" } });
    // All eleven are in the package at the default budget, and nothing ranked was capped.
    expect(ids(pkg.parts.personal_dna)).toEqual(expect.arrayContaining(confirmed.map((p) => p.id)));
    expect(pkg.budget.omitted.filter((o) => o.stage === "cap")).toEqual([]);
    expect(pkg.budget.omitted.map((o) => o.entryId)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^brand_detail\./)]));
  });
});

// ---------------------------------------------------------------------------
// Regression 2: nine stated preferences
// ---------------------------------------------------------------------------

const NINE_PATHS: StyleSpec[] = [
  { audio: { energy: "low" } }, { cta: { kind: "save" } }, { shots: { cameraMovement: "static" } }, { transitions: { frequency: "minimal" } },
  { animation: { motionEffects: "minimal" } }, { color: { grade: "TEST warm" } }, { captions: { wordsPerPage: 3 } }, { typography: { align: "center" } },
];

describe("regression 2: nine stated preferences, one on pace", () => {
  it("none is capped, and the stated slow pace beats the technique's fast pace", async () => {
    // Made in this order, so the slow pace is the last by id (the one a count cap of eight would have cut).
    const others = NINE_PATHS.map((v, i) => prefOf("explicit", `TEST stated ${i}`, v));
    const slow = prefOf("explicit", "TEST stated slow", { pacing: { rhythm: "slow" } });
    const fast = tech("test-fast-pace", { pacing: { rhythm: "fast" } });
    const all = [...others, slow];
    for (const maxChars of [undefined, 1e9]) {
      const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", brief: { prompt: "a video" }, maxChars }, deps({ prefs: all, techniques: [fast] }));
      expect(decision(pkg, "pacing.rhythm")!.winner, String(maxChars)).toMatchObject({ rank: "confirmed_preference", value: "slow", provenance: { entryId: slow.id } });
      expect(ids(pkg.parts.personal_dna).sort(), String(maxChars)).toEqual(all.map((p) => p.id).sort());
      expect(pkg.budget.omitted.filter((o) => o.stage === "cap"), String(maxChars)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// Regression 3: nine temporary preferences for this project
// ---------------------------------------------------------------------------

describe("regression 3: nine temporary preferences for this project", () => {
  it("none is removed at any budget, and their values win", async () => {
    const temps = [...NINE_PATHS, { pacing: { rhythm: "slow" } } as StyleSpec].slice(0, 9).map((v, i) => prefOf("temporary", `TEST this project ${i}`, v));
    // The last by id competes with a stated preference and a technique on the same path.
    const last = prefOf("temporary", "TEST this project slow", { pacing: { rhythm: "slow" } });
    const nine = [...temps.slice(0, 8), last];
    const stated = prefOf("explicit", "TEST stated fast", { pacing: { rhythm: "fast" } });
    const statedEnergy = prefOf("explicit", "TEST stated high energy", { audio: { energy: "high" } });
    const fast = tech("test-fast-pace-2", { pacing: { rhythm: "fast" }, audio: { energy: "medium" } });
    const d = deps({ prefs: [...nine, stated, statedEnergy], techniques: [fast] });
    for (const maxChars of [0, 40, 300, undefined, 1e9]) {
      const pkg = await retrieveEditingContext({ brandId: WS_A, projectId: P1, format: "educational", brief: { prompt: "a video" }, footageSummary: "TEST_FOOTAGE a room", maxChars }, d);
      const label = String(maxChars);
      expect(ids(pkg.parts.personal_dna), label).toEqual(expect.arrayContaining(nine.map((p) => p.id)));
      expect(pkg.budget.omitted.map((o) => o.entryId), label).not.toEqual(expect.arrayContaining([expect.toSatisfy((x: unknown) => nine.some((p) => p.id === x))]));
      expect(decision(pkg, "pacing.rhythm")!.winner, label).toMatchObject({ rank: "project_instruction", value: "slow", provenance: { entryId: last.id } });
      expect(decision(pkg, "audio.energy")!.winner, label).toMatchObject({ rank: "project_instruction", value: "low", provenance: { entryId: nine[0].id } });
    }
  });
});

// ---------------------------------------------------------------------------
// Regression 4: a reference the person chose, with nothing SOCIA could use
// ---------------------------------------------------------------------------

describe("regression 4: a chosen reference without usable characteristics outranks an unchosen one in the industry", () => {
  it("is kept under a tight budget while the unchosen one goes, and the record shows the unchosen one", async () => {
    // Chosen, metadata only: SOCIA could not see it, so it has no characteristics and lends nothing.
    const chosen = refOf("chosen", {
      industry: "fitness", availability: metadataOnly, characteristics: {},
      limitations: ["TEST the account is private, so only the title and the thumbnail could be read for this one."],
    });
    // Unchosen, same industry as the request, same format, short, lends a value.
    const matched = refOf("matched", { industry: "real estate", characteristics: { pacing: { rhythm: "fast" } } });
    const dataOnly = refOf("data", { industry: "real estate", format: null });
    const input: RetrieveInput = { brandId: WS_A, format: "educational", industry: "real estate", referenceIds: [chosen.id], brief: { prompt: "a video" }, footageSummary: "TEST_FOOTAGE a short room tour" };
    const d = deps({ refs: [matched, dataOnly, chosen], techniques: [] });
    const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d);
    const chosenItem = full.parts.competitive.find((i) => i.provenance.entryId === chosen.id)!;
    const matchedItem = full.parts.competitive.find((i) => i.provenance.entryId === matched.id)!;
    expect(chosenItem.style).toBeUndefined();
    expect(matchedItem.text.length).toBeLessThan(chosenItem.text.length);
    const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + chosenItem.text.length }, d);
    expect(ids(pkg.parts.competitive)).toEqual([chosen.id]);
    expect(pkg.budget.omitted).toContainEqual(expect.objectContaining({ entryId: matched.id, rank: "competitive_pattern", role: "winning_value", wins: ["pacing.rhythm"], stage: "budget", reason: expect.stringMatching(/^character budget/) }));
    expect(pkg.budget.omitted).toContainEqual(expect.objectContaining({ entryId: dataOnly.id, rank: null, role: "supporting", stage: "budget" }));
    expect(pkg.budget.omitted.map((o) => o.entryId)).not.toContain(chosen.id);
    // With no room at all it goes, recorded at its real rank (a reference: competitive_pattern, as the unchosen one), after everything below it.
    const none = await retrieveEditingContext({ ...input, maxChars: 0 }, d);
    expect(none.budget.omitted).toContainEqual(expect.objectContaining({ entryId: chosen.id, rank: "competitive_pattern", role: "ranked_note", stage: "budget" }));
  });
});

// ---------------------------------------------------------------------------
// Regression 5: a technique named in the person's own words, with no value
// ---------------------------------------------------------------------------

describe("regression 5: a technique the person named, with no value, outranks supporting text", () => {
  it("is kept under a tight budget while the footage, transcript, audience and SOCIA's text go", async () => {
    // Made for another format: it applies because the person named it.
    const named = tech("test-hero-shot-first", {}, { name: "TEST hero shot first", formats: ["pov"], description: `TEST open on the hero shot, ${"then the rest in order ".repeat(3)}` });
    const input: RetrieveInput = {
      brandId: WS_A, format: "educational", industry: "cafe", audience: "TEST people who like coffee",
      brief: { prompt: "start with the test hero shot first please", guide: "TEST_GUIDE keep it tight", expanded: "TEST_EXPANDED a tight edit" },
      footageSummary: "TEST_FOOTAGE a cafe", transcript: "TEST we open at seven",
    };
    const d = deps({ techniques: [named] });
    const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d);
    const item = full.parts.professional.find((i) => i.provenance.entryId === named.id)!;
    expect(item.style).toBeUndefined();
    const supporting = [...full.parts.footage_analysis, ...full.parts.dialogue, ...full.parts.brand, ...full.parts.socia_guidance];
    expect(supporting).toHaveLength(5);
    for (const s of supporting) expect(s.text.length).toBeLessThan(item.text.length);
    const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + item.text.length }, d);
    expect(ids(pkg.parts.professional)).toEqual([named.id]);
    expect(pkg.budget.omitted.map((o) => [o.part, o.rank, o.role, o.stage])).toEqual(expect.arrayContaining(supporting.map((s) => [s.part, null, "supporting", "budget"])));
    expect(pkg.budget.omitted.map((o) => o.entryId)).not.toContain(named.id);
    // With no room at all it goes, recorded at its real rank (a technique: its evidence, professional_principle).
    const none = await retrieveEditingContext({ ...input, maxChars: 0 }, d);
    expect(none.budget.omitted).toContainEqual(expect.objectContaining({ entryId: named.id, rank: "professional_principle", role: "ranked_note", stage: "budget" }));
  });
});

// ---------------------------------------------------------------------------
// Regression 9: a chosen reference (or a named technique) whose value lost to a confirmed preference
// ---------------------------------------------------------------------------

describe("regression 9: a chosen reference or a named technique whose value lost never stays while the winner goes", () => {
  // The chosen reference ranks competitive_pattern and the named technique professional_principle, in the conflicts and
  // for removal alike, so the confirmed preference that beats them ranks above them and outlives them.
  const stated = prefOf("explicit", "TEST stated slow", { pacing: { rhythm: "slow" } });
  const chosen = refOf("chosen_fast", {
    characteristics: { pacing: { rhythm: "fast" } },
    observations: [{ fromSec: 0, toSec: 2, kind: "shot", text: "TEST a quick run of close shots of the counter", basis: "described" }],
  });
  const named = tech("test-quick-cut-opener", { pacing: { rhythm: "fast" } }, { name: "TEST quick cut opener", description: `TEST open on quick cuts, ${"one after another ".repeat(3)}` });
  const cases: { label: string; loser: string; lostAt: ConflictRank; part: "competitive" | "professional"; input: RetrieveInput; d: RetrievalDeps }[] = [
    { label: "chosen reference", loser: chosen.id, lostAt: "competitive_pattern", part: "competitive", input: { brandId: WS_A, format: "educational", referenceIds: [chosen.id], brief: { prompt: "a video" } }, d: deps({ prefs: [stated], refs: [chosen], techniques: [] }) },
    { label: "named technique", loser: named.id, lostAt: "professional_principle", part: "professional", input: { brandId: WS_A, format: "educational", brief: { prompt: "use the test quick cut opener" } }, d: deps({ prefs: [stated], techniques: [named] }) },
  ];

  for (const { label, loser, lostAt, part, input, d } of cases) {
    it(`${label}: the budget removes the losing value first, never the confirmed winner alone`, async () => {
      const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d);
      const dec = decision(full, "pacing.rhythm")!;
      expect(dec.winner).toMatchObject({ rank: "confirmed_preference", value: "slow", provenance: { entryId: stated.id } });
      expect(dec.losers).toEqual([expect.objectContaining({ value: "fast", provenance: expect.objectContaining({ entryId: loser }) })]);
      const loserItem = full.parts[part].find((i) => i.provenance.entryId === loser)!;
      const statedItem = full.parts.personal_dna.find((i) => i.provenance.entryId === stated.id)!;
      expect(statedItem.text.length).toBeLessThan(loserItem.text.length);

      // Room for the mandatory items and either one: the winner stays, the value it beat goes.
      for (const room of [loserItem.text.length, statedItem.text.length]) {
        const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + room }, d);
        expect(ids(pkg.parts.personal_dna), `${room}`).toEqual([stated.id]);
        expect(ids(pkg.parts[part]), `${room}`).toEqual([]);
        expect(pkg.budget.omitted, `${room}`).toEqual([expect.objectContaining({ entryId: loser, rank: lostAt, role: "losing_value", wins: [], stage: "budget" })]);
        expect(pkg.decisions).toEqual(full.decisions);
      }
      // Room for both: both stay. No room: both go, the winner last.
      const both = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + loserItem.text.length + statedItem.text.length }, d);
      expect([...ids(both.parts.personal_dna), ...ids(both.parts[part])]).toEqual([stated.id, loser]);
      const none = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars }, d);
      expect(none.budget.omitted.map((o) => o.entryId)).toEqual([stated.id, loser]);
    });
  }
});

// ---------------------------------------------------------------------------
// Regression 10: the reviewer's case. A value that beat a chosen reference never lifts its item above a confirmed
// preference or a named technique: removal is by real rank.
// ---------------------------------------------------------------------------

describe("regression 10: a winner over a chosen reference is removed by its real rank, not the reference's", () => {
  const stated = prefOf("explicit", `TEST stated low energy ${"kept when approving ".repeat(3)}`, { audio: { energy: "low" } });
  const named = tech("test-quick-cut-opener", { transitions: { frequency: "minimal" } }, { name: "TEST quick cut opener", description: `TEST open on quick cuts, ${"one after another ".repeat(4)}` });
  const chosen = refOf("chosen_fast", {
    characteristics: { pacing: { rhythm: "fast" } },
    observations: [{ fromSec: 0, toSec: 2, kind: "shot", text: "TEST a quick run of close shots of the counter", basis: "described" }],
  });
  const winners: { label: string; id: string; rank: ConflictRank; d: RetrievalDeps }[] = [];
  {
    const observed = prefOf("observed", "TEST slow", { pacing: { rhythm: "slow" } });
    winners.push({ label: "observed preference", id: observed.id, rank: "observed_preference", d: deps({ prefs: [stated, observed], refs: [chosen], techniques: [named] }) });
    const principle = tech("test-slow", { pacing: { rhythm: "slow" } }, { name: "TEST slow", description: "TEST slow." });
    winners.push({ label: "professional principle", id: principle.id, rank: "professional_principle", d: deps({ prefs: [stated], refs: [chosen], techniques: [named, principle] }) });
  }
  const input: RetrieveInput = { brandId: WS_A, format: "educational", referenceIds: [chosen.id], brief: { prompt: "use the test quick cut opener" } };

  for (const w of winners) {
    it(`${w.label}: never kept while the confirmed preference or the named technique goes, at any budget`, async () => {
      // The ranks, from what each item is (not from retrieve.ts).
      const RANK = new Map<string, ConflictRank>([[stated.id, "confirmed_preference"], [named.id, "professional_principle"], [chosen.id, "competitive_pattern"], [w.id, w.rank]]);
      const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, w.d);
      expect(decision(full, "pacing.rhythm")!.winner).toMatchObject({ rank: w.rank, value: "slow", provenance: { entryId: w.id } });
      expect(decision(full, "pacing.rhythm")!.losers).toEqual([expect.objectContaining({ rank: "competitive_pattern", provenance: expect.objectContaining({ entryId: chosen.id }) })]);
      const winnerItem = everyItem(full).find((i) => i.provenance.entryId === w.id)!;
      const span = full.stats.chars - full.budget.mandatoryChars;
      const rooms = [winnerItem.text.length, ...Array.from({ length: Math.ceil(span / 5) + 1 }, (_, k) => k * 5)];
      let winnerAlone = 0;
      for (const room of rooms) {
        const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + room }, w.d);
        const kept = everyItem(pkg).map((i) => i.provenance.entryId).filter((x): x is string => !!x && RANK.has(x));
        const gone = pkg.budget.omitted.map((o) => o.entryId).filter((x): x is string => !!x && RANK.has(x));
        const top = Math.min(...gone.map((x) => rankIndex(RANK.get(x)!)));
        expect(kept.filter((x) => rankIndex(RANK.get(x)!) > top).map((x) => `${x} (${RANK.get(x)})`), `room ${room}`).toEqual([]);
        if (kept.includes(w.id)) expect(kept, `room ${room}`).toEqual(expect.arrayContaining([stated.id, named.id]));
        if (kept.includes(w.id) && gone.includes(chosen.id)) winnerAlone++;
        expect(pkg.decisions).toEqual(full.decisions);
      }
      // The regime the reviewer named is reached: the winner kept, the chosen reference it beat removed.
      expect(winnerAlone).toBeGreaterThan(0);
    });
  }
});

// ---------------------------------------------------------------------------
// Regression 11: what the person chose or named comes first within its own rank
// ---------------------------------------------------------------------------

describe("regression 11: a chosen reference or a named technique comes before every unchosen item of its rank, in the conflicts and for removal", () => {
  const cases: { label: string; first: string; second: string; rank: ConflictRank; input: RetrieveInput; d: RetrievalDeps }[] = [];
  {
    // A named technique whose evidence is a hypothesis, made for another format, against an inferred preference (also a hypothesis).
    const namedGuess = tech("test-guess-fast", { pacing: { rhythm: "fast" } }, { name: "TEST guess fast", formats: ["pov"], evidenceClass: "hypothesis", description: "TEST guess." });
    const inferred = prefOf("inferred", "TEST inferred slow", { pacing: { rhythm: "slow" } });
    cases.push({ label: "named technique over an inferred preference", first: namedGuess.id, second: inferred.id, rank: "hypothesis", input: { brandId: WS_A, format: "educational", brief: { prompt: "try the test guess fast" } }, d: deps({ prefs: [inferred], techniques: [namedGuess] }) });
  }
  {
    // A chosen reference against an unchosen one in the request's format with a shorter address (the address alone would put it second).
    const picked = refOf("z_picked", { characteristics: { pacing: { rhythm: "fast" } } });
    const other = refOf("a_other", { characteristics: { pacing: { rhythm: "slow" } } });
    cases.push({ label: "chosen reference over an unchosen one", first: picked.id, second: other.id, rank: "competitive_pattern", input: { brandId: WS_A, format: "educational", referenceIds: [picked.id], brief: { prompt: "a video" } }, d: deps({ refs: [other, picked], techniques: [] }) });
  }
  for (const { label, first, second, rank, input, d } of cases) {
    it(label, async () => {
      const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d);
      expect(decision(full, "pacing.rhythm")!.winner, label).toMatchObject({ rank, provenance: { entryId: first } });
      expect(decision(full, "pacing.rhythm")!.losers, label).toEqual([expect.objectContaining({ rank, provenance: expect.objectContaining({ entryId: second }) })]);
      const len = (id: string) => everyItem(full).find((i) => i.provenance.entryId === id)!.text.length;
      const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + Math.max(len(first), len(second)) }, d);
      expect(everyItem(pkg).map((i) => i.provenance.entryId).filter((x) => x === first || x === second), label).toEqual([first]);
      // Both go at no room, each recorded at the one rank it has, the chosen one strongest.
      const none = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars }, d);
      expect(none.budget.omitted.filter((o) => o.entryId === first || o.entryId === second).map((o) => [o.entryId, o.rank]), label).toEqual([[first, rank], [second, rank]]);
    });
  }
});

// ---------------------------------------------------------------------------
// Regression 12: no ranked item's text is shortened (step 2 of the PR #444 fix)
// ---------------------------------------------------------------------------

/** Whitespace collapsed and double quotes softened, as the package quotes outside text. */
const norm = (s: string) => s.replace(/\s+/g, " ").replace(/"/g, "'").trim();

describe("regression 12: a ranked item's text and the objective are kept whole, never cut silently", () => {
  // Three notes the person kept when approving the style sheet, 461 characters once joined (each under the sheet's 200).
  const notes = [`TEST ${"keep the warm window light ".repeat(5)}`.trim(), `TEST ${"close shots of hands at work ".repeat(5)}`.trim(), `TEST ${"no music under the talking parts ".repeat(5)}`.trim()];
  const detail = { video: { sheet: { direction: {}, notes, at: AT } } };
  const sheetNote = existingStylePreferences(detail, WS_A).find((p) => p.id === "brand_detail.video.sheet.notes")!;
  const objective = `TEST ${"more table bookings on weekday evenings from people who live nearby ".repeat(7)}`.trim();
  const selected = tech("test-long-selected", { pacing: { rhythm: "slow" } }, {
    description: `TEST ${"hold each shot until the action inside it has finished ".repeat(6)}`.trim(),
    avoidCases: [`TEST ${"when the footage is already fast and the person asked for energy ".repeat(2)}`.trim(), "TEST when the speaker is mid sentence"],
  });
  const longObs = Array.from({ length: 6 }, (_, k) => ({ fromSec: k, toSec: k + 1, kind: "shot" as const, text: `TEST observation ${k} ${"of a slow push in on the plate ".repeat(7)}`.trim(), basis: "described" as const }));
  const chosen = refOf("long_chosen", { characteristics: { pacing: { rhythm: "fast" } }, observations: longObs, limitations: [`TEST ${"the account hides its view counts so performance is unknown ".repeat(4)}`.trim()] });
  const dataOnly = refOf("long_data", { format: null, characteristics: { pacing: { rhythm: "fast" } }, observations: longObs });
  const input: RetrieveInput = { brandId: WS_A, format: "educational", objective, referenceIds: [chosen.id], brief: { prompt: "a video" } };
  const d = deps({ detail, techniques: [selected], refs: [chosen, dataOnly] });

  it("the fixture is long enough to have been cut", () => {
    expect(sheetNote.text!.length).toBe(461);
    expect(objective.length).toBeGreaterThan(300);
    expect(selected.description.length).toBeGreaterThan(180);
    expect(selected.avoidCases[0].length).toBeGreaterThan(100);
    expect(longObs[0].text.length).toBeGreaterThan(160);
    expect(chosen.limitations[0].length).toBeGreaterThan(160);
  });

  for (const maxChars of [1e9, undefined]) {
    it(`at ${maxChars ?? "the default"} budget every kept ranked item holds its source text whole`, async () => {
      const pkg = await retrieveEditingContext({ ...input, maxChars }, d);
      const sources: [string, string[]][] = [
        [sheetNote.id, [sheetNote.text!]],
        [selected.id, [selected.description, ...selected.avoidCases]],
        [chosen.id, [...longObs.map((o) => o.text), ...chosen.limitations]],
      ];
      for (const [id, texts] of sources) {
        const kept = everyItem(pkg).find((i) => i.provenance.entryId === id);
        // Kept whole, or removed whole and on the record: never in the package shortened.
        if (!kept) { expect(pkg.budget.omitted.map((o) => o.entryId), id).toContain(id); continue; }
        for (const t of texts) expect(norm(kept.text), id).toContain(norm(t));
      }
      expect(everyItem(pkg).some((i) => i.provenance.entryId === sheetNote.id)).toBe(true);
    });
  }

  it("the objective (the person's own text) is never cut, at any budget", async () => {
    for (const maxChars of [0, 100, undefined, 1e9]) {
      const pkg = await retrieveEditingContext({ ...input, maxChars }, d);
      expect(pkg.parts.business_objectives.map((i) => i.text), String(maxChars)).toEqual([`Objective: ${objective}`]);
    }
  });

  it("supporting text may still be shortened: a reference listed as data quotes four observations, each cut to 160", async () => {
    const pkg = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d);
    const item = pkg.parts.competitive.find((i) => i.provenance.entryId === dataOnly.id)!;
    expect(item.style).toBeUndefined();
    expect(item.text).not.toContain(norm(longObs[0].text));
    expect(item.text).not.toContain("TEST observation 4");
  });
});

// ---------------------------------------------------------------------------
// Regression 13: a reference the person chose never vanishes
// ---------------------------------------------------------------------------

describe("regression 13: a chosen reference that cannot be used is named in a constraint", () => {
  it("an outdated one, an unknown id and another brand's id each say they were chosen and why they could not be used", async () => {
    const outdated = refOf("chosen_old", { characteristics: { pacing: { rhythm: "fast" } }, analysisStatus: "outdated" });
    const theirs = refOf("chosen_other_brand", { characteristics: { pacing: { rhythm: "fast" } } }, WS_B);
    const unknown = "99999999-0000-4000-8000-000000000999";
    const fine = refOf("chosen_fine", { characteristics: { pacing: { rhythm: "slow" } } });
    const input: RetrieveInput = { brandId: WS_A, format: "educational", referenceIds: [unknown, outdated.id, theirs.id, fine.id], brief: { prompt: "a video" } };
    for (const maxChars of [1e9, 0]) {
      const pkg = await retrieveEditingContext({ ...input, maxChars }, deps({ refs: [outdated, theirs, fine], techniques: [] }));
      const named = (id: string) => pkg.constraints.filter((c) => c.provenance.entryId === id && c.provenance.library === "references");
      expect(named(outdated.id), String(maxChars)).toEqual([expect.objectContaining({ kind: "missing_data", text: expect.stringMatching(/^A reference the person chose for this edit \(@TEST_chosen_old\) could not be used: its analysis is outdated/) })]);
      expect(named(unknown), String(maxChars)).toEqual([expect.objectContaining({ kind: "missing_data", text: `A reference the person chose for this edit (${unknown}) could not be used: no reference with this id is in this brand's references. Nothing from it is in this package.` })]);
      // Another brand's row is not read: it is named by the id the person sent, as an unknown one.
      expect(named(theirs.id), String(maxChars)).toEqual([expect.objectContaining({ text: `A reference the person chose for this edit (${theirs.id}) could not be used: no reference with this id is in this brand's references. Nothing from it is in this package.` })]);
      expect(pkg.constraints.map((c) => c.text).join(" ")).not.toContain("TEST_chosen_other_brand");
      // The usable one is not named as unusable, and nothing of the others is an item.
      expect(named(fine.id).filter((c) => c.text.includes("could not be used"))).toEqual([]);
      expect(everyItem(pkg).map((i) => i.provenance.entryId)).not.toEqual(expect.arrayContaining([expect.toSatisfy((x: unknown) => x === outdated.id || x === theirs.id || x === unknown)]));
    }
  });

  it("when the references cannot be read, a chosen one says so", async () => {
    const id = "99999999-0000-4000-8000-000000000998";
    const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", referenceIds: [id], brief: { prompt: "a video" } }, { ...deps({ techniques: [] }), loadReferences: async () => { throw new Error("TEST down"); } });
    expect(pkg.constraints).toContainEqual(expect.objectContaining({ text: `A reference the person chose for this edit (${id}) could not be used: the references could not be read. Nothing from it is in this package.` }));
  });
});

// ---------------------------------------------------------------------------
// Regression 14: the evidence cap follows rank
// ---------------------------------------------------------------------------

describe("regression 14: the evidence list is capped in rank order, not build order", () => {
  it("a named technique's evidence is listed while inferred preferences (lower rank) fill the rest", async () => {
    const ev = (i: number) => [{ kind: "inferred" as const, source: `TEST inferred source ${i}`, note: `TEST inferred note ${i}` }];
    const inferred = Array.from({ length: 25 }, (_, i) => prefOf("inferred", `TEST inferred ${i}`, NINE_PATHS[i % NINE_PATHS.length], { evidence: ev(i) }));
    const namedEv = { kind: "professional_principle" as const, source: "TEST named technique source", note: "TEST why the named technique works" };
    const named = tech("test-evidence-first", {}, { name: "TEST evidence first", evidence: [namedEv] });
    const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", brief: { prompt: "use the test evidence first" }, maxChars: 1e9 }, deps({ prefs: inferred, techniques: [named] }));
    // Everything is kept, so only the evidence cap decides.
    expect(pkg.budget.omitted).toEqual([]);
    expect(pkg.evidence).toHaveLength(20);
    expect(pkg.evidence[0]).toEqual(namedEv);
    expect(pkg.evidence.slice(1).every((e) => e.source.startsWith("TEST inferred source"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Regression 8: a budget that is not a budget
// ---------------------------------------------------------------------------

describe("regression 8: an invalid budget falls back to the default, on the record", () => {
  it("NaN, -1 and Infinity use the default and say so", async () => {
    const prefs = Array.from({ length: 30 }, (_, i) => prefOf("observed", `TEST observed ${i} ${"with a long name ".repeat(5)}`, NINE_PATHS[i % NINE_PATHS.length]));
    const d = deps({ prefs });
    const input: RetrieveInput = { brandId: WS_A, format: "educational", brief: { prompt: "a video" } };
    const base = await retrieveEditingContext(input, d);
    expect(base.budget).toMatchObject({ maxChars: DEFAULT_MAX_CHARS, invalidMaxChars: null });
    for (const maxChars of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      const pkg = await retrieveEditingContext({ ...input, maxChars }, d);
      expect(pkg.budget, String(maxChars)).toMatchObject({ maxChars: DEFAULT_MAX_CHARS, invalidMaxChars: String(maxChars) });
      expect(pkg.constraints, String(maxChars)).toContainEqual({
        kind: "missing_data", text: `The context budget given (${String(maxChars)}) is not a finite number of zero or more, so the default of ${DEFAULT_MAX_CHARS} characters was used.`,
        provenance: { library: "request", source: "maxChars", evidence: "missing", confidence: "unknown" },
      });
      expect(pkg.budget.omitted).toEqual(base.budget.omitted);
      expect(pkg.stats.chars).toBeLessThanOrEqual(DEFAULT_MAX_CHARS);
    }
    // The default bit here, so using it is visible in what was left out.
    expect(base.budget.omitted.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 6. Property: generated packages with every kind of item, every budget, shuffled loaders, varied free text
// ---------------------------------------------------------------------------

/** mulberry32: a small seeded generator, so every run makes the same cases. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}
type Rng = ReturnType<typeof rng>;
function shuffled<T>(xs: readonly T[], r: Rng): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = r.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

const VALUES: ((r: Rng) => StyleSpec)[] = [
  (r) => ({ pacing: { rhythm: r.pick(["slow", "steady", "fast"] as const) } }),
  (r) => ({ audio: { energy: r.pick(["low", "medium", "high"] as const) } }),
  (r) => ({ cta: { kind: r.pick(["follow", "comment", "save"] as const) } }),
  (r) => ({ shots: { cameraMovement: r.pick(["static", "handheld", "smooth"] as const) } }),
  (r) => ({ transitions: { frequency: r.pick(["minimal", "moderate", "frequent"] as const) } }),
  (r) => ({ animation: { motionEffects: r.pick(["none", "minimal", "frequent"] as const) } }),
];
const valueOf = (r: Rng): StyleSpec => r.pick(VALUES)(r);
const styleOf = (r: Rng, max: number): StyleSpec => Object.assign({}, ...Array.from({ length: r.int(max + 1) }, () => valueOf(r)));
const capIds = (status: string) => Object.entries(CAPABILITIES).filter(([, c]) => c.status === status).map(([id]) => id);
const NONE_CAP = capIds("none")[0];
const PARTIAL_CAP = capIds("partial")[0];
const NAME_WORDS = ["apple", "pear", "plum"];
const INDUSTRIES = [null, "real estate", "restaurant", "fitness", "luxury real estate"];
/** Objectives of one length: the objective is a mandatory item, so only its words may vary between free-text variants. */
const OBJECTIVES = ["TEST grow real estate leads", "TEST grow restaurant visits", "TEST fast slow steady calm!"].map((o) => `${o} ${"over the whole season ".repeat(16)}`.trim());
const OBS = (count: number) => Array.from({ length: count }, (_, k) => ({ fromSec: k, toSec: k + 1, kind: "shot" as const, text: `TEST observation ${k} ${"of a careful shot ".repeat((1 + (k % 3)) * 4)}`, basis: "described" as const }));

/** What the item is, from how the generator made it: an oracle that does not read retrieve.ts. */
type Expected = { rank: ConflictRank | null; mandatory: boolean; protected: boolean; chosen: boolean; value: { rank: ConflictRank; style: StyleSpec } | null };

type Case = {
  input: RetrieveInput; prefs: Preference[]; techniques: Technique[]; refs: ReferenceVideo[]; patterns: BrandPattern[]; detail: unknown;
  oracle: Map<string, Expected>; excluded: Set<string>; rejections: StyleSpec[]; decoys: string[];
  /** For every ranked item, the source texts its package text must hold whole (nothing ranked is shortened). */
  sources: Map<string, string[]>;
};

const pattern = (id: string, ws: string, r: Rng): BrandPattern => ({
  id, workspaceId: ws, key: `scan:${id}`, source: "scan", niche: r.pick(["real estate", "restaurant", null]), category: "process", platform: "any",
  technique: `TEST pattern ${id}`, summary: `TEST summary ${"of what the videos did ".repeat(1 + r.int(4))}`, characteristics: {}, appliesTo: [r.pick(["real estate", "restaurant", "any"])],
  evidence: [], observed: { reels: 5, accounts: 3, measured: 2, medianMultiplier: null }, confidence: r.pick(["high", "medium", "low"] as const), limitations: [], verifiedAt: AT,
  ...(r.chance(0.5) ? { explanation: `TEST maybe it works because ${"of the pace ".repeat(1 + r.int(3))}`, explanationBasis: "hypothesis" as const } : {}),
});

/** Free text that must not change anything ranked: industry, objective (same length), audience, footage summary, guide, expanded. */
function freeText(r: Rng, c: { decoys: string[]; refOnly: string[] }, objective: boolean): Partial<RetrieveInput> & { guide?: string; expanded?: string } {
  const noise = () => `${r.pick(["fast", "slow", "real estate", "restaurant", "calm"])} ${r.pick([...c.decoys, ...c.refOnly, "a tour"])} `.repeat(1 + r.int(6));
  return {
    industry: r.pick(INDUSTRIES),
    ...(objective ? { objective: r.pick(OBJECTIVES) } : {}),
    ...(r.chance(0.6) ? { audience: `TEST audience ${noise()}` } : {}),
    ...(r.chance(0.6) ? { footageSummary: `TEST_FOOTAGE ${noise()}` } : {}),
    ...(r.chance(0.6) ? { guide: `TEST_GUIDE ${noise()}` } : {}),
    ...(r.chance(0.6) ? { expanded: `TEST_EXPANDED ${noise()}` } : {}),
  };
}
const withFree = (input: RetrieveInput, f: ReturnType<typeof freeText>): RetrieveInput => {
  const { guide, expanded, ...rest } = f;
  const base: RetrieveInput = { ...input, industry: null, objective: undefined, audience: undefined, footageSummary: undefined, ...rest };
  return { ...base, brief: { prompt: input.brief!.prompt, ...(guide ? { guide } : {}), ...(expanded ? { expanded } : {}) } };
};

function generate(seed: number): Case {
  const r = rng(seed);
  const oracle = new Map<string, Expected>();
  const sources = new Map<string, string[]>();
  const excluded = new Set<string>();
  const rejections: StyleSpec[] = [];
  const name = (base: string) => `${base}${" and a longer name".repeat(r.int(4))}`;
  const put = (id: string, rank: ConflictRank | null, o: Partial<Expected> = {}) => oracle.set(id, { rank, mandatory: false, protected: false, chosen: false, value: null, ...o });

  // Library 1: every kind, with the ones that must not be retrieved.
  const prefs: Preference[] = [];
  const addPref = (kind: Kind, rank: ConflictRank, n: number, over: Partial<PreferenceInput> = {}, ws = WS_A, keep = true) => {
    for (let i = 0; i < n; i++) {
      const v = valueOf(r);
      const p = prefOf(kind, name(`TEST gen ${seed} ${kind} ${i}`), v, over, ws);
      prefs.push(p);
      if (!keep) excluded.add(p.id);
      else { put(p.id, rank, { mandatory: rank === "project_instruction", protected: kind === "explicit" || kind === "temporary", value: { rank, style: v } }); sources.set(p.id, [p.name]); }
    }
  };
  addPref("explicit", "confirmed_preference", r.int(12));
  addPref("observed", "observed_preference", r.int(4));
  addPref("inferred", "hypothesis", r.int(4));
  addPref("temporary", "project_instruction", r.int(11));
  addPref("temporary", "project_instruction", r.int(3), { projectId: P2 }, WS_A, false);
  addPref("explicit", "confirmed_preference", r.int(3), {}, WS_B, false);
  for (let i = r.int(4); i > 0; i--) {
    const v = valueOf(r);
    const p = prefOf("rejected", `TEST gen ${seed} rejected ${i}`, v);
    prefs.push(p); rejections.push(v); excluded.add(p.id);
  }

  // The brand's existing style: an approved sheet (values and notes), a saved brand video style, a video style read (confirmed or not).
  const detail: Record<string, unknown> = {};
  const video: Record<string, unknown> = {};
  if (r.chance(0.6)) {
    const direction: Record<string, string> = {};
    if (r.chance(0.6)) direction.pace = r.pick(["calm", "steady", "fast"]);
    if (r.chance(0.5)) direction.animation = r.pick(["none", "subtle", "lots"]);
    if (r.chance(0.5)) direction.transitions = r.pick(["cuts", "smooth", "punchy"]);
    if (r.chance(0.4)) direction.music = r.pick(["calm", "upbeat"]);
    const notes = Array.from({ length: r.int(4) }, (_, k) => `TEST sheet note ${seed}.${k}${" kept when approving".repeat(r.int(6) * 2)}`);
    video.sheet = { direction, notes, at: AT };
  }
  if (r.chance(0.5)) video.brand = { style: { font: r.pick(["anton", "inter"]), accent: "#5b4bd6", textBox: r.pick(["dark", "none", "light"]), captions: { position: "bottom", size: "m", box: r.chance(0.5), uppercase: r.chance(0.5), preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 };
  if (Object.keys(video).length) detail.video = video;
  if (r.chance(0.5)) detail.videoStyle = videoStyle(r.chance(0.5) ? AT : null);
  for (const p of existingStylePreferences(detail, WS_A)) {
    const rank: ConflictRank = p.confidence === "confirmed" ? "confirmed_preference" : "observed_preference";
    put(p.id, rank, { protected: p.confidence === "confirmed", value: p.value ? { rank, style: p.value } : null });
    sources.set(p.id, [p.name, ...(p.text ? [p.text] : [])]);
  }

  // Library 2: selected by format, named in the person's words (with or without a value, any format), listed for reference, and decoys.
  const techniques: Technique[] = [];
  const techRank = (t: Technique): ConflictRank => (t.evidenceClass === "hypothesis" ? "hypothesis" : "professional_principle");
  const lends = (t: Technique) => Object.keys(t.style).length > 0 && canExecute(t).executable;
  for (let i = r.int(5); i > 0; i--) {
    const t = tech(`test-sel-${seed}-${i}`, styleOf(r, 2), { evidenceClass: r.pick(["professional_principle", "hypothesis"] as const), capabilities: r.pick([[], [], [PARTIAL_CAP], [NONE_CAP]]) });
    techniques.push(t);
    put(t.id, techRank(t), { value: lends(t) ? { rank: techRank(t), style: t.style } : null });
    sources.set(t.id, [t.description, ...t.avoidCases]);
  }
  const namedNames: string[] = [];
  for (let i = r.int(4); i > 0; i--) {
    const nm = `TEST named ${NAME_WORDS[i - 1]} ${seed}`;
    const t = tech(`test-named-${seed}-${i}`, r.chance(0.5) ? {} : styleOf(r, 1), { name: nm, formats: r.pick([["pov"], ["educational"], []]), evidenceClass: r.pick(["professional_principle", "hypothesis"] as const), description: `TEST named ${"technique ".repeat((1 + r.int(8)) * 3)}` });
    techniques.push(t); namedNames.push(nm);
    // One rank per item: a named technique ranks as a technique (its evidence), value or not; naming it is the tie term.
    put(t.id, techRank(t), { protected: true, chosen: true, value: lends(t) ? { rank: techRank(t), style: t.style } : null });
    sources.set(t.id, [t.description, ...t.avoidCases]);
  }
  const refOnly: string[] = [];
  for (let i = r.int(13); i > 0; i--) {
    const t = tech(`test-ref-${seed}-${i}`, styleOf(r, 1), { formats: [], industries: r.pick([[], ["real estate"], ["restaurant"]]), description: `TEST reference only ${"for a real estate tour ".repeat(r.int(4))}` });
    techniques.push(t); refOnly.push(t.name);
    put(t.id, null);
  }
  const decoys: string[] = [];
  for (let i = r.int(3); i > 0; i--) {
    const t = tech(`test-decoy-${seed}-${i}`, valueOf(r), { formats: ["pov"], name: `TEST decoy ${NAME_WORDS[i - 1]} ${seed}` });
    techniques.push(t); decoys.push(t.name); excluded.add(t.id);
  }

  // Library 3: chosen references (with nothing usable, with characteristics, in another format), references that lend, data only, and ones never retrieved.
  const refs: ReferenceVideo[] = [];
  const chosenIds: string[] = [];
  const industry = () => r.pick(INDUSTRIES.slice(1));
  for (let i = r.int(4); i > 0; i--) {
    const kind = r.pick(["none", "chars", "other_format"] as const);
    const style = kind === "none" ? {} : styleOf(r, 2);
    const x = refOf(`chosen_${seed}_${i}`, kind === "none"
      ? { availability: metadataOnly, industry: industry(), limitations: [`TEST private account ${"only the title could be read ".repeat((1 + r.int(3)) * 3)}`] }
      : { characteristics: style, format: kind === "other_format" ? "pov" : "educational", industry: industry(), observations: OBS(r.int(4) * 2) });
    refs.push(x); chosenIds.push(x.id);
    // One rank per item: a chosen reference ranks as a reference (competitive_pattern), value or not; choosing it is the tie term.
    put(x.id, "competitive_pattern", { protected: true, chosen: true, value: Object.keys(style).length ? { rank: "competitive_pattern", style } : null });
    sources.set(x.id, [...x.limitations, ...x.observations.map((o) => o.text)]);
  }
  for (let i = r.int(5); i > 0; i--) {
    const style = styleOf(r, 2);
    const x = refOf(`lend_${seed}_${i}`, { characteristics: style, industry: industry(), observations: OBS(r.int(4)) });
    refs.push(x);
    put(x.id, Object.keys(style).length ? "competitive_pattern" : null, { value: Object.keys(style).length ? { rank: "competitive_pattern", style } : null });
    if (Object.keys(style).length) sources.set(x.id, [...x.limitations, ...x.observations.map((o) => o.text)]);
  }
  for (let i = r.int(11); i > 0; i--) {
    const x = refOf(`data_${seed}_${i}`, { format: null, characteristics: styleOf(r, 1), industry: industry(), observations: OBS(r.int(3)), relevance: r.chance(0.5) ? { score: r.next(), basis: "TEST" } : null });
    refs.push(x); put(x.id, null);
  }
  for (let i = r.int(2); i > 0; i--) { const x = refOf(`pov_${seed}_${i}`, { format: "pov", characteristics: valueOf(r) }); refs.push(x); excluded.add(x.id); }
  for (let i = r.int(2); i > 0; i--) { const x = refOf(`b_${seed}_${i}`, { characteristics: valueOf(r) }, WS_B); refs.push(x); excluded.add(x.id); }
  for (let i = r.int(2); i > 0; i--) { const x = refOf(`old_${seed}_${i}`, { characteristics: valueOf(r), analysisStatus: "outdated" }); refs.push(x); excluded.add(x.id); }

  const patterns: BrandPattern[] = [];
  for (let i = r.int(7); i > 0; i--) { const p = pattern(`pat-${seed}-${i}`, WS_A, r); patterns.push(p); put(p.id!, null); }
  for (let i = r.int(2); i > 0; i--) { const p = pattern(`patb-${seed}-${i}`, WS_B, r); patterns.push(p); excluded.add(p.id!); }

  const overrides = r.chance(0.4) ? valueOf(r) : null;
  const prompt = ["TEST a video", ...namedNames.map((n) => `use ${n}`)].join(", ");
  const input0: RetrieveInput = {
    brandId: WS_A, format: "educational", projectId: P1, platform: r.pick([null, "instagram"] as const), referenceIds: chosenIds,
    brief: { prompt }, ...(overrides ? { projectOverrides: overrides } : {}), ...(r.chance(0.3) ? { transcript: `TEST said ${"words ".repeat(r.int(40))}` } : {}),
  };
  const input = withFree(input0, freeText(r, { decoys, refOnly }, r.chance(0.5)));
  return { input, prefs, techniques, refs, patterns, detail: Object.keys(detail).length ? detail : undefined, oracle, excluded, rejections, decoys, sources };
}

const depsOf = (c: Case, r?: Rng, sequential = false): RetrievalDeps => ({
  ...deps({ prefs: r ? shuffled(c.prefs, r) : c.prefs, techniques: r ? shuffled(c.techniques, r) : c.techniques, refs: r ? shuffled(c.refs, r) : c.refs, patterns: r ? shuffled(c.patterns, r) : c.patterns, detail: c.detail }),
  sequential,
});

const isAttached = (i: PackageItem) => i.part === "capabilities" || (i.provenance.library === "patterns" && i.text.startsWith("Possible reason for"));
const keyOf = (part: string, entryId: string | undefined, source: string, chars: number) => `${part}|${entryId ?? ""}|${source}|${chars}`;
const itemKeyOf = (i: PackageItem) => keyOf(i.part, i.provenance.entryId, i.provenance.source, i.text.length);
const omKeyOf = (o: BudgetOmission) => keyOf(o.part, o.entryId, o.source, o.chars);
const level = (rank: ConflictRank | null) => (rank ? rankIndex(rank) : 99);
const sortedCount = (xs: string[]) => [...xs].sort();

/** Everything the rules say, checked together for one package (`cut`) against the same request with no budget (`full`). */
function checkPackage(c: Case, full: EditingContextPackage, cut: EditingContextPackage, label: string) {
  const SUPPORT: Expected = { rank: null, mandatory: false, protected: false, chosen: false, value: null };
  const expOf = (i: PackageItem): Expected => {
    if (MANDATORY_PARTS.includes(i.part)) return { rank: "project_instruction", mandatory: true, protected: true, chosen: false, value: null };
    if (!i.provenance.entryId) return SUPPORT;
    const e = c.oracle.get(i.provenance.entryId);
    if (!e) throw new Error(`${label}: retrieved something the generator did not make or must be left out: ${i.provenance.entryId}`);
    return e;
  };
  const expOm = (o: BudgetOmission): Expected => (o.entryId ? c.oracle.get(o.entryId) ?? (() => { throw new Error(`${label}: omission of an unknown item ${o.entryId}`); })() : SUPPORT);

  // Nothing the filters exclude is anywhere: not an item, not an omission.
  for (const pkg of [full, cut]) {
    const anywhere = [...everyItem(pkg).map((i) => i.provenance.entryId), ...pkg.budget.omitted.map((o) => o.entryId)];
    expect(anywhere.filter((x) => x && c.excluded.has(x)), `${label}: excluded`).toEqual([]);
  }
  // Retrieval is complete: with no budget, everything the generator says is retrieved is an item or a count-cap omission.
  expect(full.budget.omitted.filter((o) => o.stage === "budget"), `${label}: full`).toEqual([]);
  const retrieved = new Set([...everyItem(full).filter((i) => !isAttached(i)).map((i) => i.provenance.entryId), ...full.budget.omitted.filter((o) => o.role !== "attached").map((o) => o.entryId)].filter((x): x is string => !!x));
  expect(sortedCount([...retrieved]), `${label}: retrieved`).toEqual(sortedCount([...c.oracle.keys()]));

  // No ranked item's text is shorter than its source (there is no record of a cut, so none may happen): each kept ranked
  // item holds every source text whole, and the objective is whole. Supporting text may be shortened.
  for (const pkg of [full, cut]) {
    for (const i of everyItem(pkg)) {
      if (isAttached(i) || !i.provenance.entryId || !c.oracle.get(i.provenance.entryId)?.rank) continue;
      const src = c.sources.get(i.provenance.entryId);
      expect(src, `${label}: sources of ${i.provenance.entryId}`).toBeDefined();
      for (const t of src!) expect(norm(i.text), `${label}: ${i.provenance.entryId} shortened`).toContain(norm(t));
    }
    for (const i of pkg.parts.business_objectives) expect(OBJECTIVES.map((o) => `Objective: ${o}`), `${label}: objective shortened`).toContain(i.text);
  }

  // Values are decided over everything retrieved before anything is removed.
  expect(cut.decisions, `${label}: decisions`).toEqual(full.decisions);

  // Count caps: the same whatever the budget, supporting text only, never a protected item.
  const capped = (p: EditingContextPackage) => p.budget.omitted.filter((o) => o.stage === "cap");
  expect(capped(cut), `${label}: capped`).toEqual(capped(full));
  for (const o of capped(cut)) {
    expect(o.rank, `${label}: capped ${o.entryId}`).toBeNull();
    expect(o.reason).toMatch(/^count cap: at most \d+ /);
    if (o.role !== "attached") expect(expOm(o), `${label}: capped ${o.entryId}`).toMatchObject({ rank: null, protected: false });
  }

  // Every removal is recorded: the budget's record is exactly what is missing from the unbudgeted package.
  const missing = everyItem(full).map(itemKeyOf);
  for (const k of everyItem(cut).map(itemKeyOf)) {
    const at = missing.indexOf(k);
    expect(at, `${label}: kept item not in the unbudgeted package ${k}`).toBeGreaterThanOrEqual(0);
    missing.splice(at, 1);
  }
  expect(sortedCount(cut.budget.omitted.filter((o) => o.stage === "budget").map(omKeyOf)), `${label}: budget record`).toEqual(sortedCount(missing));
  // ... each with its real rank, the right role, the paths it won, its stage and a reason.
  const wonBy = new Map<string, string[]>();
  for (const d of cut.decisions) if (d.winner.provenance.entryId) wonBy.set(d.winner.provenance.entryId, [...(wonBy.get(d.winner.provenance.entryId) ?? []), d.path]);
  for (const o of cut.budget.omitted) {
    expect(["cap", "budget"]).toContain(o.stage);
    if (o.stage === "budget") expect(o.reason, `${label}: reason`).toBe(`character budget of ${cut.budget.maxChars}: removed from the bottom of the order until the rest fit`);
    if (o.role === "attached") { expect(o.wins).toEqual([]); continue; }
    const e = expOm(o);
    expect(o.rank, `${label}: rank of ${o.entryId ?? o.part}`).toBe(e.rank);
    const wins = (o.entryId && wonBy.get(o.entryId)) || [];
    expect(sortedCount(o.wins), `${label}: wins of ${o.entryId}`).toEqual(sortedCount(wins));
    expect(o.role, `${label}: role of ${o.entryId ?? o.part}`).toBe(wins.length ? "winning_value" : e.value ? "losing_value" : e.rank ? "ranked_note" : "supporting");
  }

  // Mandatory items (this video's instructions, the request's requirements, this project's temporary preferences) are never removed.
  expect(cut.budget.omitted.filter((o) => MANDATORY_PARTS.includes(o.part) || (o.role !== "attached" && expOm(o).mandatory)), `${label}: mandatory removed`).toEqual([]);
  for (const p of MANDATORY_PARTS as (keyof EditingContextPackage["parts"])[]) expect(cut.parts[p], `${label}: ${p}`).toEqual(full.parts[p]);
  expect(cut.parts.personal_dna.filter((i) => expOf(i).mandatory), `${label}: temporary`).toEqual(full.parts.personal_dna.filter((i) => expOf(i).mandatory));
  expect(cut.budget.overBudget).toBe(cut.budget.mandatoryChars > cut.budget.maxChars);
  if (!cut.budget.overBudget) expect(cut.stats.chars, `${label}: chars`).toBeLessThanOrEqual(cut.budget.maxChars);

  // The paths each item's value lost, and to whom, from the decisions (a value a rejection struck lost to the rejection).
  const struckBy = (rank: ConflictRank, path: string, value: unknown) =>
    c.rejections.some((rj) => rankIndex("confirmed_preference") <= rankIndex(rank) && leaves(rj).has(path) && hasRejected(value, leaves(rj).get(path)));
  const beat: { path: string; winner: string; loser: string }[] = [];
  for (const d of cut.decisions) {
    const w = d.winner.provenance.entryId;
    if (!w || !c.oracle.has(w)) continue;
    for (const l of d.losers) if (l.provenance.entryId && l.provenance.entryId !== w && !struckBy(l.rank, d.path, l.value)) beat.push({ path: d.path, winner: w, loser: l.provenance.entryId });
  }
  // The invariant, by real rank only: no kept item has a rank below a removed item's, across every kind, value or not,
  // winner or loser, chosen or not. Nothing is lifted.
  const removed = cut.budget.omitted.filter((o) => o.role !== "attached");
  const kept = everyItem(cut).filter((i) => !isAttached(i) && !expOf(i).mandatory);
  if (removed.length && kept.length) {
    const top = Math.min(...removed.map((o) => level(expOm(o).rank)));
    expect(kept.filter((i) => level(expOf(i).rank) > top).map((i) => `${i.provenance.entryId ?? i.part} (${expOf(i).rank ?? "supporting"})`), `${label}: kept below a removed item`).toEqual([]);
  }
  // At one rank, what the person chose or named comes first: it is never removed while an unchosen item of its rank stays.
  for (const o of removed) {
    if (!o.entryId || !expOm(o).chosen) continue;
    expect(kept.filter((i) => !expOf(i).chosen && expOf(i).rank === expOm(o).rank).map((i) => i.provenance.entryId), `${label}: unchosen kept over chosen ${o.entryId}`).toEqual([]);
  }
  // One rank per item: every value in the decisions competed at its item's own rank.
  for (const d of cut.decisions) for (const x of [d.winner, ...d.losers]) {
    const e = x.provenance.entryId ? c.oracle.get(x.provenance.entryId) : undefined;
    if (e) expect(x.rank, `${label}: ${x.provenance.entryId} competes at its own rank`).toBe(e.rank);
  }

  const removedIds = new Set(removed.map((o) => o.entryId).filter(Boolean));
  const keptIds = new Set(everyItem(cut).filter((i) => !isAttached(i)).map((i) => i.provenance.entryId).filter(Boolean));
  // A kept winner never outlives a removed item of a higher rank; and when the winner, or anything ranked above it, is
  // removed, what it beat is removed too.
  const higherRemoved = (id: string) => removed.some((o) => level(expOm(o).rank) < level(c.oracle.get(id)!.rank));
  for (const b of beat) {
    expect(keptIds.has(b.winner) && higherRemoved(b.winner), `${label}: winner ${b.winner} of ${b.path} kept while a higher-ranked item was removed`).toBe(false);
    if (removedIds.has(b.winner) || higherRemoved(b.winner)) expect(keptIds.has(b.loser), `${label}: ${b.loser} kept with the value that lost ${b.path} to ${b.winner}`).toBe(false);
  }

  // No kept item carries a value that lost a path whose winning item was removed.
  expect(beat.filter((b) => removedIds.has(b.winner) && keptIds.has(b.loser)).map((b) => `${b.loser} kept with the value that lost ${b.path} to removed ${b.winner}`), `${label}: losing value kept`).toEqual([]);

  // No path is won by a value ranking below a removed item's value for that path (a value a rejection struck lost to the rejection).
  for (const o of removed) {
    const v = expOm(o).value;
    for (const [path, value] of leaves(v?.style)) {
      if (c.rejections.some((rj) => rankIndex("confirmed_preference") <= rankIndex(v!.rank) && leaves(rj).has(path) && hasRejected(value, leaves(rj).get(path)))) continue;
      const d = decision(cut, path);
      expect(d, `${label}: ${path} undecided`).toBeDefined();
      expect(rankIndex(d!.winner.rank), `${label}: ${path} won by ${d!.winner.rank} below removed ${o.entryId} (${v!.rank})`).toBeLessThanOrEqual(rankIndex(v!.rank));
    }
  }
}

/** The ranked content of a package: what free text must not change. */
const rankedContent = (c: Case, pkg: EditingContextPackage) => ({
  decisions: pkg.decisions,
  kept: sortedCount(everyItem(pkg).filter((i) => !isAttached(i) && i.provenance.entryId && c.oracle.get(i.provenance.entryId)?.rank).map((i) => i.provenance.entryId!)),
  removed: pkg.budget.omitted.filter((o) => o.rank !== null && o.role !== "attached").map((o) => ({ entryId: o.entryId, rank: o.rank, role: o.role, wins: o.wins, stage: o.stage })),
});

describe("6. property: generated packages keep every removal rule together", () => {
  it("600 seeded cases, every kind of item, budgets from 0 to very large, shuffled loaders, varied free text", async () => {
    const seen = { chosenLost: 0, chosenLoserRemovedWinnerKept: 0, winnerAndLoserRemoved: 0, capped: 0, rankedRemoved: 0, protectedRemoved: 0, overBudget: 0, winnerRemoved: 0, noteRemoved: 0, manyConfirmed: 0, manyTemporary: 0, chosenNone: 0, namedNoValue: 0, zero: 0, huge: 0, rankedKeptOverSupport: 0 };
    for (let seed = 1; seed <= 600; seed++) {
      const c = generate(seed);
      const r = rng(seed * 7919);
      const full = await retrieveEditingContext({ ...c.input, maxChars: 1e9 }, depsOf(c));
      const span = full.stats.chars - full.budget.mandatoryChars;
      const maxChars = [0, 1e9, full.budget.mandatoryChars + r.int(span + 1), r.int(8000), full.budget.mandatoryChars + r.int(200)][r.int(5)];
      const input = { ...c.input, maxChars };
      const cut = await retrieveEditingContext(input, depsOf(c));
      checkPackage(c, full, cut, `seed ${seed} at ${maxChars}`);

      // Loaders in any order, together or one after another: the same package.
      const again = await retrieveEditingContext(input, depsOf(c, rng(seed * 31), r.chance(0.5)));
      expect(strip(again), `seed ${seed} shuffled`).toEqual(strip(cut));

      // Other free text (industry, objective words, audience, footage summary, guide, expanded): the same ranked content.
      const variant = withFree(input, freeText(rng(seed * 104729), { decoys: c.decoys, refOnly: c.techniques.filter((t) => t.formats.length === 0 && !t.id.startsWith("test-named")).map((t) => t.name) }, !!c.input.objective));
      const vFull = await retrieveEditingContext({ ...variant, maxChars: 1e9 }, depsOf(c));
      const vCut = await retrieveEditingContext(variant, depsOf(c));
      checkPackage(c, vFull, vCut, `seed ${seed} variant`);
      expect(rankedContent(c, vCut), `seed ${seed} free text`).toEqual(rankedContent(c, cut));
      expect(rankedContent(c, vFull), `seed ${seed} free text, full`).toEqual(rankedContent(c, full));

      const om = cut.budget.omitted.filter((o) => o.role !== "attached");
      // A chosen reference or a named technique whose value lost (the case d8bcd721 lifted the winner for), and how removal met it.
      const pairs = cut.decisions.filter((d) => d.winner.provenance.entryId && c.oracle.get(d.winner.provenance.entryId))
        .flatMap((d) => d.losers.filter((l) => l.provenance.entryId && c.oracle.get(l.provenance.entryId)).map((l) => ({ w: d.winner.provenance.entryId!, l: l.provenance.entryId! })));
      const omIds = new Set(om.map((o) => o.entryId));
      if (pairs.some((p) => c.oracle.get(p.l)!.chosen)) seen.chosenLost++;
      if (pairs.some((p) => c.oracle.get(p.l)!.chosen && omIds.has(p.l) && !omIds.has(p.w))) seen.chosenLoserRemovedWinnerKept++;
      if (pairs.some((p) => omIds.has(p.l) && omIds.has(p.w))) seen.winnerAndLoserRemoved++;
      if (om.some((o) => o.stage === "cap")) seen.capped++;
      if (om.some((o) => o.rank)) seen.rankedRemoved++;
      if (om.some((o) => o.entryId && c.oracle.get(o.entryId)?.protected)) seen.protectedRemoved++;
      if (cut.budget.overBudget) seen.overBudget++;
      if (om.some((o) => o.role === "winning_value")) seen.winnerRemoved++;
      if (om.some((o) => o.role === "ranked_note")) seen.noteRemoved++;
      if ([...c.oracle.values()].filter((e) => e.rank === "confirmed_preference").length > 8) seen.manyConfirmed++;
      if ([...c.oracle.values()].filter((e) => e.mandatory).length > 8) seen.manyTemporary++;
      if (c.refs.some((x) => c.input.referenceIds?.includes(x.id) && !Object.keys(x.characteristics).length)) seen.chosenNone++;
      if (c.techniques.some((t) => t.id.startsWith("test-named") && !Object.keys(t.style).length)) seen.namedNoValue++;
      if (maxChars === 0) seen.zero++;
      if (maxChars === 1e9) seen.huge++;
      if (om.some((o) => o.rank === null && o.stage === "budget") && everyItem(cut).some((i) => !isAttached(i) && !MANDATORY_PARTS.includes(i.part) && i.provenance.entryId && c.oracle.get(i.provenance.entryId)?.rank)) seen.rankedKeptOverSupport++;
    }
    // The generator reaches every regime, more than ten times each.
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(10);
  }, 120_000);
});

// ---------------------------------------------------------------------------
// 7e. The pinned tie term between items of one rank
// ---------------------------------------------------------------------------

describe("7e. the pinned tie term orders items of one rank, not their ids", () => {
  it("a preference scoped to the format, then a newer one, comes before an older general one with a smaller id, for the value and for removal", async () => {
    const T_OLD = "2026-11-01T00:00:00.000Z", T_NEW = "2026-11-20T00:00:00.000Z";
    const cases: { first: Preference; second: Preference; label: string }[] = [];
    {
      const general = prefOf("explicit", "TEST general fast", { pacing: { rhythm: "fast" } });
      const scoped = prefOf("explicit", "TEST educational slow", { pacing: { rhythm: "slow" } }, { formats: ["educational"] });
      cases.push({ first: scoped, second: general, label: "scoped" });
    }
    {
      const older = pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST", isSynthetic: true, category: "pacing", name: "TEST older fast", value: { pacing: { rhythm: "fast" } } }, { updatedAt: T_OLD });
      const newer = pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST", isSynthetic: true, category: "pacing", name: "TEST newer slow", value: { pacing: { rhythm: "slow" } } }, { updatedAt: T_NEW });
      cases.push({ first: newer, second: older, label: "newer" });
    }
    for (const { first, second, label } of cases) {
      // The id alone would put the second first.
      expect(second.id < first.id, label).toBe(true);
      const input: RetrieveInput = { brandId: WS_A, format: "educational", brief: { prompt: "a video" } };
      const d = deps({ prefs: [second, first], techniques: [] });
      const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d);
      expect(decision(full, "pacing.rhythm")!.winner, label).toMatchObject({ rank: "confirmed_preference", value: "slow", provenance: { entryId: first.id } });
      const firstItem = full.parts.personal_dna.find((i) => i.provenance.entryId === first.id)!;
      const secondItem = full.parts.personal_dna.find((i) => i.provenance.entryId === second.id)!;
      // Room for the mandatory items and either one: the first in the tie order stays.
      const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + Math.max(firstItem.text.length, secondItem.text.length) }, d);
      expect(ids(pkg.parts.personal_dna), label).toEqual([first.id]);
      expect(pkg.budget.omitted, label).toEqual([expect.objectContaining({ entryId: second.id, rank: "confirmed_preference", role: "losing_value", stage: "budget" })]);
    }
  });
});
