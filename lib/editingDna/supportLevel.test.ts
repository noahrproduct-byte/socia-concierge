// The four levels a customer is told (./supportLevel.ts) held against what a cut really does, at every path the
// style schema has: the rules that set a cut (personalize.ts), the decisions the resolver makes (conflicts.ts,
// through retrieveEditingContext) and the knowledge block the editing model is given (contextBlock.ts). Pure; no
// model call. Every preference is synthetic ("TEST").

import { isFoundPath } from "@/lib/editingKnowledge/style";
import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { SEEN_IN_EDITOR_TERMS, blockedPath } from "@/lib/editingKnowledge/conflicts";
import { CANNOT_LEAD, contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { INSIDE_SUPPORTED_PART, LENGTH_HELD_ELSEWHERE, LENGTH_ONLY, LENGTH_PATH, RULE_PATHS, RULE_PATHS_READ_WITH, RULE_SETS_ONLY, personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { lengthAimOf } from "@/lib/editingKnowledge/lengthAim";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import { MEASURES } from "./patterns";
import { preferenceView } from "./profileView";
import { rangeThings } from "./ownRange";
import { schemaPaths, supportOfPath, type Holder } from "./support";
import { LEVELS, LEVEL_LABELS, SAYS, findingLevel, levelOfMark, overallLevel, pathLevel, savedLevelWords, weakest, type Level } from "./supportLevel";
import { NOT_USED_YET, levelSays } from "./words";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
function cut(): Edl {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  // A key word of the cut's own, so the highlight rule has a word to colour.
  edl.emphasis = ["morning"];
  return edl;
}

/**
 * A value a rule acts on for each path a rule sets or reads, with what else must be stated for the rule to act (the
 * outline is read only with "no text background"). Every other path gets a marked placeholder value: no rule reads
 * it, so its shape does not matter to what a cut does with it, and the marker shows where it went.
 */
const RULE_VALUES: Record<string, { value: StyleSpec; withStated?: StyleSpec }> = {
  "typography.font": { value: { typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } } },
  "typography.background": { value: { typography: { background: { kind: "box", color: "#ffffff", opacity: 0.92 } } } },
  "typography.outline": { value: { typography: { outline: { color: "#000000", widthFrac: 0.1 } } }, withStated: { typography: { background: { kind: "none" } } } },
  "typography.shadow": { value: { typography: { shadow: false } } },
  "captions.style": { value: { captions: { style: "subtitle" } } },
  "captions.placement": { value: { captions: { placement: { slot: "top" } } } },
  "captions.highlight": { value: { captions: { highlight: { mode: "selective", color: "#ff3366" } } } },
  "captions.background": { value: { captions: { background: { kind: "box" } } } },
  // Held where the cut is shaped (lib/editingKnowledge/lengthAim.ts), not by personalizeEdl: a range it can hold.
  "pacing.durationSec": { value: { pacing: { durationSec: { min: 20, max: 30 } } } },
  // What a look saw of the captions, in words that name the editor's three choices (conflicts.ts SEEN_IN_EDITOR_TERMS),
  // with words that name none beside them; the marker stands where a look's word would, so it shows if it leaks.
  "captions.seen": { value: { captions: { seen: { background: "box", position: "top", highlight: "none", weight: "bold", color: "#abcdef" } } } },
};
/** The same place, with a value none of whose words names a choice the editor has. */
const SEEN_NAMES_NONE: StyleSpec = { captions: { seen: { background: "per_line", position: "lower_middle", highlight: "weight", weight: "bold", color: "#abcdef" } } };
const SEEN_CARRIED = new Set(Object.keys(SEEN_IN_EDITOR_TERMS));
const marker = (path: string) => `TEST value for ${path}`;
const valueAt = (path: string): StyleSpec => RULE_VALUES[path]?.value ?? ({ [path.split(".")[0]]: { [path.split(".")[1]]: marker(path) } } as StyleSpec);

/** A preference the customer stated for the whole brand, at one path, put through a real cut's knowledge and rules. */
async function onACut(path: string) {
  const category = path.split(".")[0] as StyleCategory;
  const companion = RULE_VALUES[path]?.withStated;
  const base = pref(WS_A, { ...stated, category: "pacing", name: `TEST ${path}`, value: { pacing: { rhythm: "slow" } } });
  // The value is set after the input is checked, so a placeholder can stand at any path.
  const p0 = { ...base, category, value: valueAt(path) };
  const prefs = companion ? [p0, pref(WS_A, { ...stated, category, name: `TEST ${path} companion`, value: companion })] : [p0];
  const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
  const done = personalizeEdl(cut(), pkg);
  const without = personalizeEdl(cut(), await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: prefs.slice(1) })));
  return { pkg, done, block: contextBlock(pkg).text, changed: JSON.stringify(done.edl) !== JSON.stringify(without.edl), id: p0.id };
}

