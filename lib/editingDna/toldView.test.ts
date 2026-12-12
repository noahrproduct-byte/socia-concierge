// What a person is shown of what was heard in a brand's own videos and how they are told (heard step 2b, the screen
// half): the four findings appended to the findings from what a look saw (./seenFindings.ts), the view's `told` group
// (./profileView.ts), the answer an answer makes (./decisions.ts answerOf), what a cut is given of it, and the words.
// Pure; no model call and nothing read. Every row, transcript, reading and preference is made up ("TEST").

import { describe, expect, it } from "vitest";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { TOLD_LEAVES, type StyleCategory, type StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import { storyFrom, type StoryAnswer } from "@/lib/videoObservations/story";
import { TRANSCRIPT_VERSION, type HeardWord, type Transcript } from "@/lib/videoObservations/transcript";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { compositionFrom } from "@/lib/videoObservations/visual";
import { DECISION_NOTES, DECISION_SOURCE, HEARD_EVIDENCE_SOURCE, SEEN_EVIDENCE_SOURCE, answerOf } from "./decisions";
import { PATTERN_NOTES } from "./patterns";
import { MEASURED_ONLY, MEASURED_ONLY_BOTH, MEASURED_ONLY_HEARD, profileView } from "./profileView";
import { SEEN_CONFIDENCE, SEEN_WHY, isSeenPath, seenChoice, seenFindingsFrom, seenStillGives, type SeenFindings } from "./seenFindings";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { TOLD_CONFIDENCE, TOLD_NAMES, TOLD_NOTES, TOLD_RULE, TOLD_WHY, emptyToldByFile, toldPatternsOf, type ToldByFile, type ToldPatterns } from "./toldPatterns";
import { VISUAL_NOTES } from "./visualPatterns";
import type { DnaVideo, Measurements } from "./types";
import { SEEN_CHOICE, TOLD_NOTHING_KEPT_WORDS, TOLD_OPENING_SEC, TOLD_PATHS, besideSeenWords, styleWords, toldLead } from "./words";

const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
let made = 0;
const row = (n: number, m: Partial<Measurements> = {}): DnaVideo => {
  const id = `00000000-0000-4000-8000-${String(++made).padStart(12, "0")}`;
  return {
    id, origin: "connected", fingerprint: fp(n), excludedAt: null, createdAt: `2026-11-01T00:00:${String(made % 60).padStart(2, "0")}.000Z`, analysisStatus: "completed",
    measurements: { durationSec: 24, hasAudio: true, silenceShare: 0.1, speechLikely: true, ...m }, publishedAt: `2026-11-${String((n % 27) + 1).padStart(2, "0")}T12:00:00.000Z`,
    sampleReasons: [], limitations: [], platform: "instagram", label: `TEST ${n}`, access: "audiovisual", format: null, formatBasis: "unknown", permalink: null,
  } as unknown as DnaVideo;
};
const words = (start = 0.2): HeardWord[] => Array.from({ length: 8 }, (_, k) => [0, 0.35, 0.7].map((d, j) => {
  const s = Math.round((start + k * 3 + d) * 1000) / 1000;
  return { t: j === 2 ? `TESTword${k}.` : `TESTword${k}`, s, e: Math.round((s + 0.3) * 1000) / 1000, c: 0.9 };
})).flat();
const transcript = (w: HeardWord[] = words()): Transcript => ({ version: TRANSCRIPT_VERSION, source: "transcribed", provider: "test", language: "en", heardSec: 24, videoSec: 24, words: w, notes: [] });
const GOOD: StoryAnswer = {
  hook: { endSegment: 2, angle: "curiosity", confidence: "high" },
  parts: [{ role: "hook", fromSegment: 1, toSegment: 2 }, { role: "main_points", fromSegment: 3, toSegment: 6 }, { role: "call_to_action", fromSegment: 7, toSegment: 8 }],
  ask: { said: "yes", segment: 7, kind: "follow", confidence: "high" },
};
const story = (t: Transcript, over: Partial<StoryAnswer> = {}) => { const r = storyFrom({ ...GOOD, ...over }, t); if (!r.ok) throw new Error(r.error); return r.story; };
const FRAMES = [{ atSec: 0.2 }, { atSec: 6 }, { atSec: 12 }, { atSec: 22 }];
const element = (role: string, frames: number[]) => ({
  role, frames, font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight",
  shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high",
});
const typo = () => ({ observations: typographyFrom({ hasText: true, elements: [element("headline", [0]), element("call_to_action", [3])] }, FRAMES), frames: FRAMES });
const comp = () => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing: "medium", subject: "person_to_camera", angle: "eye_level", subjectPlace: "center", people: "one", confidence: "high" })) }, FRAMES);

