// A preference for one of the brand's own kinds of video (kindScope.ts) in retrieval (retrieve.ts, inventory D66) and
// in the carry rule (conflicts.ts carriedFrom). Written to find faults: over many made-up brands, a cut that names no
// kind is byte for byte what it would be without the brand's kind-scoped preferences; a cut that names a kind reads
// that kind's preferences, which then act exactly as a format-scoped one does on a cut for its format, and no other
// kind's. The kind's name and key are never in the package. Pure; no model call. Every record is synthetic ("TEST").

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECISION_SOURCE } from "@/lib/editingDna/answers";
import { HELD_UNTIL_CONFIRMED } from "@/lib/editingDna/cutAuthority";
import { SAME_RANK, SAME_RANK_KIND, SEEN_IN_EDITOR_TERMS, carriedFrom, type CarrySource } from "./conflicts";
import { contextBlock } from "./contextBlock";
import { CUT_LIMITS, cutRequest, knowledgeForCut } from "./cut";
import { keyWordsRule } from "./personalize";
import { retrieveEditingContext, type RetrieveInput } from "./retrieve";
import { FORMATS, PLATFORMS, type StyleSpec } from "./style";
import { P1, P2, WS_A, WS_B, deps, listedTestOwner, pref, stated } from "./testFixtures";
import type { EditingContextPackage, Preference } from "./types";

