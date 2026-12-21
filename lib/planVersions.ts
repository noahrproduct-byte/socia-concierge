// Creative versions of one planned post (growth engine, stage 3: docs/plans/growth-engine-2026-12-18.md). The person's
// post stays as it is and is one version of an experiment; SOCIA writes the others. They differ in the one thing the
// experiment varies because this module, not the model, carries over everything else, and a version that is nearly the
// same video, or differs in more than that one thing, is refused before the person sees it. The model call is
// app/api/plan/versions/route.ts. Pure and browser-safe.
import { isAnimatedDay, WEEK } from "./animated/day";
import { BEATS_MAX, type PlanItem } from "./planItems";
import { weekdayIndex } from "./scheduling";
import type { PlanBeat } from "./schema";
import { trialOf } from "./publishing/trial";
import type { DestinationSettings } from "./publishing/types";
import { isExperimentId, isVersionKey, type ExperimentDimension, type ExperimentVersion, type StrategyExperiment, type VersionKey } from "./strategy";

type Words = Pick<PlanBeat, "label" | "from" | "to" | "show" | "say">;
/** A version's shot: `keep` is the original's shot (from 1) it is, unchanged; 0 is a new shot. */
export type VersionBeat = Words & { keep: number };
export type VersionSource = { title?: string; hook: string; concept: string; direction?: string; editing?: string; beats: Words[] };
export type PostVersion = { key: VersionKey; label: string; title: string; hook: string; concept: string; direction?: string; editing?: string; beats: VersionBeat[] };

const END_MAX = 180;
/** The original's opening is its first shots up to this many seconds; a new one is asked to be a quarter of the video, ten seconds at most, so a version is never one new line on the same video. */
const OPENING_SECONDS = 3, OPENING_SHARE = 0.25, OPENING_MAX = 10;
/** A new opening may fall this far short of what was asked before it is refused. */
const OPENING_SLACK = 0.6;
/** Two lines sharing more than this of their words say the same thing; two shots, more than this. */
const SAME_LINE = 0.5, SAME_SHOT = 0.6;
/** The shorter of two lengths is at most this much of the longer. */
const LENGTH_GAP = 0.7;

const STOP = new Set("a an and are as at be but by for from has have i in is it its of on or our so that the their this to was we with you your".split(" "));
const wordsOf = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((w) => w && !STOP.has(w)));
/** How much of their words two lines share, 0 to 1. Pure. */
export function overlap(a: string, b: string): number {
  const x = wordsOf(a), y = wordsOf(b);
  if (!x.size || !y.size) return x.size === y.size ? 1 : 0;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both);
}

const seconds = (beats: Words[]) => (beats.length ? beats[beats.length - 1].to - beats[0].from : 0);
/** How many of the original's shots are its opening: the part a hook test replaces, as few as possible so the rest still makes sense. The last shot is never part of it. Pure. */
export function openingShots(beats: Words[]): number {
  const k = beats.findIndex((b) => b.to - beats[0].from >= OPENING_SECONDS);
  return Math.max(1, Math.min(k < 0 ? beats.length - 1 : k + 1, beats.length - 1));
}
/** How long a new opening should be. Pure. */
function openingSeconds(beats: Words[]): number {
  const was = beats[openingShots(beats) - 1].to - beats[0].from, total = seconds(beats);
  return Math.max(was, Math.min(OPENING_MAX, Math.ceil(total * OPENING_SHARE), was + END_MAX - total));
}

/** The longest each piece of a version may be. The prompt says so too, and text is cut before it is trimmed, so a version read again comes out the same. */
export const LIMITS = { title: 80, hook: 300, concept: 1200, label: 40, show: 220, say: 240, direction: 900, editing: 600 } as const;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/(\d)\s*–\s*(\d)/g, "$1 to $2").replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** Shots laid end to end from 0, each as long as it was. Pure. */
function layOut(shots: (Omit<VersionBeat, "from" | "to"> & { secs: number })[]): VersionBeat[] {
  let at = 0;
  return shots.map(({ secs, ...b }) => { const from = at; at += secs; return { ...b, from, to: at }; });
}

/** The model's shots, bounded. A shot that says it keeps one of the original's takes that shot's words and length, so "the same" is the same. */
function shotsOf(raw: unknown, source: VersionSource) {
  const used = new Set<number>();
  return (Array.isArray(raw) ? raw : []).slice(0, BEATS_MAX).flatMap((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const secs = Math.round(Number(o.seconds)), k = Number(o.keep);
    const was = Number.isInteger(k) && k >= 1 && !used.has(k) ? source.beats[k - 1] : undefined;
    if (was) { used.add(k); return [keptShot(was, k)]; }
    if (!Number.isFinite(secs) || secs < 1 || secs > 90) return [];
    const label = str(o.label, LIMITS.label), show = str(o.show, LIMITS.show), say = str(o.say, LIMITS.say);
    return label && show ? [{ label, show, ...(say ? { say } : {}), keep: 0, secs }] : [];
  });
}
type Shot = Omit<VersionBeat, "from" | "to"> & { secs: number };
const keptShot = (b: Words, k: number): Shot => ({ label: b.label, show: b.show, ...(b.say ? { say: b.say } : {}), keep: k, secs: b.to - b.from });

