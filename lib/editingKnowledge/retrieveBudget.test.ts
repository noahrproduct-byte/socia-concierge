// Removal keeps the knowledge hierarchy (Noah, 2026-11-30): values are decided over everything retrieved before
// anything is removed; removal (removal.ts) then takes from the bottom of one order by rank, supporting text first,
// lower ranks before higher, whether a value won or lost; the person's words and mandatory constraints are never cut;
// what was left out is recorded with its rank, stage and reason. No ranked order depends on words in free text. In-memory loaders,
// no database, no AI call. Every preference, technique and reference here is a synthetic TEST record.

import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "./capabilities";
import { leaves, rankIndex } from "./conflicts";
import { DEFAULT_MAX_CHARS, retrieveEditingContext, type RetrievalDeps, type RetrieveInput } from "./retrieve";
import { PACKAGE_PARTS, type ConflictRank, type EditingContextPackage, type Preference, type PreferenceInput, type ReferenceInput, type ReferenceVideo, type Technique } from "./types";
import type { StyleSpec } from "./style";
import { P1, WS_A, deps, pref, ref, seedTechniques, seen } from "./testFixtures";

const decision = (pkg: EditingContextPackage, path: string) => pkg.decisions.find((d) => d.path === path);
const everyItem = (pkg: EditingContextPackage) => PACKAGE_PARTS.flatMap((p) => pkg.parts[p]);
const key = (x: { part: string; provenance?: { entryId?: string; source: string }; entryId?: string; source?: string }, chars: number) =>
  `${x.part}|${x.provenance?.entryId ?? x.entryId ?? ""}|${x.provenance?.source ?? x.source}|${chars}`;
/** The package without its timing, for equality. */
const strip = (p: EditingContextPackage) => ({ ...p, stats: { ...p.stats, latencyMs: 0 } });
const MANDATORY_PARTS = ["customer_instructions", "business_objectives", "platform_requirements"];

/** A TEST technique built on an executable, format-agnostic seed entry, with its own style and scope. */
const BASE = seedTechniques().find((t) => t.id === "clean-default-text")!;
const tech = (id: string, style: StyleSpec, over: Partial<Technique> = {}): Technique => ({
  ...BASE, id, name: `TEST ${id.replace(/-/g, " ")}`, description: `TEST technique ${id}.`, category: "cutting", industries: [], formats: ["educational"], platforms: [],
  style, capabilities: [], evidenceClass: "professional_principle", confidence: "high", isSynthetic: true, ...over,
});
const capIds = (status: string) => Object.entries(CAPABILITIES).filter(([, c]) => c.status === status).map(([id]) => id);
const NONE_CAP = capIds("none")[0];
const PARTIAL_CAP = capIds("partial")[0];

const prefOf = (kind: "explicit" | "observed" | "inferred" | "temporary" | "rejected", name: string, value: StyleSpec, over: Partial<PreferenceInput> = {}): Preference => {
  const confirmed = kind === "explicit" || kind === "temporary" || kind === "rejected";
  return pref(WS_A, {
    kind, confidence: confirmed ? "confirmed" : kind === "observed" ? "medium" : "low", source: `TEST ${kind} source`, isSynthetic: true,
    category: Object.keys(value)[0] as PreferenceInput["category"], name, value, ...(kind === "temporary" ? { projectId: P1 } : {}), ...over,
  });
};

const OBS = (n: number, count = 2) => Array.from({ length: count }, (_, k) => ({ fromSec: k, toSec: k + 1, kind: "shot" as const, text: `TEST observation ${n}.${k} ${"of a long and careful shot description ".repeat(4)}`, basis: "described" as const }));
const lending = (n: number | string, characteristics: ReferenceInput["characteristics"], count = 2, format: ReferenceInput["format"] = "educational") => ref(WS_A, {
  platform: "instagram", contentUrl: `https://www.instagram.com/reel/TEST_lend_${n}/`, accountHandle: `TEST_lend_${n}`, industry: "education", format,
  source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", characteristics, observations: OBS(typeof n === "number" ? n : 0, count),
});

/** The same request with no budget, and with a budget of 0 (every item left out, so the record gives each one's rank and role). */
async function bounds(input: RetrieveInput, d: RetrievalDeps) {
  return { full: await retrieveEditingContext({ ...input, maxChars: 1e9 }, d), none: await retrieveEditingContext({ ...input, maxChars: 0 }, d) };
}

/** Never cut: the parts that are mandatory whole, and this project's temporary preferences (rank project_instruction). */
const isMandatory = (i: { part: string; text: string }) => MANDATORY_PARTS.includes(i.part) || (i.part === "personal_dna" && i.text.startsWith("For this project only: "));
/** Every source that took part in a decision, as winner or loser. */
const pkgCandidates = (pkg: EditingContextPackage) => new Set(pkg.decisions.flatMap((d) => [d.winner, ...d.losers]).map((x) => `${x.provenance.library}|${x.provenance.entryId}`));
/** An omission's level in the removal order: its rank, supporting text (no rank) below every rank. */
const levelOfRank = (rank: ConflictRank | null) => (rank ? rankIndex(rank) : 99);

/**
 * The invariants every truncated package must keep against the same request with no budget (`full`), using the
 * record of a zero budget (`none`) for each item's rank and role: the same decisions; the budget's omission record is
 * exactly what is missing, and the count caps removed the same supporting items as with no budget; no item is kept
 * that ranks below an item that went, value or not, winner or loser; mandatory items (with this project's temporary
 * preferences) are whole.
 */
