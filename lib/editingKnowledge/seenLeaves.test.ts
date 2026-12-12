// The nine places in the style schema that hold what a look at the brand's own videos SAW, in the look's own words
// (style.ts SEEN_LEAVES, Phase 3 workstreams B and C), and the four that hold what was HEARD in them and how they are
// told (style.ts TOLD_LEAVES, heard step 2b, at the end): what they accept and refuse, the registry, the capability
// they map to, and that a confirmed value at any of them is kept and never given to the editing model. Pure; no model
// call. Every preference is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "./capabilities";
import { blockedPath, rejectedWords, seenInEditorTerms, withoutSeen } from "./conflicts";
import { contextBlock } from "./contextBlock";
import { personalizeEdl } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { FOUND_LEAVES, SEEN_LEAVES, STYLE_CAPABILITY, TOLD_LEAVES, isFoundPath, styleSpec, type StyleCategory, type StyleSpec } from "./style";
import { WS_A, deps, pref, stated } from "./testFixtures";
import { schemaPaths, supportFor, supportOfPath } from "@/lib/editingDna/support";
import { findingLevel, pathLevel } from "@/lib/editingDna/supportLevel";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";

const NINE = ["captions.seen", "typography.headlineSeen", "typography.supportingSeen", "typography.labelSeen", "typography.callToActionSeen", "typography.endCardSeen", "composition.seen", "composition.treatmentSeen", "color.seen"];
const TEXT_PLACES = NINE.slice(0, 6);
const at = (path: string, v: unknown) => { const [s, l] = path.split("."); return { [s]: { [l]: v } }; };
const parses = (path: string, v: unknown) => styleSpec.safeParse(at(path, v)).success;

/** One accepted value of every property each place holds. */
const TEXT_ONE: Record<string, unknown> = {
  font: { category: "serif", width: "wide", name: "Playfair Display" }, weight: "bold", size: "very_large", letterCase: "upper", color: "#FFFFFF", align: "center", position: "lower_middle",
  lineSpacing: "tight", shadow: "soft", outline: "thin", outlineColor: "#000000", background: "per_line", backgroundColor: "#112233", highlight: "background", highlightColor: "#ffd400",
};
const ONE: Record<string, Record<string, unknown>> = {
  ...Object.fromEntries(TEXT_PLACES.map((p) => [p, p === "captions.seen" ? { ...TEXT_ONE, grouping: "one_word" } : TEXT_ONE])),
  "composition.seen": { framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "two" },
  "composition.treatmentSeen": { layout: "split_screen", background: "solid_color", effect: "grain", graphics: ["progress_bar", "logo_or_watermark"] },
  "color.seen": { temperature: "warm", saturation: "vivid", contrast: "high", brightness: "dark", grade: "warm_film", mainColor: "#C0FFEE" },
};

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
const cut = (): Edl => {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  edl.emphasis = ["morning"];
  return edl;
};

