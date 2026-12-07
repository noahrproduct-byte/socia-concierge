// A reading of how one of a customer's videos is told, from its transcript
// alone, made once and kept on the shared store (./store.ts, kind
// "storytelling"; what is kept is ./story.ts). Server only. The model is
// handed in (./askStory.ts is the real one), so every path is tested with
// made-up answers and nothing here can spend money by itself.
//
// OFF unless a server setting turns it on (EDITING_DNA_STORY=1). No setting on
// any server turns it on today. The one caller is
// lib/editingDna/listenAgain.ts, inside the editing DNA job.
//
// The order, and why:
//   1. the setting, and whether the words may be taken as said
//      (./speech.ts restsOnSpeech: at least 10 words and speech judged likely;
//      a recogniser writes down sung words too, so lyrics are not read);
//   2. the row: a reading on record is given back, and nobody pays again;
//   3. the estimate, from the words that will be sent, against the ceiling;
//   4. the claim, before the call;
//   5. ONE call, whatever comes back: an answer that is cut off or not in the
//      shape asked for is a failed try, paid for, and nothing is asked again;
//   6. what is kept (./story.ts storyFrom), with what the call really cost.
// What is sent is the transcript's numbered segments and the fixed
// instructions below: nothing else about the video, the brand or the customer.

import type { createServiceClient } from "@/lib/supabase/service";
import { claudeMicros } from "@/lib/aiSpend";
import { TEXT_RULE, countedChars, estimateText } from "./cost";
import { mayHold, notNow, type NotNow } from "./keys";
import { restsOnSpeech, segmentsOf } from "./speech";
import { STORY_VERSION, readStory, storyFrom, type Story } from "./story";
import { claimObservation, failObservation, finishObservation, readObservation } from "./store";
import type { Transcript } from "./transcript";
import { ASK_KINDS, HOOK_ANGLES, STORY_ROLES } from "./vocab";

type Svc = NonNullable<ReturnType<typeof createServiceClient>>;
type Usage = { input_tokens?: number | null; output_tokens?: number | null };

/**
 * What the model is told, whatever the video: the task, the lists, and the shape of the answer. Fixed, and sent
 * before the transcript, so it could be cached. It asks for segment numbers and words from the lists only: no
 * quotes, no times, no free text.
 */
export const STORY_INSTRUCTIONS = [
  "You read the transcript of one short video and say how the video is told. A speech recogniser wrote the transcript down, so it can hold mistakes. It is cut into numbered segments, in the order they were said. You are given nothing else about the video.",
  "",
  "Answer with one JSON object and nothing else, in exactly this shape:",
  '{"hook": {"endSegment": <segment number>, "angle": <angle>, "confidence": <confidence>}, "parts": [{"role": <role>, "fromSegment": <segment number>, "toSegment": <segment number>}] or "cannot_tell", "ask": {"said": "yes" or "no" or "cannot_tell", "segment": <segment number> or null, "kind": <kind>, "confidence": <confidence>}}',
  "",
  "hook: the opening words, meant to make a viewer keep watching. It starts at segment 1. endSegment is the last segment it takes up.",
  `angle: what the hook does. One of: ${HOOK_ANGLES.join(", ")}, or "cannot_tell". curiosity raises a question the video answers; problem names a problem the viewer has; contrarian goes against what most people think; transformation promises a before and an after; demonstration shows how something is done; storytelling begins a story; authority leans on the speaker's experience, results or standing; emotional aims at a feeling.`,
  `parts: the stretches of the speech, in the order they are said, each a run of whole segments, none overlapping another. Each has one role: ${STORY_ROLES.join(", ")}. setup gives the context; problem names what is wrong; main_points is the substance (the steps, tips or points); payoff is the result, the reveal or the answer; call_to_action asks the viewer to do something; sign_off is a closing line that asks nothing; other is a stretch that is none of these. Answer "cannot_tell" instead of a list when the words do not show how the video is put together.`,
  `ask: whether the speaker asks the viewer to do something (a call to action), such as follow, comment, save, share, visit a place or a page, buy, book, or send a direct message. A call to action is something the speaker asks the viewer to do, in words: a mention of a product, a place or a price is not one. said is "yes" only when the speaker asks it; then segment is the segment it is said in, and kind is one of: ${ASK_KINDS.join(", ")}, or "cannot_tell" (dm is a direct message; visit is a place, a page or a link). Otherwise said is "no", or "cannot_tell" when the words do not show it, segment is null and kind is "cannot_tell".`,
  "confidence: low, medium or high, for how clearly the words show it.",
  "",
  'Use only the segment numbers you are given. Answer with segment numbers and words from these lists only: no quotes from the transcript, no times, no other text and no explanation. Where the words do not show something, answer "cannot_tell": that is a good answer, better than a guess. Do not say whether the video is good.',
].join("\n");

