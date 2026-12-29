"use client";

// SOCIA Manager on sample data, for checking the screen without an account (app/dev/manager-lab). The routes it calls
// are answered here in the browser by the same code the server runs: what is saved at once and what waits for
// approval (lib/manager/converse.ts readChanges), saving and undoing (lib/manager/changes.ts), and the Planner's
// step engine (lib/planSteps.ts). Only the model's words are scripted, and no AI or database is called.
// ?as=member shows a Member, who can't change the brand; ?new=1 a brand with nothing saved or connected yet; ?lessons=unread a failed read of what finished tests taught.
import { useRef } from "react";
import ManagerWorkspace from "./ManagerWorkspace";
import { commit, makeChange, undo, type BrandState, type ChangeField } from "@/lib/manager/changes";
import { countsFrom, knowsFrom, likeTextFor, performanceFrom, refOf, sinceFrom, strategyFrom, type ManagerData, type PostView } from "@/lib/manager/overview";
import { noticeFor, readChanges, shapeAnswer, type ChangeCard, type ModelReply } from "@/lib/manager/converse";
import { followerChange, growthState, type PostNumbers } from "@/lib/growthEngine/state";
import { testsView } from "@/lib/growthEngine/tests";
import { lessonsFrom, type LessonRow } from "@/lib/growthEngine/lessons";
import { evaluateExperiment, type ExperimentTest } from "@/lib/experiments";
import { evaluateVersions } from "@/lib/experimentVersions";
import type { ThreadMsg } from "@/lib/manager/thread";
import { acceptDay, finishDay, newBuild, withIdea } from "@/lib/planSteps";
import type { BuildSlot, Deliverable, GenerateInput, IdeaCard } from "@/lib/schema";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const iso = (d: Date) => d.toISOString().slice(0, 10);
function mondayOf(d: Date, plusWeeks = 0): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7) + plusWeeks * 7);
  return iso(x);
}

const unreadLessons = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("lessons") === "unread";

function brand(fresh: boolean): BrandState {
  if (fresh) return { niche: null, brand_name: "Northside Bakery", goals: null, detail: {} };
  const now = new Date().toISOString();
  return {
    niche: "Neighbourhood bakery", brand_name: "Northside Bakery", goals: "More weekday morning customers",
    detail: {
      description: "A small bakery that bakes sourdough and pastries every morning.",
      location: "Leeds, UK",
      voice: "Warm and plain",
      growth: { main_goal: "local_customers", audience: { who: "People who live or work within a mile of the shop" }, routine: { post_days: 3, formats: ["talking_head", "tutorials", "product_demos"] } },
      strategy: {
        v: 1, primary_objective: "Bring more people into the shop on weekday mornings", secondary_objectives: ["Grow followers in Leeds"],
        audience: "People who live or work within a mile of the shop",
        pillars: [{ name: "How it's made", why: "Process clips are what people stop for on bakery accounts." }, { name: "Today's bake", why: "Tells people what to come in for." }],
        frequency: { posts_per_week: 3, why: "What the time you said you have allows." },
        experiments: [{ id: "e0lab1", status: "running", started_at: now, hypothesis: "Posting at 7am brings more morning visits", test: "Post the bake at 7am for two weeks", measure: "profile visits before noon" },
          { id: "e0lab2", status: "running", started_at: now, dimension: "hook", hypothesis: "Opening on a question holds people longer than opening on the product", test: "Four Reels that open on a question, filmed the way you already film", measure: "views against your median" },
          { id: "e0lab3", status: "done", started_at: now, dimension: "length", hypothesis: "Reels over 40 seconds do better than short ones", test: "Three longer Reels of the same process", measure: "views against your median" },
          { id: "e0lab4", status: "running", started_at: now, dimension: "topic", hypothesis: "Showing the people may do better than showing the bread", test: "Four Reels of each, same length and time of day", measure: "interactions", same: "Filmed in the shop, under 30 seconds, posted in the morning.",
            versions: [{ key: "a", label: "The baker", does: "Opens on the person making it, talking." }, { key: "b", label: "The bread", does: "Opens on the loaf, no one in frame." }] }],
        priorities: ["Post the morning bake three days a week", "Answer every comment the same day"],
        milestones: [], based_on: ["Your answers in setup", "Your last 30 posts"], generated_at: now, edited_at: null,
      },
    } as BrandState["detail"],
  };
}

