import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { TASKS, TASK_IDS, aiTask, effortFor, modelOverrides, taskEffort, taskMaxTokens, taskModel, type TaskId } from "./tasks";
import { EASY_TASKS, modelFor } from "../anthropic";

// Every variable that can move a model, cleared so the defaults are what is pinned.
const VARS = ["SOCIA_MODEL_OVERRIDES", "ANTHROPIC_MODEL", "ANTHROPIC_MODEL_FAST", "ANTHROPIC_SEARCH_MODEL", ...new Set(Object.values(TASKS).map((t) => t.env))];
beforeEach(() => { for (const v of VARS) vi.stubEnv(v, ""); vi.spyOn(console, "warn").mockImplementation(() => undefined); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const OPUS = "claude-opus-5-5";
const SONNET = "claude-sonnet-5-5";

// What every call ran on before the registry (origin/main f9fc9399, 2026-12-06): model with no variables set,
// effort, max_tokens. Changing a value here is a product decision, made one task at a time with evidence (cost
// efficiency plan, slice B2 onward); this table is how it shows up.
const PINNED: Record<TaskId, [model: string, effort: string | null, maxTokens: number, env: string]> = {
  ask: [SONNET, "medium", 16000, "ANTHROPIC_MODEL_ASK"],
  ask_intent: [SONNET, "low", 400, "ANTHROPIC_MODEL_ASK"],
  manager: [SONNET, "medium", 6000, "ANTHROPIC_MODEL_ASK"],
  // New with the welcome (2027-01-01), not a change: the Manager's first note, once per brand.
  manager_note: [SONNET, "low", 1200, "ANTHROPIC_MODEL_ASK"],
  caption: [SONNET, "high", 3000, "ANTHROPIC_MODEL_CAPTION"],
  improve: [SONNET, "high", 2500, "ANTHROPIC_MODEL_IMPROVE"],
  voiceover_improve: [SONNET, "high", 1500, "ANTHROPIC_MODEL_IMPROVE"],
  voiceover_script: [SONNET, "high", 900, "ANTHROPIC_MODEL_VOICEOVER_SCRIPT"],
  comment_reply: [SONNET, "low", 1024, "ANTHROPIC_MODEL_COMMENT_REPLY"],
  content_guide: [SONNET, "medium", 4000, "ANTHROPIC_MODEL_CONTENT_GUIDE"],
  brief_enhance: [SONNET, "medium", 1500, "ANTHROPIC_MODEL_BRIEF_ENHANCE"],
  clipper_captions: [SONNET, null, 4000, "ANTHROPIC_MODEL_CLIPPER_CAPTIONS"],
  content_plan: [OPUS, "high", 32000, "ANTHROPIC_MODEL_CONTENT_PLAN"],
  animated_plan: [OPUS, "low", 6000, "ANTHROPIC_MODEL_ANIMATED_PLAN"],
  plan_step_idea: [OPUS, "medium", 8000, "ANTHROPIC_MODEL_PLAN_STEPS"],
  plan_step_post: [OPUS, "medium", 16000, "ANTHROPIC_MODEL_PLAN_STEPS"],
  plan_step_review: [OPUS, "medium", 16000, "ANTHROPIC_MODEL_PLAN_STEPS"],
  video_ideas: [OPUS, "high", 10000, "ANTHROPIC_MODEL_VIDEO_IDEAS"],
  discover_adapt: [OPUS, "medium", 8000, "ANTHROPIC_MODEL_DISCOVER_ADAPT"],
  video_workspace_understand: [SONNET, "low", 1200, "ANTHROPIC_MODEL_VIDEO_WORKSPACE_UNDERSTAND"],
  video_workspace_research: [OPUS, "medium", 12000, "ANTHROPIC_MODEL_VIDEO_WORKSPACE_RESEARCH"],
  video_workspace_details: [SONNET, "low", 2500, "ANTHROPIC_MODEL_VIDEO_WORKSPACE_DETAILS"],
  video_workspace_plan: [OPUS, "medium", 6000, "ANTHROPIC_MODEL_VIDEO_WORKSPACE_PLAN"],
  account_audit: [OPUS, "high", 1400, "ANTHROPIC_MODEL_ACCOUNT_AUDIT"],
  niche_describe: [OPUS, "high", 900, "ANTHROPIC_MODEL_NICHE_DESCRIBE"],
  brand_reel_read: [OPUS, "medium", 3000, "ANTHROPIC_MODEL_BRAND_REEL_READ"],
  brand_understanding: [OPUS, "high", 1600, "ANTHROPIC_MODEL_BRAND_UNDERSTANDING"],
  growth_strategy: [SONNET, "medium", 3000, "ANTHROPIC_MODEL_GROWTH_STRATEGY"],
  niche_analyze: [OPUS, "high", 1200, "ANTHROPIC_MODEL_NICHE_ANALYZE"],
  niche_opportunity: [OPUS, "high", 700, "ANTHROPIC_MODEL_NICHE_OPPORTUNITY"],
  niche_formats: [SONNET, "medium", 4000, "ANTHROPIC_MODEL_NICHE_FORMATS"],
  competitor_search: [OPUS, "high", 4000, "ANTHROPIC_SEARCH_MODEL"],
  niche_check: [SONNET, "high", 2000, "ANTHROPIC_MODEL_NICHE_CHECK"],
  niche_scan_study: [SONNET, "medium", 3500, "ANTHROPIC_MODEL_NICHE_SCAN_STUDY"],
  niche_scan_templates: [OPUS, "medium", 2500, "ANTHROPIC_MODEL_NICHE_SCAN_TEMPLATES"],
  discover_styles: [SONNET, "low", 1500, "ANTHROPIC_MODEL_DISCOVER_STYLES"],
  discover_fit: [SONNET, "low", 800, "ANTHROPIC_MODEL_DISCOVER_FIT"],
  discover_reels: [SONNET, "low", 2000, "ANTHROPIC_MODEL_DISCOVER_REELS"],
  trend_terms: [SONNET, "low", 600, "ANTHROPIC_MODEL_TREND_TERMS"],
  trend_niche: [SONNET, "low", 7000, "ANTHROPIC_MODEL_TREND_NICHE"],
  trend_watch: [SONNET, "low", 900, "ANTHROPIC_MODEL_TREND_WATCH"],
  video_style: [SONNET, "medium", 4000, "ANTHROPIC_MODEL_VIDEO_STYLE"],
  place_scan: [SONNET, "medium", 3000, "ANTHROPIC_MODEL_PLACE_SCAN"],
  brand_knowledge: [SONNET, "medium", 6000, "ANTHROPIC_MODEL_BRAND_KNOWLEDGE"],
  animated_fit: [SONNET, "medium", 2000, "ANTHROPIC_MODEL_ANIMATED_FIT"],
  animated_pick: [SONNET, "low", 2000, "ANTHROPIC_MODEL_ANIMATED_PICK"],
  animated_story: [OPUS, "medium", 14000, "ANTHROPIC_MODEL_ANIMATED_STORY"],
  animated_write: [OPUS, "medium", 6000, "ANTHROPIC_MODEL_ANIMATED_WRITE"],
  animated_review: [SONNET, "low", 1200, "ANTHROPIC_MODEL_ANIMATED_REVIEW"],
  studio_analyze: [OPUS, "medium", 20000, "ANTHROPIC_MODEL_STUDIO_ANALYZE"],
  studio_clip: [SONNET, "high", 3000, "ANTHROPIC_MODEL_STUDIO_CLIP"],
  studio_batch: [OPUS, "high", 4000, "ANTHROPIC_MODEL_STUDIO_BATCH"],
  studio_edl: [OPUS, "high", 8000, "ANTHROPIC_MODEL_STUDIO_EDL"],
  studio_review: [OPUS, "medium", 4000, "ANTHROPIC_MODEL_STUDIO_REVIEW"],
  reference_breakdown: [SONNET, "high", 6000, "ANTHROPIC_MODEL_STUDIO_EDL"],
  studio_visuals: [SONNET, "medium", 6000, "ANTHROPIC_MODEL_STUDIO_EDL"],
  studio_instruct: [SONNET, "low", 1500, "ANTHROPIC_MODEL_STUDIO_INSTRUCT"],
  studio_decision: [SONNET, "low", 3000, "ANTHROPIC_MODEL_STUDIO_DECISION"],
  // New with the review of a made video (2026-12-15), not a change: the whole video watched before it is called ready, off by default.
  studio_make_review: [OPUS, "medium", 8000, "ANTHROPIC_MODEL_STUDIO_MAKE_REVIEW"],
  // New with the rendered-video review (2026-12-12), not a change: frames and sound of an exported video, off by default.
  studio_rendered_review: [SONNET, "low", 2500, "ANTHROPIC_MODEL_STUDIO_RENDERED_REVIEW"],
  // New with Autopilot (2026-12-12), not a change: the producer pass over a brand's footage library.
  autopilot_discover: [SONNET, "low", 5000, "ANTHROPIC_MODEL_AUTOPILOT_DISCOVER"],
  clipper_pick: [OPUS, "high", 6000, "ANTHROPIC_MODEL_CLIPPER_PICK"],
  clipper_frame: [SONNET, "medium", 3000, "ANTHROPIC_MODEL_CLIPPER_FRAME"],
  // New with the motion spec (2026-12-14), not a change: explore and execute, off unless STUDIO_MOTION_SPEC is "1".
  motion_explore: [OPUS, "high", 8000, "ANTHROPIC_MODEL_MOTION_EXPLORE"],
  motion_pick: [OPUS, "medium", 4000, "ANTHROPIC_MODEL_MOTION_PICK"],
  motion_execute: [OPUS, "high", 12000, "ANTHROPIC_MODEL_MOTION_EXECUTE"],
  motion_review: [OPUS, "medium", 3000, "ANTHROPIC_MODEL_MOTION_REVIEW"],
};

describe("the task registry", () => {
  it("keeps every task on the model, effort, limit and variable it had before the registry", () => {
    expect([...TASK_IDS].sort()).toEqual(Object.keys(PINNED).sort());
    for (const id of TASK_IDS) {
      const [model, effort, maxTokens, env] = PINNED[id];
      // A task wired for its model only keeps its effort and limit in its own file: only the model is the registry's.
      const drives = aiTask(id).wired !== "model only";
      expect({ id, model: taskModel(id), viaModelFor: modelFor(id), env: aiTask(id).env, ...(drives ? { effort: aiTask(id).effort, maxTokens: aiTask(id).maxTokens } : {}) })
        .toEqual({ id, model, viaModelFor: model, env, ...(drives ? { effort, maxTokens } : {}) });
    }
    expect(TASK_IDS.filter((id) => aiTask(id).wired)).toEqual(["clipper_pick"]);
  });

  it("gives Make This Video with a brief its larger limit, and every other case the usual one", () => {
    expect(taskMaxTokens("studio_edl")).toBe(8000);
    expect(taskMaxTokens("studio_edl", "brief")).toBe(16000);
    expect(taskMaxTokens("caption", "brief")).toBe(3000);
  });

  it("describes every task: a tier, whether it runs unattended, a candidate to test and where it is called", () => {
    for (const id of TASK_IDS) {
      const t = aiTask(id);
      expect(["light", "standard", "advanced"]).toContain(t.tier);
      expect(["no", "sometimes", "yes"]).toContain(t.background);
      expect(t.candidate.length).toBeGreaterThan(3);
      expect(t.where).toMatch(/^(lib|app)\//);
    }
  });

  it("sends the task's effort only to models that take one, and none for a task that sends none", () => {
    expect(taskEffort("ask")).toEqual({ effort: "medium" });
    expect(taskEffort("clipper_captions")).toEqual({});
    expect(taskEffort("ask", "claude-3-5-haiku-latest")).toEqual({});
    expect(effortFor("claude-sonnet-5-5")).toEqual({ effort: "high" });
  });

  it("refuses a task that isn't in it; the old modelFor still answers the main model for one", () => {
    expect(() => aiTask("nope" as TaskId)).toThrow(/Unknown AI task "nope"/);
    expect(() => taskModel("nope" as TaskId)).toThrow(/Unknown AI task/);
    expect(modelFor("nope" as TaskId)).toBe(OPUS);
    expect(modelFor("default")).toBe(OPUS);
    expect(modelFor("fast")).toBe(SONNET);
  });
});

describe("moving a task to another model without new code", () => {
  it("one task's own variable moves that task, and every task that shares it, and nothing else", () => {
    vi.stubEnv("ANTHROPIC_MODEL_CAPTION", "claude-haiku-5-5");
    expect(taskModel("caption")).toBe("claude-haiku-5-5");
    expect(modelFor("caption")).toBe("claude-haiku-5-5");
    expect(taskModel("improve")).toBe(SONNET);
    vi.stubEnv("ANTHROPIC_MODEL_ASK", "claude-opus-5-5");
    expect([taskModel("ask"), taskModel("ask_intent")]).toEqual([OPUS, OPUS]);
    vi.stubEnv("ANTHROPIC_MODEL_STUDIO_EDL", "x-edl");
    expect([taskModel("studio_edl"), taskModel("reference_breakdown"), taskModel("studio_visuals")]).toEqual(["x-edl", "x-edl", "x-edl"]);
  });

  it("the base variables move every task on that base that has no variable of its own set", () => {
    vi.stubEnv("ANTHROPIC_MODEL", "x-main");
    vi.stubEnv("ANTHROPIC_MODEL_FAST", "x-fast");
    vi.stubEnv("ANTHROPIC_MODEL_CLIPPER_PICK", "x-pick");
    expect(taskModel("video_ideas")).toBe("x-main");
    expect(taskModel("competitor_search")).toBe("x-main");
    expect(taskModel("caption")).toBe("x-fast");
    expect(taskModel("clipper_pick")).toBe("x-pick");
    vi.stubEnv("ANTHROPIC_SEARCH_MODEL", "x-search");
    expect(taskModel("competitor_search")).toBe("x-search");
  });

  it("SOCIA_MODEL_OVERRIDES moves the tasks it names, over every variable", () => {
    vi.stubEnv("ANTHROPIC_MODEL_CAPTION", "claude-haiku-5-5");
    vi.stubEnv("SOCIA_MODEL_OVERRIDES", JSON.stringify({ caption: "x-bench", video_ideas: "claude-sonnet-5-5" }));
    expect(taskModel("caption")).toBe("x-bench");
    expect(modelFor("caption")).toBe("x-bench");
    expect(taskModel("video_ideas")).toBe(SONNET);
    expect(taskModel("ask")).toBe(SONNET);
  });

  it("ignores what it can't use: unreadable JSON, unknown tasks, empty or non-string models", () => {
    expect(modelOverrides("{not json")).toEqual({});
    expect(modelOverrides("[\"caption\"]")).toEqual({});
    expect(modelOverrides(JSON.stringify({ captions: "x", caption: "", ask: 5, improve: " x-ok " }))).toEqual({ improve: "x-ok" });
    vi.stubEnv("SOCIA_MODEL_OVERRIDES", "{not json");
    expect(taskModel("caption")).toBe(SONNET);
    expect(console.warn).toHaveBeenCalled();
  });

  it("keeps the old task names on the fast model by default", () => {
    for (const task of EASY_TASKS) expect(modelFor(task)).toBe(SONNET);
  });
});