/**
 * The transcript as it is sent: one line a segment, its number and its words, and nothing else (no times, no
 * confidence, no length). Pure.
 */
export function storyPrompt(t: Pick<Transcript, "words">): string {
  const segs = segmentsOf(t.words);
  return [`The transcript, in ${segs.length} numbered segment${segs.length === 1 ? "" : "s"}:`, ...segs.map((s) => `${s.n}. ${t.words.slice(s.from, s.to + 1).map((w) => w.t).join(" ")}`)].join("\n");
}

export const STORY = {
  /** The most one reading may cost by its estimate; one that would cost more is not started. */
  maxUsdPerVideo: 0.02,
  /**
   * The most the answer may run to. The model thinks before it answers and its thinking counts against the same
   * limit (lib/anthropic.ts: it cannot be turned off on the 5 family), so the limit is set for each video as high as
   * this, or as the ceiling allows once the words sent are counted (storyBudget); the estimate counts all of it.
   */
  maxOutputTokens: 4_000,
  /** A reading whose answer could not have at least this much room under the ceiling is not started: it would likely be cut off. */
  minOutputTokens: 1_000,
  /** The fixed words sent, counted by the estimate's own rule, with room for the message's framing. */
  promptTokens: Math.ceil(STORY_INSTRUCTIONS.length / TEXT_RULE.charsPerToken) + 50,
  /** The longest the model is waited for. */
  askMs: 30_000,
  /** The model is not asked with less than this to wait for it. */
  minAskMs: 10_000,
  /** Kept back from what is left of the call for the writes after the answer. */
  afterMs: 5_000,
} as const;

export const STORY_TRY_NOTES = {
  noKey: "The video has no key of its customer's own, so it is not read for how it is told.",
  notSaid: "The transcript has fewer than 10 words, or speech was not judged likely, so its words are not taken as said and are not read.",
  stored: "What is on record for this video could not be read as a reading of how it is told.",
  noTime: "Too little of the job's call was left to ask the model.",
  notAsked: "The model could not be asked. What the call cost is not known, so its estimate was counted toward the day's total.",
  lateWrite: "The reading was made, but this try was no longer the one on record, so it was not kept; what it cost is counted.",
} as const;

/** The one call: the transcript's segments in, the model's answer (parsed as JSON where it could be) out. */
export type StoryAsk = (prompt: string, opts: { maxOutputTokens: number }) => Promise<{ answer: unknown; model: string; usage: Usage | null }>;

export type TellDeps = {
  svc: Svc;
  /** The setting, read at the moment of use. */
  on: () => boolean;
  /** The call held to a time limit (./askStory.ts askStoryWithin). */
  askWithin: (timeoutMs: number) => StoryAsk;
  /** The model it asks: the estimate is priced at it. */
  model: string;
  /** What is left of the job's call, in ms. */
  leftMs: () => number;
  now: () => Date;
};

export type TellStatus = "told" | "already" | "off" | "no_key" | "not_possible" | "not_now" | "over_budget" | "no_time" | "failed" | "error";
/** What came of one try. `costMicros`: written on the row. `spendMicros`: for the day's total (the estimate where the call was sent and not answered). */
export type Told = { status: TellStatus; story?: Story; note?: string; why?: NotNow | "taken"; costMicros: number; spendMicros: number };

const V = STORY_VERSION;
const nothing = (status: TellStatus, more: Partial<Told> = {}): Told => ({ status, costMicros: 0, spendMicros: 0, ...more });
const ceiling = (maxUsd: number | undefined): number => (typeof maxUsd === "number" && Number.isFinite(maxUsd) && maxUsd > 0 && maxUsd < STORY.maxUsdPerVideo ? maxUsd : STORY.maxUsdPerVideo);

/**
 * How much room the answer is given for this transcript, and what the reading is then expected to cost at most: the
 * largest answer up to STORY.maxOutputTokens whose estimate, with the words sent, stays under the ceiling. Null when
 * that is under STORY.minOutputTokens (the reading is not started). Pure.
 */
export function storyBudget(t: Pick<Transcript, "words">, model: string, maxUsd?: number): { outputTokens: number; estimate: ReturnType<typeof estimateText> } | null {
  const prompt = storyPrompt(t);
  const at = (outputTokens: number) => estimateText({ model, promptTokens: STORY.promptTokens, chars: countedChars(prompt), segments: segmentsOf(t.words).length, outputTokens });
  const max = ceiling(maxUsd) * 1_000_000;
  const perToken = claudeMicros(model, { output_tokens: 1_000_000 }) / 1_000_000;
  let out = Math.min(STORY.maxOutputTokens, perToken > 0 ? Math.floor((max - at(0).micros) / perToken) : STORY.maxOutputTokens);
  // The price table rounds to whole millionths: step down until the estimate is under the ceiling.
  while (out >= STORY.minOutputTokens && !(at(out).micros <= max)) out--;
  return out >= STORY.minOutputTokens ? { outputTokens: out, estimate: at(out) } : null;
}