/** The brand's latest posts as a platform would report them, newest first. */
function posts(fresh: boolean): PostView[] {
  if (fresh) return [];
  const list: [string, string, number][] = [
    ["Three loaves, one dough", "Reel", 1_310], ["The 6am queue", "Reel", 2_140], ["What's on the counter", "Carousel", 640], ["Scoring close up", "Reel", 1_020],
    ["Shaping in silence", "Reel", 1_880], ["Friday specials", "Photo", 410], ["The first loaf out", "Reel", 980], ["Regulars' order", "Reel", 760],
    ["Croissant lamination", "Reel", 1_540], ["Closing time", "Photo", 380],
  ];
  return list.map(([title, format, value], i) => ({
    platform: "instagram", id: `ig${i}`, title, format, value, metricName: "views", thumb: null, url: null,
    date: new Date(Date.now() - (i * 2.6 + 0.6) * 86_400_000).toISOString(),
  }));
}

/** What finished tests taught, some no longer in the strategy: one that still holds, one that stopped, an old one, and enough others to fill the older list. */
function lessons(now: Date) {
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const row = (id: string, hypothesis: string, days: number, result: LessonRow["result"], versions: LessonRow["versions"] = null): LessonRow => ({ id, experiment_id: id, hypothesis, status: "done", versions, result, closed_at: ago(days), updated_at: ago(days) });
  const kept = (verdict: "supported" | "not_supported" | "mixed", measured: number, since?: "supported" | "not_supported", days = 0): LessonRow["result"] => ({ verdict, measured, ahead: null, posts: null, since: since ? { verdict: since, measured: 4, endedAt: ago(days), lastAt: ago(8), at: ago(1) } : null });
  return lessonsFrom([
    row("e0lab3", "Reels over 40 seconds do better than short ones", 6, kept("not_supported", 3)),
    row("e0old1", "Naming the street in the first line brings more local comments", 30, kept("supported", 7, "supported", 30)),
    row("e0old2", "Closing on the price brings more saves", 45, kept("supported", 4, "not_supported", 45)),
    row("e0old3", "A cover with the loaf cut open or whole", 120, { verdict: "ahead", measured: 8, ahead: "a", posts: { a: 4, b: 4 } }, [{ key: "a", label: "Cut open", does: "" }, { key: "b", label: "Whole", does: "" }]),
    ...["Filming at the counter beats filming at the oven", "Two-line captions beat long ones", "Showing the queue brings more shares", "Asking for a favourite brings more comments", "Rye posts do better than white bread posts"].map((h, i) => row(`e0old${4 + i}`, h, 50 + i * 6, kept("mixed", 5))),
  ], new Set(), now, 50);
}

