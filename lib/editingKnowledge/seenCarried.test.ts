// Phase 3, workstream D, item D2: the three parts of what was SEEN of a brand's captions that name one of the
// editor's own choices (conflicts.ts SEEN_IN_EDITOR_TERMS, seenInEditorTerms) are carried into the editor's own places
// where a cut's knowledge is put together (retrieve.ts stage 1), and only there: from a preference the customer
// stated and confirmed, at a place nothing else of the brand speaks to. Held against a real cut's knowledge
// (retrieveEditingContext, contextBlock) and the rules that set a cut (personalizeEdl). Pure; no model call. Every
// preference is synthetic ("TEST").
//
// Tests named "FINDING:" are written with it.fails: each asserts what the comments and the customer's words promise,
// and fails today. When the source is fixed, vitest reports it, and the test becomes a plain `it`.

import { describe, expect, it } from "vitest";
import { SEEN_IN_EDITOR_TERMS, seenInEditorTerms } from "./conflicts";
import { contextBlock } from "./contextBlock";
import { KEY_WORDS_STATED, RULE_PATHS, personalizeEdl } from "./personalize";
import { retrieveEditingContext, type RetrieveInput } from "./retrieve";
import { SEEN_LEAVES, styleSpec, type StyleSpec } from "./style";
import { P1, WS_A, deps, pref, stated } from "./testFixtures";
import type { Preference } from "./types";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { HIGHLIGHTS, POSITIONS, TEXT_BACKGROUNDS } from "@/lib/videoObservations/vocab";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
/** A new cut on the clean default (captions just under the middle, no box, highlight #ffd60a) with one key word of the model's. */
const cut = (): Edl => {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  edl.emphasis = ["morning"];
  return edl;
};

const at = (path: string, v: unknown) => { const [s, l] = path.split("."); return { [s]: { [l]: v } }; };
const seenValue = (inner: Record<string, unknown>): StyleSpec => styleSpec.parse({ captions: { seen: inner } }) as StyleSpec;
/** What the look saw besides the three parts: none of these words may reach a cut. */
const OTHER_WORDS = { weight: "bold", letterCase: "upper", color: "#abcdef", font: { category: "serif", name: "Playfair Display" }, outline: "thick", outlineColor: "#123456", grouping: "one_word" };
const NAMES_ALL = { ...OTHER_WORDS, background: "none", position: "top", highlight: "none" };
const SEEN_NAME = "TEST captions as seen";
const seenPref = (inner: Record<string, unknown>, over: Partial<Preference> = {}, input: Record<string, unknown> = {}): Preference =>
  pref(WS_A, { ...stated, category: "captions", name: SEEN_NAME, value: seenValue(inner), ...input } as never, over);
/** The same preference (same id) saying `value` in the editor's own terms instead. */
const asPlain = (p: Preference, value: StyleSpec | null): Preference => ({ ...p, value: value as StyleSpec });

const ask = (prefs: Preference[], over: Partial<RetrieveInput> = {}, detail?: unknown) =>
  retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, ...over } as RetrieveInput, deps({ prefs, ...(detail ? { detail } : {}) }));
type Pkg = Awaited<ReturnType<typeof ask>>;
/** Everything a cut is given and does, apart from the counts of what was left out (which say why, and differ). */
const whole = (pkg: Pkg) => JSON.stringify({ decisions: pkg.decisions, parts: pkg.parts, constraints: pkg.constraints, block: contextBlock(pkg).text, edit: personalizeEdl(cut(), pkg).edl });
const d65 = (pkg: Pkg) => pkg.filtered.counts.filter((c) => c.inventory === "D65").map((c) => [c.what, c.count]);
const d64 = (pkg: Pkg) => pkg.filtered.counts.filter((c) => c.inventory === "D64").map((c) => [c.what, c.count]);
const CARRIED = "parts of what was seen of the captions carried over into the editor's own settings";
const NOT_CARRIED = "parts of what was seen of the captions not carried over";
const ONLY_SEEN = "preferences that hold only what was seen in the brand's videos";
const USED_WITHOUT = "preferences used without what they say was seen in the brand's videos";

// ---------------------------------------------------------------------------------------------------------------------

