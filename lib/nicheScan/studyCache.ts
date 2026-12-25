// Shared study cache for the niche scan (Noah, 2026-12-10: "SOCIA should not repeatedly pay to understand the same
// unchanged video"). What one study read from a public competitor Reel (its format, on-screen text, hook, CTA, text
// style, framing, how it's cut) is kept by the Reel's address, so the weekly refresh, another brand in the same niche
// or the next scan reuses it instead of paying for the same Reel again. Only what the video shows is kept: no brand,
// account or customer data, and the per-scan numbers (views, multiplier, the R1 id) always come from the fresh read.
// A study that could only read the caption is never reused, so a later scan that can see the video reads it properly.
import { videoKeyOf } from "@/lib/videoObservations/keys";
import type { WatchedReel } from "./playbook";
import type { ScanReel } from "./plan";
import { findingsOf, sourcesFor, type StudyFindings } from "../library/evidence";

/** A study younger than this is reused. */
export const STUDY_REUSE_MS = 60 * 86_400_000;
const PREFIX = "reelstudy:v2:";
/** Studies kept before R0.4 were keyed by the lower-cased address; still read, never written. */
const LEGACY_PREFIX = "reelstudy:v1:";

/** The fields a study adds to a ScanReel: what the video shows. */
export type StudyFields = Pick<WatchedReel, "format" | "onScreenText" | "textSeen" | "hook" | "cta" | "textStyle" | "framing" | "read" | "editing" | "evidence">;
/** `findings`: where each finding came from and how confident it is, worked out when the study was kept; absent on older rows. */
export type StoredStudy = StudyFields & { at: string; findings?: StudyFindings };

/** The address as the v1 cache kept it: lower case, no query or trailing slash. */
const legacyAddress = (url: string | null | undefined) => (url ?? "").trim().toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "");

/**
 * The Reel's key: the shared video key (`ig:<code>` with its case kept, or `yt:<id>`), so `/reel/X` and `/p/X?igsh=`
 * are one study (R0.4); any other link falls back to its address. Null when it has none. Pure.
 */
export function studyKey(r: Pick<ScanReel, "url" | "platform">): string | null {
  const v = videoKeyOf(r.url);
  if (v) return `${PREFIX}${v}`;
  const u = legacyAddress(r.url);
  return u ? `${PREFIX}${r.platform}:${u}` : null;
}

/** The key a study of this Reel had before R0.4, so a study already paid for is still found. Pure. */
export function legacyStudyKey(r: Pick<ScanReel, "url" | "platform">): string | null {
  const u = legacyAddress(r.url);
  return u ? `${LEGACY_PREFIX}${r.platform}:${u}` : null;
}

/** The stored study for a Reel: under its key, else under its old key. */
const storedFor = (r: Pick<ScanReel, "url" | "platform">, stored: Map<string, StoredStudy>): StoredStudy | undefined => {
  const k = studyKey(r);
  const s = k ? stored.get(k) : undefined;
  if (s) return s;
  const old = legacyStudyKey(r);
  return old ? stored.get(old) : undefined;
};

export const fieldsOf = (w: WatchedReel): StudyFields => ({
  format: w.format, onScreenText: w.onScreenText, textSeen: w.textSeen, hook: w.hook, cta: w.cta,
  textStyle: w.textStyle, framing: w.framing, read: w.read, editing: w.editing ?? null,
  // A study kept before sources were recorded gets them worked out from what it did keep.
  evidence: sourcesFor(w),
});

/** Whether a stored study may stand in for a new one. Pure. */
export function reusable(s: StoredStudy | null | undefined, now: Date): s is StoredStudy {
  if (!s || s.read === "caption" || !s.format) return false;
  const t = Date.parse(s.at);
  return Number.isFinite(t) && now.getTime() - t < STUDY_REUSE_MS;
}

/** Split a batch into the Reels already studied (merged with this scan's fresh numbers) and those still to study. Pure. */
export function splitBatch(batch: ScanReel[], stored: Map<string, StoredStudy>, now: Date): { reused: WatchedReel[]; toStudy: ScanReel[] } {
  const reused: WatchedReel[] = [];
  const toStudy: ScanReel[] = [];
  for (const r of batch) {
    const s = storedFor(r, stored);
    if (reusable(s, now)) {
      const { at: _at, findings: _findings, ...fields } = s;
      reused.push({ ...r, ...fields, evidence: sourcesFor({ ...r, ...fields }) });
    } else toStudy.push(r);
  }
  return { reused, toStudy };
}

type Svc = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Read stored studies for a batch. Anything unreadable reads as "not studied": a new study, never a wrong reuse. */
export async function readStudies(svc: Svc, batch: ScanReel[]): Promise<Map<string, StoredStudy>> {
  const keys = [...new Set(batch.flatMap((r) => [studyKey(r), legacyStudyKey(r)]).filter((k): k is string => Boolean(k)))];
  const out = new Map<string, StoredStudy>();
  if (!keys.length) return out;
  try {
    const { data, error } = await svc.from("niche_trends").select("niche, data").in("niche", keys);
    if (error) return out;
    for (const row of (data ?? []) as { niche: string; data: StoredStudy | null }[]) if (row.data) out.set(row.niche, row.data);
  } catch { /* new studies */ }
  return out;
}

/** Keep new studies for reuse. Caption-only reads are not kept. Failures only cost a later re-study. */
export async function saveStudies(svc: Svc, watched: WatchedReel[], now: Date): Promise<void> {
  const rows = watched.filter((w) => w.read !== "caption").map((w) => {
    const k = studyKey(w);
    return k ? { niche: k, data: { ...fieldsOf(w), findings: findingsOf(w), at: now.toISOString() }, updated_at: now.toISOString() } : null;
  }).filter(Boolean);
  if (!rows.length) return;
  try {
    const { error } = await svc.from("niche_trends").upsert(rows, { onConflict: "niche" });
    if (error) console.error("[niche-scan] studies not kept:", error.message);
  } catch { /* re-studied next time */ }
}
