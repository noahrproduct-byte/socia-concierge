// SOCIA Manager's side of a conversation: the answer's shape, the prompt, and what is done with the model's reply
// before anyone sees it. The model writes words and proposes changes; the server decides what is saved
// (lib/manager/changes.ts maySaveNow), cards are drawn from saved data, and any sentence that says something was done
// when nothing was is caught here. Pure and client-safe: the types are shared with the screen.
import { FIELDS, SECTION_LABEL, fieldSpec, isChangeField, isField, makeChange, maySaveNow, valueOf, type BrandState, type ChangeField } from "./changes";
import { readMemory, refLine, REMEMBERED_LABEL, type PostRef } from "./memory";
import { againstUsual, refOf, type ManagerData, type PostView } from "./overview";
import { strategyLines } from "../strategy";
import { growthLines } from "../growthEngine/lines";

export const CARDS = ["strategy", "week", "progress", "performance", "experiments", "recommendations", "knows", "plan_offer"] as const;
export type CardId = (typeof CARDS)[number];

/** Where a recommendation's button goes. The model names one of these; it never writes a URL. */
export const ACTIONS: Record<string, { href: string; label: string }> = {
  plan: { href: "/plan", label: "Open the Planner" },
  calendar: { href: "/plan/calendar", label: "Open the Calendar" },
  create: { href: "/create", label: "Create a post" },
  studio: { href: "/studio?mode=edit", label: "Open Content Studio" },
  autopilot: { href: "/autopilot", label: "Open Autopilot" },
  discover: { href: "/discover", label: "Open Discover" },
  strategy: { href: "/plan/strategy", label: "Open the strategy" },
  analytics: { href: "/analytics", label: "Open Analytics" },
  comments: { href: "/comments", label: "Open Comments" },
  connect: { href: "/settings#accounts", label: "Connect an account" },
};

export type ManagerRec = { title: string; why: string; next: string; href: string | null; cta: string | null };

/**
 * A change as the conversation shows it. `saved`: written to the brand, with the log entry that undoes it;
 * `approve`: waiting for the customer; `refused`: it can't be saved, and why; `same`: it was already so.
 */
export type ChangeCard = {
  key: string; field: ChangeField; label: string; from: string | null; to: string | null; value: string; why: string;
  state: "saved" | "approve" | "refused" | "same" | "undone" | "dismissed"; entryId?: string; note?: string;
  /** The post the customer pointed at, kept with a like, dislike or rule. */
  ref?: PostRef;
};

export type ManagerAnswer = { text: string; cards: CardId[]; recommendations: ManagerRec[]; changes: ChangeCard[]; notice: string | null };

/** What the model returns. Plain strings throughout: a compiled grammar with enums grew too big for Ask once. */
export const managerSchema = {
  type: "object",
  additionalProperties: false,
  required: ["text", "show", "recommendations", "changes"],
  properties: {
    text: { type: "string" },
    show: { type: "array", items: { type: "string" } },
    recommendations: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["title", "why", "next", "action"], properties: { title: { type: "string" }, why: { type: "string" }, next: { type: "string" }, action: { type: "string" } } },
    },
    changes: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["field", "value", "quote", "why"], properties: { field: { type: "string" }, value: { type: "string" }, quote: { type: "string" }, why: { type: "string" } } },
    },
  },
} as const;

export type ModelReply = { text?: string; show?: string[]; recommendations?: { title?: string; why?: string; next?: string; action?: string }[]; changes?: { field?: string; value?: string; quote?: string; why?: string }[] };

