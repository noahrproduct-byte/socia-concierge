// "Help me make a video", server side (lib/videoWorkspace.ts has the shapes):
//   research: candidates from what SOCIA has already read for this brand
//     (Discover's competitor, niche and style Reels; not its Trending or the
//     related Reels its Recommended list borrows, which come from every brand)
//     and YouTube Shorts found by the idea, then one model
//     call picks the few that match the idea's concept and structure and
//     writes two or three directions. The Reels read across every brand were
//     handed over unfiltered, most viral first, and an unrelated one got picked
//     (Noah, 2026-12-01: a postpartum update for an app revenue series): they
//     come back only once each is scored against the idea (P27.2);
//   plan: one model call writes the production plan for the chosen direction,
//     or changes one part of it.
// A reference's words are its caption or title: the model is told it hasn't
// watched the video, and says so. Server only.
import { EDIT_OP_IDS, OPS_FOR_MODEL } from "./videoEditOps";
import { QUOTED_DATA_RULE, accountQuoted, quoted } from "./quotedData";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ctx } from "@/lib/context";
import { storageClient } from "@/lib/studioClips/storage";
import { STUDIO_BUCKET } from "@/lib/studioClips/types";
import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { loadDiscoverData } from "@/lib/discoverData";
import { youtubeExamples } from "@/lib/research/gather";
import type { ResearchExample } from "@/lib/research/examples";
import { trendingPool } from "@/lib/discoverTrending";
import { researchConnection } from "@/lib/igResearch";
import { rateHit } from "@/lib/oauth/runtime";
import { isOwnAccount, ownAccounts } from "@/lib/ownAccounts";
import { businessDiscovery, type IgDiscoveryAccount } from "@/lib/igBusinessDiscovery";
import { ytConfigured } from "@/lib/youtube";
import { signRefUrl } from "@/lib/studioClips/refToken";
import { isPlatformMediaUrl } from "@/lib/fetchGuard";
import { getIgSnapshot } from "@/lib/instagramSync";
import { interactionsTotal } from "@/lib/engagement";
import { buildWindows } from "@/lib/postingTimes";
import { zonedAt } from "@/lib/publishing/timing";
import type { ProvenReel } from "@/lib/trendSignals";
import { forKeeping, keptResearch, LESSON_AREAS, PLAN_CHANGES, provenRef, PROVEN_VS_USUAL, REFS_MAX, researchFolder, researchToPrune, sanitizeDirection, sanitizeLesson, sanitizePlan, sanitizeSegments, SEGMENT_DETAIL_FIELDS, withViewerTokens, type PlanChange, type WsDirection, type WsLesson, type WsPlan, type WsRef, type WsResearch, type WsSources } from "@/lib/videoWorkspace";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** How many candidates the choosing model reads: a wide pool, still one short read. */
const CANDIDATES = 140;
/** YouTube searches per research: each costs about 102 of the shared 10,000 daily quota units (search, videos, channels). */
const YT_QUERIES = 2;
/**
 * Fresh researches that may search YouTube: per customer and across SOCIA each day, so this feature can never use up
 * the quota YouTube connect and publishing share (sentinel, 2026-12-02). Over either, research goes on without YouTube
 * and says so.
 */
const YT_PER_OWNER_DAY = 8;
const YT_ALL_DAY = 20;
/** Instagram accounts read by name per research, through SOCIA's research account, and how often across SOCIA. */
const IG_ACCOUNTS = 3;
const IG_PER_OWNER_DAY = 10;
const IG_ALL_HOUR = 40;
/** The brand's own Discover Reels handed over at most: the searches made for this idea come first. */
const OWN_MAX = 40;
/** References from another field, for one technique each, at most. */
const INSPIRATION_MAX = 3;
/** The longest a research may run before it stops and gives the credit back (the route allows 300 s). */
const RESEARCH_BUDGET_MS = 240_000;
/** Videos that did well a "What did well" lesson must rest on, at least. */
const RESULTS_FROM = 2;
/** Reels from the accounts SOCIA reads for other brands, kept only when their caption shares a word with the idea. */
const POOL_MAX = 25;

export type Candidate = Omit<WsRef, "why" | "adapt"> & { line: string | null; source: string };

const fromReel = (r: ProvenReel & { source?: string }, viewerId: string, source: string): Candidate => {
  const token = r.refToken ?? (r.video && isPlatformMediaUrl(r.video) ? signRefUrl(viewerId, r.video) : null);
  return {
    key: r.url, url: r.url, platform: r.platform === "youtube" ? "youtube" : "instagram", creator: r.accountHandle ? `@${r.accountHandle}` : r.accountName,
    thumb: r.thumb, views: r.views, likes: r.likes ?? null, comments: r.comments ?? null, multiplier: r.multiplier, basis: r.basis, format: r.format, caption: r.title, line: r.line,
    video: r.video ?? null, refToken: token, source,
  };
};

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * An Instagram account's Reels as candidates, each against the account's own median (views when Meta gives them,
 * else likes), from at least USUAL_FROM of its videos; no comparison otherwise.
 */
