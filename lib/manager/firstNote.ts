// SOCIA Manager's first note (the welcome's "Personalising your AI Manager", Noah 2027-01-01): one message in the
// Manager's conversation, written once per brand from what is saved about it (the brand read, the strategy, the
// content preferences and the first plan). It says what SOCIA learned and what it will do first. The same honesty
// rules as the conversation (lib/manager/converse.ts): only what the facts show, SOCIA's reading kept apart from
// what the customer said, nothing claimed as done. What the model writes is checked again here before it is kept:
// a sentence that says something was done, or names a number the facts don't hold, is dropped. Pure.
import { claimsDone } from "./converse";
import { strategyLines, type GrowthStrategy } from "../strategy";
import { growthLines, type GrowthProfile } from "../growth";
import { readPreferences, basisLine, SOURCE_LABEL } from "../preferences";
import type { Understanding } from "../intel/understanding";

/** The marker on the thread message, so it is never written twice and a screen can tell it apart. */
export const FIRST_NOTE_DATA = { welcome: true } as const;
export const NOTE_MIN_CHARS = 60;
export const NOTE_MAX_CHARS = 1_400;

export const firstNoteSchema = {
  type: "object",
  additionalProperties: false,
  required: ["text"],
  properties: { text: { type: "string" } },
} as const;

export const FIRST_NOTE_SYSTEM = [
  "You are SOCIA, the customer's social media manager. They run a business and have just joined SOCIA; you run their social media with them, as a trusted, experienced manager would: calm, direct, warm, never salesy.",
  "Write your first note to them. Two short paragraphs, 50 to 120 words in all.",
  "1. What you learned about their business and their accounts, from the facts below only.",
  "2. What you will do first: the first plan's opening post when there is a plan, otherwise what the strategy puts first, otherwise the next step the facts allow (connecting an account, writing the strategy, making the first weekly plan). Say it as what we do next, never as something already done.",
  "",
  "# Rules",
  "- Only claim what the facts show. Never invent a number, a result, a trend, a competitor or a past conversation. When something isn't known, leave it out.",
  "- Keep apart what the customer told SOCIA (under \"What they told SOCIA\") and SOCIA's own reading of their posts (under \"SOCIA's reading\"). Say \"you told us\" only for the first; for the second say \"from your posts so far\". Never present SOCIA's reading as their words or wishes.",
  "- Never write that something was saved, updated, scheduled, published, posted, made or created, and never say you will remember anything.",
  "- Plain words, short sentences, sentence case, no em dashes, no emoji, no hype, no exclamation marks. Speak as a partner (\"we\", \"our plan\").",
  "- Reply with the note in \"text\" and nothing else.",
].join("\n");

export type FirstNoteInput = {
  today: string;
  name: string | null;
  niche: string | null;
  accounts: { platform: string; handle: string | null }[];
  growth: GrowthProfile | null;
  understanding: Understanding | null;
  strategy: GrowthStrategy | null;
  preferences: unknown;
  plan: { headline: string | null; posts: { day: string; title: string; format: string }[] } | null;
};

function understandingLines(u: Understanding | null): string[] {
  if (!u) return [];
  const niche = u.niche?.value ? [u.niche.value.category, u.niche.value.subcategory, u.niche.value.specific].filter(Boolean).join(" > ") : null;
  return [
    niche ? `- Niche: ${niche}` : "",
    u.audience?.value ? `- Audience: ${u.audience.value}` : "",
    u.geography?.value?.place ? `- Where: ${u.geography.value.place}` : "",
    u.personality?.value?.length ? `- Tone: ${u.personality.value.join(", ")}` : "",
    u.themes.length ? `- What the posts are about: ${u.themes.slice(0, 5).map((t) => `${t.name} (${t.posts} posts)`).join("; ")}` : "",
    u.visual?.about?.value ? `- What the account is, from watching its Reels: ${u.visual.about.value}${u.visual.about.product ? ` (${u.visual.about.product})` : ""}` : "",
    u.limitations.length ? `- What the read could not show: ${u.limitations.slice(0, 3).join("; ")}` : "",
  ].filter(Boolean);
}

/** The facts the note may rest on, as one block of text. Everything in it is saved data. */
export function firstNoteFacts(i: FirstNoteInput): string {
  const prefs = readPreferences(i.preferences);
  const reading = (prefs?.items ?? []).filter((x) => x.source === "posts" && x.basis);
  const told = growthLines(i.growth);
  const read = understandingLines(i.understanding);
  return [
    `# Today: ${i.today}`,
    `# The business: ${i.name ?? "no name saved"}${i.niche ? `, niche ${i.niche}` : ""}`,
    "# Connected accounts",
    ...(i.accounts.length ? i.accounts.map((a) => `- ${a.platform}${a.handle ? ` @${a.handle.replace(/^@+/, "")}` : ""}`) : ["None yet."]),
    "# What they told SOCIA (their own answers)",
    ...(told.length ? told.map((l) => `- ${l}`) : ["Nothing yet."]),
    "# SOCIA's read of their accounts (SOCIA's inference, not their words)",
    ...(read.length ? read : ["Not read yet."]),
    `# SOCIA's reading of their own posts (${SOURCE_LABEL.posts}; measured by SOCIA, not said by them)`,
    ...(reading.length ? reading.map((x) => `- ${x.label} that did best so far: ${x.value}, with ${basisLine(x.basis!)}`) : [prefs?.thin ? `Too few posts to measure yet (${prefs.posts}).` : "Nothing measured yet."]),
    "# The strategy",
    i.strategy ? strategyLines(i.strategy) : "No strategy written yet.",
    "# The first weekly plan",
    i.plan
      ? [i.plan.headline ? `Headline: ${i.plan.headline}` : "", ...i.plan.posts.slice(0, 7).map((p) => `- ${p.day}: ${p.title} (${p.format})`)].filter(Boolean).join("\n") || "A plan exists with no posts yet."
      : "No plan yet.",
  ].join("\n");
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const norm = (n: string) => n.replace(/,/g, "").replace(/\.0+$/, "");

/**
 * The model's note, kept only as far as it is honest: dashes made plain, every sentence that claims something was
 * done or names a number the facts don't hold dropped. null when too little is left to be a note.
 */
export function cleanNote(text: string, facts: string): string | null {
  const known = new Set((facts.match(NUMBER) ?? []).map(norm));
  const paragraphs = text
    .replace(/\s*—\s*/g, ", ").replace(/\s*–\s*/g, " to ").replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((p) => (p.replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) ?? [])
      .map((s) => s.trim())
      .filter((s) => s && !claimsDone(s) && (s.match(NUMBER) ?? []).every((n) => known.has(norm(n))))
      .join(" "))
    .filter(Boolean);
  const out = paragraphs.join("\n\n").replace(/!/g, ".").trim().slice(0, NOTE_MAX_CHARS);
  return out.length >= NOTE_MIN_CHARS ? out : null;
}
