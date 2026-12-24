import { describe, expect, it } from "vitest";
import { evaluateExperiment, experimentPlatform, onOnePlatform, experimentsEvidence, type ExperimentTest } from "../experiments";
import { measureDestination, resultLine } from "../postResults";
import type { Opportunity } from "../intel/opportunities";
import { routeOf } from "../manager/route";
import { wantsNumbers } from "../manager/converse";
import { growthLines } from "./lines";
import { atOneWeek, clearlyHigher, cutShort, followerChange, growthState, postNumbers, type PostNumbers, type ReelReading } from "./state";
import { lessonsFrom, type LessonRow } from "./lessons";
import { alreadyTested, standingOf, testsView } from "./tests";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const DAY = 86_400_000;
const ago = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
/** Posts at these ages (days) with these views. */
const posts = (rows: [number, number | null][], o: Partial<PostNumbers> = {}): PostNumbers[] => rows.map(([d, v], i) => ({ platform: "instagram", id: `p${i}-${d}`, at: ago(d), reel: true, numbers: { views: v }, ...o }));
const recentAges = [5, 9, 13, 17, 21], beforeAges = [35, 39, 43, 47, 51];
const set = (recent: number[], before: number[]) => posts([...recent.map((v, i): [number, number] => [recentAges[i], v]), ...before.map((v, i): [number, number] => [beforeAges[i], v])]);
const state = (p: PostNumbers[], o: Partial<Parameters<typeof growthState>[0]> = {}) => growthState({ goal: "views", posts: p, readings: [], followers: null, now: NOW, historyDays: 365, ...o });

describe("growthState", () => {
  it("calls growth when the typical post rose and most posts agree", () => {
    const [t] = state(set([1300, 1400, 1250, 1500, 1350], [1000, 950, 1050, 1000, 990])).trends;
    expect(t).toMatchObject({ number: "views", basis: "total", direction: "up", recent: 1350, before: 1000, recentPosts: 5, beforePosts: 5 });
    expect(t.line).toContain("Views on a typical Instagram post: 1,350 lately, 1,000 in the four weeks before that (5 and 5 posts, a small sample).");
  });

  it("does not let one viral post look like growth", () => {
    const [t] = state(set([90_000, 1000, 980, 1010, 990], [1000, 950, 1050, 1000, 990])).trends;
    expect(t.direction).toBe("steady");
  });

  it("stays quiet about a move no wider than the posts' own spread", () => {
    const [t] = state(set([1900, 700, 1500, 600, 1300], [1000, 1600, 500, 1800, 650])).trends;
    expect(t.direction).not.toBe("up");
    expect(clearlyHigher([6, 7, 8, 9, 10], [1, 2, 3, 4, 5])).toBe(true);
    expect(clearlyHigher([3, 4, 5, 6, 7], [2, 3, 4, 5, 6])).toBe(false);
  });

  it("calls growth on an unchanged account about one time in twenty, not one in five", () => {
    let seed = 7, ups = 0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const post = () => Math.round(1000 * Math.exp(0.6 * Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd())));
    const five = () => [post(), post(), post(), post(), post()];
    for (let i = 0; i < 2000; i++) if (state(set(five(), five())).trends[0]?.direction === "up") ups++;
    expect(ups / 2000).toBeLessThan(0.07);
  });

  it("gives the true reason when there is nothing to compare", () => {
    expect(state(posts([[0.5, 10], [1, 10], [2, 10]])).gap).toContain("need three days for their numbers to settle");
    const daily = posts(Array.from({ length: 20 }, (_, i): [number, number] => [i, 100]), { platform: "tiktok" });
    expect(state(daily, { readable: { tiktok: 20 } }).gap).toContain("can read only your latest 20 posts on TikTok");
    expect(cutShort(Array.from({ length: 20 }, (_, i) => ago(i)), 20, NOW)).toBe(20);
    expect(cutShort([ago(1), ago(2)], 20, NOW)).toBeNull();
    expect(cutShort(Array.from({ length: 20 }, (_, i) => ago(i * 5)), 20, NOW)).toBeNull();
  });

  it("never calls a fall from running totals, because older posts had longer", () => {
    const [t] = state(set([500, 450, 520, 480, 510], [1000, 950, 1050, 1000, 990])).trends;
    expect(t.direction).toBe("unclear");
    expect(t.line).toContain("may not be a fall");
  });

  it("compares Reels a week after posting when it kept the readings, and can then call a fall", () => {
    const own = set([500, 450, 520, 480, 510], [1000, 950, 1050, 1000, 990]).map((p) => ({ ...p, at: ago((NOW.getTime() - Date.parse(p.at!)) / DAY + 5) }));
    const readings: ReelReading[] = own.flatMap((p, i) => [3, 7.2, 20].map((age) => ({ media_id: p.id, posted_at: p.at!, retrieved_at: new Date(Date.parse(p.at!) + age * DAY).toISOString(), views: age === 7.2 ? (i < 5 ? 400 : 800) : 9_999, reach: null, comments: null, saved: null, shares: null })));
    const [t] = state(own, { readings }).trends;
    expect(t).toMatchObject({ basis: "same_age", recent: 400, before: 800, direction: "down" });
  });

  it("reads nothing into too few posts, missing numbers or tiny counts, and says what is short", () => {
    const few = state(posts([[5, 100], [9, 100], [35, 100]]));
    expect(few.trends).toEqual([]);
    expect(few.gap).toContain("On Instagram it has 2 and 1");
    expect(state(set([1, 2, 3, 2, 1], [1, 1, 2, 1, 1])).trends).toEqual([]);
    expect(state(posts([...recentAges, ...beforeAges].map((d): [number, null] => [d, null]))).trends).toEqual([]);
    expect(state([]).gap).toContain("hasn't read any posts");
  });

  it("stays inside the plan's analytics history", () => {
    const s = state(set([1300, 1400, 1250, 1500, 1350], [1000, 950, 1050, 1000, 990]), { historyDays: 30 });
    expect(s.trends).toEqual([]);
    expect(s.gap).toContain("Your plan includes 30");
  });

  it("watches the goal's numbers and says what no platform reports", () => {
    const p = set([1300, 1400, 1250, 1500, 1350], [1000, 950, 1050, 1000, 990]).map((x) => ({ ...x, numbers: { ...x.numbers, shares: 12, saves: 9 } }));
    const s = state(p, { goal: "local_customers" });
    expect(s.trends.map((t) => t.number)).toEqual(["views", "shares", "saves"]);
    expect(s.limit).toContain("can't see who visited");
  });
});

