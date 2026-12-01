// The saved-style reader on stored data of any shape (Noah, 2026-12-01, the narrow fix limited to the reader): a
// malformed saved style never makes retrieval throw; each field of a shape the reader does not expect, and each value
// the owner stored that the editor refuses, is recorded by name with its real rank and why; a refused value the person
// stored is theirs, never a default nobody chose; the confirmed words about the type survive when no typography value
// does; a well-formed saved style gives exactly the package acdc58a0 gave; and under any budget a lower-ranked value
// never stands over a higher-ranked one. In-memory loaders, no database (the PGlite side is
// supabase/tests/editingKnowledgeSavedStyle.test.ts), no AI call. Every record is synthetic.
//
// Sections 1 to 5 fail on 4f60bb46 (the reader before this fix); section 6 is the backward-compatibility snapshot.

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { leaves, rankIndex } from "./conflicts";
import { readExistingStyle, type ExistingDrop, type ExistingPreference } from "./existingStyle";
import { compatPackages } from "./existingStyleCompatCases";
import { retrieveEditingContext, type RetrieveInput } from "./retrieve";
import type { StyleSpec } from "./style";
import { PACKAGE_PARTS, type BudgetOmission, type ConflictRank, type EditingContextPackage, type PackageItem, type Preference, type PreferenceInput, type Technique } from "./types";
import { P1, WS_A, deps, pref, seedTechniques } from "./testFixtures";

// The reader can be made to throw, to show retrieval goes on without it (section 5). Otherwise it is the real one.
const guard = vi.hoisted(() => ({ throwNow: false }));
vi.mock("./existingStyle", async (importOriginal) => {
  const m = await importOriginal<typeof import("./existingStyle")>();
  return { ...m, readExistingStyle: (...a: Parameters<typeof m.readExistingStyle>) => { if (guard.throwNow) throw new Error("TEST reader failure"); return m.readExistingStyle(...a); } };
});

const AT = "2026-11-28T10:00:00.000Z";
const F_SHEET = "brand_detail.video.sheet";
const F_BRAND = "brand_detail.video.brand.style";
const F_VS = "brand_detail.videoStyle";
const everyItem = (pkg: EditingContextPackage) => PACKAGE_PARTS.flatMap((p) => pkg.parts[p]);
const request = (over: Partial<RetrieveInput> = {}): RetrieveInput => ({ brandId: WS_A, brief: { prompt: "TEST a video" }, maxChars: 1e9, ...over });
const run = (detail: unknown, over: Partial<RetrieveInput> = {}, prefs: Preference[] = []) => retrieveEditingContext(request(over), deps({ detail, prefs, techniques: [] }));
const constraintFor = (pkg: EditingContextPackage, field: string) => pkg.constraints.filter((c) => c.kind === "missing_data" && c.provenance.entryId === field);

/** A confirmed (or read) video style in lib/videoStyle.ts's shape, every field well formed unless `identity` says otherwise. */
const videoStyle = (confirmed_at: string | null, identity: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [1, 2, 3].map((i) => ({ id: String(i), from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 + i })),
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] } },
  identity: { background: "", text: "#FFFFFF", accent: "", palette: ["#111111"], font: "condensed", type: "Bold condensed capitals", logo: { spot: "top", what: "" }, characters: "", stage: "", formats: [], ...identity },
  structure: { hooks: [], pacing: "", spines: [], endings: [] },
  ...over,
});
const stated = (name: string, value: StyleSpec, over: Partial<PreferenceInput> = {}, row: Partial<Preference> = {}) =>
  pref(WS_A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: Object.keys(value)[0] as PreferenceInput["category"], name, value, ...over }, row);

// ===========================================================================
// 1. A malformed saved style never makes retrieval throw; the rest is read, field by field
// ===========================================================================

