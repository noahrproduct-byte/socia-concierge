// What a person is shown of the findings from what a look saw (./profileView.ts SeenView, ./words.ts), and the
// words of the slice (B3/C3). Pure; no model call. Every preference and pattern is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { pref, stated, WS_A, deps } from "@/lib/editingKnowledge/testFixtures";
import { CAPABILITIES } from "@/lib/editingKnowledge/capabilities";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { SEEN_LEAVES, type StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE, collidesWith } from "./answers";
import { CONFLICT_NOTES, DECISION_NOTES, SEEN_EVIDENCE_SOURCE } from "./decisions";
import { PATTERN_NOTES } from "./patterns";
import { MEASURED_ONLY, preferenceView, profileView } from "./profileView";
import { SEEN_NAMES, seenFindingsFrom, type SeenFindings } from "./seenFindings";
import { findingLevel, pathLevel, savedLevelWords, SAYS } from "./supportLevel";
import { SEEN_IN_EDITOR_TERMS, leaves } from "@/lib/editingKnowledge/conflicts";
import { TEXT_NOTES, TEXT_PROPERTIES, valueWords, type TextPattern } from "./textPatterns";
import { COLOR_PROPERTIES, COMPOSITION_PROPERTIES, TECHNIQUES_PROPERTIES, VISUAL_NOTES, visualValueWords, type VisualPattern } from "./visualPatterns";
import { ALIGNS, FONT_CATEGORIES, FONT_WIDTHS, GROUPINGS, HIGHLIGHTS, LETTER_CASES, LINE_SPACINGS, OUTLINES, POSITIONS, SHADOWS, SIZES, TEXT_BACKGROUNDS, WEIGHTS } from "@/lib/videoObservations/vocab";
import { ANGLES, BACKGROUNDS, CONTRASTS, EFFECTS, FRAMINGS, GRADES, LAYOUTS, LIGHTS, PEOPLE, PLACES, STRENGTHS, SUBJECTS, TEMPERATURES } from "@/lib/videoObservations/visual";
import { CONFIDENCE_WORDS, SEEN_CONFIDENCE_WORDS, besideSeenWords, leafName, removeAsk, seenAwaitsAnswer, seenLead, stageWords, styleWords } from "./words";
import { freshProgress, type DnaProfile, type DnaVideo, type Measurements } from "./types";

const NOW = "2026-12-06T15:00:00.000Z";
const NINE = Object.keys(SEEN_LEAVES);
let n = 0;
const profile = (over: Partial<DnaProfile> = {}): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: null, confirmedBy: null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW, ...over,
});
const video = (secs: number, every: number, over: Partial<DnaVideo> = {}): DnaVideo => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => (i + 1) * every);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const measurements: Measurements = { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((secs / (cutTimes.length + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? secs };
  return {
    id, userId: "TEST-owner", workspaceId: WS_A, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: `TESTFP${String(n).padStart(58, "0")}`, permalink: null,
    publishedAt: new Date(Date.UTC(2026, 9, 1) + n * 86_400_000).toISOString(), label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: {}, metricsAt: NOW, performance: "typical", format: null, formatBasis: "unknown", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: [], cost: { seconds: 1, bytes: 1 }, isSynthetic: true,
    excludedAt: null, excludedBy: null, version: 1, createdAt: NOW, updatedAt: NOW, ...over,
  } as DnaVideo;
};
const tp = (property: string, value: string | null, role = "caption"): TextPattern => ({
  role: role as TextPattern["role"], property, what: `TEST ${property}`, status: "observed", usual: value != null, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});
const vp = (kind: VisualPattern["kind"], property: string, value: string | null): VisualPattern => ({
  kind, property, what: `TEST ${property}`, status: "observed", usual: value != null, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});
const SEEN_SOME: SeenFindings = seenFindingsFrom(
  { looked: 5, withText: 5, roles: [], patterns: [tp("weight", "bold"), tp("color", "#ffffff"), tp("weight", null, "label")], notes: ["TEST text note", TEXT_NOTES.basis] },
  { looked: 4, kinds: [], patterns: [vp("composition", "framing", "close_up")], notes: [VISUAL_NOTES.basis] },
);
const CAPTIONS_VALUE = SEEN_SOME.findings.find((f) => f.of === "caption")!.value!;
const ROWS = () => [...[20, 21, 19, 20, 22].map((s) => video(s, 2, { format: "TEST talking", formatBasis: "observed" })), ...[60, 62, 58].map((s) => video(s, 6, { format: "TEST food", formatBasis: "customer" }))];
/** A preference of the brand's; its value is set after the input is checked, so any place can be held. */
const own = (over: Partial<Preference> & { value: StyleSpec }) => pref(WS_A, { ...stated, category: "pacing", name: "TEST mine", value: { pacing: { rhythm: "slow" } } }, { category: Object.keys(over.value)[0] as never, ...over }) as Preference;

describe("the view: shown only where something was looked at", () => {
  it("without the sixth argument, or with findings from zero looked videos, seen is null and the notes are unchanged", () => {
    const rows = ROWS();
    const base = profileView(profile(), rows, []);
    expect(base.seen).toBeNull();
    expect(base.patterns.notes).toContain(PATTERN_NOTES.onlyPace);
    const none = seenFindingsFrom({ looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.noneLooked] });
    expect(profileView(profile(), rows, [], [], [], none)).toEqual(base);
    expect(profileView(profile(), rows, [], [], [], null)).toEqual(base);
  });

  it("looked at, but nothing counted: the notes are shown, the measured notes are left as they are", () => {
    const empty = seenFindingsFrom({ looked: 2, withText: 2, roles: [], patterns: [], notes: ["TEST too few"] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.noneLooked] });
    const v = profileView(profile(), ROWS(), [], [], [], empty);
    expect(v.seen).toEqual({ findings: [], notes: ["TEST too few", VISUAL_NOTES.noneLooked], looked: { text: 2, visual: 0 } });
    expect(v.patterns.notes).toContain(PATTERN_NOTES.onlyPace);
    expect(v.patterns.kinds.flatMap((k) => k.notes)).not.toContain(MEASURED_ONLY);
  });

  it("with findings, onlyPace is replaced by MEASURED_ONLY in the brand's notes and in each kind's; nothing else changes", () => {
    const rows = ROWS();
    const base = profileView(profile(), rows, []);
    const v = profileView(profile(), rows, [], [], [], SEEN_SOME);
    const swap = (ns: string[]) => ns.map((x) => (x === PATTERN_NOTES.onlyPace ? MEASURED_ONLY : x));
    expect(base.patterns.kinds.some((k) => k.notes.includes(PATTERN_NOTES.onlyPace))).toBe(true);
    expect(v.patterns.notes).toEqual(swap(base.patterns.notes));
    expect(v.patterns.kinds.map((k) => k.notes)).toEqual(base.patterns.kinds.map((k) => swap(k.notes)));
    expect(JSON.stringify(v.patterns)).not.toContain(PATTERN_NOTES.onlyPace);
    expect({ ...v, seen: null, patterns: null }).toEqual({ ...base, seen: null, patterns: null });
    expect(v.seen!.looked).toEqual({ text: 5, visual: 4 });
    expect(v.seen!.notes).toEqual(SEEN_SOME.notes);
    expect(v.seen!.findings.map((f) => [f.path, f.usual, f.answer, f.own, f.beside, f.level.level])).toEqual([
      ["captions.seen", true, null, null, [], "saved"], ["typography.labelSeen", false, null, null, [], "saved"], ["composition.seen", true, null, null, [], "saved"],
    ]);
    expect(MEASURED_ONLY).not.toMatch(/Typography|captions|—|–/);
  });
});

