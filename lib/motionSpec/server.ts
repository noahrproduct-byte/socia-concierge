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
import { bareCovers, heard, type WordsClip } from "@/lib/studioClips/keepWords";
import { stageBeats } from "@/lib/studioClips/coverStage";
import { MAX_BEATS, MAX_SCENES, ownGraphic, sceneSpans, type EdlScene } from "@/lib/studioClips/scenes";
import { timeline } from "@/lib/studioClips/timeline";
import type { Edl } from "@/lib/studioClips/types";
import { briefQuotedLines } from "@/lib/studioClips/briefIntent";
import { storedAskedOf } from "@/lib/studioClips/briefParts";
import type { Band } from "@/lib/studioClips/placement";
import { contextFor, EXECUTE_SYSTEM, executeMessage, EXPLORE_SYSTEM, exploreMessage, jsonOf, parseExecute, parseExplore, parsePick, PICK_SYSTEM, pickMessage, picked, specText, type ExploreInput, type Moment } from "./prompts";
import { validateSpec, type MotionSpec } from "./spec";
import { parseReview, REVIEW_SYSTEM, reviewMessage, type Verdict } from "./review";

/**
 * Whether SOCIA designs its own moments for this account. STUDIO_MOTION_SPEC "1": everyone. "accounts": only the owner
 * ids listed in STUDIO_MOTION_SPEC_ACCOUNTS (comma separated), the same pattern as STUDIO_RENDERED_REVIEW. Anything
 * else, unset included: no one. Every paid step checks it for the account it is paid for (Call.ownerId).
 */
