import { describe, expect, it } from "vitest";
import { pref, stated, WS_A } from "@/lib/editingKnowledge/testFixtures";
import { patternsByKind } from "./kindPatterns";
import { DECISION_SOURCE } from "./answers";
import { VIDEO_STATES, profileView } from "./profileView";
import { supportFor } from "./support";
import { freshProgress, type DnaProfile, type DnaVideo, type Measurements } from "./types";

const NOW = "2026-12-02T15:00:00.000Z";
const DAY = 86_400_000;
let n = 0;
const profile = (over: Partial<DnaProfile> = {}): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 61.5, bytes: 9000, runs: 2, lastRun: { seconds: 30 } }, confirmedAt: null, confirmedBy: null, legacyReadAt: null, version: 7, createdAt: NOW, updatedAt: NOW, ...over,
});
/** A stored video of the brand. Synthetic ("TEST"). */
const video = (secs: number, every: number, over: Partial<DnaVideo> = {}): DnaVideo => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => (i + 1) * every);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const measurements: Measurements = { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((secs / (cutTimes.length + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? secs };
  return {
    id, userId: "TEST-owner", workspaceId: WS_A, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: `TESTFP${String(n).padStart(58, "0")}`, permalink: `https://www.instagram.com/reel/TEST${n}/`,
    publishedAt: new Date(Date.UTC(2026, 9, 1) + n * DAY).toISOString(), label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: { views: 1200 }, metricsAt: NOW, performance: "typical", format: null, formatBasis: "unknown", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: ["TEST cuts are found where the picture changes sharply"], cost: { seconds: 1.5, bytes: 1000 }, isSynthetic: true,
    excludedAt: null, excludedBy: null, version: 3, createdAt: new Date(Date.UTC(2026, 10, 1) + n * 1000).toISOString(), updatedAt: NOW, ...over,
  };
};

describe("what a person is shown of their brand's editing profile", () => {
  it("a brand that has never been studied: nothing is made up", () => {
    expect(profileView(null, [], [])).toEqual({
      run: { status: "none", underWay: false, startedAt: null, finishedAt: null, problem: null, steps: [], sample: null, ready: false },
      confirmedAt: null, videos: [], counts: { own: 0, references: 0, read: 0, excluded: 0, counted: 0 },
      patterns: { all: [], kinds: [], notes: ["None of the brand's own videos has been read, so there is nothing to find a pattern in.", expect.stringMatching(/^Patterns are found in a video's length and pace, in how its picture measures/)] },
      seen: null,
      told: null,
      preferences: [],
      beside: {},
    });
  });

  it("leaves out what is SOCIA's own business or nobody's to see: cost, owners, fingerprints, row versions, the post's numbers", () => {
    const videos = [20, 21, 19, 20, 22].map((s) => video(s, 2));
    const prefs = [pref(WS_A, { ...stated, category: "captions", name: "TEST A captions at the top", value: { captions: { placement: { slot: "top" } } }, evidence: [{ kind: "confirmed_preference", source: "TEST customer instruction", ref: "TEST internal/path.ts", note: "TEST said so in the editor" }] })];
    const shown = JSON.stringify(profileView(profile({ confirmedBy: "TEST-viewer" }), videos, prefs));
    expect(shown).not.toMatch(/"cost"|"seconds"|"bytes"|"runs"|lastRun|userId|TEST-owner|TEST-viewer|workspaceId|fingerprint|TESTFP|"version"|sourceRef|"metrics"|"views"|1200|61\.5|isSynthetic|internal\/path/);
    // Who took a video out, and which project a one-project instruction belongs to, are not shown either.
    const PROJECT = "00000000-0000-4000-8000-0000000000aa";
    const more = JSON.stringify(profileView(profile(), [video(20, 2, { excludedAt: NOW, excludedBy: "TEST-remover" })], [pref(WS_A, { ...stated, kind: "temporary", projectId: PROJECT, category: "pacing", name: "TEST A fast for the promo", value: { pacing: { rhythm: "fast" } } })]));
    expect(more).toMatch(/TEST A fast for the promo/);
    expect(more).not.toMatch(/excludedBy|TEST-remover|projectId|0000000000aa/);
    // A video with no link has none: where SOCIA found it is not offered in its place.
    const unlinked = profileView(profile(), [video(20, 2, { permalink: null, sourceRef: "TEST-where-it-was-found" })], []);
    expect(unlinked.videos[0].permalink).toBeNull();
    expect(JSON.stringify(unlinked)).not.toMatch(/TEST-where-it-was-found/);
    // What is there to be seen is there.
    expect(shown).toMatch(/TEST video/);
    expect(shown).toMatch(/TEST said so in the editor/);
  });

  it("each video says how far SOCIA got with it, whose it is, and whether it was taken out; newest first", () => {
    const rows = [
      video(20, 2),
      video(20, 2, { analysisStatus: "partial", limitations: ["TEST the sound could not be read"] }),
      video(20, 2, { analysisStatus: "pending", measurements: {}, limitations: [] }),
      video(20, 2, { analysisStatus: "failed", measurements: {}, limitations: ["The file could not be fetched (status 403)."] }),
      video(20, 2, { analysisStatus: "unavailable", measurements: {}, access: "metadata_only" }),
      video(20, 2, { origin: "selected_reference", platform: null, permalink: null }),
      video(20, 2, { excludedAt: NOW, excludedBy: "TEST-viewer" }),
      video(20, 2, { publishedAt: null }),
    ];
    const v = profileView(profile(), rows, []);
    expect(v.videos.map((x) => x.id)).toEqual([rows[6].id, rows[5].id, rows[4].id, rows[3].id, rows[2].id, rows[1].id, rows[0].id, rows[7].id]);
    const by = new Map(v.videos.map((x) => [x.id, x]));
    expect(rows.map((r) => by.get(r.id)!.state)).toEqual(["read", "read_in_part", "waiting", "could_not_be_read", "no_file", "read", "read", "read"]);
    expect(v.videos.every((x) => x.stateLabel === VIDEO_STATES[x.state])).toBe(true);
    expect(by.get(rows[5].id)).toMatchObject({ whose: "reference", platform: null });
    expect(by.get(rows[6].id)!.excluded).toBe(true);
    expect(by.get(rows[3].id)).toMatchObject({ notes: ["The file could not be fetched (status 403)."], lengthSec: null });
    expect(by.get(rows[4].id)!.access).toBe("metadata_only");
    expect(by.get(rows[0].id)).toMatchObject({ lengthSec: 20, reasons: ["recent"], kind: null, permalink: rows[0].permalink });
    // The counts are of the rows shown; "counted" is the evidence the patterns rest on (own, read, not excluded, each file once).
    expect(v.counts).toEqual({ own: 7, references: 1, read: 5, excluded: 1, counted: 3 });
  });

  it("a video SOCIA is still reading is waiting, and one read by an older reader is neither read nor counted", () => {
    const rows = [video(20, 2), video(20, 2, { analysisStatus: "processing", measurements: {} }), video(20, 2, { analysisStatus: "outdated" })];
    const v = profileView(profile(), rows, []);
    const by = new Map(v.videos.map((x) => [x.id, x]));
    expect(rows.map((r) => [by.get(r.id)!.state, by.get(r.id)!.stateLabel])).toEqual([["read", "Read"], ["waiting", "Waiting to be read"], ["out_of_date", "Read by an older reader"]]);
    expect(v.counts).toEqual({ own: 3, references: 0, read: 1, excluded: 0, counted: 1 });
  });

  it("the counts are of every row shown: a reference the customer took out is still a reference, and is counted as taken out", () => {
    const rows = [video(20, 2), video(20, 2, { excludedAt: NOW }), video(20, 2, { origin: "selected_reference" }), video(20, 2, { origin: "selected_reference", excludedAt: NOW })];
    expect(profileView(profile(), rows, []).counts).toEqual({ own: 2, references: 2, read: 4, excluded: 2, counted: 1 });
  });

  it("a video's kind says on whose word it is", () => {
    const v = profileView(profile(), [video(20, 2, { format: "TEST talking", formatBasis: "customer" }), video(20, 2, { format: "TEST food", formatBasis: "observed" }), video(20, 2, { format: "TEST stray", formatBasis: "unknown" })], []);
    expect(v.videos.map((x) => x.kind).reverse()).toEqual([{ name: "TEST talking", by: "you" }, { name: "TEST food", by: "socia" }, null]);
  });

  it("patterns are shown as observed, each with its evidence and with what the editor does with it today", () => {
    const rows = [...[20, 21, 19, 20, 22].map((s) => video(s, 2, { format: "TEST talking", formatBasis: "observed" })), ...[60, 62, 58].map((s) => video(s, 6, { format: "TEST food", formatBasis: "customer" }))];
    const v = profileView(profile(), rows, []);
    const length = v.patterns.all.find((p) => p.path === "pacing.durationSec")!;
    expect([length.status, length.seen, length.of, length.agreeing.length + length.differing.length]).toEqual(["observed", 5, 8, 8]);
    // A rule holds a confirmed length (lib/editingKnowledge/lengthAim.ts), but only one the customer stated: a pattern
    // is not, so it is not set by rule, and the mark says why.
    expect(length.support).toMatchObject({ path: "pacing.durationSec", level: "editor_only", capability: "cut_trim_reorder" });
    expect(length.support).toEqual(supportFor("pacing.durationSec", "pattern"));
    expect("rule" in length.support).toBe(false);
    const pace = v.patterns.all.find((p) => p.path === "pacing.cutsPerMin")!;
    expect(pace.support).toMatchObject({ level: "editor_only", capability: "cut_trim_reorder" });
    // No pattern is marked as set on a cut: none is a preference.
    expect(v.patterns.all.every((p) => p.status === "observed" && p.support.level !== "set_by_rule")).toBe(true);
    expect(v.patterns.kinds.map((k) => [k.kind, k.videos, k.byCustomer, k.bySocia])).toEqual([["TEST food", 3, 3, 0], ["TEST talking", 5, 0, 5]]);
    expect(v.patterns.kinds[0].patterns.every((p) => p.support.path === p.path)).toBe(true);
    // What a kind's patterns differ in, and every note, are the ones the patterns were found with: none is dropped.
    const found = patternsByKind(rows);
    expect(found.kinds.some((k) => k.differs.length > 0)).toBe(true);
    expect(v.patterns.kinds.map((k) => [k.kind, k.differs, k.notes])).toEqual(found.kinds.map((k) => [k.kind, k.differs, k.notes]));
    expect(v.patterns.notes).toEqual([...found.all.notes, ...found.notes]);
    expect([found.all.notes.length > 0, found.kinds.some((k) => k.notes.length > 0)]).toEqual([true, true]);
    // The note about videos with no kind is kept too.
    const withStray = [...rows, video(20, 2)];
    const stray = patternsByKind(withStray);
    expect(stray.notes.length).toBe(1);
    expect(profileView(profile(), withStray, []).patterns.notes).toEqual([...stray.all.notes, ...stray.notes]);
    // Nothing has been answered, and a kind's own pattern never carries an answer.
    expect(v.patterns.all.every((p) => p.answer === null)).toBe(true);
    // An answer is a preference made by answering the pattern; it says whether it is about the value the pattern has now.
    const mk = (source: string, value: object) => pref(WS_A, { ...stated, source, category: "pacing", name: "TEST A length", value: value as never });
    const answered = profileView(profile(), rows, [mk(DECISION_SOURCE.confirmed, length.value!)]);
    expect(answered.patterns.all.map((p) => [p.path, p.answer?.standing ?? null, p.answer?.matches ?? null]).filter(([, a]) => a)).toEqual([["pacing.durationSec", "stated", true]]);
    const stale = profileView(profile(), rows, [mk(DECISION_SOURCE.rejected, { pacing: { durationSec: { min: 1, max: 2 } } })]);
    expect(stale.patterns.all.find((p) => p.path === "pacing.durationSec")!.answer).toMatchObject({ standing: "stated", matches: false });
    // A preference the customer wrote themselves about the same thing is theirs, and is not shown as an answer to what SOCIA found.
    for (const source of [DECISION_SOURCE.added, DECISION_SOURCE.changed, "TEST customer instruction"]) {
      expect(profileView(profile(), rows, [mk(source, length.value!)]).patterns.all.every((p) => p.answer === null), source).toBe(true);
    }
    expect(answered.patterns.kinds.flatMap((k) => k.patterns).every((p) => p.answer === null)).toBe(true);
    // Every video a pattern names is one of the videos shown.
    const ids = new Set(v.videos.map((x) => x.id));
    for (const p of v.patterns.all) for (const id of [...p.agreeing, ...p.differing]) expect(ids.has(id)).toBe(true);
  });

  it("preferences keep apart what the customer stated, what they rejected, and what SOCIA only observed, each with what the editor does with it", () => {
    const prefs = [
      pref(WS_A, { ...stated, category: "typography", name: "TEST A serif", value: { typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } } }),
      pref(WS_A, { ...stated, kind: "rejected", category: "animation", name: "TEST A no glitch", value: { animation: { avoidEffects: ["glitch"] } } }),
      pref(WS_A, { kind: "observed", confidence: "low", category: "audio", name: "TEST A music low", value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 1, isSynthetic: true }),
      pref(WS_A, { kind: "inferred", confidence: "low", category: "pacing", name: "TEST A maybe fast", value: { pacing: { rhythm: "fast" } }, source: "TEST guess", isSynthetic: true }),
      pref(WS_A, { ...stated, category: "captions", name: "TEST A removed", value: { captions: { style: "subtitle" } } }, { status: "removed" }),
      pref(WS_A, { ...stated, category: "captions", name: "TEST A superseded", value: { captions: { style: "subtitle" } } }, { status: "superseded" }),
      pref(WS_A, { ...stated, category: "captions", name: "TEST A deprecated", value: { captions: { style: "subtitle" } } }, { status: "deprecated" }),
    ];
    const v = profileView(profile({ confirmedAt: NOW }), [], prefs);
    expect(v.confirmedAt).toBe(NOW);
    expect(v.preferences.map((p) => [p.name, p.standing, p.support.map((m) => [m.path, m.level])])).toEqual([
      ["TEST A serif", "stated", [["typography.font", "set_by_rule"]]],
      ["TEST A no glitch", "rejected", [["animation.avoidEffects", "not_recorded"]]],
      ["TEST A music low", "observed", [["audio.musicVolume", "editor_only"]]],
      ["TEST A maybe fast", "inferred", [["pacing.rhythm", "not_recorded"]]],
    ]);
    expect(v.preferences[0].value).toEqual(prefs[0].value);
    // None of these was made in My Editing Style (their sources are from elsewhere), and the view says so.
    expect(v.preferences.map((p) => p.madeHere)).toEqual([false, false, false, false]);
    const here = profileView(profile(), [], Object.values(DECISION_SOURCE).map((source) => pref(WS_A, { ...stated, source, category: "pacing", name: `TEST ${source}`, value: { pacing: { rhythm: "fast" } } })));
    expect(here.preferences.map((p) => [p.source, p.madeHere])).toEqual(Object.values(DECISION_SOURCE).map((s) => [s, true]));
    // How sure each one is, is the stored word: SOCIA's are never shown as confirmed.
    expect(v.preferences.map((p) => p.confidence)).toEqual(["confirmed", "confirmed", "low", "low"]);
  });

  it("a preference is marked as set by rule only when the customer stated it: the same font held five ways", () => {
    const font = { typography: { font: { category: "serif" as const, weight: 700, match: "exact" as const, supportedFontId: "playfair" as const } } };
    const PROJECT = "00000000-0000-4000-8000-0000000000bb";
    const prefs = [
      pref(WS_A, { ...stated, category: "typography", name: "TEST stated", value: font }),
      pref(WS_A, { ...stated, kind: "temporary", projectId: PROJECT, category: "typography", name: "TEST one project", value: font }),
      pref(WS_A, { ...stated, kind: "rejected", category: "typography", name: "TEST rejected", value: font }),
      pref(WS_A, { kind: "observed", confidence: "high", category: "typography", name: "TEST observed", value: font, source: "TEST scan", observations: 9, isSynthetic: true }),
      pref(WS_A, { kind: "inferred", confidence: "medium", category: "typography", name: "TEST inferred", value: font, source: "TEST guess", isSynthetic: true }),
    ];
    const v = profileView(profile(), [], prefs);
    expect(v.preferences.map((p) => [p.name, p.standing, p.support.map((m) => m.level).join()])).toEqual([
      ["TEST stated", "stated", "set_by_rule"],
      ["TEST one project", "this_project_only", "set_by_rule"],
      ["TEST rejected", "rejected", "editor_only"],
      ["TEST observed", "observed", "editor_only"],
      ["TEST inferred", "inferred", "editor_only"],
    ]);
    const says = v.preferences.map((p) => p.support[0].says);
    expect(says[0]).toBe("A rule sets this on a cut from a confirmed preference.");
    expect(says[1]).toBe("A rule sets this on a cut from a confirmed preference. This one is an instruction for one project, so it is set on that project's cuts only.");
    expect(says[2]).toBe("A rule sets this on a cut only from a preference the customer stated or confirmed. This one is a rejection, so nothing is set from it. On a cut it applies to, the editing model is told to avoid it, and a source of the same or lower priority that says the same thing is not used.");
    expect(says[3]).toBe("A rule sets this on a cut only from a preference the customer stated or confirmed. This one is what SOCIA observed and the customer has not confirmed, so no rule sets it. It can reach the editing model as knowledge, which is not the same as setting it.");
    expect(says[4]).toBe("A rule sets this on a cut only from a preference the customer stated or confirmed. This one is what SOCIA inferred and the customer has not confirmed, so no rule sets it. It can reach the editing model as knowledge, which is not the same as setting it.");
    // Away from a rule's path the mark is the path's own, whoever holds the value.
    expect(new Set(v.preferences.map((p) => p.support[0].capability)).size).toBe(1);
  });

  it("the run is shown as the run's own view shows it; when a study ended is said in one place, the run's", () => {
    const p = profile({ analysisStatus: "failed", analysisError: "TEST the run stopped", analysisFinishedAt: "2026-12-01T10:00:00.000Z" });
    const v = profileView(p, [], []);
    expect([v.run.status, v.run.problem, v.run.finishedAt]).toEqual(["failed", "TEST the run stopped", "2026-12-01T10:00:00.000Z"]);
    // A study under way after an earlier one: the earlier end time is not kept, and the view does not offer a
    // second field that would read as "never studied" beside the earlier study's videos.
    const again = profileView(profile({ analysisStatus: "running", analysisFinishedAt: null }), [video(20, 2)], []);
    expect([again.run.underWay, again.run.finishedAt, again.counts.read]).toEqual([true, null, 1]);
    expect(Object.keys(again).sort()).toEqual(["beside", "confirmedAt", "counts", "patterns", "preferences", "run", "seen", "told", "videos"]);
  });
});