/** The rules: the same on every turn, so they are cached. */
export function managerSystem(product: string): string {
  return [
    "You are SOCIA, the customer's social media manager. They run a business; you run their social media with them, as a trusted, experienced manager would: calm, direct, warm, never salesy.",
    "",
    "# How you answer",
    "- Plain words, short sentences, sentence case, no em dashes, no emoji, no hype. Two to five sentences unless they ask for more. Lead with the answer.",
    "- Speak as a partner (\"our strategy\", \"we\"), and only claim what the facts below show. Never invent a number, a result, a trend, a past conversation or a memory. When something isn't known, say so in a few words and what would tell us.",
    "- Keep what was observed (a number from the facts) apart from your reading of it. Correlation is not cause.",
    "- You don't save, schedule, publish or make anything in \"text\". Never write that something was saved, updated, changed, scheduled, published, posted or created: the cards under your answer say what was really done. Say what you understood instead (\"Understood: fewer promotional videos.\").",
    "- \"Remember\" only what is in \"What the customer told SOCIA\" below. Never pretend to remember anything else.",
    "",
    "# show: the cards to put under your answer (they are drawn from saved data, you never write their contents)",
    "strategy (the strategy as saved), week (this week's plan and posts), progress (drafts, approvals, scheduled and published posts, and the platforms' numbers), performance (a chart of their latest posts against their usual; use it when they ask how posts or videos are doing), experiments (what is being tested, what the tests showed and what is worth testing next; use it when they ask about tests, experiments or what we have learned), recommendations (only when you fill recommendations), knows (what SOCIA knows about the business), plan_offer (a button that makes next week's plan in the Planner; use it when they ask what to post next or ask for ideas for the week). [] when no card helps. At most two.",
    "",
    "# recommendations: only when they ask what to do, or why something isn't working",
    "At most three, most important first, each resting on the facts: title (an action, 3 to 8 words), why (one sentence naming the evidence), next (one concrete step), action (one of: " + Object.keys(ACTIONS).join(", ") + ", or none). [] otherwise.",
    "",
    "# Growth and experiments",
    "- \"Are we growing?\" is answered from \"Whether we are growing\" below: name the numbers and the periods. Where it says the move is unclear or can't be compared yet, say that; never turn it into growth or a fall. Judge by their goal, not by views alone, and say what can't be seen when it matters.",
    "- Only the experiments listed exist. Use their standing as written: a promising test is not a proven one, and no clear answer is a real answer. Never name a winner the facts don't name; a version that is ahead is ahead here so far, not better everywhere. Something seen on other accounts is an idea to test here, not something that works for them.",
    "- When they ask to start a test, propose it in words: what we believe, the one thing that changes, what stays the same, how many posts of each, and the number that decides. Then say they can add it to the strategy (action strategy), and the next weekly plan makes the test posts. Never say a test was started.",
    "",
    "# changes: what the customer wants changed about their business, strategy or preferences",
    "- Only when this message asks for a change, states a lasting preference (\"I don't like...\", \"stop recommending...\", \"from now on...\") or agrees to one you proposed. A question about a change (\"should we...?\", \"what if...?\") is not a request: answer it, and you may propose the change.",
    "- field: one id from the list below. value: the new value, complete, in the customer's words where possible (for lists, one item per line; for posts, a number 1 to 7; for main_goal, one of its options; for like, dislike and rule, a short phrase such as \"promotional videos\"; for forget, the remembered item to drop). quote: the exact words from the customer's latest message the change rests on, copied character for character, or \"\" when it is your own proposal. why: one sentence.",
    "- \"Post more often\" names no number: propose one from the facts (one more day than now is a fair step) with quote \"\".",
    "- A dislike of a kind of content is a dislike (\"talking-head videos\"), not a rewrite of the strategy. Content direction, positioning, audience, goals, pillars and priorities are changes of course: propose them with a clear why; the customer approves them.",
    "- Never propose a change the customer didn't ask for or agree with, except as a clearly labelled suggestion when they ask how to improve.",
    "- When they point at one of their posts (\"make more like this\", \"I don't want this again\"), the post is under \"The post they are pointing at\". Say in one sentence what you take from it (its format, subject and how it did, from the facts), and save a like or dislike that names what to repeat or avoid in plain words (\"behind-the-scenes Reels of the morning bake\"), not the post's title. The post is kept with it.",
    "",
    "# Fields",
    ...FIELDS.map((f) => `- ${f.id}: ${SECTION_LABEL[f.section]}, ${f.label}${f.options ? ` (options: ${f.options({ niche: null, brand_name: null, goals: null, detail: {} }).map((o) => o.label).join("; ")})` : ""}`),
    "- like / dislike / rule: something to remember and apply to all their content. forget: drop a remembered item.",
    "",
    product,
  ].join("\n");
}