describe("postNumbers", () => {
  it("leaves out collab posts and Trial Reels, and keeps unreported numbers null", () => {
    const out = postNumbers({ ig: [{ id: "a", like_count: 3 }, { id: "b", collab_owner: "other" }, { id: "t" }], fb: [{ id: "f" }], yt: null, tt: null }, new Set(["t"]));
    expect(out.map((p) => p.id)).toEqual(["a", "f"]);
    expect(out[0].numbers).toMatchObject({ views: null, shares: null });
    expect(out[1].numbers.interactions).toBeNull();
    const fb = (p: object) => postNumbers({ fb: [{ id: "f", ...p }] as never })[0].numbers.interactions;
    expect(fb({ shares: 12 })).toBeNull();
    expect(fb({ reactions: 4, comments: 1 })).toBe(5);
  });
});

describe("atOneWeek and followerChange", () => {
  it("takes the reading nearest seven days and skips Reels without one", () => {
    const r = (media_id: string, age: number, views: number): ReelReading => ({ media_id, posted_at: ago(20), retrieved_at: ago(20 - age), views, reach: null, comments: null, saved: null, shares: null });
    const m = atOneWeek([r("a", 6.2, 1), r("a", 7.1, 2), r("a", 8.4, 3), r("b", 2, 9)]);
    expect(m.get("a")?.numbers.views).toBe(2);
    expect(m.has("b")).toBe(false);
  });
  it("needs a week of follower counts", () => {
    expect(followerChange("instagram", [{ day: "2026-12-15", followers: 10 }, { day: "2026-12-18", followers: 20 }])).toBeNull();
    expect(followerChange("instagram", [{ day: "2026-12-18", followers: 20 }, { day: "2026-12-05", followers: null }, { day: "2026-12-08", followers: 12 }])).toMatchObject({ from: 12, to: 20, days: 10 });
  });
});

const tests = (xs: (number | null)[]): ExperimentTest[] => xs.map((m, i) => ({ planId: `p${i}`, planCreatedAt: ago(90 - i * 7), day: "Monday", title: `Test ${i}`, state: m == null ? "scheduled" : "published", platform: "instagram", permalink: null, multiplier: m, early: false, publishedAt: m == null ? null : ago(88 - i * 7) }));
const standing = (xs: (number | null)[]) => standingOf(evaluateExperiment(tests(xs), NOW));

