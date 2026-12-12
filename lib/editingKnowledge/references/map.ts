// Library 3's reference videos from what SOCIA already holds about other
// accounts' videos (Phase 5, items 5a and 5b). Pure: nothing here fetches,
// asks a model or reads a table. docs/editing-knowledge/README.md, "Competitive
// library: where references and patterns come from", is the one explanation
// of what each source gives and never gives.
//
// Three sources, each mapped as far as it really goes, and only Instagram
// Reels (a YouTube Short gives no reference until YouTube's rules on keeping
// other channels' data are checked):
//   - a niche scan's studied Reel (lib/nicheScan/playbook.ts WatchedReel): its
//     published numbers; its pace, measured by ffmpeg from the video file
//     (lib/nicheScan/editing.ts); and, when a model looked at frames from
//     inside the video, the KIND of its hook and of its ask, and whether there
//     were words on screen;
//   - a trend watch (lib/trendWatch.ts Watch, the reel_watches row): whether
//     there were words on screen and how many people, as a model saw them;
//   - a "make a video like this" Reel (lib/studioClips/referenceSource.ts
//     ReelSource): what the platform published about it, nothing seen.
//
// Kept as little as the feature needs: the Reel's public link (always written
// as instagram.com/reel/<code>/, so no account name rides along in it), the
// Reel's own code, the published numbers, the measured pace and the schema's
// own enumerated values. Never an account's handle or display name, never the
// words on screen, a caption or a model's free-text description: those stay
// in the playbook, which the next research run replaces. Never anything heard,
// a visual value without footage or frames from it, a content format (one
// would make the reference lend its values to cuts in that format), or a
// performance class (that needs the account's baseline with at least
// MIN_SAMPLE posts, which these sources do not keep).

import { reelKey } from "@/lib/discoverStyle";
import type { CtaKind, WatchedReel } from "@/lib/nicheScan/playbook";
import type { ReelEditing } from "@/lib/nicheScan/editing";
import type { Watch } from "@/lib/trendWatch";
import type { ReelSource } from "@/lib/studioClips/referenceSource";
import type { StyleSpec } from "../style";
import { referenceInput, type Observation, type ReferenceInput } from "../types";

type Pacing = NonNullable<StyleSpec["pacing"]>;
type CtaSpec = NonNullable<StyleSpec["cta"]>["kind"];

const r2 = (n: number) => Math.round(n * 100) / 100;
const one = (n: number) => ({ min: n, max: n });
const isoOrNull = (v: string | null | undefined): string | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const urlOrNull = (v: string | null | undefined): string | null => {
  try { const u = new URL(String(v)); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
};
/** The one way a Reel's link is kept: by its code alone, so no account name in the link's path is kept with it. */
export const reelLink = (code: string): string => `https://www.instagram.com/reel/${code}/`;
const metricOf = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1e12 ? Math.round(n) : undefined);
const fin = (n: unknown, lo: number, hi: number): number | null => (typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi ? n : null);

/**
 * Words compared for a match: lowercase, letters and digits only. A match counts only when the shorter side has at
 * least MATCH_MIN_CHARS letters or digits and appears in the other as whole words, so a hook of emoji or punctuation
 * alone (nothing left) or of one letter never matches by chance.
 */
export const MATCH_MIN_CHARS = 4;
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function wordsOnScreen(words: string | null | undefined, onScreen: string | null | undefined): boolean {
  const w = norm(words ?? "");
  const s = norm(onScreen ?? "");
  if (w.replace(/ /g, "").length < MATCH_MIN_CHARS || !s) return false;
  return ` ${s} `.includes(` ${w} `);
}