/** `n` videos, every one with a transcript, a reading, text on screen and a composition, all agreeing. `over`: a reading's changes, by video. */
const heardBrand = (n: number, over: (i: number) => Partial<StoryAnswer> = () => ({}), m: (i: number) => Partial<Measurements> = () => ({})): { rows: DnaVideo[]; by: ToldByFile } => {
  const by = emptyToldByFile() as { [K in keyof ToldByFile]: Map<string, unknown> };
  const rows = Array.from({ length: n }, (_, i) => {
    const t = transcript();
    by.transcript.set(fp(i + 1), t);
    by.storytelling.set(fp(i + 1), story(t, over(i)));
    by.typography.set(fp(i + 1), typo());
    by.composition.set(fp(i + 1), comp());
    return row(i + 1, m(i));
  });
  return { rows, by: by as unknown as ToldByFile };
};
const TOLD: ToldPatterns = (() => { const b = heardBrand(5); return toldPatternsOf(b.rows, b.by); })();
const FOUR = Object.keys(TOLD_LEAVES);

const tp = (property: string, value: string | null): TextPattern => ({
  role: "caption", property, what: `TEST ${property}`, status: "observed", usual: value != null, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});
const TEXT = { looked: 5, withText: 5, roles: [], patterns: [tp("weight", "bold")], notes: [TEXT_NOTES.basis] };
const NO_TEXT = { looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] };
const NO_VISUAL = { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.noneLooked] };

describe("the four findings appended to what a look saw", () => {
  it("every one of the four is found, each from the counting as it is, and the nine are unchanged", () => {
    expect(TOLD.findings.map((f) => f.path)).toEqual(FOUR);
    expect(TOLD.findings.every((f) => f.usual)).toBe(true);
    const without = seenFindingsFrom(TEXT, NO_VISUAL);
    const withTold = seenFindingsFrom(TEXT, NO_VISUAL, TOLD);
    expect(withTold.findings.slice(0, without.findings.length)).toEqual(without.findings);
    expect(withTold.findings.slice(without.findings.length)).toEqual(TOLD.findings);
    expect(without.findings.every((f) => f.from === "look")).toBe(true);
    expect(withTold.findings.slice(without.findings.length).map((f) => f.from)).toEqual(["transcript", "both", "transcript", "both"]);
    expect([withTold.looked, withTold.notes]).toEqual([without.looked, without.notes]);
    expect(withTold.heard).toEqual({ videos: 5, said: 5, told: 5, notes: TOLD.notes });
    // Without what was heard, nothing about it: the shape the nine always had.
    expect("heard" in without).toBe(false);
  });

  it("the whole-finding rule and its sentences are the look's own, so the two cannot drift", () => {
    expect(TOLD_CONFIDENCE).toBe(SEEN_CONFIDENCE);
    expect(TOLD_WHY.notTogether).toBe(SEEN_WHY.notTogether);
    for (const f of TOLD.findings) expect(f.rule).toBe(SEEN_CONFIDENCE[f.confidence]);
  });

  it("a reading the model marked as low confidence is not counted for the hook's angle", () => {
    // Two of six readings unsure about the hook, both with another angle: the angle is counted over the four sure ones.
    const b = heardBrand(6, (i) => (i < 2 ? { hook: { endSegment: 2, angle: "problem", confidence: "low" } } : {}));
    const t = toldPatternsOf(b.rows, b.by);
    expect(t.patterns.find((p) => p.property === "angle")).toMatchObject({ value: "curiosity", seen: 4, of: 4 });
    expect(JSON.stringify(t.patterns)).not.toContain("problem");
    expect(t.notes).toContain(TOLD_NOTES.unsure(2));
  });

  it("a finding from what was heard is answered whole: no choice of parts, and an answer matches only the whole value", () => {
    const hook = TOLD.findings.find((f) => f.path === "hooks.found")!;
    expect(hook.parts.filter((p) => p.kept).length).toBeGreaterThan(1);
    expect(seenChoice(hook, hook.parts.filter((p) => p.kept).map((p) => p.property))).toEqual({ ok: false, error: SEEN_CHOICE.wholeOnly });
    expect(seenChoice(hook, ["angle"])).toEqual({ ok: false, error: SEEN_CHOICE.wholeOnly });
    expect(seenStillGives(hook, hook.value)).toBe(true);
    expect(seenStillGives(hook, { hooks: { found: { angle: "curiosity" } } } as StyleSpec)).toBe(false);
    for (const path of FOUR) expect([path, isSeenPath(path)]).toEqual([path, true]);
  });
});