describe("standingOf", () => {
  it("keeps an early lead apart from one that held up", () => {
    expect(standing([1.5, null])).toBe("collecting");
    expect(standing([1.5, 1.4, 1.6])).toBe("promising");
    expect(standing([1.5, 1.4, 1.6, 1.3, 1.5, 1.4])).toBe("confirmed");
    expect(standing([1.0, 1.1, 0.95])).toBe("inconclusive");
    expect(standing([0.6, 0.8, 0.7])).toBe("unsuccessful");
  });
  it("doesn't hold a low number against a post that hasn't had time", () => {
    const low = tests([0.6, 0.8, 0.7]).map((t, i) => ({ ...t, publishedAt: ago(4 + i) }));
    expect(standingOf(evaluateExperiment(low, NOW))).toBe("behind");
    const v = testsView([{ id: "eaaa", hypothesis: "H", status: "running", result: evaluateExperiment(low, NOW) }], [], [], NOW);
    expect(v.active[0].next).toContain("Too soon to drop it");
    // The Strategy page, the plan writer and the Manager's evidence read the same verdict.
    expect(experimentsEvidence([{ id: "eaaa", hypothesis: "H", status: "running", result: evaluateExperiment(low, NOW) }])).not.toMatch(/Not supported|Stop this test/);
    // Once the person ends it, it isn't shown as running.
    const ended = testsView([{ id: "eaaa", hypothesis: "H", status: "stopped", result: evaluateExperiment(low, NOW) }], [], [], NOW);
    expect(ended.active).toEqual([]);
    expect(ended.results[0]).toMatchObject({ standing: "unfinished", next: "It ended below your usual, before the posts had two weeks to collect numbers." });
  });
  it("notices when something that worked stops working", () => {
    expect(standing([1.6, 1.5, 1.7, 1.4, 0.7, 0.6, 0.8])).toBe("fading");
  });
});

describe("the words for a test", () => {
  const view = (xs: (number | null)[]) => { const v = testsView([{ id: "eaaa", hypothesis: "H", status: "running", result: evaluateExperiment(tests(xs), NOW) }], [], [], NOW); return v.active[0] ?? v.results[0]; };
  it("asks for no more posts than the verdict needs", () => {
    expect(view([1.3, null, null]).next).toBe("Post the 2 still waiting.");
    expect(view([1.3, null]).next).toBe("Post the 1 still waiting, then plan 1 more.");
    expect(view([1.3]).next).toBe("Plan 2 more. Your next weekly plan includes them.");
    const out = tests([1.3, 1.2, 1.4]); out[2] = { ...out[2], early: true };
    const v = testsView([{ id: "eaaa", hypothesis: "H", status: "running", result: evaluateExperiment(out, NOW) }], [], [], NOW);
    expect(v.active[0].next).toBe("Wait for the one already out to settle. That takes three days.");
  });
  it("counts what is already settling, and doesn't wait for numbers that won't come", () => {
    const now = (d: number): ExperimentTest => ({ ...tests([null])[0], state: "published", publishedAt: ago(d) });
    const next = (ts: ExperimentTest[]) => testsView([{ id: "eaaa", hypothesis: "H", status: "running", result: evaluateExperiment(ts, NOW) }], [], [], NOW).active[0];
    expect(next([now(1), now(2)]).next).toBe("Plan 1 more. Your next weekly plan includes it.");
    expect(next([now(40), now(41), now(42)]).next).toBe("Plan 3 more. Your next weekly plan includes them.");
    expect(next([now(40), now(41), now(42)]).reading).toContain("3 test posts aren't counted");
  });
  it("never sounds sure about a few posts", () => {
    expect(view([1.3, null]).reading).toBe("1 test post measured on Instagram: 1.3× your usual interactions. SOCIA needs 3 results before it reads anything into them.");
    expect(view([1.5, 1.4, 1.6, 1.3]).reading).toBe("4 test posts measured on Instagram. The typical one got 1.5× your usual interactions, and 4 of 4 beat it.");
    expect(view([1.5, 1.4, 1.6, 1.3]).next).toContain("2 more posts will show whether it holds");
  });
});

