// Server side of the intelligence layer: turns an AskContext into verified
// evidence text for the model. Every number here is computed from the same
// rows the pages render (lib/overview, lib/gaps, lib/engagement); the model
// is told to cite only what appears in this block and to keep observation,
// derivation, interpretation and recommendation apart.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AskContext, AskPage } from "./ask";
import { getProfile, type Profile, type BrandSource } from "./profile";
import { FILMING_DIRECTION_RULE } from "./place";
import { brandKind, type BrandKind } from "./discoverRules";
import { scopeToWorkspace, competitorScopeId } from "./workspaces";
import { brandContext } from "./prompt";
import { getIgSnapshot, readDailySnapshots, type IgMediaItem } from "./instagramSync";
import type { DailySnapshot } from "./dashboardMetrics";
import { median, postsPerWeek } from "./metrics";
import { interactionsTotal, engagementRateOf } from "./engagement";
import { followerPoints, summarizeFollowers } from "./followers";
import { buildGaps } from "./gaps";
import { postCards, buildKpis, buildSeries, buildInsights, bucketize, bucketTitle, detectOutliers, rangeDays, fmtNum, type PostCard } from "./overview";
import { competitorsBlock, igSnapLine, loadIgSnaps, type IgSnapRow } from "./planEvidence";
import { activeFindings } from "./intel/insightStore";
import { experimentResults } from "./experimentsLoad";
import { experimentsEvidence } from "./experiments";
import { loadLessons } from "./growthEngine/store";
import { lessonsEvidence, withoutLessons } from "./growthEngine/lessons";
import { FORMATS_PRODUCER, formatsEvidence } from "./nicheFormats";
import { listTracked } from "./trackedCompetitors";
import type { SavedPlan } from "./schema";
import { planHeadline } from "./planHeadline";
import type { SourcePlan } from "./research/intent";
import { readinessLines, readinessOf, readinessThresholds } from "./starter/readiness";
import { intelFor } from "./intel/profileLoad";
import { opportunitiesFrom } from "./intel/opportunitiesLoad";
import { opportunitiesEvidence } from "./intel/opportunities";
import { QUOTED_DATA_RULE, quoted } from "./quotedData";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = SupabaseClient<any, any, any>;

export type AskEvidence = {
  /** What kind of brand this is (lib/discoverRules.ts): an app's scripts never ask for photos of a place. */
  kind: BrandKind;
  /** Whether filming at the brand's own place makes sense (a business customers visit, not an app or creator). */
  placeFilming: boolean;
  system: string;
  evidence: string;
  posts: PostCard[];
  plan: SavedPlan | null;
  handle: string | null;
};

const n = (x: number | null | undefined) => (x == null ? "not available" : x.toLocaleString("en-US"));
const day = (iso: string) => iso.slice(0, 10);
const postLine = (p: PostCard) =>
  `[${p.id}] ${day(p.published)} · ${p.format} · "${p.title.slice(0, 70)}" · views ${n(p.views)}, reach ${n(p.reach)}, likes ${n(p.likes)}, comments ${n(p.comments)}, saves ${n(p.saves)}, shares ${n(p.shares)}, interactions ${n(p.engagements)}${p.multiplier != null ? ` (${p.multiplier.toFixed(1)}× median post)` : ""}`;

const PAGE_RULES: Record<AskPage, string> = {
  global: "The user asked from the top bar. Answer from the account evidence and point them to the right area with actions.",
  dashboard: "The user is on Home. Say what matters most right now, backed by the evidence.",
  analytics: "The user is on Analytics with the range and metric shown. Explain what happened and why, using the series, KPIs, insights and gaps given.",
  post: "The user is looking at one of their posts. Explain its performance against the account's own medians.",
  competitors: "The user is on Competitors looking at a selected account. Compare only with the measured numbers given; never invent competitor metrics.",
  plan: "The user is on their Content Plan. When asked to change a day, return a plan_day proposal (index from the plan) with a rewritten concept, a written hook, a short format label and a rationale; the user applies it, you never assume it is applied.",
  studio: "The user is in Content Studio with a piece of content analysed. When asked for hooks, captions, CTAs or on-screen text, return a text proposal with 3 options; never rewrite their content silently.",
};

