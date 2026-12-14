// The motion spec's model calls (prompts.ts says what they are told): explore once per cut, then execute once per picked
// concept, each spec through validateSpec, with one retry that is told why it was rejected. What comes out is line
// scenes carrying their spec (scenes.ts EdlScene.motion), which the player draws with MotionLayer.
//
// Switched by STUDIO_MOTION_SPEC, read at the moment of use: exactly "1" is on, anything else (unset in production)
// is off and nothing here calls a model. Every call is a paid Opus call: run only with Noah's approval (budget A).
// Server only.
import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage } from "@/lib/aiUsage";
import { coverSpans } from "@/lib/studioClips/oneClip";
import { heard, type WordsClip } from "@/lib/studioClips/keepWords";
import { sceneSpans, type EdlScene } from "@/lib/studioClips/scenes";
import { timeline } from "@/lib/studioClips/timeline";
import type { Edl } from "@/lib/studioClips/types";
import type { Band } from "@/lib/studioClips/placement";
import { contextFor, EXECUTE_SYSTEM, executeMessage, EXPLORE_SYSTEM, exploreMessage, fallbackText, jsonOf, parseExecute, parseExplore, picked, type ExploreInput, type Moment } from "./prompts";
import { validateSpec, type MotionSpec } from "./spec";

export const motionSpecOn = (): boolean => process.env.STUDIO_MOTION_SPEC === "1";

/** Who the call is for (its usage row), and for the evaluation runner, `quiet`: no usage row (it keeps its own ledger). */
export type Call = { ownerId: string | null; quiet?: boolean; onUsage?: (task: "motion_explore" | "motion_execute", res: unknown) => void };

async function ask(task: "motion_explore" | "motion_execute", system: string, message: string, call: Call): Promise<unknown> {
  const model = modelFor(task);
  const params = { model, max_tokens: TASKS[task].maxTokens, system: cachedSystem(system), messages: [{ role: "user", content: message }], output_config: { ...effortFor(model, TASKS[task].effort ?? undefined) } };
  // output_config (the effort setting) is ahead of the SDK's types, as in renderedReview.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  if (!call.quiet) recordAiUsage(call.ownerId, task, res, { task });
  call.onUsage?.(task, res);
  if (res.stop_reason === "refusal") return null;
  const block = res.content.find((b) => b.type === "text");
  return jsonOf(block && "text" in block ? block.text : "");
}

/** What explore is given, from the cut itself. */
export function exploreInput(edl: Edl, clips: WordsClip[], extra: { asked?: string; heads?: ExploreInput["heads"]; look?: ExploreInput["look"] } = {}): ExploreInput {
  const tl = timeline(edl);
  const words = heard(edl, clips);
  const spans = sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), edl.fps);
  return {
    asked: extra.asked ?? "",
    words,
    shots: tl.segments.map((s, i) => ({ at: s.startSec, end: s.startSec + s.durationFrames / edl.fps, purpose: edl.segments[i]?.purpose, note: edl.segments[i]?.note })),
    covered: coverSpans(edl).map((c) => ({ at: c.at, end: c.end })),
    heads: extra.heads,
    existing: spans.filter((x) => !x.scene.motion).map((x) => ({ at: x.from / edl.fps, end: (x.from + x.durationInFrames) / edl.fps, what: `${x.scene.kind}${x.scene.text ? ` "${x.scene.text}"` : ""}` })),
    look: extra.look ?? { name: edl.theme?.id ?? "the cut's own", accent: edl.style?.accent ?? "#ffffff", font: edl.style?.font ?? "the cut's own" },
    spellings: edl.spellings ?? [],
    durationSec: tl.durationSec,
  };
}

/** Explore: the moments and their concepts. One model call. */
export async function explore(x: ExploreInput, call: Call): Promise<Moment[]> {
  if (!motionSpecOn()) return [];
  return parseExplore(await ask("motion_explore", EXPLORE_SYSTEM, exploreMessage(x), call), x);
}

export type Executed = { moment: Moment; spec: MotionSpec | null; text: string; errors: string[]; tries: number; covered?: boolean };

/** Execute: one picked concept as a valid spec, or null with why. At most two model calls. */
export async function execute(m: Moment, x: ExploreInput, call: Call): Promise<Executed> {
  const concept = picked(m);
  if (!concept || !motionSpecOn()) return { moment: m, spec: null, text: "", errors: concept ? ["off"] : [], tries: 0 };
  const covered = x.covered.some((c) => m.at >= c.at - 0.05 && m.end <= c.end + 0.05);
  const head: Band | null = x.heads?.find((h) => m.at < h.end && h.at < m.end)?.head ?? null;
  const input = { concept: concept.idea, why: m.why, at: m.at, end: m.end, words: x.words.filter((w) => w.at >= m.at - 0.1 && w.at < m.end), covered, head, look: x.look, spellings: x.spellings };
  let errors: string[] = [];
  for (let tries = 1; tries <= 2; tries++) {
    const got = parseExecute(await ask("motion_execute", EXECUTE_SYSTEM, executeMessage(input, tries > 1 ? errors : undefined), call));
    if (!got) { errors = ["no spec in the answer"]; continue; }
    const v = validateSpec(got.spec, contextFor(input));
    if (v.ok) return { moment: m, spec: v.spec, text: fallbackText(v.spec, got.text), errors: [], tries, covered };
    errors = v.errors;
  }
  return { moment: m, spec: null, text: "", errors, tries: 2, covered };
}

/** The scenes a set of executed moments becomes: a line carrying its spec, placed by time; over covered footage, a beat (not counted against MAX_SCENES). */
export function motionScenes(done: Executed[]): EdlScene[] {
  return done.flatMap((d, i) => {
    const spec = d.spec;
    if (!spec || !d.text) return [];
    // Over covered footage exactly when execute was told so (the spec runs no longer than its moment).
    const beat = Boolean(d.covered);
    return [{ id: `motion-${i + 1}`, kind: "line" as const, key: "", atSec: d.moment.at, dur: spec.dur, text: d.text, motion: spec, ...(beat ? { beat: true as const } : {}) }];
  });
}