/** What every source says about sound. */
export const NO_SOUND = "No sound: SOCIA gets no audio of other accounts' videos, so nothing heard is held.";
export const LIMITS = {
  pace: (sec: number) => `Pace measured by ffmpeg from the video file over the first ${r2(sec)} s; dissolves and whips count as cuts, and a fast camera move can read as one.`,
  seen: "Hook kind, the kind of ask and whether there were words on screen were read by a model from the cover and up to three frames inside the video, not measured. The words themselves are not kept.",
  coverOnly: "Only the cover image and the caption were read: what a model saw on a cover is not kept as a fact about the video.",
  captionOnly: "Only the caption and the published numbers were read; nothing of the picture was seen.",
  noPace: "The video file could not be read, so its pace is not measured.",
  multiple: (m: number) => `Did ${r2(m)} times its account's usual; the account's baseline and its sample size are not kept, so no performance class is given.`,
  watch: "What a model saw in a few frames taken across the video; no frame times, no numbers and nothing measured.",
  noFormat: "No content format: a Reel format is not one of the style schema's formats.",
  chosen: "Chosen in Discover or by its link; SOCIA's server has not looked at it (the editor reads it in the person's browser).",
  linkOnly: "Only its link is held: the numbers the platform published about it were not with the request.",
} as const;
/** The fixed words of an observation: SOCIA's, never the video's or a model's. */
export const SAID = {
  shot: (i: number, sec: number) => `Shot ${i}, ${r2(sec)} s (a picture change measured by ffmpeg)`,
  textOnScreen: "Words on screen (seen by a model; the words are not kept)",
  people: (p: Watch["people"]) => `People seen by a model: ${p}`,
} as const;

const PERMISSIONS = "Public Reel read through Instagram's official Business Discovery data, as the niche scan reads it.";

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

/** A measurement fit to use, or null: a value that is not a number, negative or beyond an hour is dropped on its own. */
function cleanEditing(e: ReelEditing | null | undefined): { measuredSec: number; cuts: number[]; durationSec: number | null; firstCutSec: number | null } | null {
  const measuredSec = fin(e?.measuredSec, 0.1, 3600);
  if (!e || measuredSec == null) return null;
  const cuts = (Array.isArray(e.cuts) ? e.cuts : []).filter((c): c is number => fin(c, 0, measuredSec) != null && c > 0 && c < measuredSec).sort((a, b) => a - b);
  const first = fin(e.firstCutSec, 0, measuredSec);
  return { measuredSec, cuts, durationSec: fin(e.durationSec, 0.1, 3600), firstCutSec: first != null && first > 0 && first < measuredSec ? first : null };
}

/** The shots of the measured window, each with its start and end (seconds). */
function shotsOf(e: { measuredSec: number; cuts: number[] }): { from: number; to: number }[] {
  const ends = [0, ...e.cuts, e.measuredSec];
  const out: { from: number; to: number }[] = [];
  for (let i = 1; i < ends.length; i++) if (ends[i] > ends[i - 1]) out.push({ from: r2(ends[i - 1]), to: r2(ends[i]) });
  return out;
}

/**
 * A Reel's measured pace in the style schema (5b). Every number comes from the ffmpeg measurement: the length of
 * the file, the mean shot length and cuts per minute over the measured window, when the first cut came, and the
 * spread of the shot lengths. A value out of the schema's range is left out on its own. Null when nothing measured
 * is usable. Pure.
 */
export function paceOf(raw: ReelEditing | null | undefined): Pacing | null {
  const e = cleanEditing(raw);
  if (!e) return null;
  const shots = shotsOf(e);
  if (!shots.length) return null;
  const lengths = shots.map((s) => s.to - s.from);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const perMin = r2(((shots.length - 1) / e.measuredSec) * 60);
  const out: Pacing = { avgShotSec: one(r2(mean)) };
  if (perMin <= 600) out.cutsPerMin = one(perMin);
  if (e.durationSec != null) out.durationSec = one(r2(e.durationSec));
  if (e.firstCutSec != null) out.openingShotSec = one(r2(e.firstCutSec));
  if (lengths.length >= 2 && mean > 0) {
    const sd = Math.sqrt(lengths.reduce((a, l) => a + (l - mean) ** 2, 0) / lengths.length);
    out.shotLengthCv = one(Math.min(10, r2(sd / mean)));
  }
  return out;
}

