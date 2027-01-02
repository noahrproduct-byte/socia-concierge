// Content preferences (the welcome's "Learning your content preferences", Noah 2027-01-01): what has worked on the
// account's own posts, and what the person told SOCIA in onboarding, each item labelled by where it comes from.
//
// From the posts: the format, the caption length and the time of day whose posts earned the most interactions,
// each judged by the account's own medians (a group's median against the median of all its posts). Nothing is
// claimed below PREFS_MIN_POSTS posts with numbers, for a group smaller than PREFS_GROUP_MIN, or for a lead smaller
// than PREFS_LIFT. Instagram does not give a Reel's running time for the account's own posts, so the length read
// here is the caption's.
//
// What they told SOCIA: the routine (what they make, how often, when they film) and their goals, in their answers'
// own words (lib/routine.ts routineSummary, lib/growth.ts mainGoalLabel).
//
// Saved on the brand as brand_detail.preferences. Prompts print the posts part as SOCIA's reading (brandContext,
// lib/prompt.ts), never as the customer's words: SOCIA's guidance never reads as the customer's (Noah's rule). It is
// not the Manager's `remembered`, which holds only what the customer said they like. No AI; pure.
import type { IgMediaItem } from "./instagramSync";
import { interactionsTotal } from "./engagement";
import { median } from "./metrics";
import { mainGoalLabel, type GrowthProfile } from "./growth";
import { routineSummary } from "./routine";

/** Posts with numbers below which nothing is said about what works on them. */
export const PREFS_MIN_POSTS = 8;
/** Posts a format, length or time needs before its median is compared. */
export const PREFS_GROUP_MIN = 3;
/** How far a group's median must be above the account's median to be named (1.2 = 20% more). */
export const PREFS_LIFT = 1.2;
/** The most recent posts read. */
export const PREFS_MAX_POSTS = 60;
/** Older than this, a reading is left out of prompts (and the welcome works it out again): posts and numbers move on. */
export const PREFS_MAX_AGE_DAYS = 30;

export type PrefSource = "posts" | "told";
/** How each item's source reads on a screen. */
export const SOURCE_LABEL: Record<PrefSource, string> = { posts: "from your posts", told: "you told us" };

export type PrefBasis = { posts: number; median: number; overall: number; of: number };
export type PrefItem = {
  id: string;
  source: PrefSource;
  /** What it is about, as a short label: "Format", "Caption length", "Posting time", "Posting target". */
  label: string;
  /** The preference itself, short: "Reels", "Short captions, under 80 characters", "6 PM to 9 PM". */
  value: string;
  /** From the posts only: the group's posts and median interactions, against the median of all `of` posts. */
  basis: PrefBasis | null;
};

export type ContentPreferences = {
  v: 1;
  /** When it was worked out. */
  at: string;
  /** Posts with numbers it was worked out from (after PREFS_MAX_POSTS). */
  posts: number;
  /** The time zone the posting time is in. */
  tz: string;
  items: PrefItem[];
  /** True when there were too few posts to say anything from them. */
  thin: boolean;
  /** What it was worked out from (preferencesKey): the account's post count and the answers. Changed, it is stale. */
  key?: string;
};

/** The reading is older than PREFS_MAX_AGE_DAYS. */
export const preferencesOld = (p: Pick<ContentPreferences, "at">, now: Date = new Date()): boolean =>
  !(now.getTime() - Date.parse(p.at) < PREFS_MAX_AGE_DAYS * 86_400_000);

/**
 * A short key for what the preferences rest on, read without the posts themselves: the account's post count as
 * Instagram last reported it (a new or deleted post changes it) and the person's answers. Same key, same inputs.
 */
export function preferencesKey(input: { mediaCount: number | null | undefined; growth: GrowthProfile | null | undefined }): string {
  const told = JSON.stringify(toldItems(input.growth).map((i) => [i.label, i.value]));
  let h = 0x811c9dc5;
  for (let i = 0; i < told.length; i++) h = Math.imul(h ^ told.charCodeAt(i), 0x01000193) >>> 0;
  return `${input.mediaCount ?? "-"}:${h.toString(36)}`;
}