describe("the view: answers, what stands in the way, what is beside", () => {
  const view = (prefs: Preference[], confirmed = false) => profileView(profile(confirmed ? { confirmedAt: NOW, confirmedBy: "TEST" } : {}), [], prefs, [], [], SEEN_SOME).seen!.findings.find((f) => f.path === "captions.seen")!;

  it("an answer shows as answered and matching; after the finding's value changes it no longer matches", () => {
    const yes = own({ source: DECISION_SOURCE.confirmed, value: CAPTIONS_VALUE, name: SEEN_NAMES.caption });
    expect(view([yes]).answer).toEqual({ preferenceId: yes.id, standing: "stated", matches: true });
    const older = own({ source: DECISION_SOURCE.confirmed, value: { captions: { seen: { weight: "regular" } } } });
    expect(view([older]).answer).toEqual({ preferenceId: older.id, standing: "stated", matches: false });
    expect(seenAwaitsAnswer(view([yes]))).toBe(false);
    expect(seenAwaitsAnswer(view([older]))).toBe(true);
  });

  it("the customer's own preference at the same place blocks the answers by the same test decisions use", () => {
    const cases: [string, Preference, boolean, boolean, boolean][] = [
      ["another value, stated", own({ source: "TEST customer instruction", value: { captions: { seen: { weight: "light" } } } }), true, false, false],
      ["the same value, stated", own({ source: "TEST customer instruction", value: CAPTIONS_VALUE }), true, true, true],
      ["the same value, rejected", own({ source: "TEST customer instruction", kind: "rejected", value: CAPTIONS_VALUE }), true, true, false],
      ["part of the value, rejected", own({ source: "TEST customer instruction", kind: "rejected", value: { captions: { seen: { weight: "bold" } } } }), true, false, false],
    ];
    for (const [what, p, yes, no, agrees] of cases) {
      const f = view([p]);
      expect([what, f.own]).toEqual([what, { name: p.name, blocksYes: yes, blocksNo: no, standing: p.kind === "rejected" ? "rejected" : "stated", agrees }]);
      // decidePatternHeld: collidesWith(the answer, the brand's own that are not an answer to this place).
      expect([what, Boolean(collidesWith({ kind: "explicit", value: CAPTIONS_VALUE }, [p])), Boolean(collidesWith({ kind: "rejected", value: CAPTIONS_VALUE }, [p]))]).toEqual([what, yes, no]);
      expect([what, seenAwaitsAnswer(f)]).toEqual([what, !(yes && no) && !agrees]);
    }
    // One project's, a temporary one, one at another place, and an earlier answer: none stands in the way.
    for (const p of [own({ source: "TEST x", value: CAPTIONS_VALUE, projectId: "TEST-project" }), own({ source: "TEST x", kind: "temporary", value: CAPTIONS_VALUE }), own({ source: "TEST x", value: { captions: { style: "subtitle" } } }), own({ source: DECISION_SOURCE.rejected, kind: "rejected", value: CAPTIONS_VALUE })]) expect(view([p]).own, p.name).toBeNull();
  });

  it("beside names stored preferences at the registry's beside places, never a rejection or one project's instruction", () => {
    const at = (value: StyleSpec, over: Partial<Preference> = {}) => own({ source: "TEST customer instruction", value, name: `TEST ${JSON.stringify(value)}`, ...over });
    const style = at({ captions: { style: "subtitle" } });
    const font = at({ captions: { font: "inter" } as never });
    const noticed = at({ captions: { case: "upper" } }, { kind: "observed" });
    const rejected = at({ captions: { placement: { slot: "top" } } }, { kind: "rejected" });
    const project = at({ captions: { style: "minimal" } as never }, { projectId: "TEST-project" });
    const temp = at({ captions: { style: "minimal" } as never }, { kind: "temporary" });
    const elsewhere = at({ typography: { headline: { italic: true } } as never });
    const removed = at({ captions: { style: "minimal" } as never }, { status: "removed" } as never);
    expect(view([style, font, noticed, rejected, project, temp, elsewhere, removed]).beside).toEqual([style.name, font.name, noticed.name]);
    for (const [path, { beside }] of Object.entries(SEEN_LEAVES)) {
      for (const b of beside) {
        const [s, l] = b.split(".");
        const p = { ...at({ pacing: { rhythm: "slow" } }), value: { [s]: { [l]: "TEST" } } as StyleSpec };
        const seen = seenFindingsFrom({ looked: 1, withText: 1, roles: [], patterns: [], notes: [] }, { looked: 1, kinds: [], patterns: [], notes: [] });
        expect(seen.findings).toEqual([]);
        // Through the view's own reader for each place (answers.ts besideSeen).
        expect([path, b, profileView(null, [], [p], [], [], SEEN_SOME).seen!.findings.filter((f) => f.path === path).every((f) => f.beside.includes(p.name))]).toEqual([path, b, true]);
      }
    }
  });
});

