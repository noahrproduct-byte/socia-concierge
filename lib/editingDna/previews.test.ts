// D3 visual previews (./previews.ts), pure: what a screen is given to draw beside a finding or a preference. The
// bars and the shot rows show only what was measured; the caption sample shows only what a cut would carry. Every
// record is synthetic ("TEST"). No model, no file, no database.

import { describe, expect, it } from "vitest";
import { kindScope } from "@/lib/editingKnowledge/kindScope";
import { pref, stated, WS_A } from "@/lib/editingKnowledge/testFixtures";
import type { Preference } from "@/lib/editingKnowledge/types";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import { DECISION_SOURCE } from "./answers";
import { PACE, paceOf, shotsOf } from "./pace";
import { MAX_DRAWN_SHOTS, PREVIEW_SAYS, SAMPLE_LINE, shotRowsOf, type BarPreview, type CaptionPreview, type Preview, type Previews, type ShotRow, type ShotsPreview } from "./previews";
import { profileView } from "./profileView";
import { seenFindingsFrom } from "./seenFindings";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { VISUAL_NOTES } from "./visualPatterns";
import { freshProgress, type DnaProfile, type DnaVideo, type Measurements } from "./types";

const NOW = "2026-12-06T15:00:00.000Z";
const DAY = 86_400_000;
let n = 0;
const profile = (over: Partial<DnaProfile> = {}): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: null, confirmedBy: null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW, ...over,
});
/** A stored video of the brand, cut every `every` seconds. Synthetic ("TEST"). */
const video = (secs: number, every: number, over: Partial<DnaVideo> = {}, m: Partial<Measurements> = {}): DnaVideo => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => Math.round((i + 1) * every * 100) / 100);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const measurements: Measurements = { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((secs / (cutTimes.length + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? secs, ...m };
  return {
    id, userId: "TEST-owner", workspaceId: WS_A, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: `TESTFP${String(n).padStart(58, "0")}`, permalink: `https://www.instagram.com/reel/TEST${n}/`,
    publishedAt: new Date(Date.UTC(2026, 9, 1) + n * DAY).toISOString(), label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: { views: 1200 }, metricsAt: NOW, performance: "typical", format: null, formatBasis: "unknown", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: [], cost: { seconds: 1.5, bytes: 1000 }, isSynthetic: true,
    excludedAt: null, excludedBy: null, version: 1, createdAt: new Date(Date.UTC(2026, 10, 1) + n * 1000).toISOString(), updatedAt: NOW, ...over,
  };
};
const bar = (p: Preview | undefined): BarPreview => { expect(p?.kind).toBe("bar"); return p as BarPreview; };
/** One pace finding's shot rows as drawn: its sentence, and each listed video's strip (held once, under `strips`) with whether it agrees. */
const shotsAt = (all: Previews | undefined, key: string): { says: string; rows: ShotRow[] } => { const p = all?.[key]; expect(p?.kind).toBe("shots"); return { says: (p as ShotsPreview).says, rows: shotRowsOf(all, key) }; };
const caption = (p: Preview | undefined): CaptionPreview => { expect(p?.kind).toBe("caption"); return p as CaptionPreview; };

/** A captions answer as My editing style saves it: stated, confirmed, made there. */
const answer = (seen: Record<string, string>, over: Partial<Preference> = {}, input: Record<string, unknown> = {}) =>
  pref(WS_A, { ...stated, category: "captions", name: "TEST captions as seen", value: { captions: { seen: { weight: "bold", ...seen } } } as never, source: DECISION_SOURCE.confirmed, ...input } as never, over);
const tp = (property: string, value: string): TextPattern => ({
  role: "caption", property, what: `TEST ${property}`, status: "observed", usual: true, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});
const seenOf = (parts: Record<string, string>) => seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns: Object.entries(parts).map(([k, v]) => tp(k, v)), notes: [TEXT_NOTES.basis] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.basis] });