/** Each measured shot as an observation, measured (at most 60). */
export function shotObservations(raw: ReelEditing | null | undefined): Observation[] {
  const e = cleanEditing(raw);
  if (!e) return [];
  return shotsOf(e).slice(0, 60).map((s, i) => ({ fromSec: s.from, toSec: s.to, kind: "shot", text: SAID.shot(i + 1, s.to - s.from), basis: "measured" }));
}

/** The same reference with only its published numbers: what is kept when anything seen or measured does not hold. */
function numbersOnly(r: ReferenceInput): ReferenceInput {
  return {
    ...r, characteristics: {}, observations: [], analysisStatus: "unavailable",
    availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false },
    limitations: [LIMITS.noPace, LIMITS.captionOnly, NO_SOUND, LIMITS.noFormat],
  };
}

/**
 * A niche scan's studied Reel as a reference (5a, 5b). Instagram only. `footage` is true when the scan reached the
 * video file (its pace was measured, or frames inside it were read); `thumbnail` when a model looked at its cover.
 * The model's readings (hook kind, ask kind, words on screen or not) are kept only when frames from inside the video
 * were read, and are marked "described"; the pace only when measured, marked "measured". Null when the Reel cannot be
 * a reference. Pure.
 */
export function referenceFromWatched(r: WatchedReel, o: { niche: string | null; now: Date }): ReferenceInput | null {
  const given = urlOrNull(r.url);
  const code = given ? reelKey(given) : null;
  if (r.platform !== "instagram" || !code) return null;
  const contentUrl = reelLink(code);
  const framesRead = r.read === "frames";
  const pace = paceOf(r.editing);
  const footage = Boolean(pace) || framesRead;
  const characteristics: StyleSpec = {};
  const observations: Observation[] = [];
  const limitations: string[] = [];
  if (pace) {
    characteristics.pacing = pace;
    observations.push(...shotObservations(r.editing));
    limitations.push(LIMITS.pace(cleanEditing(r.editing)!.measuredSec));
  } else limitations.push(LIMITS.noPace);
  if (framesRead) {
    // The hook is a text hook only when its words are the words a model read on screen.
    if (wordsOnScreen(r.hook, r.onScreenText)) characteristics.hooks = { kinds: ["text"] };
    const ask = CTA_OF[r.cta.kind];
    // An ask is the video's only when its words were read on screen; one from the caption alone is not.
    if (ask && wordsOnScreen(r.cta.text, r.onScreenText)) characteristics.cta = { kind: ask };
    if (r.onScreenText?.trim()) {
      const end = r2(cleanEditing(r.editing)?.durationSec ?? cleanEditing(r.editing)?.measuredSec ?? 0);
      observations.push({ fromSec: 0, toSec: end, kind: "text", text: SAID.textOnScreen, basis: "described" });
    }
    limitations.push(LIMITS.seen);
  } else limitations.push(r.read === "cover" ? LIMITS.coverOnly : LIMITS.captionOnly);
  const m = fin(r.multiplier, 0, 1e6);
  if (m != null) limitations.push(LIMITS.multiple(m));
  limitations.push(NO_SOUND, LIMITS.noFormat);
  const metrics = { views: metricOf(r.views), likes: metricOf(r.likes), comments: metricOf(r.comments) };
  const kept = Object.fromEntries(Object.entries(metrics).filter(([, v]) => v !== undefined));
  const ref: ReferenceInput = {
    platform: "instagram",
    accountHandle: null,
    accountName: null,
    contentUrl,
    publishedAt: isoOrNull(r.publishedAt),
    analyzedAt: o.now.toISOString(),
    industry: o.niche?.trim() ? o.niche.trim().slice(0, 80) : null,
    format: null,
    metrics: kept,
    metricsAt: Object.keys(kept).length ? o.now.toISOString() : null,
    baseline: null,
    performance: "unknown",
    availability: { metadata: true, thumbnail: r.read === "cover" || (framesRead && Boolean(r.thumb)), footage, audio: false, transcript: false },
    permissions: PERMISSIONS,
    analysisStatus: footage ? "partial" : "unavailable",
    limitations,
    characteristics,
    observations,
    source: "competitor",
    sourceRef: `instagram ${code}`,
    isSynthetic: false,
  };
  // A value that does not hold drops what was seen and measured, never the Reel and its published numbers.
  if (referenceInput.safeParse(ref).success) return ref;
  const plain = numbersOnly(ref);
  return referenceInput.safeParse(plain).success ? plain : null;
}

