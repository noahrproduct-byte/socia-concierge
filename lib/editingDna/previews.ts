// Visual previews for My editing style (Phase 3, D3): what a person sees beside a finding or a preference, as
// numbers a screen draws without any arithmetic of its own. Pure: no model, no file, no database, no env. Everything
// comes from what profileView already has.
//
// Three previews, and what each may show:
//   - The range bar (`pattern:<path>`, `pref:<id>`): every measured video as a mark on a scale whose two ends are
//     the lowest and the highest number drawn (no axis from zero), and a band: the range SOCIA counts as agreeing,
//     or the customer's own range. The marks are exactly the videos the pattern counted (./patterns.ts: each file
//     once, the same reading, the same measure), so a video with no value has no mark and is never a zero. Nothing
//     is drawn where there is no pattern (fewer than PATTERN_RULE.minVideos measured videos).
//   - The shot rows (`shots:<path>`): under a pacing finding other than the length, one row per video the finding
//     counted, each shot a block whose width is its time, from ./pace.ts shotsOf (the rule the spread of shot
//     lengths is worked out by). A video whose cuts SOCIA does not all have is a row that says so.
//   - The caption sample (`seen:captions.seen`, `pref:<id>`): the one preview of what SOCIA would make. Only what a
//     cut would carry (lib/editingKnowledge/conflicts.ts carriedFrom, asked with the same arguments the level is),
//     decided by the cut's own resolveConflicts, set by the cut's own personalizeEdl on a fixed sample line in the
//     editor's starting look (lib/studioClips/style.ts DEFAULT_STYLE). Nothing where nothing is carried.
// Bars and rows show what was measured in the brand's videos, never what a new cut will run.
//
// Every sentence a person reads is in PREVIEW_SAYS and is carried in the preview itself, so a screen needs no runtime
// import from here (this file reaches the cut's rules, and through them modules a browser bundle must not take: a
// client component imports its types only).

import { carriedFrom, resolveConflicts, type CarrySource } from "@/lib/editingKnowledge/conflicts";
import { personalizeEdl } from "@/lib/editingKnowledge/personalize";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference, Provenance } from "@/lib/editingKnowledge/types";
import { DEFAULT_STYLE, captionEdgeDrawn, type EdlStyle } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { DECISION_SOURCE, answers } from "./answers";
import { rangeIn } from "./ownRange";
import { PACE_NOTES, paceOf, shotsOf } from "./pace";
import { MEASURES, measuredVideos, type ObservedPattern } from "./patterns";
import type { SeenFinding } from "./seenFindings";
import { standingOf } from "./staging";
import { TEXT_RULE } from "./textPatterns";
import type { DnaVideo } from "./types";
import { unitOf } from "./words";

/** One end of a bar's scale: the number, and how it is written. */
export type BarEnd = { value: number; label: string };
/** One measured video on a bar. `at`: where it sits, 0 at the scale's low end and 1 at its high end. */
export type BarMark = { id: string; label: string | null; value: number; at: number; agrees: boolean };
export type BarPreview = {
  kind: "bar";
  /** pattern: SOCIA's finding, its band shaded. preference: the customer's own range, its band outlined. */
  of: "pattern" | "preference";
  ends: { min: BarEnd; max: BarEnd };
  marks: BarMark[];
  /** The band's two numbers and where they sit (0 to 1). Null where no range could be stated (a finding's only). */
  band: { min: number; max: number; from: number; to: number } | null;
  /** The text for the drawing's aria-label, from the same numbers. */
  label: string;
  says: string;
};
/** One shot, as a share of the video's stated length: where it starts and how wide it is, 0 to 1. */
export type ShotBlock = { start: number; width: number };
/** One video's strip of shots, or why it is not drawn. Held once for the page (`strips`), whichever findings list the video. */
export type ShotStrip =
  | { id: string; label: string | null; drawn: true; blocks: ShotBlock[]; /** The video's length against the longest drawn on the page, 0 to 1: every strip is on one scale of time. */ span: number; /** aria-label text */ aria: string }
  | { id: string; label: string | null; drawn: false; says: string };
