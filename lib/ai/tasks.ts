// Every Claude task SOCIA runs, in one place: which model it runs on, how hard the model thinks (effort), the
// most it may write (max_tokens), whether it runs without anyone waiting (a batch candidate) and which cheaper
// setting is worth testing next (documentation only, never applied here). Cost efficiency slice B1; the table
// for people is docs/ai/task-registry.md.
//
// The values are the ones each call used before the registry existed: moving a call onto its task changes
// nothing it sends. lib/ai/tasks.test.ts pins every value, so a change has to be made on purpose, one task at a
// time, with evidence.
//
// Which model a task runs on, first match wins:
//   1. SOCIA_MODEL_OVERRIDES, one JSON object of task id to model ({"caption":"claude-haiku-5-5"}), so a
//      benchmark or a rollback is one setting, not new code;
//   2. the task's own variable (ANTHROPIC_MODEL_CAPTION and the others listed below);
//   3. its base: ANTHROPIC_MODEL (default claude-opus-5-5) or ANTHROPIC_MODEL_FAST (default claude-sonnet-5-5).
//
// Pure: no SDK import, so tests and the pages that list tasks can read it. Calls still go through lib/anthropic.ts.

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type Tier = "light" | "standard" | "advanced";
/** The model a task falls back to: SOCIA's main model or its fast one. */
export type Base = "main" | "fast";

export const DEFAULT_MAIN_MODEL = "claude-opus-5-5";
export const DEFAULT_FAST_MODEL = "claude-sonnet-5-5";

export type TaskSpec = {
  /**
   * light = formatting, sorting, extraction, hashtags; standard = captions, hooks, ideas, Ask, replies,
   * adaptation; advanced = strategy, competitive intelligence, editing decisions, planning.
   */
  tier: Tier;
  base: Base;
  /** The variable that moves this task alone to another model. Two tasks may share one (they did before). */
  env: string;
  /** output_config.effort, or null when the call sends none (the model's own default). */
  effort: Effort | null;
  /** The answer's limit. Variants are named limits the same call uses in another case. */
  maxTokens: number;
  variants?: Record<string, number>;
  /** "yes": always runs with nobody waiting (a batch candidate); "sometimes": from a job and from a click. */
  background: "no" | "sometimes" | "yes";
  /** The cheaper setting worth benchmarking before any change. Documentation only: nothing reads it. */
  candidate: string;
  /** Where the call is made: the first word is the file, which lib/ai/tasks.wiring.test.ts reads. */
  where: string;
  /**
   * "model only": the call takes its model from the registry (modelFor) but keeps its own effort and max_tokens
   * in its file, which can't be changed here; effort and maxTokens then describe that file, they don't drive it.
   */
  wired?: "model only";
};

