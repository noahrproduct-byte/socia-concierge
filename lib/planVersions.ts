// Creative versions of one planned post (growth engine, stage 3: docs/plans/growth-engine-2026-12-18.md). The person's
// post stays as it is and is one version of an experiment; SOCIA writes the others. They differ in the one thing the
// experiment varies because this module, not the model, carries over everything else, and a version that is nearly the
// same video, or differs in more than that one thing, is refused before the person sees it. The model call is
// app/api/plan/versions/route.ts. Pure and browser-safe.
import { isAnimatedDay, WEEK } from "./animated/day";
import { BEATS_MAX, type PlanItem } from "./planItems";
import { weekdayIndex } from "./scheduling";
import type { PlanBeat } from "./schema";
import type { ExperimentDimension, ExperimentVersion, StrategyExperiment, VersionKey } from "./strategy";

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

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/(\d)\s*–\s*(\d)/g, "$1 to $2").replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, max) : "");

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
    const label = str(o.label, 40), show = str(o.show, 220), say = str(o.say, 240);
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
  return { ...quiet, show: shot.show.endsWith(HOOK_SHOWN) ? shot.show : shot.show.slice(0, 220 - HOOK_SHOWN.length).replace(/[\s.,;:]+$/, "") + HOOK_SHOWN };
}

/** The shots of one version, with everything the test doesn't vary put back from the original; null when the answer leaves nothing to build from. Pure. */
function shotsFor(dimension: ExperimentDimension, shots: Shot[], source: VersionSource): Shot[] | null {
  const n = source.beats.length, fresh = shots.filter((s) => !s.keep);
  if (dimension === "topic") return shots;
  // Another way of showing it: shot for shot the original's words and times, with new pictures.
  if (dimension === "format") return shots.length === n ? shots.map((s, i) => ({ ...keptShot(source.beats[i], 0), show: s.show })) : null;
  if (!fresh.length) return null;
  if (dimension === "hook") {
    const from = openingShots(source.beats);
    return [...fresh.slice(0, BEATS_MAX - (n - from)), ...source.beats.slice(from).map((b, i) => keptShot(b, from + i + 1))];
  }
  const rest = shots.filter((s) => s !== fresh[0]), kept = rest.filter((s) => s.keep);
  // Another order: the original's shots and nothing else, but for the one the new opening may stand for.
  if (dimension === "story") return kept.length >= n - 1 ? [withOpeningWords(fresh[0], source, kept), ...kept] : null;
  // Another length: the original's later shots in their order, fewer of them; or all of them and more.
  const later = kept.filter((s) => s.keep > 1), inOrder = later.every((s, i) => !i || s.keep > later[i - 1].keep);
  if (!later.length) return null;
  const body = later.length === n - 1 && inOrder ? rest.filter((s) => s.keep !== 1) : [...later].sort((a, b) => a.keep - b.keep);
  return [withOpeningWords(fresh[0], source, body), ...body];
}

/**
 * One version from the model's answer, with everything the experiment doesn't vary put back from the original
 * (shotsFor). The filming notes are always the version's own: the original's describe an opening this one doesn't have.
 * A built version read again comes out the same. Null when unusable. Pure.
 */
export function buildVersion(raw: unknown, source: VersionSource, dimension: ExperimentDimension, version: ExperimentVersion): PostVersion | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const shots = shotsFor(dimension, shotsOf(o.beats, source), source), title = str(o.title, 80), filming = str(o.direction, 900), cut = str(o.editing, 400);
  if (!title || !shots) return null;
  const beats = layOut(shots);
  if (beats.length < 2 || beats.length > BEATS_MAX || seconds(beats) > END_MAX) return null;
  // Only a hook or topic test has words of its own to open on, and only a topic test is about something else.
  const hook = dimension === "hook" || dimension === "topic" ? str(o.hook, 300) : source.hook;
  const concept = dimension === "topic" ? str(o.concept, 1200) : source.concept;
  if (!hook || !concept) return null;
  return { key: version.key, label: version.label, title, hook, concept, ...(filming ? { direction: filming } : {}), ...(cut || source.editing ? { editing: (cut || source.editing)!.slice(0, 600) } : {}), beats };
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
    return overlap(a.hook, b.hook) > SAME_LINE ? `${pair} open on nearly the same words.` : ownSeconds(b, a) < asked * OPENING_SLACK ? `${pair} are nearly the same video: a new opening needs about ${asked} seconds of its own.` : null;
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
  const versions = wanted.flatMap((v) => { const made = buildVersion(answers.find((x) => x?.key === v.key), source, dimension, v); return made ? [made] : []; });
  if (versions.length < wanted.length) return { refused: "A version was missing or had no shots SOCIA could use." };
  const why = refuseVersions(source, own.label, versions, dimension);
  return why ? { refused: why } : { versions };
}

type Accepted = { plan: PlanItem[]; added: number } | { error: string };
/**
 * The stored plan with the versions the person accepted, read again against the post as it is now. Versions its set
 * already has are left alone, so accepting twice adds them once. `busy` are days a Calendar post of this plan already
 * holds. Pure.
 */
export function acceptVersions(plan: PlanItem[], itemId: string, e: StrategyExperiment & { id: string; dimension: ExperimentDimension; versions: ExperimentVersion[] }, own: ExperimentVersion, sent: unknown, days: unknown, busy: (string | null)[] = [], newId?: () => string): Accepted {
  const index = plan.findIndex((p) => p.id === itemId), post = plan[index];
  const list = (Array.isArray(sent) ? sent.slice(0, e.versions.length) : []) as Partial<PostVersion>[], on = Array.isArray(days) ? days : [];
  if (!post || !list.length) return { error: "There are no versions to add." };
  const cannot = cannotVersion(post);
  if (cannot) return { error: cannot };
  const missing = versionsToWrite(plan, post, e, own.key), wanted = missing.filter((v) => list.some((x) => x?.key === v.key));
  if (!wanted.length) return { plan, added: 0 };
  const source: VersionSource = { title: post.title, hook: post.hook, concept: post.concept, direction: post.direction, editing: post.editing, beats: post.beats! };
  const same = (v: Partial<PostVersion>) => JSON.stringify([v.hook, v.concept, ...(Array.isArray(v.beats) ? v.beats : []).map((b) => [b?.keep, b?.from, b?.to, b?.label, b?.show, b?.say ?? ""])]);
  const read = readVersions({ versions: list.map((v) => ({ ...v, beats: (Array.isArray(v?.beats) ? v.beats : []).map((b) => ({ ...b, seconds: Number(b?.to) - Number(b?.from) })) })) }, source, e.dimension, own, wanted);
  if ("refused" in read || read.versions.some((v) => same(v) !== same(list.find((x) => x?.key === v.key)!))) return { error: "This post was changed after these versions were written, so they no longer match it. Close this and write them again." };
  const taken = new Set(busy.map((d) => weekdayIndex(d))), free = freeDays(plan).filter((d) => !taken.has(weekdayIndex(d)));
  const chosen = wanted.map((v) => String(on[list.findIndex((x) => x?.key === v.key)] ?? ""));
  if (roomFor(plan, free) < wanted.length) return { error: "This plan no longer has a free day for each version." };
  const clashing = chosen.find((d) => !free.includes(d));
  if (clashing !== undefined) return { error: clashing ? `${clashing} already has a post. Choose another day.` : "Give each version its own day." };
  if (new Set(chosen).size < chosen.length) return { error: "Give each version its own day." };
  return { plan: addVersions(plan, index, e, own.key, read.versions, chosen, newId), added: wanted.length };
}