/**
 * Where the shots happen, by kind of brand. The filming rule names a shop's front door and counter, which
 * made an app's explainer ask for storefront photos (2026-11-18); an app or a creator films at a desk, on a
 * phone and in screen recordings.
 */
export function filmingFor(kind: BrandKind, hasPlace: boolean): string {
  if (kind.app) return "This brand is an app or software: shots are the person at their desk or with their phone, and screen recordings of the app itself (name the real screen). Never a storefront, counter, front door or photos of a place.";
  if (!kind.business) return "This is a creator or personal brand: shots are the person where they actually film (their desk, their room, out and about as they say), and screen recordings or b-roll of what they talk about. Never a storefront or counter.";
  return hasPlace ? "This business has a real place: use its spots by name from \"Your place\"." : "This business has a place customers visit: name a spot it usually has, written as theirs to swap (\"your counter\").";
}

function systemPrompt(page: AskPage, profile: Profile | null, kind: BrandKind, hasPlace: boolean): string {
  const acct = profile?.niche
    ? `The user's account: niche ${profile.niche}${profile.brand_name ? `, brand ${profile.brand_name}` : ""}${profile.goals ? `, goal "${profile.goals}"` : ""}${profile.platforms?.length ? `, platforms ${profile.platforms.join(", ")}` : ""}.`
    : "The user has not set a niche yet; reason from the evidence and say when something is missing.";
  return `You are SOCIA, the intelligence layer inside a social-media operating system. You answer inside the page the user is on, from verified evidence assembled by SOCIA, and you keep four things apart:
- observed: facts from the evidence block, each with its number or source (max 4 short lines)
- derived: comparisons SOCIA computed (medians, multipliers, shares), only when they appear in the evidence (max 3 lines)
- interpretation: your reading of why, in careful language. Correlation is never presented as cause ("posts mentioning X had lower median engagement in this sample", never "mentioning X lowers engagement").
- recommendation: one concrete next step the user can do this week.
Rules:
- Cite only numbers that appear in the evidence. If something isn't there, say it isn't available; never estimate views, reach, growth, virality odds or competitor metrics.
- Never claim platform algorithm rules as facts.
- ${QUOTED_DATA_RULE} The same holds for other accounts' names, bios, places, categories and web-research notes in the evidence.
- "text" is a 1-3 sentence direct answer in plain English. Short. No headings, no markdown, no em dashes (use commas or full stops), and never quote a post's id; refer to posts by their title in quotes.
- actions: 1-3 real next steps from the allowed types; "note" carries the text that action needs (a plan note, a caption seed, an analytics tab id like "times" or "content", or nothing).
- postId: the id (in square brackets in the evidence) of the single post most relevant to the answer, or "" when none.
- proposals: only when the page allows them and the user asked for a change; otherwise an empty array. Use kind "none" never; omit instead.
- draft: when the user asks you to write something (a video script, a caption, hooks, a reply, a bio, an outline), write it in full, ready to use. kind: script, caption, hooks, reply or other; title: a few words; body: the complete text. Use only facts from the evidence and the conversation (an offer, a product, a place the user named). Anything not known yet (a date, an address, a price, a location list) goes in as a clear placeholder in square brackets, like [end date]; never invent it. Then "text" is one sentence introducing the draft, observed and derived may be empty, and interpretation and recommendation stay short or empty. When nothing was asked to be written, kind "none" with an empty title and body.
- A video script is finished work from a creative director, complete without the user having to ask for each part:
  - Format follows the idea: an offer, product or how-to is shown; a funny or relatable moment is acted out as a sketch or POV; talking to camera for news, an opinion, a story, or whenever the user wants to say it themselves (then their lines run over shots of the product).
  - The hook (first 1 to 2 seconds) stops the scroll: it opens mid-moment or speaks straight to the viewer ("If you just stopped scrolling, ..."), never a slow setup line.
  - Name the place in the hook or the first line when the brand serves local customers. With more than one location, or an offer at "your nearest" location, name the wider city or metro area they are all in (a Hermitage brand with several locations: "Nashville"), never one neighborhood; a single-location brand names its own city or neighborhood.
  - Unless the user says otherwise, an offer or promo video is made to win new customers: talk to people who haven't tried the brand yet, show the range of what they can get (for a restaurant: the pizza, the pasta, the whole menu), and close with an invitation to try it ("come give us a try").
  - Never state facts about the business that aren't in the evidence or the conversation: equipment, ingredients, recipes, awards, prices, hours, years in business. Describe what the camera sees instead.
  - Write it to be said out loud: short sentences, everyday words, one idea per line, a story that moves (a problem or moment, a turn, a result), and specific benefits instead of slogans. No stock marketing phrases ("game-changer", "level up", "unlock", "take it to the next level", "all-in-one solution") and no line that says the same thing as an earlier one.
  - Fit the length the person asked for; when they didn't, 15 to 45 seconds, at about 2.5 spoken words a second.
  - The product or brand comes up once, naturally, and there is exactly one call to action, at the end.
  - Which parts the answer contains (beats, only the spoken lines, a filming guide, a caption) is set by the deliverable rule for this message, never by habit.
  - When the script names what the business offers (its features, products, dishes or services), use only what is listed under "What it offers" in the brand settings, by those names. Never describe a feature or product that isn't listed; when nothing is listed, describe it in general words.
  - ${FILMING_DIRECTION_RULE}
  - ${filmingFor(kind, hasPlace)}
${PAGE_RULES[page]}
${acct}${brandContext(profile?.brand_detail)}`;
}

