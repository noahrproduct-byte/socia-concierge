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
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ctx } from "@/lib/context";
import { storageClient } from "@/lib/studioClips/storage";
import { STUDIO_BUCKET } from "@/lib/studioClips/types";
import { anthropic, effortFor, MODEL } from "@/lib/anthropic";
import { recordAiUsage } from "@/lib/aiUsage";
import { loadDiscoverData } from "@/lib/discoverData";
import { youtubeExamples } from "@/lib/research/gather";
import { ytConfigured } from "@/lib/youtube";
import { signRefUrl } from "@/lib/studioClips/refToken";
import { isPlatformMediaUrl } from "@/lib/fetchGuard";
import { getIgSnapshot } from "@/lib/instagramSync";
import { interactionsTotal } from "@/lib/engagement";
import { buildWindows } from "@/lib/postingTimes";
import { zonedAt } from "@/lib/publishing/timing";
import type { ProvenReel } from "@/lib/trendSignals";
import { forKeeping, keptResearch, PLAN_CHANGES, provenRef, PROVEN_VS_USUAL, researchFolder, researchToPrune, sanitizeDirection, sanitizePlan, withViewerTokens, type PlanChange, type WsDirection, type WsPlan, type WsRef, type WsResearch } from "@/lib/videoWorkspace";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

/** How many candidates the model reads: enough to find the right few, small enough to stay cheap. */
const CANDIDATES = 60;

type Candidate = Omit<WsRef, "why" | "adapt"> & { line: string | null; source: string };

const fromReel = (r: ProvenReel & { source?: string }, viewerId: string): Candidate => {
  const token = r.refToken ?? (r.video && isPlatformMediaUrl(r.video) ? signRefUrl(viewerId, r.video) : null);
  return {
    key: r.url, url: r.url, platform: r.platform === "youtube" ? "youtube" : "instagram", creator: r.accountHandle ? `@${r.accountHandle}` : r.accountName,
    thumb: r.thumb, views: r.views, multiplier: r.multiplier, basis: r.basis, format: r.format, caption: r.title, line: r.line,
    video: r.video ?? null, refToken: token, source: r.source ?? "niche",
  };
};

/** Everything worth showing the model, best first, no link twice. */
async function candidates(client: Supa, viewerId: string, idea: string): Promise<Candidate[]> {
  const [discover, yt] = await Promise.all([
    loadDiscoverData(client, { id: viewerId }).catch(() => null),
    ytConfigured() ? youtubeExamples(idea.slice(0, 100), true, 365).catch(() => []) : Promise.resolve([]),
  ]);
  // Only what SOCIA read for this brand: the Reels of competitors to copy, its niche and accounts in its style.
  const own = [...(discover?.reelsToCopy ?? []), ...(discover?.styleReels ?? []), ...(discover?.nicheReels ?? [])].map((r) => fromReel(r as ProvenReel & { source?: string }, viewerId));
  // Each Short against its channel's average views per video (lib/research/gather.ts), the same comparison Reels get.
  const shorts: Candidate[] = yt.slice(0, 10).map((x) => ({
    key: x.url, url: x.url, platform: "youtube", creator: x.creator, thumb: x.thumb, views: x.views, multiplier: x.vsUsual ?? null, basis: x.vsUsual != null ? "channel average" : "views", format: "Short",
    caption: x.title, line: null, video: null, refToken: null, source: "YouTube search",
  }));
  const seen = new Set<string>();
  return [...own, ...shorts].filter((c) => (seen.has(c.key) ? false : (seen.add(c.key), true))).slice(0, CANDIDATES);
}