const formatOf = (m: IgMediaItem): string =>
  m.media_product_type === "REELS" || m.media_type === "VIDEO" ? "Reels" : m.media_type === "CAROUSEL_ALBUM" ? "Carousels" : m.media_type === "IMAGE" ? "Photos" : "Other posts";

export const CAPTION_BANDS = [
  { id: "short", max: 80, value: "Short captions, under 80 characters" },
  { id: "medium", max: 300, value: "Medium captions, 80 to 300 characters" },
  { id: "long", max: Infinity, value: "Long captions, over 300 characters" },
] as const;
const bandOf = (m: IgMediaItem): string => {
  const n = (m.caption ?? "").trim().length;
  return CAPTION_BANDS.find((b) => n < b.max)!.value;
};

const hourName = (h: number) => (h === 0 || h === 24 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);
/** The three-hour block a post went out in, in the brand's time zone: "6 PM to 9 PM". */
export function blockOf(iso: string, tz: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  let hour: number;
  try {
    hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(d)) % 24;
  } catch {
    return null;
  }
  if (!Number.isFinite(hour)) return null;
  const start = Math.floor(hour / 3) * 3;
  return `${hourName(start)} to ${hourName((start + 3) % 24)}`;
}

/** A post SOCIA has numbers for: its own (not a collaborator's), dated, with likes or comments reported. */
const usable = (m: IgMediaItem): boolean =>
  !m.collab_owner && Boolean(m.timestamp) && !Number.isNaN(Date.parse(m.timestamp!)) && (typeof m.like_count === "number" || typeof m.comments_count === "number");

/** The account's own posts SOCIA can measure, newest first, at most PREFS_MAX_POSTS. */
export function measurablePosts(media: IgMediaItem[] | null | undefined): IgMediaItem[] {
  return (media ?? []).filter(usable).sort((a, b) => Date.parse(b.timestamp!) - Date.parse(a.timestamp!)).slice(0, PREFS_MAX_POSTS);
}

/** The group whose median leads the account's by PREFS_LIFT, with enough posts, when there are at least two groups. */
function leader(posts: IgMediaItem[], key: (m: IgMediaItem) => string | null, overall: number): { value: string; basis: PrefBasis } | null {
  const groups = new Map<string, number[]>();
  for (const m of posts) {
    const k = key(m);
    if (k) groups.set(k, [...(groups.get(k) ?? []), interactionsTotal(m)]);
  }
  if (groups.size < 2 || !(overall > 0)) return null;
  let best: { value: string; basis: PrefBasis } | null = null;
  for (const [value, xs] of groups) {
    if (xs.length < PREFS_GROUP_MIN) continue;
    const med = median(xs)!;
    if (med < overall * PREFS_LIFT) continue;
    if (!best || med > best.basis.median) best = { value, basis: { posts: xs.length, median: med, overall, of: posts.length } };
  }
  return best;
}

/** What the person told SOCIA, as items labelled "you told us". */
export function toldItems(growth: GrowthProfile | null | undefined): PrefItem[] {
  if (!growth) return [];
  const out: PrefItem[] = routineSummary(growth.routine).map((r) => ({ id: `told:${r.label.toLowerCase().replace(/\W+/g, "_")}`, source: "told", label: r.label, value: r.value, basis: null }));
  const main = mainGoalLabel(growth.main_goal, growth);
  if (main) out.push({ id: "told:main_goal", source: "told", label: "Main goal", value: main, basis: null });
  const others = (growth.other_goals ?? []).map((g) => mainGoalLabel(g, growth)).filter((x): x is string => Boolean(x));
  if (others.length) out.push({ id: "told:other_goals", source: "told", label: "Other goals", value: others.join(", "), basis: null });
  return out;
}