describe("the range bar", () => {
  it("draws exactly the videos the finding counted, each where its number is, with both ends labelled by real numbers", () => {
    const rows = [20, 21, 19, 20, 40].map((s) => video(s, 2));
    const v = profileView(profile(), rows, []);
    const length = v.patterns.all.find((p) => p.path === "pacing.durationSec")!;
    const b = bar(v.previews?.["pattern:pacing.durationSec"]);
    expect(b.of).toBe("pattern");
    expect(b.marks.filter((m) => m.agrees).map((m) => m.id).sort()).toEqual([...length.agreeing].sort());
    expect(b.marks.filter((m) => !m.agrees).map((m) => m.id).sort()).toEqual([...length.differing].sort());
    // No axis from zero: the ends are the lowest and the highest number drawn (a mark or a band end).
    expect(b.ends.min).toEqual({ value: 15, label: "15" });
    expect(b.ends.max).toEqual({ value: 40, label: "40" });
    expect(b.band).toEqual({ min: 15, max: 25, from: 0, to: 0.4 });
    expect(b.marks.find((m) => m.value === 40)).toMatchObject({ at: 1, agrees: false, label: expect.stringMatching(/^TEST video/) });
    expect(b.marks.every((m) => m.at >= 0 && m.at <= 1)).toBe(true);
    expect(b.says).toBe("Each mark is one measured video. The shaded band is 15 to 25 seconds, the range SOCIA counts as agreeing.");
    // What is said of the videos is their own lowest and highest (19 and 40), never a band end no video has (15).
    expect(b.label).toBe("5 measured videos, from 19 to 40 seconds. 4 are inside the shaded band, 15 to 25, and 1 outside it.");
  });

  it("review: a preference's label says the videos' own span, never the range's end; one set aside, or one project's, gets no bar", () => {
    const rows = [20, 21, 19, 20, 22].map((s) => video(s, 2));
    const far = pref(WS_A, { ...stated, category: "pacing", name: "TEST far range", value: { pacing: { durationSec: { min: 50, max: 60 } } }, source: "TEST customer instruction" } as never);
    const b = bar(profileView(profile(), rows, [far]).previews?.[`pref:${far.id}`]);
    expect(b.label).toBe("Your range, 50 to 60 seconds. 5 measured videos, from 19 to 22: 0 are inside your range and 5 outside it.");
    // The scale still runs to the range, so the outlined band is on it.
    expect([b.ends.min.value, b.ends.max.value]).toEqual([19, 60]);
    // Set aside: on its way out, not called "your range".
    const mark = { preferenceId: far.id, reason: "removed", replacedBy: null, at: NOW, by: "TEST" } as never;
    expect(profileView(profile({ confirmedAt: NOW }), rows, [far], [mark]).previews?.[`pref:${far.id}`]).toBeUndefined();
    // One project's (only a temporary preference names a project, and only an explicit one gets a bar): no bar.
    const project = { ...far, id: "00000000-0000-4000-8000-0000000000ab", kind: "temporary" as const, projectId: "00000000-0000-4000-8000-0000000000aa" };
    expect(profileView(profile(), rows, [project]).previews?.[`pref:${project.id}`]).toBeUndefined();
  });

  it("review: a video's strip is held once for the page, whichever findings list it", () => {
    const rows = Array.from({ length: 8 }, (_, i) => video(60 + i, 1));
    const p = profileView(profile(), rows, []).previews!;
    const lists = Object.entries(p).filter(([k]) => k.startsWith("shots:"));
    expect(lists.length).toBeGreaterThan(1);
    // No list carries blocks; the strips do, once for each video.
    for (const [, v] of lists) expect(JSON.stringify(v)).not.toContain("blocks");
    const strips = p.strips;
    expect(strips?.kind).toBe("strips");
    if (strips?.kind === "strips") expect(Object.keys(strips.of).sort()).toEqual(rows.map((r) => r.id).sort());
    // And every list still draws its own videos, each with whether it agrees.
    for (const [k, v] of lists) if (v.kind === "shots") expect(shotRowsOf(p, k).map((r) => [r.id, r.agrees])).toEqual(v.rows.map((r) => [r.id, r.agrees]));
  });

  it("a duplicate file is one mark", () => {
    const rows = [20, 21, 19].map((s) => video(s, 2));
    const twice = video(20, 2, { fingerprint: rows[0].fingerprint, createdAt: "2026-12-01T00:00:00.000Z" });
    const v = profileView(profile(), [...rows, twice], []);
    const b = bar(v.previews?.["pattern:pacing.durationSec"]);
    expect(b.marks).toHaveLength(3);
    expect(new Set(b.marks.map((m) => m.id)).size).toBe(3);
  });

  it("a missing value is never a zero and never a mark", () => {
    const rows = [...[20, 21, 19, 20].map((s) => video(s, 2, {}, { loudnessLufs: -14 })), video(20, 2)];
    const v = profileView(profile(), rows, []);
    const loud = bar(v.previews?.["pattern:audio.loudnessLufs"]);
    expect(loud.marks).toHaveLength(4);
    expect(loud.marks.map((m) => m.id)).not.toContain(rows[4].id);
    expect(loud.marks.every((m) => m.value === -14)).toBe(true);
    // Nothing measured as 0 appears anywhere a mark is.
    const length = bar(v.previews?.["pattern:pacing.durationSec"]);
    expect(length.marks.some((m) => m.value === 0)).toBe(false);
    // A video with no length at all has no mark, and is not drawn at 0.
    const noLength = profileView(profile(), [...[20, 21, 19].map((s) => video(s, 2)), video(20, 2, {}, { durationSec: undefined })], []);
    expect(bar(noLength.previews?.["pattern:pacing.durationSec"]).marks).toHaveLength(3);
    expect(bar(noLength.previews?.["pattern:pacing.durationSec"]).ends.min.value).toBeGreaterThan(0);
  });

  it("nothing is drawn under three measured videos, for a finding or for the customer's own range", () => {
    const own = pref(WS_A, { ...stated, category: "pacing", name: "TEST length", value: { pacing: { durationSec: { min: 10, max: 30 } } }, source: DECISION_SOURCE.added });
    const v = profileView(profile(), [video(20, 2), video(21, 2)], [own]);
    expect(v.previews).toBeUndefined();
    expect(profileView(null, [], [])).not.toHaveProperty("previews");
  });

  it("the customer's own range: an outlined band, the measured videos, inside or outside it", () => {
    const rows = [12, 20, 21, 19, 35].map((s) => video(s, 2));
    const own = pref(WS_A, { ...stated, category: "pacing", name: "TEST length", value: { pacing: { durationSec: { min: 18, max: 22 } } }, source: DECISION_SOURCE.added });
    const b = bar(profileView(profile(), rows, [own]).previews?.[`pref:${own.id}`]);
    expect(b.of).toBe("preference");
    expect(b.band).toEqual({ min: 18, max: 22, from: expect.any(Number), to: expect.any(Number) });
    expect(b.marks.filter((m) => m.agrees).map((m) => m.value).sort()).toEqual([19, 20, 21]);
    expect(b.ends).toEqual({ min: { value: 12, label: "12" }, max: { value: 35, label: "35" } });
    expect(b.says).toBe("The outlined band is your range, 18 to 22 seconds. Each mark is one video SOCIA measured. This shows what was measured in your videos, not what a new cut will run.");
    expect(b.label).toBe("Your range, 18 to 22 seconds. 5 measured videos, from 12 to 35: 3 are inside your range and 2 outside it.");
    // Not for SOCIA's own note, a rejection, or one for some platforms only.
    for (const other of [
      pref(WS_A, { kind: "observed", confidence: "high", source: "TEST scan", observations: 9, isSynthetic: true, category: "pacing", name: "TEST seen length", value: { pacing: { durationSec: { min: 18, max: 22 } } } }),
      pref(WS_A, { ...stated, kind: "rejected", category: "pacing", name: "TEST no", value: { pacing: { durationSec: { min: 18, max: 22 } } } }),
      pref(WS_A, { ...stated, category: "pacing", name: "TEST tiktok", value: { pacing: { durationSec: { min: 18, max: 22 } } }, platforms: ["tiktok"] }),
    ]) expect(profileView(profile(), rows, [other]).previews?.[`pref:${other.id}`]).toBeUndefined();
  });

  it("a kind's own pattern has no preview: every key is a brand-wide finding's", () => {
    const rows = [
      ...[10, 11, 10].map((s) => video(s, 2, { format: "talking_head", formatBasis: "customer" })),
      ...[30, 31, 30].map((s) => video(s, 3, { format: "tutorial", formatBasis: "customer" })),
    ];
    const v = profileView(profile(), rows, []);
    expect(v.patterns.kinds.some((k) => k.patterns.length)).toBe(true);
    const keys = Object.keys(v.previews ?? {});
    const brand = v.patterns.all.map((p) => p.path);
    expect(keys.filter((k) => k.startsWith("pattern:")).sort()).toEqual(brand.map((p) => `pattern:${p}`).sort());
    expect(keys.every((k) => /^(pattern|shots):/.test(k) || k === "strips")).toBe(true);
    expect(bar(v.previews?.["pattern:pacing.durationSec"]).marks).toHaveLength(6);
  });
});

