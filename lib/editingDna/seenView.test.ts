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
import { findingLevel, pathLevel, SAYS } from "./supportLevel";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { VISUAL_NOTES, type VisualPattern } from "./visualPatterns";
import { besideSeenWords, leafName, seenAwaitsAnswer, seenLead, stageWords, styleWords } from "./words";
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
  role: role as TextPattern["role"], property, what: `TEST ${property}`, status: "observed", usual: value != null, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: [], differing: [], recent: null, says: `TEST ${property}.`,
});
const vp = (kind: VisualPattern["kind"], property: string, value: string | null): VisualPattern => ({
  kind, property, what: `TEST ${property}`, status: "observed", usual: value != null, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: [], differing: [], recent: null, says: `TEST ${property}.`,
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
    for (const hex of ["#ABCDEF", "#FFD400", "#000000", "#112233"]) expect(line.words).toContain(hex);
    expect(line.words).toContain("alignment centre");
    expect(line.words).toContain("key words stand out by a colour");
    expect(line.words).toContain("text on screen at once two or three words");
    const t = styleWords({ composition: { treatmentSeen: { layout: "picture_in_picture", background: "solid_color", graphics: ["progress_bar", "logo_or_watermark"] }, seen: { subjectPlace: "center", framing: "extreme_close_up" } }, color: { seen: { mainColor: "#c0ffee", grade: "warm_film" } } } as never);
    expect(t.map((l) => [l.path, l.label])).toEqual([["composition.treatmentSeen", "Editing techniques, as seen in this brand's videos"], ["composition.seen", "As seen in this brand's videos"], ["color.seen", "As seen in this brand's videos"]]);
    for (const l of t) expect(l.words, l.path).not.toMatch(/[a-z][A-Z]|_|\bcolor\b|\bcenter\b/);
    expect(t[0].words).toContain("background a solid colour");
    expect(t[0].words).toContain("graphics seen progress bar and logo or watermark");
    expect(t[2].words).toContain("main colour #C0FFEE");
    // A place that is not one of the nine is said the old way, even with an object value.
    expect(styleWords({ captions: { placement: { slot: "top" } } } as never)[0].words).not.toContain("position");
  });

  it.fails("FAULT: a typeface's name is a name: its capitals are kept (words.ts seenValue lower-cases it)", () => {
    expect(styleWords({ captions: { seen: { font: { name: "Playfair Display" } } } } as never)[0].words).toContain("Playfair Display");
  });

  it("seenLead: one, several, and differing counts", () => {
    const tail = "Each part gives how many of the videos counted for it have it, and a part is in your answer only where at least three in five do. SOCIA's editor cannot use these yet, so an answer is saved and does not change your videos today.";
    expect(seenLead({ text: 1, visual: 1 })).toBe(`What a model said it saw in still frames of 1 video of this brand's own. ${tail}`);
    expect(seenLead({ text: 4, visual: 4 })).toBe(`What a model said it saw in still frames of 4 videos of this brand's own. ${tail}`);
    expect(seenLead({ text: 1, visual: 3 })).toBe(`What a model said it saw in still frames of this brand's own videos (1 video for the text on screen, 3 videos for the picture). ${tail}`);
  });

  it.fails("FAULT: seenLead with nothing looked at for one side says \"0 videos for the picture\" (words.ts seenLead; the view shows a finding when only one side was looked at)", () => {
    expect(seenLead({ text: 3, visual: 0 })).not.toMatch(/\b0 videos\b/);
  });

  it("besideSeenWords: one and several names, answered or not, and nothing where the yes is blocked and not answered", () => {
    expect(besideSeenWords([])).toBe("");
    expect(besideSeenWords(["A"], false, true)).toBe("");
    expect(besideSeenWords(["A"])).toBe(`This brand also has a preference about this in the editor's own settings: "A". SOCIA does not check whether what was seen agrees with it. If you say this is your style, both are kept as they are.`);
    expect(besideSeenWords(["A", "B", "C"])).toBe(`This brand also has preferences about this in the editor's own settings: "A", "B" and "C". SOCIA does not check whether what was seen agrees with them. If you say this is your style, all are kept as they are.`);
    expect(besideSeenWords(["A"], true)).toBe(`This brand also has a preference about this in the editor's own settings: "A". SOCIA does not check whether what was seen agrees with it. Both are kept as they are.`);
    expect(besideSeenWords(["A", "B"], true, true)).toBe(`This brand also has preferences about this in the editor's own settings: "A" and "B". SOCIA does not check whether what was seen agrees with them. All are kept as they are.`);
  });

  it("findingLevel at saved: the same \"if\" confirmed or not, and nothing about confirming", () => {
    for (const path of NINE) {
      for (const confirmed of [false, true]) {
        const f = findingLevel(path, confirmed);
        expect(f.level).toBe("saved");
        expect(f.says, path).toBe(`If you say this is your style: ${SAYS.saved}`);
        expect(f.says).not.toMatch(/once your editing style is confirmed/);
      }
    }
    // Every other level still waits for a confirmation.
    expect(findingLevel("pacing.cutsPerMin").says).toMatch(/^If you say this is your style, once your editing style is confirmed: /);
  });

  it("stageWords: \"\" only for one made here, replacing nothing, whose whole is saved and not mixed; the held line everywhere else", () => {
    const held = { name: "TEST", stage: "held" as const, setAside: null, replaces: null };
    const HELD = "Not used until you confirm your editing style.";
    expect(stageWords({ ...held, level: { level: "saved", mixed: false } })).toBe("");
    expect(stageWords({ ...held, level: { level: "saved", mixed: true } })).toBe(HELD);
    expect(stageWords({ ...held, replaces: "TEST old", level: { level: "saved", mixed: false } })).toBe(`${HELD} It then takes the place of "TEST old".`);
    for (const level of ["applied", "partly", "guidance"]) expect(stageWords({ ...held, level: { level, mixed: false } }), level).toBe(HELD);
    expect(stageWords(held)).toBe(HELD);
    expect(stageWords({ ...held, level: null })).toBe(HELD);
    // Other stages are as before whatever the level.
    expect(stageWords({ ...held, stage: "used", level: { level: "saved", mixed: false } })).toBe("");
    expect(stageWords({ ...held, stage: "leaving", level: { level: "saved", mixed: false } })).toBe("Still used on this brand's videos today. It stops being used when you confirm your editing style.");
    // What a row hands it: a preference made here at a seen place has the whole at saved, not mixed.
    const row = preferenceView(own({ source: DECISION_SOURCE.confirmed, value: CAPTIONS_VALUE }));
    expect(row.level).toMatchObject({ level: "saved", mixed: false });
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
  it.fails("FAULT: stageWords drops \"Not used until you confirm your editing style.\" for that rejection, though confirming is what hands it to the model (words.ts stageWords, the saved branch)", () => {
    const no = headlineNo();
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