// A kind entry can be written only while this is on (kindScope.ts kindsOn); it is set nowhere outside tests.
beforeEach(() => { vi.stubEnv("EDITING_DNA_KINDS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

/** A small seeded generator, so a failure names its brand and can be run again. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}

// Keys that appear in nothing else a test writes, so finding one in a package can only be the key leaking.
const KEYS = ["zqkindrecipes", "zqkindvlogs"] as const;
const TIMES = ["2026-11-29T00:00:00.000Z", "2026-11-30T00:00:00.000Z", "2026-12-01T00:00:00.000Z"];
/** Measure paths (ranges), rule paths (settings the editor sets by rule), what was seen, and others. */
const VALUES: StyleSpec[] = [
  { pacing: { cutsPerMin: { min: 20, max: 30 } } } as StyleSpec,
  { pacing: { cutsPerMin: { min: 8, max: 12 } } } as StyleSpec,
  { pacing: { rhythm: "fast" } } as StyleSpec,
  { pacing: { rhythm: "slow" } } as StyleSpec,
  { captions: { background: { kind: "box" } } },
  { captions: { background: { kind: "none" } } },
  { captions: { placement: { slot: "top" } } },
  { captions: { placement: { slot: "bottom" }, highlight: { mode: "none" } } },
  { captions: { highlight: { mode: "selective", color: "#ff3366" } } },
  { captions: { style: "subtitle" } },
  { captions: { seen: { position: "top", background: "none", highlight: "none", weight: "bold" } } } as StyleSpec,
  { captions: { seen: { position: "bottom", background: "box", highlight: "color", highlightColor: "#33cc66" } } } as StyleSpec,
  { captions: { seen: { position: "lower_middle", background: "band" } } } as StyleSpec,
  { captions: { seen: { position: "middle" }, placement: { slot: "top" } } } as StyleSpec,
  { typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } } as StyleSpec,
  { transitions: { preferred: ["cut"], frequency: "minimal" } } as StyleSpec,
];
const SAVED: unknown[] = [
  null,
  { video: { brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark" }, width: 1080, height: 1920 } } },
  { video: { brand: { style: { font: "montserrat", textBox: "none", captions: { position: "lower" } }, width: 1080, height: 1920 } } },
  { video: { sheet: { direction: { pace: "calm" }, notes: ["Keep it upbeat"], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } },
];
const STANDINGS = ["explicit", "rejected", "observed", "inferred", "temporary"] as const;

function input(kind: (typeof STANDINGS)[number], value: StyleSpec, source: string) {
  const category = Object.keys(value)[0];
  const base = kind === "observed" ? { kind, confidence: "high" as const, source: "TEST scan", observations: 9, isSynthetic: true }
    : kind === "inferred" ? { kind, confidence: "medium" as const, source: "TEST guess", isSynthetic: true }
    : kind === "temporary" ? { ...stated, kind, projectId: P1, source }
    : { ...stated, kind, source };
  return { ...base, category, value } as Record<string, unknown>;
}

type Brand = { all: Preference[]; kindRows: Preference[]; detail: unknown };
/** One made-up brand: brand-wide preferences (some for a format or a platform) and kind-scoped ones, of every standing. */
function brand(seed: number, ws = WS_A): Brand {
  const r = rng(seed);
  const all: Preference[] = [];
  const kindRows: Preference[] = [];
  const source = () => r.pick([DECISION_SOURCE.confirmed, DECISION_SOURCE.rejected, "TEST customer instruction"]);
  for (let i = 0, n = Math.floor(r.next() * 7); i < n; i++) {
    const scope = r.pick([{}, {}, {}, { platforms: ["tiktok" as const] }, { formats: ["talking_head" as const] }]);
    all.push(pref(ws, { ...input(r.pick(STANDINGS), r.pick(VALUES), source()), name: `TEST brand ${i}`, ...scope } as never, { status: r.chance(0.1) ? "deprecated" : "active", updatedAt: r.pick(TIMES) }));
  }
  for (let i = 0, n = 1 + Math.floor(r.next() * 5); i < n; i++) {
    const scope = r.chance(0.2) ? { platforms: [r.pick(PLATFORMS)] } : {};
    const p = pref(ws, { ...input(r.pick(STANDINGS), r.pick(VALUES), source()), name: `TEST kind ${i}`, formats: [`kind:${r.pick(KEYS)}`], ...scope } as never, { status: r.chance(0.1) ? "deprecated" : "active", updatedAt: r.pick(TIMES) });
    all.push(p);
    kindRows.push(p);
  }
  // Shuffled, so nothing depends on the loader's order.
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return { all, kindRows, detail: r.pick(SAVED) };
}

function request(seed: number): RetrieveInput {
  const r = rng(seed * 7919);
  const prompt = r.chance(0.6) ? "TEST a video" : null;
  return {
    brandId: WS_A,
    brief: { prompt, expanded: null, chosen: prompt ? null : "TEST chosen settings", guide: null },
    format: r.chance(0.3) ? r.pick(FORMATS) : null,
    platform: r.chance(0.3) ? r.pick(PLATFORMS) : null,
    projectId: r.pick([null, P1, P2]),
    ...(r.chance(0.15) ? { styleCategories: [r.pick(["pacing", "captions", "typography"] as const)] } : {}),
  };
}

const run = (req: RetrieveInput, prefs: Preference[], detail: unknown, techniques?: []) =>
  retrieveEditingContext(req, { ...deps({ prefs, ...(detail ? { detail } : {}), ...(techniques ? { techniques } : {}) }), clock: () => 0 });
/** Everything a cut is given: the package without its record of what was dropped and its counts, and the block. */
function given(pkg: EditingContextPackage, req: RetrieveInput): string {
  const { filtered: _f, stats, ...rest } = pkg;
  const block = contextBlock(pkg, { keyWords: keyWordsRule(req.brief), maxChars: CUT_LIMITS.blockChars });
  return JSON.stringify({ ...rest, stats: { returned: stats.returned, chars: stats.chars }, block });
}

const BRANDS = 250;
const CARRY_PATHS = SEEN_IN_EDITOR_TERMS["captions.seen"].leaves;

describe("kind-scoped preferences never leak into a cut that does not name their kind", () => {
  it(`for ${BRANDS} brands: a request that names no kind is byte for byte the brand without its kind-scoped rows; only the record differs`, async () => {
    const bad: string[] = [];
    let carried = 0, d66 = 0, avoids = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const b = brand(seed);
      const req = request(seed);
      const withKinds = await run(req, b.all, b.detail);
      const without = await run(req, b.all.filter((p) => !b.kindRows.includes(p)), b.detail);
      if (given(withKinds, req) !== given(without, req)) bad.push(`brand ${seed}`);
      // Only filtered differs, and its extra items are D66 records of this brand's active kind-scoped rows, none else.
      const extra = withKinds.filtered.items.filter((x) => !without.filtered.items.some((y) => JSON.stringify(y) === JSON.stringify(x)));
      if (extra.some((x) => x.inventory !== "D66" || !b.kindRows.some((p) => p.id === x.entryId))) bad.push(`brand ${seed}: extra record ${JSON.stringify(extra)}`);
      d66 += extra.length;
      if (JSON.stringify(withKinds).includes(KEYS[0]) || JSON.stringify(withKinds).includes(KEYS[1])) bad.push(`brand ${seed}: a kind's key is in the package`);
      carried += withKinds.filtered.counts.filter((c) => c.inventory === "D65" && c.what.includes(", carried")).reduce((n, c) => n + (c.count ?? 0), 0);
      avoids += withKinds.constraints.filter((c) => c.kind === "avoid").length;
    }
    expect(bad).toEqual([]);
    // The made-up brands reached the cases the property is about.
    expect(d66).toBeGreaterThan(BRANDS);
    expect(carried).toBeGreaterThan(20);
    expect(avoids).toBeGreaterThan(20);
  }, 240_000);

  it(`for ${BRANDS} brands: a request for a kind no preference names is the brand without its kind-scoped rows; another kind's rows are absent`, async () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= BRANDS; seed++) {
      const b = brand(seed);
      const req = request(seed);
      const unknown = await run({ ...req, kind: "zqkindneverused" }, b.all, b.detail);
      const without = await run(req, b.all.filter((p) => !b.kindRows.includes(p)), b.detail);
      if (given(unknown, req) !== given(without, req)) bad.push(`brand ${seed}: unknown kind`);
      // Named kind K: as the brand without the other kind's rows.
      for (const k of KEYS) {
        const named = await run({ ...req, kind: k }, b.all, b.detail);
        const own = await run({ ...req, kind: k }, b.all.filter((p) => !b.kindRows.includes(p) || p.formats[0] === `kind:${k}`), b.detail);
        if (given(named, req) !== given(own, req)) bad.push(`brand ${seed}: kind ${k}`);
        if (JSON.stringify(named).includes(KEYS[0]) || JSON.stringify(named).includes(KEYS[1])) bad.push(`brand ${seed}: a kind's key is in the package`);
      }
    }
    expect(bad).toEqual([]);
  }, 240_000);

  it(`for ${BRANDS} brands: on its own kind's cut, a kind-scoped preference decides exactly as the same preference for a format does on a cut for that format`, async () => {
    // The format stand-in is one no other row of the brand is for; techniques are left out, since a named format
    // selects SOCIA's techniques for it and a kind selects none.
    const F = "documentary" as const;
    const bad: string[] = [];
    let kindWins = 0, whole = 0, kindRules = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const b = brand(seed);
      const req = { ...request(seed), format: null };
      for (const k of KEYS) {
        const byKind = await run({ ...req, kind: k }, b.all, b.detail, []);
        const asFormat = b.all.map((p) => (p.formats[0] === `kind:${k}` ? { ...p, formats: [F] } : p));
        const byFormat = await run({ ...req, format: F }, asFormat, b.detail, []);
        // Where the brand holds a captions answer about what was seen, the three caption settings it may be carried into
        // are where the two scopes part on purpose (conflicts.ts carriedFrom): a format-scoped answer can be carried and
        // a format-scoped preference stands a brand-wide part aside; a kind-scoped one does neither. Everywhere else, and
        // everywhere for a brand with no such answer, they decide alike.
        const carryable = b.all.some((p) => (p.value as { captions?: { seen?: unknown } }).captions?.seen);
        // The one word that differs by design (step 3): where a kind's own entry won at the same rank, the rule says the
        // entry for this cut's kind of video came first (conflicts.ts SAME_RANK_KIND), never the format; read back as
        // the format's words for the comparison, and held exactly below.
        const asFormatWords = (x: EditingContextPackage) => x.decisions.map((d) => ({ ...d, rule: d.rule.replace(SAME_RANK_KIND, SAME_RANK) }));
        const at = (ds: EditingContextPackage["decisions"]) => JSON.stringify(carryable ? ds.filter((d) => !CARRY_PATHS.includes(d.path)) : ds);
        if (at(asFormatWords(byKind)) !== at(byFormat.decisions)) bad.push(`brand ${seed}, kind ${k}`);
        if (!carryable) whole += 1;
        const mine = new Set(b.kindRows.filter((p) => p.formats[0] === `kind:${k}`).map((p) => p.id));
        for (const d of byKind.decisions) {
          if (carryable && CARRY_PATHS.includes(d.path)) continue;
          const kindWords = d.rule.includes(SAME_RANK_KIND);
          const formatWords = byFormat.decisions.find((x) => x.path === d.path)?.rule.includes(SAME_RANK) ?? false;
          if (kindWords !== (mine.has(d.winner.provenance.entryId ?? "") && formatWords)) bad.push(`brand ${seed}: rule at ${d.path}: ${d.rule}`);
          if (kindWords) kindRules += 1;
        }
        kindWins += byKind.decisions.filter((d) => mine.has(d.winner.provenance.entryId ?? "")).length;
        // The item says it is for this cut's kind of video, and never names it.
        for (const i of byKind.parts.personal_dna) if (mine.has(i.provenance.entryId ?? "")) {
          if (!i.text.includes("(for this cut's kind of video)") || i.why !== "scoped to this cut's kind of video") bad.push(`brand ${seed}: item ${i.text} / ${i.why}`);
        }
      }
    }
    expect(bad).toEqual([]);
    expect(kindWins).toBeGreaterThan(50);
    expect(whole).toBeGreaterThan(100);
    expect(kindRules).toBeGreaterThan(0);
  }, 240_000);
});

describe("one brand, one kind, by hand", () => {
  const brandWide = () => pref(WS_A, { ...stated, category: "pacing", name: "TEST brand-wide fast pacing", value: { pacing: { rhythm: "fast" } } }, { updatedAt: TIMES[2] });
  const forKind = () => pref(WS_A, { ...stated, category: "pacing", name: "TEST slow pacing", value: { pacing: { rhythm: "slow" } }, formats: ["kind:zqkindrecipes"] }, { updatedAt: TIMES[0] });
  const noForKind = () => pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST no box", value: { captions: { background: { kind: "box" } } }, formats: ["kind:zqkindrecipes"] });

  it("on the kind's cut, the kind's preference wins over an equal-rank brand-wide one, even an older one over a newer", async () => {
    const [w, k] = [brandWide(), forKind()];
    const pkg = await run({ brandId: WS_A, kind: "zqkindrecipes" }, [w, k], null, []);
    const d = pkg.decisions.find((x) => x.path === "pacing.rhythm")!;
    expect(d.winner.provenance.entryId).toBe(k.id);
    expect(d.winner.value).toBe("slow");
    expect(d.losers.map((l) => l.provenance.entryId)).toEqual([w.id]);
    expect(pkg.filtered.items.filter((x) => x.inventory === "D66")).toEqual([]);
  });

  it("on a cut that names no kind, another kind, or the kind in other capitals, the brand-wide value stands and the kind's preference is recorded, not named by kind", async () => {
    const [w, k] = [brandWide(), forKind()];
    for (const kind of [undefined, null, "", "zqkindvlogs", "Zqkindrecipes", " zqkindrecipes"]) {
      const pkg = await run({ brandId: WS_A, kind }, [w, k], null, []);
      const d = pkg.decisions.find((x) => x.path === "pacing.rhythm")!;
      expect(d.winner.provenance.entryId, String(kind)).toBe(w.id);
      expect(d.losers).toEqual([]);
      expect(pkg.filtered.items).toEqual([{
        inventory: "D66", stage: "filter", library: "preferences", kind: "stated", entryId: k.id, name: "TEST slow pacing", rank: "confirmed_preference",
        reason: kind ? "it applies to one kind of video only and this cut is of another kind" : "it applies to one kind of video only and this cut names no kind of video",
      }]);
      expect(JSON.stringify(pkg)).not.toContain("zqkind");
    }
  });

  it("a kind-scoped rejection is never an avoid on a cut that names no kind or another kind, and is one on the kind's own cut", async () => {
    const no = noForKind();
    const other = pref(WS_A, { ...stated, category: "captions", name: "TEST captions on a box", value: { captions: { background: { kind: "box" } } } });
    for (const kind of [null, "zqkindvlogs"]) for (const format of [null, "restaurant" as const]) {
      const pkg = await run({ brandId: WS_A, kind, format }, [no, other], null, []);
      expect(pkg.constraints.filter((c) => c.kind === "avoid")).toEqual([]);
      expect(pkg.constraints.some((c) => /unknown/i.test(c.text) && /kind/i.test(c.text))).toBe(false);
      expect(pkg.decisions.find((d) => d.path === "captions.background")!.winner.provenance.entryId).toBe(other.id);
    }
    const own = await run({ brandId: WS_A, kind: "zqkindrecipes" }, [no, other], null, []);
    expect(own.constraints.filter((c) => c.kind === "avoid").map((c) => c.provenance.entryId)).toEqual([no.id]);
    expect(own.decisions.find((d) => d.path === "captions.background")!.winner.value).toEqual({ avoid: { kind: "box" } });
    expect(JSON.stringify(own)).not.toContain("zqkind");
  });

  it("a malformed kind scope (as the database refuses it) applies to no cut, whatever kind or format is named", async () => {
    const good = forKind();
    // Rows the schema would refuse, as a loader could still hand them over: never used.
    const bad = [["kind:zqkindrecipes", "kind:zqkindvlogs"], ["kind:zqkindrecipes", "documentary"], ["kind:"], ["kind:Zqkindrecipes"]].map((formats, i) => ({ ...good, id: `00000000-0000-4000-8000-99999999990${i}`, formats } as unknown as Preference));
    for (const kind of [null, "zqkindrecipes", "zqkindvlogs"]) for (const format of [null, "documentary" as const]) {
      const pkg = await run({ brandId: WS_A, kind, format }, bad, null, []);
      expect(pkg.decisions).toEqual([]);
      expect(pkg.constraints.filter((c) => c.kind === "avoid")).toEqual([]);
      expect(pkg.filtered.items.map((x) => x.inventory)).toEqual(["D66", "D66", "D66", "D66"]);
      expect(pkg.filtered.items.every((x) => x.reason === "its kind of video scope is not one well-formed kind, so it applies to no cut")).toBe(true);
    }
  });

  it("two brands with the same kind key: each cut reads only its own brand's", async () => {
    const a = forKind();
    const b = pref(WS_B, { ...stated, category: "pacing", name: "TEST B pacing", value: { pacing: { rhythm: "fast" } }, formats: ["kind:zqkindrecipes"] });
    const pa = await run({ brandId: WS_A, kind: "zqkindrecipes" }, [a, b], null, []);
    const pb = await run({ brandId: WS_B, kind: "zqkindrecipes" }, [a, b], null, []);
    expect(pa.decisions.map((d) => d.winner.provenance.entryId)).toEqual([a.id]);
    expect(pb.decisions.map((d) => d.winner.provenance.entryId)).toEqual([b.id]);
    expect(JSON.stringify(pa)).not.toContain("TEST B pacing");
    expect(JSON.stringify(pb)).not.toContain("TEST slow pacing");
    expect(pa.filtered.counts.find((c) => c.inventory === "D32" && c.what === "preferences of another brand")?.count).toBe(1);
  });

  it("a kind-scoped preference for this project is used on its kind's cut for this project only", async () => {
    const t = pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "pacing", name: "TEST project slow", value: { pacing: { rhythm: "slow" } }, formats: ["kind:zqkindrecipes"] });
    expect((await run({ brandId: WS_A, kind: "zqkindrecipes", projectId: P1 }, [t], null, [])).decisions[0].winner.rank).toBe("project_instruction");
    expect((await run({ brandId: WS_A, kind: "zqkindrecipes", projectId: P2 }, [t], null, [])).decisions).toEqual([]);
    const none = await run({ brandId: WS_A, projectId: P1 }, [t], null, []);
    expect(none.decisions).toEqual([]);
    expect(none.parts.customer_instructions).toEqual([]);
  });
});