describe("the words", () => {
  it("leafName and styleWords know the nine (SEEN_PATHS) and no other place", () => {
    for (const path of NINE) expect(leafName(path), path).toMatch(/as seen in this brand's videos$/);
    const all = { captions: { seen: { font: { category: "sans", width: "wide", name: "Playfair Display" }, weight: "bold", letterCase: "upper", color: "#abcdef", align: "center", position: "lower_middle", highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", outline: "thick", outlineColor: "#000000", background: "per_line", backgroundColor: "#112233", lineSpacing: "tight", shadow: "soft", size: "very_large" } } };
    const [line] = styleWords(all as never);
    expect(line).toMatchObject({ path: "captions.seen", section: "Captions", label: "As seen in this brand's videos" });
    expect(line.words).not.toMatch(/[a-z][A-Z]|_|—|–|#[0-9a-f]*[a-f][0-9a-f]*\b/);
    for (const hex of ["#ABCDEF", "#FFD400", "#000000", "#112233"]) expect(line.words).toContain(`${hex} or close to it`);
    expect(line.words).toContain("alignment: centre");
    expect(line.words).toContain("what makes key words stand out: a colour");
    expect(line.words).toContain("amount of text on screen at once: two or three words");
    const t = styleWords({ composition: { treatmentSeen: { layout: "picture_in_picture", background: "solid_color", graphics: ["progress_bar", "logo_or_watermark"] }, seen: { subjectPlace: "center", framing: "extreme_close_up" } }, color: { seen: { mainColor: "#c0ffee", grade: "warm_film" } } } as never);
    expect(t.map((l) => [l.path, l.label])).toEqual([["composition.treatmentSeen", "As seen in this brand's videos"], ["composition.seen", "As seen in this brand's videos"], ["color.seen", "As seen in this brand's videos"]]);
    // Editing techniques are kept beside the framing and are not framing: their row is not headed "Framing".
    expect(t.map((l) => l.section)).toEqual(["Editing techniques", "Framing", "Colour"]);
    for (const l of t) expect(l.words, l.path).not.toMatch(/[a-z][A-Z]|_|\bcolor\b|\bcenter\b/);
    expect(t[0].words).toContain("what is behind the subject: a solid colour");
    expect(t[0].words).toContain("graphics seen: a progress bar and a logo or watermark");
    expect(t[2].words).toContain("main colour: #C0FFEE or close to it");
    // A place that is not one of the nine is said the old way, even with an object value.
    expect(styleWords({ captions: { placement: { slot: "top" } } } as never)[0].words).not.toContain("position");
  });

  it("a kept value is said on its row in the words the finding's own row uses, for every part and every value a look can give", () => {
    const said = (path: string, inner: Record<string, unknown>) => { const [section, leaf] = path.split("."); return styleWords({ [section]: { [leaf]: inner } } as never)[0].words; };
    const name = (what: string) => what.replace(/^the /, "");
    const VALUES: Record<string, readonly string[]> = {
      "font.category": FONT_CATEGORIES, "font.width": FONT_WIDTHS, weight: WEIGHTS, size: SIZES, letterCase: LETTER_CASES, align: ALIGNS, position: POSITIONS, lineSpacing: LINE_SPACINGS,
      shadow: SHADOWS, outline: OUTLINES, background: TEXT_BACKGROUNDS, highlight: HIGHLIGHTS, grouping: GROUPINGS,
    };
    let checked = 0;
    for (const p of TEXT_PROPERTIES) {
      const values = p.color ? ["#a1b2c3"] : p.key === "font.name" ? ["Anton"] : VALUES[p.key];
      expect(values, p.key).toBeTruthy();
      for (const v of values) {
        const inner = p.key.startsWith("font.") ? { font: { [p.key.slice(5)]: v } } : { [p.key]: v };
        // A colour on a saved row is never stated as the one colour seen: it can stand for a group of near colours.
        const want = p.key === "font.name" ? v : p.color ? `${valueWords(v, p)} or close to it` : valueWords(v, p);
        for (const path of p.roles ? ["captions.seen"] : ["captions.seen", "typography.headlineSeen", "typography.endCardSeen"]) { expect(said(path, inner), `${path} ${p.key} ${v}`).toBe(`${name(p.what)}: ${want}`); checked++; }
      }
    }
    const PICTURE: [string, readonly { key: string; what: string; words?: Readonly<Record<string, string>>; sighting?: boolean; color?: boolean }[], Record<string, readonly string[]>][] = [
      ["composition.seen", COMPOSITION_PROPERTIES, { framing: FRAMINGS, subject: SUBJECTS, angle: ANGLES, subjectPlace: PLACES, people: PEOPLE }],
      ["composition.treatmentSeen", TECHNIQUES_PROPERTIES, { layout: LAYOUTS, background: BACKGROUNDS, effect: EFFECTS }],
      ["color.seen", COLOR_PROPERTIES, { temperature: TEMPERATURES, saturation: STRENGTHS, contrast: CONTRASTS, brightness: LIGHTS, grade: GRADES }],
    ];
    for (const [path, props, values] of PICTURE) for (const p of props) {
      if (p.sighting) {
        // A graphic is listed by its own name, the one its part of the finding has.
        expect(said(path, { graphics: [p.key.slice("graphics.".length)] }), p.key).toBe(`graphics seen: ${p.what}`);
        checked++;
        continue;
      }
      const key = p.key === "palette.main" ? "mainColor" : p.key;
      for (const v of p.color ? ["#a1b2c3"] : values[p.key]) { expect(said(path, { [key]: v }), `${path} ${p.key} ${v}`).toBe(`${name(p.what)}: ${visualValueWords(v, p)}${p.color ? " or close to it" : ""}`); checked++; }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it("a typeface's name is a name: its capitals are kept", () => {
    expect(styleWords({ captions: { seen: { font: { name: "Playfair Display" } } } } as never)[0].words).toContain("Playfair Display");
  });

  it("seenLead: the videos looked at for the text and for the picture are given apart whenever both were, even when the numbers are equal", () => {
    const tail = "Each part gives how many of the videos counted for it agree. A part can be in your answer only where at least three in five do, and one that too few videos share with the rest of the answer is left out. An answer is saved in your editing style. SOCIA's editor can act on little of this yet: at most the caption box, where captions sit, and whether and in what colour key words are highlighted. Anything else does not change your videos today.";
    expect(seenLead({ text: 1, visual: 1 })).toBe(`What a model said it saw in still frames of this brand's own videos (1 video for the text on screen, 1 video for the picture). ${tail}`);
    expect(seenLead({ text: 4, visual: 4 })).toBe(`What a model said it saw in still frames of this brand's own videos (4 videos for the text on screen, 4 videos for the picture). ${tail}`);
    expect(seenLead({ text: 1, visual: 3 })).toBe(`What a model said it saw in still frames of this brand's own videos (1 video for the text on screen, 3 videos for the picture). ${tail}`);
  });

  it("seenLead with nothing looked at for one side gives the other side's number and never \"0 videos\"", () => {
    expect(seenLead({ text: 3, visual: 0 })).toContain("still frames of 3 videos of this brand's own.");
    expect(seenLead({ text: 0, visual: 1 })).toContain("still frames of 1 video of this brand's own.");
    expect(seenLead({ text: 0, visual: 2 })).not.toMatch(/\b0 videos\b/);
    expect(seenLead({ text: 3, visual: 0 })).not.toMatch(/\b0 videos\b/);
  });

  it("the row's label for the lowest word says few videos, never that the videos do not agree", () => {
    expect(SEEN_CONFIDENCE_WORDS).toEqual({ high: "Consistent", medium: "Fairly consistent", low: "Few videos" });
    // The measured patterns' lowest word also covers videos that do not agree, and keeps its own label.
    expect(CONFIDENCE_WORDS.low).toBe("Not consistent");
  });

  it("removing an answer that is only about what was seen is not said to stop a cut reading it: no cut ever did", () => {
    const answer = preferenceView(own({ source: DECISION_SOURCE.confirmed, value: CAPTIONS_VALUE }));
    const row = { ...answer, stage: "used" as const };
    expect(removeAsk(row, true).body).toBe("It is taken out of your editing style. Its history is kept.");
    expect(removeAsk(row, false).body).toBe("It is taken out of your editing style. Its history is kept.");
    // An answer to a measured finding, made here, on a confirmed profile: a cut does read it, and the dialog says it stops.
    const measured = preferenceView(own({ source: DECISION_SOURCE.confirmed, category: "pacing", value: { pacing: { durationSec: { min: 20, max: 30 } } } as StyleSpec }));
    expect(removeAsk({ ...measured, stage: "used" as const }, true).body).toBe("It is no longer read when SOCIA makes a new cut for this brand. Its history is kept.");
  });

  it("seenLead with no finding speaks of no part and no answer", () => {
    expect(seenLead({ text: 3, visual: 0 }, 0)).toBe("What a model said it saw in still frames of 3 videos of this brand's own. Nothing in them could be counted across videos; the reasons are below.");
    expect(seenLead({ text: 2, visual: 2 }, 0)).not.toMatch(/part|answer/);
    expect(seenLead({ text: 2, visual: 2 }, 3)).toMatch(/Each part/);
  });

  it("besideSeenWords: one and several names, answered or not, and nothing where the yes is blocked and not answered", () => {
    expect(besideSeenWords([])).toBe("");
    expect(besideSeenWords(["A"], false, true)).toBe("");
    expect(besideSeenWords(["A"])).toBe(`This brand also has a preference about the same thing, said another way: "A". SOCIA does not check whether what was seen agrees with it. If you say this is your style, both are kept as they are.`);
    expect(besideSeenWords(["A", "B", "C"])).toBe(`This brand also has preferences about the same thing, said another way: "A", "B" and "C". SOCIA does not check whether what was seen agrees with them. If you say this is your style, all are kept as they are.`);
    expect(besideSeenWords(["A"], true)).toBe(`This brand also has a preference about the same thing, said another way: "A". SOCIA does not check whether what was seen agrees with it. Both are kept as they are.`);
    expect(besideSeenWords(["A", "B"], true, true)).toBe(`This brand also has preferences about the same thing, said another way: "A" and "B". SOCIA does not check whether what was seen agrees with them. All are kept as they are.`);
  });

  it("findingLevel at saved: the same \"if\" confirmed or not, and nothing about confirming", () => {
    for (const path of NINE) {
      for (const confirmed of [false, true]) {
        // captions.seen with the value it is shown with: one whose words name no editor choice (D2: one that names one is partly, below).
        const f = findingLevel(path, confirmed, path === "captions.seen" ? CAPTIONS_VALUE : undefined);
        expect(f.level).toBe("saved");
        expect(f.says, path).toBe(`If you say this is your style: ${SAYS.saved}`);
        expect(f.says).not.toMatch(/once your editing style is confirmed/);
      }
    }
    // Every other level still waits for a confirmation.
    expect(findingLevel("pacing.cutsPerMin").says).toMatch(/^If you say this is your style, once your editing style is confirmed: /);
  });

  it("stageWords: \"\" only for one made here, replacing nothing, whose whole is saved and not mixed, and that is something wanted or is only about what was seen; the held line everywhere else", () => {
    const held = { name: "TEST", stage: "held" as const, setAside: null, replaces: null };
    const HELD = "Not used until you confirm your editing style.";
    // Something the customer wants, at a place the editor cannot do: confirming changes nothing for it.
    const wanted = { ...held, standing: "stated", levels: [{ path: "typography.headline" }] };
    expect(stageWords({ ...wanted, level: { level: "saved", mixed: false } })).toBe("");
    expect(stageWords({ ...wanted, level: { level: "saved", mixed: true } })).toBe(HELD);
    expect(stageWords({ ...wanted, replaces: "TEST old", level: { level: "saved", mixed: false } })).toBe(`${HELD} It then takes the place of "TEST old".`);
    for (const level of ["applied", "partly", "guidance"]) expect(stageWords({ ...wanted, level: { level, mixed: false } }), level).toBe(HELD);
    // A "no" at such a place keeps the line (confirming hands it to the editing model), unless it is only about
    // what was seen, which is handed to no cut either way.
    expect(stageWords({ ...wanted, standing: "rejected", level: { level: "saved", mixed: false } })).toBe(HELD);
    expect(stageWords({ ...held, standing: "rejected", levels: [{ path: "captions.seen" }], level: { level: "saved", mixed: false } })).toBe("");
    expect(stageWords({ ...held, standing: "rejected", levels: [{ path: "captions.seen" }, { path: "typography.headline" }], level: { level: "saved", mixed: false } })).toBe(HELD);
    // With nothing said of whose it is or what it is about, the line is kept.
    expect(stageWords({ ...held, level: { level: "saved", mixed: false } })).toBe(HELD);
    expect(stageWords(held)).toBe(HELD);
    expect(stageWords({ ...held, level: null })).toBe(HELD);
    // Other stages are as before whatever the level.
    expect(stageWords({ ...held, stage: "used", level: { level: "saved", mixed: false } })).toBe("");
    expect(stageWords({ ...held, stage: "leaving", level: { level: "saved", mixed: false } })).toBe("Still used on this brand's videos today. It stops being used when you confirm your editing style.");
    // What a row hands it: a preference made here at a seen place has the whole at saved, not mixed.
    const row = preferenceView(own({ source: DECISION_SOURCE.confirmed, value: CAPTIONS_VALUE }));
    expect(row.level).toMatchObject({ level: "saved", mixed: false });
    expect(stageWords({ ...row, stage: "held" })).toBe("");
    expect(stageWords({ ...preferenceView(own({ source: DECISION_SOURCE.rejected, kind: "rejected", value: CAPTIONS_VALUE })), stage: "held" })).toBe("");
  });

  it("seenAwaitsAnswer, as a function: an agreeing preference of the customer's own is not waiting, whatever it blocks", () => {
    const f = { usual: true, answer: null };
    expect(seenAwaitsAnswer({ ...f, own: null })).toBe(true);
    expect(seenAwaitsAnswer({ ...f, own: { blocksYes: false, blocksNo: false, agrees: true } })).toBe(false);
    expect(seenAwaitsAnswer({ ...f, own: { blocksYes: true, blocksNo: false, agrees: false } })).toBe(true);
    expect(seenAwaitsAnswer({ ...f, own: { blocksYes: false, blocksNo: true } })).toBe(true);
    expect(seenAwaitsAnswer({ ...f, own: { blocksYes: true, blocksNo: true } })).toBe(false);
    expect(seenAwaitsAnswer({ usual: false, answer: null, own: null })).toBe(false);
    expect(seenAwaitsAnswer({ ...f, answer: { matches: true }, own: null })).toBe(false);
    expect(seenAwaitsAnswer({ ...f, answer: { matches: false }, own: null })).toBe(true);
  });

  // The stage line, for a rejection made on this page at a place the editor cannot do that is NOT a seen place.
  const headlineNo = () => own({ source: DECISION_SOURCE.rejected, kind: "rejected", name: "TEST no italic headlines", value: { typography: { headline: { italic: true } } } as StyleSpec });
  it("a held rejection at a saved place that is not seen: its row is at saved, and once read (after confirming) it IS an Avoid line for the editing model", async () => {
    const no = headlineNo();
    expect(preferenceView(no).level).toMatchObject({ level: "saved", mixed: false });
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [no] }));
    expect(pkg.constraints.filter((c) => c.kind === "avoid").map((c) => c.text)).toEqual(['The customer rejected: TEST no italic headlines (typography.headline {"italic":true})']);
  });
  it("stageWords keeps \"Not used until you confirm your editing style.\" for that rejection: confirming is what hands it to the model", () => {
    const no = headlineNo();
    const row = preferenceView(no);
    expect(stageWords({ ...row, stage: "held" })).toBe("Not used until you confirm your editing style.");
    expect(stageWords({ name: no.name, stage: "held", setAside: null, replaces: null, level: preferenceView(no).level })).toBe("Not used until you confirm your editing style.");
  });

  it("a rejection at a seen place made here is not told to the editing model, so \"\" is true for it too", async () => {
    const no = own({ source: DECISION_SOURCE.rejected, kind: "rejected", value: CAPTIONS_VALUE });
    const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [no] }));
    expect(pkg.constraints.filter((c) => c.kind === "avoid" && c.text.includes(no.name))).toEqual([]);
    expect(contextBlock(pkg).text).not.toMatch(/bold|#ffffff/i);
    expect(preferenceView(no).level).toMatchObject({ level: "saved", mixed: false, says: SAYS.savedRejected });
    expect(pathLevel("captions.seen", "rejected").says).toBe(SAYS.savedRejected);
  });

  it("no dash standing in for a pause in any sentence this slice can show", () => {
    const sentences = [
      ...Object.values(SEEN_NAMES), MEASURED_ONLY, DECISION_NOTES.seenNotRead, CONFLICT_NOTES.seenNoChoice, SEEN_EVIDENCE_SOURCE, CAPABILITIES.look_as_seen.what,
      seenLead({ text: 1, visual: 2 }), seenLead({ text: 2, visual: 2 }), besideSeenWords(["A", "B"]), besideSeenWords(["A"], true),
      ...NINE.flatMap((p) => [leafName(p), findingLevel(p).says, findingLevel(p, true).says, findingLevel(p).onConfirm.confirmed, findingLevel(p).onConfirm.notConfirmed, pathLevel(p, "stated").says, pathLevel(p, "rejected").says]),
      ...SEEN_SOME.findings.flatMap((f) => [f.says, f.what, ...f.parts.flatMap((x) => [x.label, x.words ?? ""])]),
      TEXT_NOTES.basis, VISUAL_NOTES.basis,
    ];
    for (const s of sentences) expect(s, s).not.toMatch(/—|–/);
  });
});

// --- D2: the level of a captions answer is the level of what its value can do on a cut ---------------------------------

describe("a captions answer: saved where no word names an editor choice, partly where one does", () => {
  const visual = { looked: 4, kinds: [], patterns: [vp("composition", "framing", "close_up")], notes: [VISUAL_NOTES.basis] };
  const findingsOf = (patterns: TextPattern[]): SeenFindings => seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns, notes: [TEXT_NOTES.basis] }, visual);
  const NONE = findingsOf([tp("position", "lower_middle"), tp("background", "per_line"), tp("highlight", "weight"), tp("weight", "bold")]);
  const TOP = findingsOf([tp("position", "top"), tp("weight", "bold")]);
  const valueOf = (f: SeenFindings) => f.findings.find((x) => x.path === "captions.seen")!.value!;
  const HELD = "Not used until you confirm your editing style.";
  const LEAD = "Saved as your style. It is in your preferences now.";
  const seenOf = (f: SeenFindings, prefs: Preference[] = [], confirmed = false) => profileView(profile(confirmed ? { confirmedAt: NOW, confirmedBy: "TEST" } : {}), [], prefs, [], [], f).seen!.findings.find((x) => x.path === "captions.seen")!;

  it("the values are what the test means them to be", () => {
    expect(valueOf(NONE)).toEqual({ captions: { seen: { position: "lower_middle", background: "per_line", highlight: "weight", weight: "bold" } } });
    expect(valueOf(TOP)).toEqual({ captions: { seen: { position: "top", weight: "bold" } } });
  });

  it("naming none: the finding's line, what is said once answered, the row and each of its parts are at saved; the held row has no staging line", () => {
    for (const confirmed of [false, true]) {
      const f = seenOf(NONE, [], confirmed);
      expect([confirmed, f.level.level, f.level.says]).toEqual([confirmed, "saved", `If you say this is your style: ${SAYS.saved}`]);
      expect(f.level.onConfirm).toEqual({ confirmed: `${LEAD} ${SAYS.saved}`, notConfirmed: `${LEAD} ${SAYS.saved}` });
    }
    const row = preferenceView(own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: valueOf(NONE) }));
    expect(row.level).toMatchObject({ level: "saved", mixed: false, says: SAYS.saved });
    expect(row.levels.map((l) => [l.path, l.level])).toEqual([["captions.seen", "saved"]]);
    expect(row.support.map((m) => [m.path, m.level])).toEqual([["captions.seen", "unsupported"]]);
    expect(stageWords({ ...row, stage: "held" })).toBe("");
  });

  it("naming one (the top): partly everywhere, with a sentence that names exactly that; the held row keeps the staging line, because confirming changes a cut", () => {
    const f = seenOf(TOP);
    const sentence = "SOCIA's editor does part of this. When SOCIA makes a new cut this applies to, a rule sets only this part, depending on the cut: captions at the top. Nothing is set while this brand has caption settings or style sheet notes saved for its videos. Anything else in it is kept and does not change your videos today.";
    expect(SAYS.partlySeen("captions at the top")).toBe(sentence);
    expect([f.level.level, f.level.says]).toEqual(["partly", `If you say this is your style, once your editing style is confirmed: ${sentence}`]);
    expect(f.level.onConfirm).toEqual(savedLevelWords("partly", LEAD, true));
    expect(seenOf(TOP, [], true).level.says).toBe(`If you say this is your style: ${sentence}`);
    const row = preferenceView(own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: valueOf(TOP) }));
    expect(row.level).toMatchObject({ level: "partly", mixed: false, says: sentence });
    expect(row.levels.map((l) => [l.path, l.level])).toEqual([["captions.seen", "partly"]]);
    expect(stageWords({ ...row, stage: "held" })).toBe(HELD);
    // A "no" to the same value is saved, and has no staging line: it reaches no cut either way.
    const no = preferenceView(own({ source: DECISION_SOURCE.rejected, kind: "rejected", value: valueOf(TOP) }));
    expect(no.level).toMatchObject({ level: "saved", says: SAYS.savedRejected });
    expect(stageWords({ ...no, stage: "held" })).toBe("");
  });

  it("what partly promises is what a cut does: confirmed, the top is set; the answer naming none sets nothing", async () => {
    const ask = async (prefs: Preference[]) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
    const top = own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: valueOf(TOP) });
    expect((await ask([top])).decisions.find((d) => d.path === "captions.placement")).toMatchObject({ winner: { rank: "confirmed_preference", value: { slot: "top" }, provenance: { entryId: top.id } } });
    const none = own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: valueOf(NONE) });
    expect(JSON.stringify((await ask([none])).decisions)).toBe(JSON.stringify((await ask([])).decisions));
  });

  it("the words of D2 have no dash standing in for a pause", () => {
    const only = SEEN_IN_EDITOR_TERMS["captions.seen"].only;
    for (const x of [SAYS.partlySeen(only), SAYS.partlySeen("captions at the top", ["the caption box", "key words"]), SAYS.savedAside, SAYS.savedByStyle, only, seenLead({ text: 2, visual: 3 }), besideSeenWords(["A"]), besideSeenWords(["A", "B"], true), ...Object.values(savedLevelWords("partly", LEAD, true)), seenOf(TOP).level.says]) expect(x, x).not.toMatch(/—|–/);
  });

  // What each part of a carried value is called in the level's sentence, and the name of a setting the brand holds.
  const PART_WORDS = (leaf: string, v: Record<string, unknown>): string =>
    leaf === "captions.background" ? (v.kind === "none" ? "captions without a box" : "captions on a box")
    : leaf === "captions.placement" ? (v.slot === "middle" ? "captions in the middle" : `captions at the ${String(v.slot)}`)
    : v.mode === "none" ? "no key words highlighted" : v.color ? "key words highlighted in the highlight colour listed here" : "key words highlighted";
  const HELD_NAME: Record<string, string> = { "captions.background": "the caption box", "captions.placement": "where captions sit", "captions.highlight": "how key words are highlighted" };
  const ORDER = ["captions.background", "captions.placement", "captions.highlight"];
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const cutOf = async (prefs: Preference[]) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
  const other = (kind: string, value: StyleSpec): Preference =>
    kind === "explicit" ? own({ name: `TEST ${kind}`, value })
    : kind === "rejected" ? own({ name: `TEST ${kind}`, kind: "rejected", value })
    : kind === "observed" ? own({ name: `TEST ${kind}`, kind: "observed", confidence: "high", source: "TEST scan", value })
    : kind === "inferred" ? own({ name: `TEST ${kind}`, kind: "inferred", confidence: "medium", source: "TEST guess", value })
    : kind === "temporary" ? own({ name: `TEST ${kind}`, kind: "temporary", projectId: "11111111-5555-4000-8000-000000000001", value })
    : own({ name: `TEST ${kind}`, platforms: ["tiktok"], value });
  const SEEN_VALUES: Record<string, Record<string, unknown>> = {
    top: { position: "top" },
    "top, box": { position: "top", background: "box" },
    "middle, no box, no key words": { position: "middle", background: "none", highlight: "none" },
    "bottom, pill, colour": { position: "bottom", background: "pill", highlight: "color", highlightColor: "#33cc66" },
    "colour, no hex": { highlight: "color" },
  };
  const HOLDS: Record<string, StyleSpec | null> = {
    nothing: null,
    slot: { captions: { placement: { slot: "bottom" } } },
    box: { captions: { background: { kind: "box" } } },
    "slot and key words": { captions: { placement: { slot: "bottom" }, highlight: { mode: "selective" } } },
    "all three": { captions: { placement: { slot: "bottom" }, background: { kind: "none" }, highlight: { mode: "none" } } },
  };

  it("for every value, every set of settings the brand already holds and every kind of holder: the row's level and sentence name exactly what the cut takes from the answer", async () => {
    let n = 0;
    for (const [vname, inner] of Object.entries(SEEN_VALUES)) for (const [hname, hv] of Object.entries(HOLDS)) for (const kind of hv ? ["explicit", "rejected", "observed", "inferred", "temporary", "scoped"] : ["none"]) {
      const answer = own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: { captions: { seen: inner } } as StyleSpec });
      const others = hv ? [other(kind, hv)] : [];
      // One project's preference speaks only on that project's cuts, so it holds nothing here (conflicts.ts carriedFrom).
      const holding = others.filter((o) => o.projectId == null);
      const row = profileView(profile({ confirmedAt: NOW, confirmedBy: "TEST" }), [], [...others, answer], [], []).preferences.find((p) => p.id === answer.id)!;
      const pkg = await cutOf([...others, answer]);
      const won = pkg.decisions.filter((d) => d.winner.provenance.entryId === answer.id).sort((a, b) => ORDER.indexOf(a.path) - ORDER.indexOf(b.path));
      const named = ORDER.filter((leaf) => (leaf === "captions.background" ? inner.background : leaf === "captions.placement" ? inner.position : inner.highlight) !== undefined);
      const heldNames = named.filter((leaf) => holding.some((o) => leaves(o.value).has(leaf))).map((leaf) => HELD_NAME[leaf]);
      const tag = `${vname} / ${hname} / ${kind}`;
      if (won.length) {
        const sentence = SAYS.partlySeen(list(won.map((d) => PART_WORDS(d.path, d.winner.value as Record<string, unknown>))), heldNames);
        expect([tag, row.level!.level, row.level!.says]).toEqual([tag, "partly", sentence]);
        expect([tag, stageWords({ ...row, stage: "held" })]).toEqual([tag, "Not used until you confirm your editing style."]);
      } else {
        expect([tag, row.level!.level, row.level!.says]).toEqual([tag, "saved", SAYS.savedAside]);
        expect([tag, stageWords({ ...row, stage: "held" })]).toEqual([tag, ""]);
      }
      // The finding of the same value reads the same level against the same preferences.
      const f = findingLevel("captions.seen", true, answer.value, Object.fromEntries(named.filter((leaf) => holding.some((o) => leaves(o.value).has(leaf))).map((leaf) => [leaf, "another" as const])));
      expect([tag, f.level]).toEqual([tag, row.level!.level]);
      n++;
    }
    expect(n).toBe(5 * (1 + 4 * 6));
  });

  it("the finding on the screen is read against the brand's standing preferences: a slot of the brand's makes 'the top' saved", () => {
    const slot = own({ name: "TEST my slot", value: { captions: { placement: { slot: "bottom" } } } as StyleSpec });
    const f = seenOf(TOP, [slot]);
    expect([f.level.level, f.level.says]).toEqual(["saved", `If you say this is your style: ${SAYS.savedAside.charAt(0).toLowerCase()}${SAYS.savedAside.slice(1)}`]);
    expect(f.level.onConfirm).toEqual(savedLevelWords("saved", LEAD, true, SAYS.savedAside));
    expect(f.level.onConfirm.confirmed).toBe(`${LEAD} ${SAYS.savedAside}`);
  });

  it("with the person's own words for a video, 'no key words highlighted' is not applied on that cut: the sentence says 'depending on the cut'", async () => {
    const answer = own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: { captions: { seen: { highlight: "none" } } } as StyleSpec });
    const pkg = await cutOf([answer]);
    const { personalizeEdl } = await import("@/lib/editingKnowledge/personalize");
    expect(personalizeEdl({ segments: [], text: [], style: undefined } as never, pkg, { keyWords: "stated" }).changes).toEqual([]);
    expect(preferenceView(answer).level!.says).toBe(SAYS.partlySeen("no key words highlighted"));
    expect(SAYS.partlySeen("x")).toContain("depending on the cut");
  });
});

