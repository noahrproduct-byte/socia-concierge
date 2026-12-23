// A playbook remembers the ones before it (research plan P1: "historical playbook information rather than
// overwriting"). Each scan used to replace the niche playbook, so "this format has held up for six weeks" and
// "this one is new this week" were lost. Now a new playbook carries a short summary of up to HISTORY_MAX earlier
// ones, inside the same row and under the same server-only guard (supabase/niche-playbook-guard.sql): no new
// table, no new key. Summaries hold counts only (no captions, no links). Pure.
import type { Pattern, Playbook } from "./playbook";

export const HISTORY_MAX = 12;

export type PatternPoint = { key: string; label: string; reels: number; accounts: number; medianMultiplier: number | null };
export type PlaybookSnapshot = {
  builtAt: string;
  niche: string | null;
  scanned: { accounts: number; reels: number; studied: number };
  formats: PatternPoint[];
  ctas: PatternPoint[];
  avoid: PatternPoint[];
};
export type PlaybookWithHistory = Playbook & { history?: PlaybookSnapshot[] };

const point = (p: Pattern): PatternPoint => ({ key: p.key, label: p.label, reels: p.reels, accounts: p.accounts, medianMultiplier: p.medianMultiplier });

/** One playbook as a summary: what it read and what it found, in counts. */
export const snapshotOf = (p: Playbook): PlaybookSnapshot => ({
  builtAt: p.builtAt, niche: p.niche,
  scanned: { accounts: p.scanned.accounts, reels: p.scanned.reels, studied: p.scanned.studied },
  formats: (p.formats ?? []).map(point), ctas: (p.ctas ?? []).map(point), avoid: (p.avoid ?? []).map(point),
});

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
function cleanPoint(v: unknown): PatternPoint | null {
  const p = v as Record<string, unknown> | null;
  const key = str(p?.key, 60), label = str(p?.label, 80), reels = num(p?.reels), accounts = num(p?.accounts);
  return key && label && reels != null && accounts != null ? { key, label, reels, accounts, medianMultiplier: num(p?.medianMultiplier) } : null;
}
const points = (v: unknown): PatternPoint[] => (Array.isArray(v) ? v.map(cleanPoint).filter((p): p is PatternPoint => p !== null).slice(0, 20) : []);

/** A stored history, checked: only well-formed summaries, newest first, at most HISTORY_MAX. */
export function readHistory(v: unknown): PlaybookSnapshot[] {
  const raw = (v as { history?: unknown } | null)?.history;
  if (!Array.isArray(raw)) return [];
  const out: PlaybookSnapshot[] = [];
  for (const r of raw) {
    const s = r as Record<string, unknown> | null;
    const builtAt = str(s?.builtAt, 40);
    const sc = s?.scanned as Record<string, unknown> | undefined;
    if (!builtAt || !Number.isFinite(Date.parse(builtAt))) continue;
    out.push({
      builtAt, niche: str(s?.niche, 200),
      scanned: { accounts: num(sc?.accounts) ?? 0, reels: num(sc?.reels) ?? 0, studied: num(sc?.studied) ?? 0 },
      formats: points(s?.formats), ctas: points(s?.ctas), avoid: points(s?.avoid),
    });
  }
  return out.sort((a, b) => b.builtAt.localeCompare(a.builtAt)).slice(0, HISTORY_MAX);
}

/**
 * The new playbook, carrying the earlier ones. A playbook that read nothing (a source was down) is not remembered,
 * so an outage never looks like "every format disappeared"; nor is one built under another niche.
 */
export function withHistory(next: Playbook, prev: unknown): PlaybookWithHistory {
  const p = prev as (Playbook & { history?: unknown }) | null;
  if (!p || p.v !== 1 || !Array.isArray(p.formats) || !p.builtAt || p.builtAt === next.builtAt) return next;
  const earlier = readHistory(p);
  const sameNiche = (p.niche ?? "").trim().toLowerCase() === (next.niche ?? "").trim().toLowerCase();
  if (!sameNiche) return next;
  const readSomething = p.scanned && p.scanned.reels > 0 && p.scanned.studied > 0;
  const history = (readSomething ? [snapshotOf(p), ...earlier] : earlier).slice(0, HISTORY_MAX);
  return history.length ? { ...next, history } : next;
}