function expectHierarchyKept(full: EditingContextPackage, none: EditingContextPackage, cut: EditingContextPackage, label: string) {
  // Values are decided before the budget: no winner is replaced.
  expect(cut.decisions, `${label}: decisions`).toEqual(full.decisions);
  // The omission record lists exactly what the budget removed.
  const fullKeys = everyItem(full).map((i) => key(i, i.text.length)).sort();
  const cutKeys = everyItem(cut).map((i) => key(i, i.text.length));
  const missingKeys = [...fullKeys];
  for (const k of cutKeys) {
    const at = missingKeys.indexOf(k);
    expect(at, `${label}: kept item not in the unbudgeted package: ${k}`).toBeGreaterThanOrEqual(0);
    missingKeys.splice(at, 1);
  }
  expect(cut.budget.omitted.filter((o) => o.stage === "budget").map((o) => key(o, o.chars)).sort(), `${label}: omitted`).toEqual(missingKeys);
  // The count caps act on supporting text only, the same way whatever the budget.
  const capped = (p: EditingContextPackage) => p.budget.omitted.filter((o) => o.stage === "cap");
  expect(capped(cut), `${label}: capped`).toEqual(capped(full));
  expect(capped(cut).every((o) => o.rank === null || o.role === "attached"), `${label}: a ranked item capped`).toBe(true);
  expect(cut.budget.omitted.every((o) => o.stage === "budget" || o.stage === "cap")).toBe(true);
  // Mandatory items are never left out, this project's temporary preferences among them.
  const temporary = (o: { part: string; rank: ConflictRank | null }) => o.part === "personal_dna" && o.rank === "project_instruction";
  expect(cut.budget.omitted.some((o) => MANDATORY_PARTS.includes(o.part) || temporary(o)), `${label}: mandatory omitted`).toBe(false);
  expect(none.budget.omitted.some(temporary), `${label}: project_instruction omitted at a zero budget`).toBe(false);
  for (const p of MANDATORY_PARTS as (keyof EditingContextPackage["parts"])[]) expect(cut.parts[p], `${label}: ${p}`).toEqual(full.parts[p]);
  expect(cut.parts.personal_dna.filter(isMandatory), `${label}: temporary preferences`).toEqual(full.parts.personal_dna.filter(isMandatory));
  // Within the budget unless the mandatory items alone are over it.
  expect(cut.budget.overBudget).toBe(cut.budget.mandatoryChars > cut.budget.maxChars);
  if (!cut.budget.overBudget) expect(cut.stats.chars, `${label}: chars`).toBeLessThanOrEqual(cut.budget.maxChars);

  // Each item's rank and role, from the zero-budget record; the winners there are exactly the decisions' winners.
  const roleOf = new Map(none.budget.omitted.map((o) => [key(o, o.chars), o]));
  const winnerIds = new Set(full.decisions.filter((d) => d.winner.provenance.entryId).map((d) => `${d.winner.provenance.library}|${d.winner.provenance.entryId}`));
  for (const i of everyItem(full).filter((x) => !isMandatory(x))) {
    const o = roleOf.get(key(i, i.text.length));
    expect(o, `${label}: no role for ${key(i, i.text.length)}`).toBeDefined();
    expect(o!.role === "winning_value", `${label}: winner role of ${o!.entryId}`).toBe(winnerIds.has(`${i.provenance.library}|${i.provenance.entryId}`));
    // A ranked note has a rank and lends no value to the decisions (a selected technique the editor cannot carry out
    // shows its style but lends nothing); every preference with no value the person stated or confirmed is one.
    if (o!.role === "ranked_note") expect(o!.rank !== null && o!.wins.length === 0 && !pkgCandidates(full).has(`${i.provenance.library}|${i.provenance.entryId}`), `${label}: ranked note ${o!.entryId}`).toBe(true);
    if (i.part === "personal_dna" && !i.style && i.provenance.confidence === "confirmed") expect(o!.role, `${label}: confirmed preference without a value`).toBe("ranked_note");
  }
  const keptNonMandatory = everyItem(cut).filter((i) => !isMandatory(i)).map((i) => roleOf.get(key(i, i.text.length))!);
  const omitted = cut.budget.omitted;
  // One order by rank, value or not, winner or loser: no item is kept that ranks below an item that went (by the cap or the budget).
  if (omitted.length && keptNonMandatory.length) {
    const highestWent = Math.min(...omitted.map((o) => levelOfRank(o.rank)));
    // Attached notes travel with the item before them and are checked through it (two techniques' notes for one
    // capability can share this helper's key, so their own record could be the other technique's).
    const lowest = keptNonMandatory.filter((o) => o.role !== "attached" && levelOfRank(o.rank) > highestWent).map((o) => `${o.entryId ?? o.part} (${o.rank ?? "supporting"})`);
    expect(lowest, `${label}: kept below a removed item`).toEqual([]);
  }
  // No path shows another source's value of the winner's rank or lower without the winner's.
  for (const d of cut.decisions) {
    if (d.winner.rank === "capability_or_security" || d.winner.provenance.library === "request" || (d.winner.value && typeof d.winner.value === "object" && "avoid" in (d.winner.value as object))) continue;
    const winnerKept = everyItem(cut).some((i) => i.provenance.entryId === d.winner.provenance.entryId && i.provenance.library === d.winner.provenance.library);
    // Another value for the path, from the winner's rank or lower (a stronger source can only have lost to a rejection).
    // A value the customer rejected lost to the rejection, not to the winner: the order is pinned before conflicts, so
    // at the winner's rank it may come first and stay; the avoid constraint and the decision still say it lost.
    const rejectedHere = (v: unknown) => cut.constraints.some((c) => c.kind === "avoid" && c.text.includes(`${d.path} ${JSON.stringify(v)}`));
    const lower = everyItem(cut).filter((i) => {
      const o = roleOf.get(key(i, i.text.length));
      return i.style && o && o.role !== "supporting" && leaves(i.style).has(d.path) && !(i.provenance.entryId === d.winner.provenance.entryId && i.provenance.library === d.winner.provenance.library)
        && rankIndex(o.rank!) >= rankIndex(d.winner.rank) && JSON.stringify(leaves(i.style).get(d.path)) !== JSON.stringify(d.winner.value) && !rejectedHere(leaves(i.style).get(d.path));
    });
    if (lower.length) expect(winnerKept, `${label}: ${d.path} shows ${lower.map((i) => i.provenance.entryId).join(", ")} without its winner`).toBe(true);
  }
}