/** Videos an account's usual is worked out from, at least: fewer is too thin to call one Reel above it. */
export const USUAL_FROM = 5;

export function igAccountReels(a: IgDiscoveryAccount, viewerId: string | null): Candidate[] {
  const vids = a.media.filter((m) => m.mediaType === "VIDEO" && m.permalink);
  const byViews = vids.map((m) => m.views).filter((v): v is number => v != null && v > 0);
  const byLikes = vids.map((m) => m.likes).filter((v): v is number => v != null && v > 0);
  const basis = byViews.length >= USUAL_FROM ? "views" : byLikes.length >= USUAL_FROM ? "likes" : null;
  const usual = basis === "views" ? median(byViews) : basis === "likes" ? median(byLikes) : null;
  return vids.map((m) => {
    const own = basis === "views" ? m.views : basis === "likes" ? m.likes : null;
    const video = m.mediaUrl && isPlatformMediaUrl(m.mediaUrl) ? m.mediaUrl : null;
    return {
      key: m.permalink!, url: m.permalink!, platform: "instagram", creator: `@${a.username}`, thumb: m.thumbnailUrl ?? null,
      views: m.views, likes: m.likes, comments: m.comments,
      multiplier: usual && own != null ? Math.round((own / usual) * 10) / 10 : null, basis: basis ?? "views", format: "Reel",
      caption: m.caption ? m.caption.slice(0, 300) : null, line: null, video, refToken: video && viewerId ? signRefUrl(viewerId, video) : null,
      source: "Instagram account read for this idea",
    };
  });
}

/** Words too general to tie a Reel to an idea on their own. */
const GENERAL = new Set(["challenge", "progress", "daily", "business", "update", "journey", "growth", "tips", "story", "video", "content", "life", "day", "days", "week", "first", "today", "how", "my", "your", "the", "and", "for", "with"]);

/**
 * Reels from the shared pool kept only when their caption names at least two of the idea's own words, as whole words,
 * leaving out words too general to mean anything alone. Pure.
 */
export function poolForIdea<T extends { title: string | null; line: string | null }>(pool: T[], keywords: string[], max = POOL_MAX): T[] {
  const words = [...new Set(keywords.map((k) => k.toLowerCase().trim()).filter((k) => k.length >= 3 && !GENERAL.has(k)))];
  if (words.length < 2) return [];
  // Whole words: "app" is not "apple"; a word starting or ending with a symbol ("$10k") is bounded by what isn't a letter or digit.
  const res = words.map((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu"));
  return pool.filter((r) => { const t = `${r.title ?? ""} ${r.line ?? ""}`; return res.filter((re) => re.test(t)).length >= 2; }).slice(0, max);
}

/** Business Discovery answers kept a few hours per server, so the same account isn't asked for again and again. */
const igSeen = new Map<string, { at: number; v: IgDiscoveryAccount | null }>();
const IG_CACHE_MS = 6 * 3600_000;

/** Where the shared pool's Reels are marked as coming from: another business, so only ever an inspiration. */
const POOL_SOURCE = "Reel SOCIA reads for another business (only for a technique)";

/** The idea read on the dimensions that decide what counts as a similar video, and the searches to run. */
export type IdeaRead = { dims: Record<string, string>; youtube: string[]; instagram: string[]; keywords: string[] };

const IDEA_DIMS = ["industry", "subject", "format", "narrative", "concept", "audience", "objective", "platform", "series", "production"] as const;

const UNDERSTAND_SYSTEM = `You plan the search for short videos similar to one person's video idea. Read the idea and their business, then return JSON only.

"dims": the idea in a few words on each of: industry, subject (what the video is about), format (talking head, screen recording, tutorial, montage...), narrative (how it unfolds), concept (the one idea that makes it worth watching), audience, objective (what it should get viewers to do), platform, series (part of a numbered or repeating series, or "none"), production (what filming it takes). Use "" when the idea doesn't say and the business doesn't settle it.
"youtube": ${YT_QUERIES} different YouTube searches, 3 to 6 words each, written the way someone would search for videos made like this one (the format and the subject together, for example "day 1 building my app in public"), never the business's name.
"instagram": up to ${IG_ACCOUNTS} usernames of real public Instagram creator or business accounts known for making this kind of video, without the @. Only accounts you are certain exist and are public; [] when unsure.
"keywords": 6 to 10 lowercase words a matching video's caption would contain.`;

const UNDERSTAND_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    dims: { type: "object", additionalProperties: false, properties: Object.fromEntries(IDEA_DIMS.map((d) => [d, { type: "string" }])), required: [...IDEA_DIMS] },
    youtube: { type: "array", items: { type: "string" } }, instagram: { type: "array", items: { type: "string" } }, keywords: { type: "array", items: { type: "string" } },
  },
  required: ["dims", "youtube", "instagram", "keywords"],
} as const;

