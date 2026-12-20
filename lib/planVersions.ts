// Creative versions of one planned post (growth engine, stage 3: docs/plans/growth-engine-2026-12-18.md). The person's
// post stays as it is and is one version of an experiment; SOCIA writes the others. They differ in the one thing the
// experiment varies because this module, not the model, carries over everything else, and a version that is nearly the
// same video, or differs in more than that one thing, is refused before the person sees it. The model call is
// app/api/plan/versions/route.ts. Pure and browser-safe.
import { isAnimatedDay, WEEK, weekdayOf } from "./animated/day";
import { BEATS_MAX, type PlanItem } from "./planItems";
import type { PlanBeat } from "./schema";
import type { ExperimentDimension, ExperimentVersion, StrategyExperiment, VersionKey } from "./strategy";

type Words = Pick<PlanBeat, "label" | "from" | "to" | "show" | "say">;
/** A version's shot: `keep` is the original's shot (from 1) it is, unchanged; 0 is a new shot. */
export type VersionBeat = Words & { keep: number };
export type VersionSource = { title?: string; hook: string; concept: string; direction?: string; editing?: string; beats: Words[] };
export type PostVersion = { key: VersionKey; label: string; title: string; hook: string; concept: string; direction?: string; editing?: string; beats: VersionBeat[] };

const END_MAX = 180;
/** The original's opening is its first shots up to this many seconds; a new one is at least a quarter of the video, so a version is never one new line on the same video. */
const OPENING_SECONDS = 3, OPENING_SHARE = 0.25;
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
const openingSeconds = (beats: Words[]) => Math.max(beats[openingShots(beats) - 1].to - beats[0].from, Math.ceil(seconds(beats) * OPENING_SHARE));

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Shots laid end to end from 0, each as long as it was. Pure. */
function layOut(shots: (Omit<VersionBeat, "from" | "to"> & { secs: number })[]): VersionBeat[] {
  let at = 0;
  return shots.map(({ secs, ...b }) => { const from = at; at += secs; return { ...b, from, to: at }; });
}

/** The model's shots, bounded. A shot that says it keeps one of the original's takes that shot's words, so "the same" is the same. */
function shotsOf(raw: unknown, source: VersionSource) {
  const used = new Set<number>();
  return (Array.isArray(raw) ? raw : []).slice(0, BEATS_MAX).flatMap((x) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const secs = Math.round(Number(o.seconds)), k = Number(o.keep);
    if (!Number.isFinite(secs) || secs < 1 || secs > 90) return [];
    const was = Number.isInteger(k) && k >= 1 && !used.has(k) ? source.beats[k - 1] : undefined;
    if (was) { used.add(k); return [{ label: was.label, show: was.show, ...(was.say ? { say: was.say } : {}), keep: k, secs }]; }
    const label = str(o.label, 40), show = str(o.show, 220), say = str(o.say, 240);
    return label && show ? [{ label, show, ...(say ? { say } : {}), keep: 0, secs }] : [];
  });
}

/**
 * One version from the model's answer, with everything the experiment doesn't vary put back from the original. A hook
 * test takes only the new opening's shots from the model: every later shot is the original's. The filming notes are always
 * the version's own: the original's describe an opening this one doesn't have. Null when unusable. Pure.
 */
export function buildVersion(raw: unknown, source: VersionSource, dimension: ExperimentDimension, version: ExperimentVersion): PostVersion | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const shots = shotsOf(o.beats, source), title = str(o.title, 80), filming = str(o.direction, 900), cut = str(o.editing, 400);
  if (!title || !shots.length) return null;
  let beats: VersionBeat[];
  if (dimension === "hook") {
    const open = shots.filter((s) => !s.keep), from = openingShots(source.beats);
    if (!open.length) return null;
    beats = layOut([...open, ...source.beats.slice(from).map((b, i) => ({ label: b.label, show: b.show, ...(b.say ? { say: b.say } : {}), keep: from + i + 1, secs: b.to - b.from }))]);
  } else beats = layOut(shots);
  if (beats.length < 2 || beats.length > BEATS_MAX || seconds(beats) > END_MAX) return null;
  // Only a hook or topic test has words of its own to open on; every other test opens on the original's line.
  const hook = dimension === "hook" || dimension === "topic" ? str(o.hook, 300) : source.hook;
  const concept = dimension === "topic" || dimension === "format" ? str(o.concept, 1200) : source.concept;
  if (!hook || !concept) return null;
  return { key: version.key, label: version.label, title, hook, concept, ...(filming ? { direction: filming } : {}), ...(cut || source.editing ? { editing: (cut || source.editing)!.slice(0, 600) } : {}), beats };
}

type Side = Pick<PostVersion, "label" | "hook" | "concept" | "beats">;
/** The seconds of `a` that aren't also in `b`, as a share of `a`. Pure. */
function ownShare(a: Side, b: Side): number {
  const total = seconds(a.beats);
  const own = a.beats.filter((x) => !b.beats.some((y) => (x.keep && x.keep === y.keep) || overlap(x.show, y.show) > SAME_SHOT)).reduce((t, x) => t + x.to - x.from, 0);
  return total ? own / total : 0;
}

