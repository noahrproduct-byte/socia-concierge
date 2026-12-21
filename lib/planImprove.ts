// Improve one planned video's idea (Noah, 2026-12-12): the person picks how, SOCIA writes a proposal, and the person
// accepts it or keeps the original. Nothing changes until they accept. The proposal may change anything the plan says
// about the video: the hook, the storyline, which shots and in what order, the filming instructions, the length, the
// creative direction and the editing. Footage already taken is never discarded: every proposed shot says which
// existing shot it reuses, a reused shot keeps its footage, and the person sees which shots keep footage, which are
// new, and which are no longer used (their clips stay in the footage library) before choosing. The model call is
// app/api/plan/improve/route.ts; this module is pure and browser-safe.
import { BEATS_MAX } from "./planItems";
import type { PlanBeat } from "./schema";

export const IMPROVE_OPTIONS = [
  { key: "engaging", label: "More engaging", ask: "Make it more engaging: a stronger hook in the first second, a clearer storyline and a reason to watch to the end." },
  { key: "easier", label: "Easier to film", ask: "Make it easier to film: fewer setups, no extra people or props, one place, filmable on a phone in under 30 minutes." },
  { key: "original", label: "More original", ask: "Make it more original: a fresh angle on the same topic that most accounts in this niche are not doing." },
  { key: "shorter", label: "Shorter", ask: "Make it shorter: cut it to the essential moments, about 15 seconds or less." },
  { key: "performance", label: "Better chance to perform", ask: "Give it a better chance to perform: a clear payoff, a reason to share or save, pacing that holds attention, and a hook a stranger stops for. Do not promise views or results." },
  { key: "professional", label: "More professional", ask: "Make it more professional: cleaner wording, steadier shots, a confident tone and tidy editing, without sounding like an ad." },
  { key: "custom", label: "Something else", ask: "" },
] as const;
export type ImproveKey = (typeof IMPROVE_OPTIONS)[number]["key"];

export const isImproveKey = (v: unknown): v is ImproveKey => IMPROVE_OPTIONS.some((o) => o.key === v);

type BeatWords = Pick<PlanBeat, "label" | "from" | "to" | "show" | "say">;

/** The idea as sent to be improved: its words, and which shots already have footage. */
export type ImproveInput = {
  title?: string;
  hook: string;
  concept: string;
  direction?: string;
  editing?: string;
  beats?: (BeatWords & { hasFootage?: boolean })[];
};

/** A proposed shot: `reuse` is the number (1-based) of the existing shot it builds on, or 0 for a new shot. */
export type ProposedBeat = BeatWords & { reuse: number };

/** What comes back: a proposal, shown beside the original until the person chooses. */
export type ImproveProposal = {
  title: string;
  hook: string;
  concept: string;
  /** one line on what changed and why, shown above the proposal */
  why: string;
  direction?: string;
  editing?: string;
  beats?: ProposedBeat[];
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The shot rules a saved plan keeps (lib/planItems.ts cleanBeats, BEATS_MAX shots): a proposal follows them exactly, so what the
 *  person accepts is what is saved, and no shot (or its footage) is dropped on the way. */
export const SHOTS_MAX = BEATS_MAX;
const SHOT_END_MAX = 180;

function beatsOf(raw: unknown, max = 12): (BeatWords & { reuse?: number; hasFootage?: boolean })[] {
  if (!Array.isArray(raw)) return [];
  const out: (BeatWords & { reuse?: number; hasFootage?: boolean })[] = [];
  for (const b of raw.slice(0, 12)) {
    if (out.length >= max) break;
    const r = (b && typeof b === "object" ? b : null) as Record<string, unknown> | null;
    const from = Math.max(0, Math.min(SHOT_END_MAX, Math.round(Number(r?.from))));
    const to = Math.max(0, Math.min(SHOT_END_MAX, Math.round(Number(r?.to))));
    const label = str(r?.label, 40), show = str(r?.show, 220), say = str(r?.say, 240);
    if (!r || !label || !show || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
    if (out.length && from < out[out.length - 1].from) continue;
    out.push({
      label, from, to, show, ...(say ? { say } : {}),
      ...(Number.isInteger(r.reuse) ? { reuse: r.reuse as number } : {}),
      ...(r.hasFootage === true ? { hasFootage: true } : {}),
    });
  }
  return out;
}

/** The idea, cleaned and bounded, from what the browser sent. Null when there is nothing to improve. Pure. */
export function cleanImproveInput(raw: unknown): ImproveInput | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return null;
  const hook = str(o.hook, 300);
  const concept = str(o.concept, 1500);
  if (!hook && !concept) return null;
  const beats = beatsOf(o.beats, 12).map(({ reuse: _r, ...b }) => { void _r; return b; });
  return {
    title: str(o.title, 120) || undefined, hook, concept,
    direction: str(o.direction, 1500) || undefined, editing: str(o.editing, 1200) || undefined,
    beats: beats.length ? beats : undefined,
  };
}

/** The request to the model. Pure. */
export function improveTask(input: ImproveInput, how: ImproveKey, custom: string): string {
  const ask = how === "custom" ? `Do what the person asked: ${custom.trim().slice(0, 400)}` : IMPROVE_OPTIONS.find((o) => o.key === how)!.ask;
  const filmed = input.beats?.flatMap((b, k) => (b.hasFootage ? [k + 1] : [])) ?? [];
  return [
    "Improve this planned short video. Keep its topic and its business; change what the request asks. You may change the hook, the storyline, the shots and their order, the filming instructions, the length, the creative direction and the editing.",
    `Request: ${ask}`,
    "",
    `Title: ${input.title ?? "(none)"}`,
    `Hook: ${input.hook}`,
    `Idea: ${input.concept}`,
    input.direction ? `Filming instructions: ${input.direction}` : "",
    input.editing ? `Editing: ${input.editing}` : "",
    input.beats?.length ? `Shots:\n${input.beats.map((b, k) => `${k + 1}. ${b.label} (${b.from}-${b.to}s)${b.hasFootage ? " [already filmed]" : ""}: show ${b.show}${b.say ? `; say "${b.say}"` : ""}`).join("\n")}` : "",
    "",
    input.beats?.length
      ? `Return 2 to ${SHOTS_MAX} shots in order, each with a start and end second, ending by ${SHOT_END_MAX} seconds. For every shot set "reuse" to the number of the existing shot it builds on, or 0 for a new shot.${filmed.length ? ` Shots ${filmed.join(", ")} are already filmed: reuse them wherever they still fit, and add a new shot only when it clearly makes the video better.` : ""}`
      : "Return no shots.",
    'Write "direction" as the filming instructions and "editing" as the editing techniques for the improved version, each a few plain sentences; return them empty to keep the current ones.',
    'Write "why" as one plain sentence on what changed. Sentence case, no em dashes, no hashtags, no promises of views or results.',
  ].filter(Boolean).join("\n");
}

export const IMPROVE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["title", "hook", "concept", "why", "direction", "editing", "beats"],
  properties: {
    title: { type: "string" }, hook: { type: "string" }, concept: { type: "string" }, why: { type: "string" },
    direction: { type: "string" }, editing: { type: "string" },
    beats: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "from", "to", "show", "say", "reuse"], properties: { label: { type: "string" }, from: { type: "number" }, to: { type: "number" }, show: { type: "string" }, say: { type: "string" }, reuse: { type: "integer" } } } },
  },
} as const;