async function understand(ownerId: string, idea: string, account: string, signal?: AbortSignal): Promise<IdeaRead> {
  const out = await callJson(ownerId, "video_workspace_research", UNDERSTAND_SYSTEM, UNDERSTAND_SCHEMA, `${account}\n\nTheir idea:\n<<<\n${idea.replace(/<<<|>>>/g, "")}\n>>>`, "video_workspace_understand", signal);
  const strs = (v: unknown, n: number, len: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, len)).filter(Boolean).slice(0, n) : []);
  const d = (out?.dims ?? {}) as Record<string, unknown>;
  return {
    dims: Object.fromEntries(IDEA_DIMS.map((k) => [k, typeof d[k] === "string" ? (d[k] as string).slice(0, 120) : ""])),
    youtube: strs(out?.youtube, YT_QUERIES, 80).length ? strs(out?.youtube, YT_QUERIES, 80) : [idea.slice(0, 80)],
    instagram: strs(out?.instagram, IG_ACCOUNTS, 30).map((h) => h.replace(/^@/, "")).filter((h) => /^[a-zA-Z0-9._]{1,30}$/.test(h)),
    keywords: strs(out?.keywords, 10, 30),
  };
}

/** Every video worth showing the choosing model, no link twice, with what was searched and what couldn't be. */
async function candidates(client: Supa, viewerId: string, ownerId: string, read: IdeaRead, stage: (s: string) => void): Promise<{ list: Candidate[]; sources: WsSources }> {
  const missed: string[] = [];
  // The shared quotas: a research over a limit goes on without that source and says so.
  // SOCIA's own count first, so a refusal there never spends one of the customer's.
  const allowed = async (own: string, ownMax: number, all: string, allMax: number, window: number): Promise<"ok" | "limited" | "unavailable"> => {
    const g = await rateHit(all, window, allMax).catch(() => "unavailable" as const);
    if (g !== "ok") return g;
    return rateHit(`user:${ownerId}:${own}`, 86400, ownMax).catch(() => "unavailable" as const);
  };
  const said = (r: "ok" | "limited" | "unavailable", source: string, limit: string) =>
    r === "limited" ? `${source} has reached ${limit}, so this research used the other sources.` : r === "unavailable" ? `${source} couldn't be checked just now, so this research used the other sources.` : null;
  const ytGate = ytConfigured() ? await allowed("vw_youtube", YT_PER_OWNER_DAY, "global:vw_youtube", YT_ALL_DAY, 86400) : "unavailable";
  const igr = read.instagram.length > 0 ? await allowed("vw_instagram", IG_PER_OWNER_DAY, "global:vw_instagram", IG_ALL_HOUR, 3600) : "ok";
  const ytOk = ytConfigured() && ytGate === "ok", igOk = read.instagram.length > 0 && igr === "ok";
  if (ytConfigured()) { const m = said(ytGate, "YouTube search", "its limit for today"); if (m) missed.push(m); }
  if (read.instagram.length) { const m = said(igr, "Reading Instagram accounts by name", "its limit for now"); if (m) missed.push(m); }
  const doing = [ytOk ? `searching YouTube Shorts (${read.youtube.length} search${read.youtube.length === 1 ? "" : "es"})` : null, igOk ? `reading ${read.instagram.length} Instagram account${read.instagram.length === 1 ? "" : "s"}` : null, "reading the Reels SOCIA follows for you"].filter(Boolean).join(", ");
  stage(doing.charAt(0).toUpperCase() + doing.slice(1));
  const [discover, shorts, igAll, pool, mine] = await Promise.all([
    loadDiscoverData(client, { id: viewerId }).catch(() => null),
    ytOk
      ? Promise.all(read.youtube.map((q) => youtubeExamples(q, true, 365).then((v) => ({ q, v })).catch(() => ({ q, v: null as ResearchExample[] | null }))))
      : Promise.resolve(null),
    (async () => {
      if (!igOk) return [];
      const conn = await researchConnection().catch(() => null);
      if (!conn) { missed.push("Instagram accounts couldn't be read by name just now."); return []; }
      const got = await Promise.all(read.instagram.map(async (h) => {
        const k = h.toLowerCase(), hit = igSeen.get(k);
        if (hit && Date.now() - hit.at < IG_CACHE_MS) return hit.v;
        const r = await businessDiscovery(conn.igUserId, conn.pageToken, h, 12).catch(() => null);
        const v = r?.ok ? r.account : null;
        if (r && (r.ok || r.reason === "not_found" || r.reason === "not_business")) { igSeen.set(k, { at: Date.now(), v }); if (igSeen.size > 500) igSeen.delete(igSeen.keys().next().value!); }
        return v;
      }));
      return got.filter((a): a is IgDiscoveryAccount => a != null);
    })(),
    trendingPool().catch(() => []),
    ownAccounts(client, ownerId).catch(() => null),
  ]);
  if (!ytConfigured()) missed.push("YouTube search isn't available right now.");
  else if (shorts && shorts.every((s) => s.v == null)) missed.push("YouTube search didn't answer just now.");
  // Only what SOCIA read for this brand: the Reels of competitors to copy, its niche and accounts in its style.
  const own = [...(discover?.reelsToCopy ?? []), ...(discover?.styleReels ?? []), ...(discover?.nicheReels ?? [])].map((r) => fromReel(r as ProvenReel, viewerId, "Reel SOCIA reads for your brand"));
  // Each Short against its channel's average views per video (lib/research/gather.ts), the same comparison Reels get.
  const yt: Candidate[] = (shorts ?? []).flatMap((s) => (s.v ?? []).slice(0, 15).map((x): Candidate => ({
    key: x.url, url: x.url, platform: "youtube", creator: x.creator ?? "YouTube channel", thumb: x.thumb, views: x.views, likes: x.likes ?? null, comments: x.comments ?? null,
    multiplier: x.vsUsual ?? null, basis: x.vsUsual != null ? "channel average" : "views", format: "Short",
    caption: x.title, line: null, video: null, refToken: null, source: `YouTube search "${s.q}"`,
  })));
  // Never the brand's own accounts, by name or from the pool.
  const ig = igAll.filter((a) => !(mine && isOwnAccount(mine, { handle: a.username, name: a.name })));
  const igc = ig.flatMap((a) => igAccountReels(a, viewerId));
  const shared = poolForIdea(pool.filter((r) => !(mine && isOwnAccount(mine, { handle: r.accountHandle, name: r.accountName }))), read.keywords)
    .map((r) => ({ ...fromReel(r, viewerId, POOL_SOURCE) }));
  // What was searched for this idea first, then what SOCIA follows for the brand, then the pool: nothing searched is cut.
  const seen = new Set<string>();
  const list = [...yt, ...igc, ...own.slice(0, OWN_MAX), ...shared].filter((c) => (seen.has(c.key) ? false : (seen.add(c.key), true))).slice(0, CANDIDATES);
  return {
    list,
    sources: {
      youtube: shorts ? shorts.filter((s) => s.v != null).map((s) => s.q) : [], instagram: ig.filter((a) => igAccountReels(a, null).length).map((a) => `@${a.username}`),
      followed: Math.min(own.length, OWN_MAX), read: list.length, missed,
    },
  };
}

