// A stopwatch over the whole cut, in the top corner (Noah, 2026-12-10: a planned "against the clock" Reel asked for
// a stopwatch and got none, because motion cards come only from a number said out loud).
//
// It never invents the time. It stops on a final time only when the person gave one as the finish in their own words
// (what they typed for the cut, or told SOCIA afterwards, or typed in the editor). Without one the hand sweeps and no
// reading is shown. With one, the reading runs sped up from 0:00 in whole seconds and lands on that time as the cut
// ends. Pure.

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

// A stopwatch, or a timer that is shown running ("timer visible", "on-screen timer", "timer still running"). A bare
// "timer" is not an ask ("first timer", "set a timer", "egg timer"), nor is a countdown.
const ASK = /\bstop[- ]?watch(?:es)?\b|\b(?:on[- ]screen|running|visible) timers?\b|\btimers? (?:(?:is |stays? |still )?(?:visible|running|on screen|ticking|counting up))\b|\bclock (?:running|ticking|counting)\b|\bon[- ]screen clock\b/gi;
// A "no" in the same clause just before the mention ("no stopwatch", "without a timer"); a comma or a stop ends it.
const NOT = /\b(?:no|without|not|don'?t|never|remove|hide|lose|drop|delete|skip)\b[^,.;:!?\n]{0,20}$/i;

/** Whether the person's own words ask for a stopwatch on the video ("beside a stopwatch", "timer visible"). Pure. */
export function stopwatchAsked(words: string | null | undefined): boolean {
  if (!words) return false;
  for (const m of words.matchAll(ASK)) {
    const before = words.slice(Math.max(0, (m.index ?? 0) - 30), m.index);
    if (!NOT.test(before) && !/\bcount ?down\b/i.test(before)) return true;
  }
  return false;
}

const toSec = (h: number, m: number, s: number, tenth = 0) => h * 3600 + m * 60 + s + tenth / 10;
const UNIT_M = String.raw`(?:min(?:ute)?s?|m)(?![a-z])`, UNIT_S = String.raw`(?:sec(?:ond)?s?|s)(?![a-z])`;
const TIME = new RegExp(String.raw`^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)(?:\.(\d))?(?![\d:])|^(\d{1,3})\s*${UNIT_M}(?:\s*(?:and\s*)?(\d{1,2})\s*${UNIT_S})?|^(\d{1,4})\s*${UNIT_S}`, "i");
/** A time at the start of these words, in seconds, and how many characters it took; null when none. */
function leadTime(words: string): { sec: number; len: number } | null {
  const t = words.match(TIME);
  if (!t) return null;
  const sec = t[3] != null ? toSec(Number(t[1] ?? 0), Number(t[2]), Number(t[3]), Number(t[4] ?? 0))
    : t[5] != null ? toSec(0, Number(t[5]), Number(t[6] ?? 0))
    : toSec(0, 0, Number(t[7]));
  return sec >= 1 && sec <= STOPWATCH_FINAL_MAX ? { sec, len: t[0].length } : null;
}

// Only a time named as the finish counts. A planned Reel's words are full of shot times ("0:03 to 0:10", "the
// stopwatch stops at 0:22"), and loose times are not the finish either ("sauce ready in 10 minutes", "took 48 hours
// to rise"). Tell SOCIA may also name it on the stopwatch itself ("stop the stopwatch at 4:12").
const FINISH = String.raw`final time|total time|finish(?:ing)? time|finished in|done in|boxed in|start to finish in|final reading`;
const ON_WATCH = String.raw`(?:stop ?watch|timer|clock) (?:stops?|ends?|lands?|reads?) (?:at|on)|(?:stop|end|set) the (?:stop ?watch|timer|clock) (?:at|on|to)`;
const cue = (onWatch: boolean) => new RegExp(String.raw`\b(?:${FINISH}${onWatch ? `|${ON_WATCH}` : ""})\s*(?:is|was|of|at|on|:|-)?\s*`, "gi");

/**
 * The final time the person wrote as the finish, in seconds, or null. A time that opens a range ("0:03 to 0:10") is
 * never one. `onWatch` also reads "stop the stopwatch at 4:12", for what someone tells SOCIA about the cut. Pure.
 */
export function finalTimeIn(words: string | null | undefined, opts: { onWatch?: boolean } = {}): number | null {
  if (!words) return null;
  for (const m of words.matchAll(cue(Boolean(opts.onWatch)))) {
    const at = (m.index ?? 0) + m[0].length;
    const t = leadTime(words.slice(at, at + 32));
    if (!t) continue;
    if (/^\s*(?:to|-|–|until|till)\s*\d/i.test(words.slice(at + t.len, at + t.len + 8))) continue;
    return t.sec;
  }
  return null;
}

/** A time typed on its own ("4:12", "4 min 12 s", "252 s"), as the editor's field takes it; null when it is not one. */
export function typedTime(words: string): number | null {
  const w = words.trim();
  const t = leadTime(w);
  return t && t.len === w.length ? t.sec : null;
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
    ? `A stopwatch counts up in the top corner, sped up from 0:00, and stops on ${formatStopwatch(sw.final)}, the time you gave, as the last shot starts. The times in between are not measured.`
    : `A stopwatch counts up in the top corner in the video's own seconds and stops as the last shot starts. It shows how long the video runs, not how long the work took: to show the real time, tell SOCIA, for example "the final time was 4:12".`;
}

/** A last shot shorter than this is not where the clock stops: it stops just before the cut ends instead. */
const STOP_LAST_SHOT_MIN_SEC = 1.5;

/**
 * When the clock stops, in seconds of the cut (Noah, 2026-12-11: "it stops when the lid closes"): as the last shot
 * starts, the finish, when that shot is long enough to hold on and the clock has run most of the cut; otherwise
 * STOPWATCH_HOLD_SEC before the end. Pure.
 */
export function stopwatchStopSec(lastShotStartSec: number | null, cutSec: number): number {
  const end = Math.max(0.5, cutSec - STOPWATCH_HOLD_SEC);
  if (lastShotStartSec == null || cutSec - lastShotStartSec < STOP_LAST_SHOT_MIN_SEC || lastShotStartSec < cutSec * 0.4) return end;
  return lastShotStartSec;
}

/**
 * The digits at a second of the cut, and whether the clock has stopped. With the person's final time the reading runs
 * sped up from 0:00 and lands on it at the stop; without one it counts the video's own whole seconds. Pure.
 */
export function stopwatchAt(sec: number, stopSec: number, final?: number): { reading: number; stopped: boolean } {
  const stopped = sec >= stopSec;
  if (final != null) return { reading: stopped ? final : Math.min(Math.floor(final), Math.floor(final * Math.max(0, sec / Math.max(0.5, stopSec)))), stopped };
  return { reading: Math.floor(Math.max(0, stopped ? stopSec : sec)), stopped };
}

/** The reading at a second of the cut: sped up from 0 in whole seconds, landing on the final time and holding it. Pure. */
export function stopwatchReading(sec: number, cutSec: number, final: number): number {
  const run = Math.max(0.5, cutSec - STOPWATCH_HOLD_SEC);
  return sec >= run ? final : Math.min(Math.floor(final), Math.floor(final * Math.max(0, sec / run)));
}

/** A reading as a stopwatch shows it: "0:42", "4:12", "4:12.7" (tenths only when the time has them), "1:04:12". */
export function formatStopwatch(sec: number): string {
  const tenths = Math.round(Math.max(0, sec) * 10);
  const whole = Math.floor(tenths / 10), t = tenths % 10;
  const h = Math.floor(whole / 3600), m = Math.floor((whole % 3600) / 60), r = whole % 60;
  const base = h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
  return t ? `${base}.${t}` : base;
}