/** A strip as one finding lists it: with whether that video agrees with the finding. */
export type ShotRow = ShotStrip & { agrees: boolean };
/** The videos one pace finding lists, agreeing first; each one's strip is in `strips`. */
export type ShotsPreview = { kind: "shots"; rows: { id: string; agrees: boolean }[]; says: string };
/** Every strip a finding lists, by video id, once. */
export type StripsPreview = { kind: "strips"; of: Record<string, ShotStrip> };
export type CaptionPreview =
  | {
    kind: "caption";
    drawn: true;
    /** The sample line, the same on both sides. */
    words: string;
    /** The editor's starting captions (DEFAULT_STYLE), and the same with what a rule sets from this. */
    before: EdlStyle;
    after: EdlStyle;
    /** The key words marked in the line, before and after (a rule can take them away). */
    emphasis: { before: string[]; after: string[] };
    /** Each change the rule makes, in the editor's own words (personalizeEdl's `what`). */
    sets: string[];
    says: string;
  }
  | { kind: "caption"; drawn: false; says: string };
export type Preview = BarPreview | ShotsPreview | StripsPreview | CaptionPreview;

/** The rows one pace finding draws: its videos' strips, each with whether it agrees. A video with no strip is left out. Pure. */
export function shotRowsOf(previews: Previews | undefined, key: string): ShotRow[] {
  const [p, strips] = [previews?.[key], previews?.strips];
  if (p?.kind !== "shots" || strips?.kind !== "strips") return [];
  return p.rows.flatMap((r) => (strips.of[r.id] ? [{ ...strips.of[r.id], agrees: r.agrees }] : []));
}
/** Keyed `pattern:<path>`, `shots:<path>`, `seen:<path>` or `pref:<id>`, and `strips` (the strips the shot rows draw, once). A key that is absent has nothing to draw. */
export type Previews = Record<string, Preview>;

/** Above this many shots a row is not drawn: the blocks would be thinner than a line. */
export const MAX_DRAWN_SHOTS = 150;

const num = (n: number) => String(Math.round(n * 100) / 100 + 0);
const withUnit = (path: string) => { const u = unitOf(path); return u ? ` ${u}` : ""; };
const videos = (n: number) => `${n} measured ${n === 1 ? "video" : "videos"}`;
const are = (n: number) => `${n} ${n === 1 ? "is" : "are"}`;

export const PREVIEW_SAYS = {
  finding: (min: number, max: number, path: string) => `Each mark is one measured video. The shaded band is ${num(min)} to ${num(max)}${withUnit(path)}, the range SOCIA counts as agreeing.`,
  findingNoBand: "Each mark is one measured video. No band is shaded, because the middle value is too small for a range around it.",
  findingLabel: (n: number, lo: number, hi: number, path: string, band: { min: number; max: number } | null, inside: number) =>
    `${videos(n)}, from ${num(lo)} to ${num(hi)}${withUnit(path)}. ${band ? `${are(inside)} inside the shaded band, ${num(band.min)} to ${num(band.max)}, and ${n - inside} outside it.` : "No band is shaded."}`,
  preference: (min: number, max: number, path: string) => `The outlined band is your range, ${num(min)} to ${num(max)}${withUnit(path)}. Each mark is one video SOCIA measured. This shows what was measured in your videos, not what a new cut will run.`,
  preferenceLabel: (n: number, lo: number, hi: number, path: string, band: { min: number; max: number }, inside: number) =>
    `Your range, ${num(band.min)} to ${num(band.max)}${withUnit(path)}. ${videos(n)}, from ${num(lo)} to ${num(hi)}: ${are(inside)} inside your range and ${n - inside} outside it.`,
  shots: "Each block is one shot, from the cuts SOCIA measured. Width is time, on one scale for every video here, so a longer video is a longer row.",
  shotsLabel: (n: number, sec: number) => `${n} ${n === 1 ? "shot" : "shots"} over ${num(sec)} seconds.`,
  shotsNotDrawn: {
    cuts: "SOCIA does not have every cut of this video, so its shots are not drawn.",
    length: "SOCIA does not know this video's length, so its shots are not drawn.",
    picture: "The picture SOCIA read runs on well past this video's stated length, so its shots are not drawn.",
    many: `This video has more than ${MAX_DRAWN_SHOTS} shots, too many to draw here.`,
  },
  /** `verb`: "sets" only where a cut reads the preference today; `finding`: what SOCIA found, not yet an answer. */
  caption: (sets: string[], how: "sets" | "would set" | "finding", edge: boolean) =>
    `Left: the editor's starting captions. Right: the same line with what a rule ${how === "finding" ? "would set if you say this is your style" : `${how} from this answer`}, depending on the cut: ${sets.join("; ")}. The words are a sample, not from your videos. ${edge ? "The typeface, size and edge are" : "The typeface and size are"} the editor's, not what was seen in your videos.`,
  captionNothing: "What a rule would set from this is what the editor's starting captions already have, so there is nothing to draw.",
  captionNear: "What a rule would set from this differs from the editor's starting captions only in a highlight colour very close to the one they start with, so a picture would show no difference and none is drawn.",
} as const;

