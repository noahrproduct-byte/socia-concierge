// Noah's five points on the context limits (2026-12-01), each pinned at the limits a cut really uses
// (cut.ts CUT_LIMITS: the package budget, retrieve.ts DEFAULT_MAX_CHARS, and the block's, contextBlock.ts BLOCK_MAX),
// imported, never retyped:
//   1. higher-priority information remains protected;
//   2. lower-priority information is omitted first;
//   3. omitted information is recorded;
//   4. tests use the actual production context limit;
//   5. larger knowledge libraries cannot cause silent priority inversions.
// What was already pinned (at budgets other than the production one) and is not repeated here: retrieveBudget.test.ts
// (c) and (h) for point 1 in the package, (d) (400 generated packages at random budgets) for point 2, (f) for point 3,
// all through expectHierarchyKept (budgetChecks.ts, shared with this file); existingStyleReader.test.ts section 7 for
// point 2 with a saved style present. New here: every point at the production limits, the block's own step (points
// 1 to 3), the guard (point 4) and the generated libraries of 10, 100 and 1,000 entries per library (point 5).
// In-memory loaders, no database, no model call. Every record is synthetic.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { studyPatterns } from "@/lib/editPatterns/seed";
import { BLOCK_MAX, KEY_WORDS_LINE, LEFT_LEAD, SECTION, contextBlock, type ContextBlock } from "./contextBlock";
import { CUT_LIMITS, cutRequest } from "./cut";
import { MANDATORY_PARTS, everyItem, expectHierarchyKept } from "./budgetChecks";
import type { BrandPattern } from "./patternStore";
import { keyWordsRule } from "./personalize";
import { DEFAULT_MAX_CHARS, retrieveEditingContext, type RetrievalDeps } from "./retrieve";
import type { StyleSpec } from "./style";
import { P1, WS_A, deps, pref, ref, seedTechniques, seen } from "./testFixtures";
import type { ConflictRank, EditingContextPackage, Preference, PreferenceInput, ReferenceVideo, Technique } from "./types";
import { leaves, rankIndex } from "./conflicts";

/** The request a cut sends (cutRequest, which carries CUT_LIMITS.packageChars). */
const cutReq = (prompt: string | null = "TEST a video") => cutRequest({ client: null, ownerId: "u-test", wsId: WS_A, brief: prompt ? { prompt } : null, industry: "TEST cafe", brandDetail: null, projectId: P1 })!;
/** The block a cut sends for a package (cut.ts: the key-words rule from the brief, CUT_LIMITS.blockChars). */
const cutBlock = (pkg: EditingContextPackage, prompt: string | null = "TEST a video"): ContextBlock => contextBlock(pkg, { keyWords: keyWordsRule(prompt ? { prompt } : null), maxChars: CUT_LIMITS.blockChars });