const HOOK_SHOWN = ", with the hook on screen";
/** A new first shot with the original's opening words: said as they were, or shown when that line isn't free to move. Pure. */
function withOpeningWords(shot: Shot, source: VersionSource, rest: Shot[]): Shot {
  const { say: _said, ...quiet } = shot, line = source.beats[0].say;
  void _said;
  if (line && !rest.some((s) => s.keep === 1)) return { ...quiet, say: line };
  return { ...quiet, show: shot.show.endsWith(HOOK_SHOWN) ? shot.show : shot.show.slice(0, LIMITS.show - HOOK_SHOWN.length).replace(/[\s.,;:]+$/, "") + HOOK_SHOWN };
}

/** The shots of one version, with everything the test doesn't vary put back from the original; or why the answer leaves nothing fair to build from, in plain words. Pure. */
function shotsFor(dimension: ExperimentDimension, shots: Shot[], source: VersionSource, name: string): Shot[] | string {
  const n = source.beats.length, fresh = shots.filter((s) => !s.keep);
  if (dimension === "topic") return shots;
  // Another way of showing it: shot for shot the original's words and times, with new pictures.
  if (dimension === "format") return shots.length === n ? shots.map((s, i) => ({ ...keptShot(source.beats[i], 0), show: s.show })) : `"${name}" has ${shots.length} shots: it needs exactly ${n}, one for each of the original's.`;
  if (!fresh.length) return `"${name}" has no new shot to open on.`;
  if (dimension === "hook") {
    const from = openingShots(source.beats);
    return [...fresh.slice(0, BEATS_MAX - (n - from)), ...source.beats.slice(from).map((b, i) => keptShot(b, from + i + 1))];
  }
  const rest = shots.filter((s) => s !== fresh[0]), kept = rest.filter((s) => s.keep);
  // Another order: the original's shots and nothing else, but for the one the new opening may stand for.
  if (dimension === "story") {
    if (kept.length === n && kept.every((s, i) => s.keep === i + 1)) return `"${name}" opens on a new shot and then keeps every shot in the original order, so only the opening changed. Leave out the shot the new opening stands for, and keep the others in a new order.`;
    return kept.length >= n - 1 ? [withOpeningWords(fresh[0], source, kept), ...kept] : `"${name}" keeps ${kept.length} of the original's shots: it needs ${n - 1}, leaving out only the one its opening stands for.`;
  }
  // Another length: the original's later shots in their order, fewer of them; or all of them and more.
  const later = kept.filter((s) => s.keep > 1), inOrder = later.every((s, i) => !i || s.keep > later[i - 1].keep);
  if (!later.length) return `"${name}" keeps none of the original's shots after the first.`;
  if (later.length === n - 1 && !inOrder) return `"${name}" keeps every shot but changes their order. A longer version keeps them in the original order and adds new ones; a shorter one leaves some out.`;
  if (later.length === n - 1 && inOrder) return [withOpeningWords(fresh[0], source, rest.filter((s) => s.keep !== 1)), ...rest.filter((s) => s.keep !== 1)];
  // Shorter: shots left out and nothing new but the opening. Leaving shots out and adding others is two changes.
  if (rest.some((s) => !s.keep)) return `"${name}" both leaves out shots and adds new ones. A shorter version only leaves shots out; a longer one keeps every shot from 2 on and adds new ones.`;
  const body = [...later].sort((a, b) => a.keep - b.keep);
  return [withOpeningWords(fresh[0], source, body), ...body];
}

/**
 * One version from the model's answer, with everything the experiment doesn't vary put back from the original
 * (shotsFor), or why it can't be used. The filming notes are always the version's own: the original's describe an
 * opening this one doesn't have. A built version read again comes out the same. Pure.
 */
function versionOrWhy(raw: unknown, source: VersionSource, dimension: ExperimentDimension, version: ExperimentVersion): PostVersion | string {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, name = version.label;
  if (!raw) return `"${name}" was missing.`;
  const shots = shotsFor(dimension, shotsOf(o.beats, source), source, name), title = str(o.title, LIMITS.title), filming = str(o.direction, LIMITS.direction);
  const cut = str(o.editing, LIMITS.editing) || str(source.editing, LIMITS.editing);
  if (typeof shots === "string") return shots;
  if (!title) return `"${name}" has no title.`;
  const beats = layOut(shots);
  if (beats.length < 2) return `"${name}" needs at least two shots.`;
  if (beats.length > BEATS_MAX) return `"${name}" has more than ${BEATS_MAX} shots.`;
  if (seconds(beats) > END_MAX) return `"${name}" is longer than three minutes.`;
  // Only a hook or topic test has words of its own to open on, and only a topic test is about something else.
  const hook = dimension === "hook" || dimension === "topic" ? str(o.hook, LIMITS.hook) : source.hook;
  const concept = dimension === "topic" ? str(o.concept, LIMITS.concept) : source.concept;
  if (!hook || !concept) return `"${name}" has no ${hook ? "concept" : "hook"}.`;
  return { key: version.key, label: version.label, title, hook, concept, ...(filming ? { direction: filming } : {}), ...(cut ? { editing: cut } : {}), beats };
}
/** One version from the model's answer (versionOrWhy), or null when it can't be used. Pure. */
export function buildVersion(raw: unknown, source: VersionSource, dimension: ExperimentDimension, version: ExperimentVersion): PostVersion | null {
  const v = versionOrWhy(raw, source, dimension, version);
  return typeof v === "string" ? null : v;
}

