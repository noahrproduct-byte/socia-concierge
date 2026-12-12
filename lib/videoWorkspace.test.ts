import { describe, expect, it } from "vitest";
import { findVideoPost, filmingDifficulty, editorHandoffOf, fitPlanGuide, keptChecks, planHand, shotCheckKeys, planItemOf, PLAN_GUIDE_MAX, sanitizeDirection, sanitizeLesson, sanitizeRef, sanitizeSegments, sanitizeSources, SEGMENTS_MAX, sanitizePlan, isPlanChange, forKeeping, keptResearch, provenRef, refNumbers, researchFolder, researchKey, researchToPrune, withViewerTokens, workspaceStoreKey, RESEARCH_KEEP, RESEARCH_TTL_MS, type WsResearch } from "./videoWorkspace";

const raw = {
  title: "Dough to first slice", objective: "Show the signature pizza", audience: "Local diners", seconds: 28, platform: "Instagram", format: "Reel", direction: "Fast-paced food Reel",
  hook: { visual: "Cheese pull from a fresh slice", say: "", text: "This is why they come back", sound: "Crunch of the crust" },
  script: "Dough at six. Sauce by hand. Out at nine hundred degrees.",
  shots: [{ from: 0, to: 2, film: "Cheese pull, close up", angle: "eye level", move: "slow pull back", say: "", text: "This is why they come back", edit: "hard cut on the beat" }, { from: 2, to: 8, film: "Hands stretch the dough", angle: "top down", move: "static", say: "Dough at six.", text: "", edit: "speed ramp" }],
  editing: "Cuts every 2 seconds", music: "Upbeat Italian", voiceover: "", caption: "Our signature pie. Come by Friday.", hashtags: ["pizza", "#hermitagetn"], cta: "Come by Friday", postTime: "x",
};

describe("video workspace", () => {
  it("keeps a plan bounded and cleans hashtags and dashes", () => {
    const p = sanitizePlan({ ...raw, editing: "Cuts every 2 seconds — on the beat" })!;
    expect(p.hashtags).toEqual(["#pizza", "#hermitagetn"]);
    expect(p.editing).toBe("Cuts every 2 seconds, on the beat");
    expect(p.shots).toHaveLength(2);
    expect(sanitizePlan({ title: "x", shots: [] })).toBeNull();
  });
  it("hands the editor the plan, never a link or a reference's numbers", () => {
    const { prompt, guide } = editorHandoffOf(sanitizePlan(raw)!, "  Show how we make our signature pizza  ");
    // The person's idea goes as their own words; the plan only as SOCIA's guidance.
    expect(prompt).toBe("Show how we make our signature pizza");
    // The length is where the shots end (here 8 s), the same as the plan's header shows.
    expect(guide).toContain('SOCIA\'s production plan for this video: reel, about 8 seconds, "Dough to first slice".');
    expect(guide).toContain('Open on: Cheese pull from a fresh slice On screen first: "This is why they come back"');
    expect(guide).toContain("- 0:02 to 0:08: Hands stretch the dough Said: \"Dough at six.\". Edit: speed ramp");
    expect(guide).toContain("The words, as written:\nDough at six.");
    expect(guide).not.toMatch(/https?:|views|x their usual/);
    expect(editorHandoffOf(sanitizePlan(raw)!, " ").prompt).toBeNull();
  });
  it("names the edits the editor can't do before the shots, and keeps the plan within the editor's limit", () => {
    const p = sanitizePlan({ ...raw, shots: [{ ...raw.shots[0], ops: ["cut", "speed_ramp", "bogus"] }, { ...raw.shots[1], ops: ["quick_cuts", "text"] }] })!;
    expect(p.shots[0].ops).toEqual(["cut", "speed_ramp"]);
    const { guide } = editorHandoffOf(p, "idea");
    expect(guide).toMatch(/Not done in this editor[^\n]*speed ramp \(shot 1\); very quick cuts \(under a second\) \(shot 2\)/);
    expect(guide.indexOf("Not done in this editor")).toBeLessThan(guide.indexOf("Shots in order"));
    expect(guide).toContain("(cut, trim and order the shots)");
    const sped = editorHandoffOf(sanitizePlan({ ...raw, shots: [{ ...raw.shots[0], ops: ["speed"] }] })!, "idea").guide;
    expect(sped).toMatch(/Only partly possible in this editor: slow motion or speed up a shot \(shot 1\): Whole shots only/);
    expect(sped).not.toMatch(/Not done in this editor/);
    const long = sanitizePlan({ ...raw, script: "Line. ".repeat(250), shots: Array.from({ length: 14 }, (_, k) => ({ ...raw.shots[1], from: k * 2, to: k * 2 + 2, film: `Shot number ${k} of the dough being stretched by hand on the bench` })) })!;
    expect(editorHandoffOf(long, "idea").guide.length).toBeLessThanOrEqual(PLAN_GUIDE_MAX);
  });
  it("opens a plan kept from before the new fields", () => {
    const p = sanitizePlan(raw)!;
    expect(p).toMatchObject({ recording: "", captions: "", graphics: "", wholeOps: [] });
    expect(p.shots.every((x) => Array.isArray(x.ops) && x.ops.length === 0)).toBe(true);
  });
  it("adds to the weekly plan as the person's own post, on the chosen day", () => {
    const item = planItemOf(sanitizePlan(raw)!, "Friday");
    expect(item).toMatchObject({ day: "Friday", source: "own", format: "Reel", title: "Dough to first slice", hook: "This is why they come back" });
    expect((item.beats as unknown[]).length).toBe(2);
  });
  it("keeps only directions it can show and refs it knows", () => {
    const d = sanitizeDirection({ title: "Cinematic", concept: "Slow close-ups", seconds: 300, refKeys: ["a", "zzz"] }, 1, new Set(["a"]))!;
    expect(d).toMatchObject({ id: "B", seconds: 90, refKeys: ["a"], recommended: false });
    expect(sanitizeDirection({ title: "" }, 0, new Set())).toBeNull();
    expect(isPlanChange("hook")).toBe(true);
    expect(isPlanChange("go viral")).toBe(false);
  });
});