export const TASKS = {
  // ---------------------------------------------------------------- Ask SOCIA
  ask: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_ASK", effort: "medium", maxTokens: 16000, background: "no", where: "app/api/ask/route.ts (answer and repair)", candidate: "effort low on answers with no draft" },
  manager: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_ASK", effort: "medium", maxTokens: 6000, background: "no", where: "app/api/manager/ask/route.ts (SOCIA Manager conversation, streamed)", candidate: "effort low" },
  // New with the welcome (2027-01-01), not a change: the Manager's first note, once per brand, from the saved brand data.
  manager_note: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_ASK", effort: "low", maxTokens: 1200, background: "sometimes", where: "lib/manager/firstNoteLoad.ts (the Manager's first note, at the welcome)", candidate: "claude-haiku-5-5" },
  ask_intent: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_ASK", effort: "low", maxTokens: 400, background: "no", where: "lib/research/readIntent.ts", candidate: "claude-haiku-5-5, effort low" },

  // ---------------------------------------------------------------- Writing
  caption: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_CAPTION", effort: "high", maxTokens: 3000, background: "no", where: "app/api/publishing/caption/route.ts (answer and repair)", candidate: "effort medium" },
  improve: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_IMPROVE", effort: "high", maxTokens: 2500, background: "no", where: "app/api/studio/improve/route.ts", candidate: "effort medium" },
  voiceover_improve: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_IMPROVE", effort: "high", maxTokens: 1500, background: "no", where: "lib/voiceover/improve.ts", candidate: "effort medium" },
  voiceover_script: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_VOICEOVER_SCRIPT", effort: "high", maxTokens: 900, background: "no", where: "lib/voiceover/server.ts", candidate: "effort medium" },
  comment_reply: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_COMMENT_REPLY", effort: "low", maxTokens: 1024, background: "sometimes", where: "lib/commentDrafts.ts", candidate: "claude-haiku-5-5, effort low; batch for the 30-minute job" },
  content_guide: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_CONTENT_GUIDE", effort: "medium", maxTokens: 4000, background: "no", where: "lib/studioGuideLoad.ts", candidate: "effort low" },
  brief_enhance: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_BRIEF_ENHANCE", effort: "medium", maxTokens: 1500, background: "no", where: "app/api/studio/projects/[id]/brief/enhance/route.ts", candidate: "effort low" },
  clipper_captions: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_CLIPPER_CAPTIONS", effort: null, maxTokens: 4000, background: "yes", where: "lib/aiStudio/captions.ts", candidate: "effort low (none is sent today); batch" },

  // ---------------------------------------------------------------- Ideas and plans
  content_plan: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_CONTENT_PLAN", effort: "high", maxTokens: 32000, background: "sometimes", where: "lib/planGenerate.ts (streamed; also the Monday plan and the first plan)", candidate: "effort medium; batch for the Monday plan" },
  animated_plan: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_ANIMATED_PLAN", effort: "low", maxTokens: 6000, background: "sometimes", where: "lib/animated/planPosts.ts", candidate: "claude-sonnet-5-5, effort low" },
  plan_step_idea: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_PLAN_STEPS", effort: "medium", maxTokens: 8000, background: "no", where: "lib/planStepsServer.ts writeIdea (streamed)", candidate: "claude-sonnet-5-5, effort medium" },
  plan_step_post: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_PLAN_STEPS", effort: "medium", maxTokens: 16000, background: "no", where: "lib/planStepsServer.ts finishDay (streamed)", candidate: "effort low" },
  plan_step_review: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_PLAN_STEPS", effort: "medium", maxTokens: 16000, background: "no", where: "lib/planStepsServer.ts week read (streamed)", candidate: "effort low" },
  video_ideas: { tier: "standard", base: "main", env: "ANTHROPIC_MODEL_VIDEO_IDEAS", effort: "high", maxTokens: 10000, background: "no", where: "lib/ideas/server.ts", candidate: "effort medium, then claude-sonnet-5-5" },
  discover_adapt: { tier: "standard", base: "main", env: "ANTHROPIC_MODEL_DISCOVER_ADAPT", effort: "medium", maxTokens: 8000, background: "no", where: "lib/discoverAdaptServer.ts", candidate: "claude-sonnet-5-5, effort medium" },
  video_workspace_understand: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_VIDEO_WORKSPACE_UNDERSTAND", effort: "low", maxTokens: 1200, background: "no", where: "lib/videoWorkspaceServer.ts understand (streamed)", candidate: "claude-haiku-5-5, effort low" },
  video_workspace_research: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_VIDEO_WORKSPACE_RESEARCH", effort: "medium", maxTokens: 12000, background: "no", where: "lib/videoWorkspaceServer.ts research (streamed)", candidate: "effort low" },
  video_workspace_details: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_VIDEO_WORKSPACE_DETAILS", effort: "low", maxTokens: 2500, background: "no", where: "lib/videoWorkspaceServer.ts segmentDetails, 3 in parallel (streamed)", candidate: "none yet" },
  video_workspace_plan: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_VIDEO_WORKSPACE_PLAN", effort: "medium", maxTokens: 6000, background: "no", where: "lib/videoWorkspaceServer.ts planVideo (streamed)", candidate: "claude-sonnet-5-5, effort medium" },

  // ---------------------------------------------------------------- Strategy and intelligence
  account_audit: { tier: "light", base: "main", env: "ANTHROPIC_MODEL_ACCOUNT_AUDIT", effort: "high", maxTokens: 1400, background: "no", where: "app/api/analyze-account/route.ts (niche extraction)", candidate: "claude-sonnet-5-5, effort low" },
  niche_describe: { tier: "light", base: "main", env: "ANTHROPIC_MODEL_NICHE_DESCRIBE", effort: "high", maxTokens: 900, background: "no", where: "app/api/analyze-account/route.ts (niche describe)", candidate: "claude-sonnet-5-5, effort low" },
  brand_reel_read: { tier: "standard", base: "main", env: "ANTHROPIC_MODEL_BRAND_REEL_READ", effort: "medium", maxTokens: 3000, background: "no", where: "lib/intel/reelRead.ts", candidate: "claude-sonnet-5-5, effort medium" },
  brand_understanding: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_BRAND_UNDERSTANDING", effort: "high", maxTokens: 1600, background: "no", where: "lib/intel/understandLoad.ts", candidate: "effort medium" },
  growth_strategy: { tier: "advanced", base: "fast", env: "ANTHROPIC_MODEL_GROWTH_STRATEGY", effort: "medium", maxTokens: 3000, background: "sometimes", where: "lib/strategyLoad.ts (also onboarding)", candidate: "none yet (already on the fast model)" },
  niche_analyze: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_NICHE_ANALYZE", effort: "high", maxTokens: 1200, background: "no", where: "app/api/niche/analyze/route.ts", candidate: "effort medium" },
  niche_opportunity: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_NICHE_OPPORTUNITY", effort: "high", maxTokens: 700, background: "no", where: "app/api/niche/opportunity/route.ts", candidate: "effort medium" },
  niche_formats: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_NICHE_FORMATS", effort: "medium", maxTokens: 4000, background: "no", where: "lib/nicheFormatsLoad.ts", candidate: "effort low" },
  competitor_search: { tier: "advanced", base: "main", env: "ANTHROPIC_SEARCH_MODEL", effort: "high", maxTokens: 4000, background: "sometimes", where: "lib/discoveryRun.ts (web search, up to 3 turns; also the niche scan)", candidate: "effort medium; claude-sonnet-5-5 for the search turns" },
  niche_check: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_NICHE_CHECK", effort: "high", maxTokens: 2000, background: "sometimes", where: "lib/nicheCheck.ts", candidate: "effort low" },
  niche_scan_study: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_NICHE_SCAN_STUDY", effort: "medium", maxTokens: 3500, background: "yes", where: "lib/nicheScan/study.ts studyBatch (one per 4 Reels)", candidate: "effort low; batch" },
  niche_scan_templates: { tier: "standard", base: "main", env: "ANTHROPIC_MODEL_NICHE_SCAN_TEMPLATES", effort: "medium", maxTokens: 2500, background: "yes", where: "lib/nicheScan/study.ts templates", candidate: "claude-sonnet-5-5, effort medium; batch" },
  discover_styles: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_DISCOVER_STYLES", effort: "low", maxTokens: 1500, background: "yes", where: "lib/discoverStyleLoad.ts classifyCovers (20 covers a call)", candidate: "claude-haiku-5-5" },
  discover_fit: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_DISCOVER_FIT", effort: "low", maxTokens: 800, background: "yes", where: "lib/discoverStyleLoad.ts fit (12 accounts a call)", candidate: "claude-haiku-5-5" },
  discover_reels: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_DISCOVER_REELS", effort: "low", maxTokens: 2000, background: "yes", where: "lib/discoverStyleLoad.ts reels (12 Reels a call)", candidate: "claude-haiku-5-5" },
  trend_terms: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_TREND_TERMS", effort: "low", maxTokens: 600, background: "yes", where: "lib/discoverIntel.ts", candidate: "claude-haiku-5-5" },
  trend_niche: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_TREND_NICHE", effort: "low", maxTokens: 7000, background: "yes", where: "lib/discoverIntel.ts", candidate: "claude-haiku-5-5" },
  trend_watch: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_TREND_WATCH", effort: "low", maxTokens: 900, background: "sometimes", where: "lib/trendWatchServer.ts watchOne (6 frames)", candidate: "claude-haiku-5-5; batch for the 6-hourly job" },
  video_style: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_VIDEO_STYLE", effort: "medium", maxTokens: 4000, background: "no", where: "lib/videoStyleLoad.ts", candidate: "effort low" },
  place_scan: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_PLACE_SCAN", effort: "medium", maxTokens: 3000, background: "no", where: "app/api/brand/place/route.ts", candidate: "effort low" },
  brand_knowledge: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_BRAND_KNOWLEDGE", effort: "medium", maxTokens: 6000, background: "no", where: "lib/brandKnowledgeLoad.ts", candidate: "effort low" },

  // ---------------------------------------------------------------- Animated videos
  animated_fit: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_ANIMATED_FIT", effort: "medium", maxTokens: 2000, background: "no", where: "lib/animated/fit.ts", candidate: "effort low" },
  animated_pick: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_ANIMATED_PICK", effort: "low", maxTokens: 2000, background: "no", where: "lib/animated/pick.ts", candidate: "claude-haiku-5-5" },
  animated_story: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_ANIMATED_STORY", effort: "medium", maxTokens: 14000, background: "no", where: "lib/animated/write.ts writeStory", candidate: "none yet (the product is the storyboard)" },
  animated_write: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_ANIMATED_WRITE", effort: "medium", maxTokens: 6000, background: "no", where: "lib/animated/write.ts write (the template fallback)", candidate: "claude-sonnet-5-5, effort medium" },
  animated_review: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_ANIMATED_REVIEW", effort: "low", maxTokens: 1200, background: "no", where: "lib/animated/write.ts reviewSpec", candidate: "claude-haiku-5-5" },

  // ---------------------------------------------------------------- Video: Build from Clips, rater, editor
  studio_analyze: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_STUDIO_ANALYZE", effort: "medium", maxTokens: 20000, background: "no", where: "app/api/studio/analyze/route.ts (the rater)", candidate: "maxTokens 12000 (worst case is about 4x the price basis)" },
  studio_clip: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_STUDIO_CLIP", effort: "high", maxTokens: 3000, background: "yes", where: "lib/studioClips/analysis.ts clipCard (one per clip, 4 at a time)", candidate: "effort medium; batch" },
  studio_batch: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_STUDIO_BATCH", effort: "high", maxTokens: 4000, background: "yes", where: "lib/studioClips/analysis.ts batchGroups", candidate: "effort medium" },
  // Noah, 2026-12-11 (Dough to box): the cut is the product; it plans on the main model.
  studio_edl: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_STUDIO_EDL", effort: "high", maxTokens: 8000, variants: { brief: 16000 }, background: "no", where: "lib/studioClips/analysis.ts edl (Make This Video, brief, regenerate)", candidate: "effort medium" },
  // With STUDIO_CRAFT and the decision step both on, the reading of the person's own words no longer fits in the cut's
  // answer (the API's grammar limit, 2026-12-20), so it is asked for beside it (Noah chose this over dropping it).
  studio_decision: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_STUDIO_DECISION", effort: "low", maxTokens: 3000, background: "no", where: "lib/studioClips/analysis.ts readDecision (beside the cut, only with STUDIO_CRAFT and the decision step)", candidate: "claude-haiku-5-5" },
  studio_review: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_STUDIO_REVIEW", effort: "medium", maxTokens: 4000, background: "no", where: "lib/studioClips/analysis.ts storyVerdict, from lib/studioClips/storyCheck.ts (the director's check of a cut, then at most one remake)", candidate: "effort low" },
  reference_breakdown: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_STUDIO_EDL", effort: "high", maxTokens: 6000, background: "no", where: "lib/studioClips/analysis.ts breakDownReference (also Learn my editing style)", candidate: "effort medium" },
  studio_visuals: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_STUDIO_EDL", effort: "medium", maxTokens: 6000, background: "no", where: "lib/studioClips/visualsModel.ts", candidate: "effort low" },
  autopilot_discover: { tier: "advanced", base: "fast", env: "ANTHROPIC_MODEL_AUTOPILOT_DISCOVER", effort: "low", maxTokens: 5000, background: "yes", where: "lib/autopilot/discover.ts (once per brand when its footage library changes)", candidate: "claude-haiku-5-5; batch" },
  // The motion spec (2026-12-14, Noah approved "let SOCIA design"): off unless STUDIO_MOTION_SPEC is "1"; Opus at high effort, as the design names it.
  motion_explore: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_MOTION_EXPLORE", effort: "high", maxTokens: 8000, background: "no", where: "lib/motionSpec/server.ts (explore: the moments of a finished cut and 2 or 3 concepts each; off unless STUDIO_MOTION_SPEC is 1)", candidate: "none until the evaluation" },
  motion_pick: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_MOTION_PICK", effort: "medium", maxTokens: 4000, background: "no", where: "lib/motionSpec/server.ts (explore's blind pick: concepts shuffled and relabelled, scored, code picks; off unless STUDIO_MOTION_SPEC is 1)", candidate: "none until the evaluation" },
  motion_execute: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_MOTION_EXECUTE", effort: "high", maxTokens: 12000, background: "no", where: "lib/motionSpec/server.ts (execute: one picked concept as a motion spec, one retry on a rejected spec; off unless STUDIO_MOTION_SPEC is 1)", candidate: "none until the evaluation" },
  motion_review: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_MOTION_REVIEW", effort: "medium", maxTokens: 3000, background: "no", where: "lib/motionSpec/server.ts (review: frames of each designed moment, keep, remove or one revision; off unless STUDIO_MOTION_SPEC is 1)", candidate: "none until the evaluation" },
  studio_rendered_review: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_STUDIO_RENDERED_REVIEW", effort: "low", maxTokens: 2500, background: "no", where: "lib/studioClips/renderedReview.ts (the exported video's frames and measured sound, after an export; off unless STUDIO_RENDERED_REVIEW=1)", candidate: "claude-haiku-5-5" },
  studio_make_review: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_STUDIO_MAKE_REVIEW", effort: "medium", maxTokens: 8000, background: "no", where: "lib/studioClips/makeReviewModel.ts (the whole made video, before and after its export, at most 4 looks a video; off unless STUDIO_MAKE_REVIEW is set)", candidate: "none until the evaluation" },
  studio_instruct: { tier: "standard", base: "fast", env: "ANTHROPIC_MODEL_STUDIO_INSTRUCT", effort: "low", maxTokens: 1500, background: "no", where: "lib/studioClips/instructModel.ts (editor chat), lib/studioClips/requestCheck.ts (request check after a cut is made)", candidate: "none yet" },
  /** lib/clipper/socia.ts is pinned byte for byte (lib/studioClips/keyWordIdentity.test.ts): its 6000 and default "high" stay in that file. */
  clipper_pick: { tier: "advanced", base: "main", env: "ANTHROPIC_MODEL_CLIPPER_PICK", effort: "high", maxTokens: 6000, background: "yes", where: "lib/clipper/socia.ts", candidate: "effort medium; batch", wired: "model only" },
  clipper_frame: { tier: "light", base: "fast", env: "ANTHROPIC_MODEL_CLIPPER_FRAME", effort: "medium", maxTokens: 3000, background: "no", where: "app/api/clipper/clips/[id]/reframe/route.ts", candidate: "effort low" },
  // Not here: the Editing DNA look (lib/videoObservations/askModel.ts, Phase 3) picks its own model with
  // ANTHROPIC_MODEL_DNA_LOOK, Sonnet by default, low effort, sent once. SOCIA_MODEL_OVERRIDES can't move it.
} as const satisfies Record<string, TaskSpec>;

export type TaskId = keyof typeof TASKS;
export const TASK_IDS = Object.keys(TASKS) as TaskId[];

export const isTask = (id: unknown): id is TaskId => typeof id === "string" && Object.prototype.hasOwnProperty.call(TASKS, id);

/** A task's spec. Throws on an id that isn't a task, so a typo can't fall back to some model silently. */
export function aiTask(id: TaskId): TaskSpec & { id: TaskId } {
  if (!isTask(id)) throw new Error(`Unknown AI task "${String(id)}"`);
  return { id, ...TASKS[id] };
}

/** A task's answer limit, or the named variant's (studio_edl "brief"). */
export function taskMaxTokens(id: TaskId, variant?: string): number {
  const s = aiTask(id);
  return (variant && s.variants?.[variant]) || s.maxTokens;
}

const env = (k: string): string | undefined => process.env[k] || undefined;
/** The base models are Claude's: one of OpenAI's set there would send every feature to OpenAI, so it is not used. */
export const claudeOnly = (model: string | undefined, fallback: string): string => (!model || /^gpt-/i.test(model) ? fallback : model);

/** ANTHROPIC_MODEL, or the default main model. Read at call time. */
export const mainModel = (): string => claudeOnly(env("ANTHROPIC_MODEL"), DEFAULT_MAIN_MODEL);
/** ANTHROPIC_MODEL_FAST, or the default fast model. Read at call time. */
export const fastModel = (): string => claudeOnly(env("ANTHROPIC_MODEL_FAST"), DEFAULT_FAST_MODEL);

let warnedOverrides = "";
/** SOCIA_MODEL_OVERRIDES read as task id to model. Unreadable JSON, non-strings and unknown ids are ignored (logged once). */
export function modelOverrides(raw = process.env.SOCIA_MODEL_OVERRIDES): Partial<Record<TaskId, string>> {
  if (!raw || !raw.trim()) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = null; }
  const out: Partial<Record<TaskId, string>> = {};
  const ignored: string[] = [];
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (isTask(k) && typeof v === "string" && v.trim()) out[k] = v.trim();
      else ignored.push(k);
    }
  } else ignored.push("(not a JSON object)");
  if (ignored.length && warnedOverrides !== raw) {
    warnedOverrides = raw;
    console.warn(`[ai] SOCIA_MODEL_OVERRIDES: ignored ${ignored.join(", ")}`);
  }
  return out;
}

/**
 * The video editor's steps: the only tasks that may run on one of OpenAI's models (Noah, 2026-12-21, the hybrid of
 * the stage 2 benchmark; lib/ai/openaiBridge.ts sends them). The privacy policy names the video editor as the only
 * feature that sends anything to OpenAI, so a gpt-* model set for any other task is ignored and the task stays on
 * its Claude model.
 */
export const OPENAI_TASKS: readonly TaskId[] = ["studio_edl", "studio_decision", "studio_review", "studio_visuals", "studio_instruct", "motion_explore", "motion_pick", "motion_execute", "motion_review", "studio_make_review"];

let warnedOpenAi = "";
/** The model a task runs on now: SOCIA_MODEL_OVERRIDES, then the task's variable, then its base. */
export function taskModel(id: TaskId): string {
  const s = aiTask(id);
  const base = s.base === "main" ? mainModel() : fastModel();
  const picked = modelOverrides()[id] ?? env(s.env) ?? base;
  if (/^gpt-/i.test(picked) && !OPENAI_TASKS.includes(id)) {
    // Also when the base itself was set to one of OpenAI's: this task runs on Claude.
    const claude = /^gpt-/i.test(base) ? (s.base === "main" ? DEFAULT_MAIN_MODEL : DEFAULT_FAST_MODEL) : base;
    if (warnedOpenAi !== `${id}:${picked}`) { warnedOpenAi = `${id}:${picked}`; console.warn(`[ai] ${id} can't run on ${picked}: only the video editor's steps go to OpenAI. Using ${claude}.`); }
    return claude;
  }
  return picked;
}

/**
 * `output_config.effort` for a call on `model`, to spread into output_config. Thinking can't be turned off on
 * the 5 family; models before it may not take effort, so an override to one of them gets nothing.
 */
export function effortFor(model: string, effort: Effort = "high"): { effort?: Effort } {
  // OpenAI's models take one too: the door to them (lib/ai/openaiBridge.ts) reads it from the request and sends it as theirs.
  return /^claude-(opus|sonnet|haiku|fable)-5/.test(model) || /^gpt-/i.test(model) ? { effort } : {};
}

/** A task's effort for `model` (its resolved model), to spread into output_config; {} when the task sends none. */
export function taskEffort(id: TaskId, model = taskModel(id)): { effort?: Effort } {
  const e = aiTask(id).effort;
  return e ? effortFor(model, e) : {};
}
