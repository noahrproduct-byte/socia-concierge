import { describe, expect, it } from "vitest";
import { commit, kindNamed, makeChange, maySaveNow, postsNamed, undo, valueOf, type BrandState, type ChangeField, type Made } from "./changes";
import { managerLines, readMemory, remember, REMEMBER_MAX, UNDO_MAX } from "./memory";
import { brandContext } from "../prompt";
import { brandLines } from "../brandBrief";
import { discoveryMessage } from "../autopilot/discover";
import { EMPTY_MEMORY } from "../autopilot/types";
import { brandVoiceFrom } from "../commentBrand";
import { strategyLines, type GrowthStrategy } from "../strategy";
import { defaultMix } from "../planMix";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const strategy: GrowthStrategy = {
  v: 1, primary_objective: "Gain followers", secondary_objectives: [], audience: "Students", pillars: [{ name: "Behind the counter", why: "Your Reels from the kitchen do best." }, { name: "Menu", why: "It is what you sell." }],
  frequency: { posts_per_week: 3, why: "Your time allows it." }, experiments: [], priorities: ["Film on Mondays"], milestones: [], based_on: [], generated_at: "2026-12-01T00:00:00.000Z", edited_at: null,
};
const base = (): BrandState => ({
  niche: "Restaurant", brand_name: "Nonna's", goals: "Gain followers",
  detail: { voice: "Casual", avoid: "cheap", growth: { main_goal: "followers", other_goals: ["bookings_orders"], audience: { who: "Students", where: "local" }, routine: { post_days: 3, formats: ["talking_head", "tutorials"] } }, strategist: { frequency: "3 posts / week", formats: ["Reels"] }, strategy },
});
let n = 0;
const change = (s: BrandState, f: ChangeField, v: string, now = NOW) => {
  const c = makeChange(s, f, v, now, `r${++n}`);
  if (!c.ok) throw new Error(c.why);
  return commit(s, c as Made, "chat", now, `l${n}`);
};

describe("a change reaches every place that holds it", () => {
  it("posting frequency moves the target, the strategy and the older setting together", () => {
    const { state, entry } = change(base(), "posts", "5");
    expect(state.detail.growth?.routine).toMatchObject({ post_days: 5, post_days_since: "2026-12-16", formats: ["talking_head", "tutorials"] });
    expect(state.detail.strategy?.frequency.posts_per_week).toBe(5);
    expect(state.detail.strategist?.frequency).toBe("4–5 posts / week");
    expect([entry.from, entry.to]).toEqual(["3", "5"]);
    // the next plan is that many posts
    const mix = defaultMix({ lastPlan: [{}, {}, {}], target: state.detail.growth?.routine?.post_days });
    expect(mix.onCamera + mix.animated).toBe(5);
    expect(strategyLines(state.detail.strategy)).toContain("Posts a week: 5");
  });
  it("the audience and the main goal change in the strategy too", () => {
    const a = change(base(), "audience", "Families in Hermitage").state;
    expect([a.detail.growth?.audience, a.detail.strategy?.audience]).toEqual([{ who: "Families in Hermitage", where: "local" }, "Families in Hermitage"]);
    const g = change(base(), "main_goal", "Increase bookings or orders").state;
    expect(g.detail.growth).toMatchObject({ main_goal: "bookings_orders", other_goals: [] });
    expect([g.detail.strategy?.primary_objective, g.goals]).toEqual(["Increase bookings or orders", "Increase bookings or orders"]);
    expect(change({ ...base(), goals: "Open a second shop by May" }, "main_goal", "views").state.goals).toBe("Open a second shop by May");
  });
  it("a disliked kind of video also leaves the list of videos they make", () => {
    const { state } = change(base(), "dislike", "talking-head videos");
    expect(state.detail.growth?.routine?.formats).toEqual(["tutorials"]);
    expect([kindNamed("tutorial videos"), kindNamed("promotional videos")]).toEqual(["tutorials", null]);
  });
  it("pillars keep the reason they already had", () => {
    const { state } = change(base(), "pillars", "Behind the counter\nCustomer stories: people ask for them");
    expect(state.detail.strategy?.pillars).toEqual([{ name: "Behind the counter", why: "Your Reels from the kitchen do best." }, { name: "Customer stories", why: "people ask for them" }]);
    expect(state.detail.strategy?.edited_at).toBe(NOW.toISOString());
  });
  it("leaves everything else as it was", () => {
    const { state } = change(base(), "creative", "More cinematic: slow pushes, natural light");
    const { manager, ...rest } = state.detail;
    expect(rest).toEqual(base().detail);
    expect(readMemory(manager).creative).toContain("cinematic");
  });
});