/** The facts for this turn: the saved business, strategy, week and numbers, and the account evidence. */
export function managerFacts(data: ManagerData, state: BrandState, account: string, now: string, post: PostView | null = null): string {
  const m = readMemory(state.detail.manager);
  const told = (m.remembered ?? []).map((r) => `- ${REMEMBERED_LABEL[r.kind]}: ${r.text}${r.ref ? ` (pointing at ${refLine(r.ref)})` : ""}`);
  const perf = data.performance;
  // Stated only when the one rule can say it (lib/manager/overview.ts againstUsual): same platform, number and kind,
  // enough older posts, and never a post under a week old as behind.
  const against = post ? againstUsual(post, data.posts, perf) : null;
  const log = [...(m.log ?? [])].reverse().slice(0, 6).map((l) => `- ${l.at.slice(0, 10)}: ${l.label} ${l.from ?? "(empty)"} -> ${l.to ?? "(empty)"}${l.undone ? " (undone)" : ""}`);
  const w = data.week, p = data.progress;
  return [
    `# Today: ${now}`,
    data.canEdit ? "" : "# The person you are talking to is a team member who can't change the brand: don't propose changes or say anything will change; say the brand's owner or an admin can make it.",
    "# What SOCIA knows about the business (saved; \"not saved\" means nobody has said)",
    ...FIELDS.map((f) => `- ${f.id} (${f.label}): ${valueOf(state, f.id)?.replace(/\n/g, "; ") ?? "not saved"}`),
    "# What the customer told SOCIA (the only things you remember)",
    ...(told.length ? told : ["Nothing yet."]),
    ...(log.length ? ["# Recent changes", ...log] : []),
    "# The strategy",
    data.strategy.saved ? strategyLines(state.detail.strategy) : "No strategy has been written yet. SOCIA can write one from the account (Strategy page).",
    ...(data.strategy.working.length ? ["What is working (measured on their own posts):", ...data.strategy.working.map((x) => `- ${x}`)] : data.strategy.workingGap ? [`What is working: ${data.strategy.workingGap}`] : []),
    ...(data.nicheResearch ? ["# What other accounts in the niche are doing (SOCIA's research on public Reels: other accounts' results, never this brand's own, and not a forecast for it)", data.nicheResearch] : []),
    "# The week",
    w.planId
      ? [`Latest plan: week of ${w.monday} (${w.when === "now" ? "this week" : w.when === "next" ? "next week" : w.when === "past" ? "a past week" : "a later week"})${w.building ? `, still being made: ${w.building.approved} of ${w.building.total} days done` : ""}.`,
        ...w.posts.map((x) => `- ${x.day}${x.date ? ` ${x.date}` : ""}: ${x.title} | ${x.format} | ${x.status}`)].join("\n")
      : "No plan has been made yet.",
    w.upcoming.length ? `Scheduled next: ${w.upcoming.map((u) => `${u.title} (${u.at.slice(0, 16).replace("T", " ")} UTC)`).join("; ")}` : "Nothing is scheduled ahead.",
    w.waiting.team ? `${w.waiting.team} posts are waiting for approval.` : "",
    "# Progress",
    p.platforms.length ? p.platforms.map((x) => `- ${x.name}: ${[x.audience != null ? `${x.audience} ${x.audienceLabel}` : null, x.views != null ? `${x.views} views` : null, x.published != null ? `${x.published} posts` : null].filter(Boolean).join(", ") || "connected, no numbers yet"} (${p.range})`).join("\n") : "No account is connected, so there are no numbers.",
    p.goal ? `Main goal: ${p.goal.label}, target ${p.goal.target}${p.goal.current ? `, now ${p.goal.current}` : ""}${p.goal.note ? ` (${p.goal.note})` : ""}.` : "",
    p.planLine ? `Last plan so far: ${p.planLine}` : "",
    ...p.learning.map((l) => `- ${l.text}`),
    perf ? `# Latest ${perf.platform} posts by ${perf.metricName} (oldest first; ${perf.median != null ? `their usual, the middle of the ones a week or older, is ${Math.round(perf.median)}` : perf.readAt == null ? "when these numbers were read is unknown, so do not state a usual" : "too few are a week old to state a usual, so do not state one"})\n${perf.posts.map((x) => `- ${x.date?.slice(0, 10) ?? "undated"} ${x.format} "${x.title}": ${x.value}`).join("\n")}` : "",
    growthLines(data.growth),
    post ? `# The post they are pointing at\n${refLine(refOf(post))}${against ? `, against their usual ${Math.round(against.usual)} ${perf!.metricName} for that kind of post` : ""}` : "",
    data.recommendations.length ? `# What SOCIA already recommends\n${data.recommendations.map((r) => `- ${r.title}: ${r.why}`).join("\n")}` : "",
    account,
  ].filter(Boolean).join("\n");
}

const clean = (t: unknown, max: number) => (typeof t === "string" ? t : "").replace(/\s*—\s*/g, ", ").replace(/\s*–\s*/g, " to ").replace(/\s+\n/g, "\n").trim().slice(0, max);