const RESEARCH_SYSTEM = `You are a short-form video strategist. You are helping the person who runs this business with an idea for one of their videos; everything you write is read by them, so address them as "you" and "your", never "the owner". From the list of real videos given, pick the ones that truly match the idea: the same concept, creative format, story structure or presentation (for example a talking-head opening that turns into a product demo), not merely the same topic or words. Match on the subject and the audience as well as the format: a video about a different subject for a different audience is not a match because it shares a broad structure such as "a progress update". Then give two or three distinct directions for making their video. Return JSON only.

Each listed video has only its published caption or title, format and numbers: you have not watched it. Never describe its footage, spoken words or on-screen text as fact; say "its caption" or "its title" when you refer to its words. Pick 3 to 6 that genuinely match; fewer, or none, is right when the list has nothing close. Prefer ones that did well against the creator's usual. Only a video marked "did well" has evidence that its approach worked; for any other, never call it successful, proven, viral or say it worked: say what it is, not how it did.

"refs": for each pick, its id, "why" (one sentence on how it matches the idea, from what can be read) and "adapt" (two or three things to take from it, as concrete actions written to "you").
"directions": two or three, clearly different (for example cinematic, fast-paced, behind the scenes), each with an id (A, B, C), a short title, the concept in one or two sentences, the opening hook (what is seen first, and words only if they help), seconds, what filming it takes within your means, the editing style, why SOCIA recommends it, the ids of the picks that support it, and recommended true for exactly one.
"note": one plain sentence when no video matched, else "".
Write plainly, no dashes, no hype, no promise of views.`;

const RESEARCH_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    refs: { type: "array", items: { type: "object", additionalProperties: false, properties: { id: { type: "string" }, why: { type: "string" }, adapt: { type: "array", items: { type: "string" } } }, required: ["id", "why", "adapt"] } },
    directions: { type: "array", items: { type: "object", additionalProperties: false, properties: { id: { type: "string" }, title: { type: "string" }, concept: { type: "string" }, hook: { type: "string" }, seconds: { type: "number" }, filming: { type: "string" }, editing: { type: "string" }, why: { type: "string" }, refKeys: { type: "array", items: { type: "string" } }, recommended: { type: "boolean" } }, required: ["id", "title", "concept", "hook", "seconds", "filming", "editing", "why", "refKeys", "recommended"] } },
    note: { type: "string" },
  },
  required: ["refs", "directions", "note"],
} as const;

async function callJson(ownerId: string, feature: "video_workspace_research" | "video_workspace_plan", system: string, schema: unknown, user: string, maxTokens: number): Promise<Record<string, unknown> | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.stream({ model: MODEL, max_tokens: maxTokens, system, output_config: { format: { type: "json_schema", schema }, ...effortFor(MODEL, "medium") }, messages: [{ role: "user", content: user }] } as any).finalMessage();
  recordAiUsage(ownerId, feature, res);
  const block = res.content.find((b) => b.type === "text");
  try { return JSON.parse(block && "text" in block ? block.text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim() : "") as Record<string, unknown>; } catch { return null; }
}

const fmt = (n: number | null) => (n == null ? "unknown" : n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n));

/** Stage 1: the real videos that match the idea, and the directions to take it. */
export async function researchIdea(args: { client: Supa; viewerId: string; ownerId: string; idea: string; account: string }): Promise<WsResearch> {
  const cands = await candidates(args.client, args.viewerId, args.idea);
  const ids = new Map(cands.map((c, i) => [`V${i + 1}`, c]));
  const listText = [...ids].map(([id, c]) => `${id} | ${c.platform} ${c.format} by ${c.creator} (${c.source}) | ${fmt(c.views)} views${c.multiplier != null ? `, ${c.multiplier.toFixed(1)}x the creator's usual` : ", no usual to compare with"}${provenRef(c) ? ` | did well (${PROVEN_VS_USUAL}x or more)` : ""} | caption or title: "${(c.line || c.caption || "").replace(/\s+/g, " ").slice(0, 140)}"`).join("\n");
  const out = await callJson(args.ownerId, "video_workspace_research", RESEARCH_SYSTEM, RESEARCH_SCHEMA, `${args.account}\n\nTheir idea:\n<<<\n${args.idea.replace(/<<<|>>>/g, "")}\n>>>\n\nThe videos SOCIA has read (${ids.size}):\n${listText || "(none)"}`, 3000);
  const refs: WsRef[] = (Array.isArray(out?.refs) ? out!.refs as Record<string, unknown>[] : []).flatMap((r) => {
    const c = ids.get(String(r.id ?? ""));
    if (!c) return [];
    const { line: _l, source: _s, ...base } = c; void _l; void _s;
    return [{ ...base, why: typeof r.why === "string" ? r.why.slice(0, 300) : "", adapt: Array.isArray(r.adapt) ? r.adapt.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 160)).slice(0, 3) : [] }];
  }).slice(0, 6);
  const keyOf = new Map([...ids].map(([id, c]) => [id, c.key]));
  const refKeys = new Set(refs.map((r) => r.key));
  const directions = (Array.isArray(out?.directions) ? out!.directions as Record<string, unknown>[] : [])
    .map((d, i) => sanitizeDirection({ ...d, refKeys: (Array.isArray(d.refKeys) ? d.refKeys : []).map((k) => keyOf.get(String(k)) ?? String(k)) }, i, refKeys))
    .filter((d): d is WsDirection => d != null).slice(0, 3);
  if (directions.length && !directions.some((d) => d.recommended)) directions[0].recommended = true;
  if (!directions.length) throw new Error("SOCIA couldn't work out directions for that idea just now. Try again, or say a little more about it.");
  const note = typeof out?.note === "string" && out.note.trim() ? out.note.trim().slice(0, 240) : refs.length ? null : "SOCIA didn't find videos close enough to this idea, so the directions build on your idea alone.";
  return { refs, directions, note };
}