/** The sample line and its one marked key word. Not from anyone's videos. */
export const SAMPLE_LINE = { words: "This is a sample caption line", key: "sample" } as const;

const at = (v: number, lo: number, hi: number) => (hi > lo ? Math.round(((v - lo) / (hi - lo)) * 1e4) / 1e4 : 0.5);

export type PreviewsInput = {
  /** The rows profileView was given. */
  videos: DnaVideo[];
  /** The brand-wide patterns (never a kind's own). */
  patterns: ObservedPattern[];
  /** The seen findings shown (none where nothing was looked at). */
  seen: SeenFinding[];
  /** The brand's active preferences, and those that stand (not set aside); `setAside`: the ids set aside. */
  preferences: Preference[];
  standing: Preference[];
  setAside: ReadonlySet<string>;
  confirmed: boolean;
  savedCaptions: boolean;
  /** A finding's value as the answer it would become: profileView's own, so the carry is asked exactly as the level is. */
  answerOf: (value: StyleSpec | null) => CarrySource;
};

/** Every preview the profile has. Pure; never throws on stored rows. */
export function previewsOf(input: PreviewsInput): Previews {
  const out: Previews = {};
  const measured = new Map(measuredVideos(input.videos).map((v) => [v.id, v.measurements]));
  const labels = new Map(input.videos.map((v) => [v.id, v.label]));
  const byPath = new Map(input.patterns.map((p) => [p.path, p]));

  /** The pattern's own videos with the number it counted for each: the agreeing and the differing, nothing else. */
  const valuesOf = (p: ObservedPattern): { id: string; value: number }[] => {
    const measure = MEASURES.find((m) => m.path === p.path);
    if (!measure) return [];
    return [...p.agreeing, ...p.differing].flatMap((id) => {
      const m = measured.get(id);
      const value = m ? measure.of(m) : undefined;
      return typeof value === "number" && Number.isFinite(value) ? [{ id, value }] : [];
    });
  };
  const bar = (of: BarPreview["of"], p: ObservedPattern, band: { min: number; max: number } | null, agrees: (id: string, v: number) => boolean): BarPreview | null => {
    const values = valuesOf(p);
    if (!values.length) return null;
    const all = [...values.map((x) => x.value), ...(band ? [band.min, band.max] : [])];
    // The scale runs to the lowest and highest number drawn (a mark or a band end); what is SAID of the videos is their own lowest and highest.
    const [lo, hi] = [Math.min(...all), Math.max(...all)];
    const [vlo, vhi] = [Math.min(...values.map((x) => x.value)), Math.max(...values.map((x) => x.value))];
    const marks = values.map((x) => ({ id: x.id, label: labels.get(x.id) ?? null, value: x.value, at: at(x.value, lo, hi), agrees: agrees(x.id, x.value) }));
    const inside = marks.filter((m) => m.agrees).length;
    return {
      kind: "bar", of,
      ends: { min: { value: lo, label: num(lo) }, max: { value: hi, label: num(hi) } },
      marks,
      band: band ? { ...band, from: at(band.min, lo, hi), to: at(band.max, lo, hi) } : null,
      label: of === "pattern" ? PREVIEW_SAYS.findingLabel(marks.length, vlo, vhi, p.path, band, inside) : PREVIEW_SAYS.preferenceLabel(marks.length, vlo, vhi, p.path, band!, inside),
      says: of === "pattern" ? (band ? PREVIEW_SAYS.finding(band.min, band.max, p.path) : PREVIEW_SAYS.findingNoBand) : PREVIEW_SAYS.preference(band!.min, band!.max, p.path),
    };
  };

  const strips = new Map<string, { strip: ShotStrip; sec: number }>();
  for (const p of input.patterns) {
    // No band where no range could be stated (./patterns.ts: a middle value too small for one).
    const band = p.range.min <= p.range.max ? p.range : null;
    const agreeing = new Set(p.agreeing);
    const b = bar("pattern", p, band, (id) => agreeing.has(id));
    if (b) out[`pattern:${p.path}`] = b;
    if (p.path.startsWith("pacing.") && p.path !== "pacing.durationSec") {
      // The finding lists its videos; each video's strip is shaped once for the page, whichever findings list it.
      const rows = [...p.agreeing.map((id) => ({ id, agrees: true })), ...p.differing.map((id) => ({ id, agrees: false }))].filter((r) => measured.has(r.id));
      for (const r of rows) if (!strips.has(r.id)) strips.set(r.id, { strip: shotStrip(r.id, labels.get(r.id) ?? null, measured.get(r.id)!), sec: measured.get(r.id)!.durationSec ?? 0 });
      if (rows.length) out[`shots:${p.path}`] = { kind: "shots", rows, says: PREVIEW_SAYS.shots };
    }
  }
  if (strips.size) {
    // One scale of time for every strip on the page: each video's length against the longest drawn.
    const longest = Math.max(0, ...Array.from(strips.values()).filter((s) => s.strip.drawn).map((s) => s.sec));
    out.strips = { kind: "strips", of: Object.fromEntries(Array.from(strips.entries()).map(([id, { strip, sec }]) => [id, strip.drawn && longest > 0 ? { ...strip, span: Math.round((sec / longest) * 1e4) / 1e4 } : strip])) };
  }

  for (const pr of input.preferences) {
    // The customer's own range for the whole brand, against the videos the pattern at its place counted. One for some
    // kinds of video or platforms, or for one project, is not set against the whole brand's videos; one set aside is
    // on its way out and is not called "your range".
    if (pr.kind !== "explicit" || pr.formats?.length || pr.platforms?.length || pr.projectId != null || input.setAside.has(pr.id)) continue;
    const range = rangeIn(pr.value);
    const p = range ? byPath.get(range.path) : undefined;
    if (!range || !p) continue;
    const b = bar("preference", p, { min: range.min, max: range.max }, (_, v) => v >= range.min && v <= range.max);
    if (b) out[`pref:${pr.id}`] = b;
  }

  for (const f of input.seen) {
    if (!f.usual || !f.value) continue;
    const others = input.standing.filter((x) => !answers(x, f.path));
    const sample = captionSample(carriedFrom(input.answerOf(f.value), { savedCaptions: input.savedCaptions, preferences: others }).carried, "finding", `seen:${f.path}`, f.what, DECISION_SOURCE.confirmed);
    if (sample) out[`seen:${f.path}`] = sample;
  }
  const madeHere: readonly string[] = Object.values(DECISION_SOURCE);
  for (const pr of input.preferences) {
    // One set aside is on its way out; one for some kinds of video or platforms is read by no cut today (its level is "saved").
    // One project's preference is read on that project's cut only: no sample is drawn for the brand's page.
    if (input.setAside.has(pr.id) || pr.formats?.length || pr.platforms?.length || pr.projectId != null) continue;
    const carried = carriedFrom(pr, { savedCaptions: input.savedCaptions, preferences: input.standing }).carried;
    const how = standingOf({ madeHere: madeHere.includes(pr.source), setAside: false }, input.confirmed) === "used" ? "sets" : "would set";
    const sample = captionSample(carried, how, pr.id, pr.name, pr.source);
    if (sample) out[`pref:${pr.id}`] = sample;
  }
  return out;
}

