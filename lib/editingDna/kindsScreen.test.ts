// A brand's style by kind of video on My editing style (slice "kinds", step 2): the levels and sentences of an answer
// for a kind (./supportLevel.ts), the words on its row (./words.ts), the view's kinds (./profileView.ts) and the
// answers found by scope (./answers.ts). Pure. Every record is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { pref, stated, WS_A } from "@/lib/editingKnowledge/testFixtures";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { DECISION_SOURCE, answerFor, answerTo, answers, answersAt, collidesWith } from "./answers";
import { KINDS_OFF, KIND_BRAND_ONLY, cutsNameKinds, kindsOn } from "@/lib/editingKnowledge/kindsFlag";
import { levelScope, preferenceView, profileView } from "./profileView";
import { chooserKinds } from "./cutKinds";
import { SEEN_KIND_NOTES, seenByKind } from "./seenKindFindings";
import { KIND_READ, LEVEL_LABELS, SAYS, findingLevel, pathLevel } from "./supportLevel";
import { freshProgress, type DnaProfile, type DnaVideo, type Measurements } from "./types";
import { KIND_GONE, KIND_LEVEL_ALL, KIND_READ_ONLY, savedWords, sharedKindLevel, sharedKindNotes, kindAnswerSaved, kindDiffersWords, kindsLead, removeAsk, scopeOnly, scopeWords, seenKindLead, stageWords } from "./words";