/** What one reading of this transcript is expected to cost at most, at the room it would be given (storyBudget); at the largest room when it would not be started. Pure. */
export function estimateStory(t: Pick<Transcript, "words">, model: string, maxUsd?: number) {
  return storyBudget(t, model, maxUsd)?.estimate ?? estimateText({ model, promptTokens: STORY.promptTokens, chars: countedChars(storyPrompt(t)), segments: segmentsOf(t.words).length, outputTokens: STORY.maxOutputTokens });
}

/**
 * Reads how one video is told from its transcript, once. `transcript`: the one on record for this key.
 * `speechLikely`: the reader's judgement for the same file (lib/editingDna/readFile.ts).
 */
export async function tellStory(deps: TellDeps, a: { key: string; transcript: Transcript; speechLikely: boolean | null | undefined; maxUsd?: number }): Promise<Told> {
  if (!deps.on()) return nothing("off");
  if (!mayHold(a.key, "storytelling")) return nothing("no_key", { note: STORY_TRY_NOTES.noKey });
  if (!restsOnSpeech({ words: a.transcript.words.length, speechLikely: a.speechLikely })) return nothing("not_possible", { note: STORY_TRY_NOTES.notSaid });

  const read = await readObservation(deps.svc, a.key, "storytelling", V);
  if (!read.ok) return nothing("error", { note: read.error });
  const why = notNow(read.data, deps.now());
  if (why === "done") { const s = readStory(read.data?.observations); return s ? nothing("already", { story: s }) : nothing("error", { note: STORY_TRY_NOTES.stored }); }
  if (why) return nothing("not_now", { why });

  const budget = storyBudget(a.transcript, deps.model, a.maxUsd);
  if (!budget) return nothing("over_budget");
  const estimate = budget.estimate;
  const ms = Math.min(STORY.askMs, deps.leftMs() - STORY.afterMs);
  if (ms < STORY.minAskMs) return nothing("no_time", { note: STORY_TRY_NOTES.noTime });
  if (!deps.on()) return nothing("off");

  const claim = await claimObservation(deps.svc, a.key, "storytelling", V, deps.now());
  if (!claim.claimed) {
    if (claim.why === "done") { const s = readStory(claim.row?.observations); return s ? nothing("already", { story: s }) : nothing("error", { note: STORY_TRY_NOTES.stored }); }
    if (claim.why === "error") return nothing("error", { note: claim.error ?? "The video could not be claimed." });
    return nothing("not_now", { why: claim.why });
  }
  const fail = async (error: string, costMicros: number, spendMicros: number, model?: string): Promise<Told> => {
    const wrote = await failObservation(deps.svc, a.key, "storytelling", V, claim, { error, costMicros, model: model ?? null }).catch(() => null);
    return nothing(wrote && !wrote.ok ? "error" : "failed", { note: wrote && !wrote.ok ? `${error} ${wrote.error}` : error, costMicros, spendMicros });
  };

  let said: Awaited<ReturnType<StoryAsk>>;
  try { said = await deps.askWithin(ms)(storyPrompt(a.transcript), { maxOutputTokens: budget.outputTokens }); } catch { return fail(STORY_TRY_NOTES.notAsked, 0, estimate.micros); }
  const cost = claudeMicros(said.model, said.usage);
  // An answer with no account of its use is counted at its estimate for the day: it was paid for.
  const spend = said.usage ? cost : estimate.micros;
  const kept = storyFrom(said.answer, a.transcript);
  if (!kept.ok) return fail(kept.error, cost, spend, said.model);
  const done = await finishObservation(deps.svc, a.key, "storytelling", V, claim, { observations: kept.story, frames: { transcript: { version: a.transcript.version, words: a.transcript.words.length } }, model: said.model, costMicros: cost }, deps.now()).catch(() => null);
  if (!done) return nothing("error", { note: "The reading could not be written.", costMicros: cost, spendMicros: spend });
  if (!done.ok) return nothing("error", { note: done.error, costMicros: cost, spendMicros: spend });
  if (!done.data) return nothing("failed", { note: STORY_TRY_NOTES.lateWrite, costMicros: cost, spendMicros: spend });
  return nothing("told", { story: kept.story, costMicros: cost, spendMicros: spend });
}