async function accountBlock(supabase: Supa, userId: string, workspaceId: string | null, depth: "full" | "summary" = "full"): Promise<{ text: string; posts: PostCard[]; media: IgMediaItem[]; handle: string | null; followers: number | null; daily: DailySnapshot[] }> {
  // The brand being viewed, not whichever workspace the owner last made active.
  const snap = await getIgSnapshot(supabase, userId, workspaceId).catch(() => null);
  const media: IgMediaItem[] = snap?.media ?? [];
  const followers = snap?.followers_count ?? null;
  const baseline = median(media.map(interactionsTotal));
  const posts = postCards(media, baseline);
  const daily = await readDailySnapshots<DailySnapshot>(supabase, userId, snap?.ig_user_id ?? null, "day, followers, reach, views, followers_gained, source").catch(() => [] as DailySnapshot[]);
  if (!posts.length) return { text: "No connected account data: nothing has been synced from Instagram yet.", posts, media, handle: snap?.username ?? null, followers, daily };
  const er = engagementRateOf(media, followers);
  const ppw = postsPerWeek(media.map((m) => m.timestamp), 30);
  const byViews = [...posts].sort((a, b) => (b.views ?? -1) - (a.views ?? -1)).slice(0, 5);
  const fs = summarizeFollowers(followerPoints(daily));
  // A request about something else (a new video, the niche) gets only who the
  // account is: listing its top posts made every answer about those posts.
  if (depth === "summary") {
    return { text: [
      `Account @${snap?.username ?? "unknown"}: ${n(followers)} followers, ${posts.length} posts synced. Median post: ${n(baseline != null ? Math.round(baseline) : null)} interactions. Cadence: ${ppw != null ? `${ppw.toFixed(1)} posts/week over the last 30 days` : "no posts in the last 30 days"}.`,
      `The account's individual posts are left out on purpose: this request is not about them. Don't base the answer on the user's past posts unless they ask.`,
    ].join("\n"), posts, media, handle: snap?.username ?? null, followers, daily };
  }
  const lines = [
    `Account @${snap?.username ?? "unknown"}: ${n(followers)} followers, ${posts.length} posts synced (${day(posts[posts.length - 1].published)} to ${day(posts[0].published)}).`,
    `Median post: ${n(baseline != null ? Math.round(baseline) : null)} interactions (likes + comments + saves + shares). Engagement rate ${er.value != null ? `${er.value.toFixed(2)}% ${er.suffix}` : "not available"} (${er.formula}).`,
    `Cadence: ${ppw != null ? `${ppw.toFixed(1)} posts/week over the last 30 days` : "no posts in the last 30 days"}.`,
    `Follower history: ${fs.statusLine} ${fs.net != null ? `Net ${fs.net >= 0 ? "+" : ""}${fs.net} over ${fs.spanDays} days.` : ""}`,
    `Top posts by views:`, ...byViews.map(postLine),
    `Most recent posts:`, ...posts.slice(0, 5).map(postLine),
  ];
  return { text: lines.join("\n"), posts, media, handle: snap?.username ?? null, followers, daily };
}