/** Why these two can't be tested against each other, in plain words; null when they can. Pure. */
function clash(a: Side, b: Side, dimension: ExperimentDimension): string | null {
  const pair = `"${a.label}" and "${b.label}"`, la = seconds(a.beats), lb = seconds(b.beats), ratio = Math.min(la, lb) / Math.max(la, lb);
  const own = Math.min(ownShare(a, b), ownShare(b, a));
  if ((a.beats[0].keep && a.beats[0].keep === b.beats[0].keep) || overlap(a.beats[0].show, b.beats[0].show) > SAME_SHOT) return `${pair} open on the same shot.`;
  if (dimension === "length") return ratio > LENGTH_GAP ? `${pair} are almost the same length.` : null;
  if (ratio < 0.75) return `${pair} also differ in length, so the test couldn't say which change mattered.`;
  if (dimension === "hook") return overlap(a.hook, b.hook) > SAME_LINE ? `${pair} open on nearly the same words.` : Math.max(ownShare(a, b), ownShare(b, a)) < 0.2 ? `${pair} are nearly the same video.` : null;
  if (dimension === "topic" && overlap(a.concept, b.concept) > SAME_LINE) return `${pair} are about the same thing.`;
  if (dimension === "story") {
    const order = (s: Side) => s.beats.map((x) => x.keep).filter(Boolean), rising = (xs: number[]) => xs.every((x, i) => !i || x > xs[i - 1]);
    return own < 0.5 && rising(order(a)) && rising(order(b)) ? `${pair} tell it in the same order.` : null;
  }
  return own < 0.5 ? `${pair} are nearly the same video.` : null;
}

/** The first reason this set can't be tested: two versions too alike, or different in more than one thing. Null when it can. Pure. */
export function refuseVersions(source: VersionSource, label: string, versions: PostVersion[], dimension: ExperimentDimension): string | null {
  const all: Side[] = [{ label, hook: source.hook, concept: source.concept, beats: source.beats.map((b, i) => ({ ...b, keep: i + 1 })) }, ...versions];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const why = clash(all[i], all[j], dimension); if (why) return why; }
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

/** Weekdays with no filmed post: the Calendar matches a post to its plan day, so two versions never share one. Pure. */
export const freeDays = (plan: PlanItem[]): string[] => {
  const taken = new Set(plan.filter((p) => !isAnimatedDay(p.day)).map((p) => weekdayOf(p.day).trim().toLowerCase()));
  return plan.length >= PLAN_MAX ? [] : WEEK.filter((d) => !taken.has(d.toLowerCase())).slice(0, PLAN_MAX - plan.length);
};

/** Why this post can't be made into versions, in plain words; null when it can. Only filmed posts with their shots written: SOCIA can hold the rest of those still. Pure. */
export function cannotVersion(post: PlanItem): string | null {
  if (post.animated) return "Versions are for filmed posts. SOCIA redraws an animated video each time, so it can't keep the rest the same.";
  if ((post.beats?.length ?? 0) < 2) return "This post has no shots written, so there is nothing to keep the same. Improve the idea first.";
  if (post.posted || post.decision?.status === "rejected") return "Versions are made from a post that isn't out yet.";
  return null;
}

/**
 * The plan with the chosen versions added, each on its own day, and the post marked as the version it is. A kept shot
 * brings the footage already chosen for it, so it is filmed once. Pure.
 */
export function addVersions(plan: PlanItem[], index: number, e: { id: string }, own: VersionKey, versions: PostVersion[], days: string[], newId: () => string = () => crypto.randomUUID()): PlanItem[] {
  const post = { ...plan[index], id: plan[index].id ?? newId(), experiment: e.id, version: own };
  const added = versions.map((v, n): PlanItem => {
    const beats = v.beats.map(({ keep, ...b }) => {
      const was = keep ? post.beats?.[keep - 1] : undefined;
      return { ...b, ...(was?.takes ? { takes: was.takes } : {}), ...(was?.filmed ? { filmed: true as const } : {}), ...(was?.frame ? { frame: was.frame } : {}) };
    });
    return {
      day: days[n], title: v.title, hook: v.hook, concept: v.concept, format: post.format, platform: post.platform, purpose: post.purpose, audience: post.audience, cta: post.cta,
      successMetric: post.successMetric, production: post.production, rationale: post.rationale, evidence: post.evidence, predictedPerformance: "Experiment",
      ...(v.direction ? { direction: v.direction } : {}), ...(v.editing ? { editing: v.editing } : {}), beats, ...(beats.some((b) => b.takes) && post.footage ? { footage: post.footage } : {}),
      ...(post.ref ? { ref: post.ref } : {}), ...(post.maker ? { maker: post.maker } : {}), id: newId(), experiment: e.id, version: v.key, versionOf: setOf(post),
    };
  });
  return [...plan.map((p, i) => (i === index ? post : p)), ...added];
}

const CHANGES: Record<ExperimentDimension, (s: VersionSource) => string> = {
  hook: (s) => `Only the opening changes. Write the new opening only: one or two new shots (keep 0) lasting about ${openingSeconds(s.beats)} seconds in all, with "hook" as the first words said or shown. SOCIA adds the original's later shots itself, so the opening must lead into them.`,
  length: () => `Only the length changes: the shorter one at most two thirds of the longer. Open on a new shot (keep 0) with the original's hook, then keep the shots that matter most or add what a longer one needs.`,
  format: (s) => `Only how it is shown changes (who or what is on camera, or how it is told on screen). Say the same thing, with the original's hook, in new shots (keep 0), about ${seconds(s.beats)} seconds in all.`,
  story: (s) => `Only the order of the story changes, for example the result first. Open on a new shot (keep 0) with the original's hook, then keep the original's shots in another order, about ${seconds(s.beats)} seconds in all.`,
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
    `For every shot: "keep" is the number of the original's shot it is, unchanged, or 0 for a new shot; "seconds" is how long it lasts. "direction" is how to film this whole version: the new shots first, then the original's filming notes for the shots that stay, without anything about a shot that is gone, and any "Shot 2:" numbered as in this version. "editing" is how to cut it, a sentence or two.`,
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
