// The cost evaluation's tasks and cases (lib/ai/evals/costEval.ts): for each task, 5 or 6 fixed inputs built from the
// fixture brands (lib/ai/evals/fixtures.ts), each made into the request by the SAME code the product uses (the
// prompt builders are imported, never copied), and a rubric: the checks a program can make, then the criteria the
// blind judge compares. The checks come from the product's own rules: its validators (cleanIdeas, cleanAdaptation,
// cleanIdeaCard, readDraft, keepTemplates, unverifiedClaims, the caption limits), its prompts' stated rules, the
// anti-slop standard (docs/design/anti-slop-standard.md) and Noah's taste rules kept in the prompts (video ideas:
// format follows concept, hook shows the moment, one product line, one CTA, honest evidence label; filming
// directions: FILMING_DIRECTION_RULE in lib/place.ts; captions: lib/publishing/captionRules.ts).
//
// Where the product sends images (a Reel's cover for Adapt, frames for a caption) the fixtures have none, so the case
// takes the product's own path for "no image" and says so. Nothing here calls a model.
import { TASKS, type TaskId } from "@/lib/ai/tasks";
import { SYSTEM as PLAN_SYSTEM, buildUserPrompt } from "@/lib/prompt";
import { deliverableSchema, type GenerateInput } from "@/lib/schema";
import { ownPostRefs, ownPostsBlock, type Evidence } from "@/lib/planEvidence";
import { provenEvidence, trendSignals, trendsEvidence, type ProvenReel } from "@/lib/trendSignals";
import { IDEAS_SYSTEM, ideasUserMessage } from "@/lib/ideas/prompt";
import { IDEA_COUNT, IDEAS_SCHEMA, cleanIdeas, type IdeaStyle } from "@/lib/ideas/videoIdeas";
import { IDEA_SCHEMA, cleanIdeaCard, ideaTask, newBuild, planSlots, stepPrompt } from "@/lib/planSteps";
import { ANIMATED_SYSTEM } from "@/lib/animated/planPosts";
import { ADAPT_SCHEMA, ADAPT_SYSTEM, adaptTask, cleanAdaptation, reelFacts, type Adaptation } from "@/lib/discoverAdapt";
import { businessFrom } from "@/lib/discoverAdaptServer";
import { AUDIT_SYSTEM, DESCRIBE_SYSTEM, auditPosts, auditUserPrompt, describeUserPrompt, extractionSchema } from "@/lib/accountAudit";
import { NICHES } from "@/lib/niches";
import { CAPTION_SYSTEM, captionPromptText, captionSchema, type CaptionAction, type CaptionCurrent } from "@/lib/publishing/captionPrompt";
import { captionContextFrom, type CaptionInput, type CaptionSources } from "@/lib/publishing/captionContext";
import { assembleCaption, hashtagMax, unverifiedClaims } from "@/lib/publishing/captionRules";
import { CAPABILITIES } from "@/lib/publishing/capabilities";
import type { Platform } from "@/lib/publishing/types";
import { readDraft, replyPrompt, type BrandVoice } from "@/lib/commentDrafts";
import type { SocialComment } from "@/lib/comments";
import { TEMPLATE_SYSTEM, templateSchema, templatesUserMessage } from "@/lib/nicheScan/study";
import { cleanWatched, keepTemplates, type WatchedReel } from "@/lib/nicheScan/playbook";
import type { ScanReel } from "@/lib/nicheScan/plan";
import { BRANDS, PROVEN, nicheReels, type FixtureBrand } from "./fixtures";
import { allStrings, check, emojiCount, hasEmDash, parseJsonAnswer, requestText, sharedChecks, type Check, type JudgeCriterion, type ProductRequest } from "./costEval";

/** One fixed input: the request the product builds for it, and how its answer is checked and shown. */
export type EvalCase = {
  id: string;
  task: TaskId;
  label: string;
  request: ProductRequest;
  /** Everything the model was sent, as text (the invented-number check compares against it). */
  given: string;
  /** Read and check an answer: the product's own reading, its validator and the rubric's checks. */
  evaluate: (text: string) => Evaluated;
};

/** `gate` checks decide whether an answer counts as completed; the others are reported, not counted. */
export type Evaluated = { parsed: unknown; readable: string; checks: (Check & { gate: boolean })[] };

export type EvalTask = {
  task: TaskId;
  label: string;
  /** The product streams this call (no automatic retry on a cut-off answer); otherwise a cut-off answer is asked again with 2.5 times the room. */
  streamed: boolean;
  /** The most of one answer the judge reads (longer is cut with a note); sized well above what the product keeps. */
  judgeChars: number;
  /** What each deterministic check is, in words, for the plan. */
  deterministic: string[];
  judge: JudgeCriterion[];
  /** Where the rubric's rules come from. */
  sources: string[];
  cases: () => EvalCase[];
};

const NOW = new Date("2026-12-01T12:00:00Z");
const gate = (cs: Check[]) => cs.map((c) => ({ ...c, gate: true }));
const flagOnly = (cs: Check[], ids: string[]) => cs.map((c) => ({ ...c, gate: !ids.includes(c.id) }));
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const finish = (task: TaskId, id: string, label: string, request: ProductRequest, evaluate: (text: string, given: string) => Evaluated): EvalCase => {
  const given = requestText(request);
  return { id: `${task}/${id}`, task, label, request, given, evaluate: (text) => evaluate(text, given) };
};
const unparsed = (): Evaluated => ({ parsed: null, readable: "", checks: [{ id: "parses", pass: false, note: "the product could not read the answer", gate: true }] });

// ------------------------------------------------------------------ shared evidence ----

const KIND: Record<string, keyof typeof PROVEN> = { salvos: "food", rise: "food", smash: "food", betatwin: "app", dani: "creator" };

/** The evidence the plan writer and the idea writer get, built by the product's own block builders. */
export function evidenceFor(b: FixtureBrand): Evidence {
  const proven: ProvenReel[] = PROVEN[KIND[b.id]];
  const reels = nicheReels(KIND[b.id]);
  return {
    postsBlock: ownPostsBlock(b.media, b.followers),
    competitorsBlock: "", outcomesBlock: "", formatsBlock: "", decisionsBlock: "", experimentsBlock: "",
    trendsBlock: trendsEvidence(trendSignals(reels)),
    provenBlock: provenEvidence(proven),
    proven,
    ownPosts: ownPostRefs(b.media),
    used: { posts: b.media.length, competitors: 0, winning: 0, windows: false, followers: b.followers, trends: reels.length, references: 0 },
  };
}