export const RESEARCH_SYSTEM = `You are a short-form video strategist. You are helping the person who runs this business with an idea for one of their videos; everything you write is read by them, so address them as "you" and "your", never "the owner". Return JSON only.

Each listed video has only its published caption or title, format and numbers: you have not watched it. Never describe its footage, spoken words or on-screen text as fact; say "its caption" or "its title" when you refer to its words. Only a video marked "did well" has evidence that its approach worked; for any other, never call it successful, proven, viral or say it worked: say what it is, not how it did.

"refs": up to 10 videos, most relevant first. Relevance comes before performance: a video counts as "direct" only when it matches the idea on subject and audience as well as format or story (a founder's day 1 of a build-in-public series for an app idea, not a progress update about something else). A video from another field may be picked only as "inspiration" for one technique you name in "technique"; at most 3 of those. Never pick a video just because it did well. Fewer, or none, is right when nothing is close. For each: its id, "kind", "technique" ("" for direct), "why" (one sentence: how it matches the idea), "effective" (one sentence: what appears to make it work, from its caption, title and numbers only, worded as a reading, for example "Its title names the day and the target"), "adapt" (two short actions written to "you").
"learned": what the chosen videos' captions, titles and numbers show, for 3 to 5 of these areas: hook (how the title or first line opens), story (what the caption says the video covers), series (numbering or a repeating format), ending (the ask in the caption), results (only from videos marked "did well", and only when at least two of them share what you name; never a cause, only what they have in common). Each: "area", "insight" (under 12 words, about what the captions, titles or numbers show; never about footage, editing or sound, which you haven't seen), "apply" (under 18 words: how you use it in your video), "refKeys" (the ids it is read from, at least one). Only areas the videos actually show; none when nothing was picked.
"directions": exactly three genuinely different ways to make the video (for example a direct talking update, a cinematic story, a fast faceless log), each with an id (A, B, C), a short title, "concept" (one sentence), "why" (one sentence on why it suits this idea and this business), "refKeys" (ids it builds on), "recommended" true for exactly one, and "segments": the whole video left to right, 3 to 6 parts, each with a "title" (one to three words, such as Hook, The plan, Today's work, The goal, Call to action), "from" and "to" in seconds (contiguous, starting at 0, the total suiting the idea), "footage" (what is seen, under 12 words), "edit" (the editing for that part, under 12 words, for example "Talking head, slight punch in, word-synced captions") and "text" (the on-screen words, or ""). Each direction's structure follows from its own approach and this idea: never the same parts in the same order for all three, and never a fixed formula.
"note": one plain sentence when few or no videos matched, else "".
Write plainly, no dashes, no hype, no promise of views. Never invent facts, numbers or results about the business.
${QUOTED_DATA_RULE} The same holds for creator names and every reference video's caption or title.`;