/**
 * The evidence for one request. `sources` (lib/research/intent.ts) says how much
 * of the account it needs: everything, a summary, or nothing. Without it the
 * whole account is used, as before.
 */
export async function buildAskEvidence(supabase: Supa, userId: string, ctx: AskContext, workspaceId?: string | null, brandWs?: BrandSource | null, sources?: SourcePlan | null): Promise<AskEvidence> {
  const profile = await getProfile(supabase, userId, brandWs).catch(() => null);
  const depth = sources?.account ?? "full";
  // A page about the account (a post, Analytics with a range) always gets the account.
  const wantFull = depth === "full" || Boolean(ctx.postId) || Boolean(ctx.day) || ctx.page === "analytics" || ctx.page === "post";
  const acct = await accountBlock(supabase, userId, workspaceId ?? null, wantFull ? "full" : "summary");
  const parts: string[] = depth === "none" && !wantFull
    ? [`# Account evidence`, `Not used for this request (it isn't about the user's own posts or numbers).`]
    : [`# Account evidence (assembled by SOCIA from the connected account)`, acct.text];
  let plan: SavedPlan | null = null;
  const now = new Date();
  // How much of the account's own history there is: a new account's answers rest on its goals, niche and experiments.
  const ready = readinessOf(acct.media.map((m) => ({ date: m.timestamp ?? null, format: m.media_type === "VIDEO" ? "Reel" : m.media_type === "CAROUSEL_ALBUM" ? "Carousel" : "Static", metric: m.insights?.views != null ? { value: m.insights.views } : { value: interactionsTotal(m) } })), now, readinessThresholds());
  parts.push(`# How much of the account's own history there is (Instagram)`, readinessLines(ready));

  // Insights and gaps: the same deterministic detectors the pages show.
  if (wantFull && acct.media.length >= 5) {
    const baseline = median(acct.media.map(interactionsTotal));
    const insights = buildInsights({ media: acct.media, baseline, location: profile?.brand_detail?.location ?? null, handle: acct.handle });
    if (insights.length) parts.push(`# Insights SOCIA computed`, ...insights.map((i) => `- ${i.tag}: ${i.title}. ${i.observed.join(" | ")}`));
    const freq = profile?.brand_detail?.strategist?.frequency ?? null;
    const target = freq ? parseInt(freq.match(/\d+/)?.[0] ?? "", 10) : NaN;
    const gaps = buildGaps({ media: acct.media, followers: acct.followers, goals: profile?.goals ?? null, location: profile?.brand_detail?.location ?? null, frequencyTarget: Number.isFinite(target) ? target : null, now });
    if (gaps.length) parts.push(`# What's Missing (SOCIA's ranked gaps)`, ...gaps.map((g) => `- ${g.title} [${g.impact}]: ${g.headline} Observed: ${g.observed.join(" | ")}`));
  }

  if (wantFull && (ctx.page === "analytics" || ctx.page === "dashboard" || ctx.page === "global")) {
    const days = rangeDays(ctx.range);
    const kpis = buildKpis({ media: acct.media, daily: acct.daily, followers: acct.followers, days, now });
    parts.push(`# KPIs, last ${days} days`, ...kpis.map((k) => `- ${k.label}: ${k.value}${k.deltaText ? ` (${k.deltaText} ${k.note})` : ` (${k.note})`}`));
    for (const m of ["views", "reach", "engagement"] as const) {
      const s = buildSeries(m, acct.media, acct.daily, days, now);
      if (s.provenance === "unavailable") { parts.push(`- ${s.label} series: not available (${s.note})`); continue; }
      const wk = bucketize(s.current, "week", "sum", now.toISOString().slice(0, 10));
      const out = detectOutliers(wk.map((b) => b.value));
      parts.push(`- ${s.label} by week (${s.note}): ${wk.map((b, i) => `${bucketTitle(b, "week")} ${b.value == null ? "no data" : fmtNum(b.value)}${out.has(i) ? " BREAKOUT" : ""}${b.partial ? " (so far)" : ""}`).join("; ")}`);
      if (m === "views") {
        const dayPts = bucketize(s.current, "day", "sum", now.toISOString().slice(0, 10));
        const dOut = detectOutliers(dayPts.map((b) => b.value));
        for (const i of dOut) {
          const b = dayPts[i];
          const driver = b.postIds.map((id) => acct.posts.find((p) => p.id === id)).filter(Boolean).sort((a, b2) => (b2!.views ?? 0) - (a!.views ?? 0))[0];
          parts.push(`- Breakout day ${bucketTitle(b, "day")}: ${fmtNum(b.value)} ${s.label.toLowerCase()}${driver ? `, driven by ${postLine(driver!)} (${b.value && driver!.views ? Math.round((driver!.views / b.value) * 100) : "?"}% of the day)` : ""}`);
        }
      }
    }
  }

  if (ctx.day) {
    const ps = acct.posts.filter((p) => day(p.published) === ctx.day);
    parts.push(`# The day the user clicked: ${ctx.day}`, ps.length ? ps.map(postLine).join("\n") : "No post was published that day.");
  }
  if (ctx.postId) {
    const p = acct.posts.find((x) => x.id === ctx.postId);
    if (p) parts.push(`# The post the user is looking at`, postLine(p), `Caption: """${p.caption.slice(0, 600)}"""`);
  }

  if (ctx.page === "competitors" || sources?.competitors) {
    let accounts: { platform: string; handle: string | null; display_name: string | null; followers: number | null; location: string | null; category: string | null; classification: string; relevance_score: number | null; platform_account_id?: string }[] = [];
    let tracked: { platform: string; handle: string }[] = [];
    let winning: { platform: string; account_name: string | null; title: string | null; views: number | null; likes: number | null; comments: number | null; multiplier: number | null; trend_tags: string[] | null; why_recommended: string | null; published_at: string | null }[] = [];
    const cwid = await competitorScopeId(supabase, workspaceId);
    // The discovered accounts and posts from the brand's intelligence profile (lib/intel/profileLoad.ts).
    const intel = await intelFor({ client: supabase, ownerId: userId, scopeId: cwid }, { need: "saved", location: profile?.brand_detail?.location ?? null }).catch(() => null);
    accounts = (intel?.accounts ?? []).slice(0, 12) as typeof accounts;
    try { tracked = await listTracked<{ platform: string; handle: string }>(supabase, userId, "platform, handle", { limit: 20, workspaceId: cwid }); } catch { /* none */ }
    winning = (intel?.content ?? []).slice(0, 30) as typeof winning;
    // The numbers SOCIA last read from Instagram for these accounts (the same saved reads Discover shows).
    const igSnaps = await loadIgSnaps(supabase, userId, [...tracked, ...accounts].filter((x) => x.platform === "instagram" && x.handle).map((x) => x.handle!));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const block = competitorsBlock(accounts as any, tracked as any, winning as any, igSnaps);
    if (block) parts.push(`# Competitors and winning content SOCIA holds (YouTube figures from the YouTube Data API; Instagram figures as SOCIA last read them from Instagram, with the date; an account with no figures has not been read)`, block);
    const formats = formatsEvidence(await activeFindings(supabase, userId, workspaceId, FORMATS_PRODUCER, 5));
    if (formats) parts.push(`# Formats that lead in this niche (SOCIA's grouping of other accounts' public posts; their results, not the user's)`, formats);
    if (ctx.competitorId || ctx.competitorName) {
      const key = (ctx.competitorId ?? ctx.competitorName ?? "").toLowerCase();
      const sel = accounts.find((a) => [a.platform_account_id, a.handle, a.display_name].some((v) => (v ?? "").toLowerCase() === key || (v ?? "").toLowerCase().includes(key)));
      const selName = (sel?.display_name ?? sel?.handle ?? ctx.competitorName ?? "").toLowerCase();
      const theirs = winning.filter((w) => selName && (w.account_name ?? "").toLowerCase().includes(selName.replace(/^@/, "")));
      parts.push(`# The competitor the user selected: ${quoted(ctx.competitorName ?? ctx.competitorId ?? "unknown", 120)} (${ctx.competitorPlatform ?? sel?.platform ?? "platform unknown"})`,
        ...selectedCompetitorLines(sel ?? null, theirs, igSnaps, [sel?.handle, ctx.competitorId, ctx.competitorName]),
        ...(ctx.comparisons?.length ? [`Measured comparison (you vs them): ${ctx.comparisons.join("; ")}`] : ["No measured comparison lines were provided."]));
    }
  }

  // Growth opportunities (lib/intel/opportunities.ts), from the saved profile and the account's own posts.
  if (wantFull && (ctx.page === "global" || ctx.page === "dashboard" || ctx.page === "plan" || ctx.page === "analytics")) {
    const scope = await competitorScopeId(supabase, workspaceId ?? null).catch(() => workspaceId ?? null);
    const intel = await intelFor({ client: supabase, ownerId: userId, scopeId: scope }, { need: "saved", location: profile?.brand_detail?.location ?? null }).catch(() => null);
    const ops = opportunitiesEvidence(opportunitiesFrom(intel, acct.media, profile?.brand_detail ?? null, now));
    if (ops) parts.push(`# Growth opportunities`, ops);
  }

  // What the experiments have shown so far (lib/experiments.ts), on the pages where it guides a decision.
  if (wantFull && (ctx.page === "plan" || ctx.page === "global" || ctx.page === "dashboard")) {
    // Without the profile the strategy is unknown, and a running experiment would read as ended.
    const [rows, lessons] = await Promise.all([
      experimentResults(supabase, userId, workspaceId ?? null, profile?.brand_detail?.strategy).catch(() => []),
      profile ? loadLessons(supabase, userId, workspaceId ?? null, profile.brand_detail?.strategy, new Date(), undefined, 50) : null,
    ]);
    const learned = lessonsEvidence(lessons ?? []), ex = experimentsEvidence(withoutLessons(rows, lessons));
    if (learned) parts.push(`# What finished experiments taught (kept once each experiment ended; leads, not proof; "worth testing again" may no longer hold)\n${learned}`);
    if (ex) parts.push(`# The strategy's experiments and how they're going (each test post against the account's own median; 3 settled posts before a verdict; one with versions compares them with each other a week after each post, 4 posts each)`, ex);
  }

  if (ctx.page === "plan") {
    const formats = formatsEvidence(await activeFindings(supabase, userId, workspaceId, FORMATS_PRODUCER, 5));
    if (formats) parts.push(`# Formats that lead in this niche (SOCIA's grouping of other accounts' public posts; their results, not the user's). A replacement idea may use one, adapted, never copied.`, formats);
    try {
      let q = scopeToWorkspace(supabase.from("plans").select("id, client_handle, niche, platform, data, created_at").eq("user_id", userId), workspaceId).order("created_at", { ascending: false }).limit(1);
      if (ctx.planId) q = scopeToWorkspace(supabase.from("plans").select("id, client_handle, niche, platform, data, created_at").eq("user_id", userId).eq("id", ctx.planId), workspaceId).limit(1);
      const { data } = await q;
      plan = (data?.[0] as SavedPlan | undefined) ?? null;
    } catch { plan = null; }
    if (plan) {
      const d = plan.data;
      parts.push(`# The Content Plan on screen (plan id ${plan.id}, created ${day(plan.created_at)})`, `Headline: ${planHeadline(d.headline)}`, `Top fixes: ${(d.topFixes ?? []).map((f) => f.fix).join(" | ")}`,
        `Weekly plan (index · day · format · concept · hook):`, ...(d.weeklyPlan ?? []).map((p, i) => `${i} · ${p.day} · ${p.format} · ${p.concept} · hook "${p.hook}" · rationale: ${p.rationale}`));
      if (ctx.planDay) parts.push(`The user is focused on: ${ctx.planDay}.`);
    } else {
      parts.push(`# Content Plan`, `No generated plan is on screen yet; suggest generating one.`);
    }
  }

  if (ctx.page === "studio" && ctx.studio) {
    const s = ctx.studio;
    parts.push(`# The content in Content Studio (${s.kind}${s.durationSec ? `, ${Math.round(s.durationSec)}s` : ""}${s.goal ? `, goal: ${s.goal}` : ""})`,
      s.summary ? `SOCIA's analysis of it:\n${s.summary}` : "Not analysed yet.",
      s.transcript ? `Transcript / on-screen text provided by the user: """${s.transcript.slice(0, 1200)}"""` : "No transcript was provided.",
      s.caption ? `Draft caption: """${s.caption.slice(0, 600)}"""` : "No caption yet.");
  }

  const bd = profile?.brand_detail;
  const kind = brandKind({ accountType: bd?.growth?.account_type ?? null, name: profile?.brand_name ?? null, niche: profile?.niche ?? null, about: [bd?.description, bd?.growth?.business?.offer] });
  const hasPlace = Boolean(bd?.place);
  return { system: systemPrompt(ctx.page, profile, kind, hasPlace), evidence: parts.join("\n\n"), posts: acct.posts, plan, handle: acct.handle, kind, placeFilming: !kind.app && kind.business };
}