export function motionSpecOn(ownerId?: string | null): boolean {
  const mode = process.env.STUDIO_MOTION_SPEC;
  if (mode === "1") return true;
  if (mode !== "accounts" || !ownerId) return false;
  return (process.env.STUDIO_MOTION_SPEC_ACCOUNTS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(ownerId);
}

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

/** A stretch over covered footage: it starts inside a cover and ends with it. */
const overCover = (at: number, end: number, covers: { at: number; end: number }[]) => covers.some((c) => at >= c.at - 0.05 && at < c.end && end <= c.end + 0.1);

/** A card the person asked for when the video was made: a motion effect (picked on the make screen), their own quoted
 *  words, or one whose words are mostly from their request, however the card lays them out ("3 days free" as the number 3
 *  over "days free"; "a checklist of plan, film, post"). A designed moment never takes its place. */
function askedFor(edl: Edl): (s: EdlScene) => boolean {
  const bare = (t: string | undefined) => (t ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const asked = edl.brief ? storedAskedOf(edl.brief) : null;
  const quoted = new Set(briefQuotedLines(asked).map(bare).filter(Boolean));
  const said = new Set(bare(asked ?? "").split(" "));
  return (s) => {
    if (s.kind === "effect") return true;
    const parts = [s.text, s.label, ...(s.items ?? []).map((i) => i.text)].map(bare).filter(Boolean);
    const words = parts.flatMap((t) => t.split(" ")).filter((w) => !SMALL.has(w));
    return parts.some((t) => quoted.has(t)) || (words.length > 0 && words.filter((w) => said.has(w)).length / words.length >= 0.7);
  };
}
const SMALL = new Set("a an the and or of to in on for with your my our is it this that".split(" "));

/**
 * The cut's scenes with its designed moments in place (Noah, 2026-12-14: "yes replace them"). Over covered footage a
 * designed moment replaces SOCIA's older cards it overlaps; designed moments from before are replaced by `motion`.
 * Then the never-empty guarantee from #608: covered stretches the replacement left bare get the stage (coverStage.ts
 * stageBeats); stretches already bare before stay for the automatic check, which fills them as before.
 * Only for a cut SOCIA made and the person has not touched (the motion route's condition), so every card is SOCIA's,
 * except what they asked for by name when it was made (theirs, below): that is never replaced.
 */
export function placeMotion(edl: Edl, motion: EdlScene[], clips: WordsClip[], opts: { replace?: boolean } = { replace: true }): EdlScene[] {
  const covers = coverSpans(edl);
  const fps = edl.fps;
  const base = (edl.scenes ?? []).filter((s) => !s.motion);
  const spans = sceneSpans({ ...edl, scenes: base }, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), fps);
  const at = new Map(spans.map((x) => [x.scene.id, { at: x.from / fps, end: (x.from + x.durationInFrames) / fps }]));
  // Only the design step replaces: a card over a moment at review time was put there since, so it stays.
  const theirs = askedFor(edl);
  const replacedBy = (m: EdlScene) => (!opts.replace || m.atSec == null ? [] : base.filter((s) => {
    const sp = at.get(s.id);
    return Boolean(sp && !theirs(s) && overCover(sp.at, sp.end, covers) && m.atSec! < sp.end && sp.at < m.atSec! + m.dur);
  }));
  // Within the cut's limits (sanitizeScenes keeps the first MAX_SCENES cards and MAX_BEATS beats, so anything past
  // them would be lost on the next save). Greedy, in time order: a moment is taken only if the cut, with the cards it
  // replaces gone and it added, is still within both; otherwise it is left out and replaces nothing. Nothing taken out
  // ever comes back, so the counts only ever hold.
  let kept = base;
  const admitted: EdlScene[] = [];
  const count = (list: EdlScene[]) => ({ cards: list.filter(ownGraphic).length, beats: list.filter((s) => s.beat).length });
  for (const m of [...motion].sort((a, b) => (a.atSec ?? 0) - (b.atSec ?? 0))) {
    const gone = new Set(replacedBy(m).map((s) => s.id));
    const trial = [...kept.filter((s) => !gone.has(s.id)), ...admitted, m];
    const n = count(trial);
    if (n.cards > MAX_SCENES || n.beats > MAX_BEATS) continue;
    kept = kept.filter((s) => !gone.has(s.id));
    admitted.push(m);
  }
  const placed = [...kept, ...admitted];
  const have = new Set(placed.map((s) => s.id));
  // Only what this placement left bare: a stretch bare before it stays the automatic check's (#608), as it always was.
  // "Before" is the cut as it stands, designed moments and all: a moment the review removes opens its stretch too.
  const before = bareCovers(edl, clips);
  const opened = bareCovers({ ...edl, scenes: placed }, clips).flatMap((g) => minus(g, before));
  const beats = stageBeats(heard(edl, clips), opened, edl.spellings ?? [])
    .slice(0, Math.max(0, MAX_BEATS - placed.filter((s) => s.beat).length))
    .map((b) => { let n = 1; while (have.has(`beat-${n}`)) n++; have.add(`beat-${n}`); return { ...b, id: `beat-${n}` }; });
  return [...placed, ...beats];
}

/** The parts of `g` outside every stretch in `cut` (each part longer than a cover gap is worth filling). */
function minus(g: { at: number; end: number }, cut: { at: number; end: number }[]): { at: number; end: number }[] {
  let parts = [g];
  for (const c of cut) parts = parts.flatMap((p) => (c.end <= p.at || c.at >= p.end ? [p] : [{ at: p.at, end: c.at }, { at: c.end, end: p.end }].filter((q) => q.end - q.at > 0.8)));
  return parts;
}

/** What explore is given, from the cut itself. */
export function exploreInput(edl: Edl, clips: WordsClip[], extra: { asked?: string; heads?: ExploreInput["heads"]; look?: ExploreInput["look"]; craft?: ExploreInput["craft"] } = {}): ExploreInput {
  const tl = timeline(edl);
  const words = heard(edl, clips);
  const spans = sceneSpans(edl, Object.fromEntries(clips.map((c) => [c.id, c.words ?? null])), edl.fps);
  const covers = coverSpans(edl);
  const theirs = askedFor(edl);
  const open = (x: (typeof spans)[number]) => !theirs(x.scene) && overCover(x.from / edl.fps, (x.from + x.durationInFrames) / edl.fps, covers);
  return {
    asked: extra.asked ?? "",
    words,
    shots: tl.segments.map((s, i) => ({ at: s.startSec, end: s.startSec + s.durationFrames / edl.fps, purpose: edl.segments[i]?.purpose, note: edl.segments[i]?.note })),
    covered: covers.map((c) => ({ at: c.at, end: c.end })),
    heads: extra.heads,
    // SOCIA's older cards over covered footage don't count: designed moments replace them there (placeMotion).
    replaceable: spans.filter((x) => !x.scene.motion && open(x)).map((x) => ({ at: x.from / edl.fps, end: (x.from + x.durationInFrames) / edl.fps, what: `${x.scene.kind}${x.scene.text ? ` "${x.scene.text}"` : ""}` })),
    existing: spans.filter((x) => !x.scene.motion && !open(x)).map((x) => ({ at: x.from / edl.fps, end: (x.from + x.durationInFrames) / edl.fps, what: `${x.scene.kind}${x.scene.text ? ` "${x.scene.text}"` : ""}` }))
      // Footage laid over the talking is the picture there: nothing is designed over it (with the craft guide on).
      .concat((extra.craft ? edl.broll ?? [] : []).map((b) => ({ at: b.at, end: b.at + b.out - b.in, what: "other footage, shown over the person talking" }))),
    look: extra.look ?? { name: edl.theme?.id ?? "the cut's own", accent: edl.style?.accent ?? "#ffffff", font: edl.style?.font ?? "the cut's own" },
    spellings: edl.spellings ?? [],
    durationSec: tl.durationSec,
    ...(extra.craft ? { craft: extra.craft } : {}),
  };
}

/** Explore: the moments and their concepts. One model call. */
export async function explore(x: ExploreInput, call: Call): Promise<Moment[]> {
  if (!motionSpecOn(call.ownerId)) return [];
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
  if (!concept || !motionSpecOn(call.ownerId)) return { moment: m, spec: null, text: "", errors: concept ? ["off"] : [], tries: 0 };
  const covered = x.covered.some((c) => m.at >= c.at - 0.05 && m.end <= c.end + 0.05);
  // Where the head was not measured, the band the prompt keeps designs out of (the middle of the frame) is checked as
  // the face: on camera nothing is let through unchecked.
  const measured = covered ? null : x.heads?.find((h) => m.at < h.end && h.at < m.end)?.head ?? null;
  const head: Band | null = covered ? null : measured ?? UNMEASURED_HEAD;
  const input = { concept: concept.idea, why: m.why, at: m.at, end: m.end, words: x.words.filter((w) => w.at >= m.at - 0.1 && w.at < m.end), covered, head, headAssumed: !covered && !measured, look: x.look, spellings: x.spellings, ...(x.craft ? { craft: x.craft.draw } : {}) };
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
    return [{ id: `motion-${i + 1}`, kind: "line" as const, key: "", atSec: d.moment.at, dur: spec.dur, text: d.text, motion: { ...spec, ...(d.moment.why ? { why: d.moment.why } : {}) }, ...(beat ? { beat: true as const } : {}) }];
  });
}

