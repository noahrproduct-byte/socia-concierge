// Library 3's reference videos from what SOCIA already holds about other
// accounts' videos (Phase 5, items 5a and 5b). Pure: nothing here fetches,
// asks a model or reads a table. docs/editing-knowledge/README.md, "Competitive
// library: where references and patterns come from", is the one explanation
// of what each source gives and never gives.
//
// Three sources, each mapped as far as it really goes:
//   - a niche scan's studied Reel (lib/nicheScan/playbook.ts WatchedReel): its
//     published numbers; its pace, measured by ffmpeg from the video file
//     (lib/nicheScan/editing.ts); and, when a model looked at frames from
//     inside the video, the hook kind, the ask and the on-screen words it read;
//   - a trend watch (lib/trendWatch.ts Watch, the reel_watches row): a model's
//     words about frames of the video, nothing measured and no numbers;
//   - a "make a video like this" Reel (lib/studioClips/referenceSource.ts
//     ReelSource): what the platform published about it, nothing seen.
//
// What a reference never holds: anything heard (SOCIA gets no sound of other
// accounts' Reels), a visual value without footage or frames from it, a
// content format (a Reel format is not one of the schema's formats, and a
// format would make the reference lend its values to cuts in that format), and
// a performance class (that needs the account's baseline with at least
// MIN_SAMPLE posts, which these sources do not keep).

import { reelKey } from "@/lib/discoverStyle";
import type { CtaKind, WatchedReel } from "@/lib/nicheScan/playbook";
import type { ReelEditing } from "@/lib/nicheScan/editing";
import type { Watch } from "@/lib/trendWatch";
import type { ReelSource } from "@/lib/studioClips/referenceSource";
import type { StyleSpec } from "../style";
import type { Observation, ReferenceInput } from "../types";

type Pacing = NonNullable<StyleSpec["pacing"]>;
type CtaSpec = NonNullable<StyleSpec["cta"]>["kind"];