describe("1. a saved style of a shape the reader does not expect", () => {
  const CASES: [string, unknown, string, RegExp][] = [
    ["a palette that is not a list", { videoStyle: videoStyle(AT, { palette: "#111111, #ffffff" }) }, `${F_VS}.identity.palette`, /^Video style palette "#111111, #ffffff"$/],
    ["a logo spot that is not words", { videoStyle: videoStyle(AT, { logo: { spot: 3, what: "" } }) }, `${F_VS}.identity.logo.spot`, /^Video style logo spot 3$/],
    ["formats that are not a list", { videoStyle: videoStyle(AT, { formats: "reels" }) }, `${F_VS}.identity.formats`, /^Video style formats "reels"$/],
    ["a source that is not a source", { videoStyle: videoStyle(AT, { palette: "red" }, { sources: [null, { from: "own" }] }) }, `${F_VS}.identity.palette`, /^Video style palette "red"$/],
    ["a sheet choice named like a built-in (constructor)", { video: { sheet: { direction: { constructor: "calm", pace: "calm" }, notes: [], at: AT } } }, `${F_SHEET}.direction.constructor`, /^Style sheet choice constructor: calm$/],
  ];

  it.each(CASES)("%s: the reader does not throw and names the field", (_l, detail, field, what) => {
    const { dropped } = readExistingStyle(detail, WS_A);
    expect(dropped.filter((d) => d.field === field && what.test(d.what) && d.confirmed)).toHaveLength(1);
  });

  it.each(CASES)("%s: retrieval returns a package, with the field by name at its rank and in a constraint", async (_l, detail, field, what) => {
    const pkg = await run(detail);
    const hit = pkg.filtered.items.filter((x) => x.entryId === field && what.test(x.name));
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ stage: "load", library: "brand", kind: "confirmed", rank: "confirmed_preference" });
    expect(constraintFor(pkg, field).map((c) => c.text)).toEqual([`${hit[0].name} (set or confirmed by the person) was not used: ${hit[0].reason}.`]);
  });

  it("the rest of a confirmed video style is still read when one field is malformed (per field, not all or nothing)", async () => {
    const pkg = await run({ videoStyle: videoStyle(AT, { palette: "#111111", logo: { spot: 3 }, formats: "reels" }) });
    const ids = pkg.parts.personal_dna.map((i) => i.provenance.entryId);
    expect(ids).toEqual(expect.arrayContaining([`${F_VS}.identity.type`, `${F_VS}.measured.own`]));
    expect(pkg.decisions.find((d) => d.path === "typography.color")!.winner).toMatchObject({ rank: "confirmed_preference", value: "#ffffff" });
  });

  it("a stored explicit preference is still in the package beside a malformed saved style", async () => {
    const p = stated("TEST stated slow pace", { pacing: { rhythm: "slow" } });
    const pkg = await run({ videoStyle: videoStyle(AT, { palette: "#111111" }) }, {}, [p]);
    expect(pkg.decisions.find((d) => d.path === "pacing.rhythm")!.winner).toMatchObject({ rank: "confirmed_preference", value: "slow", provenance: { entryId: p.id } });
  });
});

// ===========================================================================
// 2. Invalid values the owner set in the brand video style: each by name, with its rank and why
// ===========================================================================

describe("2. invalid brand video style values the owner set", () => {
  const style = { font: "anton", accent: "red", textBox: "dark", captions: { position: "top", size: "xl", highlight: "yellow", animation: "spin", box: "yes", uppercase: true, preset: "nope" } };
  const EXPECT: [string, string][] = [
    ["accent", 'Brand video style accent "red"'], ["captions.size", 'Brand video style caption size "xl"'], ["captions.highlight", 'Brand video style highlight "yellow"'],
    ["captions.animation", 'Brand video style caption animation "spin"'], ["captions.box", 'Brand video style caption box "yes"'], ["captions.preset", 'Brand video style caption style "nope"'],
  ];
  it.each(EXPECT)("%s is recorded by name at confirmed_preference, with the reason and a constraint", async (f, name) => {
    const pkg = await run({ video: { brand: { style } } });
    const hit = pkg.filtered.items.filter((x) => x.entryId === `${F_BRAND}.${f}`);
    expect(hit).toEqual([{ inventory: "B3", stage: "load", library: "brand", kind: "confirmed", entryId: `${F_BRAND}.${f}`, name, rank: "confirmed_preference", reason: expect.stringContaining("not a value the editor accepts") }]);
    expect(constraintFor(pkg, `${F_BRAND}.${f}`)).toHaveLength(1);
  });

  it("the valid fields are still used", async () => {
    const pkg = await run({ video: { brand: { style } } });
    expect(pkg.decisions.find((d) => d.path === "captions.case")!.winner).toMatchObject({ rank: "confirmed_preference", value: "upper" });
    expect(pkg.parts.personal_dna.find((i) => i.provenance.entryId === `${F_BRAND}.captions`)!.style).toEqual({ captions: { case: "upper", placement: { slot: "top" } } });
    expect(pkg.parts.personal_dna.find((i) => i.provenance.entryId === `${F_BRAND}.text`)!.style).toEqual({ typography: { background: { kind: "box", color: "#000000", opacity: 0.72 }, font: { category: "display", match: "exact", supportedFontId: "anton" } } });
  });
});

// ===========================================================================
// 3. An invalid value the person stored is theirs, never a default nobody chose
// ===========================================================================