/**
 * A trend watch (one reel_watches row) as a reference. Frames of the video were looked at, so the footage was
 * reached; what is kept is whether there were words on screen and how many people, marked "described". No numbers,
 * no cover, nothing measured, none of the model's words. Null when the key is not a Reel's. Pure.
 */
export function referenceFromWatch(w: { reelKey: string; handle: string | null; watch: Watch; watchedAt: string | null }, o: { niche: string | null; now: Date }): ReferenceInput | null {
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(w.reelKey)) return null;
  const observations: Observation[] = [];
  if (w.watch.onScreen.length) observations.push({ fromSec: 0, toSec: 0, kind: "text", text: SAID.textOnScreen, basis: "described" });
  if (w.watch.people !== "unclear") observations.push({ fromSec: 0, toSec: 0, kind: "framing", text: SAID.people(w.watch.people), basis: "described" });
  return {
    platform: "instagram",
    accountHandle: null,
    accountName: null,
    contentUrl: reelLink(w.reelKey),
    analyzedAt: isoOrNull(w.watchedAt) ?? o.now.toISOString(),
    industry: o.niche?.trim() ? o.niche.trim().slice(0, 80) : null,
    format: null,
    availability: { metadata: false, thumbnail: false, footage: true, audio: false, transcript: false },
    permissions: PERMISSIONS,
    analysisStatus: "partial",
    limitations: [LIMITS.watch, NO_SOUND, LIMITS.noFormat],
    characteristics: {},
    observations,
    source: "discover",
    sourceRef: `instagram ${w.reelKey}`,
    isSynthetic: false,
  };
}

/**
 * A "make a video like this" Reel as a reference: what the platform published (views), nothing seen, so no
 * characteristics and no observations. `pending`: SOCIA's server has not looked at it. Without any published number
 * (the brief route holds only the Reel's code) `metadata` is false and a limitation says only the link is held.
 * Instagram only; null without an Instagram Reel link. Pure.
 */
export function referenceFromSource(src: Pick<ReelSource, "link"> & Partial<ReelSource>, o: { now: Date }): ReferenceInput | null {
  const given = urlOrNull(src.link);
  const code = given ? reelKey(given) : null;
  if (!given || !/(^|\.)instagram\.com$/i.test(new URL(given).hostname) || !code || !/^[A-Za-z0-9_-]{5,40}$/.test(code)) return null;
  const contentUrl = reelLink(code);
  const views = metricOf(src.views);
  const m = fin(src.multiplier, 0, 1e6);
  // What the platform published about it, when the request carried any; otherwise only the link, and it says so.
  const published = views !== undefined || m != null;
  const limitations: string[] = [LIMITS.chosen];
  if (!published) limitations.push(LIMITS.linkOnly);
  if (m != null) limitations.push(LIMITS.multiple(m));
  limitations.push(NO_SOUND, LIMITS.noFormat);
  return {
    platform: "instagram",
    accountHandle: null,
    accountName: null,
    contentUrl,
    format: null,
    metrics: views !== undefined ? { views } : {},
    metricsAt: views !== undefined ? o.now.toISOString() : null,
    availability: { metadata: published, thumbnail: false, footage: false, audio: false, transcript: false },
    permissions: PERMISSIONS,
    analysisStatus: "pending",
    limitations,
    source: "user_selected",
    sourceRef: `instagram ${code}`,
    isSynthetic: false,
  };
}