const r2 = (n: number) => Math.round(n * 100) / 100;
const one = (n: number) => ({ min: n, max: n });
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const isoOrNull = (v: string | null | undefined): string | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const urlOrNull = (v: string | null | undefined): string | null => {
  try { const u = new URL(String(v)); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
};
const cleanHandle = (h: string | null | undefined) => (h ? h.replace(/^@/, "").trim() || null : null);
const metricOf = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();

/** What every source says about sound. */
export const NO_SOUND = "No sound: SOCIA gets no audio of other accounts' videos, so nothing heard is held.";
export const LIMITS = {
  pace: (sec: number) => `Pace measured by ffmpeg from the video file over the first ${r2(sec)} s; dissolves and whips count as cuts, and a fast camera move can read as one.`,
  seen: "Hook kind, the ask and the on-screen words were read by a model from the cover and up to three frames inside the video, not measured.",
  coverOnly: "Only the cover image and the caption were read: what a model saw on a cover is not kept as a fact about the video.",
  captionOnly: "Only the caption and the published numbers were read; nothing of the picture was seen.",
  noPace: "The video file could not be read, so its pace is not measured.",
  multiple: (m: number, basis: string) => `Did ${r2(m)} times its account's usual (${basis}); the account's baseline and its sample size are not kept, so no performance class is given.`,
  watch: "What a model saw in a few frames taken across the video; no frame times, no numbers and nothing measured.",
  noFormat: "No content format: a Reel format is not one of the style schema's formats.",
  chosen: "Chosen in Discover or by its link; SOCIA's server has not looked at it (the editor reads it in the person's browser).",
} as const;

const PERMISSIONS: Record<string, string> = {
  instagram: "Public Reel read through Instagram's official Business Discovery data, as the niche scan reads it.",
  youtube: "Public Short read through the YouTube Data API, as the niche scan reads it.",
};

/** The scan's ask kinds in the style schema's words; an ask the schema has no place for is left out. */
export const CTA_OF: Record<CtaKind, CtaSpec | null> = {
  send_to: "share",
  tag: "comment",
  comment_for: "comment",
  follow: "follow",
  visit: "visit",
  save: "save",
  none: null,
};

/** The shots of the measured window, each with its start and end (seconds). */
function shotsOf(e: ReelEditing): { from: number; to: number }[] {
  const ends = [0, ...e.cuts.filter((c) => c > 0 && c < e.measuredSec), e.measuredSec];
  const out: { from: number; to: number }[] = [];
  for (let i = 1; i < ends.length; i++) if (ends[i] > ends[i - 1]) out.push({ from: r2(ends[i - 1]), to: r2(ends[i]) });
  return out;
}

/**
 * A Reel's measured pace in the style schema (5b). Every number comes from the ffmpeg measurement: the length of
 * the file, the mean shot length and cuts per minute over the measured window, when the first cut came, and the
 * spread of the shot lengths. Nothing when the window is empty. Pure.
 */
export function paceOf(e: ReelEditing | null | undefined): Pacing | null {
  if (!e || !(e.measuredSec > 0)) return null;
  const shots = shotsOf(e);
  if (!shots.length) return null;
  const lengths = shots.map((s) => s.to - s.from);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const out: Pacing = {
    avgShotSec: one(r2(mean)),
    cutsPerMin: one(r2((Math.max(0, shots.length - 1) / e.measuredSec) * 60)),
  };
  if (e.durationSec != null && e.durationSec > 0) out.durationSec = one(r2(e.durationSec));
  if (e.firstCutSec != null) out.openingShotSec = one(r2(e.firstCutSec));
  if (lengths.length >= 2 && mean > 0) {
    const sd = Math.sqrt(lengths.reduce((a, l) => a + (l - mean) ** 2, 0) / lengths.length);
    out.shotLengthCv = one(Math.min(10, r2(sd / mean)));
  }
  return out;
}

/** Each measured shot as an observation, measured (at most 60). */
export function shotObservations(e: ReelEditing | null | undefined): Observation[] {
  if (!e) return [];
  return shotsOf(e).slice(0, 60).map((s, i) => ({ fromSec: s.from, toSec: s.to, kind: "shot", text: `Shot ${i + 1}, ${r2(s.to - s.from)} s (a picture change measured by ffmpeg)`, basis: "measured" }));
}

/**
 * A niche scan's studied Reel as a reference (5a, 5b). `footage` is true when the scan reached the video file (its
 * pace was measured, or frames inside it were read); `thumbnail` when a model looked at its cover. The model's
 * readings (hook kind, ask, on-screen words, text look and framing in words) are kept only when frames from inside
 * the video were read, and are marked "described"; the pace is kept only when measured, and marked "measured".
 * Null when the Reel's platform or link cannot be a reference. Pure.
 */
export function referenceFromWatched(r: WatchedReel, o: { niche: string | null; now: Date }): ReferenceInput | null {
  const platform = r.platform === "instagram" || r.platform === "youtube" ? r.platform : null;
  const contentUrl = urlOrNull(r.url);
  if (!platform || !contentUrl) return null;
  const framesRead = r.read === "frames";
  const pace = paceOf(r.editing);
  const footage = Boolean(pace) || framesRead;
  const characteristics: StyleSpec = {};
  const observations: Observation[] = [];
  const limitations: string[] = [];
  if (pace) {
    characteristics.pacing = pace;
    observations.push(...shotObservations(r.editing));
    limitations.push(LIMITS.pace(r.editing!.measuredSec));
  } else limitations.push(LIMITS.noPace);
  const end = r.editing?.durationSec ?? r.editing?.measuredSec ?? 0;
  if (framesRead) {
    const onScreen = r.onScreenText?.trim() || null;
    // The hook is a text hook only when its words are the words a model read on screen.
    if (r.hook && onScreen && norm(onScreen).includes(norm(r.hook))) characteristics.hooks = { kinds: ["text"] };
    const ask = CTA_OF[r.cta.kind];
    // An ask is the video's only when its words were read on screen; one from the caption alone is not.
    if (ask && r.cta.text && onScreen && norm(onScreen).includes(norm(r.cta.text))) characteristics.cta = { kind: ask };
    const seen = (kind: Observation["kind"], text: string): Observation => ({ fromSec: 0, toSec: r2(Math.max(0, end)), kind, text: clip(text, 300), basis: "described" });
    if (onScreen) observations.push(seen("text", `On screen in the cover or a frame (time not known): "${onScreen}"`));
    if (r.textStyle) observations.push(seen("text", `Text look in a model's words: ${r.textStyle}`));
    if (r.framing) observations.push(seen("framing", `Framing in a model's words: ${r.framing}`));
    limitations.push(LIMITS.seen);
  } else limitations.push(r.read === "cover" ? LIMITS.coverOnly : LIMITS.captionOnly);
  if (r.multiplier != null && Number.isFinite(r.multiplier)) limitations.push(clip(LIMITS.multiple(r.multiplier, r.basis), 300));
  limitations.push(NO_SOUND, LIMITS.noFormat);
  const metrics = { views: metricOf(r.views), likes: metricOf(r.likes), comments: metricOf(r.comments) };
  const kept = Object.fromEntries(Object.entries(metrics).filter(([, v]) => v !== undefined));
  return {
    platform,
    accountHandle: cleanHandle(r.handle),
    accountName: r.account?.trim() ? clip(r.account.trim(), 200) : null,
    contentUrl,
    publishedAt: isoOrNull(r.publishedAt),
    analyzedAt: o.now.toISOString(),
    industry: o.niche?.trim() ? clip(o.niche.trim(), 80) : null,
    format: null,
    metrics: kept,
    metricsAt: Object.keys(kept).length ? o.now.toISOString() : null,
    baseline: null,
    performance: "unknown",
    availability: { metadata: true, thumbnail: r.read === "cover" || (framesRead && Boolean(r.thumb)), footage, audio: false, transcript: false },
    permissions: PERMISSIONS[platform],
    analysisStatus: footage ? "partial" : "unavailable",
    limitations,
    characteristics,
    observations,
    source: "competitor",
    sourceRef: `niche scan ${o.now.toISOString().slice(0, 10)}`,
    isSynthetic: false,
  };
}

/**
 * A trend watch (one reel_watches row) as a reference. Frames of the video were looked at, so the footage was
 * reached; what is kept is the model's words, marked "described", and the opening in the schema's own place
 * (shots.opening, a description in words). No numbers, no cover, nothing measured. Null when the key is not a
 * Reel's. Pure.
 */
export function referenceFromWatch(w: { reelKey: string; handle: string | null; watch: Watch; watchedAt: string | null }, o: { niche: string | null; now: Date }): ReferenceInput | null {
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(w.reelKey)) return null;
  const seen = (kind: Observation["kind"], text: string): Observation => ({ fromSec: 0, toSec: 0, kind, text: clip(text, 300), basis: "described" });
  const observations: Observation[] = [];
  if (w.watch.opening) observations.push(seen("shot", `Opening in a model's words: ${w.watch.opening}`));
  if (w.watch.editing) observations.push(seen("shot", `Shot and cut in a model's words: ${w.watch.editing}`));
  if (w.watch.format) observations.push(seen("shot", `Format in a model's words: ${w.watch.format}`));
  for (const t of w.watch.onScreen) observations.push(seen("text", `On screen in a frame (time not known): "${t}"`));
  if (w.watch.people !== "unclear") observations.push(seen("framing", `People: ${w.watch.people}`));
  return {
    platform: "instagram",
    accountHandle: cleanHandle(w.handle),
    accountName: null,
    contentUrl: `https://www.instagram.com/reel/${w.reelKey}/`,
    analyzedAt: isoOrNull(w.watchedAt) ?? o.now.toISOString(),
    industry: o.niche?.trim() ? clip(o.niche.trim(), 80) : null,
    format: null,
    availability: { metadata: false, thumbnail: false, footage: true, audio: false, transcript: false },
    permissions: PERMISSIONS.instagram,
    analysisStatus: "partial",
    limitations: [LIMITS.watch, NO_SOUND, LIMITS.noFormat],
    characteristics: w.watch.opening ? { shots: { opening: clip(w.watch.opening, 200) } } : {},
    observations,
    source: "discover",
    sourceRef: `trend watch ${w.reelKey}`,
    isSynthetic: false,
  };
}