/** Sixteen Reels over eight weeks and three experiments, read by the engine's own code (lib/growthEngine). */
function growth(s: BrandState, fresh: boolean, unread: boolean): ManagerData["growth"] {
  const now = new Date(), ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const views = [1_310, 2_140, 1_020, 1_880, 1_480, 1_360, 1_540, 1_250, 900, 1_010, 840, 1_120, 760, 980, 1_060, 890];
  const own: PostNumbers[] = fresh ? [] : views.map((v, i) => ({ platform: "instagram", id: `g${i}`, at: ago(4 + i * 3.4), reel: true, numbers: { views: v, shares: 8 + ((i * 5) % 7), saves: 6 + (i % 4), comments: 3 } }));
  const tests = (xs: (number | null)[]): ExperimentTest[] => xs.map((m, i) => ({ planId: `p${i}`, planCreatedAt: ago(50 - i * 6), day: DAYS[(i * 2) % 7], title: ["Why our crust cracks", "The loaf we throw away", "One dough, three breads", "What 5am sounds like", "The regular's order", "Last tray of the day"][i % 6], state: m == null ? "scheduled" : "published", platform: m == null ? null : "instagram", permalink: null, multiplier: m, early: false, publishedAt: m == null ? null : ago(48 - i * 6) }));
  const state = growthState({ goal: fresh ? null : "local_customers", posts: own, readings: [], now, historyDays: 365, followers: fresh ? null : followerChange("instagram", [{ day: ago(28).slice(0, 10), followers: 1_188 }, { day: ago(0).slice(0, 10), followers: 1_240 }]) });
  const exps = fresh ? [] : s.detail.strategy?.experiments ?? [];
  const xs: Record<string, (number | null)[]> = { e0lab1: [1.3, null, null], e0lab2: [1.6, 1.3, 1.9, 1.4], e0lab3: [0.7, 0.8, 1.1] };
  const week: Record<string, number[]> = { a: [64, 71, 58, 80], b: [31, 42, 36, 27] };
  const versioned = () => (["a", "b"] as const).flatMap((version) => tests([1, 1, 1, 1]).map((t, i) => ({ test: { ...t, version, multiplier: null }, weeks: [{ platform: "instagram" as const, trial: false, value: week[version][i], waiting: false }] })));
  return { ...state, ...testsView(exps.map((e) => ({ id: e.id!, hypothesis: e.hypothesis, status: e.status ?? "running", result: e.versions ? evaluateVersions(versioned(), e.versions) : evaluateExperiment(tests(xs[e.id!] ?? []), now) })), exps, fresh ? [] : [{
    id: "hook:comparison", kind: "hook", title: "Try the comparison hook", observed: "9 recent Reels from 6 accounts in your niche open this way; their median is 2.1x their creators' usual (7 of 9 beat it).",
    you: "None of your last 16 posts opens this way.", why: "", how: "Put two things side by side in the first second (before and after, cheap and premium, yours and the usual way).", examples: [], strength: 1,
  }], now, [], unread ? null : fresh ? [] : lessons(now)) };
}

function overview(s: BrandState, fresh: boolean, canEdit: boolean): ManagerData {
  const today = iso(new Date());
  const monday = mondayOf(new Date());
  const strategy = strategyFrom(s, fresh ? [] : [{ format: "Reel", multiple: 2.1, metric: "views", platform: "instagram", posts: 9 } as never], fresh ? "Connect an account and SOCIA compares your posts with your own usual." : null);
  return {
    brand: s.brand_name, firstName: "Sam", canEdit, connected: fresh ? [] : ["Instagram"], today,
    focus: fresh ? "Tell SOCIA about the business and your goal, and it writes your first plan." : "This week we're showing the morning bake to people nearby, three days a week.",
    strategy,
    week: fresh
      ? { planId: null, monday: null, when: null, building: null, posts: [], done: 0, total: 0, upcoming: [], waiting: { team: 0, plan: 0 } }
      : {
          planId: "lab-plan-now", monday, when: "now", building: null, done: 1, total: 3,
          posts: [
            { day: "Monday", date: monday, title: "The 5am shaping", hook: "Nobody sees this part", format: "Reel", film: null, purpose: "How it's made", status: "Posted", index: 0 },
            { day: "Wednesday", date: null, title: "Three loaves, one dough", hook: "Same dough, three breads", format: "Reel", film: null, purpose: "How it's made", status: "Scheduled", index: 1 },
            { day: "Friday", date: null, title: "What's on the counter", hook: "Here till they're gone", format: "Carousel", film: null, purpose: "Today's bake", status: "Your call", index: 2 },
          ],
          upcoming: [{ id: "u1", title: "Three loaves, one dough", at: new Date(Date.now() + 2 * 86_400_000).toISOString(), status: "scheduled" }],
          waiting: { team: 1, plan: 1 },
        },
    progress: fresh
      ? { range: "Last 28 days", platforms: [], published: null, planned: null, planLine: null, goal: null, learning: [] }
      : {
          range: "Last 28 days",
          platforms: [{ name: "Instagram", audience: 1240, audienceLabel: "followers", views: 18_430, published: 11, engagement: null }],
          published: 11, planned: 12, planLine: "1 of 3 posts out, 1 scheduled",
          goal: { label: "Followers on Instagram", current: "1,240", target: "2,000", share: 0.62, remaining: "760", due: "March 31", note: null },
          learning: [{ text: "Process Reels got 2.1x your usual views over 9 posts.", when: null }],
        },
    recommendations: fresh
      ? [{ title: "Connect Instagram", why: "Without it SOCIA can't see what's working.", evidence: null, href: "/settings#accounts", cta: "Connect an account" }]
      : [
          { title: "Decide Friday's post", why: "It's the one day of this week's plan still waiting for you.", evidence: null, href: "/plan?plan=lab-plan-now", cta: "Open the plan" },
          { title: "Approve the post waiting for you", why: "A teammate submitted Wednesday's Reel.", evidence: null, href: "/plan/calendar?view=approvals", cta: "Open approvals" },
          { title: "Film another process Reel", why: "They get about twice your usual views.", evidence: "9 posts, last 28 days", href: "/create", cta: "Create" },
        ],
    knows: knowsFrom(s),
    growth: growth(s, fresh, unreadLessons()),
    ...(() => {
      const ps = posts(fresh), performance = performanceFrom(ps, new Date());
      const week = fresh ? null : { waiting: { team: 1, plan: 1 } };
      return {
        posts: ps, performance,
        counts: countsFrom({ drafts: fresh ? 0 : 2, scheduled: fresh ? 0 : 1, approvals: !fresh, week: (week ?? { waiting: { team: 0, plan: 0 } }) as ManagerData["week"], progress: { published: fresh ? null : 11, range: "Last 28 days" } as ManagerData["progress"] }),
        since: fresh ? null : sinceFrom(new Date(Date.now() - 4 * 86_400_000).toISOString(), ps, performance, new Date()),
      };
    })(),
  };
}