export type PatternTrend = {
  key: string;
  label: string;
  /** new: not in the scan before. steady: in the scan before too. back: missing last time, seen earlier. */
  state: "new" | "steady" | "back";
  /** How many scans in a row it has been found, this one included. */
  scansInARow: number;
  /** When it was first seen in the remembered history. */
  firstSeen: string;
  /** Its result against the creator's usual in the scan before; null when it wasn't there or wasn't measured. */
  previousMultiplier: number | null;
  /**
   * Its share of the studied Reels against the scan before: rising at 1.5 times the share or more, falling at two
   * thirds or less, on at least MOMENTUM_MIN_REELS Reels in one of the two scans. Null when it wasn't there before
   * or either scan studied too little to say.
   */
  momentum: "rising" | "falling" | "level" | null;
};

export const MOMENTUM_MIN_REELS = 3;
export const MOMENTUM_MIN_STUDIED = 8;
function momentumOf(now: { reels: number; studied: number }, before: { reels: number; studied: number } | null): PatternTrend["momentum"] {
  if (!before || now.studied < MOMENTUM_MIN_STUDIED || before.studied < MOMENTUM_MIN_STUDIED || !before.reels) return null;
  if (Math.max(now.reels, before.reels) < MOMENTUM_MIN_REELS) return null;
  const ratio = now.reels / now.studied / (before.reels / before.studied);
  return ratio >= 1.5 ? "rising" : ratio <= 2 / 3 ? "falling" : "level";
}

/**
 * How each of today's formats has held up over the remembered scans, and which ones dropped out since the last one.
 * Nothing is inferred about why: it reports what was found, scan by scan.
 */
export function playbookTrends(p: PlaybookWithHistory | null): { formats: PatternTrend[]; dropped: PatternPoint[]; scans: number } {
  if (!p) return { formats: [], dropped: [], scans: 0 };
  const history = readHistory(p);
  const last = history[0];
  const formats = (p.formats ?? []).map((f): PatternTrend => {
    let run = 1;
    for (const h of history) { if (h.formats.some((x) => x.key === f.key)) run++; else break; }
    const seenIn = history.filter((h) => h.formats.some((x) => x.key === f.key));
    const before = last?.formats.find((x) => x.key === f.key) ?? null;
    return {
      key: f.key, label: f.label,
      state: before ? "steady" : seenIn.length ? "back" : "new",
      scansInARow: run,
      firstSeen: seenIn.length ? seenIn[seenIn.length - 1].builtAt : p.builtAt,
      previousMultiplier: before?.medianMultiplier ?? null,
      momentum: momentumOf({ reels: f.reels, studied: p.scanned.studied }, before && last ? { reels: before.reels, studied: last.scanned.studied } : null),
    };
  });
  const now = new Set((p.formats ?? []).map((f) => f.key));
  return { formats, dropped: last ? last.formats.filter((f) => !now.has(f.key)) : [], scans: history.length + 1 };
}

/** LIBRARY_READ is "1": prompts say how long a format has held up (research plan R1.7). Off, every prompt is as it was. */
export { libraryReadOn } from "../library/flags";

/**
 * What the playbook's prompt adds about history: for each format, how many scans in a row it has been found and
 * since when, or that it is new; and the formats that dropped out. It states what was found, never why. Empty
 * when there is no history, so a first playbook reads exactly as before.
 */
export function historyForPrompt(p: PlaybookWithHistory | null): { history?: (key: string) => string; dropped?: string[] } {
  const t = playbookTrends(p);
  if (t.scans < 2) return {};
  const by = new Map(t.formats.map((f) => [f.key, f]));
  return {
    history: (key) => {
      const f = by.get(key);
      if (!f) return "";
      if (f.state === "new") return "; new in this scan";
      if (f.state === "back") return `; back after missing the scan before, first found ${f.firstSeen.slice(0, 10)}`;
      const m = f.momentum === "rising" ? ", in a larger share of the Reels than last scan" : f.momentum === "falling" ? ", in a smaller share of the Reels than last scan" : "";
      return `; found in ${f.scansInARow} scans running, since ${f.firstSeen.slice(0, 10)}${m}`;
    },
    dropped: t.dropped.map((d) => d.label),
  };
}