type Side = Pick<PostVersion, "label" | "hook" | "concept" | "beats">;
/** The seconds of `a` that aren't also in `b`. Pure. */
const ownSeconds = (a: Side, b: Side): number =>
  a.beats.filter((x) => !b.beats.some((y) => (x.keep && x.keep === y.keep) || overlap(x.show, y.show) > SAME_SHOT)).reduce((t, x) => t + x.to - x.from, 0);

/** The order the original's shots come in, as their numbers. A new opening beside all the others but one stands for that one. Pure. */
function orderOf(s: Side, shots: number): string {
  const kept = s.beats.map((x) => x.keep).filter(Boolean), gone = Array.from({ length: shots }, (_, i) => i + 1).filter((k) => !kept.includes(k));
  return (!s.beats[0].keep && gone.length === 1 ? [gone[0], ...kept] : kept).join();
}

/** Why these two can't be tested against each other, in plain words; null when they can. `b` is always one SOCIA wrote. Pure. */
function clash(a: Side, b: Side, dimension: ExperimentDimension, source: VersionSource): string | null {
  const pair = `"${a.label}" and "${b.label}"`, la = seconds(a.beats), lb = seconds(b.beats), ratio = Math.min(la, lb) / Math.max(la, lb);
  if ((a.beats[0].keep && a.beats[0].keep === b.beats[0].keep) || overlap(a.beats[0].show, b.beats[0].show) > SAME_SHOT) return `${pair} open on the same shot.`;
  if (dimension === "length") return ratio > LENGTH_GAP ? `${pair} are almost the same length.` : null;
  if (ratio < 0.75) return `${pair} also differ in length, so the test couldn't say which change mattered.`;
  if (dimension === "hook") {
    const asked = openingSeconds(source.beats);
    const said = (x: Side) => x.beats[0].say ?? "";
    return overlap(a.hook, b.hook) > SAME_LINE || (said(a) && said(b) && overlap(said(a), said(b)) > SAME_LINE) ? `${pair} open on nearly the same words.` : ownSeconds(b, a) < asked * OPENING_SLACK ? `${pair} are nearly the same video: a new opening needs about ${asked} seconds of its own.` : null;
  }
  if (dimension === "story") return orderOf(a, source.beats.length) === orderOf(b, source.beats.length) ? `${pair} tell it in the same order.` : null;
  if (dimension === "topic" && overlap(a.concept, b.concept) > SAME_LINE) return `${pair} are about the same thing.`;
  return Math.min(ownSeconds(a, b) / la, ownSeconds(b, a) / lb) < 0.5 ? `${pair} are nearly the same video.` : null;
}

/** The first reason this set can't be tested: two versions too alike, or different in more than one thing. Null when it can. Pure. */
export function refuseVersions(source: VersionSource, label: string, versions: PostVersion[], dimension: ExperimentDimension): string | null {
  const all: Side[] = [{ label, hook: source.hook, concept: source.concept, beats: source.beats.map((b, i) => ({ ...b, keep: i + 1 })) }, ...versions];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const why = clash(all[i], all[j], dimension, source); if (why) return why; }
  return null;
}