/**
 * A "make a video like this" Reel as a reference: what the platform published (views), nothing seen, so no
 * characteristics and no observations. `pending`: SOCIA's server has not looked at it. Null without a usable link. Pure.
 */
export function referenceFromSource(src: ReelSource, o: { now: Date }): ReferenceInput | null {
  const contentUrl = urlOrNull(src.link);
  if (!contentUrl || !reelKey(contentUrl)) return null;
  const views = metricOf(src.views);
  const limitations: string[] = [LIMITS.chosen];
  if (src.multiplier != null && Number.isFinite(src.multiplier)) limitations.push(LIMITS.multiple(src.multiplier, "views against its account's median"));
  limitations.push(NO_SOUND, LIMITS.noFormat);
  return {
    platform: "instagram",
    accountHandle: cleanHandle(src.handle),
    accountName: src.account?.trim() ? clip(src.account.trim(), 200) : null,
    contentUrl,
    format: null,
    metrics: views !== undefined ? { views } : {},
    metricsAt: views !== undefined ? o.now.toISOString() : null,
    availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false },
    permissions: PERMISSIONS.instagram,
    analysisStatus: "pending",
    limitations,
    source: "user_selected",
    sourceRef: src.code ? `discover ${src.code}` : null,
    isSynthetic: false,
  };
}
