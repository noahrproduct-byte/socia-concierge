"use client";

// The Planner on a made-up plan, for looking at its layout without an account.
// Development only (app/dev/plan-lab, a 404 in production). Nothing here is real data. Help me make a
// video answers from this page with made-up research (seven references without covers, so each shows the honest
// no-preview state, what they suggest, and three directions with timelines), after made-up stages streamed the way
// the real route streams them. ?brand=<name> sets the brand, to check that what
// the workspace keeps in this browser never crosses brands; the lab's switch
// button changes it in place, the way the brand switcher does.
import { useEffect, useState } from "react";
import ContentPlanClient, { type PlanContext } from "@/components/ContentPlanClient";
import PlanRows from "@/components/dashboard/PlanRows";
import type { Deliverable } from "@/lib/schema";
import { acceptVersions, openDays, readVersions } from "@/lib/planVersions";
import { bigLab, labClock } from "./planLabBig";
import type { StrategyExperiment, VersionKey } from "@/lib/strategy";
import "@/app/(app)/dashboard/dashboard.css";
import "@/app/(app)/dashboard/dashboard-week.css";

const item = (day: string, title: string, hook: string, extra: Record<string, unknown> = {}) => ({
  day, title, hook, concept: "A client case study as a Reel, opened on one line and closed with one ask.", format: "Reel", rationale: "It serves the main goal.", evidence: "", predictedPerformance: "",
  platform: "Instagram", audience: "Local owners who think video is expensive", cta: "DM us the word REEL", successMetric: "Beat your usual post (166 interactions)",
  beats: [
    { label: "The hook", from: 0, to: 3, show: "You walk into frame toward the phone at chest height and stop.", say: hook },
    { label: "The proof", from: 3, to: 12, show: "Screen recording scrolling the pizza spot's Reels and their view counts.", say: "One pizza spot we film for. Over 2 million views." },
    { label: "What we did", from: 12, to: 22, show: "Quick cuts of the footage you already shot at the shop.", say: "We filmed it and edited it." },
    { label: "The ending", from: 22, to: 30, show: "Back to you in the same medium shot, static, with the ask on screen.", say: "DM us the word REEL." },
  ],
  ...extra,
});
const data = {
  clientHandle: "waslmediaco", niche: "Business", platform: "Instagram", headline: "Posts about one specific thing do best.",
  // Written the way older saved plans are, with the model's post codes in the words: none may show on the page.
  auditSummary: "[P13] 'Square pie, cut fresh' reached 2,900 views. The repeated captions ([P8] to [P12], [P16]) fell short.",
  strengths: ["[P3] reached 6,700 views with 210 shares", "Your catering Reel [P17] earned 69 likes and comments"],
  problems: [{ issue: "Repeated captions", evidence: "Two 'Pizza night?' Reels [P11, P12] got 73 and 122 views.", impact: "They use up days a specific post could have." }],
  topFixes: [{ fix: "Build each Reel around one named food moment", why: "[P1] and [P5] got 0 comments from comment prompts.", expectedImpact: "More posts above your usual views." }], competitorInsights: [],
  weeklyPlan: [
    // The storyboard redesign's post (2026-12-05), written like a real plan writes one: its direction numbers three
    // shots for four beats, so the storyboard has to place each "Shot N:" by its words.
    { ...item("Tuesday", "Double Crust vs Regular, cut live", "Double Crust or regular? Same pepperoni, two totally different pies", {
      audience: "Local diners deciding what to order", successMetric: "Likes + comments against your median of 16", cta: "Pick one in the comments",
      beats: [
        { label: "The question", from: 0, to: 3, show: "Cutter rolling through the Double Crust in close-up, text 'DOUBLE or REGULAR?'" },
        { label: "Version one", from: 3, to: 8, show: "Double Crust cut and a slice lifted, text 'DOUBLE CRUST: loaded, crispy'." },
        { label: "Version two", from: 8, to: 13, show: "Camera slides right to the regular pie being cut and lifted, text 'REGULAR'." },
        { label: "The verdict ask", from: 13, to: 18, show: "Both slices held side by side toward the lens, text 'Pick one in the comments'.", filmed: true },
      ],
      direction: "Shot 1: stand at your cut table with the phone at chest height, close on the Double Crust. The first frame is the cutter already rolling through it, and the camera follows the blade. Shot 2: slide the phone right, no cut, to the regular pie and film the same cut. Shot 3: pull back slightly as both hands lift one slice from each pie toward the lens, side by side.",
      editing: "Hard cuts only, on each slice lift. Keep the cutter's crunch from the clip itself under the text.",
    }), id: "lab-item-0002" },
    // A made-up example Reel (lab only) and what to copy from it; the second post has none, so its direction stands in.
    { ...item("Tuesday", "Three ways to plan next week", "Three ways to get next week's Reels planned, and what each one really costs.", {
      beats: [
        { label: "The hook", from: 0, to: 3, show: "Selfie at chest height, walking from the doorway to your desk, face in frame from the first frame.", say: "Three ways to get next week's Reels planned, and what each one really costs." },
        { label: "Agency and freelancer", from: 3, to: 13, show: "Screen recording of a real agency price page, then a real freelancer listing, with the price circled on screen.", say: "Option one, an agency. That's the monthly price, before a single post goes up. Option two, a freelancer. Cheaper, but you're still briefing them every week." },
        { label: "SOCIA builds it", from: 13, to: 25, show: "Screen recording of SOCIA reading your Instagram and producing the week's plan, sped up.", say: "Option three, SOCIA. It reads your Instagram, learns your niche and plans the week. Here's mine, being built right now." },
        { label: "The ending", from: 25, to: 30, show: "Back on your face at the desk, phone propped at eye level, laptop showing the finished plan behind you.", say: "Comment PLAN and I'll send you the link to plan yours." },
      ],
      filmRef: { url: "https://www.instagram.com/reel/EXAMPLE/", platform: "instagram", account: "@studio.example", title: "Nobody films small shops right", views: 412000, likes: null, comments: null, multiplier: 9.4, basis: "views", structure: "Contrarian hook" },
      filmLike: "Phone at chest height, you walking toward it in one take, then a hard cut to the screen recording; same plain wall behind you and window light from the side.",
    }), id: "lab-item-0001" }, // The lab plan is never saved, so it shows no Draw button.
    item("Saturday", "Fifty days of silence", "He stayed silent for fifty days.", { made: { step: "filmed", at: new Date().toISOString() }, direction: "Close on your face, phone on a stack of books at eye level, one take; cut to the shop door opening for the ending." }),
  ],
} as unknown as Deliverable;
const context = {
  brandKey: "lab",
  prefill: { clientHandle: "waslmediaco", niche: "Business", platform: "Instagram", brandVoice: "", recentPosts: "", competitors: "", goal: "" },
  autoNotes: {}, profile: { niche: "Business", goal: null, voice: null }, connected: true, username: "waslmediaco", syncedAgo: "2m ago", postsAnalyzed: 11, engRate: null,
  posts: [], evidence: { posts: 11, competitors: 0, winning: 0 }, strategy: null, mix: { onCamera: 2, animated: 0 }, animatedAllowed: false, competitors: [], canAddCompetitor: false, aboutConfirmed: true,
} as unknown as PlanContext;

