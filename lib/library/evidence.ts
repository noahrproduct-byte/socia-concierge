// What a Reel study actually had in front of it, and how far each finding can be trusted (research evaluation plan
// E1, docs/plans/research-evaluation-2026-12-24.md). Pure, no model call.
//
// A study is an observation only as far as its sources go. A line read off a picture is seen. A format judged from
// one cover is an opinion about a video nobody watched. This file keeps the two apart: `sources` says what was
// available, `findings` says where each finding came from and how confident it is. Nothing here may call a
// cover-only read a video analysis.

/** What the study had. `audio` and `transcript` are false for every public Reel today: neither is read. */
export type StudySources = {
  v: 1;
  /** Frames from inside the video were read. */
  frames: boolean;
  /** How many; null for a study kept before this was recorded. */
  frameCount: number | null;
  /** The latest moment a frame was taken, seconds from the start; null when unknown (YouTube stills carry no time). */
  framesToSec: number | null;
  /** The cover picture was read. */
  cover: boolean;
  /** The caption had words. */
  caption: boolean;
  /** Views, likes or comments were known. */
  numbers: boolean;
  /** The video file was measured for cuts and pace (lib/nicheScan/editing.ts). */
  measured: boolean;
  audio: boolean;
  transcript: boolean;
};

/** The most a study can claim: the opening frames of the video, its cover, or its caption and numbers alone. */
export type StudyLevel = "frames" | "cover" | "caption";

/** Where a finding came from. `inferred`: the model's own wording or judgement, found in none of the sources. */
export type FindingBasis = "frames" | "cover" | "caption" | "measured" | "inferred" | "none";
export type Confidence = "high" | "medium" | "low";
export type FindingEvidence = { basis: FindingBasis; confidence: Confidence | null };

export const FINDING_KEYS = ["format", "onScreenText", "hook", "cta", "textStyle", "framing", "editing"] as const;
export type FindingKey = (typeof FINDING_KEYS)[number];
export type StudyFindings = Record<FindingKey, FindingEvidence>;

/** The parts of a studied Reel this file reads. */
export type StudiedLike = {
  caption?: string | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  format?: string | null;
  onScreenText?: string | null;
  hook?: string | null;
  cta?: { kind: string; text: string | null } | null;
  textStyle?: string | null;
  framing?: string | null;
  read?: StudyLevel;
  editing?: unknown;
  evidence?: StudySources | null;
};

const NONE: FindingEvidence = { basis: "none", confidence: null };

/** "1.5 s" → 1.5; a label without seconds ("halfway") → null. */
const secondsOf = (at: string): number | null => {
  const m = /^(\d+(?:\.\d+)?)\s*s$/.exec(at.trim());
  return m ? Number(m[1]) : null;
};

/** The sources of a study made now. Pure. */
export function sourcesOf(input: {
  frames: { at: string }[];
  cover: boolean;
  reel: Pick<StudiedLike, "caption" | "views" | "likes" | "comments">;
  measured: boolean;
}): StudySources {
  const times = input.frames.map((f) => secondsOf(f.at)).filter((t): t is number => t != null);
  return {
    v: 1,
    frames: input.frames.length > 0,
    frameCount: input.frames.length,
    framesToSec: times.length ? Math.max(...times) : null,
    cover: input.cover,
    caption: Boolean(input.reel.caption?.trim()),
    numbers: input.reel.views != null || input.reel.likes != null || input.reel.comments != null,
    measured: input.measured,
    audio: false,
    transcript: false,
  };
}

/**
 * The sources of a study kept before they were recorded, from the one thing it did record (`read`). The frame count
 * stays unknown rather than guessed. Pure.
 */
export function sourcesFromRead(w: StudiedLike): StudySources {
  const read = w.read ?? "caption";
  return {
    v: 1,
    frames: read === "frames",
    frameCount: read === "frames" ? null : 0,
    framesToSec: null,
    // A study kept as "frames" may or may not have had a cover; only "cover" says so for certain.
    cover: read === "cover",
    caption: Boolean(w.caption?.trim()),
    numbers: w.views != null || w.likes != null || w.comments != null,
    measured: w.editing != null,
    audio: false,
    transcript: false,
  };
}

/** A study's sources: as recorded, else worked out from what it kept. Pure. */
export const sourcesFor = (w: StudiedLike): StudySources => (w.evidence?.v === 1 ? w.evidence : sourcesFromRead(w));

/** What the study can claim to have looked at. Frames inside the video outrank the cover; the cover outranks the caption. Pure. */
export const levelOf = (s: StudySources): StudyLevel => (s.frames ? "frames" : s.cover ? "cover" : "caption");

