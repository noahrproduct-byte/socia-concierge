// A stopwatch over the whole cut, in the top corner (Noah, 2026-12-10: a planned "against the clock" Reel asked for
// a stopwatch and got none, because motion cards come only from a number said out loud).
//
// It never invents the time. It stops on a final time only when the person gave one in their own words (what they
// typed for the cut, or told SOCIA afterwards, or typed in the editor). Without one the hand sweeps and no reading is
// shown. With one, the reading runs as a time-lapse from 0:00 and lands on that time as the cut ends. Pure.

export type EdlStopwatch = {
  /** The real final time, in seconds, as the person gave it. Absent = no reading: the hand sweeps, no digits. */
  final?: number;
};

/** The longest final time kept: just under a day. */
export const STOPWATCH_FINAL_MAX = 24 * 3600 - 1;
/** How long the reading holds on the final time before the cut ends. */
export const STOPWATCH_HOLD_SEC = 0.8;

/** A stopwatch from anywhere (the browser, stored JSON), bounded; undefined when it is not one. */
export function sanitizeStopwatch(v: unknown): EdlStopwatch | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const f = (v as { final?: unknown }).final;
  return typeof f === "number" && Number.isFinite(f) && f >= 1 && f <= STOPWATCH_FINAL_MAX ? { final: Math.round(f * 10) / 10 } : {};
}

const ASK = /\b(stop ?watch(?:es)?|timer|clock (?:running|ticking|counting)|on[- ]screen clock)\b/gi;
const NOT = /\b(no|without|not|don'?t|never|remove|hide|lose|drop|delete|skip)\b[^.!?\n]{0,24}$/i;

/** Whether the person's own words ask for a stopwatch on the video ("beside a stopwatch", "timer visible"). Pure. */
export function stopwatchAsked(words: string | null | undefined): boolean {
  if (!words) return false;
  let asked = false;
  for (const m of words.matchAll(ASK)) {
    if (NOT.test(words.slice(Math.max(0, (m.index ?? 0) - 30), m.index))) return false;
    asked = true;
  }
  return asked;
}

const toSec = (h: number, m: number, s: number, tenth = 0) => h * 3600 + m * 60 + s + tenth / 10;

/**
 * Every time written in these words: "4:12", "1:04:12", "4:12.5", "4 minutes 12 seconds", "4 min", "90 seconds",
 * "4m 12s". Used to check that a final time someone else proposes was really in the person's words. Pure.
 */
export function timesIn(words: string): number[] {
  const out: number[] = [];
  for (const m of words.matchAll(/\b(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)(?:\.(\d))?\b/g)) out.push(toSec(Number(m[1] ?? 0), Number(m[2]), Number(m[3]), Number(m[4] ?? 0)));
  for (const m of words.matchAll(/\b(?:(\d{1,3})\s*(?:min(?:ute)?s?|m)\b\s*(?:and\s*)?)?(?:(\d{1,4})\s*(?:sec(?:ond)?s?|s)\b)?/gi)) {
    if (!m[1] && !m[2]) continue;
    out.push(toSec(0, Number(m[1] ?? 0), Number(m[2] ?? 0)));
  }
  return out.filter((s) => s >= 1 && s <= STOPWATCH_FINAL_MAX);
}

// Only a time tied to words that name it as the finish counts: a planned Reel's own words are full of shot times
// ("0:03 to 0:10", "a stopwatch at 0:00"), and none of those is the final time.
const CUE = /\b(?:final time|total time|finish(?:ed|ing)? (?:time|in)|done in|ready in|boxed in|took(?: (?:us|me|him|her|them))?|in (?:just|only)|stopwatch stops (?:at|on)|time (?:is|was|of))\s*(?:is|was|of|at|on|:|-)?\s*/gi;

/** The final time the person wrote, in seconds, or null when they gave none. Pure. */
export function finalTimeIn(words: string | null | undefined): number | null {
  if (!words) return null;
  for (const m of words.matchAll(CUE)) {
    const after = words.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 32);
    const lead = after.match(/^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)(?:\.(\d))?\b|^(\d{1,3})\s*(?:min(?:ute)?s?|m)\b(?:\s*(?:and\s*)?(\d{1,2})\s*(?:sec(?:ond)?s?|s)\b)?|^(\d{1,4})\s*(?:sec(?:ond)?s?|s)\b/i);
    if (!lead) continue;
    const sec = lead[3] != null ? toSec(Number(lead[1] ?? 0), Number(lead[2]), Number(lead[3]), Number(lead[4] ?? 0))
      : lead[5] != null ? toSec(0, Number(lead[5]), Number(lead[6] ?? 0))
      : toSec(0, 0, Number(lead[7]));
    if (sec >= 1 && sec <= STOPWATCH_FINAL_MAX) return sec;
  }
  return null;
}

/** The stopwatch the person's words ask for, or null when they ask for none. Pure. */
export function stopwatchFromWords(words: string | null | undefined): EdlStopwatch | null {
  if (!stopwatchAsked(words)) return null;
  const final = finalTimeIn(words);
  return final == null ? {} : { final };
}

/** The line the cut's notes carry about the stopwatch. */
export function stopwatchNote(sw: EdlStopwatch): string {
  return sw.final != null
    ? `A stopwatch runs in the top corner and stops on ${formatStopwatch(sw.final)}, the time you gave.`
    : `A stopwatch runs in the top corner. It shows no time until you give the real final time: tell SOCIA, for example "the final time was 4:12".`;
}

/** The reading at a second of the cut: a time-lapse from 0 that lands on the final time and holds it. Pure. */
export function stopwatchReading(sec: number, cutSec: number, final: number): number {
  const run = Math.max(0.5, cutSec - STOPWATCH_HOLD_SEC);
  return final * Math.min(1, Math.max(0, sec / run));
}

/** A reading as a stopwatch shows it: "0:42.3", "4:12.0", "1:04:12". */
export function formatStopwatch(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(Math.floor(r)).padStart(2, "0")}`;
  return `${m}:${String(Math.floor(r)).padStart(2, "0")}.${Math.floor((r * 10) % 10)}`;
}