// Made up for this page, never shown in the product: no covers, so each card shows the honest no-preview state.
const ref = (key: string, platform: "instagram" | "youtube", creator: string, views: number | null, multiplier: number | null, caption: string, why: string, extra: Record<string, unknown> = {}) => ({
  key, url: `https://example.com/lab/${key}`, platform, creator, thumb: null, views, likes: views ? Math.round(views / 20) : null, comments: views ? Math.round(views / 400) : null,
  multiplier, basis: platform === "youtube" ? "channel average" : "views", format: platform === "youtube" ? "Short" : "Reel", caption, kind: "direct", technique: "", known: "caption",
  why, effective: "Its title names the day and the target, so the series is clear before it starts.", adapt: ["Put the day number on screen in the first second", "Say the target out loud once"], ...extra,
});
const seg = (title: string, from: number, to: number, footage: string, edit: string, text = "", say = "") => ({
  title, from, to, footage, edit, text,
  details: { say, film: footage, framing: "Chest up, phone at eye level", voiceover: "", text, captions: say ? "Word by word, lower third" : "", editing: edit, animation: text ? "Text pops in on the first word" : "", audio: "Low, steady music under the voice" },
});
const research = {
  refs: [
    ref("r1", "instagram", "@lab.founder", 412000, 9.4, "Day 12 of building my app in public", "A numbered build in public series for an app, like yours."),
    ref("r2", "youtube", "Lab Channel", 35700, 3.2, "Day 1 of 30: building a $10k/month app", "Names the same 30 day revenue goal."),
    ref("r3", "youtube", "Small Lab", 1100, null, "Building my SaaS in public, week 1", "Same series format for a software product."),
    ref("r4", "instagram", "@lab.maker", 88000, 1.4, "Day 3. Still $0. Here's what I shipped", "Shows the number even when it is zero."),
    ref("r5", "youtube", "Lab Studio", 210000, 6.1, "I gave myself 30 days to launch an app", "A deadline challenge for an app launch."),
    ref("r6", "instagram", "@lab.kitchen", 950000, 12.0, "Day 1 of opening my bakery", "A different field, borrowed for one technique.", { kind: "inspiration", technique: "a daily countdown on screen" }),
    ref("r7", "youtube", "Lab Dev", 4800, 0.8, "My app made $412 this month", "Shows a real revenue screen."),
  ],
  learned: [
    { area: "hook", insight: "Titles open on the day number and the goal.", apply: "Say Day 1 of 30 and $10,000 in the first two seconds.", refKeys: ["r1", "r2"] },
    { area: "story", insight: "Captions cover one day's change, not the whole journey.", apply: "Show only what changed today.", refKeys: ["r4"] },
    { area: "series", insight: "Every title carries the day count.", apply: "Keep the same opening line each day.", refKeys: ["r1", "r3"] },
    { area: "ending", insight: "Captions ask viewers to follow for tomorrow.", apply: "End on Day 2 tomorrow.", refKeys: ["r2"] },
    { area: "results", insight: "Both that did well against their usual name a day count.", apply: "Put the day count in your title too.", refKeys: ["r1", "r5"] },
  ],
  directions: [
    { id: "A", title: "Founder challenge", concept: "A direct update to camera that starts the 30 day challenge and shows today's progress.", why: "A numbered series gives viewers a reason to come back.", refKeys: ["r1", "r2"], recommended: true,
      segments: [seg("Hook", 0, 4, "You to camera at your desk", "Talking head, slight punch in, word-synced captions", "Day 1 of 30", "Day 1 of 30. Goal: $10,000 a month."), seg("The plan", 4, 10, "Your notes app with the 30 day plan", "Screen recording, zoom to the goal", "$0 to $10,000"), seg("Today's work", 10, 20, "Laptop screen recording of today's feature", "Quick cuts with voiceover"), seg("The number", 20, 30, "Your revenue dashboard showing $0", "Hold on the number, text animates in", "MRR: $0"), seg("Call to action", 30, 35, "Back to you at the desk", "Talking head, captions", "", "Follow for day 2.")] },
    { id: "B", title: "Cinematic build story", concept: "A slower story of why you are building this, with the goal as the turn.", why: "Shows the person behind the app, which a daily log can't.", refKeys: ["r5"], recommended: false,
      segments: [seg("Hook", 0, 5, "Window light, laptop opening in a dark room", "Slow push in, no talking"), seg("Why", 5, 15, "You walking to your desk", "Voiceover, handheld"), seg("The app", 15, 25, "Screen recording of the app", "Smooth scroll, voiceover"), seg("The goal", 25, 35, "Text on black", "Animated typography", "$10,000 MRR in 30 days"), seg("Call to action", 35, 40, "You at the desk", "Talking head", "", "Day 1 starts now.")] },
    { id: "C", title: "Faceless build log", concept: "A fast screen recorded log of what you shipped today, no camera.", why: "Keeps the streak alive on days you don't want to film.", refKeys: ["r3", "r7"], recommended: false,
      segments: [seg("Day card", 0, 3, "Title card", "Hard cut", "Day 1 / 30"), seg("Status", 3, 8, "Revenue dashboard", "Screen recording, zoom on the number", "MRR $0"), seg("What I did", 8, 20, "Code editor and app screens", "Quick cuts on the beat"), seg("Next", 20, 26, "Checklist in your notes", "Screen recording", "Next: first users"), seg("Call to action", 26, 30, "End card", "Text only", "Follow for day 2")] },
  ],
  note: null,
  sources: { youtube: ["day 1 building my app in public", "30 day challenge app revenue", "build in public saas update"], instagram: ["@lab.founder", "@lab.maker"], followed: 18, read: 96, missed: [] },
};

