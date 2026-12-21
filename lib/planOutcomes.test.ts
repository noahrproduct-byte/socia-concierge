import { describe, it, expect } from "vitest";
import { originOf, buildPlanOutcome, type DestinationLite } from "./planOutcomes";
import type { PlanLink } from "./planCalendar";
import { EMPTY_SOURCES, type MeasureSources } from "./postResults";
import type { ScheduledPost } from "./scheduling";
import type { Deliverable } from "./schema";
import type { IgMediaItem } from "./instagramSync";

const NOW = new Date("2026-10-05T12:00:00Z");
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const plan = {
  id: "plan1",
  created_at: ago(200),
  data: {
    weeklyPlan: [
      { day: "Monday", concept: "Behind the oven", hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "High confidence" },
      { day: "Wednesday", concept: "Staff pick", hook: "h", format: "Carousel", rationale: "", evidence: "", predictedPerformance: "Experiment" },
      { day: "Friday", concept: "Free slices", hook: "h", format: "Reel", rationale: "", evidence: "", predictedPerformance: "High confidence" },
      { day: "Saturday", concept: "Game day", hook: "h", format: "Static", rationale: "", evidence: "", predictedPerformance: "Medium" },
    ],
  } as unknown as Deliverable,
};

const post = (over: Partial<ScheduledPost>): ScheduledPost => ({
  id: "p", user_id: "u", ig_user_id: null, plan_id: "plan1", plan_day: "Monday", scheduled_at: ago(100), caption: "c", media_type: "REELS",
  media_path: null, media_url: null, status: "draft", container_id: null, published_media_id: null, permalink: null, error: null, attempts: 0,
  created_at: ago(150), updated_at: ago(100), ...over,
});

const ig = (id: string, likes: number): IgMediaItem => ({ id, timestamp: ago(600), like_count: likes, comments_count: 0 } as IgMediaItem);
const sources: MeasureSources = { ...EMPTY_SOURCES, instagram: [ig("a", 10), ig("b", 20), ig("c", 30), ig("d", 40), ig("e", 50), ig("mon_media", 105)] };