describe("what a reference's numbers say (P27.1)", () => {
  it("counts a video as proven only against the creator's usual", () => {
    expect(provenRef({ multiplier: 15.1 })).toBe(true);
    expect(provenRef({ multiplier: 1.4 })).toBe(false);
    expect(provenRef({ multiplier: null })).toBe(false);
  });
  it("says when views can't be compared, and names a YouTube channel's average", () => {
    expect(refNumbers({ views: 1100, multiplier: null, basis: "views" })).toBe("1.1K views, no usual to compare with");
    expect(refNumbers({ views: 35_700, multiplier: 3.2, basis: "channel average" })).toBe("35.7K views, 3.2x the channel's average");
    expect(refNumbers({ views: 6_500_000, multiplier: 15.1, basis: "views" })).toBe("6.5M views, 15.1x their usual views");
    expect(refNumbers({ views: null, multiplier: null, basis: "views" })).toBe("Views not shared");
  });
});

describe("kept per brand (P27.1)", () => {
  it("keeps each brand's workspace under its own key", () => {
    expect(workspaceStoreKey("owner.ws-a")).not.toBe(workspaceStoreKey("owner.ws-b"));
    expect(workspaceStoreKey("owner.default")).toContain("owner.default");
  });
});

describe("research kept in storage for a day (P27.1)", () => {
  const ref = { key: "r1", url: "https://www.instagram.com/reel/X/", platform: "instagram" as const, creator: "@a", thumb: null, views: 10, multiplier: 3, basis: "views", format: "Reel", caption: "c", why: "w", adapt: [], video: "https://scontent.cdninstagram.com/v.mp4", refToken: "signed-for-viewer-1" };
  const seg = { title: "Hook", from: 0, to: 4, footage: "You to camera", edit: "Punch in", text: "", details: null };
  const v: WsResearch = { refs: [ref], learned: [], directions: [{ id: "A", title: "T", concept: "C", hook: "", seconds: 4, filming: "", editing: "", why: "", refKeys: [], recommended: true, segments: [seg] }], note: null, sources: null };
  const now = Date.parse("2026-12-01T12:00:00Z");

  it("keys the same idea the same way, ignoring case and spaces, and a changed brand profile differently", () => {
    expect(researchKey("Day 1 of 30  scaling", "Socia")).toBe(researchKey("day 1 of 30 scaling ", "Socia"));
    expect(researchKey("Day 1 of 30", "Socia")).not.toBe(researchKey("Day 1 of 30", "Salvo's Pizza"));
  });
  it("keeps each brand in its own folder under the owner", () => {
    expect(researchFolder("owner-1", "ws-a")).toBe("owner-1/plan-research/ws-a");
    expect(researchFolder("owner-1", null)).toBe("owner-1/plan-research/default");
    expect(researchFolder("owner-1", "ws-a")).not.toBe(researchFolder("owner-1", "ws-b"));
  });
  it("never keeps a link signed for one viewer, and signs it again for whoever reads it", () => {
    const kept = forKeeping(v);
    expect(kept.refs[0]).not.toHaveProperty("refToken");
    expect(kept.refs[0].video).toBe(ref.video);
    const forTwo = withViewerTokens(kept, (video) => `signed-for-viewer-2:${video.length}`);
    expect(forTwo.refs[0].refToken).toMatch(/^signed-for-viewer-2/);
    expect(withViewerTokens(kept, () => null).refs[0].refToken).toBeNull();
  });
  it("reads back fresh research only", () => {
    const file = { at: new Date(now).toISOString(), v: forKeeping(v) };
    expect(keptResearch(file, now + 3600_000)?.directions).toHaveLength(1);
    expect(keptResearch(file, now + RESEARCH_TTL_MS + 1)).toBeNull();
    expect(keptResearch({ at: 3, v }, now)).toBeNull();
    expect(keptResearch(null, now)).toBeNull();
  });
  it("cleans a kept file like anything from a browser: malformed and unsafe entries never reach the page", () => {
    const file = { at: new Date(now).toISOString(), v: { refs: [null, { url: "javascript:alert(1)" }, { url: "https://www.youtube.com/shorts/A", thumb: "data:x", video: "http://x", adapt: "no" }], directions: [{ title: "T", concept: "C", refKeys: ["https://www.youtube.com/shorts/A", "bad"], segments: [{ title: "Hook", from: 0, to: 3, footage: "You", edit: "" }] }, null], note: 5 } };
    const r = keptResearch(file, now)!;
    expect(r.refs).toHaveLength(1);
    expect(r.refs[0]).toMatchObject({ url: "https://www.youtube.com/shorts/A", thumb: null, adapt: [] });
    expect(r.refs[0]).not.toHaveProperty("video");
    expect(r.directions).toHaveLength(1);
    expect(r.directions[0].refKeys).toEqual(["https://www.youtube.com/shorts/A"]);
    expect(r.note).toBeNull();
    expect(keptResearch({ at: new Date(now).toISOString(), v: { refs: [], directions: [{}] } }, now)).toBeNull();
  });
  it("prunes the stale and everything beyond the newest few", () => {
    const files = Array.from({ length: RESEARCH_KEEP + 3 }, (_, i) => ({ name: `k${i}.json`, at: new Date(now - i * 60_000).toISOString() }));
    files.push({ name: "old.json", at: new Date(now - RESEARCH_TTL_MS - 1).toISOString() }, { name: "undated.json", at: null as unknown as string });
    const drop = researchToPrune(files, now);
    expect(drop).toContain("old.json");
    expect(drop).toContain("undated.json");
    expect(drop).toContain(`k${RESEARCH_KEEP + 2}.json`);
    expect(drop).not.toContain("k0.json");
    expect(files.length - drop.length).toBe(RESEARCH_KEEP);
  });
});