describe("testsView", () => {
  const opp = (title: string, strength: number): Opportunity => ({ id: title, kind: "hook", title, observed: "Seen.", you: "None.", why: "", how: "Try it.", examples: [], strength });
  const e = (id: string, hypothesis: string, status: "running" | "done" = "running") => ({ id, hypothesis, status, test: "", measure: "" });
  it("sorts tests into collecting and answered, and doesn't suggest one already asked", () => {
    const exps = [e("eaaa", "Question openings hold people"), e("ebbb", "Longer Reels do better", "done")];
    const v = testsView([{ id: "eaaa", hypothesis: exps[0].hypothesis, status: "running", result: evaluateExperiment(tests([1.2, null])) }, { id: "ebbb", hypothesis: exps[1].hypothesis, status: "done", result: evaluateExperiment(tests([0.5, 0.6, 0.7])) }], exps, [opp("Try the question hook", 3), opp("Try the comparison hook", 1)], NOW);
    expect(v.active.map((t) => t.id)).toEqual(["eaaa"]);
    expect(v.results.map((t) => [t.id, t.standing])).toEqual([["ebbb", "unsuccessful"]]);
    expect(v.next?.title).toBe("Try the comparison hook");
    expect(alreadyTested({ title: "Cover latte art" }, ["Latte art videos get saved"])).toBe(true);
    expect(alreadyTested({ title: "Cover latte art" }, [])).toBe(false);
  });
});

describe("tests that ended", () => {
  const view = (status: string, xs: (number | null)[]) => testsView([{ id: "eaaa", hypothesis: "H", status, result: evaluateExperiment(tests(xs), NOW) }], [], [], NOW);
  it("asks for nothing more from them, and drops those nothing was posted for", () => {
    expect(view("stopped", [1, 1.1, 0.95]).results[0].next).toContain("ended without an answer");
    expect(view("stopped", [1.4, null]).results[0]).toMatchObject({ standing: "unfinished", next: "It ended before there were enough results to say." });
    expect(view("done", [])).toMatchObject({ active: [], results: [] });
  });
});