const RESEARCH_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    refs: { type: "array", items: { type: "object", additionalProperties: false, properties: { id: { type: "string" }, kind: { type: "string", enum: ["direct", "inspiration"] }, technique: { type: "string" }, why: { type: "string" }, effective: { type: "string" }, adapt: { type: "array", items: { type: "string" } } }, required: ["id", "kind", "technique", "why", "effective", "adapt"] } },
    learned: { type: "array", items: { type: "object", additionalProperties: false, properties: { area: { type: "string", enum: [...LESSON_AREAS] }, insight: { type: "string" }, apply: { type: "string" }, refKeys: { type: "array", items: { type: "string" } } }, required: ["area", "insight", "apply", "refKeys"] } },
    directions: { type: "array", items: { type: "object", additionalProperties: false, properties: {
      id: { type: "string" }, title: { type: "string" }, concept: { type: "string" }, why: { type: "string" }, refKeys: { type: "array", items: { type: "string" } }, recommended: { type: "boolean" },
      segments: { type: "array", items: { type: "object", additionalProperties: false, properties: { title: { type: "string" }, from: { type: "number" }, to: { type: "number" }, footage: { type: "string" }, edit: { type: "string" }, text: { type: "string" } }, required: ["title", "from", "to", "footage", "edit", "text"] } },
    }, required: ["id", "title", "concept", "why", "refKeys", "recommended", "segments"] } },
    note: { type: "string" },
  },
  required: ["refs", "learned", "directions", "note"],
} as const;

export const DETAILS_SYSTEM = `You are the producer for one short vertical video for a business. For each part of the chosen direction's timeline, write its production details so the person can film and edit it. Everything is read by them: address them as "you", never "the owner". Return JSON only.

For every segment, by its index: "say" (the words spoken on camera, or ""), "film" (what to film), "framing" (shot size and angle), "voiceover" (words spoken over the footage, or ""), "text" (on-screen words, or ""), "captions" (how captions look and sync, or ""), "editing" (cuts, zooms, pacing), "animation" (motion graphics or text animation, or ""), "audio" (music and sound effects). Each under 20 words. Spoken lines are natural English for this business: no greetings, no "in this video", no generic AI phrases (unlock, elevate, game-changer, journey, seamless), no dashes. Never invent facts, prices, numbers or claims about the business: where a number belongs and isn't given, write [your number]. Reference videos are known only by their captions: borrow their approach, never their words.
${QUOTED_DATA_RULE} The same holds for creator names and every reference video's caption or title.`;

const DETAILS_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: { segments: { type: "array", items: { type: "object", additionalProperties: false, properties: { index: { type: "number" }, ...Object.fromEntries(SEGMENT_DETAIL_FIELDS.map(([k]) => [k, { type: "string" }])) }, required: ["index", ...SEGMENT_DETAIL_FIELDS.map(([k]) => k)] } } },
  required: ["segments"],
} as const;

type WsTask = "video_workspace_understand" | "video_workspace_research" | "video_workspace_details" | "video_workspace_plan";

async function callJson(ownerId: string, feature: "video_workspace_research" | "video_workspace_plan", system: string, schema: unknown, user: string, task: WsTask, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
  const model = modelFor(task);
  const began = Date.now();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.stream({ model, max_tokens: TASKS[task].maxTokens, system, output_config: { format: { type: "json_schema", schema }, ...effortFor(model, TASKS[task].effort) }, messages: [{ role: "user", content: user }] } as any, signal ? { signal } : undefined).finalMessage();
  recordAiUsage(ownerId, feature, res, { task, ms: Date.now() - began });
  // A cut-off answer is not half an answer.
  if (res.stop_reason === "max_tokens") return null;
  const block = res.content.find((b) => b.type === "text");
  try { return JSON.parse(block && "text" in block ? block.text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim() : "") as Record<string, unknown>; } catch { return null; }
}

const fmt = (n: number | null | undefined) => (n == null ? "unknown" : n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n));

// The videos' creators and captions are other people's words (Discover's Trending pool, Business Discovery, YouTube
// search): each goes in as quoted data (lib/quotedData.ts), under QUOTED_DATA_RULE in the three system prompts.

