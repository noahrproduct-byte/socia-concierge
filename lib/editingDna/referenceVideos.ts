// Reference videos on My editing style (brief section 29, tracker rows 17 and 28; Noah, 2026-12-08: "support
// reference videos and covers; prefer storing authorized source identifiers and reusable analysis over duplicating
// media files"). A reference is a video the customer wants SOCIA to learn from. It is stored apart from the brand's
// own videos (./types.ts origin "selected_reference") and is never counted as what the brand does (./evidence.ts,
// ./samplePlan.ts).
//
// What is kept: the platform, the video's own id (an Instagram short code or a YouTube video id) and its link,
// rebuilt from that id. Never the file, a frame, a cover image, the account's name, the caption or the words on
// screen. Adding a reference starts no look and calls no model: SOCIA reads nothing from the file (its row says
// "no file SOCIA may read", and a study reads only the connected account's own videos, ./run.ts sampleRows). Where
// SOCIA's shared per-video store (lib/videoObservations) already holds a finished look at the same public Reel,
// under the Reel's own key, the row says so; nothing is copied from it and nothing is paid for again.
//
// A cover is shown by reference, never stored: for YouTube the image the platform serves for every video id
// (i.ytimg.com); for Instagram none, because Instagram serves a cover link only with a fresh read and that link
// expires. coverHostOk is the one host check for a cover drawn in the browser (the hosts lib/nicheScan/study.ts
// IMAGE_HOSTS takes).
//
// Pure and browser-safe. The server half is ./referenceVideosServer.ts.

import { parseReelLink } from "@/lib/studioClips/referenceSource";
import type { DnaVideoInput } from "./types";

export type ReferencePlatform = "instagram" | "youtube";
/** A public video by its platform's own identifier, with the link rebuilt from it. */
export type ReferenceSource = { platform: ReferencePlatform; id: string; link: string };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

/** A pasted Instagram Reel or YouTube link as its platform and id, or null when it is neither. Pure. */
export function parseReferenceLink(raw: unknown): ReferenceSource | null {
  if (typeof raw !== "string" || raw.length > 1000) return null;
  const ig = parseReelLink(raw);
  if (ig) return { platform: "instagram", id: ig.code, link: ig.link };
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.replace(/^\//, "").replace(/\/$/, "");
  else if (YT_HOSTS.has(host)) {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else id = /^\/shorts\/([^/]+)\/?$/.exec(u.pathname)?.[1] ?? null;
  }
  if (!id || !YT_ID.test(id)) return null;
  return { platform: "youtube", id, link: `https://www.youtube.com/watch?v=${id}` };
}

/** The row's own key for a reference: one row per video per brand (the table is unique on brand, origin and this). */
export const referenceRef = (s: Pick<ReferenceSource, "platform" | "id">): string => `${s.platform === "instagram" ? "ig" : "yt"}:${s.id}`;

/** The video a stored reference row names, from its key; null for a row that is not one of these. Pure. */
export function sourceOfRow(row: { platform: string | null; sourceRef: string }): ReferenceSource | null {
  const m = /^(ig|yt):([A-Za-z0-9_-]{5,40})$/.exec(row.sourceRef);
  if (!m) return null;
  return m[1] === "ig" ? parseReferenceLink(`https://www.instagram.com/reel/${m[2]}/`) : parseReferenceLink(`https://www.youtube.com/watch?v=${m[2]}`);
}

/** Hosts a cover may be drawn from: Instagram's and YouTube's own image servers (lib/nicheScan/study.ts IMAGE_HOSTS). */
const COVER_HOSTS = [/(^|\.)cdninstagram\.com$/, /(^|\.)fbcdn\.net$/, /^i\d?\.ytimg\.com$/];
/** The link when it is an https image on a platform's own image server, else null. Pure. */
export function coverHostOk(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && COVER_HOSTS.some((re) => re.test(u.hostname)) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The cover the platform serves for this video, by reference; null where the platform serves none by id alone. Pure. */
export function coverOf(s: Pick<ReferenceSource, "platform" | "id">): string | null {
  return s.platform === "youtube" && YT_ID.test(s.id) ? `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg` : null;
}

/** What My editing style says about references. Sentence case, no dashes, nothing promised that is not done. */
export const REFERENCE_WORDS = {
  title: "Reference videos",
  lead: "A reference is a video you want SOCIA to learn from. It is kept apart from this brand's own videos and is never counted as what this brand does. SOCIA keeps only its link, never a copy of the video, and adding one starts no paid look. No finding on this page is made from a reference yet.",
  none: "This brand has no reference videos.",
  linkLabel: "Instagram Reel or YouTube link",
  add: "Add reference",
  pickTitle: "Or pick one SOCIA already holds for this brand",
  pickNone: "SOCIA holds no other videos for this brand that you can pick.",
  pickLoad: "Show videos SOCIA holds",
  remove: "Remove",
  removed: "Removed. SOCIA no longer keeps this reference.",
  added: "Added. SOCIA keeps its link with this brand's references.",
  already: "This video is already one of this brand's references.",
  noCover: "No cover: Instagram does not serve one by link alone.",
  linkOnly: "SOCIA keeps only this video's link. It does not copy or read the video, and it is never counted as what this brand does.",
  lookOnRecord: "When this reference was added, SOCIA already had a description of how this Reel looks from an earlier look. It was not paid for again.",
  notALink: "Paste a link to a public Instagram Reel or a YouTube video.",
  tooMany: "This brand has 50 reference videos, the most it can keep. Remove one first.",
} as const;

/** The most references one brand keeps. */
export const MAX_REFERENCES = 50;

/** The row a reference is stored as: its identifier and link, nothing read from it. Pure. */
export function referenceRow(s: ReferenceSource, lookOnRecord: boolean): DnaVideoInput {
  return {
    origin: "selected_reference",
    platform: s.platform,
    sourceRef: referenceRef(s),
    permalink: s.link,
    label: s.platform === "instagram" ? "Instagram Reel" : "YouTube video",
    // Only the link is held. A YouTube cover is served by the platform for the id; nothing else is available to SOCIA.
    availability: { metadata: false, thumbnail: coverOf(s) != null, footage: false, audio: false, transcript: false },
    // No file SOCIA may read: a study never opens it, and nothing is measured or looked at from it.
    analysisStatus: "unavailable",
    limitations: [REFERENCE_WORDS.linkOnly, ...(lookOnRecord ? [REFERENCE_WORDS.lookOnRecord] : [])],
  };
}