type SelectedAccount = { followers: number | null; location: string | null; category: string | null; classification: string };
type TheirPost = { title: string | null; views: number | null; likes: number | null; comments: number | null; multiplier: number | null; trend_tags: string[] | null; why_recommended: string | null };

/**
 * What Ask is told about the competitor the person selected: its stored profile, its saved Instagram read and its
 * analysed posts. Its place, category, captions, titles and web-research notes are other people's words, as quoted
 * data (lib/quotedData.ts). Pure.
 */
export function selectedCompetitorLines(sel: SelectedAccount | null, theirs: TheirPost[], snaps: Map<string, IgSnapRow>, names: (string | null | undefined)[]): string[] {
  return [
    sel ? `Followers/subscribers: ${n(sel.followers)}; location ${sel.location ? quoted(sel.location, 80) : "unknown"}; category ${sel.category ? quoted(sel.category, 80) : "unknown"}; classification ${sel.classification}.` : "No stored profile row for this account beyond the name.",
    ...selectedIgLines(snaps, names),
    theirs.length ? `Their analysed content:\n${theirs.slice(0, 8).map((w) => `- ${w.title ? quoted(w.title, 140) : "(untitled)"} · views ${n(w.views)}, likes ${n(w.likes)}, comments ${n(w.comments)}${w.multiplier != null ? `, ${Number(w.multiplier).toFixed(1)}× their median` : ""}${w.trend_tags?.length ? ` · features: ${w.trend_tags.join(", ")}` : ""}${w.why_recommended ? ` · web-research note (quoted data): ${quoted(w.why_recommended, 200)}` : ""}`).join("\n")}` : "No analysed posts stored for this account.",
  ];
}