const labPlan = {
  title: "Day 1 of 30 to $10,000 MRR", objective: "Start a daily series", audience: "Founders building in public", seconds: 35, platform: "Instagram", format: "Reel", direction: "Daily number check in",
  hook: { visual: "Today's revenue dashboard, close on the number", say: "", text: "Day 1 of 30", sound: "" },
  script: "Day one. Goal: ten thousand a month in thirty days. Here's today's number. Zero. Here's what I shipped. Follow for day two.",
  shots: [
    { from: 0, to: 3, film: "Phone screen showing today's revenue", angle: "straight on, close", move: "static", say: "", text: "Day 1 of 30", edit: "hard cut in", ops: ["cut", "text"] },
    { from: 3, to: 12, film: "You at your desk talking to camera", angle: "eye level, chest up", move: "static", say: "Day one. Goal: ten thousand a month in thirty days.", text: "", edit: "trim the pauses, punch in on the goal, a touch slower on the last line", ops: ["cut", "punch_in", "captions", "speed"] },
    { from: 12, to: 24, film: "Laptop screen recording of today's feature", angle: "screen recording", move: "slow scroll", say: "Here's what I shipped.", text: "", edit: "speed ramp through the scroll", ops: ["speed_ramp", "captions"] },
    { from: 24, to: 31, film: "Revenue dashboard showing $0", angle: "straight on, close", move: "static", say: "Here's today's number. Zero.", text: "MRR: $0", edit: "quick flashes between the old and new number", ops: ["quick_cuts", "text"] },
    { from: 31, to: 35, film: "Back to you at the desk", angle: "eye level, chest up", move: "static", say: "Follow for day two.", text: "", edit: "end on the ask", ops: ["cut", "captions"] },
  ],
  editing: "Basic trims, one punch in, no music under the talking.", music: "", voiceover: "",
  recording: "Prop your phone at eye level on a stack of books, window light in front of you, and film the talking in one take; record the screen with your laptop's own recorder.",
  captions: "Word by word, bottom of the screen, your brand colour on the key number.", graphics: "Your logo in the corner for the last two seconds.",
  wholeOps: ["captions", "color"],
  caption: "Day 1 of 30.", hashtags: ["buildinpublic"], cta: "Follow for day 2", postTime: "",
};