describe("the shot rows", () => {
  it("only under pacing findings other than the length; one row per counted video; the shots fill the length", () => {
    const rows = [20, 21, 19, 20].map((s) => video(s, 2.5));
    const v = profileView(profile(), rows, [], [], [], null);
    expect(v.previews?.["shots:pacing.durationSec"]).toBeUndefined();
    expect(Object.keys(v.previews ?? {}).filter((k) => k.startsWith("shots:")).every((k) => k.slice(6).startsWith("pacing."))).toBe(true);
    const s = shotsAt(v.previews, "shots:pacing.avgShotSec");
    expect(s.says).toBe(PREVIEW_SAYS.shots);
    const avg = v.patterns.all.find((p) => p.path === "pacing.avgShotSec")!;
    expect(s.rows.map((r) => r.id)).toEqual([...avg.agreeing, ...avg.differing]);
    for (const r of s.rows) {
      expect(r.drawn).toBe(true);
      if (!r.drawn) continue;
      const sum = r.blocks.reduce((a, b) => a + b.width, 0);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-3);
      r.blocks.forEach((b, i) => { if (i) expect(Math.abs(b.start - (r.blocks[i - 1].start + r.blocks[i - 1].width))).toBeLessThan(1e-3); });
      expect(r.blocks[0].start).toBe(0);
      const video_ = rows.find((x) => x.id === r.id)!;
      expect(r.blocks).toHaveLength(video_.measurements.cutTimes!.length + 1);
      expect(r.aria).toBe(`${r.blocks.length} shots over ${video_.measurements.durationSec} seconds.`);
    }
  });

  it("a partial scan, cut times not kept, or too many shots: the row says so and draws nothing", () => {
    const partial = video(20, 2, {}, { cutScanSec: 12 });
    const noTimes = video(20, 2, {}, { cutTimes: undefined });
    const many = video(160, 1);
    const rows = [video(20, 2), video(21, 2), video(19, 2), partial, noTimes, many];
    const s = shotsAt(profileView(profile(), rows, []).previews, "shots:pacing.cutsPerMin");
    const by = new Map(s.rows.map((r) => [r.id, r]));
    // cutsPerMin is measured for a video whose times were not kept; the partial scan has no rate, so it is no row here.
    expect(by.has(partial.id)).toBe(false);
    expect(by.get(noTimes.id)).toMatchObject({ drawn: false, says: PREVIEW_SAYS.shotsNotDrawn.cuts });
    expect(by.get(many.id)).toMatchObject({ drawn: false, says: PREVIEW_SAYS.shotsNotDrawn.many });
    // One scale of time for every strip: the longest drawn video is the whole width and each other is its share of
    // it; a video that is not drawn does not set the scale (the 160 s one here does not shrink the others).
    const drawn = s.rows.filter((r) => r.drawn);
    const sec = (id: string) => rows.find((x) => x.id === id)!.measurements.durationSec!;
    const longest = Math.max(...drawn.map((r) => sec(r.id)));
    expect(longest).toBe(21);
    for (const r of drawn) if (r.drawn) expect(r.span).toBeCloseTo(sec(r.id) / longest, 3);
    expect(drawn.some((r) => r.drawn && r.span === 1)).toBe(true);
    // The opening shot is measured over a whole scan only, so a partial scan's row is under no finding either; its
    // state is still "not drawn" by shotsOf itself.
    expect(shotsOf(partial.measurements)).toBeNull();
    expect(shotsOf(noTimes.measurements)).toBeNull();
    expect(shotsOf(many.measurements)!.length).toBeGreaterThan(MAX_DRAWN_SHOTS);
  });

  it("shotsOf is the rule the spread of shot lengths is worked out by", () => {
    const cases: Measurements[] = [
      { durationSec: 20, cutTimes: [2, 5, 9, 14], cuts: 4 },
      { durationSec: 10, cutTimes: [0, 3, 3, 7], cuts: 4 },
      { durationSec: 10, cutTimes: [4, 10.2], cuts: 2, avgShotSec: 3.4 },
      { durationSec: 8, cutTimes: [], cuts: 0 },
    ];
    for (const m of cases) {
      const shots = shotsOf(m)!.map((s) => s.sec);
      const pace = paceOf(m);
      if (shots.length < PACE.minShotsForSpread) { expect(pace.shotLengthCv).toBeUndefined(); continue; }
      const mean = shots.reduce((a, b) => a + b, 0) / shots.length;
      const sd = Math.sqrt(shots.reduce((a, s) => a + (s - mean) ** 2, 0) / shots.length);
      expect(pace.shotLengthCv).toBe(Math.round((sd / mean) * 100) / 100);
    }
    // A last cut a little after the stated length: the shot before it ends at that cut, and none comes after it.
    expect(shotsOf({ durationSec: 10, cutTimes: [4, 10.2], cuts: 2 })).toEqual([{ start: 0, sec: 4 }, { start: 4, sec: expect.closeTo(6.2, 9) }]);
  });
});