describe("buildPlanOutcome", () => {
  const posts = [
    post({ id: "mon", plan_day: "Mon", status: "published", published_media_id: "mon_media", updated_at: ago(96) }),
    post({ id: "wed", plan_day: "Wednesday", status: "scheduled", scheduled_at: ago(-30) }),
    post({ id: "fri_old", plan_day: "Friday", status: "cancelled" }),
    post({ id: "other_plan", plan_id: "plan2", plan_day: "Saturday", status: "published", published_media_id: "x" }),
  ];
  const dests: DestinationLite[] = [];

  it("matches plan days to posts by weekday, ignores cancelled and other plans, and measures published ones", () => {
    const o = buildPlanOutcome(plan, posts, dests, sources, NOW);
    expect(o.items.map((i) => i.state)).toEqual(["published", "scheduled", "unscheduled", "unscheduled"]);
    const mon = o.items[0];
    expect(mon.postId).toBe("mon");
    expect(mon.result?.measured).toBe(true);
    expect(mon.result?.platform).toBe("instagram");
    expect(mon.result?.multiplier).toBeCloseTo(105 / 35, 5);
    expect(mon.result?.early).toBe(false);
    expect(o.summary).toMatchObject({ total: 4, onCalendar: 2, published: 1, measured: 1, skipped: ["Friday", "Saturday"] });
    expect(o.summary.best?.day).toBe("Monday");
    expect(o.summary.line).toBe("1 of 4 posted · best: Monday at 3× your median · 2 skipped");
  });

  it("says whether the Calendar post holds its video and carries its review marks (the Planner's status reads them)", () => {
    const withMarks = [
      post({ id: "mon_draft", plan_day: "Monday", status: "draft", media_path: "u/v.mp4", ...({ review_status: "waiting", ready_at: ago(2) } as object) }),
      post({ id: "wed_empty", plan_day: "Wednesday", status: "draft" }),
    ];
    const o = buildPlanOutcome(plan, withMarks, dests, sources, NOW);
    expect(o.items[0]).toMatchObject({ state: "draft", hasMedia: true, review: "waiting", readyAt: ago(2) });
    expect(o.items[1]).toMatchObject({ state: "draft", hasMedia: false, review: null, readyAt: null });
    expect(o.items[2].hasMedia).toBeUndefined();
  });

  it("uses destination rows when a post has them, and the newest post for a day", () => {
    const multi = [
      post({ id: "fri_a", plan_day: "Friday", status: "draft", created_at: ago(140) }),
      post({ id: "fri_b", plan_day: "Friday", status: "publishing", created_at: ago(120) }),
    ];
    const d: DestinationLite[] = [
      { postId: "fri_b", platform: "instagram", status: "published", externalPostId: "not_yet_synced", publishedAt: ago(5), permalink: "https://ig/x" },
      { postId: "fri_b", platform: "youtube", status: "uploading", externalPostId: null, publishedAt: null, permalink: null },
    ];
    const o = buildPlanOutcome(plan, multi, d, sources, NOW);
    const fri = o.items[2];
    expect(fri.postId).toBe("fri_b");
    expect(fri.state).toBe("publishing");
    expect(fri.results).toHaveLength(1);
    expect(fri.results[0].measured).toBe(false); // Instagram hasn't synced it: measuring, never 0
    expect(fri.result?.short).toBe("measuring");
    expect(fri.permalink).toBe("https://ig/x");
  });

  it("has no line before anything reaches the Calendar", () => {
    const o = buildPlanOutcome(plan, [], [], sources, NOW);
    expect(o.summary.onCalendar).toBe(0);
    expect(o.summary.line).toBeNull();
    expect(o.items.every((i) => i.state === "unscheduled")).toBe(true);
  });

  it("says results are still arriving when posts are out but unmeasured", () => {
    const p = [post({ id: "mon", plan_day: "Monday", status: "published", published_media_id: "unsynced", updated_at: ago(2) })];
    const o = buildPlanOutcome(plan, p, [], sources, NOW);
    expect(o.summary.line).toBe("1 of 4 posted · results still arriving · 3 skipped");
  });
});