describe("seenInEditorTerms: the look's words that name an editor choice exactly, and nothing else", () => {
  const BG: Record<string, unknown> = { none: { kind: "none" }, box: { kind: "box" }, pill: { kind: "pill" } };
  const POS: Record<string, unknown> = { top: { slot: "top" }, middle: { slot: "middle" }, bottom: { slot: "bottom" } };

  it("every background, position and highlight of the look's vocabulary, alone, maps as the table says", () => {
    expect([...TEXT_BACKGROUNDS]).toEqual(["none", "box", "pill", "band", "per_line"]);
    expect([...POSITIONS]).toEqual(["top", "upper_middle", "middle", "lower_middle", "bottom"]);
    expect([...HIGHLIGHTS]).toEqual(["none", "color", "background", "weight", "size"]);
    for (const b of TEXT_BACKGROUNDS) expect([b, seenInEditorTerms(seenValue({ background: b }))]).toEqual([b, b in BG ? { "captions.background": BG[b] } : {}]);
    for (const p of POSITIONS) expect([p, seenInEditorTerms(seenValue({ position: p }))]).toEqual([p, p in POS ? { "captions.placement": POS[p] } : {}]);
    for (const h of HIGHLIGHTS) {
      const want = h === "none" ? { "captions.highlight": { mode: "none" } } : h === "color" ? { "captions.highlight": { mode: "selective" } } : {};
      expect([h, seenInEditorTerms(seenValue({ highlight: h }))]).toEqual([h, want]);
      // A colour kept beside it: only "color" carries it.
      const withColour = h === "color" ? { "captions.highlight": { mode: "selective", color: "#ff3366" } } : want;
      expect([h, "with colour", seenInEditorTerms(seenValue({ highlight: h, highlightColor: "#FF3366" }))]).toEqual([h, "with colour", withColour]);
    }
  });

  it("every combination of the three: each part by itself, never a part from another", () => {
    let n = 0;
    for (const b of TEXT_BACKGROUNDS) for (const p of POSITIONS) for (const h of HIGHLIGHTS) {
      const got = seenInEditorTerms(seenValue({ background: b, position: p, highlight: h, highlightColor: "#00aa00", ...OTHER_WORDS }));
      const want: Record<string, unknown> = {};
      if (b in BG) want["captions.background"] = BG[b];
      if (p in POS) want["captions.placement"] = POS[p];
      if (h === "none") want["captions.highlight"] = { mode: "none" };
      if (h === "color") want["captions.highlight"] = { mode: "selective", color: "#00aa00" };
      expect([b, p, h, got]).toEqual([b, p, h, want]);
      // Every leaf it gives is a value the shared schema accepts at that place.
      for (const [path, v] of Object.entries(got)) expect([path, styleSpec.safeParse(at(path, v)).success]).toEqual([path, true]);
      n++;
    }
    expect(n).toBe(5 * 5 * 5);
  });

  it("a colour that is not a six-digit hex is not carried; upper case is lowered (read as stored, past the schema)", () => {
    const raw = (v: Record<string, unknown>) => seenInEditorTerms({ captions: { seen: v } } as never);
    for (const bad of ["red", "#fff", "ff3366", "#ff33661", "", 7, null]) expect([bad, raw({ highlight: "color", highlightColor: bad })]).toEqual([bad, { "captions.highlight": { mode: "selective" } }]);
    expect(raw({ highlight: "color", highlightColor: "#ABCDEF" })).toEqual({ "captions.highlight": { mode: "selective", color: "#abcdef" } });
    // Words that are not the look's are not guessed at.
    expect(raw({ background: "Box", position: "TOP", highlight: "colour" })).toEqual({});
    expect(raw({ background: { kind: "box" }, position: { slot: "top" } })).toEqual({});
  });

  it("{} for nothing seen of the captions: no style, an empty one, the other eight seen places, the editor's own caption places", () => {
    for (const s of [null, undefined, {}, { captions: {} }, { captions: { seen: null } }, { captions: { seen: "top" } }, { captions: { placement: { slot: "top" }, background: { kind: "box" }, highlight: { mode: "none" } } }]) expect(seenInEditorTerms(s as never)).toEqual({});
    const textLike = { background: "box", position: "top", highlight: "none" };
    for (const path of Object.keys(SEEN_LEAVES).filter((p) => p !== "captions.seen")) {
      const v = path.startsWith("typography.") ? textLike : { framing: "close_up" };
      expect([path, seenInEditorTerms(at(path, v) as never)]).toEqual([path, {}]);
    }
  });

  it("the leaves it can give are exactly the registry's, and a rule acts at each", () => {
    expect(Object.keys(SEEN_IN_EDITOR_TERMS)).toEqual(["captions.seen"]);
    const all = new Set<string>();
    for (const b of TEXT_BACKGROUNDS) for (const p of POSITIONS) for (const h of HIGHLIGHTS) for (const k of Object.keys(seenInEditorTerms(seenValue({ background: b, position: p, highlight: h })))) all.add(k);
    expect([...all].sort()).toEqual([...SEEN_IN_EDITOR_TERMS["captions.seen"].leaves].sort());
    for (const leaf of SEEN_IN_EDITOR_TERMS["captions.seen"].leaves) expect([leaf, Object.hasOwn(RULE_PATHS, leaf)]).toEqual([leaf, true]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("on a real cut: a confirmed answer that names the editor's choices", () => {
  const PLAIN: StyleSpec = { captions: { background: { kind: "none" }, placement: { slot: "top" }, highlight: { mode: "none" } } };

  it("decisions at the three places, won by the preference at confirmed_preference; none at captions.seen", async () => {
    const p = seenPref(NAMES_ALL);
    const pkg = await ask([p]);
    const at3 = Object.fromEntries(pkg.decisions.filter((d) => d.path.startsWith("captions.")).map((d) => [d.path, [d.winner.rank, d.winner.provenance.entryId, d.winner.value]]));
    expect(at3).toEqual({
      "captions.background": ["confirmed_preference", p.id, { kind: "none" }],
      "captions.placement": ["confirmed_preference", p.id, { slot: "top" }],
      "captions.highlight": ["confirmed_preference", p.id, { mode: "none" }],
    });
    expect(pkg.decisions.filter((d) => d.path === "captions.seen")).toEqual([]);
  });

  it("is, to the cut, the same preference saying those three in the editor's own terms: decisions, parts, constraints, block and edit", async () => {
    const p = seenPref(NAMES_ALL);
    expect(whole(await ask([p]))).toBe(whole(await ask([asPlain(p, PLAIN)])));
  });

  it("personalizeEdl: the box stays off, the captions go to the top, the key words are removed; each change carries the preference's provenance", async () => {
    const p = seenPref(NAMES_ALL);
    const pkg = await ask([p]);
    const done = personalizeEdl(cut(), pkg, { keyWords: "enforced" });
    expect(done.edl.style!.captions).toMatchObject({ box: false, position: "top" });
    expect(done.edl.emphasis).toBeUndefined();
    // The default cut has no box already, so the box is not a change; the slot and the key words are.
    expect(done.changes.map((c) => [c.path, c.field, c.to, c.rank, c.provenance.entryId])).toEqual([
      ["captions.placement", "style.captions.position", "top", "confirmed_preference", p.id],
      ["captions.highlight", "emphasis", [], "confirmed_preference", p.id],
    ]);
    expect(done.skipped.filter((s) => s.path.startsWith("captions."))).toEqual([]);
    // With the person's own words for this video, the key words rule is stated to the model, not applied.
    const said = personalizeEdl(cut(), pkg, { keyWords: "stated" });
    expect(said.edl.emphasis).toEqual(["morning"]);
    expect(said.skipped.filter((s) => s.path === "captions.highlight").map((s) => [s.reason, s.provenance.entryId])).toEqual([[KEY_WORDS_STATED, p.id]]);
  });

  it("a box or a pill seen turns the caption box on; a colour seen sets the highlight colour", async () => {
    for (const background of ["box", "pill"]) {
      const p = seenPref({ background, highlight: "color", highlightColor: "#33cc66" });
      const done = personalizeEdl(cut(), await ask([p]));
      expect([background, done.edl.style!.captions.box, done.edl.style!.captions.highlight, done.edl.emphasis]).toEqual([background, true, "#33cc66", ["morning"]]);
      expect(done.changes.map((c) => [c.path, c.provenance.entryId])).toEqual([["captions.background", p.id], ["captions.highlight", p.id]]);
    }
  });

  it("the block: the preference's line has the three values in the editor's terms and no other word of what was seen", async () => {
    const p = seenPref(NAMES_ALL);
    const pkg = await ask([p]);
    const block = contextBlock(pkg).text;
    const line = block.split("\n").find((l) => l.includes(SEEN_NAME))!;
    expect(line).toBeDefined();
    for (const w of ["captions.background", "captions.placement", "captions.highlight", "top"]) expect(line, w).toContain(w);
    expect(line).not.toMatch(/bold|upper|#abcdef|Playfair|serif|thick|#123456|one_word|captions\.seen/i);
    expect(block).not.toMatch(/captions\.seen|#abcdef|Playfair|#123456/i);
    expect(JSON.stringify(pkg)).not.toMatch(/captions\.seen|#abcdef|Playfair|#123456/);
  });

  it("counts: three parts carried, the preference is not counted as holding only what was seen", async () => {
    const pkg = await ask([seenPref(NAMES_ALL)]);
    expect(d65(pkg)).toEqual([[CARRIED, 3]]);
    expect(d64(pkg)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("it never competes: where the brand holds anything else at a place, nothing is carried there", () => {
  const SLOT: StyleSpec = { captions: { placement: { slot: "bottom" } } };
  const BOX: StyleSpec = { captions: { background: { kind: "box" } } };
  const KEY: StyleSpec = { captions: { highlight: { mode: "selective", color: "#ff3366" } } };
  /** Every way the brand can hold something at a place. */
  const holders = (value: StyleSpec): [string, Preference, Partial<RetrieveInput>][] => [
    ["explicit", pref(WS_A, { ...stated, category: "captions", name: "TEST other", value }), {}],
    ["rejected", pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST other", value }), {}],
    ["observed", pref(WS_A, { kind: "observed", confidence: "high", category: "captions", name: "TEST other", value, source: "TEST scan", observations: 9, isSynthetic: true }), {}],
    ["inferred", pref(WS_A, { kind: "inferred", confidence: "medium", category: "captions", name: "TEST other", value, source: "TEST guess", isSynthetic: true }), {}],
    ["temporary, this project", pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "captions", name: "TEST other", value }), { projectId: P1 }],
    ["temporary, another project", pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "captions", name: "TEST other", value }), {}],
    ["for TikTok, request names none", pref(WS_A, { ...stated, category: "captions", name: "TEST other", value, platforms: ["tiktok"] }), {}],
    ["for TikTok, request for Instagram", pref(WS_A, { ...stated, category: "captions", name: "TEST other", value, platforms: ["tiktok"] }), { platform: "instagram" }],
    ["for a format, request names none", pref(WS_A, { ...stated, category: "captions", name: "TEST other", value, formats: ["talking_head"] }), {}],
  ];
  const PARTS: [string, StyleSpec, StyleSpec][] = [
    // place, what another holds there, the seen answer in the editor's terms without that place
    ["captions.placement", SLOT, { captions: { background: { kind: "none" }, highlight: { mode: "none" } } }],
    ["captions.background", BOX, { captions: { placement: { slot: "top" }, highlight: { mode: "none" } } }],
    ["captions.highlight", KEY, { captions: { background: { kind: "none" }, placement: { slot: "top" } } }],
  ];

  for (const [place, other, rest] of PARTS) {
    it(`${place}: for every kind of holder, the cut is the one where the seen answer never spoke to ${place}; the other two are carried`, async () => {
      for (const [kind, blocker, req] of holders(other)) {
        const p = seenPref(NAMES_ALL);
        const got = await ask([p, blocker], req);
        const want = await ask([asPlain(p, rest), blocker], req);
        expect([place, kind, whole(got) === whole(want)]).toEqual([place, kind, true]);
        expect([place, kind, d65(got)]).toEqual([place, kind, [[CARRIED, 2], [NOT_CARRIED, 1]]]);
      }
    });
  }

  it("the saved video style saying a slot or the box: not carried there", async () => {
    const detail = (captions: Record<string, unknown>) => ({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { size: "m", uppercase: false, preset: "classic", ...captions } }, width: 1080, height: 1920 } } });
    for (const [captions, rest] of [
      [{ position: "bottom", box: false }, { captions: { highlight: { mode: "none" } } }],
      [{ position: "middle" }, { captions: { background: { kind: "none" }, highlight: { mode: "none" } } }],
      [{ box: true }, { captions: { placement: { slot: "top" }, highlight: { mode: "none" } } }],
    ] as [Record<string, unknown>, StyleSpec][]) {
      const p = seenPref(NAMES_ALL);
      const got = await ask([p], {}, detail(captions));
      expect([captions, whole(got) === whole(await ask([asPlain(p, rest)], {}, detail(captions)))]).toEqual([captions, true]);
    }
  });

  it("the edit direction the owner approved (captions bold: key words) holds the highlight: not carried there", async () => {
    const detail = { video: { sheet: { direction: { captions: "bold" }, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } };
    const p = seenPref(NAMES_ALL);
    const got = await ask([p], {}, detail);
    expect(got.decisions.find((d) => d.path === "captions.highlight")!.winner.provenance.entryId).not.toBe(p.id);
    expect(whole(got)).toBe(whole(await ask([asPlain(p, { captions: { background: { kind: "none" }, placement: { slot: "top" } } })], {}, detail)));
  });

  it("a seen answer whose own value says a slot in the editor's terms keeps its own slot", async () => {
    const p = seenPref({ position: "top", background: "box" }, {}, {});
    const own = { ...p, value: { captions: { placement: { slot: "bottom" }, seen: { position: "top", background: "box" } } } as StyleSpec };
    const pkg = await ask([own]);
    expect(pkg.decisions.find((d) => d.path === "captions.placement")!.winner.value).toEqual({ slot: "bottom" });
    expect(whole(pkg)).toBe(whole(await ask([asPlain(p, { captions: { placement: { slot: "bottom" }, background: { kind: "box" } } })])));
    expect(d65(pkg)).toEqual([[CARRIED, 1], [NOT_CARRIED, 1]]);
  });

  it("a preference that is not active (deprecated, removed) does not hold the place", async () => {
    for (const status of ["deprecated", "removed", "superseded"] as const) {
      const p = seenPref(NAMES_ALL);
      const gone = pref(WS_A, { ...stated, category: "captions", name: "TEST gone", value: SLOT }, { status });
      const pkg = await ask([p, gone]);
      expect([status, pkg.decisions.find((d) => d.path === "captions.placement")?.winner.provenance.entryId]).toEqual([status, p.id]);
    }
  });

  it("another brand's preference does not hold the place", async () => {
    const p = seenPref(NAMES_ALL);
    const theirs = pref("bbbbbbbb-1111-4000-8000-000000000002", { ...stated, category: "captions", name: "TEST theirs", value: SLOT });
    expect((await ask([p, theirs])).decisions.find((d) => d.path === "captions.placement")!.winner.provenance.entryId).toBe(p.id);
  });

  it("this project's own settings (projectOverrides) at the place: the project's slot wins; the seen slot is still carried and is weighed as a loser", async () => {
    const p = seenPref(NAMES_ALL);
    const pkg = await ask([p], { projectOverrides: SLOT });
    const d = pkg.decisions.find((x) => x.path === "captions.placement")!;
    expect([d.winner.rank, d.winner.value]).toEqual(["project_instruction", { slot: "bottom" }]);
    expect(personalizeEdl(cut(), pkg).edl.style!.captions.position).toBe("bottom");
    // Unlike every other source of the brand, it competes: it is counted as carried, and its value is in the package.
    expect(d65(pkg)).toEqual([[CARRIED, 3]]);
    expect(JSON.stringify(d.losers ?? d)).toContain(p.id);
  });

  it("two confirmed seen answers both naming a slot: both are carried and compete with each other", async () => {
    const a = seenPref({ position: "top" });
    const b = seenPref({ position: "middle" });
    const pkg = await ask([a, b]);
    expect(d65(pkg)).toEqual([[CARRIED, 2]]);
    expect(pkg.decisions.filter((d) => d.path === "captions.placement")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("carried only from what the customer stated and confirmed for the brand", () => {
  it("rejected, observed, inferred, temporary (this project and another) at a seen value naming all three: the cut is the brand's without it", async () => {
    const value = seenValue(NAMES_ALL);
    const cases: [string, Preference, Partial<RetrieveInput>][] = [
      ["rejected", pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: SEEN_NAME, value }), {}],
      ["observed", pref(WS_A, { kind: "observed", confidence: "high", category: "captions", name: SEEN_NAME, value, source: "TEST scan", observations: 9, isSynthetic: true }), {}],
      ["inferred", pref(WS_A, { kind: "inferred", confidence: "medium", category: "captions", name: SEEN_NAME, value, source: "TEST guess", isSynthetic: true }), {}],
      ["temporary, this project", pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "captions", name: SEEN_NAME, value }), { projectId: P1 }],
      ["temporary, no project", pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "captions", name: SEEN_NAME, value }), {}],
    ];
    for (const [kind, p, req] of cases) {
      const pkg = await ask([p], req);
      const without = await ask([], req);
      expect([kind, whole(pkg) === whole(without), d65(pkg)]).toEqual([kind, true, []]);
    }
  });

  it("the store refuses an explicit preference with any confidence but confirmed, so no other confidence can reach a cut through it", () => {
    for (const confidence of ["high", "medium", "low", "unknown"]) expect(() => pref(WS_A, { ...stated, confidence, category: "captions", name: SEEN_NAME, value: seenValue(NAMES_ALL) } as never), confidence).toThrow();
  });

  it("an explicit one that reached retrieval with another confidence (a row past the schema) is not carried", async () => {
    const p = { ...seenPref(NAMES_ALL), confidence: "high" } as Preference;
    const pkg = await ask([p]);
    expect(pkg.decisions.filter((d) => d.path.startsWith("captions."))).toEqual([]);
    expect(d65(pkg)).toEqual([]);
  });

  it("scoped to a platform or a format: used only on a request that names that scope, like any preference", async () => {
    const tiktok = seenPref(NAMES_ALL, {}, { platforms: ["tiktok"] });
    for (const req of [{}, { platform: "instagram" as const }]) {
      const pkg = await ask([tiktok], req);
      expect([req, pkg.decisions.filter((d) => d.path.startsWith("captions.")), pkg.parts.personal_dna.length, personalizeEdl(cut(), pkg).changes]).toEqual([req, [], 0, []]);
    }
    const on = await ask([tiktok], { platform: "tiktok" });
    expect(on.decisions.filter((d) => d.path.startsWith("captions.")).map((d) => d.winner.provenance.entryId)).toEqual([tiktok.id, tiktok.id, tiktok.id]);
    const talking = seenPref(NAMES_ALL, {}, { formats: ["talking_head"] });
    expect((await ask([talking])).decisions.filter((d) => d.path.startsWith("captions."))).toEqual([]);
    expect((await ask([talking], { format: "talking_head" })).decisions.filter((d) => d.winner.provenance.entryId === talking.id).map((d) => d.path).sort()).toEqual(["captions.background", "captions.highlight", "captions.placement"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("a captions answer none of whose words names an editor choice still costs a cut nothing", () => {
  it("band, per_line, upper and lower middle, highlight by background, weight or size: identical to the brand without it", async () => {
    for (const background of ["band", "per_line"]) for (const position of ["upper_middle", "lower_middle"]) for (const highlight of ["background", "weight", "size"]) {
      const p = seenPref({ ...OTHER_WORDS, background, position, highlight, highlightColor: "#00aa00" });
      const pkg = await ask([p]);
      expect([background, position, highlight, whole(pkg) === whole(await ask([])), d65(pkg), d64(pkg)]).toEqual([background, position, highlight, true, [], [[ONLY_SEEN, 1]]]);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("the counts (D64, D65)", () => {
  const SLOT = pref(WS_A, { ...stated, category: "captions", name: "TEST slot", value: { captions: { placement: { slot: "bottom" } } } });
  const ALL3 = pref(WS_A, { ...stated, category: "captions", name: "TEST all three", value: { captions: { placement: { slot: "bottom" }, background: { kind: "box" }, highlight: { mode: "selective" } } } });

  it("each case, as the numbers are", async () => {
    // Everything carried: counted in D65 only.
    expect([d64(await ask([seenPref(NAMES_ALL)])), d65(await ask([seenPref(NAMES_ALL)]))]).toEqual([[], [[CARRIED, 3]]]);
    // Some carried: still not "holds only what was seen".
    const part = await ask([seenPref(NAMES_ALL), SLOT]);
    expect([d64(part), d65(part)]).toEqual([[], [[CARRIED, 2], [NOT_CARRIED, 1]]]);
    // Nothing carried because everything is held elsewhere: the preference holds only what was seen, given to no cut.
    const none = await ask([seenPref(NAMES_ALL), ALL3]);
    expect([d64(none), d65(none)]).toEqual([[[ONLY_SEEN, 1]], [[NOT_CARRIED, 3]]]);
    // A rejection naming all three: held only, nothing counted in D65 (nothing could be carried from it).
    const no = await ask([pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: SEEN_NAME, value: seenValue(NAMES_ALL) })]);
    expect([d64(no), d65(no)]).toEqual([[[ONLY_SEEN, 1]], []]);
    // One that also says a caption style: used for the rest (D64) and three parts carried (D65).
    const mixed = await ask([{ ...seenPref(NAMES_ALL), value: { captions: { style: "subtitle", seen: seenValue(NAMES_ALL).captions!.seen } } as StyleSpec }]);
    expect([d64(mixed), d65(mixed)]).toEqual([[[USED_WITHOUT, 1]], [[CARRIED, 3]]]);
  });

  it.fails("FINDING: D64 says of a preference that what it says was seen is 'given to no cut', while three parts of it were carried to the cut", async () => {
    const mixed = await ask([{ ...seenPref(NAMES_ALL), value: { captions: { style: "subtitle", seen: seenValue(NAMES_ALL).captions!.seen } } as StyleSpec }]);
    const c = mixed.filtered.counts.find((x) => x.inventory === "D64")!;
    // The count's reason should not say "given to no cut" of a preference something was carried from.
    expect(c.reason).not.toMatch(/given to no cut/);
  });

  it.fails("FINDING: D65 'not carried' says another preference holds the setting, when it is the preference's own value that does", async () => {
    const p = seenPref({ position: "top" });
    const own = { ...p, value: { captions: { placement: { slot: "bottom" }, seen: { position: "top" } } } as StyleSpec };
    const pkg = await ask([own]);
    const c = pkg.filtered.counts.find((x) => x.inventory === "D65" && x.what === NOT_CARRIED)!;
    expect(c.count).toBe(1);
    expect(c.reason).not.toMatch(/another preference/);
  });

  it.fails("FINDING: D65 counts as carried, 'so the editor's rule for that setting acts on it', the parts of a preference the cut then leaves out for its scope", async () => {
    const pkg = await ask([seenPref(NAMES_ALL, {}, { platforms: ["tiktok"] })]);
    expect(pkg.decisions.filter((d) => d.path.startsWith("captions."))).toEqual([]);
    expect(d65(pkg)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("FINDINGS: the saved video style holds caption settings that are not style leaves, and the carried parts beat them", () => {
  const detail = (captions: Record<string, unknown>) => ({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { size: "m", uppercase: false, preset: "classic", box: false, ...captions } }, width: 1080, height: 1920 } } });

  it.fails("FINDING: the owner saved the caption position 'lower' (no slot in the schema); a seen 'top' moves the cut's captions to the top anyway", async () => {
    const p = seenPref({ position: "top" });
    const pkg = await ask([p], {}, detail({ position: "lower" }));
    // The saved style says where the captions go; the comment says the saved video style stands.
    expect(personalizeEdl(cut(), pkg).changes.filter((c) => c.path === "captions.placement")).toEqual([]);
  });

  it.fails("FINDING: the owner saved a highlight colour; a seen highlight colour replaces it on the cut", async () => {
    const p = seenPref({ highlight: "color", highlightColor: "#33cc66" });
    const pkg = await ask([p], {}, detail({ highlight: "#ff0000" }));
    const e = cut();
    e.style!.captions.highlight = "#ff0000";
    expect(personalizeEdl(e, pkg).edl.style!.captions.highlight).toBe("#ff0000");
  });

  it.fails("FINDING: the owner saved a caption edge (outline); a seen box turns the box on and the saved edge is skipped", async () => {
    const p = seenPref({ background: "pill" });
    const pkg = await ask([p], {}, detail({ textBox: "outline", box: undefined }));
    expect(pkg.decisions.find((d) => d.path === "captions.background")!.winner.provenance.entryId).toBe(p.id);
    const done = personalizeEdl(cut(), pkg);
    expect(done.skipped.filter((s) => s.path === "captions.edge")).toEqual([]);
    expect(done.edl.style!.captions.box).toBe(false);
  });
});