describe("3. an invalid stored value is not counted as a default", () => {
  it("a font the editor refuses is the person's, named at its rank; only the fields they stored nothing in are defaults", async () => {
    const pkg = await run({ video: { brand: { style: { font: "comic sans", captions: { position: "top" } } } } });
    expect(pkg.filtered.items.filter((x) => x.entryId === `${F_BRAND}.font`)).toEqual([expect.objectContaining({ kind: "confirmed", rank: "confirmed_preference", name: 'Brand video style font "comic sans"' })]);
    // textBox, captions.box, captions.uppercase, captions.preset: nothing stored, so defaults. Not the font.
    expect(pkg.filtered.counts.filter((c) => c.inventory === "B3" && c.what === "brand video style fields with a default").map((c) => c.count)).toEqual([4]);
  });

  it("the reader marks only absent (or null) fields as defaults", () => {
    const { dropped } = readExistingStyle({ video: { brand: { style: { font: 7, textBox: null, captions: { box: "on", uppercase: false } } } } }, WS_A);
    expect(dropped.filter((d) => !d.confirmed).map((d) => d.field).sort()).toEqual([`${F_BRAND}.captions.position`, `${F_BRAND}.captions.preset`, `${F_BRAND}.textBox`]);
    expect(dropped.filter((d) => d.confirmed && d.inventory === "B3").map((d) => d.field).sort()).toEqual([`${F_BRAND}.captions.box`, `${F_BRAND}.font`]);
  });
});

// ===========================================================================
// 4. Confirmed words about the type are kept when no typography value survives
// ===========================================================================

describe("4. identity.type with no typography value", () => {
  it("is kept as the text of a ranked confirmed item", async () => {
    const pkg = await run({ videoStyle: videoStyle(AT, { font: "comic", text: "red", type: "Bold condensed capitals, centred" }) });
    const item = pkg.parts.personal_dna.find((i) => i.provenance.entryId === `${F_VS}.identity.type`)!;
    expect(item).toBeDefined();
    expect(item.text).toContain("Type: Bold condensed capitals, centred");
    expect(item.text).toContain("confirmed");
    expect(item.style).toBeUndefined();
  });

  it("under a tight budget it is removed only at its rank, on the record", async () => {
    const detail = { videoStyle: videoStyle(AT, { font: "comic", text: "red", type: "Bold condensed capitals" }) };
    const pkg = await run(detail, { maxChars: 0 });
    expect(pkg.budget.omitted.filter((o) => o.entryId === `${F_VS}.identity.type`)).toEqual([expect.objectContaining({ rank: "confirmed_preference", role: "ranked_note", stage: "budget" })]);
  });
});

// ===========================================================================
// 5. A reader that throws all the same: retrieval goes on and says so
// ===========================================================================

describe("5. the call site", () => {
  it("a reader that throws leaves retrieval running, with a constraint and the other libraries' items", async () => {
    const p = stated("TEST stated slow pace", { pacing: { rhythm: "slow" } });
    guard.throwNow = true;
    try {
      const pkg = await run({ videoStyle: videoStyle(AT) }, {}, [p]);
      expect(pkg.constraints.filter((c) => c.kind === "missing_data" && c.text.startsWith("The brand's existing style (brand_detail) could not be read (TEST reader failure)"))).toHaveLength(1);
      expect(pkg.filtered.counts).toContainEqual(expect.objectContaining({ inventory: "D1", library: "brand", count: null }));
      expect(pkg.parts.personal_dna.map((i) => i.provenance.entryId)).toEqual([p.id]);
    } finally { guard.throwNow = false; }
  });
});

// ===========================================================================
// 6. Generated shapes: never throws, every stored field the person set is accounted for
// ===========================================================================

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

const HUGE = `TEST ${"huge ".repeat(20_000)}`;
/** Anything JSON can hold, of no particular shape. */
function junk(r: Rng, depth = 0): unknown {
  switch (r.int(depth > 1 ? 9 : 12)) {
    case 0: return null;
    case 1: return r.pick([0, -1, 3, 1e308, 0.5]);
    case 2: return r.chance(0.5);
    case 3: return "";
    case 4: return r.pick(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]);
    case 5: return r.pick(["TEST words", "red", "#12345", "#ABCDEF", "top-left", "calm"]);
    case 6: return HUGE;
    case 7: return [];
    case 8: return {};
    case 9: return Array.from({ length: 1 + r.int(4) }, () => junk(r, depth + 1));
    default: return Object.fromEntries(Array.from({ length: 1 + r.int(3) }, () => [r.pick(["a", "font", "spot", "constructor", "name", "x"]), junk(r, depth + 1)]));
  }
}
/** A field's value: absent, a valid one, or junk. */
const field = (r: Rng, validValues: readonly unknown[]): unknown => (r.chance(0.2) ? undefined : r.chance(0.45) ? r.pick(validValues) : junk(r));
const put = (o: Record<string, unknown>, k: string, v: unknown) => { if (v !== undefined) o[k] = v; };