/** Stands in for the model: what it might say to a message. Everything after this is the real code. */
function scripted(message: string, post: PostView | null): ModelReply {
  const m = message.toLowerCase();
  if (post && /more like/.test(m)) {
    return { text: `That one is a ${post.format} of the bake as it happens, and it got ${post.value?.toLocaleString("en-US")} ${post.metricName}, well above your usual. I'll lean the plans towards that.`, changes: [{ field: "like", value: `${post.format}s that show the bake as it happens, filmed close`, quote: message, why: "You pointed at it." }] };
  }
  if (post && /don'?t make/.test(m)) {
    return { text: `Understood: no more posts like "${post.title}".`, changes: [{ field: "dislike", value: `${post.format}s like "${post.title}"`, quote: message, why: "You pointed at it." }] };
  }
  if (post) return { text: `"${post.title}" got ${post.value?.toLocaleString("en-US")} ${post.metricName}. It shows the work, close and early, which is what your best posts have in common.`, show: ["performance"] };
  if (/don'?t (like|want)/.test(m)) {
    const what = message.replace(/^.*?don'?t (like|want)\s*/i, "").replace(/[.!]+$/, "");
    return { text: `Understood. I'll leave ${what} out of plans, scripts and edits from now on.`, changes: [{ field: "dislike", value: what, quote: message, why: "You said so." }] };
  }
  if (/focus|audience|reach/.test(m)) {
    return {
      text: "That's a change of course, so I've written it out for you to approve before it applies.",
      changes: [{ field: "direction", value: "Mornings in the shop: the first bake, the queue and the regulars.", quote: message, why: "Shifts the content from how it's made to the morning visit, which is the goal." }],
      show: ["strategy"],
    };
  }
  if (/(\d) (days|times|posts)/.test(m)) {
    const n = m.match(/(\d) (days|times|posts)/)![1];
    return { text: `Done. We'll plan ${n} posts a week from now on.`, changes: [{ field: "posts", value: n, quote: message, why: "You asked for it." }] };
  }
  if (/experiment|test/.test(m)) return { text: "Opening on a question is promising: four posts, and all of them beat your usual. Longer Reels didn't work. The 7am test has one result so far and needs two more.", show: ["experiments"] };
  if (/perform|working|results/.test(m)) {
    return {
      text: "Your process Reels are doing best: about twice your usual views over the last 9. The counter photos get less than half.\n\nThe next thing to try is posting the morning bake earlier, before people leave for work.",
      show: ["performance"],
      recommendations: [{ title: "Post the bake at 7am", why: "Your viewers are most active before 8.", next: "Schedule Wednesday's Reel for 7am.", action: "calendar" }],
    };
  }
  if (/strategy/.test(m)) return { text: "Here's where we are. The goal is weekday morning customers, so most posts show the bake as it comes out.", show: ["strategy", "recommendations"] };
  return { text: "I can tell you about the strategy, this week or your results, or change what SOCIA works from. Try one of those.", show: [] };
}

const IDEAS: IdeaCard[] = DAYS.map((d, i) => ({ title: ["The first loaf out", "Shaping in silence", "Regulars' order", "The 6am queue", "Scoring close up", "Weekend specials", "Sunday bake"][i], pillar: i % 2 ? "How it's made" : "Today's bake", description: `${d}'s idea.`, format: i === 4 ? "Carousel" : "Reel", hook: "Before the doors open" }));

function install(fresh: boolean, canEdit: boolean) {
  let state = brand(fresh);
  let thread: ThreadMsg[] = [];
  let plan: Deliverable | null = null;
  let n = 0;
  const id = () => `lab${++n}${Date.now().toString(36)}`;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const real = window.fetch.bind(window);
  const slow = (ms: number) => new Promise((r) => setTimeout(r, ms));

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin);
    const p = url.pathname, method = (init?.method ?? "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (p === "/api/manager/thread") {
      if (method === "GET") return json({ messages: thread, updatedAt: null });
      if (method === "PUT") { thread = body.messages; return json({ ok: true }); }
      thread = []; return json({ ok: true });
    }
    if (p === "/api/manager/overview") return json({ data: overview(state, fresh, canEdit) });
    if (p === "/api/manager/changes") {
      if (!canEdit) return json({ error: "Only the brand's owner or an admin can change this." }, 403);
      await slow(300);
      if (body.action === "undo") {
        const r = undo(state, body.id, new Date());
        if (!r.ok) return json({ error: r.why }, 409);
        state = r.state;
        return json({ entry: r.entry, knows: knowsFrom(state), strategy: strategyFrom(state, [], null) });
      }
      const post = body.post ? posts(fresh).find((x) => x.platform === body.post.platform && x.id === body.post.id) ?? null : null;
      if (body.post && !post) return json({ error: "That post isn't among the latest SOCIA read from your account. Nothing was changed." }, 404);
      const made = makeChange(state, body.field as ChangeField, body.value || (post ? likeTextFor(post) : ""), new Date(), id(), post ? refOf(post) : null);
      if (!made.ok) return json({ error: made.why, same: made.same }, made.same ? 409 : 400);
      const c = commit(state, made, body.from === "chat" ? "chat" : "edit", new Date(), id());
      state = c.state;
      return json({ entry: c.entry, knows: knowsFrom(state), strategy: strategyFrom(state, [], null) });
    }
    if (p === "/api/manager/ask") {
      const latest = body.messages[body.messages.length - 1]?.content ?? "";
      const post = body.post ? posts(fresh).find((x) => x.platform === body.post.platform && x.id === body.post.id) ?? null : null;
      const reply = scripted(latest, post);
      const read = readChanges(reply, state, latest, new Date(), post ? refOf(post) : null);
      const changes: ChangeCard[] = [...read.refused];
      let saved = 0;
      for (const c of read.now) {
        if (!canEdit) { changes.push({ ...c, state: "refused", note: "Only the brand's owner or an admin can change this." }); continue; }
        const made = makeChange(state, c.field, c.value, new Date(), id(), c.ref ?? null);
        if (!made.ok) continue;
        const done = commit(state, made, "chat", new Date(), id());
        state = done.state; saved++;
        changes.push({ ...c, state: "saved", entryId: done.entry.id, from: done.entry.from, to: done.entry.to });
      }
      for (const c of read.ask) changes.push(canEdit ? c : { ...c, state: "refused", note: "Only the brand's owner or an admin can approve this." });
      const shaped = shapeAnswer(reply);
      const answer = { ...shaped, changes, notice: noticeFor(shaped.text, saved, changes.filter((c) => c.state === "refused").length) };
      const enc = new TextEncoder();
      const words = shaped.text.split(" ");
      const stream = new ReadableStream({
        async start(ctrl) {
          for (let i = 1; i <= words.length; i += 3) { ctrl.enqueue(enc.encode(JSON.stringify({ type: "text", text: words.slice(0, i).join(" ") }) + "\n")); await slow(40); }
          ctrl.enqueue(enc.encode(JSON.stringify({ type: "answer", answer, ...(saved ? { knows: knowsFrom(state), strategy: strategyFrom(state, [], null) } : {}) }) + "\n"));
          ctrl.close();
        },
      });
      return new Response(stream, { headers: { "content-type": "application/x-ndjson" } });
    }
    if (p === "/api/manager/plan") {
      await slow(600);
      const monday = mondayOf(new Date(), body.week === "this" ? 0 : 1);
      if (!body.force && body.week === "this" && !fresh) return json({ existing: { id: "lab-plan-now", monday, building: false } });
      const days = [0, 2, 4];
      const slots: BuildSlot[] = days.map((d) => ({ key: DAYS[d], weekday: d, kind: "filmed", state: "waiting", earlier: [], tries: 0 }));
      const b = withIdea(newBuild({} as GenerateInput, slots, new Date()), 0, IDEAS[0]);
      plan = { build: b, weeklyPlan: [], weekOf: monday } as unknown as Deliverable;
      return json({ plan: { id: "lab-plan-next", data: plan }, monday, platform: { name: "Instagram", why: "biggest", audience: 4210, audienceLabel: "followers" } });
    }
    if (p === "/api/plan/steps") {
      if (!plan?.build) return json({ error: "No plan." }, 404);
      if (method === "POST" && body.action === "accept") {
        await slow(700);
        let b = acceptDay(plan.build, body.day);
        const next = b.slots.findIndex((s) => s.state === "waiting");
        if (next >= 0) b = withIdea(b, next, IDEAS[b.slots[next].weekday]);
        plan = { ...plan, build: b };
        return json({ plan: { id: "lab-plan-next", data: plan } });
      }
      // Reading the plan: each accepted day's post is written by now.
      let b = plan.build;
      const items = [...(plan.weeklyPlan ?? [])];
      b.slots.forEach((s, i) => {
        if (s.state !== "writing" || !s.idea) return;
        items.push({ day: s.key, slot: 1, title: s.idea.title, hook: s.idea.hook ?? s.idea.title, concept: s.idea.description, format: s.idea.format, rationale: "", evidence: "", predictedPerformance: "", purpose: s.idea.pillar, direction: "Film from the counter, low, as the tray comes out." } as Deliverable["weeklyPlan"][number]);
        b = finishDay(b, i, { itemId: `item${i}` });
      });
      if (b.status === "done") b = { ...b, audit: "done" };
      plan = { ...plan, build: b, weeklyPlan: items };
      return json({ plan: { id: "lab-plan-next", data: plan } });
    }
    if (p === "/api/ask") return json({ error: "Scripts and scheduling go to Ask SOCIA, which the lab doesn't answer." }, 503);
    return real(input, init);
  };
  return { first: overview(state, fresh, canEdit) };
}

export default function ManagerLab({ fresh, member }: { fresh: boolean; member: boolean }) {
  const setup = useRef<{ first: ManagerData } | null>(null);
  if (typeof window !== "undefined" && !setup.current) setup.current = install(fresh, !member);
  const initial = setup.current?.first ?? overview(brand(fresh), fresh, !member);
  return <ManagerWorkspace initial={initial} greeting="Hello, Sam." />;
}