describe("the view: a told group, only where a video that counts has a transcript", () => {
  const rows = () => [1, 2, 3, 4, 5].map((n) => row(n));

  it("no transcript: no told section, and what a look saw is shown as before", () => {
    const r = rows();
    const none = toldPatternsOf(r, emptyToldByFile());
    const seen = seenFindingsFrom(TEXT, NO_VISUAL, none);
    const v = profileView(null, r, [], [], [], seen);
    expect(v.told).toBeNull();
    expect(v.seen!.findings.map((f) => f.from)).toEqual(v.seen!.findings.map(() => "look"));
    expect(v).toEqual({ ...profileView(null, r, [], [], [], seenFindingsFrom(TEXT, NO_VISUAL)), told: null });
  });

  it("with transcripts: the four in `told`, none of them in `seen`; the counts and notes are the counting's", () => {
    const v = profileView(null, rows(), [], [], [], seenFindingsFrom(TEXT, NO_VISUAL, TOLD));
    expect(v.told!.findings.map((f) => f.path)).toEqual(FOUR);
    expect(v.told!.heard).toEqual({ videos: 5, said: 5, told: 5 });
    expect(v.told!.notes).toEqual(TOLD.notes);
    expect(v.seen!.findings.some((f) => f.from !== "look")).toBe(false);
    // Every one at "saved", for the brand as a whole, with the same level sentence as a stated preference there.
    for (const f of v.told!.findings) expect([f.path, f.level.level, f.level.label]).toEqual([f.path, "saved", "Learned and saved, but not yet supported by the editor"]);
    for (const f of v.told!.findings) expect(f.level.says).not.toMatch(/guidance|applied|sets? (it|this)/i);
    // Nothing under a kind of video.
    expect(JSON.stringify(v.patterns.kinds)).not.toMatch(/audio\.heard|hooks\.found|storytelling\.found|cta\.found/);
  });

  it("heard with nothing looked at: the told section stands alone, and the seen section is not shown", () => {
    const v = profileView(null, rows(), [], [], [], seenFindingsFrom(NO_TEXT, NO_VISUAL, TOLD));
    expect([v.seen, v.told?.findings.length]).toEqual([null, 4]);
  });

  it("the note that says hooks and structure have no pattern is swapped once something heard is shown", () => {
    const notes = (s: SeenFindings | null) => profileView(null, [], [], [], [], s).patterns.notes;
    expect(notes(null)).toContain(PATTERN_NOTES.onlyPace);
    expect(notes(seenFindingsFrom(TEXT, NO_VISUAL))).toContain(MEASURED_ONLY);
    expect(notes(seenFindingsFrom(NO_TEXT, NO_VISUAL, TOLD))).toContain(MEASURED_ONLY_HEARD);
    expect(notes(seenFindingsFrom(TEXT, NO_VISUAL, TOLD))).toContain(MEASURED_ONLY_BOTH);
    // With transcripts on record but nothing found in them, the note is not swapped for that.
    const empty = { ...TOLD, findings: [] };
    expect(notes(seenFindingsFrom(NO_TEXT, NO_VISUAL, empty))).toContain(PATTERN_NOTES.onlyPace);
  });

  it("an answer is shown whole: a stated answer with the finding's value matches and carries no parts", () => {
    const f = TOLD.findings.find((x) => x.path === "hooks.found")!;
    const a = pref(WS_A, { ...stated, category: "hooks", name: TOLD_NAMES.hook, value: f.value!, source: DECISION_SOURCE.confirmed });
    const v = profileView(null, rows(), [a], [], [], seenFindingsFrom(TEXT, NO_VISUAL, TOLD));
    const shown = v.told!.findings.find((x) => x.path === "hooks.found")!;
    expect(shown.answer).toEqual({ preferenceId: a.id, standing: "stated", matches: true });
    const row = v.preferences.find((p) => p.id === a.id)!;
    expect([row.level?.level, styleWords(row.value)[0].section]).toEqual(["saved", "Opening"]);
  });
});