// --- faults found in round two, fixed in a02132c1 ---------------------------------------------------------------------

describe("faults found in round two, now fixed", () => {
  const visual = { looked: 4, kinds: [], patterns: [vp("composition", "framing", "close_up")], notes: [VISUAL_NOTES.basis] };
  const TOP = seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns: [tp("position", "top")], notes: [TEXT_NOTES.basis] }, visual);
  const topValue = TOP.findings.find((x) => x.path === "captions.seen")!.value!;
  const ask = async (prefs: Preference[], detail?: unknown) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs, ...(detail ? { detail } : {}) }));

  it("with saved video settings that speak of captions, nothing is carried, and the row (told so) reads saved with no staging line; not told (null), it states the condition", async () => {
    const detail = { video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", captions: { position: "lower", size: "m", preset: "classic" } }, width: 1080, height: 1920 } } };
    const answer = own({ source: DECISION_SOURCE.confirmed, name: SEEN_NAMES.caption, value: topValue });
    expect((await ask([answer], detail)).decisions.filter((d) => d.winner.provenance.entryId === answer.id)).toEqual([]);
    const row = profileView(profile(), [], [answer], [], [], null, true).preferences.find((p) => p.id === answer.id)!;
    expect(row.level).toMatchObject({ level: "saved", says: SAYS.savedByStyle });
    expect(stageWords({ ...row, stage: "held" })).toBe("");
    // The same answer for a brand whose saved settings say nothing about captions: partly, and the condition is still said.
    const free = profileView(profile(), [], [answer], [], [], null, false).preferences.find((p) => p.id === answer.id)!;
    expect(free.level).toMatchObject({ level: "partly", says: SAYS.partlySeen("captions at the top") });
    expect(free.level!.says).toContain("Nothing is set while this brand has caption settings or style sheet notes saved for its videos.");
  });

  it("a captions preference that also says a slot in the editor's terms keeps its own slot on a cut, and its row does not promise the seen one", async () => {
    const p = own({ source: DECISION_SOURCE.confirmed, name: "TEST both", value: { captions: { placement: { slot: "bottom" }, seen: { position: "top" } } } as StyleSpec });
    expect((await ask([p])).decisions.find((d) => d.path === "captions.placement")!.winner.value).toEqual({ slot: "bottom" });
    const row = profileView(profile(), [], [p], [], []).preferences.find((x) => x.id === p.id)!;
    expect(row.levels.find((l) => l.path === "captions.seen")!.says).not.toContain("captions at the top");
  });

  it("two confirmed captions answers naming different slots: the older is not carried, and its row does not promise its slot", async () => {
    const older = own({ source: DECISION_SOURCE.confirmed, name: "TEST older", value: { captions: { seen: { position: "top" } } } as StyleSpec }, );
    const newer = { ...own({ source: DECISION_SOURCE.confirmed, name: "TEST newer", value: { captions: { seen: { position: "middle" } } } as StyleSpec }), updatedAt: "2026-12-07T00:00:00.000Z" };
    const pkg = await ask([older, newer]);
    expect(pkg.decisions.find((d) => d.path === "captions.placement")!.winner.provenance.entryId).toBe(newer.id);
    const row = profileView(profile(), [], [older, newer], [], []).preferences.find((p) => p.id === older.id)!;
    expect(row.level!.says).not.toContain("captions at the top");
  });
});
