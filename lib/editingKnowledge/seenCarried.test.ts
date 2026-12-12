// Phase 3, workstream D, item D2: the three parts of what was SEEN of a brand's captions that name one of the
// editor's own choices (conflicts.ts SEEN_IN_EDITOR_TERMS, seenInEditorTerms) are carried into the editor's own places
// where a cut's knowledge is put together (retrieve.ts stage 1), and only there: from a preference the customer
// stated and confirmed, at a place nothing else of the brand speaks to. Held against a real cut's knowledge
// (retrieveEditingContext, contextBlock) and the rules that set a cut (personalizeEdl). Pure; no model call. Every
// preference is synthetic ("TEST").
//
// The faults the first round found (written then as it.fails) are fixed in source and held here as plain tests.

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
const CARRIED = "parts of a stated, confirmed answer about the captions that name an editor's choice, carried over into the editor's own settings";
const NOT_CARRIED = "parts of a stated, confirmed answer about the captions that name an editor's choice, not carried over";
const ONLY_SEEN = "preferences that hold only what was seen or heard in the brand's videos, with no part of it carried into the editor's settings";
const USED_WITHOUT = "preferences that also say something else than what was seen or heard in the brand's videos";
const USED_WITHOUT_REASON = "what they say was seen or heard is not given to a cut in the words it was found in (see D65 for the parts carried into the editor's own settings); the rest of the preference is used";
const CARRIED_REASON = "the look's word names one of the editor's choices exactly (the caption box, the slot, key words), so it is weighed like any confirmed preference for that setting; like any other, a preference for some kinds of video or some platforms is then used only on a cut for them, and only where the request's style categories take it";
const NOT_CARRIED_REASON = "one of three things: something already speaks to that setting (the same preference, another preference of the brand, this project's settings, or a newer answer about what was seen); the brand has a caption setting or any note on its approved style sheet saved for its videos (a note stops every part, whatever it is about, because nothing reads its words); or what the brand saved could not be read, or was not this brand's. So what was seen is not used for it";
/** The brand's saved video style with these caption fields (box left out unless given). */
const savedStyle = (captions: Record<string, unknown>) => ({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { size: "m", uppercase: false, preset: "classic", ...captions } }, width: 1080, height: 1920 } } });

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
        // One project's preference speaks only on that project's cuts: on any other cut nothing reads it, so it
        // holds nothing there and all three parts are carried.
        if (kind === "temporary, another project") {
          const all = await ask([asPlain(p, { captions: { background: { kind: "none" }, placement: { slot: "top" }, highlight: { mode: "none" } } }), blocker], req);
          expect([place, kind, whole(got) === whole(all)]).toEqual([place, kind, true]);
          expect([place, kind, d65(got)]).toEqual([place, kind, [[CARRIED, 3]]]);
          continue;
        }
        const want = await ask([asPlain(p, rest), blocker], req);
        expect([place, kind, whole(got) === whole(want)]).toEqual([place, kind, true]);
        expect([place, kind, d65(got)]).toEqual([place, kind, [[CARRIED, 2], [NOT_CARRIED, 1]]]);
      }
    });
  }

  it("the saved video style saying anything about captions (a slot, the box, the preset only): nothing at all is carried", async () => {
    for (const captions of [{ position: "bottom", box: false }, { position: "middle" }, { box: true }, {}]) {
      const p = seenPref(NAMES_ALL);
      const got = await ask([p], {}, savedStyle(captions));
      // The seen-only answer is then a preference that holds only what was seen: the cut is the brand's without it.
      expect([captions, whole(got) === whole(await ask([], {}, savedStyle(captions))), d65(got), d64(got)]).toEqual([captions, true, [[NOT_CARRIED, 3]], [[ONLY_SEEN, 1]]]);
    }
  });

  it("the edit direction the owner approved (captions bold) is a saved caption setting: nothing is carried", async () => {
    const detail = { video: { sheet: { direction: { captions: "bold" }, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } };
    const p = seenPref(NAMES_ALL);
    const got = await ask([p], {}, detail);
    expect(got.decisions.filter((d) => d.winner.provenance.entryId === p.id)).toEqual([]);
    expect(whole(got)).toBe(whole(await ask([], {}, detail)));
  });

  it("a saved style with no caption setting (font, text box, accent only) and defaults nobody chose do not stop the carry; detail a loader gave for another brand is not this brand's answer, so nothing is carried", async () => {
    const noCaptions = { video: { brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark" }, width: 1080, height: 1920 } } };
    for (const [what, detail, ws] of [
      ["no caption setting", noCaptions, undefined],
      ["another brand's", savedStyle({ position: "lower", highlight: "#ff0000", textBox: "outline" }), "bbbbbbbb-1111-4000-8000-000000000002"],
    ] as [string, unknown, string | undefined][]) {
      const p = seenPref(NAMES_ALL);
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p], detail, ...(ws ? { detailWorkspace: ws } : {}) }));
      const want = ws ? [what, [], [[NOT_CARRIED, 3]]] : [what, ["captions.background", "captions.highlight", "captions.placement"], [[CARRIED, 3]]];
      expect([what, pkg.decisions.filter((d) => d.winner.provenance.entryId === p.id).map((d) => d.path).sort(), d65(pkg)]).toEqual(want);
    }
    // Defaults the saved style filled in (B3, not confirmed) are not the owner's: the style above with no captions
    // records the caption fields as defaults, and still the carry happens. Shown from the package's own record.
    const pkg = await ask([seenPref(NAMES_ALL)], {}, noCaptions);
    expect(pkg.filtered.counts.some((c) => c.inventory === "B3")).toBe(true);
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

  it("this project's own settings (projectOverrides) at a place: nothing is carried there; the other two are", async () => {
    for (const [over, rest] of [
      [{ captions: { placement: { slot: "bottom" } } }, { captions: { background: { kind: "none" }, highlight: { mode: "none" } } }],
      [{ captions: { background: { kind: "box" } } }, { captions: { placement: { slot: "top" }, highlight: { mode: "none" } } }],
      [{ captions: { highlight: { mode: "selective" } } }, { captions: { background: { kind: "none" }, placement: { slot: "top" } } }],
    ] as [StyleSpec, StyleSpec][]) {
      const p = seenPref(NAMES_ALL);
      const pkg = await ask([p], { projectOverrides: over });
      expect([over, whole(pkg) === whole(await ask([asPlain(p, rest)], { projectOverrides: over })), d65(pkg)]).toEqual([over, true, [[CARRIED, 2], [NOT_CARRIED, 1]]]);
    }
    // Project settings that say only what was seen speak to no editor setting, and hold nothing.
    const p = seenPref(NAMES_ALL);
    expect(d65(await ask([p], { projectOverrides: { captions: { seen: { position: "bottom" } } } as never }))).toEqual([[CARRIED, 3]]);
  });

  it("two confirmed seen answers both naming a slot (the store can hold two): only the one changed last is carried; the other is not weighed at all", async () => {
    const a = seenPref({ position: "top", background: "box" }, { updatedAt: "2026-11-29T00:00:00.000Z" });
    const b = seenPref({ position: "middle" }, { updatedAt: "2026-11-30T00:00:00.000Z" });
    for (const order of [[a, b], [b, a]]) {
      const pkg = await ask(order);
      expect(d65(pkg)).toEqual([[CARRIED, 2], [NOT_CARRIED, 1]]);
      const d = pkg.decisions.find((x) => x.path === "captions.placement")!;
      expect([d.winner.provenance.entryId, d.winner.value]).toEqual([b.id, { slot: "middle" }]);
      expect(JSON.stringify(d)).not.toContain(a.id);
      // The older one's other part, which the newer does not name, is still carried.
      expect(pkg.decisions.find((x) => x.path === "captions.background")!.winner.provenance.entryId).toBe(a.id);
    }
    // Same time: the higher id wins, the same rule the answers use (lib/editingDna/answers.ts newest).
    const c = seenPref({ position: "top" }, { updatedAt: "2026-11-30T00:00:00.000Z" });
    const e = seenPref({ position: "bottom" }, { updatedAt: "2026-11-30T00:00:00.000Z" });
    const hi = c.id > e.id ? c : e;
    expect((await ask([c, e])).decisions.find((x) => x.path === "captions.placement")!.winner.provenance.entryId).toBe(hi.id);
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

describe("the counts (D64, D65): words and numbers", () => {
  const SLOT = pref(WS_A, { ...stated, category: "captions", name: "TEST slot", value: { captions: { placement: { slot: "bottom" } } } });
  const ALL3 = pref(WS_A, { ...stated, category: "captions", name: "TEST all three", value: { captions: { placement: { slot: "bottom" }, background: { kind: "box" }, highlight: { mode: "selective" } } } });
  const reasons = (pkg: Pkg) => Object.fromEntries(pkg.filtered.counts.filter((c) => c.inventory === "D64" || c.inventory === "D65").map((c) => [c.what, c.reason]));

  it("each case, as the numbers are", async () => {
    expect([d64(await ask([seenPref(NAMES_ALL)])), d65(await ask([seenPref(NAMES_ALL)]))]).toEqual([[], [[CARRIED, 3]]]);
    const part = await ask([seenPref(NAMES_ALL), SLOT]);
    expect([d64(part), d65(part)]).toEqual([[], [[CARRIED, 2], [NOT_CARRIED, 1]]]);
    const none = await ask([seenPref(NAMES_ALL), ALL3]);
    expect([d64(none), d65(none)]).toEqual([[[ONLY_SEEN, 1]], [[NOT_CARRIED, 3]]]);
    const no = await ask([pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: SEEN_NAME, value: seenValue(NAMES_ALL) })]);
    expect([d64(no), d65(no)]).toEqual([[[ONLY_SEEN, 1]], []]);
    const mixed = await ask([{ ...seenPref(NAMES_ALL), value: { captions: { style: "subtitle", seen: seenValue(NAMES_ALL).captions!.seen } } as StyleSpec }]);
    expect([d64(mixed), d65(mixed)]).toEqual([[[USED_WITHOUT, 1]], [[CARRIED, 3]]]);
  });

  it("the words: D64 for a preference with other leaves no longer says nothing seen reaches a cut, and points to D65", async () => {
    const mixed = await ask([{ ...seenPref(NAMES_ALL), value: { captions: { style: "subtitle", seen: seenValue(NAMES_ALL).captions!.seen } } as StyleSpec }]);
    expect(reasons(mixed)[USED_WITHOUT]).toBe(USED_WITHOUT_REASON);
    expect(reasons(mixed)[USED_WITHOUT]).not.toMatch(/given to no cut/);
    expect(reasons(mixed)[CARRIED]).toBe(CARRIED_REASON);
  });

  it("the words: D65 'not carried' names every holder it counts, the preference's own value among them", async () => {
    const p = seenPref({ position: "top" });
    const own = { ...p, value: { captions: { placement: { slot: "bottom" }, seen: { position: "top" } } } as StyleSpec };
    for (const [what, pkg] of [
      ["own value", await ask([own])],
      ["another preference", await ask([p, SLOT])],
      ["project settings", await ask([p], { projectOverrides: { captions: { placement: { slot: "bottom" } } } })],
      ["saved style", await ask([p], {}, savedStyle({ position: "lower" }))],
    ] as [string, Pkg][]) expect([what, d65(pkg), reasons(pkg)[NOT_CARRIED]]).toEqual([what, [[NOT_CARRIED, 1]], NOT_CARRIED_REASON]);
    expect(NOT_CARRIED_REASON).toMatch(/the same preference.*another preference.*this project's settings.*a newer answer.*a caption setting or any note on its approved style sheet.*could not be read/);
  });

  it("D65 'carried' still counts the parts of a preference that the cut then leaves out for its scope; its words now say it is weighed like any confirmed preference, which is true of a scoped one", async () => {
    const pkg = await ask([seenPref(NAMES_ALL, {}, { platforms: ["tiktok"] })]);
    expect(pkg.decisions.filter((d) => d.path.startsWith("captions."))).toEqual([]);
    expect(d65(pkg)).toEqual([[CARRIED, 3]]);
    expect(reasons(pkg)[CARRIED]).toMatch(/weighed like any confirmed preference/);
  });
});

// ---------------------------------------------------------------------------------------------------------------------

describe("the saved video style's caption settings that are not style leaves stand: nothing is carried while it has any", () => {
  it("the owner saved the caption position 'lower' (no slot in the schema): the seen top does not move the captions", async () => {
    const pkg = await ask([seenPref({ position: "top" })], {}, savedStyle({ position: "lower" }));
    const e = cut();
    expect(personalizeEdl(e, pkg).changes.filter((c) => c.path === "captions.placement")).toEqual([]);
    expect(personalizeEdl(e, pkg).edl.style!.captions.position).toBe("lower");
  });

  it("the owner saved a highlight colour: the seen colour does not replace it", async () => {
    const pkg = await ask([seenPref({ highlight: "color", highlightColor: "#33cc66" })], {}, savedStyle({ highlight: "#ff0000" }));
    const e = cut();
    e.style!.captions.highlight = "#ff0000";
    expect(personalizeEdl(e, pkg).edl.style!.captions.highlight).toBe("#ff0000");
  });

  it("the owner saved a caption edge (outline) and no box: a seen pill does not turn the box on, and the edge is applied", async () => {
    const pkg = await ask([seenPref({ background: "pill" })], {}, savedStyle({ textBox: "outline" }));
    expect(pkg.decisions.find((d) => d.path === "captions.background")).toBeUndefined();
    const done = personalizeEdl(cut(), pkg);
    expect(done.skipped.filter((s) => s.path === "captions.edge")).toEqual([]);
    expect([done.edl.style!.captions.box, done.edl.style!.captions.textBox]).toEqual([false, "outline"]);
  });

  const onlyCaptions = (captions: Record<string, unknown>) => ({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions }, width: 1080, height: 1920 } } });
  it("a saved style whose only caption setting is a highlight colour stops the carry (the D22 record names the captions only in its `fields`): the owner's colour stands", async () => {
    const pkg = await ask([seenPref({ highlight: "color", highlightColor: "#33cc66" })], {}, onlyCaptions({ highlight: "#ff0000" }));
    const e = cut();
    e.style!.captions.highlight = "#ff0000";
    expect(personalizeEdl(e, pkg).edl.style!.captions.highlight).toBe("#ff0000");
  });
  for (const captions of [{ size: "l" }, { highlight: "#ff0000" }, { font: "anton" }]) {
    it(`a saved style whose only caption setting is ${JSON.stringify(captions)} (a confirmed D22 record) stops the carry`, async () => {
      const pkg = await ask([seenPref(NAMES_ALL)], {}, onlyCaptions(captions));
      expect(pkg.filtered.items.some((i) => i.inventory === "D22" && i.kind === "confirmed")).toBe(true);
      expect(d65(pkg)).toEqual([[NOT_CARRIED, 3]]);
    });
  }

  it("a saved style whose only caption setting has no style leaf and a record of its own (position lower, a caption edge) stops the carry by its record alone", async () => {
    const only = onlyCaptions;
    for (const captions of [{ position: "lower" }, { textBox: "outline" }]) {
      const pkg = await ask([seenPref(NAMES_ALL)], {}, only(captions));
      // No preference of the saved style speaks of captions; its confirmed record does.
      expect([captions, pkg.decisions.filter((d) => d.path.startsWith("captions.") && d.winner.provenance.library === "brand"), d65(pkg)]).toEqual([captions, [], [[NOT_CARRIED, 3]]]);
    }
  });

  it("a stored caption field the editor does not read (confirmed B3 record) also stops the carry", async () => {
    const pkg = await ask([seenPref(NAMES_ALL)], {}, savedStyle({ TESTjunk: 1 }));
    expect(pkg.filtered.items.some((i) => i.inventory === "B3" && i.kind === "confirmed")).toBe(true);
    expect(d65(pkg)).toEqual([[NOT_CARRIED, 3]]);
  });
});