describe("the nine places", () => {
  it("SEEN_LEAVES has exactly the nine, each mapped to look_as_seen, a capability the editor does not have", () => {
    expect(Object.keys(SEEN_LEAVES).sort()).toEqual([...NINE].sort());
    for (const path of NINE) expect([path, STYLE_CAPABILITY[path]]).toEqual([path, "look_as_seen"]);
    expect(Object.entries(STYLE_CAPABILITY).filter(([, c]) => c === "look_as_seen").map(([p]) => p).sort()).toEqual([...NINE].sort());
    expect(CAPABILITIES.look_as_seen.status).toBe("none");
    expect(CAPABILITIES.look_as_seen.editorFields).toEqual([]);
    expect(new Set(Object.values(SEEN_LEAVES).map((v) => v.of)).size).toBe(9);
  });

  it("each is a path of the schema, and every place it is beside is a real path that is not itself a seen place", () => {
    const paths = schemaPaths();
    for (const [path, { beside }] of Object.entries(SEEN_LEAVES)) {
      expect(paths, path).toContain(path);
      expect(beside.length, path).toBeGreaterThan(0);
      expect(new Set(beside).size, path).toBe(beside.length);
      for (const b of beside) { expect(paths, `${path} beside ${b}`).toContain(b); expect(NINE, `${path} beside ${b}`).not.toContain(b); }
    }
  });

  it("every property of each place, with a value of its vocabulary, parses; colours are kept in lower case", () => {
    for (const path of NINE) {
      expect(parses(path, ONE[path]), path).toBe(true);
      for (const [k, v] of Object.entries(ONE[path])) expect(parses(path, { [k]: v }), `${path} ${k}`).toBe(true);
    }
    const p = styleSpec.parse(at("color.seen", { mainColor: "#C0FFEE" })) as { color: { seen: { mainColor: string } } };
    expect(p.color.seen.mainColor).toBe("#c0ffee");
  });

  it("an empty object, an unknown key, a value outside the vocabulary, \"cannot_tell\" and \"more_than_one\" are refused everywhere", () => {
    for (const path of NINE) {
      expect(parses(path, {}), `${path} empty`).toBe(false);
      expect(parses(path, { ...ONE[path], TEST: "x" }), `${path} unknown key`).toBe(false);
      for (const k of Object.keys(ONE[path])) {
        for (const bad of ["cannot_tell", "more_than_one", "TEST not a word", "", null, 3]) {
          const v = k === "font" ? { category: bad } : k === "graphics" ? [bad] : bad;
          expect(parses(path, { [k]: v }), `${path} ${k} ${String(bad)}`).toBe(false);
        }
      }
    }
    // A typeface that says nothing, or says something of its own that the look never says.
    for (const path of TEXT_PLACES) {
      expect(parses(path, { font: {} }), path).toBe(false);
      expect(parses(path, { font: { family: "Inter" } }), path).toBe(false);
      expect(parses(path, { font: { name: "x" } }), path).toBe(false);
      expect(parses(path, { font: { name: "x".repeat(61) } }), path).toBe(false);
    }
    // Only captions say how many words are on screen together.
    for (const path of TEXT_PLACES.slice(1)) expect(parses(path, { grouping: "one_word" }), path).toBe(false);
    // The editor's own words are not the look's: a slot, a hex without its #, a short hex.
    expect(parses("captions.seen", { position: "top_third" })).toBe(false);
    expect(parses("color.seen", { mainColor: "ffffff" })).toBe(false);
    expect(parses("captions.seen", { color: "#fff" })).toBe(false);
  });

  it("graphics: an empty list and a repeat are refused, every graphic once is accepted", () => {
    expect(parses("composition.treatmentSeen", { graphics: [] })).toBe(false);
    expect(parses("composition.treatmentSeen", { graphics: ["progress_bar", "progress_bar"] })).toBe(false);
    expect(parses("composition.treatmentSeen", { graphics: ["stickers_or_emoji", "arrows_or_shapes", "progress_bar", "logo_or_watermark", "interface_screenshot", "illustration"] })).toBe(true);
    expect(parses("composition.treatmentSeen", { graphics: "progress_bar" })).toBe(false);
  });
});