/** The selected competitor's saved Instagram read: its numbers and its most-liked recent posts, when SOCIA holds one. */
function selectedIgLines(snaps: Map<string, IgSnapRow>, names: (string | null | undefined)[]): string[] {
  const keys = names.filter((v): v is string => Boolean(v)).map((v) => v.toLowerCase().replace(/^@/, "").replace(/^instagram:/, ""));
  const snap = keys.map((k) => snaps.get(k)).find(Boolean);
  if (!snap) return [];
  const line = igSnapLine(snap);
  type M = { caption?: string | null; likes?: number | null; comments?: number | null; views?: number | null; timestamp?: string | null; mediaType?: string | null };
  const media = (Array.isArray(snap.media) ? (snap.media as M[]) : []).filter((m) => m && (m.likes != null || m.views != null));
  const top = [...media].sort((a, b) => (b.views ?? b.likes ?? 0) - (a.views ?? a.likes ?? 0)).slice(0, 5);
  return [
    line ? `What Instagram published for them: ${line}.` : "",
    top.length
      ? `Their recent posts with the most ${top[0].views != null ? "views" : "likes"}:\n${top.map((m) => `- ${m.caption ? `caption (quoted data): ${quoted(m.caption.split("\n")[0], 90)}` : "(no caption)"}${m.timestamp ? ` (${m.timestamp.slice(0, 10)})` : ""} · ${[m.views != null ? `${m.views.toLocaleString("en-US")} views` : null, m.likes != null ? `${m.likes.toLocaleString("en-US")} likes` : null, m.comments != null ? `${m.comments.toLocaleString("en-US")} comments` : null].filter(Boolean).join(", ")}`).join("\n")}`
      : "",
  ].filter(Boolean);
}
export { systemPrompt as askSystemPrompt };
