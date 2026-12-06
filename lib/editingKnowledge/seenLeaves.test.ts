// The nine places in the style schema that hold what a look at the brand's own videos SAW, in the look's own words
// (style.ts SEEN_LEAVES, Phase 3 workstreams B and C): what they accept and refuse, the registry, the capability they
// map to, and that a confirmed value at any of them is kept and never given to the editing model. Pure; no model
// call. Every preference is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { CAPABILITIES } from "./capabilities";
import { blockedPath, rejectedWords } from "./conflicts";
import { CANNOT_LEAD, contextBlock } from "./contextBlock";
import { personalizeEdl } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { SEEN_LEAVES, STYLE_CAPABILITY, styleSpec, type StyleCategory, type StyleSpec } from "./style";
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
  it("a confirmed preference holding a real value: unsupported for every holder, level saved, nothing wins, nothing is set, its value is not given to the model", async () => {
    for (const path of NINE) {
      expect(blockedPath(path)?.id, path).toBe("look_as_seen");
      expect(supportOfPath(path)).toMatchObject({ level: "unsupported", capability: "look_as_seen" });
      for (const holder of ["stated", "this_project_only", "rejected", "observed", "inferred", "pattern"] as const) expect([path, holder, supportFor(path, holder).level]).toEqual([path, holder, "unsupported"]);
      expect(pathLevel(path, "stated").level, path).toBe("saved");
      expect(findingLevel(path).level, path).toBe("saved");
      const value = styleSpec.parse(at(path, ONE[path])) as StyleSpec;
      const category = path.split(".")[0] as StyleCategory;
      const p0 = pref(WS_A, { ...stated, category, name: `TEST seen ${path}`, value });
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [p0] }));
      const without = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [] }));
      const decision = pkg.decisions.find((d) => d.path === path)!;
      expect([path, decision.winner.rank, decision.winner.value]).toEqual([path, "capability_or_security", null]);
      const done = personalizeEdl(cut(), pkg);
      expect([path, JSON.stringify(done.edl) === JSON.stringify(personalizeEdl(cut(), without).edl), done.changes.filter((c) => c.path === path)]).toEqual([path, true, []]);
      expect(done.skipped.filter((s) => s.path === path).map((s) => s.reason), path).toEqual(["The editor cannot do this."]);
      const block = contextBlock(pkg).text;
      expect(block, path).toContain(`${CANNOT_LEAD}: ${path} [`);
      // The preference's own line names the place and gives none of its value; no value word of it reaches the block
      // as a word of its own (the capability's description, which is the same for every brand, aside).
      const line = block.split("\n").find((l) => l.includes(`TEST seen ${path}`))!;
      expect(line, path).toMatch(new RegExp(`: kept, not for this edit \\(SOCIA's editor cannot do it\\): ${path.replace(".", "\\.")} \\[`));
      for (const v of Object.values(ONE[path]).flatMap((x) => (typeof x === "object" ? Object.values(x as object) : [x])).map(String)) {
        const word = new RegExp(`(^|[^a-z0-9_#])${v.toLowerCase().replace(/[#]/g, "\\#")}($|[^a-z0-9_])`);
        expect([path, v, word.test(line.toLowerCase())]).toEqual([path, v, false]);
      }
      // The whole block is the same, character for character, whatever value the place holds: nothing of it is given.
      const other = styleSpec.parse(at(path, path.startsWith("composition.treatment") ? { effect: "vignette" } : path === "composition.seen" ? { framing: "wide" } : path === "color.seen" ? { grade: "pastel" } : { weight: "thin" })) as StyleSpec;
      const pkg2 = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [{ ...p0, value: other }] }));
      expect([path, contextBlock(pkg2).text === block]).toEqual([path, true]);
    }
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

  it.fails("FAULT: the count of what was left out still calls a seen-only rejection \"still an avoid constraint for its scope\" when none was written (retrieve.ts KIND_WORDS.rejection)", async () => {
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