const noDash = (s: string) => s.replace(/\s*[—–]\s*/g, ", ");

/** The model's answer, checked: null when unusable. A shot may reuse an existing shot only once. Pure. */
export function cleanProposal(raw: unknown, input: ImproveInput): ImproveProposal | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return null;
  const hook = noDash(str(o.hook, 300)), concept = noDash(str(o.concept, 1500));
  if (!hook || !concept) return null;
  let beats: ProposedBeat[] | undefined;
  if (input.beats?.length) {
    const used = new Set<number>();
    beats = beatsOf(o.beats, SHOTS_MAX).map((b) => {
      const r = b.reuse ?? 0;
      const ok = r >= 1 && r <= input.beats!.length && !used.has(r);
      if (ok) used.add(r);
      return { label: noDash(b.label), from: b.from, to: b.to, show: noDash(b.show), ...(b.say ? { say: noDash(b.say) } : {}), reuse: ok ? r : 0 };
    });
    if (beats.length < 2) return null;
  }
  const direction = noDash(str(o.direction, 1500)), editing = noDash(str(o.editing, 1200));
  return {
    title: noDash(str(o.title, 120)) || input.title || "", hook, concept, why: noDash(str(o.why, 240)),
    ...(direction ? { direction } : {}), ...(editing ? { editing } : {}), ...(beats ? { beats } : {}),
  };
}

/** What happens to the footage if the proposal is used, in the person's terms. Pure. */
export function footagePlan(input: ImproveInput, proposal: ImproveProposal): { keeps: number[]; added: number[]; unused: number[] } {
  const next = proposal.beats ?? [];
  const keeps = next.flatMap((b, k) => (b.reuse && input.beats?.[b.reuse - 1]?.hasFootage ? [k + 1] : []));
  const added = next.flatMap((b, k) => (b.reuse ? [] : [k + 1]));
  const reused = new Set(next.map((b) => b.reuse));
  const unused = (input.beats ?? []).flatMap((b, k) => (b.hasFootage && !reused.has(k + 1) ? [k + 1] : []));
  return { keeps, added, unused };
}

/**
 * The accepted proposal as the post's shots: a reused shot keeps everything stored on it (its footage takes, drawn
 * frame, filmed mark) and takes the new words and timing; a new shot starts empty. With no proposed shots the stored
 * ones stay. Pure.
 */
export function mergeBeats(stored: PlanBeat[] | undefined, next: ProposedBeat[] | undefined): PlanBeat[] | undefined {
  if (!next?.length) return stored;
  return next.map((b) => {
    const from = b.reuse ? stored?.[b.reuse - 1] : undefined;
    const words = { label: b.label, from: b.from, to: b.to, show: b.show, ...(b.say ? { say: b.say } : {}) };
    if (!from) return words;
    // Its "how to film" sentence was written for the old shot: kept only while the shot shows the same thing.
    const { say: _oldSay, how, ...keep } = from;
    void _oldSay;
    return { ...keep, ...(how && from.show.trim() === b.show.trim() ? { how } : {}), ...words };
  });
}