/** The preferences from the account's own posts and the person's answers. `tz` is the brand's IANA zone. */
export function buildPreferences(input: { media: IgMediaItem[] | null | undefined; growth: GrowthProfile | null | undefined; tz: string | null | undefined; now: Date; key?: string }): ContentPreferences {
  const tz = input.tz && validZone(input.tz) ? input.tz : "UTC";
  const posts = measurablePosts(input.media);
  const items: PrefItem[] = [];
  const thin = posts.length < PREFS_MIN_POSTS;
  if (!thin) {
    const overall = median(posts.map(interactionsTotal)) ?? 0;
    const format = leader(posts, formatOf, overall);
    if (format) items.push({ id: "posts:format", source: "posts", label: "Format", value: format.value, basis: format.basis });
    const length = leader(posts, bandOf, overall);
    if (length) items.push({ id: "posts:length", source: "posts", label: "Caption length", value: length.value, basis: length.basis });
    const hour = leader(posts, (m) => blockOf(m.timestamp!, tz), overall);
    if (hour) items.push({ id: "posts:hour", source: "posts", label: "Posting time", value: hour.value, basis: hour.basis });
  }
  items.push(...toldItems(input.growth));
  return { v: 1, at: input.now.toISOString(), posts: posts.length, tz, items, thin, ...(input.key ? { key: input.key } : {}) };
}

function validZone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

const round = (n: number) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString("en-US");

/** One item's evidence in words: "a median 42 interactions on 9 posts, against 30 on all 25". */
export function basisLine(b: PrefBasis): string {
  return `a median ${round(b.median)} interactions on ${b.posts} ${b.posts === 1 ? "post" : "posts"}, against ${round(b.overall)} on all ${b.of}`;
}

/** A saved value read back: only the shape written here, anything else is null. */
export function readPreferences(v: unknown): ContentPreferences | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Partial<ContentPreferences>;
  if (p.v !== 1 || typeof p.at !== "string" || !Array.isArray(p.items)) return null;
  const items = p.items.filter((i): i is PrefItem => Boolean(i) && (i.source === "posts" || i.source === "told") && typeof i.label === "string" && typeof i.value === "string" && typeof i.id === "string")
    .map((i) => ({ id: i.id.slice(0, 60), source: i.source, label: i.label.slice(0, 60), value: i.value.slice(0, 300), basis: i.source === "posts" && i.basis && [i.basis.posts, i.basis.median, i.basis.overall, i.basis.of].every((n) => typeof n === "number" && Number.isFinite(n)) ? i.basis : null }));
  return { v: 1, at: p.at, posts: typeof p.posts === "number" ? p.posts : 0, tz: typeof p.tz === "string" ? p.tz : "UTC", items, thin: Boolean(p.thin), ...(typeof p.key === "string" ? { key: p.key.slice(0, 80) } : {}) };
}

/**
 * The posts part for a prompt, as SOCIA's own reading of the numbers: never the customer's words or wishes. "" when
 * there is none, or when it is older than PREFS_MAX_AGE_DAYS. What the person told SOCIA is already in the prompt from
 * the Growth Profile (growthLines), as theirs.
 */
export function preferencesPrompt(v: unknown, now: Date = new Date()): string {
  const p = readPreferences(v);
  const read = (p?.items ?? []).filter((i) => i.source === "posts" && i.basis);
  if (!p || !read.length || preferencesOld(p, now)) return "";
  return [
    `# SOCIA's reading of the account's own posts (measured by SOCIA on ${p.at.slice(0, 10)} from ${p.posts} posts; the customer did not say this, so never present it as their words, wishes or instructions; it is what happened, not proof of why)`,
    ...read.map((i) => `- ${i.label} that did best so far: ${i.value}${i.id === "posts:hour" ? ` (${p.tz})` : ""}, with ${basisLine(i.basis!)}.`),
  ].join("\n");
}