describe("what a result is compared with", () => {
  const media = (id: string, like_count: number, o = {}) => ({ id, like_count, comments_count: 0, timestamp: ago(10), ...o });
  const own = [1, 2, 3, 4, 5].map((i) => media(`o${i}`, 100));
  const src = (o = {}) => ({ instagram: [...own, media("test", 150), ...[1, 2, 3, 4, 5, 6].map((i) => media(`c${i}`, 1_000, { collab_owner: "other" }))], facebook: null, youtube: null, youtubeRecent: null, ...o });
  it("keeps collab posts and Trial Reels out of the usual", () => {
    expect(measureDestination("instagram", "test", src()).multiplier).toBe(1.5);
    expect(measureDestination("instagram", "o1", src({ trials: new Set(["test"]) })).sampleSize).toBe(5);
  });
  it("doesn't compare a Trial Reel with normal posts", () => {
    const m = measureDestination("instagram", "test", src({ trials: new Set(["test"]) }));
    expect(m).toMatchObject({ value: 150, multiplier: null, apart: "trial" });
    expect(resultLine(m, ago(10), NOW).text).toContain("isn't compared with your usual posts");
  });
  it("gives a collab post no comparison, so nothing can call it a winner", () => {
    const m = measureDestination("instagram", "c1", src());
    expect(m).toMatchObject({ value: 1_000, multiplier: null, apart: "collab" });
    expect(resultLine(m, ago(10), NOW).text).toContain("Another account posted this one with you");
  });
  it("tells a post that is settling from one that will never count", () => {
    const test = { ...tests([null])[0], state: "published" as const, publishedAt: ago(1) };
    const r = (platform: "instagram" | "youtube", o: object) => ({ platform, multiplier: null, early: false, measured: true, ...o });
    const [settling, trial] = onOnePlatform([{ test, results: [r("instagram", { multiplier: 0.4, early: true })] }, { test, results: [r("instagram", { apart: "trial", early: true })] }]);
    expect(settling).toMatchObject({ platform: "instagram", early: true });
    expect(settling.uncounted).toBeUndefined();
    expect(trial.uncounted).toBe(true);
    const mixed = onOnePlatform([{ test, results: [r("instagram", { multiplier: 1.2 })] }, { test, results: [r("youtube", { multiplier: 3, early: true })] }]);
    expect(mixed[1]).toMatchObject({ uncounted: true, multiplier: null });
  });
  it("leaves the platform open while posts on two of them are still settling", () => {
    const test = { ...tests([null])[0], state: "published" as const, publishedAt: ago(1) };
    const r = (platform: "instagram" | "youtube", o = {}) => ({ platform, multiplier: 0.3, early: true, measured: true, ...o });
    const both = onOnePlatform([{ test, results: [r("instagram")] }, { test, results: [r("youtube")] }]);
    expect(both.map((x) => [x.platform, x.uncounted])).toEqual([["instagram", undefined], ["youtube", undefined]]);
    const trial = onOnePlatform([{ test, results: [r("instagram", { apart: "trial", multiplier: null })] }, { test, results: [r("youtube")] }]);
    expect(trial.map((x) => x.uncounted)).toEqual([true, undefined]);
  });
  it("says a platform couldn't be read instead of asking for more posts", () => {
    const test = { ...tests([null])[0], state: "published" as const, publishedAt: ago(20) };
    const line = resultLine(measureDestination("youtube", "v1", src({ youtube: {}, youtubeRecent: [] })), ago(20), NOW);
    expect(line).toMatchObject({ measured: false, unread: true });
    const result = evaluateExperiment(onOnePlatform([1, 2, 3].map(() => ({ test, results: [{ platform: "youtube" as const, ...line }] }))), NOW);
    const row = { id: "eaaa", hypothesis: "H", status: "running", result }, v = testsView([row], [], [], NOW).active[0];
    expect(v.reading).toContain("couldn't read the numbers for 3 test posts just now");
    expect(v.next).toBe("Check that the account is still connected, then look again later.");
    expect(experimentsEvidence([row])).not.toMatch(/Plan \d/);
    // YouTube's two reads fail apart: the video's own views came back, the posts to compare it with didn't.
    const half = resultLine(measureDestination("youtube", "v1", src({ youtube: { v1: { videoId: "v1", views: 900 } }, youtubeRecent: [] })), ago(20), NOW);
    expect(half).toMatchObject({ measured: true, unread: true, multiplier: null });
    expect(half.text).not.toMatch(/needs \d+ YouTube posts/);
    expect(onOnePlatform([{ test, results: [{ platform: "youtube", ...half }] }])[0].unread).toBe(true);
    // A post the platform simply hasn't reported isn't a failed read.
    expect(measureDestination("instagram", "new", src()).unread).toBeUndefined();
  });
  it("reads an experiment on one platform, not on whichever did best", () => {
    const r = (platform: "instagram" | "youtube", multiplier: number) => ({ platform, multiplier, early: false, measured: true });
    expect(experimentPlatform([[r("instagram", 0.7), r("youtube", 3)], [r("instagram", 0.8)], [r("instagram", 0.9)]])).toBe("instagram");
    expect(experimentPlatform([[], []])).toBeNull();
  });
});

describe("in the conversation", () => {
  it("tells SOCIA what is known, and that nothing is when nothing is", () => {
    const empty = { ...state([]), ...testsView([], [], [], NOW) };
    const t = growthLines(empty);
    expect(t).toContain("No experiment has a result yet.");
    expect(t).not.toMatch(/- Up\.|- Down\./);
    expect(growthLines(null)).toContain("couldn't be read");
  });
  it("sends growth questions to the manager with the numbers", () => {
    for (const q of ["How are we growing?", "What experiments are running?", "What have we learned?", "What should we test next?", "Let's experiment with different hooks."]) {
      expect(routeOf(q), q).toEqual({ to: "manager" });
      expect(wantsNumbers(q), q).toBe(true);
    }
  });
});

