// What Autopilot knows about each clip, read from what Content Studio already stored when the clip was understood
// (the clip card, the measured facts and the transcript in studio_clips), plus the customer's word on the clip and
// whether it was already used in a video. Nothing is analysed again here and no new model call is made: this is the
// persistent, searchable layer over existing analysis. Pure.
import { burnedText } from "./montage";
import type { ClipCard, Transcript } from "@/lib/studioClips/types";

export type LibraryRow = {
  id: string;
  project_id: string;
  fingerprint: string;
  name: string;
  duration_s: number | null;
  created_at: string;
  /** Last change to the clip row (an upload finishing writes it). */
  updated_at?: string | null;
  card: ClipCard | null;
  /** Optional: the library read leaves the transcript out (the card's speech summary is enough) to keep the read small. */
  transcript?: Transcript | null;
  feedback?: { verdict?: unknown } | null;
  /** Keyframes in the bucket; the page shows the first as the clip's picture. */
  frames?: { t: number; path: string }[] | null;
  status?: string | null;
  purged_at?: string | null;
};

export type Verdict = "good" | "weak" | "skip";
export const isVerdict = (v: unknown): v is Verdict => v === "good" || v === "weak" || v === "skip";

export type Observation = {
  clipId: string;
  fingerprint: string;
  name: string;
  durationSec: number;
  addedAt: string;
  subject: string;
  action: string;
  setting: string;
  people: ClipCard["people"];
  tags: string[];
  /** Moments with their seconds, strongest first. */
  moments: { start: number; end: number; label: string; strength: "strong" | "good" | "weak"; sound: boolean }[];
  speech: { present: boolean; summary: string; hookLine: string | null; words: number };
  /** Could open a video: the card said so, or a spoken hook line was heard. */
  hook: boolean;
  /** good: usable as is; fair: usable with fixes the editor makes (exposure, levels); poor: recommend replacing. */
  quality: "good" | "fair" | "poor";
  qualityNotes: string[];
  /** Picture that works without its sound: no speech and at least one good moment. */
  broll: boolean;
  /** How many videos the same footage is already in (any copy of it). */
  usedIn: number;
  feedback: Verdict | null;
  /** Text an earlier edit put on the picture, as the card describes it (montage.ts burnedText): the clip is not used. */
  burnedText?: string | null;
};

const VISUAL_POOR = new Set(["dark", "low_contrast"]);

export function qualityOf(card: ClipCard): { quality: Observation["quality"]; notes: string[] } {
  const v = card.quality.visual, a = card.quality.audio;
  const strong = card.moments.some((m) => m.strength !== "weak");
  if (!strong && (VISUAL_POOR.has(v) || v === "mixed")) return { quality: "poor", notes: card.quality.notes.slice(0, 3) };
  if (VISUAL_POOR.has(v) || v === "bright" || v === "mixed" || (card.speech.present && (a === "noisy" || a === "quiet"))) return { quality: "fair", notes: card.quality.notes.slice(0, 3) };
  return { quality: "good", notes: card.quality.notes.slice(0, 3) };
}

const RANK = { strong: 0, good: 1, weak: 2 } as const;

/** One clip's observation, or null when it hasn't been understood (no card) or its footage is gone. */
export function observe(r: LibraryRow, usedIn = 0): Observation | null {
  const card = r.card;
  if (!card || r.purged_at || r.status === "expired" || r.status === "failed") return null;
  const { quality, notes } = qualityOf(card);
  // Without the transcript the card decides; with it, a card that thought it heard speech but no word was transcribed is silent.
  const words = r.transcript ? r.transcript.words?.length ?? 0 : null;
  const speaks = card.speech.present && (words == null || words > 0);
  const moments = [...card.moments]
    .sort((a, b) => RANK[a.strength] - RANK[b.strength] || a.start - b.start)
    .slice(0, 6)
    .map((m) => ({ start: m.start, end: m.end, label: m.label, strength: m.strength, sound: Boolean(m.sound) }));
  const verdict = isVerdict(r.feedback?.verdict) ? r.feedback!.verdict as Verdict : null;
  return {
    clipId: r.id, fingerprint: r.fingerprint, name: r.name, durationSec: r.duration_s ?? 0, addedAt: r.created_at,
    subject: card.subject, action: card.action, setting: card.setting, people: card.people, tags: card.tags.slice(0, 8),
    moments,
    speech: { present: speaks, summary: card.speech.summary, hookLine: card.speech.hookLine, words: words ?? 0 },
    hook: card.openerCandidate || Boolean(card.speech.hookLine),
    quality, qualityNotes: notes,
    broll: !(speaks && (words == null || words > 8)) && moments.some((m) => m.strength !== "weak"),
    usedIn, feedback: verdict, burnedText: burnedText(card),
  };
}

/** The library as Autopilot reads it: one entry per piece of footage (the newest copy), understood clips only, newest first. */
export function libraryObservations(rows: LibraryRow[], usedByFingerprint: Map<string, number>): Observation[] {
  const seen = new Set<string>();
  const out: Observation[] = [];
  for (const r of [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (seen.has(r.fingerprint)) continue;
    const o = observe(r, usedByFingerprint.get(r.fingerprint) ?? 0);
    if (!o) continue;
    seen.add(r.fingerprint);
    out.push(o);
  }
  return out;
}

/** Plain search over what was seen and heard: every word of the query must appear somewhere in the clip's observation. */
export function searchObservations(list: Observation[], query: string): Observation[] {
  const terms = query.toLowerCase().split(/\s+/).map((t) => t.replace(/[^\p{L}\p{N}-]/gu, "")).filter((t) => t.length >= 2).slice(0, 6);
  if (!terms.length) return list;
  return list.filter((o) => {
    const hay = [o.subject, o.action, o.setting, o.name, o.speech.summary, o.speech.hookLine ?? "", ...o.tags, ...o.moments.map((m) => m.label)].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

const s1 = (n: number) => (Math.round(n * 10) / 10).toString();

/**
 * One clip on one line for the discovery prompt, under a short alias (c1, c2...) so the model never has to copy an
 * id. Only what the card and the measurements say; nothing is guessed.
 */
export function promptLine(alias: string, o: Observation): string {
  const parts = [
    `${alias} | ${s1(o.durationSec)}s | added ${o.addedAt.slice(0, 10)}`,
    `subject: ${o.subject}`, `action: ${o.action}`, `setting: ${o.setting}`,
    o.people !== "none" && o.people !== "unknown" ? `people: ${o.people}` : "",
    o.moments.length ? `moments: ${o.moments.map((m) => `${s1(m.start)}-${s1(m.end)} ${m.strength} "${m.label}"${m.sound ? " (sound)" : ""}`).join("; ")}` : "",
    o.speech.present ? `speech${o.speech.words ? ` (${o.speech.words} words)` : ""}: ${o.speech.summary}${o.speech.hookLine ? ` | hook line: "${o.speech.hookLine}"` : ""}` : "no speech",
    `quality: ${o.quality}${o.qualityNotes.length ? ` (${o.qualityNotes.join(", ")})` : ""}`,
    o.tags.length ? `tags: ${o.tags.join(", ")}` : "",
    o.usedIn ? `already used in ${o.usedIn} video${o.usedIn === 1 ? "" : "s"}` : "",
    o.feedback === "weak" ? "the customer marked this shot weak" : o.feedback === "good" ? "the customer likes this shot" : "",
    o.burnedText ? `HAS TEXT FROM AN EARLIER EDIT ON THE PICTURE (${o.burnedText}): never use this clip` : "",
  ];
  return parts.filter(Boolean).join(" | ");
}