describe("what can't be saved says so", () => {
  it.each([["posts", "14"], ["posts", "more"], ["main_goal", "World peace"], ["brand_name", "  "], ["video_kinds", "cat videos"], ["dislike", ""], ["forget", "something never said"], ["pillars", ""]] as [ChangeField, string][])("%s = %s", (f, v) => {
    expect(makeChange(base(), f, v, NOW, "x").ok).toBe(false);
  });
  it("does not call the same value a change", () => {
    expect(makeChange(base(), "voice", "Casual", NOW, "x")).toMatchObject({ ok: false, same: true });
    expect(makeChange(base(), "posts", "3", NOW, "x")).toMatchObject({ ok: false, same: true });
  });
  it("needs a saved strategy for pillars and priorities", () => {
    const s = base(); delete s.detail.strategy;
    expect(makeChange(s, "pillars", "Recipes", NOW, "x")).toMatchObject({ ok: false });
    expect(makeChange(s, "posts", "4", NOW, "x").ok).toBe(true);
  });
});

describe("undo", () => {
  it("puts back exactly what was there, for every kind of change", () => {
    for (const [f, v] of [["posts", "5"], ["audience", "Families"], ["main_goal", "views"], ["dislike", "talking-head videos"], ["pillars", "Recipes"], ["direction", "Behind the scenes"], ["niche", "Pizzeria"], ["topics", "Sourdough"]] as [ChangeField, string][]) {
      const before = base(), { state, entry } = change(before, f, v);
      const r = undo(state, entry.id, NOW);
      if (!r.ok) throw new Error(`${f}: ${r.why}`);
      const { manager, strategy: st, strategist, ...rest } = r.state.detail;
      const { strategy: st0, strategist: sg0, ...rest0 } = before.detail;
      expect({ ...r.state, detail: rest }, f).toEqual({ ...before, detail: rest0 });
      expect({ ...st, edited_at: null }, f).toEqual(st0);
      expect(strategist, f).toEqual(sg0);
      expect(readMemory(manager).remembered ?? [], f).toEqual([]);
      expect(readMemory(manager).log?.[0].undone, f).toBe(NOW.toISOString());
    }
  });
  it("still undoes after the database gave the saved row back with its keys in another order", () => {
    // jsonb keeps keys by length, then by letter: {id, kind, text, at} is read back as {at, id, kind, text}.
    const jsonb = (v: unknown): unknown => Array.isArray(v) ? v.map(jsonb) : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, x]) => [k, jsonb(x)])) : v;
    for (const [f, v] of [["like", "behind-the-scenes videos"], ["dislike", "talking-head videos"], ["rule", "show the oven"], ["pillars", "Recipes"], ["posts", "5"], ["audience", "Families"]] as [ChangeField, string][]) {
      const { state, entry } = change(base(), f, v);
      const r = undo(jsonb(state) as BrandState, entry.id, NOW);
      expect(r.ok, f).toBe(true);
      expect(r.ok && (readMemory(r.state.detail.manager).remembered ?? []), f).toEqual([]);
    }
  });
  it("refuses once the same thing was changed again, and twice", () => {
    const a = change(base(), "voice", "Warm"), b = change(a.state, "voice", "Bold");
    expect(undo(b.state, a.entry.id, NOW)).toMatchObject({ ok: false });
    const back = undo(b.state, b.entry.id, NOW);
    expect(back.ok && valueOf(back.state, "voice")).toBe("Warm");
    expect(back.ok && undo(back.state, b.entry.id, NOW)).toMatchObject({ ok: false, same: true });
  });
  it("keeps the log small", () => {
    let s = base();
    for (let i = 0; i < 45; i++) s = change(s, "voice", `Voice ${i}`).state;
    const log = readMemory(s.detail.manager).log!;
    expect([log.length, log.filter((l) => l.patches).length]).toEqual([30, UNDO_MAX]);
  });
});