// ---------------------------------------------------------------------------
// (a) The reviewer's probe
// ---------------------------------------------------------------------------

describe("(a) the reviewer's probe: industry and other free text never flip a value", () => {
  // Default budget, the seed techniques, format educational, three references that lend values (the third lends a
  // fast pace), one inferred slow preference. The references outrank the guess, so fast must win every time.
  const refs = [lending(1, { captions: { style: "boxed" } }), lending(2, { transitions: { frequency: "minimal" } }), lending(3, { pacing: { rhythm: "fast" } })];
  const slow = prefOf("inferred", "TEST inferred slow", { pacing: { rhythm: "slow" } });
  const extras: Partial<RetrieveInput>[] = [
    {}, { footageSummary: `TEST_FOOTAGE ${"a slow walk through a bright kitchen ".repeat(12)}` },
    { brief: { prompt: "a video", guide: `TEST_GUIDE ${"keep it calm and slow ".repeat(25)}` } },
    { audience: "first-time buyers looking for a calm, slow tour" },
  ];
  extras.push(Object.assign({}, ...extras));

  it("pacing.rhythm is fast from the third reference for every industry, with footage, guide and audience added", async () => {
    const seen: string[] = [];
    let first: EditingContextPackage | null = null;
    for (const industry of [null, "real estate", "restaurant", "fitness", "software", "luxury real estate agency"]) for (const extra of extras) {
      const input: RetrieveInput = { brandId: WS_A, format: "educational", brief: { prompt: "a video" }, industry, ...extra };
      const pkg = await retrieveEditingContext(input, deps({ refs, prefs: [slow] }));
      const d = decision(pkg, "pacing.rhythm")!;
      const label = `${industry} ${Object.keys(extra).join("+")}`;
      expect(d.winner, label).toMatchObject({ rank: "competitive_pattern", value: "fast", provenance: { entryId: refs[2].id } });
      expect(d.losers, label).toEqual([expect.objectContaining({ rank: "hypothesis", value: "slow" })]);
      // Every decision is the same, whatever the free text.
      first ??= pkg;
      expect(pkg.decisions, label).toEqual(first.decisions);
      // The winner's text is in the package, or recorded as left out; the inferred guess never stays in its place.
      const winnerIn = pkg.parts.competitive.some((i) => i.provenance.entryId === refs[2].id);
      if (!winnerIn) {
        expect(pkg.budget.omitted).toContainEqual(expect.objectContaining({ entryId: refs[2].id, role: "winning_value", rank: "competitive_pattern", wins: ["pacing.rhythm"], stage: "budget" }));
        expect(pkg.parts.personal_dna.map((i) => i.provenance.entryId)).not.toContain(slow.id);
      }
      seen.push(`${label}: ${d.winner.value}`);
    }
    expect(seen.length).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// (b) Conflicting values at every pair of adjacent ranks
// ---------------------------------------------------------------------------

type Source = { rank: ConflictRank; build: (rhythm: "slow" | "fast", n: number) => { prefs?: Preference[]; techniques?: Technique[]; refs?: ReferenceVideo[]; input?: Partial<RetrieveInput> } };
// The ladder in the order Phase 2 can produce it. brand_requirement has no source in Phase 2 (conflicts.ts), so
// project_instruction and confirmed_preference are the adjacent pair across it.
const SOURCES: Source[] = [
  { rank: "project_instruction", build: (r) => ({ prefs: [prefOf("temporary", `TEST project ${r}`, { pacing: { rhythm: r } })] }) },
  { rank: "confirmed_preference", build: (r) => ({ prefs: [prefOf("explicit", `TEST stated ${r}`, { pacing: { rhythm: r } })] }) },
  { rank: "professional_principle", build: (r, n) => ({ techniques: [tech(`test-principle-${n}`, { pacing: { rhythm: r } })] }) },
  { rank: "observed_preference", build: (r) => ({ prefs: [prefOf("observed", `TEST observed ${r}`, { pacing: { rhythm: r } })] }) },
  { rank: "competitive_pattern", build: (r, n) => ({ refs: [lending(`rank_${n}`, { pacing: { rhythm: r } }, 2)] }) },
  { rank: "hypothesis", build: (r) => ({ prefs: [prefOf("inferred", `TEST guessed ${r}`, { pacing: { rhythm: r } })] }) },
];

describe("(b) conflicting values at adjacent ranks under a budget that forces omissions", () => {
  // Short supporting text that fits in the room a winner needs, and long supporting text.
  const fillers: Partial<RetrieveInput>[] = [{ footageSummary: "TEST_FOOTAGE a room", brief: { prompt: "a short video for the weekend", guide: "TEST_GUIDE calm" } }, {
    footageSummary: `TEST_FOOTAGE ${"a long description of the footage ".repeat(14)}`,
    brief: { prompt: "a short video for the weekend", guide: `TEST_GUIDE ${"show it all ".repeat(40)}` },
    audience: "TEST audience of people who like slow and fast things",
  }];
  const filler = fillers[1];

  for (let k = 0; k < SOURCES.length - 1; k++) {
    const hi = SOURCES[k], lo = SOURCES[k + 1];
    for (const [hiValue, loValue] of [["slow", "fast"], ["fast", "slow"]] as const) {
      it(`${hi.rank} (${hiValue}) beats ${lo.rank} (${loValue}) and is the one kept`, async () => {
        const a = hi.build(hiValue, 1), b = lo.build(loValue, 2);
        const d = deps({ prefs: [...(a.prefs ?? []), ...(b.prefs ?? [])], techniques: [...(a.techniques ?? []), ...(b.techniques ?? [])], refs: [...(a.refs ?? []), ...(b.refs ?? [])] });
        for (const extra of fillers) {
          const input: RetrieveInput = { brandId: WS_A, format: "educational", projectId: P1, industry: "real estate", ...extra };
          const { full, none } = await bounds(input, d);
          const fd = decision(full, "pacing.rhythm")!;
          expect(fd.winner).toMatchObject({ rank: hi.rank, value: hiValue });
          // Room for the mandatory items and the winner's item (with its capability notes) and nothing else.
          const winnerId = fd.winner.provenance.entryId!;
          const winnerChars = everyItem(full).filter((i) => i.provenance.entryId === winnerId || i.text.startsWith(`${winnerId} needs`)).reduce((n, i) => n + i.text.length, 0);
          const mandatoryChars = everyItem(full).filter((i) => MANDATORY_PARTS.includes(i.part)).reduce((n, i) => n + i.text.length, 0);
          for (const maxChars of [mandatoryChars + winnerChars, mandatoryChars + winnerChars + 40]) {
            const cut = await retrieveEditingContext({ ...input, maxChars }, d);
            expect(decision(cut, "pacing.rhythm")!.winner).toMatchObject({ rank: hi.rank, value: hiValue, provenance: { entryId: winnerId } });
            expect(everyItem(cut).some((i) => i.provenance.entryId === winnerId), "winner kept").toBe(true);
            const loserId = fd.losers[0].provenance.entryId!;
            expect(everyItem(cut).some((i) => i.provenance.entryId === loserId), "loser left out").toBe(false);
            expect(cut.budget.omitted).toContainEqual(expect.objectContaining({ entryId: loserId, rank: lo.rank, role: "losing_value", stage: "budget" }));
            expect(cut.budget.omitted.length).toBeGreaterThan(1);
            expectHierarchyKept(full, none, cut, `${hi.rank}/${lo.rank} at ${maxChars}`);
          }
        }
      });
    }
  }

  it("capability_or_security beats project_instruction: an override the editor cannot carry out wins nothing", async () => {
    const input: RetrieveInput = { brandId: WS_A, format: "educational", ...filler, projectOverrides: { typography: { position: { x: 0.5, y: 0.2 } } }, maxChars: 200 };
    const pkg = await retrieveEditingContext(input, deps());
    expect(decision(pkg, "typography.position")!.winner).toMatchObject({ rank: "capability_or_security", value: null });
    expect(decision(pkg, "typography.position")!.losers).toEqual([expect.objectContaining({ rank: "project_instruction" })]);
    expect(pkg.constraints).toContainEqual(expect.objectContaining({ kind: "unsupported_capability", text: expect.stringContaining("typography.position cannot be set") }));
  });
});

// ---------------------------------------------------------------------------
// (c) A budget only the instructions and mandatory constraints fit
// ---------------------------------------------------------------------------

describe("(c) a budget so small only the person's words and the mandatory items fit", () => {
  const rejections = Array.from({ length: 15 }, (_, i) => prefOf("rejected", `TEST rejected ${i}`, { cta: { kind: (["follow", "comment", "save", "share", "visit"] as const)[i % 5] } }));
  const prefs = [
    prefOf("explicit", "TEST stated steady", { pacing: { rhythm: "steady" } }),
    prefOf("observed", "TEST observed handheld", { shots: { cameraMovement: "handheld" } }),
    prefOf("inferred", "TEST guessed fast", { pacing: { rhythm: "fast" } }),
    ...rejections,
  ];
  const techniques = [tech("test-smooth-camera", { shots: { cameraMovement: "smooth" } }), tech("test-cannot", { audio: { energy: "high" } }, { capabilities: [NONE_CAP] })];
  const refs = [lending("c1", { pacing: { rhythm: "slow" }, audio: { energy: "low" } })];
  const input: RetrieveInput = {
    brandId: WS_A, format: "educational", platform: "instagram", projectId: P1, objective: "TEST more bookings",
    brief: { prompt: `TEST_WORDS ${"Show the whole room, slowly, from the door. ".repeat(6)}`, chosen: "Length: 30 seconds", guide: "TEST_GUIDE be brief" },
    projectOverrides: { audio: { energy: "medium" } }, footageSummary: "TEST_FOOTAGE a room", maxChars: 120,
  };

  it("keeps them whole, reports the overflow, cuts no constraint, and lets no lower rank in", async () => {
    const d = deps({ prefs, techniques, refs });
    const { full, none } = await bounds(input, d);
    const pkg = await retrieveEditingContext(input, d);
    // Decisions are the ones made over everything: the stated steady pace wins, not the guess; the override wins energy.
    expect(decision(pkg, "pacing.rhythm")!.winner).toMatchObject({ rank: "confirmed_preference", value: "steady" });
    expect(decision(pkg, "audio.energy")!.winner).toMatchObject({ rank: "project_instruction", value: "medium" });
    expect(decision(pkg, "shots.cameraMovement")!.winner).toMatchObject({ rank: "professional_principle", value: "smooth" });
    expect(pkg.decisions).toEqual(full.decisions);
    // Every mandatory constraint is there: 15 rejections, the technique the editor cannot do, the overflow itself.
    expect(pkg.constraints.filter((c) => c.kind === "avoid")).toHaveLength(15);
    expect(pkg.constraints).toContainEqual(expect.objectContaining({ kind: "unsupported_capability", text: expect.stringContaining('Technique "test-cannot" is not executable') }));
    expect(pkg.constraints).toContainEqual(expect.objectContaining({ kind: "missing_data", text: expect.stringMatching(/^The person's words and the request's requirements alone are \d+ characters, over the context budget of 120\. They were kept whole/) }));
    // The person's words and choices whole; the objective and the platform; nothing else.
    expect(pkg.parts.customer_instructions.map((i) => i.text)).toEqual(full.parts.customer_instructions.map((i) => i.text));
    expect(pkg.parts.customer_instructions[0].text).toBe(`The person's own words: "${input.brief!.prompt!.trim()}"`);
    expect(everyItem(pkg).filter((i) => !MANDATORY_PARTS.includes(i.part))).toEqual([]);
    expect(pkg.budget).toMatchObject({ maxChars: 120, overBudget: true });
    expect(pkg.budget.mandatoryChars).toBe(pkg.stats.chars);
    // No value from a lower rank is in the package: the only item with a style is the override.
    expect(everyItem(pkg).filter((i) => i.style).map((i) => i.part)).toEqual(["customer_instructions"]);
    expectHierarchyKept(full, none, pkg, "tiny budget");
  });
});

// ---------------------------------------------------------------------------
// (d) Property-style: generated packages, varied budgets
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
function shuffled<T>(xs: readonly T[], r: ReturnType<typeof rng>): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = r.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

const PATHS: { value: (r: ReturnType<typeof rng>) => StyleSpec }[] = [
  { value: (r) => ({ pacing: { rhythm: r.pick(["slow", "steady", "fast"] as const) } }) },
  { value: (r) => ({ audio: { energy: r.pick(["low", "medium", "high"] as const) } }) },
  { value: (r) => ({ cta: { kind: r.pick(["follow", "comment", "save"] as const) } }) },
  { value: (r) => ({ shots: { cameraMovement: r.pick(["static", "handheld", "smooth"] as const) } }) },
];

type Case = { input: RetrieveInput; prefs: Preference[]; techniques: Technique[]; refs: ReferenceVideo[]; detail?: unknown };
function generate(seed: number): Case {
  const r = rng(seed);
  const prefs: Preference[] = [];
  for (let i = r.int(7); i > 0; i--) {
    const kind = r.pick(["explicit", "observed", "inferred", "temporary", "rejected"] as const);
    prefs.push(prefOf(kind, `TEST gen ${seed}.${i} ${kind}${" with a longer name".repeat(r.int(3))}`, r.pick(PATHS).value(r)));
  }
  // An approved style sheet: its notes are a confirmed preference with no style value (a ranked note), and a pace
  // choice sometimes adds a confirmed value. Temporary preferences for this project come from the kinds above.
  const detail = r.chance(0.5) ? { video: { sheet: {
    direction: r.chance(0.5) ? { pace: r.pick(["calm", "steady", "fast"]) } : {},
    notes: Array.from({ length: 1 + r.int(3) }, (_, k) => `TEST sheet note ${seed}.${k}${" kept when approving".repeat(r.int(6))}`), at: "2026-11-28T10:00:00.000Z",
  } } } : undefined;
  const techniques: Technique[] = [];
  for (let i = r.int(5); i > 0; i--) {
    const style = Object.assign({}, r.pick(PATHS).value(r), r.chance(0.4) ? r.pick(PATHS).value(r) : {});
    techniques.push(tech(`test-gen-${seed}-${i}`, style, {
      evidenceClass: r.pick(["professional_principle", "hypothesis"] as const),
      formats: r.chance(0.8) ? ["educational"] : [],
      industries: r.chance(0.5) ? ["real estate"] : [],
      description: `TEST technique ${seed}.${i} ${"for a real estate tour, fast or slow ".repeat(r.int(4))}`,
      capabilities: r.chance(0.3) ? [PARTIAL_CAP] : r.chance(0.1) ? [NONE_CAP] : [],
    }));
  }
  const refs: ReferenceVideo[] = [];
  for (let i = r.int(6); i > 0; i--) {
    const chars = Object.assign({}, r.pick(PATHS).value(r), r.chance(0.3) ? r.pick(PATHS).value(r) : {});
    refs.push(lending(`gen_${seed}_${i}`, chars, r.int(4), r.chance(0.7) ? "educational" : null));
  }
  const input: RetrieveInput = {
    brandId: WS_A, format: "educational", projectId: P1, maxChars: r.int(5000),
    industry: r.pick([null, "real estate", "restaurant", "fitness"]),
    brief: { prompt: r.pick(["a video", "a fast real estate tour", "slow and calm"]), ...(r.chance(0.5) ? { guide: `TEST_GUIDE ${"guide words ".repeat(r.int(40))}` } : {}) },
    ...(r.chance(0.5) ? { footageSummary: `TEST_FOOTAGE ${"footage words ".repeat(r.int(30))}` } : {}),
    ...(r.chance(0.3) ? { audience: "TEST audience" } : {}),
    ...(r.chance(0.3) ? { objective: "TEST more bookings" } : {}),
    ...(r.chance(0.3) ? { projectOverrides: r.pick(PATHS).value(r) } : {}),
  };
  return { input, prefs, techniques, refs, detail };
}
const depsOf = (c: Case, r?: ReturnType<typeof rng>): RetrievalDeps => deps({
  prefs: r ? shuffled(c.prefs, r) : c.prefs, techniques: r ? shuffled(c.techniques, r) : c.techniques, refs: r ? shuffled(c.refs, r) : c.refs, detail: c.detail,
});

describe("(d) property: over generated packages and budgets, truncation never lowers a path's rank", () => {
  it("400 seeded cases keep the hierarchy, the decisions and an exact omission record", async () => {
    let omittedSome = 0, overBudget = 0, winnerOmitted = 0, noteOmitted = 0, noteKeptOverSupport = 0, temporaryKept = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const c = generate(seed);
      const { full, none } = await bounds(c.input, depsOf(c));
      const cut = await retrieveEditingContext(c.input, depsOf(c));
      expectHierarchyKept(full, none, cut, `seed ${seed}`);
      // Shuffled loader output gives the same package.
      const again = await retrieveEditingContext(c.input, depsOf(c, rng(seed * 31)));
      expect(strip(again), `seed ${seed} shuffled`).toEqual(strip(cut));
      if (cut.budget.omitted.length) omittedSome++;
      if (cut.budget.overBudget) overBudget++;
      if (cut.budget.omitted.some((o) => o.role === "winning_value")) winnerOmitted++;
      if (cut.budget.omitted.some((o) => o.role === "ranked_note")) noteOmitted++;
      if (cut.parts.personal_dna.some((i) => i.provenance.entryId === "brand_detail.video.sheet.notes") && cut.budget.omitted.some((o) => o.role === "supporting")) noteKeptOverSupport++;
      if (cut.parts.personal_dna.some(isMandatory) && cut.budget.omitted.length) temporaryKept++;
    }
    // The generator reaches every regime.
    expect(omittedSome).toBeGreaterThan(100);
    expect(overBudget).toBeGreaterThan(0);
    expect(winnerOmitted).toBeGreaterThan(0);
    // ... including a ranked note cut at its rank, a ranked note kept while supporting text went, and a temporary preference kept while other items went.
    expect(noteOmitted).toBeGreaterThan(0);
    expect(noteKeptOverSupport).toBeGreaterThan(0);
    expect(temporaryKept).toBeGreaterThan(0);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// (e) Determinism
// ---------------------------------------------------------------------------

describe("(e) determinism: same input, same package, whatever order the loaders return", () => {
  const prefs = [
    prefOf("explicit", "TEST stated slow", { pacing: { rhythm: "slow" } }),
    prefOf("explicit", "TEST stated fast", { pacing: { rhythm: "fast" } }),
    prefOf("rejected", "TEST no follow ask", { cta: { kind: "follow" } }),
    prefOf("rejected", "TEST no comment ask", { cta: { kind: "comment" } }),
    prefOf("observed", "TEST observed static", { shots: { cameraMovement: "static" } }),
  ];
  const techniques = [tech("test-det-a", { shots: { cameraMovement: "smooth" } }), tech("test-det-b", { shots: { cameraMovement: "handheld" } }), tech("test-det-c", { audio: { energy: "high" } }, { capabilities: [PARTIAL_CAP] })];
  // Two references with the same address: only their ids tell them apart.
  const twin = (characteristics: ReferenceInput["characteristics"]) => ref(WS_A, { platform: "instagram", contentUrl: "https://www.instagram.com/reel/TEST_twin/", accountHandle: "TEST_twin", format: "educational", source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed", characteristics });
  const refs = [twin({ audio: { energy: "low" } }), twin({ audio: { energy: "medium" } }), lending("det", { pacing: { rhythm: "steady" } })];
  const input: RetrieveInput = { brandId: WS_A, format: "educational", industry: "real estate", brief: { prompt: "a video", guide: "TEST_GUIDE calm" }, footageSummary: "TEST_FOOTAGE a room" };

  for (const maxChars of [4000, 900, 300]) {
    it(`at a budget of ${maxChars}`, async () => {
      const one = await retrieveEditingContext({ ...input, maxChars }, deps({ prefs, techniques, refs }));
      const two = await retrieveEditingContext({ ...input, maxChars }, deps({ prefs, techniques, refs }));
      expect(strip(two)).toEqual(strip(one));
      const r = rng(maxChars);
      for (let i = 0; i < 12; i++) {
        const shuffledPkg = await retrieveEditingContext({ ...input, maxChars }, deps({ prefs: shuffled(prefs, r), techniques: shuffled(techniques, r), refs: shuffled(refs, r) }));
        expect(strip(shuffledPkg), `permutation ${i}`).toEqual(strip(one));
      }
    });
  }
});

// ---------------------------------------------------------------------------
// (f) The omission record
// ---------------------------------------------------------------------------

describe("(f) the omission record lists exactly what was dropped, with rank and reason", () => {
  it("names each item, its part, its rank, its role and the paths it won", async () => {
    const stated = prefOf("explicit", "TEST stated slow", { pacing: { rhythm: "slow" } });
    const guess = prefOf("inferred", "TEST guessed fast", { pacing: { rhythm: "fast" } });
    const principle = tech("test-omit-principle", { shots: { cameraMovement: "smooth" } }, { capabilities: [PARTIAL_CAP] });
    const competitor = lending("omit", { pacing: { rhythm: "fast" } }, 3);
    const input: RetrieveInput = { brandId: WS_A, format: "educational", brief: { prompt: "a video", guide: "TEST_GUIDE calm" }, footageSummary: "TEST_FOOTAGE a room" };
    const d = deps({ prefs: [stated, guess], techniques: [principle], refs: [competitor] });
    const { full, none } = await bounds(input, d);
    expect(full.budget).toMatchObject({ overBudget: false, omitted: [] });
    const itemOf = (id: string) => everyItem(full).find((i) => i.provenance.entryId === id)!;
    const notes = full.parts.capabilities.filter((i) => i.text.startsWith("test-omit-principle needs"));
    expect(notes.length).toBeGreaterThan(0);
    // Room for the mandatory items and the two winners (with the technique's notes): the losers and the supporting text go.
    const room = full.budget.mandatoryChars + itemOf(stated.id).text.length + itemOf(principle.id).text.length + notes.reduce((n, i) => n + i.text.length, 0);
    const pkg = await retrieveEditingContext({ ...input, maxChars: room }, d);
    expect(pkg.budget.omitted).toEqual([
      { part: "competitive", kind: "data", entryId: competitor.id, source: "test_fixture reference (synthetic test record)", rank: "competitive_pattern", role: "losing_value", wins: [], chars: itemOf(competitor.id).text.length, stage: "budget", reason: expect.stringMatching(/^character budget/) },
      { part: "personal_dna", kind: "preference", entryId: guess.id, source: guess.source, rank: "hypothesis", role: "losing_value", wins: [], chars: itemOf(guess.id).text.length, stage: "budget", reason: expect.stringMatching(/^character budget/) },
      { part: "footage_analysis", kind: "data", source: "footage understanding as given in the request", rank: null, role: "supporting", wins: [], chars: full.parts.footage_analysis[0].text.length, stage: "budget", reason: expect.stringMatching(/^character budget/) },
      { part: "socia_guidance", kind: "internal_guidance", source: "SOCIA's own guidance", rank: null, role: "supporting", wins: [], chars: full.parts.socia_guidance[0].text.length, stage: "budget", reason: expect.stringMatching(/^character budget/) },
    ]);
    expectHierarchyKept(full, none, pkg, "omission record");
    // One room less: the lower-ranked winner (the principle) goes with its notes; the stated preference stays.
    const tighter = await retrieveEditingContext({ ...input, maxChars: room - 1 }, d);
    expect(tighter.budget.omitted.slice(0, 1 + notes.length)).toEqual([
      expect.objectContaining({ part: "professional", entryId: principle.id, rank: "professional_principle", role: "winning_value", wins: ["shots.cameraMovement"], stage: "budget" }),
      ...notes.map((n) => expect.objectContaining({ part: "capabilities", kind: "capability", entryId: n.provenance.entryId, rank: "professional_principle", role: "attached", stage: "budget" })),
    ]);
    expect(tighter.parts.personal_dna.map((i) => i.provenance.entryId)).toEqual([stated.id]);
    expect(tighter.constraints).toContainEqual(expect.objectContaining({ kind: "missing_data", text: expect.stringContaining(`${tighter.budget.omitted.length} items were left out to fit the context budget`) }));
    expectHierarchyKept(full, none, tighter, "omission record, tighter");
  });
});

// ---------------------------------------------------------------------------
// (g) The two ordering rules that break ties between values of one rank
// ---------------------------------------------------------------------------

describe("(g) ties between values of one rank are never broken by words", () => {
  it("selected techniques are ordered without industry or shared words", async () => {
    // Same fit (made for the format), same rank and confidence: the id breaks the tie, so test-a-steady wins.
    const a = tech("test-a-steady", { pacing: { rhythm: "steady" } });
    const b = tech("test-b-fast", { pacing: { rhythm: "fast" } }, { industries: ["real estate"], description: "TEST a fast real estate tour, room by room.", name: "TEST fast real estate tour" });
    for (const [industry, prompt] of [["real estate", "a fast real estate tour"], ["fitness", "a video"], [null, "fast real estate tour room by room"]] as const) {
      const pkg = await retrieveEditingContext({ brandId: WS_A, format: "educational", industry, brief: { prompt } }, deps({ techniques: [b, a] }));
      expect(decision(pkg, "pacing.rhythm")!.winner, `${industry} / ${prompt}`).toMatchObject({ rank: "professional_principle", value: "steady", provenance: { entryId: a.id } });
    }
  });

  it("kept preferences are ordered without the request's words", async () => {
    // Two stated preferences for every format, the same age: the id breaks the tie (the first made wins).
    const steady = prefOf("explicit", "TEST steady pace", { pacing: { rhythm: "steady" } });
    const fast = prefOf("explicit", "TEST fast real estate tours", { pacing: { rhythm: "fast" } });
    expect(steady.id < fast.id).toBe(true);
    for (const [industry, prompt] of [["real estate", "fast real estate tours"], [null, "fast real estate tours"], ["real estate", "a video"]] as const) {
      const pkg = await retrieveEditingContext({ brandId: WS_A, industry, objective: "fast real estate tours", brief: { prompt } }, deps({ prefs: [fast, steady] }));
      expect(decision(pkg, "pacing.rhythm")!.winner, `${industry} / ${prompt}`).toMatchObject({ rank: "confirmed_preference", value: "steady", provenance: { entryId: steady.id } });
    }
  });
});

// ---------------------------------------------------------------------------
// (h) Ranked items with no style value, this project's temporary preferences, and the budget guard
// ---------------------------------------------------------------------------

describe("(h) a stated preference with no value keeps its rank; this project's temporary preferences are never cut", () => {
  const AT = "2026-11-28T10:00:00.000Z";
  // An approved style sheet with notes only: kind explicit, confidence confirmed, no style value.
  const sheet = { video: { sheet: { direction: {}, notes: [`TEST keep the warm light and the close shots of hands ${"and the steam off the cup ".repeat(4)}`], at: AT } } };
  const NOTES = "brand_detail.video.sheet.notes";
  const input: RetrieveInput = {
    brandId: WS_A, format: "educational", projectId: P1, industry: "cafe", audience: "TEST audience of people who like coffee",
    brief: { prompt: "a video" }, footageSummary: "TEST_FOOTAGE a cafe at dawn", transcript: "TEST we open at seven",
  };

  it("style sheet notes survive while the footage summary, transcript and audience text are dropped", async () => {
    const d = deps({ detail: sheet });
    const { full, none } = await bounds(input, d);
    const notes = full.parts.personal_dna.find((i) => i.provenance.entryId === NOTES)!;
    expect(notes.style).toBeUndefined();
    for (const p of ["footage_analysis", "dialogue", "brand"] as const) expect(full.parts[p][0].text.length).toBeLessThan(notes.text.length);
    const pkg = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + notes.text.length }, d);
    expect(pkg.parts.personal_dna.map((i) => i.provenance.entryId)).toEqual([NOTES]);
    for (const p of ["footage_analysis", "dialogue", "brand"] as const) {
      expect(pkg.parts[p], p).toEqual([]);
      expect(pkg.budget.omitted).toContainEqual(expect.objectContaining({ part: p, rank: null, role: "supporting", stage: "budget" }));
    }
    expectHierarchyKept(full, none, pkg, "sheet notes over supporting text");
  });

  it("when the notes must be cut, the record gives their real rank, and they stay ahead of a lower-ranked value", async () => {
    const observed = prefOf("observed", "TEST observed fast", { pacing: { rhythm: "fast" } });
    const d = deps({ detail: sheet, prefs: [observed] });
    const { full, none } = await bounds(input, d);
    const notes = full.parts.personal_dna.find((i) => i.provenance.entryId === NOTES)!;
    // Only the mandatory items fit: the notes go, recorded at their rank.
    const tight = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars }, d);
    expect(tight.budget.omitted).toContainEqual({ part: "personal_dna", kind: "preference", entryId: NOTES, source: "brand_detail.video.sheet.notes (approved 2026-11-28)", rank: "confirmed_preference", role: "ranked_note", wins: [], chars: notes.text.length, stage: "budget", reason: expect.stringMatching(/^character budget/) });
    expectHierarchyKept(full, none, tight, "notes cut");
    // Room for the notes only: they stay and the observed value (lower rank, it won its path) goes, recorded as such.
    const room = await retrieveEditingContext({ ...input, maxChars: full.budget.mandatoryChars + notes.text.length }, d);
    expect(room.parts.personal_dna.map((i) => i.provenance.entryId)).toEqual([NOTES]);
    expect(room.budget.omitted).toContainEqual(expect.objectContaining({ entryId: observed.id, rank: "observed_preference", role: "winning_value", wins: ["pacing.rhythm"] }));
    expect(decision(room, "pacing.rhythm")!.winner).toMatchObject({ rank: "observed_preference", value: "fast" });
    expectHierarchyKept(full, none, room, "notes over a lower value");
  });

  it("a temporary preference for this project survives a budget that fits only the other mandatory items", async () => {
    const temporary = prefOf("temporary", "TEST this project slow", { pacing: { rhythm: "slow" } });
    const stated = prefOf("explicit", "TEST stated fast", { pacing: { rhythm: "fast" } });
    const d = deps({ prefs: [temporary, stated], detail: sheet });
    const { full, none } = await bounds(input, d);
    const others = everyItem(full).filter((i) => MANDATORY_PARTS.includes(i.part)).reduce((n, i) => n + i.text.length, 0);
    const pkg = await retrieveEditingContext({ ...input, maxChars: others }, d);
    expect(pkg.parts.personal_dna.map((i) => i.provenance.entryId)).toEqual([temporary.id]);
    expect(pkg.budget.omitted.map((o) => o.entryId)).not.toContain(temporary.id);
    expect(decision(pkg, "pacing.rhythm")!.winner).toMatchObject({ rank: "project_instruction", value: "slow", provenance: { entryId: temporary.id } });
    // Mandatory items alone are now over the budget: kept whole, and said.
    expect(pkg.budget).toMatchObject({ overBudget: true, mandatoryChars: others + pkg.parts.personal_dna[0].text.length });
    expect(pkg.constraints).toContainEqual(expect.objectContaining({ kind: "missing_data", text: expect.stringContaining(`over the context budget of ${others}`) }));
    expectHierarchyKept(full, none, pkg, "temporary preference");
  });

  it("a budget that is NaN, negative or not finite falls back to the default, and the package says so", async () => {
    const d = deps({ detail: sheet });
    const base = await retrieveEditingContext(input, d);
    expect(base.budget).toMatchObject({ maxChars: DEFAULT_MAX_CHARS, invalidMaxChars: null });
    for (const maxChars of [Number.NaN, -1, -0.5, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const pkg = await retrieveEditingContext({ ...input, maxChars }, d);
      expect(pkg.budget.maxChars, String(maxChars)).toBe(DEFAULT_MAX_CHARS);
      // Said, not silent: the budget records what was given, and a constraint says the default was used.
      expect(pkg.budget.invalidMaxChars, String(maxChars)).toBe(String(maxChars));
      expect(pkg.constraints, String(maxChars)).toContainEqual(expect.objectContaining({ kind: "missing_data", text: `The context budget given (${String(maxChars)}) is not a finite number of zero or more, so the default of ${DEFAULT_MAX_CHARS} characters was used.` }));
      // Otherwise the package is the default budget's.
      const same = (p: EditingContextPackage) => ({ ...strip(p), constraints: p.constraints.filter((c) => c.provenance.source !== "maxChars"), budget: { ...p.budget, invalidMaxChars: null } });
      expect(same(pkg), String(maxChars)).toEqual(same(base));
    }
    // Zero is a budget: only the mandatory items.
    expect((await retrieveEditingContext({ ...input, maxChars: 0 }, d)).budget).toMatchObject({ maxChars: 0, invalidMaxChars: null });
  });
});