const SHORT_WORDS = /\b(short|shorter|shortest|quick|quicker|brief|briefer|snappy)\b/i, LONG_WORDS = /\b(long|longer|longest|extended|in-depth|detailed)\b/i;
const SPAN = /(\d+(?:\.\d+)?|\bhalf an?|\ban?|\bone)\s*(?:(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*)?[\s-]*(s|secs?|seconds?|m|mins?|minutes?)\b/i;
const MIN_SEC = /(\d+)\s*(?:m|mins?|minutes?)\s*(?:and\s*)?(\d+)\s*(?:s|secs?|seconds?)\b|(?<!\bat\s*)\b(\d{1,2}):([0-5]\d)\b(?!\s*(?:am|pm)\b)/i;
const AND_HALF = /(\d+|\ban?|\bone)\s+(?:(minutes?|mins?|seconds?|secs?)\s+)?and a half(?![-\s]*(?:price|off|hour))(?:\s+(minutes?|mins?|seconds?|secs?))?\b/i;
const BELOW = /\b(under|below|less than|up to|at most|within)\s*$/i, ABOVE = /\b(over|above|more than|at least|beyond)\s*$/i;
/**
 * How long a version of a length test says it is, from its name only (what it "does" may describe one shot): seconds
 * when the name gives them ("Under 20 seconds", "30 to 45s", "Over a minute"), else -1 for a short one and 1 for a long
 * one, else null. "Under" and "over" move the number a quarter down or up, so "Under a minute" is shorter than
 * "Over a minute". Pure.
 */
export function meantLength(v: Pick<ExperimentVersion, "label">): { secs: number } | { way: -1 | 1 } | null {
  // "A minute" and "half a minute" are lengths; "a second" ("A second look") is not.
  const near = (secs: number, at: number) => { const before = v.label.slice(0, at); return { secs: BELOW.test(before) ? secs * 0.75 : ABOVE.test(before) ? secs * 1.25 : secs }; };
  const half = AND_HALF.exec(v.label), unitOf = half ? half[2] ?? half[3] : undefined;
  // "A second and a half" is not a length, as "a second" isn't.
  if (half && unitOf && (/^\d/.test(half[1]) || /^m/i.test(unitOf))) return near(((/^\d/.test(half[1]) ? Number(half[1]) : 1) + 0.5) * (/^m/i.test(unitOf) ? 60 : 1), half.index);
  const ms = MIN_SEC.exec(v.label), found = ms ? null : SPAN.exec(v.label), m = found && /^\D/.test(found[1]) && (!/^m/i.test(found[3]) || /^m$/i.test(found[3])) ? null : found;
  if (ms) return near((Number(ms[1] ?? ms[3]) * 60) + Number(ms[2] ?? ms[4]), ms.index);
  if (m) {
    const n = (x: string) => (/^half/i.test(x) ? 0.5 : /^(an?|one)$/i.test(x) ? 1 : Number(x)), a = n(m[1]), b = m[2] ? Number(m[2]) : a, unit = /^m/i.test(m[3]) ? 60 : 1, before = v.label.slice(0, m.index);
    const secs = ((a + b) / 2) * unit;
    return { secs: BELOW.test(before) ? secs * 0.75 : ABOVE.test(before) ? secs * 1.25 : secs };
  }
  const short = SHORT_WORDS.test(v.label), long = LONG_WORDS.test(v.label);
  return short === long ? null : { way: short ? -1 : 1 };
}
/** -1 when `a` is meant to be shorter than `b`, 1 when longer, 0 when the labels don't say. Pure. */
function meantOrder(a: Pick<ExperimentVersion, "label">, b: Pick<ExperimentVersion, "label">): -1 | 0 | 1 {
  const x = meantLength(a), y = meantLength(b);
  if (!x || !y) return 0;
  if ("secs" in x && "secs" in y) return x.secs === y.secs ? 0 : x.secs < y.secs ? -1 : 1;
  if ("way" in x && "way" in y) return x.way === y.way ? 0 : x.way;
  return 0;
}
/** In a length test, the first version that came out the other way round from what its label says, in plain words; null when none did. Pure. */
export function wrongWay(source: VersionSource, own: Pick<ExperimentVersion, "label" | "does">, made: { spec: Pick<ExperimentVersion, "label" | "does">; beats: Words[] }[]): string | null {
  const all = [{ spec: own, secs: seconds(source.beats) }, ...made.map((m) => ({ spec: m.spec, secs: seconds(m.beats) }))];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const meant = meantOrder(all[j].spec, all[i].spec), is = Math.sign(all[j].secs - all[i].secs);
    if (meant && is !== meant) return `"${all[j].spec.label}" should be ${meant < 0 ? "shorter" : "longer"} than "${all[i].spec.label}" (${all[i].secs} seconds), but it came out at ${all[j].secs} seconds.`;
  }
  return null;
}

/** An experiment a post can be made into versions of: running, with versions, and saying what it varies. */
export const canMakeVersions = (e: StrategyExperiment): e is StrategyExperiment & { id: string; dimension: ExperimentDimension; versions: ExperimentVersion[] } =>
  Boolean(e.id && e.dimension && (e.versions?.length ?? 0) > 1 && (e.status ?? "running") === "running");

/** The most posts a saved plan keeps (lib/planItems.ts sanitizePlanItems). */
const PLAN_MAX = 28;

/** The post a set of versions started from: a version made from another belongs to the same set. */
const setOf = (p: Pick<PlanItem, "id" | "versionOf">) => p.versionOf ?? p.id;

/** Which of the experiment's versions this post still needs: not its own, and not one its set already has. Pure. */
export function versionsToWrite(plan: PlanItem[], post: PlanItem, e: { id: string; versions: ExperimentVersion[] }, own: VersionKey): ExperimentVersion[] {
  const made = new Set(plan.filter((p) => setOf(post) && setOf(p) === setOf(post) && p.experiment === e.id && p.decision?.status !== "rejected").map((p) => p.version));
  return e.versions.filter((v) => v.key !== own && !made.has(v.key));
}