describe("what finished tests taught, in the Manager", () => {
  const row = (id: string, o: Partial<NonNullable<LessonRow["result"]>> = {}, ended = 20): LessonRow => ({ id, experiment_id: id, hypothesis: "Faces first get more saves", status: "done", versions: null, result: { verdict: "supported", measured: 4, ahead: null, posts: null, ...o }, closed_at: ago(ended), updated_at: ago(ended) });
  const since = (verdict: "supported" | "not_supported", ended = 20) => ({ verdict, measured: 4, endedAt: ago(ended), lastAt: ago(5), at: ago(1) });
  const lessons = (...rows: LessonRow[]) => lessonsFrom(rows, new Set(), NOW, 50);
  const live = (xs: number[], status = "done") => [{ id: "eaaa", hypothesis: "Faces first get more saves.", status, result: evaluateExperiment(tests(xs), NOW) }];

  it("keeps one the strategy no longer has, with its question said once and when it ended", () => {
    const [t] = testsView([], [], [], NOW, [], lessons(row("egone"))).results;
    expect(t).toMatchObject({ id: "egone", title: "Faces first get more saves", standing: "promising", ended: "Nov 28, 2026", posts: [], next: "Use it in some of your regular posts, and watch whether it keeps working." });
    expect(t.reading).toBe("Supported by 4 test posts, a small sample. Other things changed in the same weeks, so it's a lead, not proof.");
  });
  it("shows one the strategy still lists once, with its posts, and never advises what the posts since answered", () => {
    const xs = [1.5, 1.4, 1.6, 1.3];
    expect(testsView(live(xs), [], [], NOW).results[0].next).toContain("Keep using it");
    const { results } = testsView(live(xs), [], [], NOW, [], lessons(row("eaaa", { since: since("not_supported") })));
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ standing: "recheck", posts: { length: 4 } });
    expect(results[0].reading).toBe("4 test posts measured on Instagram. The typical one got 1.5× your usual interactions, and 4 of 4 beat it. Since then, 4 regular posts built on it typically fell below your usual.");
    expect(results[0].next).toMatch(/^Leave it out of the next plan/);
  });
  it("keeps the kept answer when the plans behind the live one have rolled off", () => {
    const [t] = testsView(live([1.5]), [], [], NOW, [], lessons(row("eaaa", { measured: 7 }))).results;
    expect(t).toMatchObject({ standing: "confirmed", measured: 7, posts: [] });
    expect(t.reading).toMatch(/^Supported by 7 test posts\./);
  });
  it("calls a lead with enough posts of each version confirmed after the strategy dropped it too", () => {
    const versions = [{ key: "a", label: "Question", does: "" }, { key: "b", label: "Claim", does: "" }] as LessonRow["versions"];
    const of = (n: number) => testsView([], [], [], NOW, [], lessons({ ...row("egone", { verdict: "ahead", ahead: "a", measured: 2 * n, posts: { a: n, b: n } }), versions })).results[0];
    expect(of(6)).toMatchObject({ standing: "confirmed" });
    expect(of(6).reading).toContain("(6 posts of each)");
    expect(of(4)).toMatchObject({ standing: "promising" });
  });
  it("lists the finished ones newest first, wherever they come from", () => {
    const v = testsView(live([1.5, 1.4, 1.6, 1.3]), [], [], NOW, [], lessons(row("eaaa", {}, 60), row("enew", {}, 5), row("eold", {}, 70)));
    expect(v.results.map((t) => t.id)).toEqual(["enew", "eaaa", "eold"]);
  });
  it("marks an old one, and says why", () => {
    const [t] = testsView([], [], [], NOW, [], lessons(row("egone", {}, 120))).results;
    expect(t).toMatchObject({ standing: "recheck" });
    expect(t.reading).toContain("It ended over 90 days ago, and audiences change.");
  });
  it("gives no advice on a finished one while the lessons can't be read, and says so; a running one is as before", () => {
    const xs = [1.5, 1.4, 1.6, 1.3], v = testsView(live(xs), [], [], NOW, [], null);
    expect(v).toMatchObject({ unread: true, results: [{ next: "" }] });
    expect(testsView(live(xs, "running"), [], [], NOW, [], null).results[0].next).toContain("Keep using it");
    const said = growthLines({ ...state([]), ...v });
    expect(said).toContain("couldn't be read just now, so some may be missing");
    expect(said).not.toContain("Next: \n");
    expect(growthLines({ ...state([]), ...testsView([], [], [], NOW, [], null) })).not.toContain("No experiment has a result yet.");
  });
  it("tells the conversation the newest eight and how many more there are", () => {
    const said = growthLines({ ...state([]), ...testsView([], [], [], NOW, [], lessons(...Array.from({ length: 10 }, (_, i) => row(`eold${i}`, {}, 20 + i)))) });
    expect(said.match(/Ended /g)).toHaveLength(8);
    expect(said).toContain("2 older finished ones are in the Experiments view.");
    expect(said).not.toContain("0 of 0");
  });
});
