// Improve one planned video's idea (Noah, 2026-12-12): the person picks how (more engaging, easier to film...), SOCIA
// writes a proposal, and the person accepts it or keeps the original. Nothing changes until they accept. A video whose
// filming has started keeps its shots (same number, same order) so footage already taken stays with its shot; only
// the words change. Pure and browser-safe; the model call is app/api/plan/improve/route.ts.
import type { PlanBeat } from "./schema";

export const IMPROVE_OPTIONS = [
  { key: "engaging", label: "More engaging", ask: "Make it more engaging: a stronger hook in the first second and a reason to watch to the end." },
  { key: "easier", label: "Easier to film", ask: "Make it easier to film: fewer setups, no extra people or props, one place, filmable on a phone in under 30 minutes." },
  { key: "original", label: "More original", ask: "Make it more original: a fresh angle on the same topic that most accounts in this niche are not doing." },
  { key: "shorter", label: "Shorter", ask: "Make it shorter: cut it to the essential moments, about 15 seconds or less." },
  { key: "performance", label: "Better chance to perform", ask: "Give it a better chance to perform: a clear payoff, a reason to share or save, and a hook a stranger stops for. Do not promise views or results." },
  { key: "professional", label: "More professional", ask: "Make it more professional: cleaner wording, a confident tone and a tidy structure, without sounding like an ad." },
  { key: "custom", label: "Something else", ask: "" },
] as const;
export type ImproveKey = (typeof IMPROVE_OPTIONS)[number]["key"];

export const isImproveKey = (v: unknown): v is ImproveKey => IMPROVE_OPTIONS.some((o) => o.key === v);

/** The idea as sent to be improved: only its words. */
export type ImproveInput = {
  title?: string;
  hook: string;
  concept: string;
  direction?: string;
  beats?: Pick<PlanBeat, "label" | "from" | "to" | "show" | "say">[];
  /** filming has started: keep the shots, change only their words */
  keepShots: boolean;
};

/** What comes back: a proposal, shown beside the original until the person chooses. */
export type ImproveProposal = {
  title: string;
  hook: string;
  concept: string;
  /** one line on what changed and why, shown above the proposal */
  why: string;
  beats?: Pick<PlanBeat, "label" | "from" | "to" | "show" | "say">[];
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The idea, cleaned and bounded, from what the browser sent. Null when there is nothing to improve. Pure. */
export function cleanImproveInput(raw: unknown): ImproveInput | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return null;
  const hook = str(o.hook, 300);
  const concept = str(o.concept, 1500);
  if (!hook && !concept) return null;
  const beats = Array.isArray(o.beats)
    ? o.beats.slice(0, 12).flatMap((b) => {
        const r = (b && typeof b === "object" ? b : null) as Record<string, unknown> | null;
        if (!r) return [];
        const from = Number(r.from), to = Number(r.to);
        if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
        return [{ label: str(r.label, 60), from, to, show: str(r.show, 400), ...(str(r.say, 400) ? { say: str(r.say, 400) } : {}) }];
      })
    : undefined;
  return { title: str(o.title, 120) || undefined, hook, concept, direction: str(o.direction, 1200) || undefined, beats: beats?.length ? beats : undefined, keepShots: o.keepShots === true };
}

/** The request to the model. Pure. */
export function improveTask(input: ImproveInput, how: ImproveKey, custom: string): string {
  const ask = how === "custom" ? `Do what the person asked: ${custom.trim().slice(0, 400)}` : IMPROVE_OPTIONS.find((o) => o.key === how)!.ask;
  return [
    "Improve this planned short video idea. Keep its topic and its business; change what the request asks, and nothing more.",
    `Request: ${ask}`,
    "",
    `Title: ${input.title ?? "(none)"}`,
    `Hook: ${input.hook}`,
    `Idea: ${input.concept}`,
    input.direction ? `Filming direction: ${input.direction}` : "",
    input.beats?.length ? `Shots:\n${input.beats.map((b, k) => `${k + 1}. ${b.label} (${b.from}-${b.to}s): show ${b.show}${b.say ? `; say "${b.say}"` : ""}`).join("\n")}` : "",
    "",
    input.beats?.length
      ? input.keepShots
        ? `Filming has started: return exactly ${input.beats.length} shots in the same order, with the same labels; change only what each shows and says.`
        : "Return the shots rewritten to fit, 3 to 8 of them, each with a start and end second."
      : "Return no shots.",
    "Write `why` as one plain sentence on what changed. Sentence case, no em dashes, no hashtags, no promises of views or results.",
  ].filter(Boolean).join("\n");
}

export const IMPROVE_SCHEMA = {
  type: "object", additionalProperties: false, required: ["title", "hook", "concept", "why", "beats"],
  properties: {
    title: { type: "string" }, hook: { type: "string" }, concept: { type: "string" }, why: { type: "string" },
    beats: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "from", "to", "show", "say"], properties: { label: { type: "string" }, from: { type: "number" }, to: { type: "number" }, show: { type: "string" }, say: { type: "string" } } } },
  },
} as const;

const noDash = (s: string) => s.replace(/\s*[—–]\s*/g, ", ");

/** The model's answer, checked: null when unusable. With keepShots, a different number of shots is refused. Pure. */
export function cleanProposal(raw: unknown, input: ImproveInput): ImproveProposal | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return null;
  const hook = noDash(str(o.hook, 300)), concept = noDash(str(o.concept, 1500));
  if (!hook || !concept) return null;
  let beats: ImproveProposal["beats"];
  if (input.beats?.length) {
    const got = Array.isArray(o.beats) ? o.beats : [];
    const clean = got.slice(0, 12).flatMap((b) => {
      const r = (b && typeof b === "object" ? b : null) as Record<string, unknown> | null;
      const from = Number(r?.from), to = Number(r?.to);
      if (!r || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) return [];
      return [{ label: noDash(str(r.label, 60)), from, to, show: noDash(str(r.show, 400)), ...(str(r.say, 400) ? { say: noDash(str(r.say, 400)) } : {}) }];
    });
    if (input.keepShots) {
      if (clean.length !== input.beats.length) return null;
      // Same shots: the label and timing stay the person's; only the words are new.
      beats = clean.map((b, k) => ({ ...b, label: input.beats![k].label, from: input.beats![k].from, to: input.beats![k].to }));
    } else beats = clean.length ? clean : undefined;
  }
  return { title: noDash(str(o.title, 120)) || input.title || "", hook, concept, why: noDash(str(o.why, 240)), ...(beats ? { beats } : {}) };
}

/**
 * The accepted proposal laid onto the stored shots: each shot keeps everything SOCIA or the person stored on it
 * (its footage takes, drawn frame, filmed mark) and takes the new words. With a new number of shots, the shots are
 * replaced; that is only offered before filming starts. Pure.
 */
export function mergeBeats(stored: PlanBeat[] | undefined, next: ImproveProposal["beats"]): PlanBeat[] | undefined {
  if (!next?.length) return stored;
  if (stored?.length === next.length) return stored.map((b, k) => ({ ...b, show: next[k].show, ...(next[k].say ? { say: next[k].say } : {}) }));
  return next.map((b) => ({ label: b.label, from: b.from, to: b.to, show: b.show, ...(b.say ? { say: b.say } : {}) }));
}