describe("every path the profile can hold, at its level, against what a cut does with it", () => {
  const paths = schemaPaths();

  it("the level is read from the path's mark, the mark from the decision system", () => {
    expect(paths.length).toBe(97);
    for (const path of paths) {
      const m = supportOfPath(path);
      const level = pathLevel(path, "stated").level;
      expect([path, level]).toEqual([path, levelOfMark(m)]);
      const applied = path in RULE_PATHS && !(path in RULE_SETS_ONLY) && !INSIDE_SUPPORTED_PART[RULE_PATHS[path]];
      const partly = (path in RULE_PATHS && !applied) || path in RULE_PATHS_READ_WITH || SEEN_CARRIED.has(path);
      expect([path, level === "applied"]).toEqual([path, applied]);
      expect([path, level === "partly"]).toEqual([path, partly]);
      // captions.seen: the resolver blocks the place itself; its words are carried into the editor's places (D2).
      expect([path, level === "saved"]).toEqual([path, blockedPath(path) != null && !SEEN_CARRIED.has(path)]);
      expect([path, level === "guidance"]).toEqual([path, !applied && !partly && blockedPath(path) == null]);
    }
    const at = (l: Level) => paths.filter((p) => pathLevel(p, "stated").level === l);
    // Quoted in docs/editing-knowledge/PERSONAL-DNA.md; the document changes with them.
    expect(LEVELS.map((l) => at(l).length)).toEqual([4, 6, 68, 19]);
    expect(at("applied")).toEqual(["typography.font", "typography.background", "typography.shadow", "captions.style"]);
    expect(at("partly")).toEqual(["typography.outline", "captions.placement", "captions.highlight", "captions.background", "captions.seen", "pacing.durationSec"]);
    // With a value, captions.seen is at the level of what that value can do: saved where none of its words names an editor choice.
    expect([pathLevel("captions.seen", "stated", false, RULE_VALUES["captions.seen"].value).level, pathLevel("captions.seen", "stated", false, SEEN_NAMES_NONE).level]).toEqual(["partly", "saved"]);
    expect(at("saved")).toEqual(["typography.position", "typography.headline", "typography.supporting", "typography.label", "typography.callToAction", "typography.endCard", "typography.animated", "typography.headlineSeen", "typography.supportingSeen", "typography.labelSeen", "typography.callToActionSeen", "typography.endCardSeen", "composition.seen", "composition.treatmentSeen", "audio.heard", "color.seen", "storytelling.found", "hooks.found", "cta.found"]);
  });

  it("applied and partly: a rule changes the cut from the preference; guidance: the model is given it and no rule sets it; saved: nothing wins, nothing is set, and its value is not given to the model", async () => {
    for (const path of paths) {
      const level = pathLevel(path, "stated").level;
      const { pkg, done, block, changed, id } = await onACut(path);
      const decision = pkg.decisions.find((d) => d.path === path)!;
      // The change a rule makes is recorded under the path, or (the outline) under the path it is read with.
      const ruled = done.changes.some((c) => c.path === path || c.path === RULE_PATHS_READ_WITH[path]);
      if (SEEN_CARRIED.has(path)) {
        // Partly: nothing is decided at the place itself; its three parts are decided at the editor's places, won by
        // the preference, and the rules there change the cut. Nothing else of the value is anywhere in the package.
        const carried = SEEN_IN_EDITOR_TERMS[path].leaves;
        expect([path, level, decision]).toEqual([path, "partly", undefined]);
        expect(carried.map((leaf) => [leaf, pkg.decisions.find((d) => d.path === leaf)?.winner.rank, pkg.decisions.find((d) => d.path === leaf)?.winner.provenance.entryId])).toEqual(carried.map((leaf) => [leaf, "confirmed_preference", id]));
        expect([path, done.changes.map((c) => c.path).sort(), changed]).toEqual([path, [...carried].sort(), true]);
        // The preference's name is "TEST captions.seen"; the place itself is in nothing else.
        expect([path, block.replaceAll(`TEST ${path}`, "").includes(path), JSON.stringify(pkg).includes("#abcdef"), JSON.stringify(pkg).includes('"bold"')]).toEqual([path, false, false, false]);
        // The same place with a value that names no editor choice: saved, and the cut is untouched.
        const none = { ...pref(WS_A, { ...stated, category: "captions", name: "TEST none", value: { captions: { style: "subtitle" } } }), value: SEEN_NAMES_NONE };
        const pkg2 = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [none] }));
        const empty = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [] }));
        expect([pathLevel(path, "stated", false, SEEN_NAMES_NONE).level, JSON.stringify(personalizeEdl(cut(), pkg2).edl) === JSON.stringify(personalizeEdl(cut(), empty).edl), contextBlock(pkg2).text === contextBlock(empty).text, pkg2.decisions.length === empty.decisions.length]).toEqual(["saved", true, true, true]);
      } else if (path === LENGTH_PATH) {
        // The one partly supported path personalizeEdl does not act on: it leaves the cut alone and says where the
        // length is held; what holds it there is lengthAimOf, which gives the confirmed range. It is also given to the
        // editing model.
        expect([path, level, decision.winner.rank, ruled, changed]).toEqual([path, "partly", "confirmed_preference", false, false]);
        expect(done.skipped.filter((s) => s.path === path).map((s) => s.reason)).toEqual([LENGTH_HELD_ELSEWHERE]);
        expect(lengthAimOf(pkg)).toEqual({ min: 20, max: 30, provenance: decision.winner.provenance });
        expect([path, pkg.parts.personal_dna.length, block.includes(path)]).toEqual([path, 1, true]);
      } else if (level === "applied" || level === "partly") {
        expect([path, lengthAimOf(pkg)]).toEqual([path, null]);
        expect([path, decision.winner.rank, ruled, changed]).toEqual([path, "confirmed_preference", true, true]);
      } else if (level === "guidance") {
        expect([path, decision.winner.rank, decision.winner.value, ruled, changed]).toEqual([path, "confirmed_preference", marker(path), false, false]);
        // Given to the editing model: the preference is a line of the knowledge block, with its value.
        expect([path, pkg.parts.personal_dna.length, block.includes(marker(path))]).toEqual([path, 1, true]);
        expect(done.skipped.filter((s) => s.path === path).map((s) => s.reason), path).toEqual(["No editor field is set for this by rule in Phase 2; the model reads it in the knowledge block."]);
      } else if (isFoundPath(path)) {
        // What was seen in the brand's videos (or found in what was heard in them) is saved and costs a cut nothing: no decision, no item, no word of the
        // block, nothing set and nothing skipped. It is counted as left out (lib/editingKnowledge/retrieve.ts, D64).
        expect([path, decision, pkg.parts.personal_dna.length, ruled, changed]).toEqual([path, undefined, 0, false, false]);
        expect([path, block.includes(path), block.includes(marker(path))]).toEqual([path, false, false]);
        expect(done.skipped.filter((s) => s.path === path), path).toEqual([]);
        expect(pkg.filtered.counts.filter((c) => c.inventory === "D64").map((c) => c.count), path).toEqual([1]);
      } else {
        expect([path, decision.winner.rank, decision.winner.value, ruled, changed]).toEqual([path, "capability_or_security", null, false, false]);
        expect([path, block.includes(`${path} cannot be set`)]).toEqual([path, true]);
        expect(done.skipped.filter((s) => s.path === path).map((s) => s.reason), path).toEqual(["The editor cannot do this."]);
        // The preference's own line names the path as one the editor cannot do and does not give its value, so
        // nothing the model reads asks for it: it is kept, and it does not change a video.
        expect([path, block.includes(marker(path)), block.includes(`${CANNOT_LEAD}: ${path} [`)]).toEqual([path, false, true]);
      }
    }
  });

  it("one preference with a part the editor can set and a part it cannot: the first is given as a value, the second only named as not for this edit", async () => {
    const mixed = pref(WS_A, { ...stated, category: "typography", name: "TEST mixed", value: RULE_VALUES["typography.font"].value });
    const value = { typography: { font: RULE_VALUES["typography.font"].value.typography!.font, position: marker("typography.position"), headline: marker("typography.headline") } } as unknown as StyleSpec;
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [{ ...mixed, value }] }));
    const block = contextBlock(pkg).text;
    const line = block.split("\n").find((l) => l.includes("TEST mixed"))!;
    expect(line).toContain(`: typography.font playfair 700; ${CANNOT_LEAD}: typography.position, typography.headline [`);
    expect(block).not.toContain(marker("typography.position"));
    expect(block).not.toContain(marker("typography.headline"));
    // The rule still sets the font from it.
    expect(personalizeEdl(cut(), pkg).changes.map((c) => c.path)).toEqual(["typography.font"]);
  });

  it("a name with a line break in it changes nothing: the value of a part the editor cannot do is still not given", async () => {
    const odd = pref(WS_A, { ...stated, category: "typography", name: "TEST two\nlines", value: RULE_VALUES["typography.font"].value });
    const value = { typography: { position: marker("typography.position") } } as unknown as StyleSpec;
    const block = contextBlock(await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [{ ...odd, value }] }))).text;
    expect(block).toContain(`(explicit, confirmed): ${CANNOT_LEAD}: typography.position [`);
    expect(block).not.toContain(marker("typography.position"));
  });

  it("a partly supported path's sentence names the part that is set", () => {
    for (const [path, part] of Object.entries(RULE_SETS_ONLY)) expect(pathLevel(path, "stated").says).toContain(part);
    expect(pathLevel("captions.highlight", "stated").says).toContain(INSIDE_SUPPORTED_PART.caption_word_highlight!);
    expect(pathLevel("typography.outline", "stated").says).toBe(SAYS.with("text background"));
    // The video's length, word for word, built from what its rule sets (LENGTH_ONLY).
    expect(pathLevel(LENGTH_PATH, "stated").says).toBe(SAYS.partly(LENGTH_ONLY));
    expect(pathLevel(LENGTH_PATH, "stated").says).toBe("SOCIA's editor does part of this. When SOCIA makes a new cut this applies to, a rule sets only this part: the length of a post SOCIA suggests from your footage (a cut longer than your range is trimmed toward it; not on a video made from a brief, a reference or a voiceover, not on a cut made again from an earlier one, and not for a range that ends under three seconds). The rest is given to the editing model as guidance and sets nothing.");
    // No two colons in a row: what the rule sets is in parentheses.
    expect(pathLevel(LENGTH_PATH, "stated").says).not.toMatch(/: [^.;()]*: /);
    expect(findingLevel(LENGTH_PATH).onConfirm).toEqual({
      confirmed: "Saved as your style. It is in your preferences now. From the next new cut on, a rule sets part of it in SOCIA's editor, and the rest is guidance for the editing model.",
      notConfirmed: "Saved as your style. It is in your preferences now. Once you confirm your editing style, a rule sets part of it in SOCIA's editor, and the rest is guidance for the editing model.",
    });
  });

  it("who holds it: only what the customer stated, for the brand or one project, is ever applied or partly applied; what the editor cannot do stays saved whoever holds it", () => {
    const holders: Exclude<Holder, "pattern">[] = ["stated", "this_project_only", "rejected", "observed", "inferred"];
    for (const path of paths) {
      const own = pathLevel(path, "stated").level;
      for (const holder of holders) {
        const l = pathLevel(path, holder);
        if (SEEN_CARRIED.has(path) && holder !== "stated") {
          // What was seen is carried only from what the customer stated for the brand (kind explicit): held any other
          // way it reaches no cut, so it is saved, and a "no" to it is not told to the model either.
          expect([path, holder, l.level, l.says]).toEqual([path, holder, "saved", holder === "rejected" ? SAYS.savedRejected : holder === "this_project_only" ? SAYS.saved : SAYS.savedNoted]);
          continue;
        }
        if (holder === "stated" || holder === "this_project_only") expect([path, holder, l.level]).toEqual([path, holder, own]);
        else expect([path, holder, l.level]).toEqual([path, holder, own === "saved" ? "saved" : "guidance"]);
        // One project's: said where the project's cuts act on it; at "saved" nothing does, on any project.
        if (holder === "this_project_only") expect(l.says.endsWith("applies to that project's videos only."), path).toBe(own !== "saved");
        if (holder === "rejected") expect(l.says, path).toBe(own === "saved" ? SAYS.savedRejected : SAYS.rejected);
      }
    }
  });

  it("for some kinds of video or platforms: no cut reads it today, so it is saved; a rejection is still told to the model", async () => {
    for (const path of paths) {
      for (const holder of ["stated", "observed", "inferred", "this_project_only"] as const) expect([path, holder, pathLevel(path, holder, true).level]).toEqual([path, holder, "saved"]);
      expect(pathLevel(path, "rejected", true).level, path).toBe(pathLevel(path, "rejected").level);
    }
    // What the sentence claims, on a real cut: a font for TikTok only is not set and not given to the model.
    const value = RULE_VALUES["typography.font"].value;
    const scoped = pref(WS_A, { ...stated, category: "typography", name: "TEST font on TikTok", value, platforms: ["tiktok"] });
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [scoped] }));
    expect([pkg.decisions.length, pkg.parts.personal_dna.length, personalizeEdl(cut(), pkg).changes]).toEqual([0, 0, []]);
    expect(preferenceView(scoped).level).toMatchObject({ level: "saved", says: SAYS.savedScoped });
    // A rejection for TikTok only: the model is told to avoid it.
    const no = pref(WS_A, { ...stated, kind: "rejected", category: "typography", name: "TEST no serif on TikTok", value, platforms: ["tiktok"] });
    const pkg2 = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [no] }));
    expect(pkg2.constraints.some((c) => c.kind === "avoid" && c.text.includes("TEST no serif on TikTok"))).toBe(true);
    expect(preferenceView(no).level).toMatchObject({ level: "guidance", says: SAYS.rejected });
  });

  it("a finding has the level a stated answer would have, said as an 'if' under the confirmed editing style", () => {
    for (const m of MEASURES) {
      const f = findingLevel(m.path);
      expect([m.path, f.level]).toEqual([m.path, pathLevel(m.path, "stated").level]);
      expect(f.says, m.path).toMatch(/^If you say this is your style, once your editing style is confirmed: /);
      // On a confirmed editing style the same sentence, without asking for the confirmation again.
      expect(findingLevel(m.path, true).says, m.path).toBe(f.says.replace(", once your editing style is confirmed:", ":"));
      expect({ ...findingLevel(m.path, true), says: null }, m.path).toEqual({ ...f, says: null });
      expect(f.onConfirm, m.path).toEqual(savedLevelWords(f.level, "Saved as your style. It is in your preferences now."));
    }
    // Every finding SOCIA makes today is about a measure no rule sets, but one: the video's length, which a confirmed
    // range holds in part (lib/editingKnowledge/lengthAim.ts).
    expect(new Set(MEASURES.map((m) => findingLevel(m.path).level))).toEqual(new Set(["partly", "guidance"]));
    expect(MEASURES.filter((m) => findingLevel(m.path).level !== "guidance").map((m) => [m.path, findingLevel(m.path).level])).toEqual([[LENGTH_PATH, "partly"]]);
    // The form that adds a range says the same level, and the same thing once it is added.
    for (const t of rangeThings()) expect(t.level, t.path).toEqual({ label: LEVEL_LABELS[findingLevel(t.path).level], added: savedLevelWords(findingLevel(t.path).level, "Added. It is in your preferences below.") });
  });

  it("a value at several paths: each part has its own level; the whole is the weakest, and says its parts differ", () => {
    const p = pref(WS_A, { ...stated, category: "typography", name: "TEST mixed", value: { typography: { font: RULE_VALUES["typography.font"].value.typography!.font, headline: { italic: true }, color: "#ff0000" } } });
    const v = preferenceView(p);
    expect(v.levels.map((l) => [l.path, l.level])).toEqual([["typography.color", "guidance"], ["typography.font", "applied"], ["typography.headline", "saved"]]);
    expect(v.levels.map((l) => l.path)).toEqual(v.support.map((m) => m.path));
    expect(v.level).toMatchObject({ level: "saved", label: LEVEL_LABELS.saved, mixed: true });
    expect(v.level!.says).not.toMatch(/does not change your videos/);
    expect(overallLevel([pathLevel("captions.style", "stated")])).toMatchObject({ level: "applied", mixed: false, says: SAYS.applied });
    expect(overallLevel([])).toBeNull();
    expect(weakest(["applied", "partly"])).toBe("partly");
    expect(weakest(["guidance", "applied"])).toBe("guidance");
  });
});