function genSheet(r: Rng): unknown {
  if (r.chance(0.12)) return junk(r);
  const o: Record<string, unknown> = {};
  if (r.chance(0.85)) {
    if (r.chance(0.2)) o.direction = junk(r);
    else {
      const d: Record<string, unknown> = {};
      for (const k of ["pace", "captions", "animation", "transitions", "look", "music", "lead", "Pace", "constructor", "toString", "zzz"]) if (r.chance(0.35)) d[k] = field(r, ["calm", "fast", "steady", "clean", "bold", "word", "none", "subtle", "lots", "cuts", "smooth", "punchy", "natural", "cinematic", "bright", "upbeat", "person", "qqq"]);
      o.direction = d;
    }
  }
  if (r.chance(0.7)) o.notes = r.chance(0.25) ? junk(r) : Array.from({ length: r.int(11) }, () => (r.chance(0.7) ? `TEST note ${r.int(100)}${r.chance(0.1) ? " long".repeat(60) : ""}` : junk(r)));
  put(o, "cutPauses", r.chance(0.5) ? field(r, [true, false]) : undefined);
  put(o, "sources", r.chance(0.4) ? field(r, [["TEST"], []]) : undefined);
  put(o, "at", r.chance(0.8) ? field(r, [AT, "2026-11-01"]) : undefined);
  if (r.chance(0.1)) o.extra = junk(r);
  return o;
}

function genBrand(r: Rng): unknown {
  if (r.chance(0.08)) return junk(r);
  const b: Record<string, unknown> = { width: 1080, height: 1920 };
  if (r.chance(0.1)) { b.style = junk(r); return b; }
  const s: Record<string, unknown> = {};
  put(s, "font", field(r, ["anton", "inter", "kaushan", "serif", "montserrat", "playfair"]));
  put(s, "accent", field(r, ["#5b4bd6", "#ABCDEF"]));
  put(s, "textBox", field(r, ["dark", "none", "accent", "light", "outline", "plain"]));
  if (r.chance(0.8)) {
    if (r.chance(0.15)) s.captions = junk(r);
    else {
      const c: Record<string, unknown> = {};
      put(c, "position", field(r, ["top", "middle", "lower", "bottom"]));
      put(c, "size", field(r, ["s", "m", "l"]));
      put(c, "box", field(r, [true, false]));
      put(c, "uppercase", field(r, [true, false]));
      put(c, "preset", field(r, ["classic", "boxed", "pop", "karaoke"]));
      put(c, "highlight", field(r, ["#ffd60a", "#FF0000"]));
      put(c, "animation", r.chance(0.4) ? field(r, ["pop", "fade", "slide"]) : undefined);
      put(c, "font", r.chance(0.3) ? field(r, ["montserrat", "anton"]) : undefined);
      put(c, "followFont", r.chance(0.2) ? field(r, [true]) : undefined);
      put(c, "textBox", r.chance(0.3) ? field(r, ["none", "outline", "plain"]) : undefined);
      if (r.chance(0.1)) c.extra = junk(r);
      s.captions = c;
    }
  }
  if (r.chance(0.1)) s.extra = junk(r);
  b.style = s;
  return b;
}

function genVideoStyle(r: Rng): unknown {
  if (r.chance(0.08)) return junk(r);
  if (r.chance(0.06)) return { version: 2, ...(r.chance(0.5) ? { confirmed_at: AT } : {}) };
  const confirmed = r.chance(0.6) ? AT : r.pick([null, junk(r)]);
  if (r.chance(0.1)) return videoStyle(confirmed as string | null, {}, { identity: r.pick([HUGE, 5, ["TEST"], true]) });
  const id: Record<string, unknown> = {};
  put(id, "background", field(r, ["#111111", ""]));
  put(id, "text", field(r, ["#FFFFFF", "red", ""]));
  put(id, "accent", field(r, ["#FFD400", ""]));
  put(id, "key", field(r, ["#00FF00"]));
  put(id, "palette", r.chance(0.7) ? (r.chance(0.5) ? Array.from({ length: r.int(12) }, () => (r.chance(0.7) ? r.pick(["#111111", "#ffffff", "#00ff00"]) : junk(r))) : field(r, [["#111111"], []])) : undefined);
  put(id, "font", field(r, ["condensed", "sans", "serif", "comic", "constructor"]));
  put(id, "fontName", r.chance(0.3) ? field(r, ["TEST Grotesk", ""]) : undefined);
  put(id, "fontMatch", r.chance(0.2) ? junk(r) : undefined);
  put(id, "type", field(r, ["Bold condensed capitals", "", HUGE]));
  put(id, "logo", r.chance(0.2) ? junk(r) : r.chance(0.8) ? (() => { const l: Record<string, unknown> = {}; put(l, "spot", field(r, ["none", "top-left", "top-center", "center", "bottom-right", "middle"])); put(l, "what", field(r, ["TEST logo", ""])); return l; })() : undefined);
  put(id, "characters", field(r, ["TEST mascot", ""]));
  put(id, "stage", field(r, ["TEST desk", ""]));
  put(id, "formats", field(r, [[], [{ name: "TEST format", made: "mixed", look: "TEST look", spine: "", ids: [] }]]));
  if (r.chance(0.1)) id.extra = junk(r);
  const over: Record<string, unknown> = {};
  if (r.chance(0.2)) over.sources = r.pick([[null, 5, { from: "own" }], [], [{ from: "competitor" }]]);
  if (r.chance(0.2)) over.measured = r.pick([junk(r), { own: junk(r) }, { own: { seconds: junk(r), cutsPer10s: junk(r), palette: junk(r) }, competitors: junk(r), voice: junk(r) }]);
  if (r.chance(0.15)) over.limitations = junk(r);
  if (r.chance(0.15)) over.structure = junk(r);
  return { ...videoStyle(confirmed as string | null, {}, over), identity: id };
}