describe("faults found in round two, now fixed", () => {
  it("project settings the schema refuses (so none of them is used) hold nothing: the seen slot is carried", async () => {
    const p = seenPref({ position: "top" });
    const pkg = await ask([p], { projectOverrides: { captions: { placement: { slot: "nowhere" } } } as never });
    expect(pkg.filtered.items.some((i) => i.inventory === "D48")).toBe(true);
    expect(pkg.decisions.find((d) => d.path === "captions.placement")?.winner.provenance.entryId).toBe(p.id);
  });
});

describe("saved settings that could not be read are unknown, not empty: nothing is carried", () => {
  const answer = () => seenPref(NAMES_ALL);
  it("the brand's stored style cannot be loaded: all three parts stand aside, and the cut is the brand's without the answer but for saying the style was not read", async () => {
    const failing = { ...deps({ prefs: [answer()] }), loadBrandDetail: async () => { throw new Error("TEST refused"); } };
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } } as RetrieveInput, failing);
    expect(d65(pkg)).toEqual([[NOT_CARRIED, 3]]);
    for (const leaf of SEEN_IN_EDITOR_TERMS["captions.seen"].leaves) expect(pkg.decisions.some((d) => d.path === leaf), leaf).toBe(false);
    const without = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } } as RetrieveInput, { ...deps({ prefs: [] }), loadBrandDetail: async () => { throw new Error("TEST refused"); } });
    expect(whole(pkg)).toBe(whole(without));
  });
  it("the same answer with the style read and holding nothing about captions is carried (the control)", async () => {
    const pkg = await ask([answer()]);
    expect(d65(pkg)).toEqual([[CARRIED, 3]]);
  });
});