/** Weekdays with no filmed post, skipped ones included: the Calendar matches a post to its plan day, so two versions never share one. Pure. */
export const freeDays = (plan: PlanItem[]): string[] => {
  const taken = new Set(plan.filter((p) => !isAnimatedDay(p.day)).map((p) => weekdayIndex(p.day)));
  return WEEK.filter((d) => !taken.has(weekdayIndex(d)));
};
/** The days a version can go on: free in the plan (freeDays) and with no filmed post on the Calendar. An animated Calendar entry ("Friday (animated)") is matched by its own name, so it leaves Friday free, as an animated plan post does. Pure. */
export const openDays = (plan: PlanItem[], calendar: (string | null | undefined)[] = []): string[] => {
  const taken = new Set(calendar.filter((d): d is string => Boolean(d) && !isAnimatedDay(d!)).map((d) => weekdayIndex(d)));
  return freeDays(plan).filter((d) => !taken.has(weekdayIndex(d)));
};
/** A time zone name the browser sent ("America/Chicago"), when this computer knows it; else null. Pure. */
export function cleanZone(z: unknown): string | null {
  if (typeof z !== "string" || !z || z.length > 64) return null;
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return z; } catch { return null; }
}
/** A moment as it reads on the clock of `zone` (null: this computer's own), written as that reading in UTC, so dates can be worked out with UTC arithmetic wherever the code runs. Pure. */
function wall(ms: number, zone: string | null): number {
  if (!zone) { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()); }
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
}
/** The real moment a reading on the clock of `zone` happens (the reverse of `wall`; null: this computer's own clock, as `new Date(y, m, d)`). Pure. */
function realOf(reading: number, zone: string | null): number {
  if (!zone) { const d = new Date(reading); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime(); }
  // The zone's offset a day before and a day after. A reading that happens twice is the first; one the clocks skip is
  // read with the offset from before the change, so it lands just after the gap, as the browser's own Date does.
  const before = wall(reading - 86_400_000, zone) - (reading - 86_400_000), after = wall(reading + 86_400_000, zone) - (reading + 86_400_000);
  const real = [reading - before, reading - after].filter((t) => wall(t, zone) === reading);
  return real.length ? Math.min(...real) : reading - before;
}
/**
 * The real moment a plan's day starts on the person's own clock: midnight of that weekday in the week the plan is for
 * (made Monday to Wednesday, that week; Thursday to Sunday, the next one), read in `zone`. The same moment
 * lib/planPosted.ts plannedDateOf gives in the person's browser for the Planner and Calendar. Null for a day that isn't
 * a weekday. Pure.
 */
function dayStarts(madeFor: string | null, day: string, zone: string | null): number | null {
  const wd = weekdayIndex(day), t = madeFor ? Date.parse(madeFor) : NaN;
  if (wd == null || Number.isNaN(t)) return null;
  const w = new Date(wall(t, zone)), dow = w.getUTCDay();
  const monday = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() - ((dow + 6) % 7));
  return realOf(monday + ((dow === 0 || dow >= 4 ? 7 : 0) + ((wd + 6) % 7)) * 86_400_000, zone);
}
/**
 * The days a version can still go on: open (openDays) and not over. A day is offered until 12 hours after it starts
 * (real hours, so on a day the clocks change it ends when the Planner's "Already posted" appears) on the person's own clock (`zone`, the browser's time zone; null: this computer's), in the week the plan is for
 * (`madeFor`, lib/planWeek.ts weekMade), as the Planner shows it. The server decides this with the zone the browser
 * sent, before charging and when adding, and the dialog offers what it says. Pure.
 */
export const usableDays = (plan: PlanItem[], calendar: (string | null | undefined)[] = [], madeFor: string | null = null, now: number = Date.now(), zone: string | null = null): string[] =>
  openDays(plan, calendar).filter((d) => { const at = dayStarts(madeFor, d, zone); return at == null || at >= now - 43_200_000; });
/** How many versions the plan can still take, given the days free for them. Pure. */
export const roomFor = (plan: PlanItem[], days: string[]): number => Math.max(0, Math.min(days.length, PLAN_MAX - plan.length));

/** A post that is out, or going out, already has a result on the way: a test never starts from one. */
export const isOut = (state: string | null | undefined): boolean => state === "published" || state === "publishing";
export const ALREADY_OUT = "Versions are made from a post that isn't out yet.";

/** Why this post can't be made into versions, in plain words; null when it can. Only filmed posts with their shots written: SOCIA can hold the rest of those still. Pure. */
export function cannotVersion(post: PlanItem): string | null {
  if (post.animated) return "Versions are for filmed posts. SOCIA redraws an animated video each time, so it can't keep the rest the same.";
  if ((post.beats?.length ?? 0) < 2) return "This post has no shots written, so there is nothing to keep the same. Improve the idea first.";
  if (post.posted || post.decision?.status === "rejected") return ALREADY_OUT;
  return null;
}

/**
 * The plan with the chosen versions added, each on its own day, and the post marked as the version it is. A kept shot
 * brings the footage already chosen for it, so it is filmed once. Why it is there is the test, not the original's
 * research, which wasn't about this version. Pure.
 */