const NOW = "2026-12-06T15:00:00.000Z";
const profile = (confirmed = false): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: confirmed ? NOW : null, confirmedBy: confirmed ? "TEST" : null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW,
});
let n = 0;
const video = (secs: number, every: number, format: string | null, basis: DnaVideo["formatBasis"] = format ? "customer" : "unknown"): DnaVideo => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => (i + 1) * every);
  n += 1;
  const measurements: Measurements = { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((secs / (cutTimes.length + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? secs };
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, userId: "TEST-owner", workspaceId: WS_A, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: n.toString(16).padStart(64, "0"), permalink: null,
    publishedAt: `2026-11-${String((n % 27) + 1).padStart(2, "0")}T12:00:00.000Z`, label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: {}, metricsAt: NOW, performance: "typical", format, formatBasis: basis, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: [], cost: { seconds: 1, bytes: 1 }, isSynthetic: true, excludedAt: null, excludedBy: null, version: 1,
    createdAt: `2026-11-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`, updatedAt: NOW,
  } as DnaVideo;
};
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const typo = (weight: string) => typographyFrom({ hasText: true, elements: [{ role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight, size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high" }] }, FRAMES);

/** A brand: five "TEST Recipes" videos (slow, regular captions), five "TEST Vlogs" ones (fast, bold), all looked at. */
function brand() {
  const rows = [...[60, 62, 58, 61, 59].map((s) => video(s, 6, "TEST Recipes")), ...[20, 21, 19, 20, 22].map((s) => video(s, 2, "TEST Vlogs", "observed"))];
  const text = new Map(rows.map((r, i) => [r.fingerprint!, typo(i < 5 ? "regular" : "bold")] as const));
  const seen = seenByKind(rows, text, { composition: new Map(), techniques: new Map(), color: new Map() });
  return { rows, seen };
}
const kindPref = (key: string, over: Record<string, unknown> = {}, at: Partial<Preference> = {}) => pref(WS_A, { ...stated, category: "pacing", name: "TEST kind answer", value: { pacing: { rhythm: "slow" } }, formats: [`kind:${key}`], source: DECISION_SOURCE.confirmed, ...over } as never, at);
const cap = (s: string) => s.charAt(0) === s.charAt(0).toUpperCase();

describe("the level of an answer for one kind of video (./supportLevel.ts)", () => {
  const HOLDERS = ["stated", "rejected", "observed", "inferred", "this_project_only"] as const;
  const PATHS = ["pacing.durationSec", "pacing.cutsPerMin", "pacing.rhythm", "captions.background", "captions.placement", "captions.highlight", "captions.style", "captions.seen", "composition.seen", "typography.font", "transitions.preferred", "color.pictureBrightness"];

  it("with no cut naming a kind: saved for every holder and path, a no included, with the one sentence that says no cut names a kind", () => {
    for (const holder of HOLDERS) for (const path of PATHS) {
      expect(pathLevel(path, holder, "kind_unread")).toEqual({ path, level: "saved", label: LEVEL_LABELS.saved, says: SAYS.savedKind });
    }
    expect(SAYS.savedKind).toBe("No cut names a kind of video today, so no cut reads this and it does not change your videos. It is kept in your editing style.");
  });

  it("with cuts naming a kind: the brand-wide level and the kind sentence, but the length is guidance at most, and what was seen is always saved", () => {
    for (const holder of HOLDERS) for (const path of PATHS) {
      const whole = pathLevel(path, holder, false);
      const kind = pathLevel(path, holder, "kind_read");
      if (path === "captions.seen" || path === "composition.seen") expect(kind).toEqual({ path, level: "saved", label: LEVEL_LABELS.saved, says: SAYS.savedKindSeen });
      else if (path === "pacing.durationSec" && (whole.level === "applied" || whole.level === "partly")) expect([kind.level, kind.says.endsWith(KIND_READ)]).toEqual(["guidance", true]);
      else {
        expect(kind.level).toBe(whole.level);
        expect(kind.says).toBe(whole.level === "saved" ? whole.says : `${whole.says}${KIND_READ}`);
      }
    }
    // The length for the whole brand is set by a rule (in part) for a stated value; for one kind it is not.
    expect(["applied", "partly"]).toContain(pathLevel("pacing.durationSec", "stated").level);
    expect(pathLevel("pacing.durationSec", "stated", "kind_read")).toMatchObject({ level: "guidance", says: `${SAYS.guidance}${KIND_READ}` });
    // A kind-scoped "no" is told to avoid only on its own kind's cut, and its sentence says so; never the "in case" of a format.
    expect(pathLevel("captions.background", "rejected", "kind_read").says).toBe(`${SAYS.rejected}${KIND_READ}`);
  });

  it("a kind entry that is not well formed is used by no cut: saved, said so", () => {
    for (const holder of HOLDERS) expect(pathLevel("pacing.rhythm", holder, "kind_never")).toMatchObject({ level: "saved", says: SAYS.savedScoped });
    expect(levelScope({ formats: ["kind:Recipes" as never], platforms: [] }, true)).toBe("kind_never");
    expect(levelScope({ formats: ["kind:recipes" as never], platforms: [] }, false)).toBe("kind_unread");
    expect(levelScope({ formats: ["kind:recipes" as never], platforms: [] }, true)).toBe("kind_read");
    expect(levelScope({ formats: ["restaurant"], platforms: [] }, true)).toBe(true);
    expect(levelScope({ formats: [], platforms: [] }, true)).toBe(false);
  });

  it("a kind's finding says its if for this kind of video, and what is said once saved names it", () => {
    const unread = findingLevel("pacing.cutsPerMin", false, undefined, undefined, "kind_unread");
    expect(unread.says).toBe("If you say this is your style for this kind of video: no cut names a kind of video today, so no cut reads this and it does not change your videos. It is kept in your editing style.");
    expect(unread.onConfirm.notConfirmed).toBe(`Saved as your style for this kind of video. It is in your preferences now. ${SAYS.savedKind}`);
    const read = findingLevel("pacing.rhythm", false, undefined, undefined, "kind_read");
    expect(read.says).toMatch(/^If you say this is your style for this kind of video, once your editing style is confirmed: /);
    expect(findingLevel("captions.seen", true, undefined, undefined, "kind_read").level).toBe("saved");
    // The brand's own finding is as it was.
    expect(findingLevel("pacing.rhythm", false).says).toMatch(/^If you say this is your style, once your editing style is confirmed: /);
  });
});

describe("the setting, read at the moment of use (lib/editingKnowledge/kindsFlag.ts)", () => {
  it("on only for exactly 1; cuts name a kind only where a place passes one and the setting is on", () => {
    expect(["1", " 1 ", "0", "", "true", "yes", undefined].map((v) => kindsOn(v))).toEqual([true, false, false, false, false, false, false]);
    // The brief route passes a kind since step 3 (CUTS_NAME_KINDS.brief), so cuts name one exactly while the setting is on.
    expect(["1", " 1 ", "0", "", "true", undefined].map((v) => cutsNameKinds(v))).toEqual([true, false, false, false, false, false]);
  });
});

describe("answers by scope (./answers.ts)", () => {
  const value = { pacing: { rhythm: "slow" } } as StyleSpec;
  const brandWide = pref(WS_A, { ...stated, category: "pacing", name: "TEST brand answer", value, source: DECISION_SOURCE.confirmed }, { updatedAt: "2026-12-01T00:00:00.000Z" });
  const recipes = kindPref("test recipes", {}, { updatedAt: "2026-12-02T00:00:00.000Z" });
  const vlogs = kindPref("test vlogs", {}, { updatedAt: "2026-12-03T00:00:00.000Z" });
  const all = [brandWide, recipes, vlogs];

  it("the brand's answer is the brand's only, and each kind's is that kind's only", () => {
    expect(answersAt("pacing.rhythm", all)).toEqual([brandWide]);
    expect(answersAt("pacing.rhythm", all, "test recipes")).toEqual([recipes]);
    expect(answerFor("pacing.rhythm", all, "test vlogs")).toBe(vlogs);
    expect(answerFor("pacing.rhythm", all, "test tours")).toBeNull();
    expect([answers(recipes, "pacing.rhythm"), answers(brandWide, "pacing.rhythm", "test recipes"), answers(recipes, "pacing.rhythm", "Test Recipes")]).toEqual([false, false, false]);
    expect(answerTo({ path: "pacing.rhythm", value }, all, undefined, "test recipes")).toEqual({ preferenceId: recipes.id, standing: "stated", matches: true });
    expect(answerTo({ path: "pacing.rhythm", value }, all)).toEqual({ preferenceId: brandWide.id, standing: "stated", matches: true });
  });

  it("what stands in the way is judged with the scope: a brand-wide yes does not refuse a kind's yes; a brand-wide yes refuses a kind's no of the same value; another kind's never meets", () => {
    const fast = { pacing: { rhythm: "fast" } } as StyleSpec;
    expect(collidesWith({ kind: "explicit", value: fast, formats: ["kind:test recipes" as never] }, [brandWide])).toBeNull();
    expect(collidesWith({ kind: "rejected", value, formats: ["kind:test recipes" as never] }, [brandWide])).toBe(brandWide);
    expect(collidesWith({ kind: "explicit", value: fast, formats: ["kind:test recipes" as never] }, [vlogs])).toBeNull();
    expect(collidesWith({ kind: "rejected", value, formats: ["kind:test recipes" as never] }, [vlogs])).toBeNull();
    expect(collidesWith({ kind: "explicit", value: fast, formats: ["kind:test recipes" as never] }, [recipes])).toBe(recipes);
  });
});

describe("a brand's kinds on the screen (./profileView.ts)", () => {
  it("each kind has its key, whether it can be answered, its findings from what a look saw with what differs, and nothing by kind is answered by the brand's answer", () => {
    const { rows, seen } = brand();
    const off = profileView(profile(), rows, [], [], [], seen.all, false, { seenKinds: seen.kinds });
    expect(off.patterns.kinds.map((k) => [k.kind, k.key, k.canAnswer])).toEqual([["TEST Recipes", "test recipes", false], ["TEST Vlogs", "test vlogs", false]]);
    const recipes = off.patterns.kinds[0];
    expect(recipes.seen!.looked).toEqual({ text: 5, visual: 0 });
    const caption = recipes.seen!.findings.find((f) => f.path === "captions.seen")!;
    // Five regular, five bold: the brand as a whole has no usual weight, so the kind's regular differs from nothing.
    expect(caption.differs).toEqual([]);
    expect(caption.level).toMatchObject({ level: "saved", says: `If you say this is your style for this kind of video: ${SAYS.savedKind.charAt(0).toLowerCase()}${SAYS.savedKind.slice(1)}` });
    expect(caption.beside).toEqual([]);
    for (const p of recipes.patterns) expect([p.effect, p.kept, p.found, p.beside]).toEqual(["", null, null, []]);
    const on = profileView(profile(), rows, [], [], [], seen.all, false, { seenKinds: seen.kinds, kindAnswers: true });
    expect(on.patterns.kinds.every((k) => k.canAnswer)).toBe(true);
    // A brand-wide answer is not the kind's, and the kind's is not the brand's.
    const brandAnswer = pref(WS_A, { ...stated, category: "pacing", name: "TEST brand", value: { pacing: { durationSec: on.patterns.all.find((p) => p.path === "pacing.durationSec")?.value?.pacing?.durationSec ?? { min: 1, max: 2 } } } as never, source: DECISION_SOURCE.confirmed });
    const recipesLength = recipes.patterns.find((p) => p.path === "pacing.durationSec")!;
    const kindAnswer = kindPref("test recipes", { value: recipesLength.value });
    const v = profileView(profile(), rows, [brandAnswer, kindAnswer], [], [], seen.all, false, { seenKinds: seen.kinds, kindAnswers: true });
    expect(v.patterns.kinds[0].patterns.find((p) => p.path === "pacing.durationSec")!.answer).toEqual({ preferenceId: kindAnswer.id, standing: "stated", matches: true });
    expect(v.patterns.kinds[1].patterns.find((p) => p.path === "pacing.durationSec")!.answer).toBeNull();
    expect(v.patterns.all.find((p) => p.path === "pacing.durationSec")!.answer?.preferenceId).toBe(brandAnswer.id);
    // Without a reading of what was seen, no kind shows any.
    expect(profileView(profile(), rows, [], [], [], null, false, { seenKinds: seen.kinds }).patterns.kinds.every((k) => k.seen === null)).toBe(true);
  });

  it("a preference for a kind: named by its shown name; where no video has that kind now it says it is kept until removed; its numbers are changed only while answers for a kind are on", () => {
    const { rows } = brand();
    const range = kindPref("test recipes", { value: { pacing: { durationSec: { min: 50, max: 70 } } } });
    const gone = kindPref("test tours", {});
    const v = profileView(profile(), rows, [range, gone], [], [], null, false, { kindAnswers: false });
    const [a, b] = [v.preferences.find((p) => p.id === range.id)!, v.preferences.find((p) => p.id === gone.id)!];
    expect([a.kind, b.kind]).toEqual([{ key: "test recipes", name: "TEST Recipes", known: true }, { key: "test tours", name: "test tours", known: false }]);
    expect(scopeWords(a)).toBe('Only for your videos of the kind "TEST Recipes".');
    expect(scopeWords(b)).toBe(`Only for your videos of the kind "test tours". ${KIND_GONE}`);
    expect(KIND_GONE).toBe("No video in this profile has that kind now. It is kept until you remove it.");
    expect(a.range).toBeNull();
    expect(profileView(profile(), rows, [range], [], [], null, false, { kindAnswers: true }).preferences[0].range).toMatchObject({ path: "pacing.durationSec", min: 50, max: 70 });
    // Its level is the kind's, never the brand's ("applied" for a stated length), and no range sentence of the brand's is given.
    expect(a.level).toMatchObject({ level: "saved", says: SAYS.savedKind });
    expect(a.effect).toBeNull();
    // A route's answer (no rows read) names it by its key and does not say whether a video has it.
    expect(preferenceView(range).kind).toEqual({ key: "test recipes", name: "test recipes", known: null });
    // A rejection for a kind is never said to be avoided "in case" (that is a fixed format's).
    const no = kindPref("test recipes", { kind: "rejected", source: DECISION_SOURCE.rejected });
    expect(scopeWords(profileView(profile(), rows, [no]).preferences[0])).toBe('Only for your videos of the kind "TEST Recipes".');
    expect(scopeOnly(no, new Map([["test recipes", "TEST Recipes"]]))).toBe('only for your videos of the kind "TEST Recipes"');
    // Made here and not confirmed: no staging line promises a use on confirmation that no cut makes, a "no" included;
    // and removing it does not say it stops being read.
    for (const x of [range, no]) {
      const row = profileView(profile(), rows, [x]).preferences[0];
      expect(stageWords({ ...row, stage: "held" })).toBe("");
      expect(removeAsk({ ...row, stage: "held" }, true).body).toBe("It is taken out of your editing style. Its history is kept.");
    }
    // Once cuts can name a kind, a "no" at a place the editing model is told to avoid keeps its line.
    const read = profileView(profile(), rows, [no], [], [], null, false, { cutsNameKinds: true }).preferences[0];
    expect(stageWords({ ...read, stage: "held" })).toBe("Not used until you confirm your editing style.");
  });

  it("review: a preference for a kind no video has now is read by no cut even where cuts name kinds, and no line says it is in use", () => {
    const { rows } = brand();
    const goneRange = kindPref("test tours", { value: { pacing: { cutsPerMin: { min: 20, max: 30 } } } });
    const hereRange = kindPref("test recipes", { value: { pacing: { cutsPerMin: { min: 20, max: 30 } } } });
    // The chooser offers only a kind a video has, so no cut can name the other.
    expect(chooserKinds([goneRange, hereRange], [], rows).map((k) => k.key)).toEqual(["test recipes"]);
    for (const confirmed of [true, false]) {
      const v = profileView(profile(confirmed), rows, [goneRange, hereRange], [], [], null, false, { kindAnswers: true, cutsNameKinds: true });
      const [gone, here] = [v.preferences.find((p) => p.id === goneRange.id)!, v.preferences.find((p) => p.id === hereRange.id)!];
      expect([gone.read, gone.kind?.known, here.read, here.kind?.known]).toEqual([false, false, true, true]);
      // Its level is the one for a preference no cut reads, and does not say no cut names a kind at all (some do).
      expect(gone.level).toMatchObject({ level: "saved", says: SAYS.savedScoped });
      expect(gone.level!.says).not.toBe(SAYS.savedKind);
      expect(here.level!.level).not.toBe("saved");
      expect(scopeWords(gone)).toBe(`Only for your videos of the kind "test tours". ${KIND_GONE}`);
      // Removing it, or changing its numbers, says nothing about a cut reading or using it.
      for (const said of [removeAsk(gone, confirmed).body, removeAsk({ ...gone, stage: "held" }, confirmed).body, savedWords("range", gone, confirmed), savedWords("range", gone, confirmed, true), savedWords("remove", gone, confirmed), savedWords("back", gone, confirmed)]) {
        expect(said, said).not.toMatch(/is used|no longer read|no longer used|stays in use|used again|from the next cut/);
      }
      expect(removeAsk(here, true).body).not.toBe(removeAsk(gone, true).body);
    }
    // The same for a preference of theirs in the way of an answer: a gone kind's is not said to be read.
    const v = profileView(profile(true), rows, [goneRange], [], [], null, false, { kindAnswers: true, cutsNameKinds: true });
    expect(v.preferences[0].read).toBe(false);
  });
});

describe("the level said once above the kinds (./words.ts sharedKindLevel)", () => {
  it("is the one level every answer for a kind has while no cut names a kind, and is not said where none can be answered", () => {
    const { rows, seen } = brand();
    const off = profileView(profile(), rows, [], [], [], seen.all, false, { seenKinds: seen.kinds });
    expect(sharedKindLevel(off.patterns.kinds)).toBeNull();
    const on = profileView(profile(), rows, [], [], [], seen.all, false, { seenKinds: seen.kinds, kindAnswers: true });
    const said = sharedKindLevel(on.patterns.kinds)!;
    expect(said).toEqual({ label: LEVEL_LABELS.saved, says: `If you say this is your style for this kind of video: ${SAYS.savedKind.charAt(0).toLowerCase()}${SAYS.savedKind.slice(1)}` });
    // It is every answerable finding's own level, word for word: nothing is said of a finding that its row would not have said.
    const each = on.patterns.kinds.flatMap((k) => [...k.patterns, ...(k.seen?.findings ?? [])]).filter((f) => f.usual);
    expect(each.length).toBeGreaterThan(2);
    for (const f of each) expect([f.level.label, f.level.says]).toEqual([said.label, said.says]);
  });
  it("is not said where two answers differ (cuts naming a kind), nor of a single finding, nor of a finding with no usual value", () => {
    const { rows, seen } = brand();
    const read = profileView(profile(), rows, [], [], [], seen.all, false, { seenKinds: seen.kinds, kindAnswers: true, cutsNameKinds: true });
    const levels = new Set(read.patterns.kinds.flatMap((k) => [...k.patterns, ...(k.seen?.findings ?? [])]).filter((f) => f.usual).map((f) => f.level.says));
    expect(levels.size).toBeGreaterThan(1);
    expect(sharedKindLevel(read.patterns.kinds)).toBeNull();
    const a = { usual: true, level: { label: "A", says: "One." } };
    const kind = (findings: { usual: unknown; level: { label: string; says: string } }[], canAnswer = true) => ({ canAnswer, patterns: findings, seen: null });
    expect(sharedKindLevel([kind([a])])).toBeNull();
    expect(sharedKindLevel([kind([a]), kind([a])])).toEqual({ label: "A", says: "One." });
    expect(sharedKindLevel([kind([a]), kind([{ ...a, level: { label: "A", says: "Two." } }])])).toBeNull();
    // A finding with no usual value shows no level and is not counted; a kind that cannot be answered is not either.
    expect(sharedKindLevel([kind([a, { usual: null, level: { label: "B", says: "Other." } }]), kind([a])])).toEqual({ label: "A", says: "One." });
    expect(sharedKindLevel([kind([a, a], false), kind([a])])).toBeNull();
  });
  it("the lead promises a level on each finding only where each says its own, and a note every kind carries is said once", () => {
    expect(kindsLead(true)).toMatch(/Each says what SOCIA's editor does with it\.$/);
    expect(kindsLead(true, true)).toMatch(/kept beside your answer for the brand as a whole\.$/);
    expect(kindsLead(false, true)).toBe(kindsLead(false));
    expect(sharedKindNotes([{ notes: ["A.", "B."] }, { notes: ["B.", "C."] }])).toEqual(["B."]);
    // One kind alone keeps its notes: there is nothing to say twice.
    expect(sharedKindNotes([{ notes: ["A."] }])).toEqual([]);
    expect(sharedKindNotes([])).toEqual([]);
  });
});

describe("the sentences a person reads", () => {
  it("are whole, in sentence case, with no dash and nothing unfilled", () => {
    const all = [
      KINDS_OFF, KIND_BRAND_ONLY, KIND_GONE, KIND_LEVEL_ALL, KIND_READ_ONLY, KIND_READ.trim(), SAYS.savedKind, SAYS.savedKindSeen, kindDiffersWords("cuts a minute, loudness"), kindsLead(true), kindsLead(false), kindsLead(true, true), kindsLead(false, true),
      seenKindLead({ text: 3, visual: 0 }), seenKindLead({ text: 1, visual: 4 }), seenKindLead({ text: 0, visual: 1 }),
      kindAnswerSaved("confirm", { level: "saved", says: SAYS.savedKind }, false), kindAnswerSaved("reject", { level: "guidance", says: SAYS.guidance }, false), kindAnswerSaved("confirm", null, true, true),
      scopeWords({ formats: ["kind:x"], kind: { key: "x", name: "X", known: false } }),
      SEEN_KIND_NOTES.tooFew, SEEN_KIND_NOTES.suggested, SEEN_KIND_NOTES.mixed(1, 3), SEEN_KIND_NOTES.mixed(2, 3), SEEN_KIND_NOTES.mixed(1, 2),
    ];
    for (const s of all) {
      // A count may begin a sentence, as the measured patterns' notes do (./kindPatterns.ts KIND_NOTES.mixed).
      expect(s, s).toMatch(/^[A-Z0-9"].*[.]$/s);
      expect(s, s).not.toMatch(/—|–|undefined|null|NaN|\bkind:\S/);
      expect(cap(s)).toBe(true);
    }
    expect(KINDS_OFF).toBe("Answers for one kind of video are not switched on yet. Nothing was changed.");
    expect(kindDiffersWords("loudness")).toBe("Differs from the brand as a whole in: loudness.");
    expect(seenKindLead({ text: 1, visual: 1 })).toBe("Seen in this kind: what a model said it saw in still frames of this kind's videos (1 video for the text on screen, 1 video for the picture), counted the same way as for the brand as a whole.");
    // What is said after a guidance answer for a kind waits for the confirmation, as every other answer does.
    expect(kindAnswerSaved("confirm", { level: "guidance", says: SAYS.guidance }, false)).toMatch(/^Saved as your style for this kind of video\. It is in your preferences now\. Not used yet: /);
  });
});
