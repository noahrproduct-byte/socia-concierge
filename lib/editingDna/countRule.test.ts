// countNear (./countRule.ts), taken out of ./patterns.ts for the numbers counted from a transcript: the measured
// patterns are what they were before it moved. The function below is patternsFrom as it stood at e7dab353, kept here
// word for word but for its name, as the reference; every input is made up from a seeded generator ("TEST").

import { describe, expect, it } from "vitest";
import { styleSpec } from "@/lib/editingKnowledge/style";
import { countNear } from "./countRule";
import { MEASURES, PATTERN_NOTES, PATTERN_RULE, confidenceOf, patternsFrom, type BrandPatterns, type MeasuredVideo, type ObservedPattern } from "./patterns";
import type { Measurements } from "./types";

// --- patternsFrom at e7dab353 (the reference) -------------------------------------------------------------------------
type Range = { min: number; max: number };
const r2 = (n: number) => Math.round(n * 100) / 100;
const up2 = (n: number) => Math.ceil(n * 100 - 1e-6) / 100 + 0;
const down2 = (n: number) => Math.floor(n * 100 + 1e-6) / 100 + 0;
const median = (sorted: number[]): number => (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
function grouped(notes: string[], short: Map<string, number[]>): string[] {
  const counts = short.get("picture") ?? [];
  const all = MEASURES.filter((m) => m.group === "picture");
  if (counts.length !== all.length || new Set(counts).size !== 1) return notes;
  const theirs = new Set(all.map((m) => PATTERN_NOTES.tooFew(m.what, counts[0])));
  let said = false;
  return notes.flatMap((n) => {
    if (!theirs.has(n)) return [n];
    if (said) return [];
    said = true;
    return [PATTERN_NOTES.tooFew(PATTERN_NOTES.picture, counts[0])];
  });
}
function referencePatternsFrom(videos: MeasuredVideo[]): BrandPatterns {
  if (!videos.length) return { videos: 0, patterns: [], notes: [PATTERN_NOTES.noVideos, PATTERN_NOTES.onlyPace] };
  const patterns: ObservedPattern[] = [];
  const notes: string[] = [];
  const short = new Map<string, number[]>();
  for (const measure of MEASURES) {
    const scale = measure.scale;
    const valid = (n: number) => Number.isFinite(n) && (scale ? n >= scale.min && n <= scale.max : n >= 0);
    const had = videos.flatMap((v) => { const n = measure.of(v.measurements); return typeof n === "number" && valid(n) ? [{ id: v.id, publishedAt: v.publishedAt, n }] : []; });
    if (had.length < PATTERN_RULE.minVideos) {
      if (measure.group) short.set(measure.group, [...(short.get(measure.group) ?? []), had.length]);
      notes.push(PATTERN_NOTES.tooFew(measure.what, had.length));
      continue;
    }
    const sorted = had.map((x) => x.n).sort((a, b) => a - b);
    const middle = median(sorted);
    const typical = r2(middle);
    const range: Range = scale
      ? { min: Math.max(scale.min, up2(middle - scale.near)), max: Math.min(scale.max, down2(middle + scale.near)) }
      : { min: up2(middle * (1 - PATTERN_RULE.tolerance)), max: down2(middle * (1 + PATTERN_RULE.tolerance)) };
    const either = scale ? `${scale.near} either side of the middle` : "a quarter either side of the middle";
    const agrees = (n: number) => n >= range.min && n <= range.max;
    const agreeing = had.filter((x) => agrees(x.n));
    const differing = had.filter((x) => !agrees(x.n));
    const share = agreeing.length / had.length;
    const usual = share >= PATTERN_RULE.usualShare;
    const spread = { min: r2(sorted[0]), max: r2(sorted[sorted.length - 1]) };
    const when = (x: { publishedAt: string | null }) => Date.parse(x.publishedAt ?? "");
    const dated = had.filter((x) => Number.isFinite(when(x))).sort((a, b) => when(b) - when(a) || (a.id < b.id ? -1 : 1));
    const newest = dated.slice(0, Math.ceil(dated.length / 3));
    const recent = dated.length >= 3 ? { seen: newest.filter((x) => agrees(x.n)).length, of: newest.length } : null;
    const count = `${agreeing.length} of ${had.length} videos`;
    const within = range.min > range.max ? "none is within a quarter of the middle value"
      : `${agreeing.length} ${agreeing.length === 1 ? "is" : "are"} between ${range.min} and ${range.max}, ${either}`;
    const fits = usual ? styleSpec.safeParse(measure.value(range)) : null;
    patterns.push({
      path: measure.path, what: measure.what, status: "observed", usual,
      value: fits?.success ? fits.data : null,
      typical, range, spread,
      seen: agreeing.length, of: had.length,
      confidence: confidenceOf(had.length, share),
      agreeing: agreeing.map((x) => x.id), differing: differing.map((x) => x.id),
      recent,
      says: usual
        ? `${measure.usual(range)} in ${count}.`
        : `No usual value for ${measure.what}: it ranges from ${spread.min} to ${spread.max} across ${had.length} videos, and ${within}.`,
    });
  }
  return { videos: videos.length, patterns, notes: [...grouped(notes, short), PATTERN_NOTES.onlyPace] };
}
// ----------------------------------------------------------------------------------------------------------------------

/** A small seeded generator (mulberry32), so every run sees the same inputs. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Made-up measurements: some near one another, some spread, some missing, some at the ends of a scale, some tiny. */
function videosFor(seed: number): MeasuredVideo[] {
  const r = rng(seed);
  const n = Math.floor(r() * 14);
  const centre = 5 + r() * 60;
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  return Array.from({ length: n }, (_, i) => {
    const near = r() < 0.6;
    const durationSec = r() < 0.05 ? 0.01 : Math.round((near ? centre * (0.85 + r() * 0.3) : 1 + r() * 120) * 100) / 100;
    const k = Math.floor(r() * 20);
    const cutTimes = Array.from({ length: k }, () => Math.round(r() * durationSec * 100) / 100).sort((a, b) => a - b);
    const m: Measurements = { durationSec };
    if (r() < 0.85) Object.assign(m, { cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((durationSec / (k + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? durationSec });
    if (r() < 0.15) m.cutScanSec = durationSec / 2;
    if (r() < 0.7) Object.assign(m, { brightness: pick([0, 1, Math.round(r() * 100) / 100]), contrast: Math.round(r() * 100) / 100, saturation: Math.round(r() * 100) / 100, warmth: Math.round((r() * 2 - 1) * 100) / 100 });
    if (r() < 0.7) m.loudnessLufs = pick([-70, 5, Math.round((-40 + r() * 35) * 10) / 10]);
    const day = 1 + Math.floor(r() * 28);
    return { id: `TEST-${seed}-${i}`, publishedAt: r() < 0.8 ? `2026-11-${String(day).padStart(2, "0")}T12:00:00.000Z` : null, measurements: m };
  });
}

describe("countNear, taken out of patterns.ts", () => {
  it("the measured patterns are exactly what they were before, for 400 made-up brands", () => {
    let counted = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const videos = videosFor(seed);
      const now = patternsFrom(videos);
      expect(now, `seed ${seed}`).toEqual(referencePatternsFrom(videos));
      counted += now.patterns.length;
    }
    // The inputs reach the counting: not every brand is too small to have a pattern.
    expect(counted).toBeGreaterThan(400);
  });

  it("a quarter either side of the middle, or a fixed distance inside a scale's ends; agreement is the range as stated", () => {
    const had = [10, 11, 12, 20, 9].map((n, i) => ({ id: `TEST-${i}`, publishedAt: null, n }));
    expect(countNear(had)).toMatchObject({ typical: 11, range: { min: 8.25, max: 13.75 }, spread: { min: 9, max: 20 }, share: 0.8, usual: true, recent: null });
    expect(countNear(had).differing.map((x) => x.id)).toEqual(["TEST-3"]);
    const shares = [0.02, 0.05, 0.1, 0.5].map((n, i) => ({ id: `TEST-${i}`, publishedAt: `2026-11-0${i + 1}T00:00:00.000Z`, n }));
    expect(countNear(shares, { near: 0.15, min: 0, max: 1 })).toMatchObject({ range: { min: 0, max: 0.22 }, usual: true, share: 0.75, recent: { seen: 1, of: 2 } });
    // A middle value too small for any two-place value within a quarter of it: no range, nothing agrees.
    expect(countNear([0.001, 0.001, 0.001].map((n, i) => ({ id: `TEST-${i}`, publishedAt: null, n })))).toMatchObject({ range: { min: 0.01, max: 0 }, usual: false, share: 0 });
  });
});