describe("the carry of the captions as seen and kinds (property test 5)", () => {
  const seenAnswer = (over: Partial<CarrySource> = {}): CarrySource => ({
    id: "a-brand", kind: "explicit", confidence: "confirmed", updatedAt: TIMES[0], projectId: null, formats: [],
    value: { captions: { seen: { position: "top", background: "none", highlight: "none" } } } as StyleSpec, ...over,
  });

  it("a newer kind-scoped captions answer does not stop the brand-wide carry, and is never carried itself", () => {
    const brandWide = seenAnswer();
    const newerForKind = seenAnswer({ id: "b-kind", updatedAt: TIMES[2], formats: ["kind:zqkindrecipes"], value: { captions: { seen: { position: "bottom", background: "box", highlight: "none" } } } as StyleSpec });
    const ctx = { savedCaptions: false, preferences: [brandWide, newerForKind] };
    expect(carriedFrom(brandWide, ctx)).toEqual({ carried: { "captions.background": { kind: "none" }, "captions.placement": { slot: "top" }, "captions.highlight": { mode: "none" } }, aside: {} });
    expect(carriedFrom(newerForKind, ctx)).toEqual({ carried: {}, aside: {} });
    // Without a scope on it the newer answer would have stopped every part (the rule this test guards).
    expect(Object.keys(carriedFrom(brandWide, { savedCaptions: false, preferences: [brandWide, { ...newerForKind, formats: [] }] }).carried)).toEqual([]);
  });

  it("a kind-scoped preference at a caption setting does not stand the brand-wide part aside, while a format-scoped one still does", () => {
    const brandWide = seenAnswer();
    const at = (formats: string[]): CarrySource => ({ id: "c-other", kind: "explicit", confidence: "confirmed", updatedAt: TIMES[1], projectId: null, formats, value: { captions: { background: { kind: "box" } } } });
    expect(carriedFrom(brandWide, { savedCaptions: false, preferences: [brandWide, at(["kind:zqkindrecipes"])] }).carried["captions.background"]).toEqual({ kind: "none" });
    expect(carriedFrom(brandWide, { savedCaptions: false, preferences: [brandWide, at(["talking_head"])] }).aside["captions.background"]).toBe("another");
  });

  it("through retrieval: on a cut that names no kind the brand-wide carry is made; on the kind's cut the kind's own setting comes first", async () => {
    const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST captions as seen", value: { captions: { seen: { position: "top", background: "none", highlight: "none" } } } as StyleSpec, source: DECISION_SOURCE.confirmed }, { updatedAt: TIMES[0] });
    const newer = pref(WS_A, { ...stated, category: "captions", name: "TEST captions as seen for a kind", value: { captions: { seen: { position: "bottom", background: "box" } } } as StyleSpec, source: DECISION_SOURCE.confirmed, formats: ["kind:zqkindrecipes"] }, { updatedAt: TIMES[2] });
    const boxForKind = pref(WS_A, { ...stated, category: "captions", name: "TEST box for a kind", value: { captions: { background: { kind: "box" } } }, formats: ["kind:zqkindrecipes"] }, { updatedAt: TIMES[1] });
    const none = await run({ brandId: WS_A }, [answer, newer, boxForKind], null, []);
    expect(none.decisions.map((d) => [d.path, d.winner.provenance.entryId, d.winner.value])).toEqual([
      ["captions.background", answer.id, { kind: "none" }], ["captions.highlight", answer.id, { mode: "none" }], ["captions.placement", answer.id, { slot: "top" }],
    ]);
    const own = await run({ brandId: WS_A, kind: "zqkindrecipes" }, [answer, newer, boxForKind], null, []);
    const bg = own.decisions.find((d) => d.path === "captions.background")!;
    expect(bg.winner.provenance.entryId).toBe(boxForKind.id);
    expect(bg.losers.map((l) => l.provenance.entryId)).toEqual([answer.id]);
    expect(own.decisions.find((d) => d.path === "captions.placement")!.winner.provenance.entryId).toBe(answer.id);
  });
});