// ?versions=1: a made-up running test, so More > Make versions to test can be checked here. The answer is made up too,
// and goes through the same checks as a real one (lib/planVersions.ts).
const labTest = {
  id: "elab01", status: "running" as const, dimension: "hook" as const, hypothesis: "Opening on a claim may stop more people than opening on a question.", test: "Four posts of each, over four weeks.", measure: "Interactions against your median",
  versions: [{ key: "a" as const, label: "Question", does: "Opens by asking the viewer something" }, { key: "b" as const, label: "Claim", does: "Opens on one plain statement" }, { key: "c" as const, label: "Mistake", does: "Opens on something going wrong" }], same: "The pies, the price and the ask",
} satisfies StrategyExperiment;
const labAnswer = { versions: [
  { key: "b", title: "The crust most people get wrong", hook: "Most people order the wrong crust.", concept: "", direction: "Shot 1: film the menu board from below, then your hand turning it around. Shot 2: stand at your cut table and film the Double Crust cut close up. Shot 3: slide the phone right, no cut, to the regular pie. Shot 4: pull back as both hands lift one slice from each pie.", editing: "", beats: [{ label: "The claim", seconds: 5, show: "Your hand flips the menu board over to show one line in marker", say: "Most people order the wrong crust.", keep: 0 }] },
  { key: "c", title: "The slice that fell apart", hook: "This is what happens when you cut too early.", concept: "", direction: "Shot 1: cut one pie straight out of the oven, close up from the side. Shot 2: stand at your cut table and film the Double Crust cut close up. Shot 3: slide the phone right, no cut, to the regular pie. Shot 4: pull back as both hands lift one slice from each pie.", editing: "", beats: [{ label: "The mistake", seconds: 5, show: "Cheese slides off a slice lifted straight out of the oven", say: "This is what happens when you cut too early.", keep: 0 }] },
  { key: "a", title: "Would you fold it?", hook: "Would you fold this or use a fork?", concept: "", direction: "Shot 1: hold a fork and a slice over the box. Shot 2: stand at your cut table and film the Double Crust cut close up. Shot 3: slide the phone right, no cut, to the regular pie. Shot 4: pull back as both hands lift one slice from each pie.", editing: "", beats: [{ label: "The question", seconds: 5, show: "A fork in one hand and a folded slice in the other, over an open box", say: "Would you fold this or use a fork?", keep: 0 }] },
] };