export function addVersions(plan: PlanItem[], index: number, e: { id: string; hypothesis: string }, own: VersionKey, versions: PostVersion[], days: string[], newId: () => string = () => crypto.randomUUID()): PlanItem[] {
  const post = { ...plan[index], id: plan[index].id ?? newId(), experiment: e.id, version: own };
  const added = versions.map((v, n): PlanItem => {
    const beats = v.beats.map(({ keep, ...b }) => {
      const was = keep ? post.beats?.[keep - 1] : undefined;
      return { ...b, ...(was?.takes ? { takes: was.takes } : {}), ...(was?.filmed ? { filmed: true as const } : {}), ...(was?.frame ? { frame: was.frame } : {}) };
    });
    return {
      day: days[n], title: v.title, hook: v.hook, concept: v.concept, format: post.format, platform: post.platform, purpose: post.purpose, audience: post.audience, cta: post.cta,
      successMetric: post.successMetric, rationale: `Made for a test: ${e.hypothesis} This is the "${v.label}" version of "${post.title || post.hook}".`.slice(0, 800), evidence: "", predictedPerformance: "Experiment",
      ...(v.direction ? { direction: v.direction } : {}), ...(v.editing ? { editing: v.editing } : {}), beats, ...(beats.some((b) => b.takes) && post.footage ? { footage: post.footage } : {}),
      ...(post.maker ? { maker: post.maker } : {}), id: newId(), experiment: e.id, version: v.key, versionOf: setOf(post),
    };
  });
  return [...plan.map((p, i) => (i === index ? post : p)), ...added];
}

const CHANGES: Record<ExperimentDimension, (s: VersionSource) => string> = {
  hook: (s) => `Only the opening changes. Write the new opening only: ${BEATS_MAX - (s.beats.length - openingShots(s.beats)) > 1 ? "one or two new shots" : "one new shot"} (keep 0) lasting about ${openingSeconds(s.beats)} seconds in all, with "hook" as the first words said or shown. SOCIA adds the original's later shots itself, so the opening must lead into them.`,
  length: (s) => `Only the length changes: the shorter one at most two thirds of the longer. This video is ${seconds(s.beats)} seconds. Open on one new shot (keep 0) in place of shot 1; SOCIA gives it the original's opening words. For a shorter one, then keep only the shots that matter most, in their order, and add no other new shot. For a longer one, keep every shot from 2 on, in order, and add new shots (keep 0) that say more about the same thing.`,
  format: (s) => `Only how it is shown changes (who or what is on camera, or how it is told on screen). Write exactly ${s.beats.length} new shots (keep 0), one for each of the original's, in the same order, each showing the same point in the new way. SOCIA puts back the original's words and times.`,
  story: (s) => `Only the order of the story changes, for example the result first. Open on one new shot (keep 0) that stands for one of the original's later shots, shown in a new way, and leave that shot out. Then keep all ${s.beats.length - 1} others, in the order that suits the new opening, and add no other new shot. SOCIA gives the opening the original's first words.`,
  topic: (s) => `Only the topic changes. Write a new hook, concept and shots (keep 0) on the version's topic, in the same kind of video and about ${seconds(s.beats)} seconds in all.`,
};

/** The request to the model. `refused` is why the last answer wasn't used. Pure. */
export function versionsTask(source: VersionSource, e: StrategyExperiment & { dimension: ExperimentDimension }, own: ExperimentVersion, wanted: ExperimentVersion[], refused?: string | null): string {
  return [
    `This planned short video is one version in a test. Write ${wanted.length === 1 ? "the other version" : `the other ${wanted.length} versions`}.`,
    `The test: ${e.hypothesis}`,
    `This video is "${own.label}"${own.does ? `: ${own.does}` : ""}.`,
    `Write: ${wanted.map((v) => `${v.key} = "${v.label}"${v.does ? `: ${v.does}` : ""}`).join("; ")}.`,
    CHANGES[e.dimension](source),
    e.same ? `The same in every version: ${e.same}` : "",
    "Each version must be a video of its own: its first shot shows something clearly different from the others' first shots, not the same scene with other words.",
    "",
    `Title: ${source.title ?? "(none)"}`, `Hook: ${source.hook}`, `Concept: ${source.concept}`,
    source.direction ? `Filming: ${source.direction}` : "", source.editing ? `Editing: ${source.editing}` : "",
    `Shots:\n${source.beats.map((b, k) => `${k + 1}. ${b.label} (${b.to - b.from} seconds): show ${b.show}${b.say ? `; say "${b.say}"` : ""}`).join("\n")}`,
    "",
    `For every shot: "keep" is the number of the original's shot it is, unchanged, or 0 for a new shot; "seconds" is how long it lasts. "direction" is how to film this whole version: the new shots first, then the original's filming notes for the shots that stay, without anything about a shot that is gone, and any "Shot 2:" numbered as in this version. "editing" is how to cut it in the original's style, a sentence or two.`,
    `At most ${LIMITS.title} characters for "title", ${LIMITS.hook} for "hook", ${LIMITS.concept} for "concept", ${LIMITS.direction} for "direction" and ${LIMITS.editing} for "editing"; for a shot, ${LIMITS.label} for "label", ${LIMITS.show} for "show" and ${LIMITS.say} for "say".`,
    "Only facts written above: no new numbers, results, prices or customers. Sentence case, no em dashes, no hashtags, no promises of views.",
    refused ? `Your last answer could not be used: ${refused} Change that.` : "",
  ].filter(Boolean).join("\n");
}