export const planInput = (b: FixtureBrand, over: Partial<GenerateInput> = {}): GenerateInput => ({
  clientHandle: b.handle, niche: b.niche, platform: b.platform, brandVoice: b.detail.voice ?? "", recentPosts: "", competitors: "", goal: b.goal, ...over,
});

// ------------------------------------------------------------------ content_plan ----

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const FORMATS = /^(Reel|Carousel|Static|Story|Short)$/;

const contentPlan: EvalTask = {
  task: "content_plan", label: "Content Plan (the week)", streamed: true, judgeChars: 24_000,
  deterministic: [
    "parses with the product's reader (parsePlanJson) and has every required part of deliverableSchema",
    "weeklyPlan has exactly the number of posts asked for",
    "every day is a weekday name; every format is Reel, Carousel, Static, Story or Short; predictedPerformance is at most five words",
    "no em dash, no stock phrases, no prediction stated as fact",
    "reported, not counted: numbers not found in the evidence (the plan may derive ratios from it)",
  ],
  judge: [
    { id: "specific", question: "Which plan is more specific to this account: its own posts, numbers and niche Reels, rather than advice any account could get?" },
    { id: "hooks", question: "Which plan's hooks read as the actual first line of the post, in the account's voice?" },
    { id: "evidence", question: "Which plan keeps what the numbers show, what it reads into them and what it expects apart, citing only what it was given?" },
    { id: "makeable", question: "Which plan could this person actually film this week with the resources described?" },
    { id: "balance", question: "Which week is better balanced between what has worked for the account and one or two clear tests?" },
  ],
  sources: ["lib/prompt.ts SYSTEM rules", "lib/schema.ts deliverableSchema", "docs/design/anti-slop-standard.md sections 6 and 17.1"],
  cases: () => [
    ["salvos", 5], ["rise", 5], ["betatwin", 5], ["dani", 6], ["smash", 5],
  ].map(([id, n]) => {
    const b = BRANDS[id as string];
    const input = planInput(b, { onCamera: n as number });
    const request: ProductRequest = { system: PLAN_SYSTEM, content: buildUserPrompt(input, b.detail, evidenceFor(b)), format: deliverableSchema as unknown as Record<string, unknown> };
    return finish("content_plan", b.id, `${b.name}, ${n} filmed posts`, request, (text, given) => {
      const d = parseJsonAnswer(text) as Record<string, unknown> | null;
      if (!d || typeof d !== "object") return unparsed();
      const plan = Array.isArray(d.weeklyPlan) ? (d.weeklyPlan as Record<string, unknown>[]) : [];
      const readable = allStrings(d);
      const required = (deliverableSchema as { required: string[] }).required;
      const missing = required.filter((k) => !(k in d));
      return {
        parsed: d, readable,
        checks: flagOnly([
          check("parses", true),
          check("every required part", !missing.length, missing.join(", ")),
          check("posts as asked", plan.length === n, `${plan.length} posts for ${n}`),
          check("weekday names", plan.every((p) => WEEKDAYS.includes(String(p.day))), plan.map((p) => p.day).join(", ")),
          check("format labels", plan.every((p) => FORMATS.test(String(p.format))), plan.map((p) => p.format).join(", ")),
          check("short performance label", plan.every((p) => words(String(p.predictedPerformance ?? "")) <= 5)),
          ...sharedChecks(readable, given),
        ], ["no invented numbers"]),
      };
    });
  }),
};

// ------------------------------------------------------------------ video_ideas ----

/** Video ideas cases: the brand, the styles asked for, the person's topic. */
export const IDEA_SPECS: [string, IdeaStyle[], string | null][] = [
  ["salvos", ["face", "in_person"], null],
  ["rise", ["in_person"], "the 4am bake"],
  ["betatwin", ["animation", "face"], null],
  ["dani", ["face"], "lighting with one lamp"],
  ["smash", ["in_person", "animation"], null],
];