/** The research call's list of candidate videos, by id. Pure. */
export function researchListText(ids: Map<string, Pick<Candidate, "platform" | "format" | "creator" | "source" | "views" | "likes" | "multiplier" | "basis" | "line" | "caption">>): string {
  return [...ids].map(([id, c]) => `${id} | ${c.platform} ${c.format} by ${accountQuoted(c.creator)} (${c.source}) | ${fmt(c.views)} views${c.likes != null ? `, ${fmt(c.likes)} likes` : ""}${c.multiplier != null ? `, ${c.multiplier.toFixed(1)}x the creator's usual ${c.basis === "channel average" ? "views" : c.basis}` : ", no usual to compare with"}${provenRef(c) ? ` | did well (${PROVEN_VS_USUAL}x or more)` : ""} | caption or title (quoted data): ${quoted(c.line || c.caption || "", 140)}`).join("\n");
}

/** The reference videos a direction builds on, for the details call. Pure. */
export function detailsRefsText(used: Pick<WsRef, "creator" | "caption">[]): string {
  return used.map((r) => `- ${accountQuoted(r.creator)}: caption (quoted data) ${quoted(r.caption ?? "", 120)}`).join("\n");
}

/** The reference videos the person chose, for the plan call. What to take from each is SOCIA's own reading. Pure. */
export function planRefsText(refs: Pick<WsRef, "platform" | "format" | "creator" | "caption" | "adapt">[]): string {
  return refs.map((r) => `- ${r.platform} ${quoted(r.format, 20)} by ${accountQuoted(r.creator)}: caption (quoted data) ${quoted(r.caption ?? "", 140)}. Take from it: ${(r.adapt ?? []).join("; ")}`).join("\n");
}

/** The details of one direction's segments, written by the faster model; the timeline stands without them if this fails. */
async function segmentDetails(ownerId: string, account: string, idea: string, dims: string, d: WsDirection, refs: WsRef[], signal?: AbortSignal): Promise<WsDirection> {
  const used = refs.filter((r) => d.refKeys.includes(r.key));
  const user = [
    account, `Their idea:\n<<<\n${idea.replace(/<<<|>>>/g, "")}\n>>>`, dims,
    `The direction: ${d.title}. ${d.concept}`,
    `The timeline:\n${d.segments.map((g, i) => `${i} | ${g.title} | ${g.from} to ${g.to} s | seen: ${g.footage} | edit: ${g.edit}${g.text ? ` | on screen: "${g.text}"` : ""}`).join("\n")}`,
    used.length ? `Reference videos it builds on (captions only):\n${detailsRefsText(used)}` : "",
  ].filter(Boolean).join("\n\n");
  const out = await callJson(ownerId, "video_workspace_research", DETAILS_SYSTEM, DETAILS_SCHEMA, user, "video_workspace_details", signal).catch(() => null);
  const rows = Array.isArray(out?.segments) ? (out!.segments as Record<string, unknown>[]) : [];
  const segments = sanitizeSegments(d.segments.map((g, i) => ({ ...g, details: rows.find((r) => r.index === i) ?? null })));
  return { ...d, segments };
}

/** Stage 1: the real videos that match the idea, what they suggest, and three timelines to make it. */
export async function researchIdea(args: ResearchArgs): Promise<WsResearch> {
  // Past the budget the research stops, its model calls are cancelled, and the route gives the credit back.
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => { stop.abort(); no(new Error("SOCIA couldn't finish this research in time. Nothing was counted; try again.")); }, RESEARCH_BUDGET_MS); });
  try { return await Promise.race([research(args, stop.signal), late]); } finally { clearTimeout(timer); }
}

type ResearchArgs = { client: Supa; viewerId: string; ownerId: string; idea: string; account: string; onStage?: (stage: string) => void };

async function research(args: ResearchArgs, signal: AbortSignal): Promise<WsResearch> {
  const stage = args.onStage ?? (() => {});
  stage("Reading your idea");
  const read = await understand(args.ownerId, args.idea, args.account, signal);
  const dims = `What the idea is, read on each dimension:\n${Object.entries(read.dims).filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`;
  const { list: cands, sources } = await candidates(args.client, args.viewerId, args.ownerId, read, stage);
  stage(`Choosing the closest of ${cands.length} videos and laying out three timelines`);
  const ids = new Map(cands.map((c, i) => [`V${i + 1}`, c]));
  const listText = researchListText(ids);
  const out = await callJson(args.ownerId, "video_workspace_research", RESEARCH_SYSTEM, RESEARCH_SCHEMA, `${args.account}\n\nTheir idea:\n<<<\n${args.idea.replace(/<<<|>>>/g, "")}\n>>>\n\n${dims}\n\nThe videos SOCIA has read (${ids.size}):\n${listText || "(none)"}`, "video_workspace_research", signal);
  if (out == null) throw new Error("SOCIA couldn't work out directions for that idea just now. Try again, or say a little more about it.");
  const refs: WsRef[] = (Array.isArray(out?.refs) ? out!.refs as Record<string, unknown>[] : []).flatMap((r) => {
    const c = ids.get(String(r.id ?? ""));
    if (!c) return [];
    const { line: _l, source: _s, ...base } = c; void _l; void _s;
    const s = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s*[—–]\s*/g, ", ").slice(0, n) : "");
    // Another business's Reel from the pool is only ever an inspiration, whatever the model says.
    const kind = r.kind === "inspiration" || c.source === POOL_SOURCE ? "inspiration" as const : "direct" as const;
    return [{
      ...base, kind, technique: s(r.technique, 120), known: "caption" as const,
      why: s(r.why, 300), effective: s(r.effective, 240),
      adapt: Array.isArray(r.adapt) ? r.adapt.filter((x): x is string => typeof x === "string").map((x) => s(x, 160)).slice(0, 3) : [],
    }];
  }).filter((r, i, a) => a.findIndex((x) => x.key === r.key) === i)
    // At most a few from another field, and only with the technique they're borrowed for.
    .filter((r) => r.kind === "direct" || Boolean(r.technique)).filter((r, i, a) => r.kind === "direct" || a.slice(0, i + 1).filter((x) => x.kind === "inspiration").length <= INSPIRATION_MAX)
    .slice(0, REFS_MAX);
  const keyOf = new Map([...ids].map(([id, c]) => [id, c.key]));
  const toKeys = (v: unknown) => (Array.isArray(v) ? v : []).map((k) => keyOf.get(String(k)) ?? String(k));
  const refKeys = new Set(refs.map((r) => r.key));
  const learned = (Array.isArray(out?.learned) ? out!.learned as Record<string, unknown>[] : [])
    .map((l) => sanitizeLesson({ ...l, refKeys: toKeys(l.refKeys) }, refKeys)).filter((l): l is WsLesson => l != null && l.refKeys.length > 0)
    // "What did well" stands only on at least two videos that did well against their usual (anti-slop 7: enough observations).
    .map((l) => (l.area === "results" ? { ...l, refKeys: l.refKeys.filter((k) => { const r = refs.find((x) => x.key === k); return r != null && provenRef(r); }) } : l))
    .filter((l) => l.area !== "results" || l.refKeys.length >= RESULTS_FROM)
    .filter((l, i, a) => a.findIndex((x) => x.area === l.area) === i);
  const outline = (Array.isArray(out?.directions) ? out!.directions as Record<string, unknown>[] : [])
    .map((d, i) => sanitizeDirection({ ...d, refKeys: toKeys(d.refKeys) }, i, refKeys))
    .filter((d): d is WsDirection => d != null && d.segments.length >= 2).slice(0, 3);
  if (outline.length && !outline.some((d) => d.recommended)) outline[0].recommended = true;
  if (outline.filter((d) => d.recommended).length > 1) outline.forEach((d, i) => { d.recommended = i === outline.findIndex((x) => x.recommended); });
  if (!outline.length) throw new Error("SOCIA couldn't work out directions for that idea just now. Try again, or say a little more about it.");
  stage("Writing what to film, say and edit in each part");
  const directions = await Promise.all(outline.map((d) => segmentDetails(args.ownerId, args.account, args.idea, dims, d, refs, signal).catch(() => d)));
  const note = typeof out?.note === "string" && out.note.trim() ? out.note.trim().slice(0, 240) : refs.length ? null : "SOCIA didn't find videos close enough to this idea, so the directions build on your idea alone.";
  return { refs, learned, directions, note, sources };
}