describe("a value at any of the nine is saved, and nothing on a cut changes", () => {
  it("a confirmed preference holding a real value: unsupported for every holder, level saved, and it costs a cut nothing: no decision, no item, no constraint, and the block is the one a brand without it gets", async () => {
    // For captions.seen, ONE's value names no choice the editor has (per_line, lower_middle, highlight by background):
    // nothing of it is carried (conflicts.ts seenInEditorTerms), so it is held to the same as the other eight. The
    // positive case (a value that names the editor's choices) is below and in seenCarried.test.ts.
    expect(seenInEditorTerms(styleSpec.parse(at("captions.seen", ONE["captions.seen"])) as StyleSpec)).toEqual({});
    for (const path of NINE) {
      const value = styleSpec.parse(at(path, ONE[path])) as StyleSpec;
      expect(blockedPath(path)?.id, path).toBe("look_as_seen");
      // Without a value, the place's own mark: captions.seen is set by rule in part (for a value that names a choice).
      if (path === "captions.seen") expect(supportOfPath(path)).toMatchObject({ level: "set_by_rule", capability: null, rule: { kind: "part" } });
      else expect(supportOfPath(path)).toMatchObject({ level: "unsupported", capability: "look_as_seen" });
      for (const holder of ["stated", "this_project_only", "rejected", "observed", "inferred", "pattern"] as const) expect([path, holder, supportFor(path, holder, value).level]).toEqual([path, holder, "unsupported"]);
      expect(pathLevel(path, "stated", false, value).level, path).toBe("saved");
      expect(findingLevel(path, false, value).level, path).toBe("saved");
      const category = path.split(".")[0] as StyleCategory;
      const p0 = pref(WS_A, { ...stated, category, name: `TEST seen ${path}`, value });
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p0] }));
      const without = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [] }));
      expect([path, pkg.decisions.filter((d) => d.path === path), pkg.constraints.filter((c) => c.text.includes(path)), pkg.parts.personal_dna]).toEqual([path, [], [], []]);
      const done = personalizeEdl(cut(), pkg);
      expect([path, JSON.stringify(done.edl) === JSON.stringify(personalizeEdl(cut(), without).edl), done.changes.filter((c) => c.path === path), done.skipped.filter((s) => s.path === path)]).toEqual([path, true, [], []]);
      const block = contextBlock(pkg).text;
      // The block is, character for character, the one a brand without the preference gets: it took no room and
      // pushed nothing out. Neither its name nor its place is in it.
      expect([path, block === contextBlock(without).text, block.includes(path), block.includes(`TEST seen ${path}`)]).toEqual([path, true, false, false]);
      // Everything the package decided is the same too; what differs is the count of what was left out, and why.
      expect([path, JSON.stringify(pkg.decisions) === JSON.stringify(without.decisions), JSON.stringify(pkg.constraints) === JSON.stringify(without.constraints), JSON.stringify(pkg.parts) === JSON.stringify(without.parts)]).toEqual([path, true, true, true]);
      expect(pkg.filtered.counts.filter((c) => c.inventory === "D64")).toEqual([{ inventory: "D64", stage: "filter", library: "preferences", what: "preferences that hold only what was seen or heard in the brand's videos, with no part of it carried into the editor's settings", reason: "kept in the profile; no cut is given what was seen or heard in the words it was found in, and no part of this one was carried into the editor's own settings (only parts of a stated, confirmed answer about the captions that name an editor's choice can be: D65)", count: 1 }]);
      expect(without.filtered.counts.filter((c) => c.inventory === "D64")).toEqual([]);
      // The whole block is the same, character for character, whatever value the place holds: nothing of it is given.
      const other = styleSpec.parse(at(path, path.startsWith("composition.treatment") ? { effect: "vignette" } : path === "composition.seen" ? { framing: "wide" } : path === "color.seen" ? { grade: "pastel" } : { weight: "thin" })) as StyleSpec;
      const pkg2 = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [{ ...p0, value: other }] }));
      expect([path, contextBlock(pkg2).text === block]).toEqual([path, true]);
    }
  });

  it("the one exception: a captions value that names the editor's choices is partly supported for what the customer stated, and the cut is changed from it", async () => {
    const value = styleSpec.parse(at("captions.seen", { ...TEXT_ONE, background: "box", position: "top", highlight: "none" })) as StyleSpec;
    expect(Object.keys(seenInEditorTerms(value)).sort()).toEqual(["captions.background", "captions.highlight", "captions.placement"]);
    expect(supportFor("captions.seen", "stated", value)).toMatchObject({ level: "set_by_rule", rule: { kind: "part" } });
    for (const holder of ["this_project_only", "rejected", "observed", "inferred"] as const) expect([holder, supportFor("captions.seen", holder, value).level]).toEqual([holder, "unsupported"]);
    expect([pathLevel("captions.seen", "stated", false, value).level, findingLevel("captions.seen", false, value).level]).toEqual(["partly", "partly"]);
    const p0 = pref(WS_A, { ...stated, category: "captions", name: "TEST seen captions answer", value });
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p0] }));
    const without = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [] }));
    expect(pkg.decisions.filter((d) => d.winner.provenance.entryId === p0.id).map((d) => d.path).sort()).toEqual(["captions.background", "captions.highlight", "captions.placement"]);
    const done = personalizeEdl(cut(), pkg);
    expect(JSON.stringify(done.edl) === JSON.stringify(personalizeEdl(cut(), without).edl)).toBe(false);
    expect(done.changes.map((c) => c.path).sort()).toEqual(["captions.background", "captions.highlight", "captions.placement"]);
    // Nothing else of the look: not its weight, colour, typeface or place in the look's words.
    expect(contextBlock(pkg).text).not.toMatch(/captions\.seen|Playfair|#112233|#ffd400|lower_middle|per_line/);
  });
});