describe("found by the review of the pull request", () => {
  const answer = (over: Partial<Preference> = {}) => seenPref(NAMES_ALL, over);
  const sheet = (notes: string[], direction: Record<string, string> = { pace: "fast" }) => ({ video: { sheet: { direction, notes, approvedAt: "2026-11-20T10:00:00.000Z" } } });

  it("an approved style sheet with a note of the person's own stops the carry, whatever the note says: nothing reads its words, and it is given to the model as their choice", async () => {
    for (const note of ["Captions boxed at the bottom, key words in yellow", "Keep it calm"]) {
      const pkg = await ask([answer()], {}, sheet([note]));
      expect([note, d65(pkg)]).toEqual([note, [[NOT_CARRIED, 3]]]);
    }
    // The same sheet with no note of the person's own does not.
    expect(d65(await ask([answer()], {}, sheet([])))).toEqual([[CARRIED, 3]]);
  });

  it("a loader that gives no detail is asked once more before anything is carried: saved captions found then stop the carry, a failed read stops it, nothing saved lets it through", async () => {
    const base = deps({ prefs: [answer()] });
    const run = (confirmNoBrandDetail: () => Promise<{ workspaceId: string; detail: unknown } | null>) =>
      retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } } as RetrieveInput, { ...base, confirmNoBrandDetail });
    expect(d65(await run(async () => ({ workspaceId: WS_A, detail: savedStyle({ box: true, position: "top" }) })))).toEqual([[NOT_CARRIED, 3]]);
    expect(d65(await run(async () => { throw new Error("TEST refused"); }))).toEqual([[NOT_CARRIED, 3]]);
    expect(d65(await run(async () => ({ workspaceId: WS_A, detail: null })))).toEqual([[CARRIED, 3]]);
    expect(d65(await run(async () => null))).toEqual([[CARRIED, 3]]);
    // Detail found after all that says nothing about captions lets it through; another brand's is unknown and does not.
    expect(d65(await run(async () => ({ workspaceId: WS_A, detail: { video: { brand: { style: { font: "montserrat" }, width: 1080, height: 1920 } } } })))).toEqual([[CARRIED, 3]]);
    expect(d65(await run(async () => ({ workspaceId: "99999999-9999-4999-8999-999999999999", detail: savedStyle({ box: true }) })))).toEqual([[NOT_CARRIED, 3]]);
  });

  it("it is asked only when something would be carried and the first loader gave nothing", async () => {
    let asked = 0;
    const again = async () => { asked++; return null; };
    const go = (prefs: Preference[], detail?: unknown) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } } as RetrieveInput, { ...deps({ prefs, ...(detail ? { detail } : {}) }), confirmNoBrandDetail: again });
    await go([]);
    await go([seenPref({ weight: "bold", position: "lower_middle" })]);
    await go([answer({ kind: "rejected" } as never)]);
    await go([answer()], savedStyle({ box: true }));
    await go([answer()], { video: { brand: { style: { font: "montserrat" }, width: 1080, height: 1920 } } });
    expect(asked).toBe(0);
    await go([answer()]);
    expect(asked).toBe(1);
  });

  it("the look's own words for the parts that are not carried are nowhere in the package, its record of evidence included", async () => {
    const note = "weight: bold in 8 of 9 videos; letter case: upper case; colour: #abcdef or close to it; outline: thick";
    const p = seenPref(NAMES_ALL, { evidence: [{ kind: "inferred", source: "a look at still frames of the brand's own videos", note }] } as never);
    const pkg = await ask([p]);
    expect(d65(pkg)).toEqual([[CARRIED, 3]]);
    const all = JSON.stringify(pkg);
    // Against the same brand without the answer: SOCIA's own techniques use some of these words too.
    const without = JSON.stringify(await ask([]));
    const count = (text: string, word: string) => text.split(word).length - 1;
    for (const word of ["#abcdef", "upper case", "thick", "8 of 9", "Playfair", "one_word", '"bold"', "letter case"]) expect([word, count(all, word)]).toEqual([word, count(without, word)]);
    expect(count(all, "#abcdef")).toBe(0);
  });

  it("the one changed last is decided by the moment, however the time is written", async () => {
    const older = seenPref({ position: "top" }, { updatedAt: "2026-12-01T10:00:00.000Z" });
    const newer = seenPref({ position: "bottom" }, { updatedAt: "2026-12-01T10:00:01+00:00" });
    for (const order of [[older, newer], [newer, older]]) {
      const pkg = await ask(order);
      expect(pkg.decisions.filter((d) => d.path === "captions.placement").map((d) => [d.winner.provenance.entryId, d.winner.value, d.losers.length])).toEqual([[newer.id, { slot: "bottom" }, 0]]);
    }
  });

  it("one project's preference holds a setting on that project's cuts and on no other", async () => {
    const mine = pref(WS_A, { ...stated, kind: "temporary", projectId: P1, category: "captions", name: "TEST this project's slot", value: { captions: { placement: { slot: "bottom" } } } } as never);
    expect(d65(await ask([answer(), mine], { projectId: P1 }))).toEqual([[CARRIED, 2], [NOT_CARRIED, 1]]);
    expect(d65(await ask([answer(), mine]))).toEqual([[CARRIED, 3]]);
    expect(d65(await ask([answer(), mine], { projectId: "22222222-5555-4000-8000-000000000002" }))).toEqual([[CARRIED, 3]]);
  });
});