const LAB_FOOTAGE = "00000000-0000-4000-8000-0000000f0074";
const labFacts = (brightness: "dark" | "ok", hasAudio: boolean) => ({ method: "mediabunny" as const, visual: { sampled: [], sceneCuts: null, medianLuma: 90, brightness, contrast: "ok" as const, warmth: "neutral" as const, clippedHighlights: false, crushedShadows: false }, audio: { hasAudio, rmsDb: null, peakDb: null, audibleRatio: null, silences: [], level: hasAudio ? "ok" as const : "silent" as const } });
const labClips = [
  { id: "00000000-0000-4000-8000-00000000c001", name: "desk-talk.mov", status: "uploaded", durationSec: 11.4, width: 1080, height: 1920, facts: labFacts("ok", true), card: null, frames: [{ t: 0, url: "/landing/reel.jpg" }] },
  { id: "00000000-0000-4000-8000-00000000c002", name: "screen-recording.mov", status: "uploaded", durationSec: 6.2, width: 1920, height: 1080, facts: labFacts("ok", false), card: null, frames: [{ t: 0, url: "/landing/quiet.jpg" }] },
  { id: "00000000-0000-4000-8000-00000000c003", name: "dashboard.mov", status: "uploaded", durationSec: 3, width: 1080, height: 1920, facts: labFacts("dark", true), card: null, frames: [{ t: 0, url: "/landing/cafe/espresso.jpg" }] },
];

