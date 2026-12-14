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
import { contextFor, EXECUTE_SYSTEM, executeMessage, EXPLORE_SYSTEM, exploreMessage, jsonOf, parseExecute, parseExplore, parsePick, PICK_SYSTEM, pickMessage, picked, specText, type ExploreInput, type Moment } from "./prompts";
import { validateSpec, type MotionSpec } from "./spec";
import { parseReview, REVIEW_SYSTEM, reviewMessage, type Verdict } from "./review";

export const motionSpecOn = (): boolean => process.env.STUDIO_MOTION_SPEC === "1";

/** The face band assumed on camera when the head was not measured (prompts.ts says: designs to y 0.1 to 0.3 or 0.66 to 0.8). */
export const UNMEASURED_HEAD: Band = { top: 0.3, bottom: 0.66 };

/** Who the call is for (its usage row), and for the evaluation runner, `quiet`: no usage row (it keeps its own ledger). */
export type Call = { ownerId: string | null; quiet?: boolean; onUsage?: (task: Task, res: unknown) => void };

export type Task = "motion_explore" | "motion_pick" | "motion_execute" | "motion_review";
type Content = string | ({ type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: "image/jpeg"; data: string } })[];

async function ask(task: Task, system: string, message: Content, call: Call): Promise<unknown> {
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
  const moments = parseExplore(await ask("motion_explore", EXPLORE_SYSTEM, exploreMessage(x), call), x);
  if (!moments.length) return [];
  // The blind pick: a second call scores the concepts shuffled and relabelled; code picks (prompts.ts parsePick).
  const { message, labels } = pickMessage(moments, x);
  return parsePick(await ask("motion_pick", PICK_SYSTEM, message, call), moments, labels, x.covered);
}

export type Executed = { moment: Moment; spec: MotionSpec | null; text: string; errors: string[]; tries: number; covered?: boolean };

/** Execute: one picked concept as a valid spec, or null with why. At most two model calls. */
export async function execute(m: Moment, x: ExploreInput, call: Call): Promise<Executed> {
  const concept = picked(m);
  if (!concept || !motionSpecOn()) return { moment: m, spec: null, text: "", errors: concept ? ["off"] : [], tries: 0 };
  const covered = x.covered.some((c) => m.at >= c.at - 0.05 && m.end <= c.end + 0.05);
  // Where the head was not measured, the band the prompt keeps designs out of (the middle of the frame) is checked as
  // the face: on camera nothing is let through unchecked.
  const head: Band | null = covered ? null : x.heads?.find((h) => m.at < h.end && h.at < m.end)?.head ?? UNMEASURED_HEAD;
  const input = { concept: concept.idea, why: m.why, at: m.at, end: m.end, words: x.words.filter((w) => w.at >= m.at - 0.1 && w.at < m.end), covered, head, look: x.look, spellings: x.spellings };
  let errors: string[] = [];
  for (let tries = 1; tries <= 2; tries++) {
    const got = parseExecute(await ask("motion_execute", EXECUTE_SYSTEM, executeMessage(input, tries > 1 ? errors : undefined), call));
    if (!got) { errors = ["no spec in the answer"]; continue; }
    const v = validateSpec(got.spec, contextFor(input));
    if (v.ok) return { moment: m, spec: v.spec, text: specText(v.spec), errors: [], tries, covered };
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

/** A frame of the composition the editor drew for the review (sampleComposition), JPEG base64. */
export type MotionFrame = { t: number; why: string; data: string; seq?: string };

/** Review: the designed moments seen in frames of the finished composition, one model call. Off with the switch. */
export async function reviewMoments(scenes: EdlScene[], frames: MotionFrame[], why: Record<string, string>, call: Call): Promise<Verdict[]> {
  const ids = scenes.filter((s) => s.motion).map((s) => s.id);
  if (!motionSpecOn() || !ids.length || !frames.length) return [];
  const content: Content = [
    { type: "text", text: reviewMessage(scenes, why) },
    { type: "text", text: `${frames.length} frames drawn from the composition follow.` },
    ...frames.flatMap((f) => [
      { type: "text" as const, text: `Frame at ${f.t.toFixed(2)} s: ${f.why}` },
      { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: f.data } },
    ]),
  ];
  return parseReview(await ask("motion_review", REVIEW_SYSTEM, content, call), ids);
}

/**
 * The one revision a reviewed moment gets: one execute call told the spec and what the review saw. The validator still
 * decides: a revision it rejects leaves the moment as it was (null).
 */
export async function revise(scene: EdlScene, note: string, x: ExploreInput, call: Call): Promise<EdlScene | null> {
  if (!motionSpecOn() || !scene.motion || scene.atSec == null) return null;
  const at = scene.atSec, end = Math.round((at + scene.dur) * 100) / 100;
  const covered = Boolean(scene.beat);
  const head: Band | null = covered ? null : x.heads?.find((h) => at < h.end && h.at < end)?.head ?? UNMEASURED_HEAD;
  const input = { concept: "the same moment, revised", why: "", at, end, words: x.words.filter((w) => w.at >= at - 0.1 && w.at < end), covered, head, look: x.look, spellings: x.spellings };
  const got = parseExecute(await ask("motion_execute", EXECUTE_SYSTEM, executeMessage(input, undefined, { spec: scene.motion, note }), call));
  if (!got) return null;
  const v = validateSpec(got.spec, contextFor(input));
  const text = v.ok ? specText(v.spec) : "";
  return v.ok && text ? { ...scene, motion: v.spec, dur: v.spec.dur, text } : null;
}