describe("animated posts in a plan", () => {
  const withAnimated = {
    ...plan,
    data: { weeklyPlan: [
      ...plan.data.weeklyPlan,
      { day: "Monday (animated)", concept: "c", hook: "h", format: "Animated video", rationale: "", evidence: "", predictedPerformance: "", animated: true, slot: 1 },
      { day: "Monday (animated 2)", concept: "c", hook: "h", format: "Animated video", rationale: "", evidence: "", predictedPerformance: "", animated: true, slot: 2 },
    ] } as unknown as Deliverable,
  };

  it("never lets an animated post stand in for the filmed post of the same day, or the other way round", () => {
    const anim = [post({ id: "anim1", plan_day: "Monday (animated)", status: "scheduled", scheduled_at: ago(-10), created_at: ago(5) })];
    const o = buildPlanOutcome(withAnimated, anim, [], sources, NOW);
    expect(o.items[0].state).toBe("unscheduled"); // filmed Monday
    expect(o.items[4].postId).toBe("anim1");
    expect(o.items[5].state).toBe("unscheduled"); // the second animated post that day

    const filmed = [post({ id: "film", plan_day: "Monday", status: "scheduled", scheduled_at: ago(-10) })];
    const o2 = buildPlanOutcome(withAnimated, filmed, [], sources, NOW);
    expect(o2.items[0].postId).toBe("film");
    expect(o2.items[4].state).toBe("unscheduled");
  });

  it("counts videos posted outside SOCIA, measures only the ones linked to the account's own post, and never invents a result", () => {
    const marked = { ...plan, data: { weeklyPlan: [
      { ...plan.data.weeklyPlan[0], posted: { source: "platform", mediaId: "mon_media", at: ago(90), publishedAt: ago(96) } },
      { ...plan.data.weeklyPlan[1], posted: { source: "manual", url: "https://www.instagram.com/reel/x/", at: ago(10) } },
      plan.data.weeklyPlan[2], plan.data.weeklyPlan[3],
    ] } as unknown as Deliverable };
    const o = buildPlanOutcome(marked, [], [], sources, NOW);
    expect(o.items.map((i) => i.state)).toEqual(["published", "published", "unscheduled", "unscheduled"]);
    expect(o.items[0]).toMatchObject({ manual: "platform", result: { measured: true } });
    expect(o.items[0].result?.multiplier).toBeCloseTo(105 / 35, 5);
    expect(o.items[1]).toMatchObject({ manual: "manual", result: null, results: [], permalink: "https://www.instagram.com/reel/x/" });
    expect(o.summary).toMatchObject({ published: 2, measured: 1, onCalendar: 0, skipped: ["Friday", "Saturday"] });
  });

  it("lets the person's posted mark win over a Calendar draft, measures TikTok from stored totals, and learns from one post once", () => {
    const tt = (id: string, views: number) => ({ id, createdAt: ago(50), cover: null, url: null, caption: null, durationSec: 10, views, likes: 0, comments: 0, shares: 0 });
    const src: MeasureSources = { ...sources, tiktok: [tt("t1", 100), tt("t2", 100), tt("t3", 100), tt("t4", 100), tt("t5", 100), tt("tv", 300)] };
    const marked = { ...plan, data: { weeklyPlan: [
      { ...plan.data.weeklyPlan[0], posted: { source: "platform", platform: "tiktok", mediaId: "tv", at: ago(40) } },
      { ...plan.data.weeklyPlan[1], posted: { source: "platform", platform: "tiktok", mediaId: "tv", at: ago(40) } },
      plan.data.weeklyPlan[2], plan.data.weeklyPlan[3],
    ] } as unknown as Deliverable };
    const draft = post({ id: "mon_draft", plan_day: "Monday", status: "draft" });
    const o = buildPlanOutcome(marked, [draft], [], src, NOW);
    expect(o.items[0]).toMatchObject({ state: "published", manual: "platform", postId: null });
    expect(o.items[0].result?.multiplier).toBeCloseTo(3, 5);
    expect(o.items[1]).toMatchObject({ state: "published", result: null, results: [] });
    expect(o.summary).toMatchObject({ published: 2, measured: 1 });
  });

  it("learns from a post linked in two plans once, for the older plan", () => {
    const linked = (id: string, created: string) => ({ id, created_at: created, data: { weeklyPlan: [{ ...plan.data.weeklyPlan[0], posted: { source: "platform", mediaId: "mon_media", at: ago(10) } }] } as unknown as Deliverable });
    const learned = new Set<string>();
    const older = buildPlanOutcome(linked("old", ago(300)), [], [], sources, NOW, learned);
    const newer = buildPlanOutcome(linked("new", ago(100)), [], [], sources, NOW, learned);
    expect(older.items[0].result?.measured).toBe(true);
    expect(newer.items[0]).toMatchObject({ state: "published", duplicate: true, result: null });
  });
});


describe("where a post came from", () => {
  const link = (over: Partial<PlanLink>): PlanLink => ({ planId: "plan1", itemId: "it-1", day: "Monday", title: "Behind the oven", brief: { hook: "h", concept: "Behind the oven", direction: null }, status: "planned" as PlanLink["status"], project: null, calendarPostId: null, posts: [], ...over });

  it("reads the idea, brief and editor project from the Planner's link record", () => {
    expect(originOf(link({ brief: { hook: "h", concept: "c", direction: "Film the oven door" }, project: { id: "proj-a", by: "autopilot" } }))).toEqual({ itemId: "it-1", idea: "Behind the oven", briefed: true, project: "proj-a", projectBy: "autopilot" });
    expect(originOf(link({ itemId: null, brief: { hook: "", concept: "", direction: null } }))).toEqual({ itemId: null, idea: "Behind the oven", briefed: false, project: null, projectBy: null });
  });

  it("is on every outcome item, matched to the same planned video", () => {
    const o = buildPlanOutcome(plan, [], [], sources, NOW);
    expect(o.items.map((i) => i.origin?.idea)).toEqual(["h", "h", "h", "h"]); // the link record's title: title, else hook, else concept
  });
});