/** A frame of the composition the editor drew for the review (sampleComposition), JPEG base64. */
export type MotionFrame = { t: number; why: string; data: string; seq?: string };

/** Review: the designed moments seen in frames of the finished composition, one model call. Off with the switch. */
export async function reviewMoments(scenes: EdlScene[], frames: MotionFrame[], why: Record<string, string>, call: Call, craft?: string): Promise<Verdict[]> {
  const ids = scenes.filter((s) => s.motion).map((s) => s.id);
  if (!motionSpecOn(call.ownerId) || !ids.length || !frames.length) return [];
  const content: Content = [
    { type: "text", text: `${craft ? `${craft}\n\n` : ""}${reviewMessage(scenes, why)}` },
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
  if (!motionSpecOn(call.ownerId) || !scene.motion || scene.atSec == null) return null;
  const at = scene.atSec, end = Math.round((at + scene.dur) * 100) / 100;
  const covered = Boolean(scene.beat);
  const measured = covered ? null : x.heads?.find((h) => at < h.end && h.at < end)?.head ?? null;
  const head: Band | null = covered ? null : measured ?? UNMEASURED_HEAD;
  const input = { concept: "the same moment, revised", why: scene.motion.why ?? "", at, end, words: x.words.filter((w) => w.at >= at - 0.1 && w.at < end), covered, head, headAssumed: !covered && !measured, look: x.look, spellings: x.spellings, ...(x.craft ? { craft: x.craft.draw } : {}) };
  const got = parseExecute(await ask("motion_execute", EXECUTE_SYSTEM, executeMessage(input, undefined, { spec: scene.motion, note }), call));
  if (!got) return null;
  const v = validateSpec(got.spec, contextFor(input));
  const text = v.ok ? specText(v.spec) : "";
  return v.ok && text ? { ...scene, motion: { ...v.spec, ...(scene.motion.why ? { why: scene.motion.why } : {}) }, dur: v.spec.dur, text } : null;
}