export const PLAN_SYSTEM = `You are the producer for one short vertical video for a business. Write the full production plan for the direction the person chose, in their brand's voice and within their means. Everything you write is read by them: address them as "you", never "the owner". Return JSON only.

The opening must stop the scroll in the first second: say exactly what is seen first, and add spoken words or on-screen text only when they help. The script is natural spoken English for this business: no greetings, no "in this video", no generic AI phrases (unlock, elevate, game-changer, journey, seamless), no repeated points, no forced call to action, no dashes. Never invent facts, prices, numbers, reviews or claims about the business; use only what you are given. The shot list is timed to the seconds given, each shot with what to film, the camera angle (where the camera is and how close: "top-down, close", "eye level, waist up"), the camera movement ("static", "slow push in", "follows the hands"; never a person's or object's movement), what is said (or ""), on-screen text (or ""), how to edit it in a few words, and ops: the editing operations that shot needs, chosen only from this list (use "other" for anything the list doesn't name, and say what in edit): ${OPS_FOR_MODEL}. recording: how to record it within their means, in one to three sentences (the phone and how to hold or prop it, light, sound, where). captions: how what is said is captioned, or "" when nothing is said. graphics: logos, graphics or animation beyond words on screen, or "" when none. wholeOps: the editing the whole video needs beyond single shots (captions, music, a colour grade), from the same list. Reference videos are known only by their captions: borrow their structure and approach, never their words. The caption is ready to post with at most five hashtags. postTime is "" (SOCIA fills it from the account's own results).
${QUOTED_DATA_RULE} The same holds for creator names and every reference video's caption or title.`;

const PLAN_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    title: { type: "string" }, objective: { type: "string" }, audience: { type: "string" }, seconds: { type: "number" }, platform: { type: "string" }, format: { type: "string" }, direction: { type: "string" },
    hook: { type: "object", additionalProperties: false, properties: { visual: { type: "string" }, say: { type: "string" }, text: { type: "string" }, sound: { type: "string" } }, required: ["visual", "say", "text", "sound"] },
    script: { type: "string" },
    shots: { type: "array", items: { type: "object", additionalProperties: false, properties: { from: { type: "number" }, to: { type: "number" }, film: { type: "string" }, angle: { type: "string" }, move: { type: "string" }, say: { type: "string" }, text: { type: "string" }, edit: { type: "string" }, ops: { type: "array", items: { type: "string", enum: EDIT_OP_IDS } } }, required: ["from", "to", "film", "angle", "move", "say", "text", "edit", "ops"] } },
    editing: { type: "string" }, music: { type: "string" }, voiceover: { type: "string" }, recording: { type: "string" }, captions: { type: "string" }, graphics: { type: "string" }, wholeOps: { type: "array", items: { type: "string", enum: EDIT_OP_IDS } },
    caption: { type: "string" }, hashtags: { type: "array", items: { type: "string" } }, cta: { type: "string" }, postTime: { type: "string" },
  },
  required: ["title", "objective", "audience", "seconds", "platform", "format", "direction", "hook", "script", "shots", "editing", "music", "voiceover", "recording", "captions", "graphics", "wholeOps", "caption", "hashtags", "cta", "postTime"],
} as const;