describe("what is saved at once and what waits for approval", () => {
  const msg = "I don't like these promotional videos.";
  it("saves a clear wish in the customer's own words", () => {
    expect(maySaveNow("dislike", "promotional videos", "don't like these promotional videos", msg)).toBe(true);
    expect(maySaveNow("creative", "More cinematic", "make our content more cinematic", "Make our content more cinematic.")).toBe(true);
    expect(maySaveNow("posts", "5", "post five times a week", "Let's post five times a week")).toBe(true);
  });
  it("never saves a number, a quote or a wish the customer didn't give", () => {
    expect(maySaveNow("posts", "5", "let's post more frequently", "Let's post more frequently")).toBe(false);
    expect(maySaveNow("dislike", "music", "I hate music in videos", msg)).toBe(false);
    expect(maySaveNow("dislike", "promotional videos", "", msg)).toBe(false);
  });
  it("treats a question as a question", () => {
    expect(maySaveNow("creative", "Cinematic", "make our videos more cinematic", "Should we make our videos more cinematic?")).toBe(false);
    expect(maySaveNow("posts", "5", "post five times a week", "What if we post five times a week?")).toBe(false);
  });
  it("always asks before changing course", () => {
    for (const f of ["main_goal", "audience", "positioning", "pillars", "direction", "priorities", "niche"] as ChangeField[]) expect(maySaveNow(f, "Families", "target families instead", "Target families instead"), f).toBe(false);
  });
  it("reads the number of posting days", () => expect([postsNamed("every day"), postsNamed("three times a week"), postsNamed("more often")]).toEqual([[7], [3], []]));
});

describe("memory", () => {
  it("replaces the same thing said again, also when they changed their mind", () => {
    const a = remember([], "dislike", "Promotional videos", NOW, "a");
    expect(remember(a, "like", "promotional content", NOW, "b")).toMatchObject([{ id: "b", kind: "like" }]);
  });
  it("is bounded and survives nonsense", () => {
    let l: ReturnType<typeof remember> = [];
    for (let i = 0; i < 60; i++) l = remember(l, "like", `Topic ${i}`, NOW, `i${i}`);
    expect(l).toHaveLength(REMEMBER_MAX);
    for (const x of [null, "x", [], { remembered: [{}, 3], log: "no" }]) expect(readMemory(x)).toEqual({ v: 1 });
    expect(managerLines(null)).toEqual([]);
  });
});

describe("a saved preference reaches every writer", () => {
  let s = change(base(), "dislike", "talking-head videos").state;
  s = change(s, "creative", "Cinematic, natural light").state;
  s = change(s, "direction", "Show how the food is made").state;
  const all = (t: string) => { expect(t).toContain("talking-head videos"); expect(t).toContain("Cinematic, natural light"); expect(t).toContain("Show how the food is made"); };
  it("plans, ideas, scripts, captions for clips and video edits (brandContext)", () => {
    all(brandContext(s.detail));
    expect(brandContext(s.detail)).not.toContain("Content they make: talking-head");
  });
  it("animated posts and Discover adaptations (brandLines)", () => all(brandLines({ niche: "Restaurant", manager: s.detail.manager }).join("\n")));
  it("Autopilot", () => all(discoveryMessage({ observations: [], existing: [], made: [], plan: [], memory: EMPTY_MEMORY, preferences: { contentTypes: [], platforms: [], reuse: "never" }, business: { niche: null, goals: null }, learned: [], told: managerLines(s.detail.manager) }, [])));
  it("comment replies", () => expect(brandVoiceFrom({ brand_detail: s.detail }, null).notes).toContain("Not wanted: talking-head videos"));
  it("says nothing for a brand that told SOCIA nothing", () => expect(brandContext(base().detail)).not.toMatch(/customer told SOCIA/));
});
