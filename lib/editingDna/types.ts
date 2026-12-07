// Personal Editing DNA (Phase 3): the shapes of a brand's editing profile and
// of the per-video evidence it is built from. The preferences themselves are
// Phase 2's (lib/editingKnowledge/types.ts preferenceInput); nothing here
// replaces them. Pure.
//
// Shared with the knowledge libraries, not copied: the style schema, the
// observation kinds, the analysis statuses, the performance classes and the
// rule that a video SOCIA could not see holds no visual facts.

import { z } from "zod";
import { PLATFORMS, styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";
import { ANALYSIS_STATUSES, AUDIO_OBSERVATION_KINDS, OBSERVATION_KINDS, PERFORMANCE_CLASSES, VISUAL_OBSERVATION_KINDS } from "@/lib/editingKnowledge/types";
import { MUSIC_LIKELY_AT } from "@/lib/audio/features";
import { SPEECH_SHARE } from "@/lib/voiceRead";

const text = (max: number) => z.string().trim().min(1).max(max);
const iso = z.string().datetime({ offset: true });
const count = z.number().int().min(0);
const usd = z.number().min(0).max(100_000);

// ---------------------------------------------------------------------------
// Where a video came from, and what SOCIA could reach
// ---------------------------------------------------------------------------

/**
 * connected: fetched from the brand's own connected account. own_upload: the
 * customer uploaded a video the brand published. selected_reference: a video
 * the customer picked as an example of the style they want; it is never counted
 * as what the brand does (brief section 22).
 */
export const VIDEO_ORIGINS = ["connected", "own_upload", "selected_reference"] as const;
export type VideoOrigin = (typeof VIDEO_ORIGINS)[number];
/**
 * The two classes a video can be: the brand's own published work, or an example
 * the customer picked. Every post keeps its own row; a file held by several
 * rows of one class is counted once when the evidence is read (./evidence.ts).
 */
export const isReference = (origin: VideoOrigin): boolean => origin === "selected_reference";
/** The origins that are the brand's own published work. */
export const OWN_ORIGINS: readonly VideoOrigin[] = ["connected", "own_upload"];

/** audiovisual: SOCIA had the picture. metadata_only: only what the platform publishes about the post. */
export const VIDEO_ACCESS = ["audiovisual", "metadata_only"] as const;
export type VideoAccess = (typeof VIDEO_ACCESS)[number];

/**
 * What metadata alone can never establish (brief section 6). Shown beside a
 * profile built with metadata-only videos, in these words.
 */
export const METADATA_ONLY_UNKNOWN = [
  "editing pace", "typography", "caption appearance", "transitions", "camera movement",
  "music synchronization", "visual storytelling", "motion graphics",
] as const;

/** Why the sample took a video (brief section 5). More than one can hold. */
export const SAMPLE_REASONS = ["recent", "high_performing", "typical", "format_variety", "style_variety", "customer_favorite", "customer_added"] as const;
export type SampleReason = (typeof SAMPLE_REASONS)[number];

export const availability = z.object({ metadata: z.boolean(), thumbnail: z.boolean(), footage: z.boolean(), audio: z.boolean(), transcript: z.boolean() }).strict();
export type Availability = z.infer<typeof availability>;

// ---------------------------------------------------------------------------
// Observations and measurements
// ---------------------------------------------------------------------------

/**
 * How an observation is known (brief section 8). measured: counted by an
 * analyser. described: what is visible or audible, said in words ("the picture
 * steps closer at 4.2 s"). interpreted: a reading of why ("the zoom emphasises
 * the price"). An interpretation is useful and is never as certain as the
 * other two, so it is stored as its own basis.
 */
export const OBSERVATION_BASES = ["measured", "described", "interpreted"] as const;
export type ObservationBasis = (typeof OBSERVATION_BASES)[number];

export const dnaObservation = z.object({
  fromSec: z.number().min(0).max(3600),
  toSec: z.number().min(0).max(3600),
  kind: z.enum(OBSERVATION_KINDS),
  text: text(300),
  basis: z.enum(OBSERVATION_BASES),
}).strict().refine((o) => o.toSec >= o.fromSec, "toSec must not be before fromSec");
export type DnaObservation = z.infer<typeof dnaObservation>;

/**
 * Numbers measured from the file (brief section 7), every one optional: a
 * number that could not be measured is absent, never guessed. The exceptions
 * are said where they are: whether speech and music are likely, and where the
 * text over the picture likely changes, which are detectors' judgements kept
 * beside the measurements, not measurements. Seconds are
 * seconds; shares are 0..1 of the video's length. Without the file only
 * durationSec may be present, because platforms publish it.
 */
export const measurements = z.object({
  durationSec: z.number().min(0).max(36_000).optional(),
  width: z.number().int().min(1).max(16_384).optional(),
  height: z.number().int().min(1).max(16_384).optional(),
  /** "9:16", from width and height. */
  aspect: z.string().regex(/^\d{1,3}:\d{1,3}$/).optional(),
  fps: z.number().min(1).max(240).optional(),
  /**
   * Where one shot gives way to the next, seconds from the start, ascending: where the picture changes all at once
   * (a cut) and, where they were looked for, where one picture is mixed into the next (a blend, below).
   */
  cutTimes: z.array(z.number().min(0).max(36_000)).max(2000).optional(),
  /**
   * The ones among `cutTimes` that are blends (dissolves, dips through black), at their middle, with about how long
   * each takes, in the same order (./blends.ts). Present, even when empty, only when blends were looked for and the
   * changes of shot are kept one by one: absent never means that there are none.
   */
  blendTimes: z.array(z.number().min(0).max(36_000)).max(2000).optional(),
  blendSec: z.array(z.number().min(0).max(10)).max(2000).optional(),
  /**
   * NOT a measurement: moments, seconds from the start, ascending, where the text laid over the picture LIKELY changes
   * inside a shot (it appears, goes or is replaced), as a detector judges from the picture alone (./textChanges.ts),
   * with no reading of letters and no known accuracy. Never at a change of shot. Present, even when empty, only when
   * it was looked for: absent never means that the text does not change.
   */
  likelyTextChanges: z.array(z.number().min(0).max(36_000)).max(400).optional(),
  /** Seconds of the file the cut scan covered, when it did not cover all of it. */
  cutScanSec: z.number().min(0).max(36_000).optional(),
  cuts: count.optional(),
  avgShotSec: z.number().min(0).max(36_000).optional(),
  medianShotSec: z.number().min(0).max(36_000).optional(),
  openingShotSec: z.number().min(0).max(36_000).optional(),
  hasAudio: z.boolean().optional(),
  silenceShare: z.number().min(0).max(1).optional(),
  /**
   * NOT measurements: what two detectors make of the sound, kept only when the sound was read over the whole video
   * (so only beside a share of silence). Whether someone likely speaks (lib/voiceRead.ts readVoice), with the share
   * of the sound's 10 ms frames it found to be a short gliding pitch, which is what it decides from; and whether
   * music likely plays (lib/audio/features.ts), with the score it decides from. Each pair is kept whole or not at
   * all. (This schema once had `speechShare` and `musicPresent`, which nothing ever wrote: they named as measured
   * what no detector here measures, so they were removed.)
   */
  speechLikely: z.boolean().optional(),
  speechGlideShare: z.number().min(0).max(1).optional(),
  musicLikely: z.boolean().optional(),
  musicScore: z.number().min(0).max(1).optional(),
  /** How many times the framing or layout changed without a cut, when counted. */
  compositionChanges: count.optional(),
  /**
   * How the picture measures, averaged over frames taken through the whole video (./look.ts): brightness 0 (black)
   * to 1 (white); contrast 0 to 1; saturation 0 (grey) to 1 (the strongest colour the range can hold; a pure red
   * measures about 0.7); warmth -1 (blue) to 1 (red and orange). Present
   * together or not at all, with how many frames they are the average of.
   */
  brightness: z.number().min(0).max(1).optional(),
  contrast: z.number().min(0).max(1).optional(),
  saturation: z.number().min(0).max(1).optional(),
  warmth: z.number().min(-1).max(1).optional(),
  lookFrames: z.number().int().min(1).max(100_000).optional(),
  /** How loud the sound is (EBU R 128): integrated loudness in LUFS, and the true peak in dBFS. */
  loudnessLufs: z.number().min(-70).max(5).optional(),
  truePeakDb: z.number().min(-70).max(10).optional(),
}).strict().superRefine((m, ctx) => {
  if (m.cutTimes && m.cutTimes.some((t, i) => i > 0 && t < m.cutTimes![i - 1])) ctx.addIssue({ code: "custom", path: ["cutTimes"], message: "Cut times are in order." });
  if (m.cutTimes && m.cuts != null && m.cuts !== m.cutTimes.length) ctx.addIssue({ code: "custom", path: ["cuts"], message: "The number of cuts is the number of cut times." });
  if ((m.blendTimes == null) !== (m.blendSec == null) || (m.blendTimes && m.blendSec && m.blendTimes.length !== m.blendSec.length)) ctx.addIssue({ code: "custom", path: ["blendSec"], message: "Each blend has a time and a length." });
  if (m.blendTimes && m.blendTimes.some((t, i) => i > 0 && t <= m.blendTimes![i - 1])) ctx.addIssue({ code: "custom", path: ["blendTimes"], message: "Blend times are in order, each once." });
  if (m.blendTimes && (!m.cutTimes || m.blendTimes.some((t) => !m.cutTimes!.includes(t)))) ctx.addIssue({ code: "custom", path: ["blendTimes"], message: "A blend is one of the changes of shot." });
  if (m.likelyTextChanges && m.likelyTextChanges.some((t, i) => i > 0 && t <= m.likelyTextChanges![i - 1])) ctx.addIssue({ code: "custom", path: ["likelyTextChanges"], message: "Changes of text are in order, each once." });
  if (m.likelyTextChanges && !m.cutTimes) ctx.addIssue({ code: "custom", path: ["likelyTextChanges"], message: "Changes of text are kept only beside the changes of shot, one by one." });
  if (m.likelyTextChanges && m.cutTimes && m.likelyTextChanges.some((t) => m.cutTimes!.includes(t))) ctx.addIssue({ code: "custom", path: ["likelyTextChanges"], message: "A change of text is never a change of shot." });
  const look = [m.brightness, m.contrast, m.saturation, m.warmth, m.lookFrames].filter((v) => v != null).length;
  if (look !== 0 && look !== 5) ctx.addIssue({ code: "custom", path: ["lookFrames"], message: "The picture's look is measured whole or not at all." });
  if (m.truePeakDb != null && m.loudnessLufs == null) ctx.addIssue({ code: "custom", path: ["loudnessLufs"], message: "A peak comes with a loudness." });
  const speech = [m.speechLikely, m.speechGlideShare].filter((v) => v != null).length;
  const music = [m.musicLikely, m.musicScore].filter((v) => v != null).length;
  if (speech === 1) ctx.addIssue({ code: "custom", path: ["speechGlideShare"], message: "Whether speech is likely comes with the share it was decided from." });
  if (music === 1) ctx.addIssue({ code: "custom", path: ["musicScore"], message: "Whether music is likely comes with the score it was decided from." });
  if ((speech || music) && (m.hasAudio !== true || m.silenceShare == null)) ctx.addIssue({ code: "custom", path: ["speechLikely"], message: "Speech and music are judged only from sound read over the whole video." });
  // The detectors' own rules: speech needs at least SPEECH_SHARE of gliding voice; music is likely exactly from
  // MUSIC_LIKELY_AT. The speech rule is held one way only. The detector decides on the share as it worked it out and
  // the share kept here is rounded to two places, so a share just under the line (0.075 to 0.08) is kept as 0.08
  // beside "not likely": the stored pair is then what the detector said, and the number alone does not give its answer.
  if (m.speechLikely === true && m.speechGlideShare != null && m.speechGlideShare < SPEECH_SHARE) ctx.addIssue({ code: "custom", path: ["speechLikely"], message: "Speech is likely only at the detector's own share." });
  if (m.musicLikely != null && m.musicScore != null && m.musicLikely !== (m.musicScore >= MUSIC_LIKELY_AT)) ctx.addIssue({ code: "custom", path: ["musicLikely"], message: "Music is likely exactly at the detector's own score." });
});
export type Measurements = z.infer<typeof measurements>;
/** The one measurement a platform publishes without the file. */
export const METADATA_MEASUREMENTS: readonly (keyof Measurements)[] = ["durationSec"];

// ---------------------------------------------------------------------------
// Cost: measured, by kind. Noah, 2026-12-01: "Do not introduce a new customer
// credit charge yet. First build the analysis pipeline with proper cost
// instrumentation." "We will determine customer pricing after measuring actual costs."
// ---------------------------------------------------------------------------

export const COST_KINDS = ["retrieval", "processing", "transcription", "vision", "profile", "storage"] as const;
export type CostKind = (typeof COST_KINDS)[number];

/**
 * US dollars by kind. A kind is present only when it was measured for this
 * video or run; an absent kind means "not measured", never zero. `reanalysis`
 * is the part of the total spent studying a video again.
 */
export const cost = z.object({
  retrieval: usd.optional(), processing: usd.optional(), transcription: usd.optional(), vision: usd.optional(),
  profile: usd.optional(), storage: usd.optional(), reanalysis: usd.optional(),
  /** Seconds of compute, wall clock, when timed. */
  seconds: z.number().min(0).max(86_400).optional(),
  /** Bytes fetched or stored, when counted. */
  bytes: z.number().int().min(0).optional(),
}).strict();
export type Cost = z.infer<typeof cost>;

/** The sum of the measured kinds. Reanalysis is already inside the kinds it was spent on. Pure. */
export function costTotal(c: Cost): number {
  return Math.round(COST_KINDS.reduce((sum, k) => sum + (c[k] ?? 0), 0) * 1e6) / 1e6;
}

/** Adds one measured cost to another, kind by kind; a kind neither measured stays absent. Pure. */
export function addCost(a: Cost, b: Cost): Cost {
  const out: Cost = {};
  for (const k of [...COST_KINDS, "reanalysis", "seconds", "bytes"] as const) {
    if (a[k] == null && b[k] == null) continue;
    out[k] = Math.round(((a[k] ?? 0) + (b[k] ?? 0)) * 1e6) / 1e6;
  }
  return out;
}

// ---------------------------------------------------------------------------
// A studied video
// ---------------------------------------------------------------------------

/** The numbers a platform reports for a post. The database holds the same closed list. */
export const METRIC_KEYS = ["views", "likes", "comments", "shares", "saves"] as const;
export const metrics = z.object({ views: count.optional(), likes: count.optional(), comments: count.optional(), shares: count.optional(), saves: count.optional() }).strict();

export const FORMAT_BASES = ["customer", "observed", "unknown"] as const;

/**
 * Everything a video claims that SOCIA could not have seen or heard (the rule
 * of lib/editingKnowledge/types.ts metadataOnlyIssues, plus measurements).
 * The database refuses the same things in the columns it checks, which that
 * file lists exactly (supabase/editing-dna.sql, section 3). Neither reads free
 * text: what an observation's words say is the analyser's responsibility.
 */
export function unseenIssues(v: { availability: Availability; characteristics?: StyleSpec; observations?: DnaObservation[]; measurements?: Measurements }): string[] {
  const out: string[] = [];
  const chars = Object.keys(v.characteristics ?? {});
  const obs = v.observations ?? [];
  if (!v.availability.footage) {
    const visual = chars.filter((c) => c !== "audio");
    if (visual.length) out.push(`Without the footage there are no visual characteristics (${visual.join(", ")}).`);
    const seen = obs.filter((o) => (VISUAL_OBSERVATION_KINDS as readonly string[]).includes(o.kind));
    if (seen.length) out.push(`Without the footage there are no visual observations (${Array.from(new Set(seen.map((o) => o.kind))).join(", ")}).`);
    const measured = Object.keys(v.measurements ?? {}).filter((k) => !(METADATA_MEASUREMENTS as readonly string[]).includes(k));
    if (measured.length) out.push(`Without the footage nothing is measured from the file (${measured.join(", ")}).`);
  }
  if (!v.availability.audio && !v.availability.transcript) {
    if (chars.includes("audio")) out.push("Without the sound or a transcript there are no audio characteristics.");
    if (obs.some((o) => (AUDIO_OBSERVATION_KINDS as readonly string[]).includes(o.kind))) out.push("Without the sound or a transcript there are no speech, music or sound observations.");
  }
  // The detectors listen to the sound itself; a transcript is not what they read.
  const m = v.measurements ?? {};
  if (!v.availability.audio && (m.speechLikely != null || m.musicLikely != null)) out.push("Without the sound nothing is judged about speech or music from it.");
  return out;
}

/**
 * What listing a video for study may say about the post's numbers
 * (./samplePlan.ts). They are the listing's own notes on a row: a later
 * listing replaces them, and reading the file keeps them beside what the
 * reading found.
 */
export const LISTING_NOTES = {
  classNumberNotKept: "This post's class against its platform's usual came from a number that is not kept on this row.",
  noNumbersDate: "The platform's numbers for this post came with no date they were read on, so they are not kept.",
} as const;
export const isListingNote = (text: string): boolean => (Object.values(LISTING_NOTES) as string[]).includes(text);

export const dnaVideoInput = z.object({
  origin: z.enum(VIDEO_ORIGINS),
  platform: z.enum(PLATFORMS).nullable().default(null),
  /** The platform's own id of the post, or "upload:<fingerprint>". */
  sourceRef: text(500),
  fingerprint: z.string().trim().min(8).max(128).nullable().default(null),
  permalink: z.string().url().max(1000).nullable().default(null),
  publishedAt: iso.nullable().default(null),
  label: text(200).nullable().default(null),
  availability,
  sampleReasons: z.array(z.enum(SAMPLE_REASONS)).max(SAMPLE_REASONS.length).default([]),
  /** Only the metrics really available: an absent key means not available, never zero. */
  metrics: metrics.default({}),
  metricsAt: iso.nullable().default(null),
  performance: z.enum(PERFORMANCE_CLASSES).default("unknown"),
  /** The kind of video in the brand's own words or SOCIA's read; null when not known. Never invented. */
  format: text(80).nullable().default(null),
  formatBasis: z.enum(FORMAT_BASES).default("unknown"),
  analysisStatus: z.enum(ANALYSIS_STATUSES).default("pending"),
  analysisVersion: count.default(0),
  analyzedAt: iso.nullable().default(null),
  measurements: measurements.default({}),
  characteristics: styleSpec.default({}),
  observations: z.array(dnaObservation).max(300).default([]),
  limitations: z.array(text(300)).max(20).default([]),
  cost: cost.default({}),
  isSynthetic: z.boolean().default(false),
}).strict().superRefine((v, ctx) => {
  if (v.origin === "connected" && !v.platform) ctx.addIssue({ code: "custom", path: ["platform"], message: "A video fetched from a connected account names its platform." });
  if ((v.format == null) !== (v.formatBasis === "unknown")) ctx.addIssue({ code: "custom", path: ["formatBasis"], message: "A format says who named it; no format has no basis." });
  if (Object.keys(v.metrics).length && !v.metricsAt) ctx.addIssue({ code: "custom", path: ["metricsAt"], message: "Metrics need the date they were collected." });
  unseenIssues(v).forEach((message) => ctx.addIssue({ code: "custom", path: ["observations"], message }));
});
export type DnaVideoInput = z.input<typeof dnaVideoInput>;
export type DnaVideo = z.output<typeof dnaVideoInput> & {
  id: string; userId: string; workspaceId: string;
  /** audiovisual when SOCIA had the footage; worked out from availability, never set apart from it. */
  access: VideoAccess;
  excludedAt: string | null; excludedBy: string | null;
  version: number; createdAt: string; updatedAt: string;
};
export const accessOf = (a: Pick<Availability, "footage">): VideoAccess => (a.footage ? "audiovisual" : "metadata_only");

// ---------------------------------------------------------------------------
// The profile: the analysis run, its real progress, and the confirmation
// ---------------------------------------------------------------------------

/** The steps the person watches (brief section 4), in order. */
export const ANALYSIS_STEPS = ["retrieving", "sampling", "footage", "audio", "patterns", "profile", "recommendations", "review"] as const;
export type AnalysisStep = (typeof ANALYSIS_STEPS)[number];
export const ANALYSIS_STEP_LABEL: Record<AnalysisStep, string> = {
  retrieving: "Retrieving available videos",
  sampling: "Selecting representative content",
  footage: "Analyzing footage",
  audio: "Analyzing audio and speech",
  patterns: "Identifying editing patterns",
  profile: "Building the editing profile",
  recommendations: "Preparing personalized recommendations",
  review: "Ready for your review",
};

export const STEP_STATES = ["waiting", "running", "done", "skipped", "failed"] as const;
export type StepState = (typeof STEP_STATES)[number];

const stepProgress = z.object({
  state: z.enum(STEP_STATES),
  /** Units finished and in all (videos, mostly); absent when a step has no count. */
  done: count.optional(),
  total: count.optional(),
  /** What the step found or why it was skipped, in words. */
  note: text(300).optional(),
  startedAt: iso.optional(),
  endedAt: iso.optional(),
}).strict().superRefine((s, ctx) => {
  if (s.done != null && s.total != null && s.done > s.total) ctx.addIssue({ code: "custom", path: ["done"], message: "A step cannot finish more than it has." });
  if (s.state === "done" && !s.endedAt) ctx.addIssue({ code: "custom", path: ["endedAt"], message: "A finished step says when it finished." });
  if (s.state === "waiting" && (s.startedAt || s.endedAt)) ctx.addIssue({ code: "custom", path: ["startedAt"], message: "A waiting step has not started." });
  if (s.state === "skipped" && !s.note) ctx.addIssue({ code: "custom", path: ["note"], message: "A skipped step says why it was skipped." });
  if (s.state === "failed" && !s.note) ctx.addIssue({ code: "custom", path: ["note"], message: "A failed step says what went wrong." });
});
export type StepProgress = z.infer<typeof stepProgress>;

/**
 * The running analysis as the person sees it. Every state here was written by
 * the job when that step really started or ended; nothing is on a timer.
 */
export const analysisProgress = z.object({
  startedAt: iso,
  /** When the job last wrote here. While the run is under way this is also its heartbeat: a run not heard from for long enough may be taken over. */
  updatedAt: iso,
  /** How many times the job has picked the run up. A run that needs too many is stopped and says so. */
  slices: count.optional(),
  /** What the run has measured of its own cost so far; added to the profile's total once, when the run ends. */
  cost: cost.optional(),
  steps: z.object(Object.fromEntries(ANALYSIS_STEPS.map((s) => [s, stepProgress])) as Record<AnalysisStep, typeof stepProgress>).strict(),
}).strict().superRefine((p, ctx) => {
  // Order is real: a step is never done while an earlier one is still waiting or running.
  let open = false;
  for (const s of ANALYSIS_STEPS) {
    const st = p.steps[s].state;
    if (open && (st === "done" || st === "running")) ctx.addIssue({ code: "custom", path: ["steps", s], message: "A step cannot run or finish before the steps ahead of it." });
    if (st === "waiting" || st === "running" || st === "failed") open = true;
  }
});
export type AnalysisProgress = z.infer<typeof analysisProgress>;

/** A new run: every step waiting. Pure. */
export function freshProgress(now: string): AnalysisProgress {
  return { startedAt: now, updatedAt: now, steps: Object.fromEntries(ANALYSIS_STEPS.map((s) => [s, { state: "waiting" }])) as AnalysisProgress["steps"] };
}

/** Is "Ready for your review" true: every step done or skipped, the last one done. Pure. */
export function readyForReview(p: AnalysisProgress | null | undefined): boolean {
  if (!p) return false;
  return p.steps.review.state === "done" && ANALYSIS_STEPS.every((s) => p.steps[s].state === "done" || p.steps[s].state === "skipped");
}

export const PROFILE_STATUSES = ["idle", "queued", "running", "partial", "completed", "failed"] as const;
export type ProfileStatus = (typeof PROFILE_STATUSES)[number];

/** What the sample considered, took and left, with the reason for each (brief section 5). */
export const samplingRecord = z.object({
  strategy: text(80).optional(),
  considered: count.optional(),
  /** Each chosen video: the post's id, the platform it is a post on (an id alone does not say which post, when two platforms share one), and why it was chosen. */
  chosen: z.array(z.object({ ref: text(500), platform: z.enum(PLATFORMS).nullable().optional(), reasons: z.array(z.enum(SAMPLE_REASONS)).min(1) }).strict()).max(60).optional(),
  skipped: z.array(z.object({ ref: text(500), reason: text(200) }).strict()).max(200).optional(),
  /** How many were chosen and left out in all, when the lists above hold only the first of them. */
  chosenTotal: count.optional(),
  skippedTotal: count.optional(),
}).strict();
export type SamplingRecord = z.infer<typeof samplingRecord>;

/**
 * A total of measured costs. The same kinds as one measured cost, with no
 * upper bound on any of them: one reading has limits, and a brand's total over
 * years of readings must never run into them. The database holds a total to
 * the same rule (numbers by kind, none below zero).
 */
const amount = z.number().min(0).finite();
export const costSum = z.object({
  retrieval: amount.optional(), processing: amount.optional(), transcription: amount.optional(), vision: amount.optional(),
  profile: amount.optional(), storage: amount.optional(), reanalysis: amount.optional(), seconds: amount.optional(),
  bytes: amount.optional(),
}).strict();

/** A profile's running total: what every run measured, by kind, how many runs cost something, and the last such run's own cost. */
export type ProfileCost = Cost & { runs?: number; lastRun?: Cost };

/** The total after one more run that cost `run`. Pure. */
export function totalWithRun(total: ProfileCost, run: Cost): ProfileCost {
  const { runs = 0, lastRun: _last, ...kinds } = total;
  void _last;
  return { ...addCost(kinds, run), runs: runs + 1, lastRun: run };
}

export type DnaProfile = {
  workspaceId: string; userId: string;
  analysisStatus: ProfileStatus;
  progress: AnalysisProgress | null;
  analysisStartedAt: string | null; analysisFinishedAt: string | null; analysisError: string | null;
  sampling: SamplingRecord;
  cost: ProfileCost;
  /** Null until the customer confirms the profile. */
  confirmedAt: string | null; confirmedBy: string | null;
  legacyReadAt: string | null;
  version: number; createdAt: string; updatedAt: string;
};