function genDetail(r: Rng): unknown {
  if (r.chance(0.04)) return junk(r);
  const out: Record<string, unknown> = {};
  if (r.chance(0.05)) out.video = junk(r);
  else if (r.chance(0.85)) {
    const video: Record<string, unknown> = {};
    put(video, "sheet", r.chance(0.6) ? genSheet(r) : undefined);
    put(video, "brand", r.chance(0.6) ? genBrand(r) : undefined);
    out.video = video;
  }
  put(out, "videoStyle", r.chance(0.7) ? genVideoStyle(r) : undefined);
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const none = (v: unknown) => v === undefined || v === null;
const said = (v: unknown) => !none(v) && v !== "" && !(Array.isArray(v) && !v.length);

/**
 * The stored fields the person set, worked out from the stored data alone (not from the reader): full paths, and
 * whether the person set or confirmed it (the sheet and the brand video style always; the video style's look once
 * confirmed). Left out, each for a reason: the sheet's `sources` and `at` (its record, not a choice; see the README's
 * known limits for `at`), "cut every pause" off (false: nothing to carry), the brand style's width and height (its
 * size, not a style), the video style's fontMatch (SOCIA's own record) and everything SOCIA measured or read
 * (counted, not the person's), and a value that says nothing (null, empty words, an empty list).
 */
function personFields(detail: unknown): { path: string; confirmed: boolean }[] {
  const out: { path: string; confirmed: boolean }[] = [];
  if (!isObj(detail)) return out;
  const add = (path: string, confirmed = true) => out.push({ path, confirmed });
  const video = detail.video;
  if (!none(video) && !isObj(video)) add("brand_detail.video");
  if (isObj(video)) {
    const sheet = video.sheet;
    if (!none(sheet)) {
      if (!isObj(sheet)) add(F_SHEET);
      else for (const [k, v] of Object.entries(sheet)) {
        if (k === "sources" || k === "at") continue;
        if (k === "direction") {
          if (v && typeof v === "object") for (const dk of Object.keys(v)) add(`${F_SHEET}.direction.${dk}`);
          else if (!none(v)) add(`${F_SHEET}.direction`);
        } else if (k === "notes") {
          if (Array.isArray(v) ? v.some((n) => !(typeof n === "string" && !n.trim()) && !none(n)) : !none(v)) add(`${F_SHEET}.notes`);
        } else if (k === "cutPauses") {
          if (!none(v) && v !== false) add(`${F_SHEET}.cutPauses`);
        } else add(`${F_SHEET}.${k}`);
      }
    }
    const brand = video.brand;
    if (!none(brand)) {
      if (!isObj(brand)) add("brand_detail.video.brand");
      else if (!none(brand.style)) {
        if (!isObj(brand.style)) add(F_BRAND);
        else for (const [k, v] of Object.entries(brand.style)) {
          if (none(v) && k !== "captions") continue;
          if (k === "captions" && isObj(v)) { for (const [ck, cv] of Object.entries(v)) if (!none(cv) || !["position", "size", "box", "uppercase", "preset", "highlight", "animation", "font", "followFont", "textBox"].includes(ck)) add(`${F_BRAND}.captions.${ck}`); }
          else if (!none(v)) add(`${F_BRAND}.${k}`);
        }
      }
    }
  }
  const vs = detail.videoStyle;
  if (!none(vs)) {
    // Confirmed once confirmed_at holds a date in words (an empty one confirms nothing).
    const confirmed = isObj(vs) && typeof vs.confirmed_at === "string" && vs.confirmed_at !== "";
    if (!isObj(vs) || vs.version !== 1 || typeof vs.read_at !== "string" || !vs.identity || !Array.isArray(vs.sources)) { add(F_VS, confirmed); return out; }
    if (!isObj(vs.identity)) { add(`${F_VS}.identity`, confirmed); return out; }
    for (const [k, v] of Object.entries(vs.identity)) {
      if (k === "fontMatch" || !said(v)) continue;
      if (k === "logo" && isObj(v)) { if (!none(v.spot) && v.spot !== "") add(`${F_VS}.identity.logo.spot`, confirmed); if (said(v.what)) add(`${F_VS}.identity.logo.what`, confirmed); }
      // Every other field of the look, known to the reader or not, is the person's once confirmed.
      else add(`${F_VS}.identity.${k}`, confirmed);
    }
  }
  return out;
}

const covers = (fields: string[] | undefined, path: string) => (fields ?? []).some((q) => path === q || path.startsWith(`${q}.`));

describe("6. generated shapes: the reader never throws and accounts for every stored field the person set", () => {
  it("640 seeded brand_details with every field of video.sheet, video.brand and videoStyle malformed in turn", async () => {
    // A sheet with no valid approval date is dated now by sanitizeSheet (a known limit, docs/editing-knowledge/README.md),
    // so the clock is pinned for the determinism check.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
    try { await generatedShapes(); } finally { vi.useRealTimers(); }
  }, 120_000);
});

async function generatedShapes() {
  {
    const seen = { confirmedDrops: 0, invalidBrand: 0, malformedIdentity: 0, typeOnly: 0, wholeRefused: 0, huge: 0, prototypeKeys: 0, prefs: 0 };
    for (let seed = 1; seed <= 640; seed++) {
      const r = rng(seed);
      const detail = genDetail(r);
      const label = `seed ${seed}`;
      let read: { preferences: ExistingPreference[]; dropped: ExistingDrop[] };
      expect(() => { read = readExistingStyle(detail, WS_A); }, label).not.toThrow();
      const { preferences, dropped } = read!;

      // Every stored field the person set: kept as a value or text (a preference), or recorded by name with a reason.
      for (const f of personFields(detail)) {
        const byPref = preferences.filter((p) => covers(p.fields, f.path));
        const byDrop = dropped.filter((d) => covers(d.fields, f.path));
        expect(byPref.length + byDrop.length, `${label}: ${f.path} not accounted for`).toBeGreaterThan(0);
        // What the person set or confirmed is never only counted: a confirmed preference or a confirmed record covers it.
        if (f.confirmed) expect(byPref.some((p) => p.confidence === "confirmed") || byDrop.some((d) => d.confirmed), `${label}: ${f.path} only counted`).toBe(true);
      }
      for (const d of dropped) {
        expect(d.reason.length, `${label}: reason`).toBeGreaterThan(10);
        expect(d.what.length, `${label}: what of ${d.field} is shortened`).toBeLessThan(400);
      }

      // Through retrieval: a package; each confirmed record by name at confirmed_preference with a constraint; each preference in the package.
      const pkg = await run(detail);
      for (const d of dropped.filter((x) => x.confirmed)) {
        expect(pkg.filtered.items.filter((x) => x.entryId === d.field && x.name === d.what && x.reason === d.reason && x.rank === "confirmed_preference" && x.kind === "confirmed"), `${label}: ${d.field}`).not.toHaveLength(0);
        expect(constraintFor(pkg, d.field).some((c) => c.text === `${d.what} (set or confirmed by the person) was not used: ${d.reason}.`), `${label}: constraint ${d.field}`).toBe(true);
      }
      const kept = new Set([...pkg.parts.personal_dna.map((i) => i.provenance.entryId), ...pkg.budget.omitted.map((o) => o.entryId)]);
      for (const p of preferences) expect(kept.has(p.id), `${label}: ${p.id} in the package`).toBe(true);
      const strip = (x: EditingContextPackage) => ({ ...x, stats: { ...x.stats, latencyMs: 0 } });
      expect(strip(await run(detail)), `${label}: deterministic`).toEqual(strip(pkg));

      if (dropped.some((d) => d.confirmed)) seen.confirmedDrops++;
      if (dropped.some((d) => d.inventory === "B3" && d.confirmed && /not a value the editor accepts/.test(d.reason))) seen.invalidBrand++;
      if (dropped.some((d) => d.field.startsWith(`${F_VS}.identity`) && /not a list|not words|not a set|not a spot|not one of the logo/.test(d.reason))) seen.malformedIdentity++;
      if (preferences.some((p) => p.id === `${F_VS}.identity.type` && !p.value)) seen.typeOnly++;
      if (dropped.some((d) => ["D18", "D23"].includes(d.inventory) || (d.inventory === "B3" && /none of it/.test(d.reason)))) seen.wholeRefused++;
      if (JSON.stringify(detail ?? null).includes("huge huge")) seen.huge++;
      if (/"(constructor|toString|__proto__)"/.test(JSON.stringify(detail ?? null))) seen.prototypeKeys++;
      if (preferences.length) seen.prefs++;
    }
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(10);
  }
}

// ===========================================================================
// 7. End to end with a saved style present: the size limit never lets a lower-ranked value stand over a higher one
// ===========================================================================

const MANDATORY_PARTS: readonly string[] = ["customer_instructions", "business_objectives", "platform_requirements"];
const keyOf = (part: string, entryId: string | undefined, source: string) => `${part}|${entryId ?? ""}|${source}`;
const level = (rank: ConflictRank | null | undefined) => (rank ? rankIndex(rank) : 99);
const VALUES: ((r: Rng) => StyleSpec)[] = [
  (r) => ({ pacing: { rhythm: r.pick(["slow", "steady", "fast"] as const) } }),
  (r) => ({ captions: { case: r.pick(["upper", "as_spoken"] as const) } }),
  (r) => ({ typography: { background: r.pick([{ kind: "none" as const }, { kind: "box" as const, color: "#000000", opacity: 0.72 }]) } }),
  (r) => ({ color: { brandColors: [r.pick(["#111111", "#ff0000"])] } }),
  (r) => ({ composition: { logo: { use: r.chance(0.5) } } }),
];
const BASE = seedTechniques().find((t) => t.id === "clean-default-text")!;
const tech = (id: string, style: StyleSpec, evidenceClass: Technique["evidenceClass"]): Technique => ({
  ...BASE, id, name: `TEST ${id}`, description: `TEST technique ${id} ${"with a longer description ".repeat(3)}`, category: "cutting", industries: [], formats: ["educational"], platforms: [],
  style, capabilities: [], evidenceClass, confidence: "high", isSynthetic: true,
});

/** The invariants of removal, checked for one budgeted package against the unbudgeted one and the one with no room at all. */
function checkBudget(full: EditingContextPackage, zero: EditingContextPackage, cut: EditingContextPackage, label: string) {
  // The rank of every removable unit, from the package with no room (everything removable is removed there, with its rank).
  const rankOf = new Map<string, BudgetOmission>();
  for (const o of zero.budget.omitted) rankOf.set(keyOf(o.part, o.entryId, o.source), o);
  const omOf = (i: PackageItem) => rankOf.get(keyOf(i.part, i.provenance.entryId, i.provenance.source));
  // Removal never changes a decision.
  expect(cut.decisions, `${label}: decisions`).toEqual(full.decisions);
  // Mandatory parts are never removed.
  for (const p of MANDATORY_PARTS as (keyof EditingContextPackage["parts"])[]) expect(cut.parts[p], `${label}: ${p}`).toEqual(full.parts[p]);
  if (!cut.budget.overBudget) expect(cut.stats.chars, `${label}: chars`).toBeLessThanOrEqual(cut.budget.maxChars);
  const removed = cut.budget.omitted.filter((o) => o.role !== "attached" && o.stage === "budget");
  const kept = PACKAGE_PARTS.flatMap((p) => cut.parts[p]).map((i) => ({ i, o: omOf(i) })).filter((x) => x.o && x.o.role !== "attached");
  // No kept item ranks below a removed one.
  if (removed.length) {
    const top = Math.min(...removed.map((o) => level(o.rank)));
    expect(kept.filter((x) => level(x.o!.rank) > top).map((x) => `${x.i.provenance.entryId} (${x.o!.rank})`), `${label}: kept below a removed item`).toEqual([]);
  }
  // A value that lost a path never stays when the value that beat it was removed.
  const removedIds = new Set(removed.map((o) => o.entryId).filter(Boolean));
  const keptIds = new Set(kept.map((x) => x.i.provenance.entryId).filter(Boolean));
  for (const d of cut.decisions) {
    const w = d.winner.provenance.entryId;
    if (!w || !removedIds.has(w)) continue;
    for (const l of d.losers) if (l.provenance.entryId && l.provenance.entryId !== w) expect(keptIds.has(l.provenance.entryId), `${label}: ${l.provenance.entryId} kept with the value that lost ${d.path} to removed ${w}`).toBe(false);
  }
  // No path is won by a value ranking below a removed item's value for that path.
  const fullItem = new Map(PACKAGE_PARTS.flatMap((p) => full.parts[p]).map((i) => [keyOf(i.part, i.provenance.entryId, i.provenance.source), i]));
  for (const o of removed) {
    const style = fullItem.get(keyOf(o.part, o.entryId, o.source))?.style;
    if (!style || !o.rank || !["winning_value", "losing_value"].includes(o.role)) continue;
    for (const [path] of leaves(style)) {
      const dec = cut.decisions.find((x) => x.path === path);
      if (!dec) continue;
      expect(rankIndex(dec.winner.rank), `${label}: ${path} won by ${dec.winner.rank} below removed ${o.entryId} (${o.rank})`).toBeLessThanOrEqual(rankIndex(o.rank));
    }
  }
}

describe("7. end to end with a saved style present, budgets from nothing to very large", () => {
  it("200 seeded cases, each at 8 budgets: a lower-ranked value is never kept or wins over a higher one because of the size limit", async () => {
    const seen = { savedRemoved: 0, savedKeptOverLower: 0, savedWinner: 0, savedLoser: 0, overBudget: 0, malformed: 0 };
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed * 7919);
      // A saved style with well-formed and malformed parts, competing with the person's own rows and SOCIA's techniques.
      const detail = r.chance(0.3) ? genDetail(r) : {
        video: {
          sheet: { direction: { pace: r.pick(["calm", "fast"]), captions: "clean", look: "natural", music: "upbeat" }, notes: [`TEST sheet note ${seed} ${"kept when approving ".repeat(r.int(5))}`], at: AT },
          brand: { style: { font: r.pick(["anton", "comic"]), accent: r.pick(["#5b4bd6", "red"]), textBox: r.pick(["dark", "none", 7]), captions: { position: "top", size: r.pick(["m", "xl"]), box: true, uppercase: r.chance(0.5), preset: "classic", highlight: "#ffd60a" } }, width: 1080, height: 1920 },
        },
        videoStyle: videoStyle(r.chance(0.6) ? AT : null, r.pick([{}, { palette: "#111111" }, { font: "comic", text: "red" }, { logo: { spot: 3 } }, { formats: "reels" }])),
      };
      const prefs: Preference[] = [];
      for (let i = r.int(6); i > 0; i--) {
        const kind = r.pick(["explicit", "observed", "inferred", "temporary"] as const);
        const confirmed = kind === "explicit" || kind === "temporary";
        const value = r.pick(VALUES)(r);
        prefs.push(pref(WS_A, { kind, confidence: confirmed ? "confirmed" : kind === "observed" ? "medium" : "low", source: `TEST ${kind}`, isSynthetic: true, category: Object.keys(value)[0] as PreferenceInput["category"], name: `TEST ${kind} ${seed} ${i}${" with a longer name".repeat(r.int(3))}`, value, ...(kind === "temporary" ? { projectId: P1 } : {}) }));
      }
      const techniques = Array.from({ length: r.int(5) }, (_, i) => tech(`test-t-${seed}-${i}`, r.pick(VALUES)(r), r.pick(["professional_principle", "hypothesis"] as const)));
      const input: RetrieveInput = { brandId: WS_A, format: "educational", projectId: P1, brief: { prompt: "TEST a video" } };
      const d = () => deps({ detail, prefs, techniques });
      const full = await retrieveEditingContext({ ...input, maxChars: 1e9 }, d());
      const zero = await retrieveEditingContext({ ...input, maxChars: 0 }, d());
      const span = full.stats.chars;
      for (const maxChars of [0, 1, 40, Math.floor(span / 4), Math.floor(span / 2), Math.max(0, span - 1 - r.int(200)), r.int(span + 1), 1e9]) {
        const cut = await retrieveEditingContext({ ...input, maxChars }, d());
        checkBudget(full, zero, cut, `seed ${seed} at ${maxChars}`);
        const saved = (id?: string) => !!id && id.startsWith("brand_detail.");
        const om = cut.budget.omitted.filter((o) => o.stage === "budget");
        if (om.some((o) => saved(o.entryId))) seen.savedRemoved++;
        if (om.some((o) => !saved(o.entryId) && o.rank) && everyItem(cut).some((i) => saved(i.provenance.entryId))) seen.savedKeptOverLower++;
        if (cut.decisions.some((x) => saved(x.winner.provenance.entryId))) seen.savedWinner++;
        if (cut.decisions.some((x) => x.losers.some((l) => saved(l.provenance.entryId)))) seen.savedLoser++;
        if (cut.budget.overBudget) seen.overBudget++;
        if (cut.filtered.items.some((x) => x.library === "brand")) seen.malformed++;
      }
    }
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(10);
  }, 120_000);
});

// ===========================================================================
// 8. Backward compatibility: a well-formed saved style gives exactly acdc58a0's package
// ===========================================================================

describe("8. backward compatibility with acdc58a0", () => {
  it("every case in existingStyleCompatCases.ts equals the package acdc58a0's code made for it", async () => {
    const snapshot = JSON.parse(readFileSync(new URL("./existingStyleCompat.snapshot.json", import.meta.url), "utf8")) as Record<string, unknown>;
    const now = await compatPackages();
    expect(Object.keys(now).sort()).toEqual(Object.keys(snapshot).sort());
    for (const k of Object.keys(snapshot)) expect(now[k], k).toEqual(snapshot[k]);
  });
});