/** When the account's own posts did best, in the brand's time zone, as a line; null without enough posts. */
async function bestTime(client: Supa, ownerId: string, wsId: string | null, tz: string | null): Promise<string | null> {
  const snap = await getIgSnapshot(client, ownerId, wsId).catch(() => null);
  const timed = (snap?.media ?? []).filter((m) => m.timestamp).map((m) => ({ id: m.id ?? m.timestamp!, t: m.timestamp!, e: interactionsTotal(m), format: m.media_type ?? "" }));
  if (timed.length < 8) return null;
  const w = buildWindows(timed, zonedAt(tz || "UTC"));
  const best = w.best[0];
  return best ? `${best.label}: when your own posts have done best (${best.n} posts${best.confidence === "early" ? ", an early read" : ""}).` : null;
}

/** Stage 2: the production plan for the chosen direction, or one part of it changed. */
export async function planVideo(args: {
  client: Supa; ownerId: string; wsId: string | null; tz: string | null; idea: string; account: string;
  direction: WsDirection; refs: WsRef[]; change?: PlanChange | null; current?: WsPlan | null;
}): Promise<WsPlan> {
  const refsText = planRefsText(args.refs);
  const user = [
    args.account,
    `Their idea:\n<<<\n${args.idea.replace(/<<<|>>>/g, "")}\n>>>`,
    `The direction they chose: ${args.direction.title}. ${args.direction.concept} About ${args.direction.seconds} seconds.${args.direction.filming ? ` Filming: ${args.direction.filming}.` : ""}${args.direction.editing ? ` Editing: ${args.direction.editing}.` : ""}`,
    args.direction.segments.length ? `Its timeline, which the shot list follows part by part and second by second:\n${args.direction.segments.map((g) => `- ${g.from} to ${g.to} s, ${g.title}: ${g.footage}. Edit: ${g.edit}.${g.text ? ` On screen: "${g.text}".` : ""}${g.details?.say ? ` Say: "${g.details.say}".` : ""}${g.details?.voiceover ? ` Voiceover: "${g.details.voiceover}".` : ""}`).join("\n")}` : `Hook: ${args.direction.hook}.`,
    refsText ? `Reference videos they chose:\n${refsText}` : "No reference videos were chosen.",
    args.change && args.current ? `The current plan:\n${JSON.stringify(args.current)}\n\nChange asked for: ${PLAN_CHANGES[args.change]} Keep every other part exactly as it is.` : "",
  ].filter(Boolean).join("\n\n");
  const out = await callJson(args.ownerId, "video_workspace_plan", PLAN_SYSTEM, PLAN_SCHEMA, user, "video_workspace_plan");
  const plan = sanitizePlan(out);
  if (!plan) throw new Error("SOCIA couldn't write the plan just now. Try again.");
  const when = await bestTime(args.client, args.ownerId, args.wsId, args.tz).catch(() => null);
  return { ...plan, postTime: when ?? "" };
}

// ---------------------------------------------------------------------------
// The research kept for a day in SOCIA's private storage under the brand's own folder (lib/videoWorkspace.ts
// researchFolder), never on the brand's row. The server writes it for any team member of the brand; the storage rules
// also let the owner's own browser session write their folder, so what is read back is cleaned like anything from a
// browser (lib/videoWorkspace.ts keptResearch) and each reference's file link is signed again for whoever reads it,
// only when it is a platform's own media link.

const researchFile = (ctx: Ctx, key: string) => `${researchFolder(ctx.ownerId, ctx.workspace?.id ?? null)}/${key}.json`;

export async function savedResearch(ctx: Ctx, viewerId: string, key: string, now = Date.now()): Promise<WsResearch | null> {
  const { data, error } = await storageClient(ctx.client).storage.from(STUDIO_BUCKET).download(researchFile(ctx, key));
  if (error || !data) return null;
  const kept = keptResearch(JSON.parse(await data.text()), now);
  return kept ? withViewerTokens(kept, (video) => (isPlatformMediaUrl(video) ? signRefUrl(viewerId, video) : null)) : null;
}

export async function keepResearch(ctx: Ctx, key: string, v: WsResearch, now = Date.now()): Promise<void> {
  try {
    const st = storageClient(ctx.client).storage.from(STUDIO_BUCKET);
    const body = Buffer.from(JSON.stringify({ at: new Date(now).toISOString(), v: forKeeping(v) }));
    const { error } = await st.upload(researchFile(ctx, key), body, { contentType: "application/json", upsert: true });
    if (error) throw error;
    // The stale and the oldest beyond the newest few go.
    const folder = researchFolder(ctx.ownerId, ctx.workspace?.id ?? null);
    const { data: files } = await st.list(folder, { limit: 100 });
    const drop = researchToPrune((files ?? []).map((f) => ({ name: f.name, at: f.updated_at ?? f.created_at ?? null })), now);
    if (drop.length) await st.remove(drop.map((n) => `${folder}/${n}`));
  } catch (e) {
    console.error("[plan/video] research not kept:", (e as Error)?.message ?? e);
  }
}