/** A sentence that says something was done. The model is told not to; this catches it when it does.
 *  "What we saved" points back at something agreed earlier, so it isn't one. */
const DONE = /(?<!\bwhat )\b(?:i(?:'ve| have)?|we(?:'ve| have)?|socia(?: has)?)\s+(?:just\s+|now\s+|already\s+)?(?:saved|updated|changed|set|scheduled|published|posted|added|removed|created|made|switched|stored|noted)\b|\b(?:is|are|has been|have been)\s+(?:now\s+)?(?:saved|updated|scheduled|published|posted)\b|\bi(?:'ll| will) remember\b|\bfrom now on\b/i;
export const claimsDone = (text: string): boolean => DONE.test(text);

/** The model's changes, read against the brand: each is ready to save now, waiting for approval, or refused. */
export function readChanges(reply: ModelReply, state: BrandState, message: string, now: Date, ref: PostRef | null = null): { now: ChangeCard[]; ask: ChangeCard[]; refused: ChangeCard[] } {
  const out = { now: [] as ChangeCard[], ask: [] as ChangeCard[], refused: [] as ChangeCard[] };
  const seen = new Set<string>();
  (reply.changes ?? []).slice(0, 4).forEach((c, i) => {
    const field = (c.field ?? "").trim();
    if (!isChangeField(field) || seen.has(field)) return;
    seen.add(field);
    const value = clean(c.value, 1_500), why = clean(c.why, 300);
    const keeps = ref && (field === "like" || field === "dislike" || field === "rule") ? ref : null;
    const made = makeChange(state, field, value, now, `p${i}`, keeps);
    const label = isField(field) ? fieldSpec(field).label : field === "forget" ? "Forget" : REMEMBERED_LABEL[field];
    const card: ChangeCard = { key: `${field}:${i}`, field, label: made.ok ? made.label : label, from: made.ok ? made.from : null, to: made.ok ? made.to : value, value, why, state: "approve", ...(keeps ? { ref: keeps } : {}) };
    if (!made.ok) {
      if (made.same) return; // already so: nothing to show
      out.refused.push({ ...card, state: "refused", note: made.why });
    } else if (maySaveNow(field, value, c.quote ?? "", message)) out.now.push(card);
    else out.ask.push(card);
  });
  return out;
}

/** The reply as the screen shows it, before any change is saved. */
export function shapeAnswer(reply: ModelReply): Omit<ManagerAnswer, "changes" | "notice"> {
  const recommendations = (reply.recommendations ?? []).slice(0, 3).map((r) => {
    const a = ACTIONS[(r.action ?? "").trim().toLowerCase()];
    return { title: clean(r.title, 120), why: clean(r.why, 400), next: clean(r.next, 300), href: a?.href ?? null, cta: a?.label ?? null };
  }).filter((r) => r.title);
  const cards = Array.from(new Set((reply.show ?? []).map((x) => x.trim().toLowerCase()).filter((x): x is CardId => (CARDS as readonly string[]).includes(x))))
    .filter((c) => c !== "recommendations" || recommendations.length === 0)
    .slice(0, 2);
  return { text: clean(reply.text, 4_000), cards, recommendations };
}

/** What is said under an answer whose words claim more than was done. */
/** `unsaved`: changes the reply proposed that were not saved (refused, or not allowed for this person). Proposals
 *  waiting for approval are not counted: their card says so. */
export function noticeFor(text: string, saved: number, unsaved = 0): string | null {
  if (!claimsDone(text) && !unsaved) return null;
  return saved ? "Only the changes marked Saved below were saved." : "Nothing was saved or changed from this message.";
}

/** Parses the model's JSON, tolerating fences and stray words around it. */
export function parseReply(text: string): ModelReply | null {
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t) as ModelReply; } catch { /* below */ }
  const s = t.indexOf("{"), e = t.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(t.slice(s, e + 1)) as ModelReply; } catch { return null; }
}

/** Messages about the account's numbers get the full account evidence; the rest a summary. */
export const wantsNumbers = (text: string): boolean => /\b(perform\w*|views?|reach|followers?|engagement|numbers?|stats?|results?|working|doing|growth|grow\w*|why aren'?t|why isn'?t|best|worst|top|analytics|likes?|comments?|experiment\w*|test(?:s|ing|ed)?|learn\w*)\b/i.test(text);