export default function PlanLab() {
  const [brandKey, setBrandKey] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [plan, setPlan] = useState(data);
  useEffect(() => {
    setBrandKey(`lab.${new URLSearchParams(window.location.search).get("brand") ?? "a"}`);
    const film = new URLSearchParams(window.location.search).get("film") === "1";
    // ?versions=1: versions of a post; ?versions=lost saves the first time but loses the answer, to check trying again.
    const asked = new URLSearchParams(window.location.search).get("versions"), versions = asked === "1" || asked === "lost";
    let stored = data.weeklyPlan, lose = asked === "lost";
    setTesting(versions);
    setPlanId(film || versions ? "lab-plan" : null);
    const n = Math.min(40, Number(new URLSearchParams(window.location.search).get("n")) || 0);
    const big = n ? bigLab(n, data.weeklyPlan[0] as never, labClock()) : null;
    if (big) setPlan({ ...data, weeklyPlan: big.items } as unknown as Deliverable);
    const real = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (String(url).startsWith("/api/plan/video")) {
        const step = (JSON.parse(String(init?.body ?? "{}")) as { step?: string }).step;
        if (step === "plan") { await new Promise((r) => setTimeout(r, 600)); return new Response(JSON.stringify({ plan: labPlan }), { status: 200, headers: { "content-type": "application/json" } }); }
        const enc = new TextEncoder();
        const lines = [{ stage: "Reading your idea" }, { stage: "Searching YouTube Shorts (3 searches) and reading Instagram accounts" }, { stage: "Choosing the closest of 96 videos and laying out three timelines" }, { stage: "Writing what to film, say and edit in each part" }, { done: research }];
        const body = new ReadableStream({ async start(c) { for (const l of lines) { await new Promise((r) => setTimeout(r, 500)); c.enqueue(enc.encode(`${JSON.stringify(l)}\n`)); } c.close(); } });
        return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
      }
      if (versions && String(url) === "/api/plan/versions") {
        const ask = JSON.parse(String(init?.body ?? "{}")) as { itemId: string; version?: VersionKey; versions?: unknown; days?: unknown };
        const post = stored.find((p) => p.id === ask.itemId)!, own = labTest.versions.find((v) => v.key === ask.version)!;
        if (init?.method === "PUT") {
          const done = acceptVersions(stored, ask.itemId, labTest, own, ask.versions, ask.days);
          if ("plan" in done) stored = done.plan;
          if (lose) { lose = false; throw new TypeError("Lab: the answer was lost"); }
          return new Response(JSON.stringify("error" in done ? { error: done.error, ...(done.days ? { days: done.days } : {}) } : { post: done.post, items: done.items, added: done.added }), { status: "error" in done ? 409 : 200, headers: { "content-type": "application/json" } });
        }
        const read = readVersions(labAnswer, { title: post.title, hook: post.hook, concept: post.concept, direction: post.direction, editing: post.editing, beats: post.beats! }, "hook", own, labTest.versions.filter((v) => v.key !== own.key));
        await new Promise((r) => setTimeout(r, 600));
        return new Response(JSON.stringify("versions" in read ? { ...read, days: openDays(stored) } : { error: read.refused }), { status: "versions" in read ? 200 : 502, headers: { "content-type": "application/json" } });
      }
      if (versions && String(url) === "/api/plans" && init?.method === "PATCH") return new Response(JSON.stringify({ plan: { data: { weeklyPlan: (stored = JSON.parse(String(init.body)).weeklyPlan) } } }), { status: 200, headers: { "content-type": "application/json" } });
      // ?film=1: the plan is "saved" (an id, its posts get ids) and the footage, playback and Build My Video answer
      // from made-up data, so Start filming and the filming steps can be checked here. Uploading is not mocked.
      // ?film=1&team=owner|member|shots|none: made-up team tasks on the lab posts, as the owner, as Umar (the whole of
      // one video), as Sam (single shots) or as Lee (nothing given).
      const team = new URLSearchParams(window.location.search).get("team");
      if (film && (team === "owner" || team === "member" || team === "shots" || team === "none") && String(url).startsWith("/api/tasks?")) {
        const you = team === "owner" ? "owner" : team === "shots" ? "sam" : team === "none" ? "lee" : "umar";
        const people = [
          { userId: "owner", role: "owner", label: you === "owner" ? "You" : "owner@example.com", isYou: you === "owner" },
          { userId: "umar", role: "member", label: you === "umar" ? "You" : "umar@example.com", isYou: you === "umar" },
          { userId: "sara", role: "admin", label: "sara@example.com", isYou: false },
          { userId: "sam", role: "member", label: you === "sam" ? "You" : "sam@example.com", isYou: you === "sam" },
          { userId: "lee", role: "member", label: you === "lee" ? "You" : "lee@example.com", isYou: you === "lee" },
        ];
        const t = (id: string, itemId: string, shot: number, shotLabel: string | null, assigneeId: string, stage: string) => ({ id, workspaceId: "ws", planId: "lab-plan", itemId, day: "Tuesday", title: "Lab post", assigneeId, assignedBy: "owner", dueOn: null, note: null, status: "open", postId: null, doneAt: null, doneBy: null, doneNote: null, createdAt: new Date().toISOString(), shot, shotLabel, stage, stageAt: null, footageAt: null, reviewNote: null, reviewedBy: null, reviewedAt: null });
        const tasks = [{ ...t("t1", "lab-item-0002", -1, null, "umar", "in_progress"), dueOn: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) }, t("t2", "lab-item-0002", 1, "Version one", "sam", "assigned"), t("t3", "lab-item-0001", 3, "The ending", "sam", "assigned")];
        if (big) tasks.splice(0, tasks.length, ...big.handed.map((id, k) => ({ ...t(`b${k}`, id, -1, null, k % 2 ? "sara" : "umar", "in_progress"), dueOn: new Date(Date.now() + (k + 1) * 86_400_000).toISOString().slice(0, 10) })));
        return new Response(JSON.stringify({ enabled: true, canAssign: team === "owner", stages: true, people, tasks }), { status: 200, headers: { "content-type": "application/json" } });
      }
      // A teammate can't change the owner's plan; it has work handed out, so they film only what was given to them.
      if (film && (team === "member" || team === "shots" || team === "none") && String(url) === "/api/plans" && !init?.method) {
        return new Response(JSON.stringify({ plans: [], access: { canChange: { "lab-plan": false }, startRefused: null, handedOut: { "lab-plan": true } } }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (big && String(url) === "/api/plans" && !init?.method) return new Response(JSON.stringify({ plans: [{ id: "lab-plan", created_at: "2026-12-28T15:00:00Z", data: { ...data, weeklyPlan: big.items } }] }), { status: 200, headers: { "content-type": "application/json" } });
      // ?slow=1: the Calendar answers late, so a post opened before it moves to its section while open.
      if (big && String(url) === "/api/plans/lab-plan/outcomes" && new URLSearchParams(window.location.search).has("slow")) await new Promise((r) => setTimeout(r, 8000));
      if (big && String(url) === "/api/plans/lab-plan/outcomes") return new Response(JSON.stringify({ outcome: null, status: big.status, timeZone: "America/New_York" }), { status: 200, headers: { "content-type": "application/json" } });
      // The team lab reads an empty Calendar, so each row shows its status.
      if (film && team && String(url) === "/api/plans/lab-plan/outcomes") return new Response(JSON.stringify({ outcome: null, status: [], timeZone: null }), { status: 200, headers: { "content-type": "application/json" } });
      if (film) {
        const u = String(url);
        const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
        if (u === "/api/plans" && init?.method === "PATCH") {
          const items = ((JSON.parse(String(init.body)) as { weeklyPlan: Record<string, unknown>[] }).weeklyPlan).map((it, k) => ({ ...it, id: it.id ?? `lab-new-${k}`, ...(it.source === "own" && !it.footage ? { footage: LAB_FOOTAGE } : {}) }));
          return json({ plan: { data: { weeklyPlan: items } } });
        }
        if (u === `/api/studio/projects/${LAB_FOOTAGE}`) return json({ id: LAB_FOOTAGE, clips: labClips });
        if (u.startsWith("/api/studio/clips/")) return json({ url: "/landing/reel.mp4", name: "clip" });
        if (u === "/api/studio/projects" && init?.method === "POST") return json({ id: "00000000-0000-4000-8000-00000000b11d" });
        if (u.endsWith("/creative-plan") && init?.method === "PUT") { sessionStorage.setItem("lab.creativePlan", String(init.body)); return json({ ok: true }); }
        if (u.startsWith("/api/studio/projects/")) return json({ id: "x", clips: [] });
      }
      return real(url, init);
    };
    return () => { window.fetch = real; };
  }, []);
  if (!brandKey) return null;
  return (
    <div className="s-page">
      {/* Lab only: change the brand in place, as the brand switcher does (the page stays mounted). */}
      <p className="vw-muted" role="note">Development page with made-up data. Nothing here calls SOCIA&apos;s research.</p>
      <button type="button" className="ov-btn ghost small" data-lab-switch onClick={() => setBrandKey((k) => (k === "lab.a" ? "lab.b" : "lab.a"))}>Lab: switch brand ({brandKey})</button>
      <ContentPlanClient context={{ ...context, brandKey, ...(testing ? { strategy: { experiments: [labTest], pillars: [], secondary_objectives: [], priorities: [], milestones: [], based_on: [], audience: "", primary_objective: "Grow", frequency: { posts_per_week: 3, why: "" } } as unknown as PlanContext["strategy"] } : {}) }} initial={{ data: plan, id: planId }} />
      <div className="dash-stack">
        <PlanRows planId="lab" items={data.weeklyPlan} rows={[
          { index: 0, title: "Over 2 million views for one pizza spot", day: "Tuesday", stage: 1, animated: false },
          { index: 1, title: "Fifty days of silence", day: "Saturday", stage: 2, animated: false },
        ]} />
      </div>
    </div>
  );
}