describe("a rejection of what was seen is kept and is not handed to the editing model", () => {
  const ask = (prefs: ReturnType<typeof pref>[], over: Record<string, unknown> = {}) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, ...over } as never, deps({ prefs }));
  const no = (value: StyleSpec | undefined, over: Record<string, unknown> = {}) => {
    const p = pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST no to what was seen", value: { captions: { style: "subtitle" } } });
    return { ...p, value, ...over } as typeof p;
  };
  const SEEN_VALUE = { captions: { seen: { letterCase: "upper", color: "#abcdef", weight: "bold" } } } as StyleSpec;
  /** How often each of the value's words is in the package, against the same request with no rejection at all ("upper" is in a technique's own text). */
  const words = (pkg: unknown) => ["upper", "#abcdef", '"bold"', "captions.seen", "TEST no to what was seen"].map((w) => JSON.stringify(pkg).toLowerCase().split(w.toLowerCase()).length - 1);

  it("rejectedWords: seen leaves left out; null when only seen leaves; \"\" for no value; otherwise the old text", () => {
    expect(rejectedWords(SEEN_VALUE)).toBeNull();
    for (const path of NINE) expect(rejectedWords(styleSpec.parse(at(path, ONE[path])) as StyleSpec), path).toBeNull();
    expect(rejectedWords({ captions: { style: "subtitle", seen: { weight: "bold" } } } as StyleSpec)).toBe('captions.style "subtitle"');
    expect(rejectedWords(undefined)).toBe("");
    expect(rejectedWords(null)).toBe("");
    expect(rejectedWords({} as StyleSpec)).toBe("");
    expect(rejectedWords({ captions: { style: "subtitle" }, pacing: { rhythm: "fast" } } as StyleSpec)).toBe('captions.style "subtitle", pacing.rhythm "fast"');
  });

  it("(a) through a real cut's knowledge: no value of it, no Avoid line for it, in the block, the constraints or anything else in the package", async () => {
    const r = no(SEEN_VALUE);
    for (const over of [{}, { platform: "instagram" }, { format: "talking_head" }]) {
      const pkg = await ask([r], over);
      const block = contextBlock(pkg).text;
      expect(pkg.constraints.filter((c) => c.text.includes(r.name))).toEqual([]);
      expect(block).not.toMatch(/upper|#abcdef|bold|captions\.seen \{/i);
      expect(block).not.toContain(r.name);
      expect(words(pkg)).toEqual(words(await ask([], over)));
      const done = personalizeEdl(cut(), pkg);
      expect(JSON.stringify(done)).not.toMatch(/#abcdef|TEST no to what was seen/i);
    }
  });

  it("(a) the same rejection for one platform only, the request naming none: no line, and the value in no record", async () => {
    const r = no(SEEN_VALUE, { platforms: ["tiktok"] });
    const pkg = await ask([r]);
    expect(pkg.constraints.filter((c) => c.kind === "avoid")).toEqual([]);
    // The record of what was left out names the preference (as for any scoped one) and none of its value.
    const [u, hex, bold, place] = words(pkg);
    expect([u, hex, bold, place]).toEqual(words(await ask([])).slice(0, 4));
    expect(contextBlock(pkg).text).not.toMatch(/#abcdef|captions\.seen/i);
  });

  it("a seen-only rejection left out for its scope is not counted among the rejections that still stand as an avoid constraint", async () => {
    const pkg = await ask([no(SEEN_VALUE, { platforms: ["tiktok"] })]);
    expect(JSON.stringify(pkg)).not.toContain("still an avoid constraint for its scope");
  });

  it("(b) a rejection at a place that is not seen gives the avoid line it always did", async () => {
    const r = no({ captions: { style: "subtitle" } } as StyleSpec);
    const pkg = await ask([r]);
    expect(pkg.constraints.filter((c) => c.kind === "avoid").map((c) => c.text)).toEqual(['The customer rejected: TEST no to what was seen (captions.style "subtitle")']);
    const scoped = await ask([no({ captions: { style: "subtitle" } } as StyleSpec, { platforms: ["tiktok"] })]);
    expect(scoped.constraints.filter((c) => c.kind === "avoid").map((c) => c.text)).toEqual(['The customer rejected, for TikTok only: TEST no to what was seen (captions.style "subtitle"). The request named no platform, so this decided no style path; it applies if the video is for TikTok.']);
  });

  it("(c) one seen leaf and one ordinary leaf: only the ordinary one is named", async () => {
    const pkg = await ask([no({ captions: { style: "subtitle", seen: { letterCase: "upper", color: "#abcdef" } } } as StyleSpec)]);
    expect(pkg.constraints.filter((c) => c.kind === "avoid").map((c) => c.text)).toEqual(['The customer rejected: TEST no to what was seen (captions.style "subtitle")']);
    expect(contextBlock(pkg).text).not.toMatch(/upper|#abcdef/i);
  });

  it("(d) a rejection with no style value still has its line", async () => {
    const pkg = await ask([no(undefined)]);
    expect(pkg.constraints.filter((c) => c.kind === "avoid").map((c) => c.text)).toEqual(["The customer rejected: TEST no to what was seen (no style value is stored for it, so it decides no style path)"]);
    const empty = await ask([no({} as StyleSpec)]);
    expect(empty.constraints.filter((c) => c.kind === "avoid").map((c) => c.text)).toEqual(["The customer rejected: TEST no to what was seen"]);
  });
});

// --- what the first review found: a confirmed answer must cost a cut nothing -------------------------------------------

describe("what was seen takes no room on a cut, however many answers a brand has", () => {
  const ask = (prefs: ReturnType<typeof pref>[]) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
  const VALUES: Record<string, Record<string, unknown>> = {
    "captions.seen": { font: { category: "sans", width: "normal", name: "Playfair Display" }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", position: "lower_middle", outline: "thick", outlineColor: "#000000", grouping: "two_or_three_words" },
    "typography.headlineSeen": { font: { category: "serif" }, weight: "regular", size: "very_large", letterCase: "mixed", color: "#f4e9d8", position: "top", shadow: "soft" },
    "typography.supportingSeen": { weight: "light", size: "small", color: "#dddddd", align: "left" },
    "typography.labelSeen": { weight: "medium", background: "pill", backgroundColor: "#111111" },
    "typography.callToActionSeen": { weight: "heavy", letterCase: "upper", background: "box", backgroundColor: "#ffd400" },
    "typography.endCardSeen": { size: "large", align: "center", lineSpacing: "loose" },
    "composition.seen": { framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none" },
    "composition.treatmentSeen": { layout: "full_frame", background: "as_filmed", effect: "none", graphics: ["logo_or_watermark"] },
    "color.seen": { temperature: "warm", saturation: "vivid", contrast: "medium", brightness: "bright", grade: "warm_film", mainColor: "#c8742a" },
  };
  const seen = (path: string, kind: "explicit" | "rejected" = "explicit") => pref(WS_A, { ...stated, kind, category: path.split(".")[0] as StyleCategory, name: `TEST seen ${path}`, value: styleSpec.parse(at(path, VALUES[path])) as StyleSpec });
  // A brand with a rejection of its own and a stated preference, whose lines must stay in the block.
  const own = [
    pref(WS_A, { ...stated, kind: "rejected", category: "transitions", name: "TEST no whip pans", value: { transitions: { preferred: ["whip"] } } as StyleSpec }),
    pref(WS_A, { ...stated, category: "captions", name: "TEST subtitle captions", value: { captions: { style: "subtitle" } } as StyleSpec }),
  ];

  it("with one to nine confirmed answers, and with nine rejections, the package and the block are those of the brand without them", async () => {
    const base = await ask(own);
    const baseBlock = contextBlock(base);
    expect(baseBlock.text).toContain("TEST no whip pans");
    for (const kind of ["explicit", "rejected"] as const) for (let k = 1; k <= NINE.length; k++) {
      const pkg = await ask([...own, ...NINE.slice(0, k).map((p) => seen(p, kind))]);
      const block = contextBlock(pkg);
      expect([kind, k, block.text === baseBlock.text, JSON.stringify(block.omitted) === JSON.stringify(baseBlock.omitted)]).toEqual([kind, k, true, true]);
      expect([kind, k, JSON.stringify(pkg.parts) === JSON.stringify(base.parts), JSON.stringify(pkg.decisions) === JSON.stringify(base.decisions), JSON.stringify(pkg.constraints) === JSON.stringify(base.constraints)]).toEqual([kind, k, true, true, true]);
      expect(pkg.filtered.counts.filter((c) => c.inventory === "D64").map((c) => c.count)).toEqual([k]);
      // Never named among what was left out: counted only.
      expect(pkg.filtered.items.filter((i) => i.name.startsWith("TEST seen"))).toEqual([]);
    }
  });

  it("a preference that says something else too is used for the rest, and only that", async () => {
    const mixed = pref(WS_A, { ...stated, category: "captions", name: "TEST mixed", value: { captions: { style: "subtitle", seen: { weight: "bold", color: "#abcdef" } } } as StyleSpec });
    const plain = { ...mixed, value: { captions: { style: "subtitle" } } as StyleSpec };
    const [a, b] = [await ask([mixed]), await ask([plain])];
    expect(contextBlock(a).text).toBe(contextBlock(b).text);
    expect(JSON.stringify(a.parts)).toBe(JSON.stringify(b.parts));
    expect(JSON.stringify(a.decisions)).toBe(JSON.stringify(b.decisions));
    expect(JSON.stringify(a)).not.toMatch(/#abcdef|captions\.seen/);
    expect(a.filtered.counts.filter((c) => c.inventory === "D64")).toEqual([{ inventory: "D64", stage: "filter", library: "preferences", what: "preferences that also say something else than what was seen or heard in the brand's videos", reason: "what they say was seen or heard is not given to a cut in the words it was found in (see D65 for the parts carried into the editor's own settings); the rest of the preference is used", count: 1 }]);
  });

  it("a project's own settings in a request are treated the same way: what they say was seen is given to no cut, the rest is used", async () => {
    const req = (projectOverrides: unknown) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, projectOverrides } as never, deps({ prefs: own }));
    const [none, seenOnly, mixed, plain] = [await req(undefined), await req({ color: { seen: { grade: "pastel", mainColor: "#abcdef" } } }), await req({ captions: { style: "subtitle", seen: { weight: "bold" } } }), await req({ captions: { style: "subtitle" } })];
    expect(contextBlock(seenOnly).text).toBe(contextBlock(none).text);
    expect([JSON.stringify(seenOnly.parts) === JSON.stringify(none.parts), JSON.stringify(seenOnly.decisions) === JSON.stringify(none.decisions), JSON.stringify(seenOnly.constraints) === JSON.stringify(none.constraints)]).toEqual([true, true, true]);
    expect(JSON.stringify(seenOnly)).not.toMatch(/#abcdef|pastel|color\.seen/);
    expect(contextBlock(mixed).text).toBe(contextBlock(plain).text);
    expect(JSON.stringify(mixed.decisions)).toBe(JSON.stringify(plain.decisions));
    expect(JSON.stringify(mixed)).not.toMatch(/captions\.seen|"bold"/);
    expect(mixed.filtered.counts.filter((c) => c.inventory === "D64").map((c) => [c.library, c.count])).toEqual([["request", 1]]);
    expect(plain.filtered.counts.filter((c) => c.inventory === "D64")).toEqual([]);
  });

  it("withoutSeen: the nine places and nothing else are taken out; a style with none of them is handed back as it is", () => {
    const plain = { captions: { style: "subtitle" }, pacing: { durationSec: { min: 20, max: 30 } } } as StyleSpec;
    expect(withoutSeen(plain)).toEqual({ style: plain, seen: 0 });
    expect(withoutSeen(plain).style).toBe(plain);
    expect(withoutSeen(null)).toEqual({ style: null, seen: 0 });
    expect(withoutSeen(undefined)).toEqual({ style: null, seen: 0 });
    for (const path of NINE) expect([path, withoutSeen(styleSpec.parse(at(path, VALUES[path])) as StyleSpec)]).toEqual([path, { style: null, seen: 1 }]);
    const all = Object.fromEntries(["captions", "typography", "composition", "color"].map((section) => [section, Object.fromEntries(NINE.filter((p) => p.startsWith(`${section}.`)).map((p) => [p.split(".")[1], VALUES[p]]))]));
    expect(withoutSeen(all as StyleSpec)).toEqual({ style: null, seen: 9 });
    expect(withoutSeen({ ...all, captions: { ...(all.captions as object), style: "subtitle" }, pacing: plain.pacing } as StyleSpec)).toEqual({ style: plain, seen: 9 });
    // A place named like one of the nine in another section is not one of them.
    expect(withoutSeen({ pacing: { seen: 1 } } as never)).toEqual({ style: { pacing: { seen: 1 } }, seen: 0 });
  });
});

// --- heard step 2b: the four places for what was heard and how videos are told (style.ts TOLD_LEAVES) -----------------

describe("the four places for what was heard: held to everything the nine are held to on a cut", () => {
  const FOUR = ["audio.heard", "hooks.found", "storytelling.found", "cta.found"];
  /** One accepted value of every part each place holds, and a second, different one. */
  const TOLD_ONE: Record<string, Record<string, unknown>> = {
    "audio.heard": { share: { min: 0.4, max: 0.7 }, wordsPerMin: { min: 140, max: 180 }, startsSec: { min: 0, max: 0.7 }, pausesPerMin: { min: 4, max: 8 } },
    "hooks.found": { opensWith: ["speech", "text_on_screen"], angle: "curiosity", shows: "person_to_camera" },
    "storytelling.found": { parts: ["hook", "main_points", "call_to_action"], ends: "call_to_action" },
    "cta.found": { how: ["said", "on_screen"], kind: "follow", when: "end" },
  };
  const TOLD_OTHER: Record<string, Record<string, unknown>> = {
    "audio.heard": { wordsPerMin: { min: 90, max: 110 } },
    "hooks.found": { angle: "problem" },
    "storytelling.found": { ends: "sign_off" },
    "cta.found": { kind: "comment", when: "middle" },
  };
  const ask = (prefs: ReturnType<typeof pref>[]) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
  const own = [
    pref(WS_A, { ...stated, kind: "rejected", category: "transitions", name: "TEST no whip pans", value: { transitions: { preferred: ["whip"] } } as StyleSpec }),
    pref(WS_A, { ...stated, category: "captions", name: "TEST subtitle captions", value: { captions: { style: "subtitle" } } as StyleSpec }),
    pref(WS_A, { ...stated, category: "cta", name: "TEST follow at the end", value: { cta: { kind: "follow", timing: "end" } } as StyleSpec }),
  ];

  it("TOLD_LEAVES has exactly the four, from what they were found in, each mapped to as_told, a capability the editor does not have; FOUND_LEAVES is both lists", () => {
    expect(Object.keys(TOLD_LEAVES).sort()).toEqual([...FOUR].sort());
    expect(Object.fromEntries(Object.entries(TOLD_LEAVES).map(([p, v]) => [p, v.from]))).toEqual({ "audio.heard": "transcript", "hooks.found": "both", "storytelling.found": "transcript", "cta.found": "both" });
    expect(Object.values(SEEN_LEAVES).map((v) => v.from)).toEqual(NINE.map(() => "look"));
    expect(Object.keys(FOUND_LEAVES).sort()).toEqual([...NINE, ...FOUR].sort());
    for (const path of FOUR) expect([path, STYLE_CAPABILITY[path], isFoundPath(path)]).toEqual([path, "as_told", true]);
    expect(Object.entries(STYLE_CAPABILITY).filter(([, c]) => c === "as_told").map(([p]) => p).sort()).toEqual([...FOUR].sort());
    expect([CAPABILITIES.as_told.status, CAPABILITIES.as_told.editorFields]).toEqual(["none", []]);
    for (const p of ["toString", "__proto__", "audio", "hooks.kinds", "cta.kind"]) expect([p, isFoundPath(p)]).toEqual([p, false]);
    const paths = schemaPaths();
    for (const [path, { beside }] of Object.entries(TOLD_LEAVES)) {
      expect(paths, path).toContain(path);
      for (const b of beside) { expect(paths, `${path} beside ${b}`).toContain(b); expect(isFoundPath(b), `${path} beside ${b}`).toBe(false); }
    }
  });

  it("what each place accepts and refuses", () => {
    for (const path of FOUR) {
      expect(parses(path, TOLD_ONE[path]), path).toBe(true);
      expect(parses(path, TOLD_OTHER[path]), path).toBe(true);
      for (const [k, v] of Object.entries(TOLD_ONE[path])) expect(parses(path, { [k]: v }), `${path} ${k}`).toBe(true);
      expect(parses(path, {}), `${path} empty`).toBe(false);
      expect(parses(path, { ...TOLD_ONE[path], TEST: "x" }), `${path} unknown key`).toBe(false);
    }
    // Words not in the lists, "cannot tell", "more than one", "no call to action", "not seen".
    for (const [path, bad] of [["hooks.found", { angle: "cannot_tell" }], ["hooks.found", { opensWith: ["music"] }], ["hooks.found", { opensWith: [] }], ["hooks.found", { opensWith: ["speech", "speech"] }],
      ["storytelling.found", { ends: "more_than_one" }], ["storytelling.found", { parts: ["hook", "hook"] }], ["storytelling.found", { parts: [] }], ["cta.found", { kind: "none" }], ["cta.found", { how: ["not_seen"] }], ["cta.found", { when: "late" }],
      ["audio.heard", { share: { min: 0.5, max: 1.2 } }], ["audio.heard", { startsSec: { min: 2, max: 1 } }], ["audio.heard", { wordsPerMin: 150 }]] as const) {
      expect([path, bad, parses(path, bad)]).toEqual([path, bad, false]);
    }
  });

  it("a confirmed or rejected value at each: unsupported for every holder, level saved, and the package and the block are byte for byte those of the brand without it", async () => {
    const base = await ask(own);
    const baseBlock = contextBlock(base);
    expect(baseBlock.text).toContain("TEST no whip pans");
    for (const path of FOUR) {
      const value = styleSpec.parse(at(path, TOLD_ONE[path])) as StyleSpec;
      expect(blockedPath(path)?.id, path).toBe("as_told");
      expect(supportOfPath(path), path).toMatchObject({ level: "unsupported", capability: "as_told" });
      for (const holder of ["stated", "this_project_only", "rejected", "observed", "inferred", "pattern"] as const) expect([path, holder, supportFor(path, holder, value).level]).toEqual([path, holder, "unsupported"]);
      // Every holder a level is given for (a pattern has none of its own: it is a finding, below).
      for (const holder of ["stated", "this_project_only", "rejected", "observed", "inferred"] as const) {
        expect([path, holder, pathLevel(path, holder, false, value).level, pathLevel(path, holder, true, value).level]).toEqual([path, holder, "saved", "saved"]);
      }
      for (const confirmed of [false, true]) expect([path, findingLevel(path, confirmed, value).level, findingLevel(path, confirmed).level]).toEqual([path, "saved", "saved"]);
      expect(rejectedWords(value), path).toBeNull();
      expect(withoutSeen(value), path).toEqual({ style: null, seen: 1 });
      for (const kind of ["explicit", "rejected"] as const) {
        const p0 = pref(WS_A, { ...stated, kind, category: path.split(".")[0] as StyleCategory, name: `TEST found ${path}`, value });
        const pkg = await ask([...own, p0]);
        const block = contextBlock(pkg);
        expect([path, kind, block.text === baseBlock.text, JSON.stringify(block.omitted) === JSON.stringify(baseBlock.omitted)]).toEqual([path, kind, true, true]);
        expect([path, kind, JSON.stringify(pkg.parts) === JSON.stringify(base.parts), JSON.stringify(pkg.decisions) === JSON.stringify(base.decisions), JSON.stringify(pkg.constraints) === JSON.stringify(base.constraints)]).toEqual([path, kind, true, true, true]);
        expect([path, kind, block.text.includes(path), block.text.includes(`TEST found ${path}`)]).toEqual([path, kind, false, false]);
        const done = personalizeEdl(cut(), pkg);
        expect([path, kind, JSON.stringify(done.edl) === JSON.stringify(personalizeEdl(cut(), base).edl), done.changes.filter((c) => c.path === path), done.skipped.filter((s) => s.path === path)]).toEqual([path, kind, true, [], []]);
        // Whatever the value holds: a different one changes nothing either.
        const other = await ask([...own, { ...p0, value: styleSpec.parse(at(path, TOLD_OTHER[path])) as StyleSpec }]);
        expect([path, kind, contextBlock(other).text === baseBlock.text]).toEqual([path, kind, true]);
      }
    }
    // All four at once, confirmed, and all four rejected.
    for (const kind of ["explicit", "rejected"] as const) {
      const pkg = await ask([...own, ...FOUR.map((path) => pref(WS_A, { ...stated, kind, category: path.split(".")[0] as StyleCategory, name: `TEST found ${path}`, value: styleSpec.parse(at(path, TOLD_ONE[path])) as StyleSpec }))]);
      expect([kind, contextBlock(pkg).text === baseBlock.text, JSON.stringify(pkg.parts) === JSON.stringify(base.parts), JSON.stringify(pkg.decisions) === JSON.stringify(base.decisions)]).toEqual([kind, true, true, true]);
      expect(pkg.filtered.counts.filter((c) => c.inventory === "D64").map((c) => c.count)).toEqual([4]);
      // The count's own words are true of what was heard too: never "a look's words" for these.
      expect(pkg.filtered.counts.filter((c) => c.inventory === "D64").map((c) => [c.what, c.reason])).toEqual([["preferences that hold only what was seen or heard in the brand's videos, with no part of it carried into the editor's settings", "kept in the profile; no cut is given what was seen or heard in the words it was found in, and no part of this one was carried into the editor's own settings (only parts of a stated, confirmed answer about the captions that name an editor's choice can be: D65)"]]);
    }
    // A project's own settings that say something about what was heard are counted in the same words.
    const req = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, projectOverrides: { cta: { found: { kind: "comment" } } } } as never, deps({ prefs: own }));
    expect(contextBlock(req).text).toBe(baseBlock.text);
    expect(req.filtered.counts.filter((c) => c.inventory === "D64").map((c) => [c.library, c.what])).toEqual([["request", "this project's settings, for what they say was seen or heard in the brand's videos"]]);
  });

  it("beside what the brand says at the same section, a found value takes nothing from it: the rest of a preference is used as it was", async () => {
    const mixed = pref(WS_A, { ...stated, category: "cta", name: "TEST mixed cta", value: { cta: { kind: "follow", found: { kind: "comment", when: "start" } } } as StyleSpec });
    const plain = { ...mixed, value: { cta: { kind: "follow" } } as StyleSpec };
    const [a, b] = [await ask([mixed]), await ask([plain])];
    expect(contextBlock(a).text).toBe(contextBlock(b).text);
    expect(JSON.stringify(a.decisions)).toBe(JSON.stringify(b.decisions));
    expect(JSON.stringify(a)).not.toMatch(/cta\.found|"comment"/);
  });
});