export const VERSIONS_SCHEMA = {
  type: "object", additionalProperties: false, required: ["versions"],
  properties: { versions: { type: "array", items: {
    type: "object", additionalProperties: false, required: ["key", "title", "hook", "concept", "direction", "editing", "beats"],
    properties: {
      key: { type: "string", enum: ["a", "b", "c"] }, title: { type: "string" }, hook: { type: "string" }, concept: { type: "string" }, direction: { type: "string" }, editing: { type: "string" },
      beats: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "seconds", "show", "say", "keep"], properties: { label: { type: "string" }, seconds: { type: "integer" }, show: { type: "string" }, say: { type: "string" }, keep: { type: "integer" } } } },
    },
  } } },
} as const;

/** The model's answer as versions that can be tested against each other, or why it can't be used. Pure. */
export function readVersions(raw: unknown, source: VersionSource, dimension: ExperimentDimension, own: ExperimentVersion, wanted: ExperimentVersion[]): { versions: PostVersion[] } | { refused: string } {
  const list = (raw as { versions?: unknown } | null)?.versions, answers = (Array.isArray(list) ? list : []) as { key?: unknown }[];
  const built = wanted.map((v) => versionOrWhy(answers.find((x) => x?.key === v.key), source, dimension, v));
  const unusable = built.find((v): v is string => typeof v === "string");
  if (unusable) return { refused: unusable };
  const versions = built as PostVersion[];
  const why = refuseVersions(source, own.label, versions, dimension) ?? (dimension === "length" ? wrongWay(source, own, versions.map((v, n) => ({ spec: wanted[n], beats: v.beats }))) : null);
  return why ? { refused: why } : { versions };
}

type Accepted = { plan: PlanItem[]; added: number; post: PlanItem; items: PlanItem[] } | { error: string; days?: string[] };
/**
 * The stored plan with the versions the person accepted, read again against the post as it is now. Versions its set
 * already has are left alone, so accepting twice adds them once. `calendar` are the plan days of this plan's Calendar
 * posts. `items` are the post's versions in the plan afterwards; a refusal about days carries the days really free. Pure.
 */
export type AcceptWhere = { calendar?: (string | null)[]; madeFor?: string | null; now?: number; zone?: string | null };
export function acceptVersions(plan: PlanItem[], itemId: string, e: StrategyExperiment & { id: string; dimension: ExperimentDimension; versions: ExperimentVersion[] }, own: ExperimentVersion, sent: unknown, days: unknown, where: AcceptWhere | (string | null)[] = {}, newId?: () => string): Accepted {
  const { calendar = [], madeFor = null, now, zone = null } = Array.isArray(where) ? { calendar: where } : where;
  const index = plan.findIndex((p) => p.id === itemId), post = plan[index];
  const list = (Array.isArray(sent) ? sent.slice(0, e.versions.length) : []) as Partial<PostVersion>[], on = Array.isArray(days) ? days : [];
  if (!post || !list.length) return { error: "There are no versions to add." };
  const cannot = cannotVersion(post);
  if (cannot) return { error: cannot };
  // Checked here as well as when the plan is first read, so a plan read again before writing is held to them too.
  if (post.experiment && post.experiment !== e.id) return { error: "This post already belongs to another test." };
  if (post.experiment && post.version && post.version !== own.key) return { error: "This post is already another version of that test. Reload the page." };
  const ofSet = (p: PlanItem[], of: PlanItem) => p.filter((x) => x.versionOf && x.versionOf === setOf(of) && x.experiment === e.id);
  const missing = versionsToWrite(plan, post, e, own.key), wanted = missing.filter((v) => list.some((x) => x?.key === v.key));
  if (!wanted.length) return { plan, added: 0, post, items: ofSet(plan, post) };
  const source: VersionSource = { title: post.title, hook: post.hook, concept: post.concept, direction: post.direction, editing: post.editing, beats: post.beats! };
  const same = (v: Partial<PostVersion>) => JSON.stringify([v.hook, v.concept, ...(Array.isArray(v.beats) ? v.beats : []).map((b) => [b?.keep, b?.from, b?.to, b?.label, b?.show, b?.say ?? ""])]);
  const read = readVersions({ versions: list.map((v) => ({ ...v, beats: (Array.isArray(v?.beats) ? v.beats : []).map((b) => ({ ...b, seconds: Number(b?.to) - Number(b?.from) })) })) }, source, e.dimension, own, wanted);
  if ("refused" in read || read.versions.some((v) => same(v) !== same(list.find((x) => x?.key === v.key)!))) return { error: "This post was changed after these versions were written, so they no longer match it. Close this and write them again." };
  const free = usableDays(plan, calendar, madeFor, now, zone), open = openDays(plan, calendar);
  const chosen = wanted.map((v) => String(on[list.findIndex((x) => x?.key === v.key)] ?? ""));
  if (roomFor(plan, free) < wanted.length) return { error: "This plan no longer has a free day for each version.", days: free };
  const clashing = chosen.find((d) => !free.includes(d));
  if (clashing !== undefined) return { error: !clashing ? "Give each version its own day." : open.includes(clashing) ? `${clashing} is already over. Choose another day.` : `${clashing} already has a post. Choose another day.`, days: free };
  if (new Set(chosen).size < chosen.length) return { error: "Give each version its own day.", days: free };
  const next = addVersions(plan, index, e, own.key, read.versions, chosen, newId);
  return { plan: next, added: wanted.length, post: next[index], items: ofSet(next, next[index]) };
}