describe("a cut's request and the staging hold-back", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("cutRequest passes the kind through, and gives null where none is passed (as every caller does today)", () => {
    const a = { client: null, ownerId: "u-test", wsId: WS_A, brief: null, brandDetail: null };
    expect(cutRequest(a)!.kind).toBeNull();
    expect(cutRequest({ ...a, kind: "zqkindrecipes" })!.kind).toBe("zqkindrecipes");
  });

  it("a kind-scoped answer made on My Editing Style is held back before the profile is confirmed, even on its kind's cut", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const answer = pref(WS_A, { ...stated, category: "pacing", name: "TEST kind answer", value: { pacing: { rhythm: "slow" } }, formats: ["kind:zqkindrecipes"], source: DECISION_SOURCE.confirmed });
    const mine = pref(WS_A, { ...stated, category: "transitions", name: "TEST minimal transitions", value: { transitions: { preferred: ["cut"], frequency: "minimal" } } });
    const args = { client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a video" }, brandDetail: null, kind: "zqkindrecipes" };
    const held = (await knowledgeForCut({ ...args, holdBack: HELD_UNTIL_CONFIRMED }, deps({ prefs: [answer, mine] }), { svc: listedTestOwner() }))!;
    expect(held.pkg.decisions.map((d) => d.winner.provenance.entryId)).not.toContain(answer.id);
    expect(held.pkg.filtered.counts.find((c) => c.inventory === "D62")?.count).toBe(1);
    expect(held.block).not.toContain("TEST kind answer");
    const read = (await knowledgeForCut({ ...args, holdBack: null }, deps({ prefs: [answer, mine] }), { svc: listedTestOwner() }))!;
    expect(read.pkg.decisions.find((d) => d.path === "pacing.rhythm")!.winner.provenance.entryId).toBe(answer.id);
    expect(read.block).not.toContain("zqkind");
  });
});