describe("an answer at each of the four places", () => {
  const NOW = new Date("2026-12-07T10:00:00.000Z");

  it("is saved with the heard evidence source and kind inferred, never as measured and never with the look's source", () => {
    for (const f of TOLD.findings) {
      for (const answer of ["confirm", "reject"] as const) {
        const made = answerOf({ path: f.path, what: f.what, says: f.says, value: f.value!, count: f.count, basis: "seen", from: f.from }, answer, NOW);
        expect([f.path, made.evidence.map((e) => [e.kind, e.source])]).toEqual([f.path, [["inferred", HEARD_EVIDENCE_SOURCE[f.from as "transcript" | "both"]]]]);
        expect(made.evidence[0].source).not.toBe(SEEN_EVIDENCE_SOURCE);
        expect([made.name, made.value, made.observations]).toEqual([f.what, f.value, f.count]);
      }
    }
    // The look's nine keep their own source.
    const look = seenFindingsFrom(TEXT, NO_VISUAL).findings[0];
    expect(answerOf({ path: look.path, what: look.what, says: look.says, value: look.value!, count: look.count, basis: "seen", from: "look" }, "confirm", NOW).evidence[0].source).toBe(SEEN_EVIDENCE_SOURCE);
  });

  it("a brand-wide answer, yes or no, at any of the four leaves a cut byte for byte as it was", async () => {
    const own = [pref(WS_A, { ...stated, category: "captions", name: "TEST subtitle captions", value: { captions: { style: "subtitle" } } as StyleSpec })];
    const ask = (prefs: ReturnType<typeof pref>[]) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs }));
    const base = await ask(own);
    for (const f of TOLD.findings) for (const answer of ["confirm", "reject"] as const) {
      const made = answerOf({ path: f.path, what: f.what, says: f.says, value: f.value!, count: f.count, basis: "seen", from: f.from }, answer, NOW);
      const p = pref(WS_A, { category: f.path.split(".")[0] as StyleCategory, ...made, isSynthetic: true });
      const pkg = await ask([...own, p]);
      expect([f.path, answer, contextBlock(pkg).text === contextBlock(base).text, JSON.stringify(pkg.parts) === JSON.stringify(base.parts), JSON.stringify(pkg.decisions) === JSON.stringify(base.decisions), JSON.stringify(pkg.constraints) === JSON.stringify(base.constraints)])
        .toEqual([f.path, answer, true, true, true, true]);
      expect(pkg.filtered.counts.filter((c) => c.inventory === "D64").map((c) => [c.what, c.count])).toEqual([["preferences that hold only what was seen or heard in the brand's videos, with no part of it carried into the editor's settings", 1]]);
    }
  });
});