/**
 * What the screen shows once versions were saved: its own copy of the plan, with any change not saved yet, plus the
 * post's test mark and the versions it doesn't have. Pure.
 */
export function mergeVersions(screen: PlanItem[], post: PlanItem, items: PlanItem[]): PlanItem[] {
  const have = new Set(screen.map((p) => p.id).filter(Boolean));
  return [...screen.map((p) => (p.id && p.id === post.id ? { ...p, experiment: post.experiment, version: post.version } : p)), ...items.filter((x) => x.id && !have.has(x.id))];
}

/**
 * A whole-plan save from a page holding an older copy: a version of a test it doesn't have is kept, and so is a post's
 * test mark, so a save that crosses "Add to the plan" never undoes it. The Planner has no way to remove a post, so a
 * version missing from a save is never one taken out on purpose. Pure.
 */
export function keepVersions(incoming: PlanItem[], stored: PlanItem[]): PlanItem[] {
  const byId = new Map(stored.filter((p) => p.id).map((p) => [p.id!, p]));
  const marked = incoming.map((p) => {
    const was = p.id ? byId.get(p.id) : undefined;
    return was?.experiment && was.version && !p.experiment ? { ...p, experiment: was.experiment, version: was.version, ...(was.versionOf ? { versionOf: was.versionOf } : {}) } : p;
  });
  const have = new Set(marked.map((p) => p.id).filter(Boolean)), known = (p: PlanItem) => Boolean(p.id && byId.has(p.id));
  // The restored versions go before posts this save adds, so the most a plan keeps never cuts them.
  return [...marked.filter(known), ...stored.filter((p) => p.versionOf && p.id && !have.has(p.id)), ...marked.filter((p) => !known(p))];
}

/** A plan post the composer opens as part of a test: its test, its version when it has one, and whether it is one of the versions (not the original). */
export type ComposerTest = { experiment: string; version: VersionKey | null; isVersion: boolean };
/**
 * The test a plan post belongs to, found by its day in the stored plan, as the Calendar matches posts to the plan
 * (lib/planCalendar.ts calendarEntry). Null when the day has no post in a test. Pure.
 */
export function testForComposer(weeklyPlan: unknown, planDay: string | null | undefined): ComposerTest | null {
  if (!Array.isArray(weeklyPlan) || typeof planDay !== "string" || !planDay) return null;
  const item = weeklyPlan.find((p): p is Record<string, unknown> => !!p && typeof p === "object" && (p as { day?: unknown }).day === planDay);
  if (!item || !isExperimentId(item.experiment)) return null;
  const version = isVersionKey(item.version) ? item.version : null;
  return { experiment: item.experiment, version, isVersion: version != null && typeof item.versionOf === "string" && item.versionOf.length > 0 };
}
/**
 * What the composer says about a test post, for the destinations it is going to, as they are now: an Instagram Reel
 * with Trial Reel on is a Trial Reel (lib/publishing/trial.ts trialOf); anything else, on any platform, is a normal
 * public post, and SOCIA says so (plan section 2: no fake trial). Pure.
 */
export function testLines(test: ComposerTest | null | undefined, dests: { platform: string; settings?: unknown }[]): string[] {
  if (!test) return [];
  const names: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };
  const trial = dests.some((d) => d.platform === "instagram" && trialOf("instagram", d.settings as DestinationSettings) != null);
  const normal = [...new Set(dests.filter((d) => d.platform in names && !(d.platform === "instagram" && trial)).map((d) => names[d.platform]))];
  const out: string[] = [];
  if (trial) out.push("On Instagram this post goes out as a Trial Reel, shown to people who don't follow you first. You can turn that off in the Instagram tab of Platform settings.");
  if (normal.length) out.push(`On ${normal.length > 1 ? `${normal.slice(0, -1).join(", ")} and ${normal[normal.length - 1]}` : normal[0]}, this test post goes out as a normal post, so your followers may see more than one version.`);
  return out;
}