/** One video's row of shots, or why it is not drawn (paceOf's own reason where shotsOf has none). */
function shotStrip(id: string, label: string | null, m: DnaVideo["measurements"]): ShotStrip {
  const shots = shotsOf(m);
  if (!shots) {
    const note = paceOf(m).notes[0];
    const says = note === PACE_NOTES.noLength ? PREVIEW_SAYS.shotsNotDrawn.length : note === PACE_NOTES.pictureLonger ? PREVIEW_SAYS.shotsNotDrawn.picture : PREVIEW_SAYS.shotsNotDrawn.cuts;
    return { id, label, drawn: false, says };
  }
  if (shots.length > MAX_DRAWN_SHOTS) return { id, label, drawn: false, says: PREVIEW_SAYS.shotsNotDrawn.many };
  const d = m.durationSec!;
  // A shot that ends at a cut a little after the stated length is drawn to the stated length: the scale is the video's.
  const blocks = shots.flatMap((s) => {
    const start = Math.round((s.start / d) * 1e4) / 1e4;
    const end = Math.round((Math.min(s.start + s.sec, d) / d) * 1e4) / 1e4;
    return end > start ? [{ start, width: Math.round((end - start) * 1e4) / 1e4 }] : [];
  });
  return { id, label, drawn: true, blocks, span: 1, aria: PREVIEW_SAYS.shotsLabel(blocks.length, d) };
}