describe("a direction keeps the references it builds on (P27.1)", () => {
  it("keeps full-length reference links, which are longer than 40 characters", () => {
    const key = "https://www.instagram.com/reel/DAbCdEfGhIjKlMnOp/";
    const d = sanitizeDirection({ title: "T", concept: "C", refKeys: [key] }, 0, new Set([key]));
    expect(d?.refKeys).toEqual([key]);
  });
});

describe("timelines, lessons and sources (P27 redesign, 2026-12-02)", () => {
  it("lays segments end to end in time order, each at least a second, at most seven", () => {
    const g = sanitizeSegments([
      { title: "Goal", from: 20, to: 30, footage: "Text on black", edit: "Animated type", text: "$10,000 MRR" },
      { title: "Hook", from: 0, to: 4, footage: "You to camera", edit: "Punch in" },
      { title: "Plan", from: 4, to: 4, footage: "Notes app", edit: "Screen recording" },
      { title: "", from: 5, to: 9, footage: "dropped: no title", edit: "" },
    ]);
    expect(g.map((x) => [x.title, x.from, x.to])).toEqual([["Hook", 0, 4], ["Plan", 4, 5], ["Goal", 5, 30]]);
    const long = sanitizeSegments([{ title: "A", from: 0, to: 80, footage: "x", edit: "" }, { title: "B", from: 80, to: 100, footage: "x", edit: "" }, { title: "C", from: 100, to: 120, footage: "x", edit: "" }]);
    expect(long.map((x) => [x.from, x.to])).toEqual([[0, 80], [80, 90]]);
    expect(sanitizeSegments(Array.from({ length: 12 }, (_, i) => ({ title: `P${i}`, from: i, to: i + 1, footage: "x", edit: "" })))).toHaveLength(SEGMENTS_MAX);
  });
  it("keeps a segment's details only when it has some, cut to size and without dashes", () => {
    const [a, b] = sanitizeSegments([
      { title: "Hook", from: 0, to: 3, footage: "You", edit: "", details: { say: "Day 1 \u2014 here we go", framing: "Chest up" } },
      { title: "End", from: 3, to: 6, footage: "You", edit: "", details: { say: "" } },
    ]);
    expect(a.details).toMatchObject({ say: "Day 1, here we go", framing: "Chest up", film: "" });
    expect(b.details).toBeNull();
  });
  it("takes a direction's length from its timeline", () => {
    const d = sanitizeDirection({ title: "Founder challenge", concept: "A direct update", seconds: 80, segments: [{ title: "Hook", from: 0, to: 4, footage: "You", edit: "" }, { title: "CTA", from: 4, to: 35, footage: "You", edit: "" }] }, 0, new Set())!;
    expect(d.seconds).toBe(35);
    expect(d.hook).toBe("You");
  });
  it("keeps lessons only for known areas, with references it knows", () => {
    expect(sanitizeLesson({ area: "hook", insight: "Open on the day number", apply: "Say it first", refKeys: ["a", "zzz"] }, new Set(["a"]))).toEqual({ area: "hook", insight: "Open on the day number", apply: "Say it first", refKeys: ["a"] });
    expect(sanitizeLesson({ area: "virality", insight: "x", refKeys: ["a"] }, new Set(["a"]))).toBeNull();
    expect(sanitizeLesson({ area: "editing", insight: "Short cuts", refKeys: ["a"] }, new Set(["a"]))).toBeNull();
    expect(sanitizeLesson({ area: "hook", insight: "Opens on the number", refKeys: ["zzz"] }, new Set(["a"]))).toBeNull();
    expect(sanitizeLesson({ area: "hook", insight: "" }, new Set())).toBeNull();
  });
  it("cleans the sources line", () => {
    expect(sanitizeSources({ youtube: ["a", 3], instagram: ["@x"], followed: 4.6, read: -2, missed: ["YouTube search didn't answer just now."] }))
      .toEqual({ youtube: ["a"], instagram: ["@x"], followed: 5, read: 0, missed: ["YouTube search didn't answer just now."] });
    expect(sanitizeSources(null)).toBeNull();
  });
  it("marks a reference direct unless it is an inspiration, and as read from its caption unless watched", () => {
    const base = { url: "https://youtube.com/shorts/x", platform: "youtube" };
    expect(sanitizeRef(base)).toMatchObject({ kind: "direct", known: "caption", likes: null });
    expect(sanitizeRef({ ...base, kind: "inspiration", technique: "a countdown", likes: 40 })).toMatchObject({ kind: "inspiration", technique: "a countdown", likes: 40 });
  });
  it("researches again rather than show kept research without timelines", () => {
    const now = Date.parse("2026-12-02T12:00:00Z");
    const old = { at: "2026-12-02T10:00:00Z", v: { refs: [], directions: [{ id: "A", title: "T", concept: "C" }], note: null } };
    expect(keptResearch(old, now)).toBeNull();
    const fresh = { at: "2026-12-02T10:00:00Z", v: { refs: [{ key: "k", url: "https://youtube.com/shorts/k", platform: "youtube" }], learned: [{ area: "hook", insight: "x", apply: "", refKeys: ["k"] }, { area: "hook", insight: "again", apply: "", refKeys: ["k"] }], directions: [{ id: "A", title: "T", concept: "C", segments: [{ title: "Hook", from: 0, to: 4, footage: "You", edit: "" }] }], note: null, sources: { youtube: ["q"], instagram: [], followed: 0, read: 12, missed: [] } } };
    const kept = keptResearch(fresh, now)!;
    expect(kept).toMatchObject({ learned: [{ area: "hook", insight: "x" }], sources: { read: 12 }, directions: [{ seconds: 4 }] });
    expect(kept.learned).toHaveLength(1);
  });

  it("gives the editor every by-hand edit, the ones it can't name included, and the whole video's", () => {
    const p = sanitizePlan({ ...raw, graphics: "Logo sting at the end", wholeOps: ["captions", "color"], shots: [{ ...raw.shots[0], edit: "split screen with the menu", ops: ["other"] }, { ...raw.shots[1], ops: ["cut"] }] })!;
    const { guide } = editorHandoffOf(p, "idea");
    expect(guide).toMatch(/Not done in this editor[^\n]*the graphics \("Logo sting at the end"\); shot 1's "split screen with the menu"/);
    expect(guide).toMatch(/Only partly possible in this editor: colour grade \(the whole video\)/);
    expect(planHand(p, "hand").map((h) => [h.op, h.shots])).toEqual([["other", [0, 1]]]);
  });
  it("shortens the plan, never the general guide or the settings after it, to fit the editor's limit", () => {
    const tail = "General guide. Settings SOCIA suggests for this footage: fast pace, bold captions.";
    const build = (plan: string | null) => ({ guide: plan ? `${plan}\n\n${tail}` : tail });
    const out = fitPlanGuide("Shot. ".repeat(400), build, 2000);
    expect(out.guide.length).toBeLessThanOrEqual(2000);
    expect(out.guide.endsWith(tail)).toBe(true);
    expect(fitPlanGuide("short plan", build, 2000).guide).toBe(`short plan\n\n${tail}`);
  });
  it("keeps checklist ticks on the shots a change kept, one tick for each shot even with the same words", () => {
    const p = sanitizePlan({ ...raw, recording: "Phone on a tripod" })!;
    const keys = shotCheckKeys(p.shots);
    const ticks = [...keys, "setup", "voice"];
    const rewritten = sanitizePlan({ ...raw, recording: "Phone on a tripod", shots: [raw.shots[0], { ...raw.shots[1], film: "Hands fold the box" }] })!;
    expect(keptChecks(ticks, rewritten)).toEqual([keys[0], "setup"]);
    const twins = shotCheckKeys([{ film: "You talking to camera" }, { film: "B-roll" }, { film: "You talking to camera" }]);
    expect(new Set(twins).size).toBe(3);
  });
  it("never names an edit off the list that has no words", () => {
    const p = sanitizePlan({ ...raw, graphics: "", wholeOps: ["other"], shots: [{ ...raw.shots[0], edit: "", ops: ["other"] }, raw.shots[1]] })!;
    expect(planHand(p, "hand")).toEqual([]);
    expect(editorHandoffOf(p, "idea").guide).not.toMatch(/Not done in this editor/);
  });
});

describe("Help me make a video: the idea cards", () => {
  it("says how hard an idea is to film from its parts, never as a score", () => {
    const parts = (n: number) => ({ segments: Array.from({ length: n }, (_, k) => ({ title: `p${k}` })) });
    expect(filmingDifficulty(parts(0))).toBe("Easy to film");
    expect(filmingDifficulty(parts(3))).toBe("Easy to film");
    expect(filmingDifficulty(parts(4))).toBe("A bit more work: about 4 parts");
    expect(filmingDifficulty(parts(7))).toBe("More work: about 7 parts");
  });
});

describe("Help me make a video: its weekly plan post is found, never made twice", () => {
  it("finds the post by its id, or the same own video's post by title, and nothing else", () => {
    const items = [{ id: "a", source: "own", title: "Dough" }, { id: "b", source: "plan", title: "Dough" }];
    expect(findVideoPost(items, "b", null)?.id).toBe("b");
    expect(findVideoPost(items, null, "Dough")?.id).toBe("a");
    expect(findVideoPost(items, "zzz", null)).toBeUndefined();
    expect(findVideoPost(items, null, "Other")).toBeUndefined();
  });
});