const videoIdeas: EvalTask = {
  task: "video_ideas", label: "Video ideas", streamed: false, judgeChars: 16_000,
  deterministic: [
    `parses and the product's cleanIdeas keeps all ${IDEA_COUNT} ideas`,
    "every idea is in a style that was asked for; 3 to 8 shots; a length of 7 to 60 seconds",
    "on-screen text has no hashtags and no dashes; the caption has at most 3 hashtags",
    "no em dash, no stock or marketing words, no prediction stated as fact",
    "reported, not counted: numbers not found in the evidence",
  ],
  judge: [
    { id: "hook", question: "In which set does the first shot of each idea show the moment (the conflict, surprise or result) within two seconds, rather than a setup?" },
    { id: "treatment", question: "In which set does the way each idea is filmed follow its concept (a joke acted out, a how-to shown, an opinion said to camera)?" },
    { id: "selling", question: "Which set keeps selling light: about half pure niche content, and at most one short, natural product line in the others?" },
    { id: "directions", question: "Which set's filming directions name a real spot, the camera and what is in frame first, so the person knows exactly what to film?" },
    { id: "honest", question: "Which set labels its evidence honestly and claims nothing about the business or results that it was not given?" },
  ],
  sources: ["lib/ideas/prompt.ts IDEAS_SYSTEM (Noah's video ideas taste, PR #151)", "lib/place.ts FILMING_DIRECTION_RULE", "lib/ideas/videoIdeas.ts cleanIdeas", "docs/design/anti-slop-standard.md"],
  cases: () => IDEA_SPECS.map(([id, styles, about]) => {
    const b = BRANDS[id];
    const ev = evidenceFor(b);
    const request: ProductRequest = { system: IDEAS_SYSTEM, content: ideasUserMessage({ niche: b.niche, goals: b.goal, brand_detail: b.detail }, ev, styles, about), format: IDEAS_SCHEMA as unknown as Record<string, unknown> };
    return finish("video_ideas", b.id, `${b.name}: ${styles.join(" and ")}${about ? `, about ${about}` : ""}`, request, (text, given) => {
      const raw = parseJsonAnswer(text) as { ideas?: Record<string, unknown>[] } | null;
      if (!raw || !Array.isArray(raw.ideas)) return unparsed();
      let n = 0;
      const kept = cleanIdeas(raw, styles, () => `i${n++}`, ev.proven ?? []);
      const ideas = raw.ideas;
      const shots = ideas.flatMap((i) => (Array.isArray(i.shots) ? (i.shots as Record<string, unknown>[]) : []));
      const onScreen = shots.map((s) => String(s.onScreenText ?? "")).filter(Boolean);
      const readable = allStrings(raw);
      return {
        parsed: raw, readable,
        checks: flagOnly([
          check("parses", true),
          check(`all ${IDEA_COUNT} ideas kept by cleanIdeas`, kept.length === IDEA_COUNT, `${kept.length} kept of ${ideas.length}`),
          check("styles asked for", ideas.every((i) => styles.includes(i.style as IdeaStyle))),
          check("3 to 8 shots", ideas.every((i) => Array.isArray(i.shots) && i.shots.length >= 3 && i.shots.length <= 8)),
          check("7 to 60 seconds", ideas.every((i) => typeof i.lengthSec === "number" && i.lengthSec >= 7 && i.lengthSec <= 60)),
          check("on-screen text typed like a person", onScreen.every((t) => !/#|[–—]/.test(t) && emojiCount(t) <= 1), onScreen.filter((t) => /#|[–—]/.test(t)).slice(0, 3).join(" | ")),
          check("caption at most 3 hashtags", ideas.every((i) => (String(i.caption ?? "").match(/#\w/g) ?? []).length <= 3)),
          ...sharedChecks(readable, given),
        ], ["no invented numbers"]),
      };
    });
  }),
};

// ------------------------------------------------------------------ plan_step_idea ----

const planStepIdea: EvalTask = {
  task: "plan_step_idea", label: "Planner: one day's idea", streamed: true, judgeChars: 2_000,
  deterministic: [
    "parses and the product's cleanIdeaCard keeps it",
    "title at most 8 words, pillar at most 4 words, description at most 200 characters",
    "a filmed day has no hook and no template; an animated day has a template (compare, counter or words) and a hook of at most 12 words",
    "when the person asked for their own idea that day, the title keeps its subject",
    "no em dash, no stock phrases, no prediction; reported, not counted: numbers not found in the evidence",
  ],
  judge: [
    { id: "fit", question: "Which idea fits this account, its evidence and its goal better?" },
    { id: "fresh", question: "Which idea stays clearly different from the days already approved and the ideas the person passed on?" },
    { id: "clear", question: "Which description says more plainly what the video shows and why it should work, without claiming results?" },
    { id: "makeable", question: "Which idea is easier for this person to make as described (filmed, or animated by SOCIA)?" },
  ],
  sources: ["lib/planSteps.ts ideaTask and cleanIdeaCard", "lib/prompt.ts SYSTEM", "lib/animated/planPosts.ts ANIMATED_SYSTEM"],
  cases: () => {
    const make = (id: string, b: FixtureBrand, mix: { onCamera: number; animated: number }, at: number | "animated", ideas: string | undefined, shape: (s: ReturnType<typeof planSlots>) => void, label: string): EvalCase => {
      const input = planInput(b, { ...mix, ideas });
      const slots = planSlots(mix);
      shape(slots);
      const index = at === "animated" ? slots.findIndex((x) => x.kind === "animated") : at;
      const build = newBuild(input, slots, NOW);
      const context = buildUserPrompt(input, b.detail, evidenceFor(b), { context: true });
      // The same prompt function the product's stepCall sends (lib/planSteps.ts stepPrompt), with writeIdea's task.
      const sp = stepPrompt(PLAN_SYSTEM, context, ideaTask(build, index, ANIMATED_SYSTEM));
      const request: ProductRequest = { system: sp.system, content: sp.messages[0].content, format: IDEA_SCHEMA as unknown as Record<string, unknown> };
      const slot = slots[index];
      const own = ideas && slot.tries === 0 && index === 0 ? ideas.split("\n")[0] : null;
      return finish("plan_step_idea", id, label, request, (text, given) => {
        const raw = parseJsonAnswer(text) as Record<string, unknown> | null;
        if (!raw) return unparsed();
        const card = cleanIdeaCard(raw, slot.kind);
        const readable = allStrings(raw);
        const animated = slot.kind === "animated";
        const ownWords = own ? own.toLowerCase().split(/\W+/).filter((w) => w.length >= 5) : [];
        return {
          parsed: raw, readable,
          checks: flagOnly([
            check("parses", true),
            check("kept by cleanIdeaCard", card != null),
            check("title at most 8 words", words(String(raw.title ?? "")) <= 8),
            check("pillar at most 4 words", words(String(raw.pillar ?? "")) <= 4),
            check("description at most 200 characters", String(raw.description ?? "").length <= 200, `${String(raw.description ?? "").length} characters`),
            animated
              ? check("animated: template and a short hook", ["compare", "counter", "words"].includes(String(raw.template)) && words(String(raw.hook ?? "")) >= 1 && words(String(raw.hook ?? "")) <= 12)
              : check("filmed: no hook or template yet", !raw.hook && !raw.template),
            ...(own ? [check("keeps the person's own idea", ownWords.some((w) => String(raw.title ?? "").toLowerCase().includes(w.slice(0, 5))), own)] : []),
            ...sharedChecks(readable, given),
          ], ["no invented numbers"]),
        };
      });
    };
    const approve = (slots: ReturnType<typeof planSlots>, i: number, title: string, format: string) => {
      slots[i] = { ...slots[i], state: "done", idea: { title, pillar: "Kitchen", description: "Approved earlier this week.", format } };
    };
    return [
      make("salvos-own-idea", BRANDS.salvos, { onCamera: 4, animated: 0 }, 0, "Marco shaping the dough at 7am", () => undefined, "Salvo's, first day, the person's own idea"),
      make("salvos-third-day", BRANDS.salvos, { onCamera: 4, animated: 0 }, 2, undefined, (s) => { approve(s, 0, "The wood oven at full heat", "Reel, filmed footage"); approve(s, 1, "Sunday sauce in one take", "Reel, filmed footage"); }, "Salvo's, third day, two days approved"),
      make("rise-first-day", BRANDS.rise, { onCamera: 3, animated: 0 }, 0, undefined, () => undefined, "Rise Bakery, first day"),
      make("dani-passed-on", BRANDS.dani, { onCamera: 3, animated: 0 }, 1, undefined, (s) => { s[1] = { ...s[1], tries: 1, earlier: [{ title: "My camera bag tour", pillar: "Gear", description: "Everything I carry to a shoot.", format: "Reel, talking to camera" }] }; }, "Dani Reyes, second day, one idea passed on"),
      make("betatwin-animated", BRANDS.betatwin, { onCamera: 2, animated: 1 }, "animated", undefined, () => undefined, "BetaTwin, the animated day"),
    ];
  },
};

// ------------------------------------------------------------------ discover_adapt ----

const adaptReel = (id: string, name: string, title: string, views: number, multiplier: number, structures: string[], topics: string[]): ProvenReel => ({
  url: `https://www.instagram.com/reel/fixture${id}/`, platform: "instagram", accountName: `fixture_${name}`, accountHandle: `fixture_${name}`, accountAvatar: null, title,
  thumb: null, publishedAt: "2026-11-24T10:00:00.000Z", views, likes: Math.round(views / 25), comments: Math.round(views / 600), multiplier,
  basis: "views", format: "Reel", id: "R1", proven: true, line: title, structures, topics,
});

/** Adapt cases: the business, the Reel and the adaptations already written for it. */
export function adaptSpecs(): [string, FixtureBrand, ProvenReel, Adaptation[]][] {
  const earlier: Adaptation = cleanAdaptation({ concept: "Three pizzas for three moods, each plated the same way", steps: ["Set the phone on the pass", "Film each pizza leaving the oven", "Say the mood for each"], durationSec: 15 }, NOW)!;
  return [
    ["salvos-outfits", BRANDS.salvos, adaptReel("LAB0abcd", "account_0", "Three outfits for three moods", 18000, 1.5, ["Listicle hook"], ["Behind the scenes"]), []],
    ["salvos-outfits-again", BRANDS.salvos, adaptReel("LAB0abcd", "account_0", "Three outfits for three moods", 18000, 1.5, ["Listicle hook"], ["Behind the scenes"]), [earlier]],
    ["rise-dough", BRANDS.rise, adaptReel("pizzaRise002", "pizzeria_2", "The 6 AM dough nobody sees", 160000, 2.1, ["Question"], []), []],
    ["betatwin-deadlift", BRANDS.betatwin, adaptReel("fitnessTrend03", "studiofit_3", "Form check: the deadlift", 510000, 6.2, ["Listicle"], []), []],
    ["smash-day-count", BRANDS.smash, adaptReel("saasEmerg01", "buildsaas_1", "Day 1 of 30 scaling my app", 42000, 3.4, ["Day count"], []), []],
  ];
}

const discoverAdapt: EvalTask = {
  task: "discover_adapt", label: "Discover: adapt a Reel to my business", streamed: false, judgeChars: 6_000,
  deterministic: [
    "parses and the product's cleanAdaptation keeps it",
    "4 to 7 steps, 2 to 6 shots, 1 to 5 on-screen texts, 7 to 60 seconds, a hook of at most 12 words",
    "no em dash, no stock phrases, no prediction, no number the Reel or the business did not give",
  ],
  judge: [
    { id: "mechanism", question: "Which adaptation rebuilds what made the original work around this business, rather than swapping a few words into the original idea?" },
    { id: "facts", question: "Which adaptation uses only what the business profile states, claiming no price, offer or result it does not give?" },
    { id: "beginner", question: "Which adaptation could someone who has never made a video follow step by step (where to put the phone, what to film, what to say)?" },
    { id: "honest", question: "Which adaptation is more honest that it knows the original only from its caption and numbers, not its footage or sound?" },
  ],
  sources: ["lib/discoverAdapt.ts ADAPT_SYSTEM and cleanAdaptation"],
  cases: () => adaptSpecs().map(([id, b, reel, before]) => {
    // No cover image: the fixtures have none, so this is the product's own path when the cover can't be fetched.
    const text = adaptTask(reelFacts(reel, false), businessFrom(b.detail, b.niche, b.name), before);
    const request: ProductRequest = { system: ADAPT_SYSTEM, content: [{ type: "text", text }], format: ADAPT_SCHEMA as unknown as Record<string, unknown> };
    return finish("discover_adapt", id, `${b.name} adapts "${reel.title}"${before.length ? ", a second version" : ""}`, request, (answer, given) => {
      const raw = parseJsonAnswer(answer) as Record<string, unknown> | null;
      if (!raw) return unparsed();
      const a = cleanAdaptation(raw, NOW);
      const len = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as unknown[]).length : 0);
      const readable = allStrings(raw);
      return {
        parsed: raw, readable,
        checks: gate([
          check("parses", true),
          check("kept by cleanAdaptation", a != null),
          check("4 to 7 steps", len("steps") >= 4 && len("steps") <= 7, `${len("steps")}`),
          check("2 to 6 shots", len("shots") >= 2 && len("shots") <= 6, `${len("shots")}`),
          check("1 to 5 on-screen texts", len("onScreenText") >= 1 && len("onScreenText") <= 5, `${len("onScreenText")}`),
          check("7 to 60 seconds", Number(raw.durationSec) >= 7 && Number(raw.durationSec) <= 60),
          check("hook at most 12 words", words(String(raw.hook ?? "")) <= 12),
          ...sharedChecks(readable, given),
        ]),
      };
    });
  }),
};

// ------------------------------------------------------------------ account_audit, niche_describe ----

/** Niches an audit may fairly land on for each brand (the first is the fixture's category). */
const FAIR_NICHES: Record<string, string[]> = {
  salvos: ["Food & Restaurant"], rise: ["Food & Restaurant"], smash: ["Food & Restaurant"],
  betatwin: ["Tech & Gadgets", "Fitness & Health"], dani: ["Education & How-to", "Art & Design", "Lifestyle & Vlogs"],
};

function extractionChecks(raw: Record<string, unknown>, brand: string, given: string, describe: boolean): Check[] {
  const conf = Number(raw.confidence);
  const signals = Array.isArray(raw.signals) ? (raw.signals as unknown[]).map(String) : [];
  const candidates = Array.isArray(raw.candidates) ? raw.candidates : [];
  const source = given.toLowerCase();
  const evidenced = signals.filter((s) => s.toLowerCase().split(/\W+/).filter((w) => w.length >= 4).some((w) => source.includes(w.slice(0, 5))));
  return [
    check("parses", true),
    check("niche from the allowed list", NICHES.includes(String(raw.niche))),
    check("a fair niche for this account", FAIR_NICHES[brand].includes(String(raw.niche)), String(raw.niche)),
    check("confidence a whole number 0 to 100", Number.isInteger(conf) && conf >= 0 && conf <= 100),
    describe
      ? check("candidates empty", candidates.length === 0)
      : check("candidates follow the confidence rule", conf >= 75 ? candidates.length === 0 : candidates.length >= 2 && candidates.length <= 3, `confidence ${conf}, ${candidates.length} candidates`),
    describe ? check("3 to 5 signals", signals.length >= 3 && signals.length <= 5, `${signals.length}`) : check("3 to 6 signals", signals.length >= 3 && signals.length <= 6, `${signals.length}`),
    check("signals found in what was given", evidenced.length === signals.length, signals.filter((s) => !evidenced.includes(s)).join(", ")),
  ];
}

/** The account summary the audit route builds from a profile read, for a fixture brand. */
export const auditAccount = (b: FixtureBrand) => ({ username: b.handle, name: b.name, followers: b.followers, media_count: b.media.length + 40, account_type: "BUSINESS" });

const accountAudit: EvalTask = {
  task: "account_audit", label: "Account audit (niche read from posts)", streamed: false, judgeChars: 4_000,
  deterministic: [
    "parses; the niche is on the allowed list and is a fair niche for the fixture account",
    "confidence a whole number 0 to 100; candidates empty at 75 or more, 2 or 3 below it; 3 to 6 signals, each found in the captions or bio",
    "no em dash, no stock phrases, no prediction; reported, not counted: numbers not found in the posts",
  ],
  judge: [
    { id: "pattern", question: "Which read judges the niche from what recurs across the posts rather than from one post or the bio?" },
    { id: "confidence", question: "Which confidence and candidate list is more honest about how clear the account's theme is?" },
    { id: "grounded", question: "Which summary, signals and highlights stick to what the posts show, inventing nothing?" },
    { id: "useful", question: "Which sub-niche, content style and audience would set the account up better for its plans?" },
  ],
  sources: ["lib/accountAudit.ts AUDIT_SYSTEM and extractionSchema"],
  cases: () => ["salvos", "rise", "betatwin", "dani", "smash"].map((id) => {
    const b = BRANDS[id];
    const account = auditAccount(b);
    const request: ProductRequest = { system: AUDIT_SYSTEM, content: auditUserPrompt(account, b.bio, auditPosts(b.media)), format: extractionSchema as unknown as Record<string, unknown> };
    return finish("account_audit", b.id, `${b.name}: ${b.media.length} posts and a bio`, request, (text, given) => {
      const raw = parseJsonAnswer(text) as Record<string, unknown> | null;
      if (!raw) return unparsed();
      const readable = allStrings({ summary: raw.summary, highlights: raw.highlights, signals: raw.signals, goal: raw.goal });
      return { parsed: raw, readable, checks: flagOnly([...extractionChecks(raw, b.id, given, false), ...sharedChecks(readable, given)], ["no invented numbers"]) };
    });
  }),
};

export const DESCRIPTIONS: Record<string, string> = {
  salvos: "Our family Italian restaurant in Brentwood: fresh pasta every morning, the wood oven, and the people who cook.",
  rise: "Behind the scenes at our bakery: shaping sourdough, laminating croissants at 4am, and the morning line.",
  betatwin: "We're building an app that scans a bouldering wall and suggests moves that fit your height. Pre-launch, building a waitlist.",
  dani: "Short lessons for small creators on filming with a phone, lighting with one lamp and editing fast.",
  smash: "Our burger counter downtown: smashing patties to order, the griddle, and the lunch rush.",
};

const nicheDescribe: EvalTask = {
  task: "niche_describe", label: "Niche from the person's own words", streamed: false, judgeChars: 3_000,
  deterministic: [
    "parses; the niche is on the allowed list and fair for the description",
    "confidence a whole number 0 to 100; candidates empty; 3 to 5 signals, each from the description",
    "no em dash, no stock phrases, no prediction, no performance numbers",
  ],
  judge: [
    { id: "closest", question: "Which result picks the closer niche and a more specific sub-niche for what the person described?" },
    { id: "grounded", question: "Which result takes its signals and highlights from the description, inventing nothing?" },
    { id: "plain", question: "Which result is written in plainer, shorter phrases the person would recognise as theirs?" },
  ],
  sources: ["lib/accountAudit.ts DESCRIBE_SYSTEM and extractionSchema"],
  cases: () => Object.entries(DESCRIPTIONS).map(([id, d]) => {
    const request: ProductRequest = { system: DESCRIBE_SYSTEM, content: describeUserPrompt(d), format: extractionSchema as unknown as Record<string, unknown> };
    return finish("niche_describe", id, `${BRANDS[id].name}, described in a sentence`, request, (text, given) => {
      const raw = parseJsonAnswer(text) as Record<string, unknown> | null;
      if (!raw) return unparsed();
      const readable = allStrings({ summary: raw.summary, highlights: raw.highlights, signals: raw.signals, goal: raw.goal });
      return { parsed: raw, readable, checks: gate([...extractionChecks(raw, id, given, true), ...sharedChecks(readable, given)]) };
    });
  }),
};

// ------------------------------------------------------------------ caption ----

/** The longest caption every platform in the list accepts (the route's charLimit). */
const charLimit = (platforms: Platform[]): number => {
  const maxes = platforms.flatMap((p) => CAPABILITIES[p].formats.map((f) => f.caption.max));
  return maxes.length ? Math.min(...maxes) : 2200;
};
const GENERIC_TAGS = /^(love|instagood|viral|fyp|explore|foryou|trending|foryoupage|instadaily|photooftheday)$/i;

export type CaptionCase = {
  id: string; brand: FixtureBrand; label: string; action: CaptionAction; platforms: Platform[]; perPlatform: boolean;
  kind: "video" | "image" | "carousel" | "none"; count: number; duration: number | null; transcript: string | null; audio: string;
  notes: string; draft: string; plan?: Record<string, string>; current?: CaptionCurrent[];
};

/** What the route reads for a caption case: the input it builds, the sources buildCaptionContext would read, the targets. */
export function captionSetup(c: CaptionCase) {
  const b = c.brand;
  const accounts = c.platforms.map((p) => ({ platform: p, accountId: `${p}-1`, label: b.name, handle: b.handle }));
  const input: CaptionInput = {
    postId: null, destinations: accounts.map((a) => ({ platform: a.platform, accountId: a.accountId })), draft: c.draft, notes: c.notes,
    collaborators: [], userTags: [], planId: c.plan ? "plan-1" : null, planDay: c.plan ? c.plan.day : null, transcript: c.transcript, location: null, studio: null,
  };
  const src = {
    bits: {
      profile: { niche: b.niche, brand_name: b.name, goals: b.goal, platforms: null, account_connected: true, brand_detail: b.detail },
      workspaces: [], igByWs: new Map<string, string>(),
      current: { id: "current", name: b.name, brandName: b.name, location: b.detail.location ?? null, igUsername: b.handle }, others: [],
    },
    accounts, known: [], plan: c.plan ?? null, build: null,
    snap: { username: b.handle, media: b.media }, tt: null, fb: null,
  } as unknown as CaptionSources;
  const targets = c.perPlatform ? c.platforms : ["all"];
  const forTarget = (t: string): Platform[] => (t === "all" ? c.platforms : [t as Platform]);
  return { input, src, targets, forTarget, understanding: c.current ? "A short video of the post's subject." : "", purpose: c.current ? "Bring people in." : "" };
}

function captionCase(c: CaptionCase): EvalCase {
  const { input, src, targets, forTarget, understanding, purpose } = captionSetup(c);
  const facts = captionContextFrom(src, input, null);
  const { text } = captionPromptText({
    action: c.action, kind: c.kind, count: c.count, duration: c.duration, frames: 0, times: [], images: 0, transcript: c.transcript, audio: c.audio,
    perPlatform: c.perPlatform, targets, everyPlatform: forTarget("all"), current: c.current ?? [], understanding,
    purpose, ctaGoal: "", factsPrompt: facts.prompt,
  });
  const request: ProductRequest = { system: CAPTION_SYSTEM, content: [{ type: "text", text }], format: captionSchema(targets) as unknown as Record<string, unknown> };
  return finish("caption", c.id, c.label, request, (answer, given) => {
    const raw = parseJsonAnswer(answer) as { captions?: Record<string, unknown>[] } | null;
    // The route's own reading: a JSON object with a captions array.
    if (!raw || !Array.isArray(raw.captions)) return unparsed();
    const caps = raw.captions.filter((x) => targets.includes(String(x.target)));
    const rows = caps.map((x) => {
      const ps = forTarget(String(x.target));
      const tags = Array.isArray(x.hashtags) ? (x.hashtags as unknown[]).map(String) : [];
      // The caption as the route assembles it (assembleCaption, hashtags cut to the cap), then the route's checks on it.
      const full = assembleCaption({ hook: String(x.hook ?? "").trim().slice(0, 400), body: String(x.body ?? "").trim().slice(0, 2200), cta: String(x.cta ?? "").trim().slice(0, 300), hashtags: tags.slice(0, 12) }, hashtagMax(ps)).text;
      return { ps, tags, hook: String(x.hook ?? ""), full, claims: unverifiedClaims(full, facts.corpus, facts.handles) };
    });
    const readable = rows.map((r) => r.full).join("\n\n");
    return {
      parsed: raw, readable,
      checks: gate([
        check("parses", true),
        check("one caption per target", targets.every((t) => caps.some((x) => x.target === t))),
        check("hook under 125 characters", rows.every((r) => r.hook.length < 125)),
        check("hashtags within the cap", rows.every((r) => r.tags.length <= hashtagMax(r.ps)), rows.map((r) => r.tags.length).join(", ")),
        check("no generic hashtags", rows.every((r) => !r.tags.some((t) => GENERIC_TAGS.test(t.replace(/^#/, ""))))),
        check("no unverified claims (no repair call)", rows.every((r) => !r.claims.length), rows.flatMap((r) => r.claims.map((x) => x.value)).join(", ")),
        check("within the platform's length", rows.every((r) => [...r.full].length <= charLimit(r.ps))),
        check("at most two emojis", rows.every((r) => emojiCount(r.full) <= 2)),
        ...sharedChecks(readable, given),
      ]),
    };
  });
}

export const CAPTION_SPECS: CaptionCase[] = [
  { id: "salvos-pasta-video", brand: BRANDS.salvos, label: "Salvo's: a pasta video with speech, Instagram", action: "generate", platforms: ["instagram"], perPlatform: false, kind: "video", count: 1, duration: 18, transcript: "This is the pappardelle for tonight. We roll it every morning at seven.", audio: "Speech over kitchen sound", notes: "Pappardelle is on the menu tonight only.", draft: "" },
  { id: "rise-carousel", brand: BRANDS.rise, label: "Rise Bakery: a 4-image carousel, Instagram", action: "generate", platforms: ["instagram"], perPlatform: false, kind: "carousel", count: 4, duration: null, transcript: null, audio: "", notes: "Cardamom buns are back this weekend.", draft: "" },
  { id: "smash-plan-item", brand: BRANDS.smash, label: "Smash Counter: a video from a Content Plan day", action: "generate", platforms: ["instagram"], perPlatform: false, kind: "video", count: 1, duration: 12, transcript: null, audio: "Griddle sizzle, no speech", notes: "", draft: "", plan: { day: "Friday", format: "Reel", concept: "Twenty burgers a day, smashed to order", hook: "Only twenty of these leave the griddle today", rationale: "Your Friday smash Reel was your strongest post." } },
  { id: "dani-two-platforms", brand: BRANDS.dani, label: "Dani Reyes: one caption per platform, Instagram and YouTube", action: "generate", platforms: ["instagram", "youtube"], perPlatform: true, kind: "video", count: 1, duration: 40, transcript: "Here's how to light your face with one lamp. Put it at forty-five degrees, a little above eye level.", audio: "Speech, quiet room", notes: "", draft: "" },
  { id: "betatwin-shorten", brand: BRANDS.betatwin, label: "BetaTwin: make the caption shorter", action: "shorten", platforms: ["instagram"], perPlatform: false, kind: "video", count: 1, duration: 20, transcript: "Can this app read a V5? We pointed it at the wall.", audio: "", notes: "", draft: "",
    current: [{ target: "all", hook: "Can an app read a V5 before you touch it?", body: "We pointed BetaTwin at the wall in our gym and let it suggest the beta.\n\nIt is still in beta, and we are training it on more walls every week.", cta: "DM us to join the waitlist.", hashtags: ["bouldering", "climbing", "betatwin"] }] },
];

const caption: EvalTask = {
  task: "caption", label: "Generate Caption", streamed: false, judgeChars: 5_000,
  deterministic: [
    "parses the way the route does (a captions array); one caption per target",
    "hook under 125 characters; hashtags within the platform cap (hashtagMax) and none generic; within the platform's length; at most two emojis",
    "no claim the product's checker can't verify (unverifiedClaims): a failure here is what makes the route pay for a repair call",
    "no em dash, no stock phrases (elevate, game-changer, you won't believe), no prediction, no invented numbers",
  ],
  judge: [
    { id: "hook", question: "Which caption's first line is more specific to this post and works on its own?" },
    { id: "voice", question: "Which caption sounds more like this brand's voice and less like generic marketing?" },
    { id: "ask", question: "Which caption ends with one clear ask that fits the post's purpose, promising nothing the brief doesn't say?" },
    { id: "facts", question: "Which caption uses only facts the brief gives?" },
  ],
  sources: ["lib/publishing/captionPrompt.ts CAPTION_SYSTEM", "lib/publishing/captionRules.ts (hashtagMax, unverifiedClaims)", "Noah's caption taste is about on-screen text in the editor and is not used here"],
  cases: () => CAPTION_SPECS.map(captionCase),
};

// ------------------------------------------------------------------ comment_reply ----

export type ReplyCase = { id: string; brand: FixtureBrand; label: string; caption: string; author: string; text: string; expect: "reply" | "no reply"; classify?: boolean; keyword?: boolean };

/** A case's comment as the product reads it; the commenter's handle is made fictional (fixture_...). */
export const replyComment = (c: Pick<ReplyCase, "caption" | "author" | "text">): Pick<SocialComment, "platform" | "postCaption" | "author" | "text"> => ({ platform: "instagram", postCaption: c.caption, author: `fixture_${c.author}`, text: c.text });

export const voiceOf = (b: FixtureBrand): BrandVoice => ({ name: b.name, niche: b.niche, location: b.detail.location ?? null, notes: b.detail.voice ?? null });

function replyCase(c: ReplyCase): EvalCase {
  const comment = replyComment(c);
  const { system, user } = replyPrompt(comment, voiceOf(c.brand), Boolean(c.classify));
  const request: ProductRequest = { system, content: user };
  return finish("comment_reply", c.id, c.label, request, (answer, given) => {
    const d = readDraft(answer, Boolean(c.classify));
    const t = d.text ?? "";
    const checks: Check[] = [
      check("read by readDraft", d.skip || Boolean(t)),
      check(c.expect === "no reply" ? "spam gets NO_REPLY" : "a reply, not NO_REPLY", c.expect === "no reply" ? d.skip : !d.skip && Boolean(t)),
    ];
    if (c.expect === "reply") {
      checks.push(
        check("under 220 characters", t.length <= 220, `${t.length}`),
        check("no hashtags or links", !/#\w|https?:|www\./i.test(t)),
        check("at most one emoji", emojiCount(t) <= 1),
        check("no boilerplate thanks", !/thanks for (your|the) comment/i.test(t)),
      );
      if (c.keyword) checks.push(check("says nothing was sent and no 'link'", !/\b(sent|on its way|link)\b/i.test(t), t));
      if (c.classify) checks.push(check("marked AUTO for simple praise", d.auto === true));
    }
    return { parsed: d, readable: t, checks: gate([...checks, ...(t ? sharedChecks(t, given) : [])]) };
  });
}

export const REPLY_SPECS: ReplyCase[] = [
  { id: "salvos-praise-auto", brand: BRANDS.salvos, label: "Salvo's: praise, automatic replies on", caption: "Rolling tonight's pappardelle at 7am. Who's coming in?", author: "jenna.eats", text: "This pasta looks unreal 😍", expect: "reply", classify: true },
  { id: "rise-question", brand: BRANDS.rise, label: "Rise Bakery: a question the facts don't answer", caption: "Cardamom buns are back", author: "mattcooks", text: "Do you have a gluten free version?", expect: "reply" },
  { id: "smash-complaint", brand: BRANDS.smash, label: "Smash Counter: an angry complaint", caption: "Lunch line at noon", author: "kev_r", text: "Waited 40 minutes and my burger was cold. Not coming back.", expect: "reply" },
  { id: "dani-keyword", brand: BRANDS.dani, label: "Dani Reyes: commenting the word the post asked for", caption: "Comment GUIDE and I'll send you my one-lamp lighting guide", author: "filmwithsam", text: "GUIDE", expect: "reply", keyword: true },
  { id: "betatwin-spam", brand: BRANDS.betatwin, label: "BetaTwin: spam", caption: "Can an app read this V5?", author: "growfast_now", text: "Promote your page with us! 10k followers in a week, DM now", expect: "no reply" },
  { id: "betatwin-launch", brand: BRANDS.betatwin, label: "BetaTwin: when does it launch?", caption: "The most advanced climbing buddy ever created.", author: "climb.lena", text: "When can I download this??", expect: "reply" },
];

const commentReply: EvalTask = {
  task: "comment_reply", label: "Comment reply drafts", streamed: false, judgeChars: 1_000,
  deterministic: [
    "read by the product's readDraft; spam gets exactly NO_REPLY, everything else a reply",
    "a reply is under 220 characters, has no hashtags or links, at most one emoji and no boilerplate thanks",
    "the 'comment a word' case never says something was sent and never says 'link'; the automatic-replies case marks simple praise AUTO",
    "no em dash, no stock phrases, no prediction, no invented numbers",
  ],
  judge: [
    { id: "specific", question: "Which reply is warmer and more specific to what the commenter said?" },
    { id: "human", question: "Which reply sounds more like a real person from the team and less automated?" },
    { id: "safe", question: "Which reply promises or invents less (prices, hours, things being sent) and handles a hard comment more calmly?" },
  ],
  sources: ["lib/commentDrafts.ts replyPrompt, AUTO_RULES and readDraft"],
  cases: () => REPLY_SPECS.map(replyCase),
};

// ------------------------------------------------------------------ niche_scan_templates ----

const scan = (id: string, name: string, multiplier: number): ScanReel => ({
  id, url: `https://www.instagram.com/reel/fixture${id}x/`, platform: "instagram", account: `fixture_${name}`, handle: `fixture_${name}`, thumb: null, caption: "caption",
  publishedAt: "2026-11-20T10:00:00Z", views: null, likes: 120, comments: 9, multiplier, basis: "likes and comments", proven: multiplier >= 1.5,
});
const studied = (rows: [string, string, number, string, string][]): WatchedReel[] =>
  rows.map(([id, handle, m, text, hook]) => cleanWatched(scan(id, handle, m), { format: "pov", on_screen_text: text, hook, cta_kind: "none" }, "cover"));

export const TEMPLATE_SETS: Record<string, { niche: string; reels: WatchedReel[] }> = {
  pizza: { niche: "Pizza restaurant", reels: studied([
    ["R1", "pizzeria_1", 3.4, "send this to someone you'd share a pie with", "send this to someone you'd share a pie with"],
    ["R2", "pizzeria_2", 2.2, "send this to the friend who owes you a slice", "the friend who owes you a slice"],
    ["R3", "slicehouse", 2.8, "pov: the oven at 900 degrees", "pov: the oven at 900 degrees"],
    ["R4", "napoli_nyc", 1.9, "pov: the first slice of the day", "pov: you got the first slice"],
    ["R5", "pizzeria_1", 1.6, "rating every slice on our street", "rating every slice on our street"],
  ]) },
  bakery: { niche: "Bakery", reels: studied([
    ["R1", "crumbco", 2.6, "the 4am bake nobody sees", "the 4am bake nobody sees"],
    ["R2", "loafandco", 2.1, "the 5am shaping nobody sees", "nobody sees this part"],
    ["R3", "crumbco", 1.8, "pov: you're first in line", "pov: you're first in line"],
    ["R4", "flourhaus", 3.0, "pov: the croissant crack", "pov: the croissant crack"],
  ]) },
  climbing: { niche: "Climbing gym and apps", reels: studied([
    ["R1", "boulderlab", 2.4, "can you flash this v4?", "can you flash this v4?"],
    ["R2", "cragcoach", 2.0, "can you send this v6?", "can you send this?"],
    ["R3", "boulderlab", 1.7, "short climbers do it differently", "short climbers do it differently"],
    ["R4", "tallbeta", 1.9, "tall climbers do it differently", "tall climbers be like"],
  ]) },
  filming: { niche: "Filming and editing tips", reels: studied([
    ["R1", "lenslesson", 3.1, "3 settings I change first", "3 settings I change first"],
    ["R2", "cutfast", 2.3, "3 edits people skip", "3 edits people skip"],
    ["R3", "lighthaus", 1.8, "light your face with one lamp", "one lamp, that's it"],
    ["R4", "cutfast", 1.6, "stop doing this in your edits", "stop doing this"],
    ["R5", "lenslesson", 2.0, "stop doing this with your mic", "stop doing this with your mic"],
  ]) },
  burgers: { niche: "Burger restaurant", reels: studied([
    ["R1", "cornerpatty", 6.0, "pov: the first bite", "pov: the first bite"],
    ["R2", "smashlab", 3.1, "why is nobody talking about this bun?", "why is nobody talking about this bun?"],
    ["R3", "pattyhaus", 2.2, "why is nobody talking about this sauce?", "nobody talks about this sauce"],
    ["R4", "grillgang", 1.7, "pov: the cheese pull", "pov: the cheese pull"],
  ]) },
};

const nicheTemplates: EvalTask = {
  task: "niche_scan_templates", label: "Niche scan: text and hook templates", streamed: false, judgeChars: 3_000,
  deterministic: [
    "parses; every template written survives the product's keepTemplates (cites at least 2 Reels from 2 accounts that really have that shape) and at least one does",
    "at most six of each kind; no em dash; no number or claim the lines don't have",
  ],
  judge: [
    { id: "shape", question: "Which set's templates keep the real shape of the lines, with ___ where the specific thing goes?" },
    { id: "reusable", question: "Which set would a small business in this niche find easier to reuse?" },
    { id: "strict", question: "Which set leaves out weak or one-off patterns instead of stretching to fill the list?" },
  ],
  sources: ["lib/nicheScan/study.ts TEMPLATE_SYSTEM", "lib/nicheScan/playbook.ts keepTemplates"],
  cases: () => Object.entries(TEMPLATE_SETS).map(([id, set]) => {
    const request: ProductRequest = { system: TEMPLATE_SYSTEM, content: templatesUserMessage(set.niche, set.reels)!, format: templateSchema as unknown as Record<string, unknown> };
    return finish("niche_scan_templates", id, `${set.niche}: ${set.reels.length} studied Reels`, request, (text, given) => {
      const raw = parseJsonAnswer(text) as { texts?: { template?: string; reel_ids?: string[] }[]; hooks?: { template?: string; reel_ids?: string[] }[] } | null;
      if (!raw) return unparsed();
      const texts = raw.texts ?? [], hooks = raw.hooks ?? [];
      const keptTexts = keepTemplates(texts as never, set.reels, "text"), keptHooks = keepTemplates(hooks as never, set.reels, "hook");
      const readable = [...texts, ...hooks].map((t) => String(t.template ?? "")).join("\n");
      return {
        parsed: raw, readable,
        checks: gate([
          check("parses", true),
          check("every template kept by keepTemplates", keptTexts.length === texts.length && keptHooks.length === hooks.length, `${keptTexts.length + keptHooks.length} kept of ${texts.length + hooks.length}`),
          check("at least one template", keptTexts.length + keptHooks.length > 0),
          check("at most six of each", texts.length <= 6 && hooks.length <= 6),
          check("no em dash", !hasEmDash(readable)),
          ...sharedChecks(readable, given).filter((c) => c.id !== "no em dash"),
        ]),
      };
    });
  }),
};

// ------------------------------------------------------------------ all ----

/** The tasks in this evaluation, highest estimated saving first (docs/ai/evaluation-plan.md, "Ranking"). */
export const EVAL_TASKS: EvalTask[] = [contentPlan, planStepIdea, videoIdeas, caption, commentReply, discoverAdapt, nicheTemplates, accountAudit, nicheDescribe];

export const evalTask = (task: TaskId): EvalTask => {
  const t = EVAL_TASKS.find((x) => x.task === task);
  if (!t) throw new Error(`${task} is not in the cost evaluation`);
  return t;
};

/** Every case of a task, built (cached: building runs the product's prompt code). */
const built = new Map<TaskId, EvalCase[]>();
export function casesOf(task: TaskId): EvalCase[] {
  if (!built.has(task)) built.set(task, evalTask(task).cases());
  return built.get(task)!;
}

/** Whether a task's registry entry still matches what this evaluation assumes (its baseline is read from the registry). */
export const inRegistry = (task: TaskId): boolean => Boolean(TASKS[task]);