/** Only a study that read frames inside the video looked at the video at all. Pure. */
export const sawVideo = (w: StudiedLike): boolean => sourcesFor(w).frames;

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Whether one line is found inside another, either way round, ignoring case and punctuation. Under 4 letters never matches. */
const within = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const x = norm(a);
  const y = norm(b);
  return x.length >= 4 && y.length >= 4 && (y.includes(x) || x.includes(y));
};

/**
 * Where each finding of a study came from and how confident it is. Code decides, from the sources and from whether
 * the finding's own words are found in them; the model is never asked how sure it is.
 *
 * - Words read off a picture, words found in the caption and numbers measured from the file are observations: high.
 * - A judgement about the video (its format, its framing) is medium from frames inside it and low from the cover
 *   or caption alone: nobody watched the video.
 * - "No call to action" means none was found in what was read, not that the video has none.
 */
export function findingsOf(w: StudiedLike): StudyFindings {
  const s = sourcesFor(w);
  const seen: FindingBasis | null = s.frames ? "frames" : s.cover ? "cover" : null;
  const judged: FindingEvidence = seen === "frames" ? { basis: "frames", confidence: "medium" } : seen === "cover" ? { basis: "cover", confidence: "low" } : { basis: "caption", confidence: "low" };

  const format: FindingEvidence = !w.format || w.format === "other" ? NONE : judged;
  const onScreenText: FindingEvidence = w.onScreenText && seen ? { basis: seen, confidence: "high" } : NONE;

  let hook: FindingEvidence = NONE;
  if (w.hook) {
    // On the cover alone, the line may not be the one the video opens with.
    if (seen && within(w.hook, w.onScreenText)) hook = { basis: seen, confidence: seen === "frames" ? "high" : "medium" };
    // A caption's first line is not what a viewer hears or reads first.
    else if (within(w.hook, w.caption)) hook = { basis: "caption", confidence: "low" };
    else hook = { basis: "inferred", confidence: "low" };
  }

  let cta: FindingEvidence = NONE;
  if (w.cta && w.cta.kind !== "none") {
    if (seen && within(w.cta.text, w.onScreenText)) cta = { basis: seen, confidence: "high" };
    else if (within(w.cta.text, w.caption)) cta = { basis: "caption", confidence: "high" };
    else cta = { basis: "inferred", confidence: "low" };
  }

  const textStyle: FindingEvidence = w.textStyle && seen ? { basis: seen, confidence: seen === "frames" ? "high" : "medium" } : NONE;
  // A cover is often a designed picture, not the shot.
  const framing: FindingEvidence = w.framing && seen ? { basis: seen, confidence: seen === "frames" ? "medium" : "low" } : NONE;
  const editing: FindingEvidence = w.editing != null ? { basis: "measured", confidence: "high" } : NONE;

  return { format, onScreenText, hook, cta, textStyle, framing, editing };
}

/** What a study looked at, in plain words, for a person. Never calls a cover-only read a video analysis. Pure. */
export function sourcesLine(s: StudySources): string {
  const also = [s.frames && s.cover ? "the cover" : null, s.caption ? "the caption" : null].filter(Boolean);
  const and = also.length ? ` and ${also.join(" and ")}` : "";
  const sound = "No sound or speech was read.";
  if (s.frames) {
    const n = s.frameCount == null ? "Frames" : s.frameCount === 1 ? "1 frame" : `${s.frameCount} frames`;
    const upTo = s.framesToSec != null ? ` from the first ${s.framesToSec} seconds` : "";
    return `${n}${upTo} of the video${and}. The rest of the video was not seen. ${sound}`;
  }
  if (s.cover) return `The cover picture${s.caption ? " and the caption" : ""} only. The video itself was not seen. ${sound}`;
  return `${s.caption ? "The caption" : "The numbers"} only. Nothing of the video was seen. ${sound}`;
}

export type BasisCounts = { frames: number; cover: number; caption: number };

/** How many studies reached each level. Pure. */
export function basisCounts(watched: StudiedLike[]): BasisCounts {
  const out: BasisCounts = { frames: 0, cover: 0, caption: 0 };
  for (const w of watched) out[levelOf(sourcesFor(w))]++;
  return out;
}

/** The counts as one clause for a prompt or a report: "12 from frames inside the video, 28 from the cover and caption only". Pure. */
export function basisClause(c: BasisCounts): string {
  const parts = [
    c.frames ? `${c.frames} from frames inside the video` : null,
    c.cover ? `${c.cover} from the cover and caption only` : null,
    c.caption ? `${c.caption} from the caption only` : null,
  ].filter(Boolean);
  return parts.join(", ");
}

/** A finding as the pattern rules count it (lib/library/patternStatus.ts): seen, measured, or only inferred. Pure. */
export const techniqueBasis = (f: FindingEvidence): "seen" | "measured" | "inferred" =>
  f.basis === "measured" ? "measured" : f.basis === "frames" ? "seen" : "inferred";