describe("the caption sample", () => {
  it("from a confirmed answer: the editor's starting captions, and the same line with what the rule sets", () => {
    const a = answer({ position: "top", highlight: "none" });
    const unconfirmed = caption(profileView(profile(), [], [a]).previews?.[`pref:${a.id}`]);
    if (!unconfirmed.drawn) throw new Error("expected a drawn sample");
    expect(unconfirmed.before).toEqual(DEFAULT_STYLE);
    expect(unconfirmed.words).toBe(SAMPLE_LINE.words);
    expect(unconfirmed.after).toEqual({ ...DEFAULT_STYLE, captions: { ...DEFAULT_STYLE.captions, position: "top" } });
    expect(unconfirmed.emphasis).toEqual({ before: [SAMPLE_LINE.key], after: [] });
    expect(unconfirmed.sets).toEqual(["captions at the top", "no key words highlighted"]);
    expect(unconfirmed.says).toBe("Left: the editor's starting captions. Right: the same line with what a rule would set from this answer, depending on the cut: captions at the top; no key words highlighted. The words are a sample, not from your videos. The typeface, size and edge are the editor's, not what was seen in your videos.");
    // On a confirmed profile a cut reads it: "sets".
    const confirmed = caption(profileView(profile({ confirmedAt: NOW }), [], [a]).previews?.[`pref:${a.id}`]);
    expect(confirmed.says).toMatch(/what a rule sets from this answer/);
  });

  it("a box: the edge is not said to be the editor's, because the box is what is drawn", () => {
    const a = answer({ background: "box" });
    const c = caption(profileView(profile(), [], [a]).previews?.[`pref:${a.id}`]);
    expect(c).toMatchObject({ drawn: true, sets: ["captions on a box"] });
    expect(c.says).toMatch(/The typeface and size are the editor's/);
  });

  it("where the rule changes nothing visible, that is said and nothing is drawn", () => {
    const a = answer({ background: "none" });
    expect(profileView(profile(), [], [a]).previews?.[`pref:${a.id}`]).toEqual({ kind: "caption", drawn: false, says: PREVIEW_SAYS.captionNothing });
  });

  it("two pictures that would be the same are not drawn: a key word highlighted in the colour the captions start with", () => {
    // The sample line starts with one key word in the editor's starting highlight colour. A rule that sets exactly that changes no pixel.
    const same = answer({ highlight: "color", highlightColor: DEFAULT_STYLE.captions.highlight! });
    expect(profileView(profile(), [], [same]).previews?.[`pref:${same.id}`]).toEqual({ kind: "caption", drawn: false, says: PREVIEW_SAYS.captionNothing });
    // A colour the eye cannot tell from the starting one (within the counting rule's distance): said, not drawn.
    const near = answer({ highlight: "color", highlightColor: "#ffd400" });
    expect(profileView(profile(), [], [near]).previews?.[`pref:${near.id}`]).toEqual({ kind: "caption", drawn: false, says: PREVIEW_SAYS.captionNear });
    // Another colour is a picture that differs, and is drawn.
    const other = answer({ highlight: "color", highlightColor: "#33cc66" });
    const c = caption(profileView(profile(), [], [other]).previews?.[`pref:${other.id}`]);
    expect(c.drawn).toBe(true);
    if (c.drawn) expect([c.before.captions.highlight === c.after.captions.highlight, c.after.captions.highlight]).toEqual([false, "#33cc66"]);
  });

  it("nothing where nothing is carried: saved captions, a kind scope, a platform scope, a rejection, SOCIA's note, another preference in the way, one set aside", () => {
    const seen = { position: "top" };
    const cases: { prefs: Preference[]; saved?: boolean; marks?: Parameters<typeof profileView>[3] }[] = [
      { prefs: [answer(seen)], saved: true },
      { prefs: [answer(seen, {}, { formats: [kindScope("TEST talking")] })] },
      { prefs: [answer(seen, {}, { platforms: ["tiktok"] })] },
      { prefs: [answer(seen, {}, { kind: "rejected", source: DECISION_SOURCE.rejected })] },
      { prefs: [answer(seen, {}, { kind: "observed", confidence: "high", source: "TEST scan", observations: 9 })] },
      { prefs: [answer(seen), pref(WS_A, { ...stated, category: "captions", name: "TEST bottom", value: { captions: { placement: { slot: "bottom" } } } })] },
    ];
    for (const c of cases) {
      const v = profileView(profile(), [], c.prefs, [], [], null, c.saved ?? false);
      expect(v.previews?.[`pref:${c.prefs[0].id}`]).toBeUndefined();
    }
    const a = answer(seen);
    const marked = profileView(profile(), [], [a], [{ preferenceId: a.id, reason: "removed", replacedBy: null, setBy: "TEST-owner", at: NOW }]);
    expect(marked.previews?.[`pref:${a.id}`]).toBeUndefined();
  });

  it("a finding: what the answer would carry, as an if", () => {
    const seen = seenOf({ position: "top", background: "box" });
    const v = profileView(profile(), [], [], [], [], seen, false);
    const c = caption(v.previews?.["seen:captions.seen"]);
    expect(c).toMatchObject({ drawn: true, sets: ["captions at the top", "captions on a box"] });
    expect(c.says).toMatch(/^Left: the editor's starting captions\. Right: the same line with what a rule would set if you say this is your style, depending on the cut: captions at the top; captions on a box\./);
    // With captions saved for the brand's videos, nothing would be carried, so nothing is drawn.
    expect(profileView(profile(), [], [], [], [], seen, true).previews).toBeUndefined();
  });
});

describe("the words", () => {
  const every = (p: Preview): string[] => p.kind === "bar" ? [p.says, p.label] : p.kind === "shots" ? [p.says] : p.kind === "strips" ? Object.values(p.of).map((r) => (r.drawn ? r.aria : r.says)) : p.drawn ? [p.says, ...p.sets] : [p.says];
  it("every sentence is in sentence case and has no em dash", () => {
    const rows = [...[20, 21, 19, 20].map((s) => video(s, 2, {}, { loudnessLufs: -14, brightness: 0.5, contrast: 0.4, saturation: 0.3, warmth: 0.01 })), video(160, 1), video(20, 2, {}, { cutTimes: undefined })];
    const own = pref(WS_A, { ...stated, category: "pacing", name: "TEST length", value: { pacing: { durationSec: { min: 18, max: 22 } } }, source: DECISION_SOURCE.added });
    const a = answer({ position: "middle", background: "pill", highlight: "color", highlightColor: "#33cc66" });
    const v = profileView(profile(), rows, [own, a], [], [], seenOf({ position: "top" }), false);
    const said = Object.values(v.previews ?? {}).flatMap(every);
    const fixed = [PREVIEW_SAYS.findingNoBand, PREVIEW_SAYS.shots, PREVIEW_SAYS.captionNothing, PREVIEW_SAYS.captionNear, ...Object.values(PREVIEW_SAYS.shotsNotDrawn)];
    const sentences = [...said.filter((s) => /[.!?]$/.test(s) && s.includes(" ")), ...fixed];
    expect(sentences.length).toBeGreaterThan(20);
    for (const s of sentences) {
      expect(s).not.toMatch(/—/);
      expect(s.charAt(0)).toMatch(/[A-Z0-9]/);
      // No capital inside a sentence other than a name, a unit, or the start of the next sentence.
      for (const word of s.split(/\s+/).slice(1)) if (/^[A-Z][a-z]/.test(word)) expect(["SOCIA", "Each", "The", "Width", "No", "This", "Right:", "Your", "LUFS"].concat(s.split(/[.:]\s+/).map((x) => x.split(" ")[0]))).toContain(word);
    }
  });
});