/** Two hex colours within TEXT_RULE.colorNear of each other on red, green and blue. False where either is not a six-digit hex. */
function coloursNear(a: string, b: string): boolean {
  const rgb = (h: string) => (/^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null);
  const [x, y] = [rgb(a), rgb(b)];
  return Boolean(x && y && x.every((v, i) => Math.abs(v - y[i]) <= TEXT_RULE.colorNear));
}

/** The sample line in the editor's starting look: one segment, captions from speech, one marked key word. A new copy each time. */
export function sampleCut(): Edl {
  return {
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 3, max: 3 },
    segments: [{ id: "sample", clipId: "sample", in: 0, out: 3, role: "opener", note: "" }],
    text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
    style: JSON.parse(JSON.stringify(DEFAULT_STYLE)) as EdlStyle,
    emphasis: [SAMPLE_LINE.key],
  };
}

/**
 * The caption sample for what a cut would carry from one answer, through the cut's own rules: the carried settings
 * as a confirmed preference (the rank a carried part competes at), decided by resolveConflicts, set by personalizeEdl
 * on the sample line. Null where nothing is carried. `entryId`, `name` and `source` only name the source in the decision.
 */
function captionSample(carried: Record<string, unknown>, how: "sets" | "would set" | "finding", entryId: string, name: string, source: string): CaptionPreview | null {
  const leavesCarried = Object.entries(carried);
  if (!leavesCarried.length) return null;
  const style: Record<string, Record<string, unknown>> = {};
  for (const [path, value] of leavesCarried) { const [section, leaf] = path.split("."); (style[section] ??= {})[leaf] = value; }
  const provenance: Provenance = { library: "preferences", entryId, source, evidence: "confirmed_preference", confidence: "confirmed" };
  const { decisions } = resolveConflicts([{ rank: "confirmed_preference", provenance, style: style as StyleSpec, label: name, order: 0 }]);
  const cut = sampleCut();
  const done = personalizeEdl(cut, { decisions, filtered: { items: [], counts: [] } });
  const sets = done.changes.filter((c) => c.path.startsWith("captions.")).map((c) => c.what);
  if (!sets.length || !done.edl.style) return { kind: "caption", drawn: false, says: PREVIEW_SAYS.captionNothing };
  const after = done.edl.style;
  // A rule can set what the starting captions already have (a key word in the colour they start with, no box where
  // there is none): two pictures that are the same would show nothing, so none is drawn and the sentence says why.
  const sameWords = JSON.stringify(cut.emphasis ?? []) === JSON.stringify(done.edl.emphasis ?? []);
  if (sameWords && JSON.stringify(cut.style) === JSON.stringify(after)) return { kind: "caption", drawn: false, says: PREVIEW_SAYS.captionNothing };
  // The same where the only difference is a highlight colour the eye cannot tell from the starting one: within the
  // distance at which two colours are counted as one when a brand's videos are counted (./textPatterns.ts TEXT_RULE.colorNear).
  const [from, to] = [cut.style!.captions.highlight, after.captions.highlight];
  const butColour = JSON.stringify({ ...cut.style, captions: { ...cut.style!.captions, highlight: null } }) === JSON.stringify({ ...after, captions: { ...after.captions, highlight: null } });
  if (sameWords && butColour && from && to && coloursNear(from, to)) return { kind: "caption", drawn: false, says: PREVIEW_SAYS.captionNear };
  return {
    kind: "caption", drawn: true, words: SAMPLE_LINE.words,
    before: cut.style!, after,
    emphasis: { before: [...(cut.emphasis ?? [])], after: [...(done.edl.emphasis ?? [])] },
    sets,
    says: PREVIEW_SAYS.caption(sets, how, captionEdgeDrawn(after) !== "box"),
  };
}