describe("the words", () => {
  const whole = (s: string) => /^[A-Z"]/.test(s) && /[.?]$/.test(s);
  const SHOWN = profileView(null, [1, 2, 3, 4, 5].map((n) => row(n)), [], [], [], seenFindingsFrom(NO_TEXT, NO_VISUAL, TOLD)).told!.findings;
  const TRANSCRIPT_ONLY = SHOWN.filter((f) => f.from === "transcript");

  it("the browser's lists are the schema's: the four paths and the opening's seconds", () => {
    expect(Array.from(TOLD_PATHS).sort()).toEqual([...FOUR].sort());
    expect(TOLD_OPENING_SEC).toBe(TOLD_RULE.openingSec);
  });

  it("every new sentence is whole, in sentence case, with no dash, never says measured, and none for a transcript-only finding says still frames", () => {
    const leads = [toldLead({ videos: 5, said: 5, told: 5 }), toldLead({ videos: 1, said: 1, told: 1 }), toldLead({ videos: 6, said: 4, told: 3 }), toldLead({ videos: 3, said: 0, told: 0 }), toldLead({ videos: 4, said: 2, told: 1 }, 0)];
    const sentences = [
      ...leads, TOLD_NOTHING_KEPT_WORDS, SEEN_CHOICE.wholeOnly, DECISION_NOTES.toldNothingKept, DECISION_NOTES.toldBrandOnly, DECISION_NOTES.seenByAnswer, DECISION_NOTES.seenNotRead,
      besideSeenWords(["TEST mine"], false, false, "found"), besideSeenWords(["TEST a", "TEST b"], true, false, "found"),
      ...SHOWN.flatMap((f) => [f.says, f.rule, f.level.says, f.level.onConfirm.confirmed, f.level.onConfirm.notConfirmed, ...f.parts.map((p) => p.says), ...f.parts.flatMap((p) => (p.why ? [p.why] : []))]),
      ...TOLD.notes,
    ];
    for (const s of sentences) {
      expect([s, whole(s)]).toEqual([s, true]);
      expect(s).not.toMatch(/—|–| - /);
      // The one percentage allowed is a share of the video's own length: never an accuracy.
      expect(s.replace(/between \d+% and \d+% of its length/g, "")).not.toMatch(/measured|accuracy|accurate|\d+ ?%/i);
      expect(s).not.toMatch(/no speech/i);
    }
    // The notes about the measured patterns (the length, pace, picture and loudness) say "measured" of those, truly: form only.
    for (const s of [MEASURED_ONLY_HEARD, MEASURED_ONLY_BOTH]) expect([s, whole(s), /\u2014|\u2013/.test(s), /hooks|structure/.test(s)]).toEqual([s, true, false, false]);
    for (const v of Object.values(HEARD_EVIDENCE_SOURCE)) expect(v).not.toMatch(/measured|—/i);
    // Names of what an answer makes.
    for (const n of Object.values(TOLD_NAMES)) expect([n, /^[A-Z]/.test(n), /—|measured/i.test(n)]).toEqual([n, true, false]);
    // A finding found in the transcript alone never says it came from still frames, nor does its evidence.
    expect(TRANSCRIPT_ONLY.map((f) => f.path)).toEqual(["audio.heard", "storytelling.found"]);
    for (const f of TRANSCRIPT_ONLY) expect(JSON.stringify(f)).not.toMatch(/still frame/i);
    expect(HEARD_EVIDENCE_SOURCE.transcript).not.toMatch(/still frame/i);
    // Numbers from a transcript say so.
    expect(TOLD.findings.find((f) => f.path === "audio.heard")!.parts.every((p) => p.says.includes("counted from the transcript"))).toBe(true);
  });

  it("a row of an answer says its value in words, never in the schema's own keys", () => {
    const lines = TOLD.findings.flatMap((f) => styleWords(f.value));
    expect(lines.map((l) => [l.section, l.label])).toEqual([["Sound", "Speech, as counted from this brand's transcripts"], ["Opening", "As found in this brand's videos"], ["Structure", "As read from this brand's transcripts"], ["Call to action", "Said or shown, as found in this brand's videos"]]);
    const all = lines.map((l) => l.words).join(" | ");
    expect(all).not.toMatch(/wordsPerMin|startsSec|opensWith|text_on_screen|main_points|call_to_action|on_screen|person_to_camera/);
    expect(all).toContain("words a minute");
    expect(all).toContain(`words said in the first ${TOLD_OPENING_SEC} seconds`);
  });
});