/** The block's own invariants: within its limit, no kept line below an omitted one, every omission recorded and counted. */
function expectBlockKept(b: ContextBlock, label: string) {
  expect(b.maxChars, label).toBe(CUT_LIMITS.blockChars);
  expect(b.text.length, `${label}: block length`).toBeLessThanOrEqual(CUT_LIMITS.blockChars);
  if (b.omitted.length && b.kept.length) {
    // Lower-priority lines go first: no kept line has a lower priority (a larger number) than any line left out.
    expect(Math.max(...b.kept.map((k) => k.priority)), `${label}: kept below an omitted line`).toBeLessThanOrEqual(Math.min(...b.omitted.map((o) => o.priority)));
  }
  for (const o of b.omitted) {
    expect(o.stage).toBe("block");
    expect(o.reason.length, `${label}: reason`).toBeGreaterThan(10);
    expect(Number.isInteger(o.priority)).toBe(true);
  }
  // Recorded in the block too: the left-out line names each section's count, and nothing left out goes unnamed.
  const left = b.text.split("\n").find((l) => l.startsWith(LEFT_LEAD));
  const bySection = new Map<string, number>();
  for (const o of b.omitted) {
    const name = SECTION[o.section].replace(/^## /, "").replace(/ \(.*$/, "");
    bySection.set(name, (bySection.get(name) ?? 0) + 1);
  }
  if (!b.omitted.length) expect(left, `${label}: a left-out line with nothing left out`).toBeUndefined();
  for (const [name, n] of bySection) expect(left, `${label}: ${name} ${n} not named`).toContain(`${name} ${n}`);
}

/** A package's omissions, each with its stage, rank (or the supporting role) and reason. */
function expectOmissionsRecorded(pkg: EditingContextPackage, label: string) {
  for (const o of pkg.budget.omitted) {
    expect(["cap", "budget"], label).toContain(o.stage);
    expect(o.reason.length, `${label}: reason`).toBeGreaterThan(10);
    expect(o.rank !== null || o.role === "supporting" || o.role === "attached", `${label}: ${o.entryId} has no rank`).toBe(true);
  }
}

// ---------------------------------------------------------------------------
// The production limits themselves
// ---------------------------------------------------------------------------

describe("the production limits", () => {
  it("are one named pair, used by the cut: the package budget and the 2,000-character block (interim for Phase 2)", () => {
    expect(CUT_LIMITS).toEqual({ packageChars: DEFAULT_MAX_CHARS, blockChars: BLOCK_MAX });
    expect(BLOCK_MAX).toBe(2000);
    expect(cutReq().maxChars).toBe(CUT_LIMITS.packageChars);
    const src = readFileSync(new URL("./cut.ts", import.meta.url), "utf8");
    expect(src).toContain("maxChars: CUT_LIMITS.packageChars");
    expect(src).toContain("maxChars: CUT_LIMITS.blockChars");
  });
});

// ---------------------------------------------------------------------------
// 4. Tests use the actual production context limit
// ---------------------------------------------------------------------------

describe("4. tests use the actual production context limit", () => {
  // The demonstrations and wiring tests (and this file's own point tests) may not pass their own number for either
  // limit. The stated exception is a test whose subject is the limit itself: its line carries "limit-test".
  const FILES = ["./aiEditor.test.ts", "./personalize.test.ts", "../studioClips/cutKnowledge.wiring.test.ts"];
  it("no demonstration or wiring test passes its own number for the package or block limit", () => {
    for (const f of FILES) {
      const lines = readFileSync(new URL(f, import.meta.url), "utf8").split("\n");
      // Any use of a limit's name (maxChars, blockChars, packageChars) other than reading a property: a key with any
      // value (a number, a constant of the test's own, CUT_LIMITS spread and overridden), a shorthand property
      // (`{ maxChars }`), a computed or quoted key (`{ ["maxChars"]: 1500 }`), a variable of that name, or an assignment
      // to the property. Reading one (`CUT_LIMITS.blockChars`, `k.blockRecord.maxChars`) is allowed. The cut's limits
      // come only through cutRequest and knowledgeForCut, which read CUT_LIMITS.
      const own = lines.map((l, n) => [n + 1, l] as const).filter(([, l]) => !l.includes("limit-test")
        && [...l.matchAll(/(maxChars|blockChars|packageChars)/g)].some((m) => l[m.index! - 1] !== "." || /^\s*=(?!=)/.test(l.slice(m.index! + m[0].length))));
      expect(own.map(([n, l]) => `${f}:${n} ${l.trim()}`), f).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// 1 to 3 at the production limits, and 5: generated libraries far beyond the TEST brands
// ---------------------------------------------------------------------------

/** mulberry32. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (n: number) => Math.floor(next() * n), pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}
type Rng = ReturnType<typeof rng>;

// Values that conflict on the same paths, so every library competes with every other.
const VALUES: ((r: Rng) => StyleSpec)[] = [
  (r) => ({ pacing: { rhythm: r.pick(["slow", "steady", "fast"] as const) } }),
  (r) => ({ captions: { case: r.pick(["upper", "as_spoken"] as const) } }),
  (r) => ({ typography: { background: r.pick([{ kind: "none" as const }, { kind: "box" as const, color: "#000000", opacity: 0.72 }]) } }),
  (r) => ({ transitions: { frequency: r.pick(["minimal", "moderate", "frequent"] as const) } }),
  (r) => ({ audio: { energy: r.pick(["low", "medium", "high"] as const) } }),
];
const BASE = seedTechniques().find((t) => t.id === "clean-default-text")!;
const KINDS = ["explicit", "observed", "inferred", "temporary", "rejected"] as const;

/** A library of `n` preferences, techniques, references and patterns across the ranks, for brand A. */
function library(n: number, seed: number): RetrievalDeps {
  return generated(n, seed).deps;
}
function generated(n: number, seed: number) {
  const r = rng(seed);
  const prefs: Preference[] = Array.from({ length: n }, (_, i) => {
    const kind = r.pick(KINDS);
    const value = r.pick(VALUES)(r);
    const confirmed = kind === "explicit" || kind === "temporary" || kind === "rejected";
    return pref(WS_A, {
      kind, confidence: confirmed ? "confirmed" : kind === "observed" ? "medium" : "low", source: `TEST ${kind}`, isSynthetic: true,
      category: Object.keys(value)[0] as PreferenceInput["category"], name: `TEST ${kind} ${seed}.${i}${" with a longer name".repeat(r.int(3))}`, value, ...(kind === "temporary" ? { projectId: P1 } : {}),
    });
  });
  const techniques: Technique[] = Array.from({ length: n }, (_, i) => ({
    ...BASE, id: `test-lim-${seed}-${i}`, name: `TEST technique ${seed} ${i}`, description: `TEST technique ${seed}.${i} ${"described at some length ".repeat(r.int(5))}`,
    category: "cutting", industries: [], formats: [], platforms: [], style: r.pick(VALUES)(r), capabilities: [],
    evidenceClass: r.pick(["professional_principle", "hypothesis"] as const), confidence: r.pick(["high", "medium", "low"] as const), isSynthetic: true,
  }));
  const refs: ReferenceVideo[] = Array.from({ length: n }, (_, i) => ref(WS_A, {
    platform: "instagram", contentUrl: `https://www.instagram.com/reel/TEST_lim_${seed}_${i}/`, accountHandle: `TEST_lim_${seed}_${i}`, industry: "cafe",
    source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", characteristics: r.pick(VALUES)(r),
    observations: [{ fromSec: 0, toSec: 1, kind: "shot", text: `TEST observation ${seed}.${i} ${"of a careful shot ".repeat(r.int(4))}`, basis: "described" }],
  }));
  const study = studyPatterns()[0];
  const patterns = Array.from({ length: n }, (_, i) => ({ ...study, id: `test-lim-pat-${seed}-${i}`, key: `scan:test-lim-${seed}-${i}`, source: "scan", workspaceId: WS_A, technique: `TEST pattern ${seed} ${i}`, evidenceLeftOut: undefined }) as BrandPattern);
  return { deps: { ...deps({ prefs, techniques, refs }), loadPatterns: async () => patterns } as RetrievalDeps, prefs, techniques, refs, patterns };
}

/** A preference's rank, worked out from the item (the rule of docs/editing-knowledge/README.md "rank"). */
const rankOfPref = (p: Preference): ConflictRank =>
  p.kind === "temporary" && p.projectId === P1 ? "project_instruction" : p.confidence === "confirmed" ? "confirmed_preference" : p.kind === "inferred" ? "hypothesis" : "observed_preference";

/**
 * Checked against the generated items alone. Winners: only stated or observed preferences lend values here (the cut
 * names no format, so no technique is selected; no reference was chosen; patterns carry no style values), so each
 * path's winner is the value of its highest-ranked preference, never a value the person rejected. Record: every
 * generated preference, technique, reference and pattern is in the package or recorded as omitted with its stage
 * and, for a preference, its real rank; a rejected preference is its avoid constraint.
 */
function expectOracle(g: ReturnType<typeof generated>, pkg: EditingContextPackage, label: string) {
  const at = (v: StyleSpec, path: string) => path.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), v);
  const paths = new Set(g.prefs.flatMap((p) => [...leaves(p.value as StyleSpec).keys()]));
  let checked = 0;
  const skippedCap: string[] = [];
  for (const path of paths) {
    // A rejection (the person's, confirmed_preference) rules a value out at its own rank and below; this project's
    // instruction ranks above it.
    const rejected = g.prefs.filter((p) => p.kind === "rejected" && at(p.value as StyleSpec, path) !== undefined).map((p) => ({ v: JSON.stringify(at(p.value as StyleSpec, path)), rank: rankIndex(rankOfPref(p)) }));
    const ruledOut = (p: Preference) => rejected.some((r) => r.v === JSON.stringify(at(p.value as StyleSpec, path)) && rankIndex(rankOfPref(p)) >= r.rank);
    const cands = g.prefs.filter((p) => p.kind !== "rejected" && at(p.value as StyleSpec, path) !== undefined && !ruledOut(p));
    if (!cands.length) continue;
    const top = Math.min(...cands.map((p) => rankIndex(rankOfPref(p))));
    const topValues = new Set(cands.filter((p) => rankIndex(rankOfPref(p)) === top).map((p) => JSON.stringify(at(p.value as StyleSpec, path))));
    const d = pkg.decisions.find((x) => x.path === path);
    expect(d, `${label}: no decision for ${path}`).toBeDefined();
    if (d!.winner.rank === "capability_or_security") { skippedCap.push(path); continue; }
    expect(rankIndex(d!.winner.rank), `${label}: ${path} won at ${d!.winner.rank}`).toBe(top);
    expect(topValues.has(JSON.stringify(d!.winner.value)), `${label}: ${path} won by ${JSON.stringify(d!.winner.value)}, not one of ${[...topValues].join(", ")}`).toBe(true);
    checked++;
  }
  expect(checked, `${label}: paths checked (${[...paths].join(", ")}; the editor cannot do ${skippedCap.join(", ") || "none"}; decisions ${pkg.decisions.map((x) => `${x.path}:${x.winner.rank}`).join(", ")})`).toBeGreaterThan(2);
  const kept = new Set(everyItem(pkg).map((i) => i.provenance.entryId));
  const omitted = new Map(pkg.budget.omitted.filter((o) => o.entryId).map((o) => [o.entryId!, o]));
  const avoided = new Set(pkg.constraints.filter((c) => c.kind === "avoid").map((c) => c.provenance.entryId ?? ""));
  for (const p of g.prefs) {
    if (p.kind === "rejected") { expect(avoided.has(p.id), `${label}: rejection ${p.id} not an avoid constraint`).toBe(true); continue; }
    if (kept.has(p.id)) continue;
    const o = omitted.get(p.id);
    expect(o, `${label}: preference ${p.id} (${p.kind}) neither kept nor recorded`).toBeDefined();
    expect(o!.rank, `${label}: preference ${p.id} recorded at the wrong rank`).toBe(rankOfPref(p));
    expect(["cap", "budget"]).toContain(o!.stage);
  }
  for (const id of [...g.techniques.map((t) => t.id), ...g.refs.map((r) => r.id), ...g.patterns.map((x) => x.id ?? x.key)]) {
    if (kept.has(id)) continue;
    expect(omitted.get(id), `${label}: ${id} neither kept nor recorded`).toBeDefined();
  }
}

describe("5. larger knowledge libraries cannot cause silent priority inversions (at the production limits)", () => {
  for (const n of [10, 100, 1000]) {
    it(`${n} preferences, techniques, references and patterns: the same winners as with no limit, nothing kept below anything omitted, every omission recorded`, async () => {
      for (const seed of n === 1000 ? [1] : [1, 2, 3]) {
        const g = generated(n, seed * 101 + n);
        const d = g.deps;
        const req = cutReq();
        const label = `${n} seed ${seed}`;
        const cut = await retrieveEditingContext(req, d);
        // The no-limit and zero-limit runs are the reference points the invariants are measured against (subject: the limit).
        const full = await retrieveEditingContext({ ...req, maxChars: 1e9 }, d); // limit-test
        const none = await retrieveEditingContext({ ...req, maxChars: 0 }, d); // limit-test
        expect(cut.budget.maxChars, label).toBe(CUT_LIMITS.packageChars);
        // Same decisions as with no limit; nothing kept ranks below anything omitted; the record is exactly what is missing.
        expectHierarchyKept(full, none, cut, label);
        expectOmissionsRecorded(cut, label);
        expect(cut.budget.omitted.length, `${label}: the limit bites`).toBeGreaterThan(0);
        // The block the cut sends from it.
        expectBlockKept(cutBlock(cut), label);
        // An oracle that does not go through the pipeline (so a cut made before the conflicts, in both runs alike, is
        // caught): the winners worked out from the generated items, and every generated item kept or recorded.
        expectOracle(g, cut, label);
      }
    }, 120_000);
  }
});

describe("1 to 3 at the production limits", () => {
  it("1. higher-priority information remains protected: the person's words and the mandatory parts are never left out; alone over the limit, the result says so", async () => {
    // A library well over the limit: everything mandatory is whole.
    const d = library(200, 7);
    const pkg = await retrieveEditingContext(cutReq(), d);
    const full = await retrieveEditingContext({ ...cutReq(), maxChars: 1e9 }, d); // limit-test
    for (const p of MANDATORY_PARTS as (keyof EditingContextPackage["parts"])[]) expect(pkg.parts[p]).toEqual(full.parts[p]);
    expect(pkg.budget.omitted.some((o) => MANDATORY_PARTS.includes(o.part) || o.rank === "project_instruction")).toBe(false);
    // The person's words alone over the package limit: kept whole, and the package says so.
    const long = `TEST ${"the person's own long words ".repeat(Math.ceil(CUT_LIMITS.packageChars / 25))}`;
    const over = await retrieveEditingContext(cutReq(long), d);
    expect(over.budget.overBudget).toBe(true);
    expect(over.parts.customer_instructions[0].text).toContain(long.trim().slice(0, 200));
    expect(over.constraints.some((c) => c.kind === "missing_data" && /alone are \d+ characters, over the context budget/.test(c.text))).toBe(true);
    // In the block: the confirmed preferences come first; when they alone are over the block's limit, the block says so.
    const many = Array.from({ length: 60 }, (_, i) => pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: `TEST stated preference ${i} with a fairly long name`, value: { pacing: { rhythm: "slow" } } }));
    const crowded = await retrieveEditingContext(cutReq(), { ...library(50, 9), loadPreferences: async () => many });
    const b = cutBlock(crowded);
    expectBlockKept(b, "crowded");
    expect(b.kept.every((k) => k.priority === 0)).toBe(true);
    expect(b.omitted.some((o) => o.section === "personal" && o.priority === 0)).toBe(true);
    expect(b.text).toMatch(new RegExp(`${LEFT_LEAD.replace(/[()]/g, "\\$&")}Brand preferences \\d+`));
  });

  it("2. lower-priority information is omitted first, in the package and in the block's lines", async () => {
    for (const seed of [11, 12, 13, 14, 15]) {
      const d = library(60, seed);
      const pkg = await retrieveEditingContext(cutReq(), d);
      const full = await retrieveEditingContext({ ...cutReq(), maxChars: 1e9 }, d); // limit-test
      const none = await retrieveEditingContext({ ...cutReq(), maxChars: 0 }, d); // limit-test
      expectHierarchyKept(full, none, pkg, `seed ${seed}`);
      const b = cutBlock(pkg);
      expectBlockKept(b, `seed ${seed}`);
      expect(b.omitted.length, `seed ${seed}: the block's limit bites`).toBeGreaterThan(0);
    }
  });

  it("2. in the block: once a line does not fit, no shorter line of lower priority is kept in its place", async () => {
    // Brand preferences whose length leaves, at the production limit, room for a short line (a missing-data constraint)
    // but not for a longer, higher-priority one (a technique, the first of its library): a greedy fill would keep the
    // short, lower one. Run over a range of name lengths so some fall in that gap.
    let inverted = 0;
    for (let count = 6; count <= 16; count++) for (let pad = 0; pad <= 36; pad += 3) {
      const prefs = Array.from({ length: count }, (_, i) => pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: `TEST stated ${i}${i === 0 ? "x".repeat(pad) : ""}`, value: { pacing: { rhythm: "slow" } } }));
      const pkg = await retrieveEditingContext(cutReq(), { ...library(3, 31), loadPreferences: async () => prefs });
      const b = cutBlock(pkg);
      expectBlockKept(b, `${count} preferences, pad ${pad}`);
      if (b.omitted.some((o) => o.reason.startsWith("a line of higher priority did not fit"))) inverted++;
    }
    // The gap was reached: lines a greedy fill would have kept below an omitted one.
    expect(inverted).toBeGreaterThan(0);
  });

  it("1. the key-words line, when the model is the one to follow it, goes before every other line; if even it cannot fit, the record says so", async () => {
    const none = pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "captions", name: "TEST no key words", value: { captions: { highlight: { mode: "none" } } } });
    const many = Array.from({ length: 40 }, (_, i) => pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "storytelling", name: `TEST story rule ${i} with a fairly long name`, value: { storytelling: { opening: `TEST opening ${i}` } } }));
    const pkg = await retrieveEditingContext(cutReq(), { ...library(20, 41), loadPreferences: async () => [none, ...many] });
    const b = cutBlock(pkg);
    expectBlockKept(b, "crowded, stated");
    expect(b.omitted.some((o) => o.section === "personal")).toBe(true);
    expect(b.text).toContain(KEY_WORDS_LINE);
    expect(b.kept.some((k) => k.priority === -1)).toBe(true);
    // A block too small for it: it is left out on the record, at its priority, with its source.
    const tiny = contextBlock(pkg, { keyWords: "stated", maxChars: 400 }); // limit-test: the subject is a limit too small for the line
    expect(tiny.text).not.toContain(KEY_WORDS_LINE);
    expect(tiny.omitted).toContainEqual(expect.objectContaining({ priority: -1, from: expect.objectContaining({ path: "captions.highlight" }) }));
  });

  it("3. omitted information is recorded: each omission with its stage, rank and reason, for the package and for the block", async () => {
    const d = library(100, 21);
    const pkg = await retrieveEditingContext(cutReq(), d);
    expectOmissionsRecorded(pkg, "package");
    expect(pkg.budget.omitted.filter((o) => o.stage === "budget").length).toBeGreaterThan(0);
    // Every item of the unlimited package is kept or recorded as omitted.
    const full = await retrieveEditingContext({ ...cutReq(), maxChars: 1e9 }, d); // limit-test
    expect(everyItem(pkg).length + pkg.budget.omitted.filter((o) => o.stage === "budget").length).toBe(everyItem(full).length);
    const b = cutBlock(pkg);
    expectBlockKept(b, "block");
    expect(b.omitted.length).toBeGreaterThan(0);
    // Every line the block could hold is kept or recorded: kept and omitted add up to every line it was given.
    const unlimited = contextBlock(pkg, { keyWords: "stated", maxChars: 1e9 }); // limit-test
    expect(b.kept.length + b.omitted.length).toBe(unlimited.kept.length);
  });
});