describe("the words", () => {
  const all = (): string[] => {
    const out: string[] = [...Object.values(LEVEL_LABELS)];
    for (const path of schemaPaths()) {
      for (const holder of ["stated", "this_project_only", "rejected", "observed", "inferred"] as const) for (const scoped of [false, true]) out.push(pathLevel(path, holder, scoped).says);
    }
    for (const m of MEASURES) { const f = findingLevel(m.path); out.push(f.says, findingLevel(m.path, true).says, f.onConfirm.confirmed, f.onConfirm.notConfirmed); }
    for (const l of LEVELS) for (const seen of [false, true]) { const w = savedLevelWords(l, "Saved.", seen); out.push(w.confirmed, w.notConfirmed); }
    for (const value of [RULE_VALUES["captions.seen"].value, SEEN_NAMES_NONE]) {
      const f = findingLevel("captions.seen", false, value);
      out.push(f.says, findingLevel("captions.seen", true, value).says, f.onConfirm.confirmed, f.onConfirm.notConfirmed, pathLevel("captions.seen", "stated", false, value).says);
    }
    return out;
  };

  it("labels are Noah's, in sentence case", () => {
    expect(LEVEL_LABELS).toEqual({ applied: "Supported and directly applied", partly: "Partially supported", guidance: "Used as creative guidance", saved: "Learned and saved, but not yet supported by the editor" });
    for (const l of Object.values(LEVEL_LABELS)) expect(l.slice(1), l).toBe(l.slice(1).toLowerCase());
  });

  it("every sentence: whole, sentence case, no dash standing in for a pause, nothing left unfilled", () => {
    for (const s of all()) {
      expect(s, s).toMatch(/^[A-Z]/);
      expect(s, s).not.toMatch(/—|–|undefined|null|\s{2,}|: \./);
      // Sentence case: after the first word, a capital only for SOCIA, a platform, or a sentence's first word.
      for (const w of s.split(/\s+/).slice(1)) if (/^[A-Z]/.test(w)) expect(w, s).toMatch(/^(SOCIA|SOCIA's|TikTok|Instagram|YouTube|Facebook|It|The|This|No|Nothing|Its|Once|From|When|Each|Saved\.?|If|Added\.?|A)/);
    }
    for (const l of LEVELS) for (const s of Object.values(savedLevelWords(l, "Saved."))) expect(s, s).toMatch(/\.$/);
  });

  it("none claims more than its level", () => {
    for (const path of schemaPaths()) {
      for (const holder of ["stated", "this_project_only", "rejected", "observed", "inferred"] as const) {
        for (const scoped of [false, true]) {
          const { level, says } = pathLevel(path, holder, scoped);
          const sets = /a rule (sets|reads)/.test(says);
          expect([path, holder, scoped, sets]).toEqual([path, holder, scoped, level === "applied" || level === "partly"]);
          if (level === "guidance") expect(says, path).toMatch(/does not set anything in SOCIA's editor\./);
          if (level === "guidance") expect(says, path).toMatch(/editing model/);
          // Saved says plainly that it does not change a video today, and promises no model reading.
          if (level === "saved") { expect(says, path).toMatch(/does not change your videos/); expect(says, path).not.toMatch(/given to the editing model|guidance|a rule (sets|reads)/); }
          // What was seen claims less, not more: the rest of it, which no rule sets, is kept and changes nothing.
          if (level !== "saved") expect(says.replace(" Anything else in it is kept and does not change your videos today.", ""), path).not.toMatch(/does not change your videos/);
          if (level === "partly" && SEEN_CARRIED.has(path)) expect(says, path).toBe(SAYS.partlySeen(SEEN_IN_EDITOR_TERMS[path].only));
        }
      }
    }
    // What is said once something is saved: at "saved", that it does not change a video; otherwise what happens and when.
    expect(savedLevelWords("saved", "Saved.").confirmed).toBe(`Saved. ${SAYS.saved}`);
    // For what was seen at "partly", the rest is kept, not given to the editing model; the flag changes nothing at any other level.
    expect(savedLevelWords("partly", "Saved.", true)).toEqual({ confirmed: "Saved. From the next new cut on, a rule sets part of it in SOCIA's editor, depending on the cut, and anything else in it is kept and changes nothing.", notConfirmed: "Saved. Once you confirm your editing style, a rule sets part of it in SOCIA's editor, depending on the cut, and anything else in it is kept and changes nothing." });
    for (const l of ["applied", "guidance", "saved"] as const) expect(savedLevelWords(l, "Saved.", true), l).toEqual(savedLevelWords(l, "Saved."));
    expect(findingLevel("captions.seen", false, RULE_VALUES["captions.seen"].value).onConfirm).toEqual(savedLevelWords("partly", "Saved as your style. It is in your preferences now.", true));
    expect(findingLevel("captions.seen", false, SEEN_NAMES_NONE).onConfirm).toEqual(savedLevelWords("saved", "Saved as your style. It is in your preferences now."));
    expect(savedLevelWords("guidance", "Saved.")).toEqual({ confirmed: "Saved. From the next new cut on, it is given to the editing model as guidance and sets nothing in SOCIA's editor.", notConfirmed: "Saved. Once you confirm your editing style, it is given to the editing model as guidance and sets nothing in SOCIA's editor." });
  });

  it("on a row, the staging lead goes in front where nothing made on the page is used yet, except where the sentence is true either way", () => {
    const g = pathLevel("pacing.rhythm", "stated");
    expect(levelSays(g, { notUsedYet: true })).toBe(`${NOT_USED_YET} when SOCIA makes a new cut this applies to, it is given to the editing model as guidance for the edit. It does not set anything in SOCIA's editor.`);
    expect(levelSays(g)).toBe(g.says);
    expect(levelSays(g, { effect: "It is guidance. TEST" })).toBe("It is guidance. TEST");
    const s = pathLevel("typography.headline", "stated");
    expect(levelSays(s, { notUsedYet: true })).toBe(SAYS.saved);
  });
});