const PLAN_SYSTEM = `You are the producer for one short vertical video for a business. Write the full production plan for the direction the person chose, in their brand's voice and within their means. Everything you write is read by them: address them as "you", never "the owner". Return JSON only.

The opening must stop the scroll in the first second: say exactly what is seen first, and add spoken words or on-screen text only when they help. The script is natural spoken English for this business: no greetings, no "in this video", no generic AI phrases (unlock, elevate, game-changer, journey, seamless), no repeated points, no forced call to action, no dashes. Never invent facts, prices, numbers, reviews or claims about the business; use only what you are given. The shot list is timed to the seconds given, each shot with what to film, the camera angle, the camera movement, what is said (or ""), on-screen text (or "") and how to edit it. Reference videos are known only by their captions: borrow their structure and approach, never their words. The caption is ready to post with at most five hashtags. postTime is "" (SOCIA fills it from the account's own results).`;

const PLAN_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    title: { type: "string" }, objective: { type: "string" }, audience: { type: "string" }, seconds: { type: "number" }, platform: { type: "string" }, format: { type: "string" }, direction: { type: "string" },
    hook: { type: "object", additionalProperties: false, properties: { visual: { type: "string" }, say: { type: "string" }, text: { type: "string" }, sound: { type: "string" } }, required: ["visual", "say", "text", "sound"] },
    script: { type: "string" },
    shots: { type: "array", items: { type: "object", additionalProperties: false, properties: { from: { type: "number" }, to: { type: "number" }, film: { type: "string" }, angle: { type: "string" }, move: { type: "string" }, say: { type: "string" }, text: { type: "string" }, edit: { type: "string" } }, required: ["from", "to", "film", "angle", "move", "say", "text", "edit"] } },
    editing: { type: "string" }, music: { type: "string" }, voiceover: { type: "string" }, caption: { type: "string" }, hashtags: { type: "array", items: { type: "string" } }, cta: { type: "string" }, postTime: { type: "string" },
  },
  required: ["title", "objective", "audience", "seconds", "platform", "format", "direction", "hook", "script", "shots", "editing", "music", "voiceover", "caption", "hashtags", "cta", "postTime"],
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
  const refsText = args.refs.map((r) => `- ${r.platform} ${r.format} by ${r.creator}: caption "${(r.caption ?? "").slice(0, 140)}". Take from it: ${r.adapt.join("; ")}`).join("\n");
  const user = [
    args.account,
    `Their idea:\n<<<\n${args.idea.replace(/<<<|>>>/g, "")}\n>>>`,
    `The direction they chose: ${args.direction.title}. ${args.direction.concept} Hook: ${args.direction.hook}. About ${args.direction.seconds} seconds. Filming: ${args.direction.filming}. Editing: ${args.direction.editing}.`,
    refsText ? `Reference videos they chose:\n${refsText}` : "No reference videos were chosen.",
    args.change && args.current ? `The current plan:\n${JSON.stringify(args.current)}\n\nChange asked for: ${PLAN_CHANGES[args.change]} Keep every other part exactly as it is.` : "",
  ].filter(Boolean).join("\n\n");
  const out = await callJson(args.ownerId, "video_workspace_plan", PLAN_SYSTEM, PLAN_SCHEMA, user, 6000);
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
