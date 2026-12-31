// Central plan and entitlement configuration: the single source of truth for
// what each SOCIA plan includes. Nothing else in the app hardcodes a price, a
// limit, or a plan check. The pricing page, Settings, API enforcement and
// background jobs all read from here, so adding a feature to a plan is a
// one-line change in this file (or a row in plan_config_overrides, no deploy).
//
// The unit of a plan is the BRAND WORKSPACE: one creator, business, location,
// brand or client. Inside a workspace a person connects up to one account on
// each supported platform (Instagram, Facebook, TikTok, YouTube); those four
// together are still one workspace. Plans cap the number of workspaces, never
// the number of platforms.
//
// Plans are cumulative: FREE ⊂ STARTER ⊂ GROWTH ⊂ PRO. Every feature has ONE
// minimum plan (FEATURE_MIN_PLAN) and a plan includes it when its rank is at
// least that plan's (planIncludes). PLANS[plan].features is derived from that,
// so a higher plan can never lack something a lower plan has.
//
// Two independent layers, kept separate on purpose:
//   1. FEATURE_STATUS: does the feature exist in the product TODAY? This is the
//      truth layer. A feature that is not built is "coming_soon" no matter what
//      plan someone is on, and the pricing page says so instead of pretending.
//   2. FEATURE_MIN_PLAN: the cheapest plan that includes the feature once it exists.
// canUseFeature() in lib/entitlements.ts is only true when BOTH say yes.
//
// Numbers here are defaults. lib/entitlements.ts merges plan_config_overrides
// (per plan) and profiles.entitlement_overrides (per user, for custom deals)
// on top, so limits can be tuned from the database without touching code.


import { priceNow } from "./launch";

export type PlanId = "free" | "starter" | "growth" | "pro" | "scale";

/** Ascending order; used for "requires Growth or higher" comparisons. */
export const PLAN_ORDER: PlanId[] = ["free", "starter", "growth", "pro", "scale"];

/**
 * Scale is on sale (Noah, 2026-11-15): pricing, upgrade offers, checkout and
 * the AI Studio nav entry. Credit top-ups stay closed until the credit prices
 * are confirmed (lib/credits/config.ts CREDIT_PRICES_CONFIRMED); AI Studio
 * jobs are priced from Higgsfield's live estimate either way. Set to false to
 * take Scale off sale again; a plan set by hand still works.
 */
export const SCALE_ON_SALE: boolean = true;

/** The plans offered for sale, ascending: PLAN_ORDER without Scale until it is on sale. */
export const SALE_ORDER: PlanId[] = SCALE_ON_SALE ? PLAN_ORDER : PLAN_ORDER.filter((p) => p !== "scale");

export const onSale = (p: PlanId): boolean => SALE_ORDER.includes(p);

/** A plan's place in the hierarchy. Access is always `rank(current) >= rank(required)`. */
export const PLAN_RANK: Record<PlanId, number> = { free: 0, starter: 1, growth: 2, pro: 3, scale: 4 };

/** The platforms a workspace can hold, one account each. Not a plan knob. */
export const WORKSPACE_PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type WorkspacePlatform = (typeof WORKSPACE_PLATFORMS)[number];
export const PLATFORMS_PER_WORKSPACE = WORKSPACE_PLATFORMS.length;

export const PLATFORM_NAME: Record<WorkspacePlatform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
};

/**
 * Hard caps on how many of something a plan may have active at once.
 *   workspaces             Brand Workspaces (each holds one account per platform)
 *   competitors            tracked competitors in each Brand Workspace (per brand since 2026-11-15)
 *   team_members           people with access, the owner included
 *   analytics_history_days longest analytics window; HISTORY_ALL_RETAINED = no cap
 */
export type LimitKey =
  | "workspaces" | "competitors" | "team_members" | "analytics_history_days"
  // Content Studio · Build from Clips. DEVELOPMENT PLACEHOLDERS until real
  // storage, transcription, AI and rendering costs are measured; never shown
  // on the pricing page. Enforced server-side in app/api/studio/*.
  | "studio_clips_per_project" | "studio_footage_minutes" | "studio_upload_mb" | "studio_storage_gb"
  // AI assistants (MCP): requests per minute per connection, and posts an
  // assistant may create (publish, schedule or save) per hour per connection.
  // DEVELOPMENT PLACEHOLDERS until real usage is measured; tune here or in
  // plan_config_overrides.
  | "assistant_requests_per_minute" | "assistant_posts_per_hour"
  // Live streams in the AI Clipper (lib/streams/*): Twitch channels watched at
  // once, and hours of live watching a month (each live channel counts; a
  // channel that isn't live counts nothing). Noah, 2026-11-16.
  | "stream_channels" | "stream_hours_month";

/**
 * "All retained history": the plan applies no window of its own, the person
 * sees everything SOCIA has actually collected. A plan never manufactures
 * history; if tracking started 20 days ago there are 20 days, on any plan.
 */
export const HISTORY_ALL_RETAINED = 3650;
export const isAllHistory = (days: number) => days >= HISTORY_ALL_RETAINED;

/**
 * Metered AI operations, counted per period and reset each period.
 *   ask_socia          one Ask SOCIA question                       (per month)
 *   content_studio     one Content Studio analysis or Rater scorecard (per month)
 *   content_generation one hook / caption / CTA / variation generation (per month)
 *   account_audit      one full account audit (niche extraction)     (per month)
 *   content_plan       one full weekly Content Plan generation       (per month)
 *   content_ideas      one batch of quick content ideas              (per week)
 *   animated_videos    one animated video written by SOCIA (its own allowance, so a
 *                      daily animated plan fits; rendered free in the browser) (per month)
 *   voiceovers         one voiceover written and voiced for a cut, or voiced again
 *                      after its words or voice changed (ElevenLabs)  (per month)
 */
export type MeterKey = "ask_socia" | "content_studio" | "content_generation" | "account_audit" | "content_plan" | "content_ideas" | "content_build" | "video_builds" | "animated_videos" | "assistant_requests" | "music_tracks" | "voiceovers";

export type MeterPeriod = "month" | "week";

export const METER_PERIOD: Record<MeterKey, MeterPeriod> = {
  ask_socia: "month",
  content_studio: "month",
  content_build: "month",
  video_builds: "month",
  animated_videos: "month",
  music_tracks: "month",
  voiceovers: "month",
  content_generation: "month",
  account_audit: "month",
  content_plan: "month",
  content_ideas: "week",
  assistant_requests: "month",
};

/** Meters that appear on pricing cards and in the comparison table. The rest are real but shown only in Settings. */
export const HEADLINE_METERS: MeterKey[] = ["ask_socia", "content_studio"];

export type FeatureKey =
  // Every plan
  | "scheduling"
  | "breakout_alerts"
  | "monthly_summary"
  | "build_from_clips"
  | "ai_assistants"
  // Starter
  | "posting_time_analysis"
  | "growth_analysis"
  | "period_comparison"
  | "deeper_insights"
  | "content_plan"
  | "niche_intelligence"
  | "weekly_trend_roundup"
  | "performance_change_alerts"
  | "weekly_summary"
  | "team"
  | "contacts"
  // Growth
  | "auto_build"
  | "cross_platform_analytics"
  | "comment_replies"
  | "daily_recommendations"
  | "repurposing"
  | "custom_date_ranges"
  | "platform_reports"
  | "report_exports"
  | "trend_alerts"
  | "opportunity_alerts"
  | "competitor_alerts"
  | "cross_platform_alerts"
  | "priority_support"
  | "ai_assistant_publishing"
  // Pro
  | "cross_brand_analytics"
  | "client_reports"
  | "approval_workflow"
  | "dedicated_onboarding"
  | "developer_api"
  // The AI Clipper (Starter+) and AI Studio (Pro+), paid for in credits (lib/credits/config.ts)
  | "ai_clipper"
  | "ai_studio"
  // Live streams in the AI Clipper: SOCIA watches Twitch chat and clips the spikes (lib/streams/*)
  | "stream_clipper"
  // Live streams: the clip's video saved into SOCIA, on channels the person owns or edits (Growth and up)
  | "stream_clip_video"
  // SOCIA Autopilot (lib/autopilot): footage uploaded over time turned into video opportunities and, with Auto create on, drafts
  | "autopilot";

/**
 * "available": built and working in production today.
 * "coming_soon": planned for the plan(s) that list it, but not built. The UI
 *   never renders a working-looking control for these, and the pricing cards
 *   never list them as included: they live in a separate "coming soon" list.
 * "policy": a service commitment (support tier, onboarding) rather than code.
 */
export type FeatureStatus = "available" | "coming_soon" | "policy";

export const FEATURE_STATUS: Record<FeatureKey, FeatureStatus> = {
  contacts: "available",
  scheduling: "available",
  breakout_alerts: "available",
  monthly_summary: "available",
  build_from_clips: "available",
  posting_time_analysis: "available",
  growth_analysis: "available",
  period_comparison: "available",
  deeper_insights: "available",
  content_plan: "available",
  niche_intelligence: "available",
  weekly_trend_roundup: "available",
  performance_change_alerts: "available",
  weekly_summary: "available",
  team: "available",
  auto_build: "available",
  cross_platform_analytics: "available",
  comment_replies: "available",
  daily_recommendations: "available",
  repurposing: "available",
  custom_date_ranges: "available",
  platform_reports: "available",
  report_exports: "available",
  trend_alerts: "available",
  opportunity_alerts: "available",
  competitor_alerts: "available",
  cross_platform_alerts: "available",
  priority_support: "policy",
  cross_brand_analytics: "available",
  client_reports: "available",
  approval_workflow: "available",
  dedicated_onboarding: "policy",
  // AI assistants (MCP): read-only tools on every plan; creating, scheduling
  // and publishing posts on paid plans. The developer API comes later.
  ai_assistants: "available",
  ai_assistant_publishing: "available",
  developer_api: "coming_soon",
  ai_clipper: "available",
  ai_studio: "available",
  stream_clipper: "available",
  stream_clip_video: "available",
  autopilot: "available",
};

/** Human labels for feature keys, shared by pricing, Settings and limit notices. */
export const FEATURE_LABEL: Record<FeatureKey, string> = {
  contacts: "Contacts from your comments, and a sign-up page",
  scheduling: "Scheduling and publishing",
  breakout_alerts: "Breakout alerts",
  monthly_summary: "Monthly performance summary",
  build_from_clips: "Content Studio: Video editor",
  posting_time_analysis: "Posting-time analysis",
  growth_analysis: "Growth analysis",
  period_comparison: "Previous-period comparisons",
  deeper_insights: "What Changed, What's Working, What's Missing and What To Do Next",
  content_plan: "Full weekly Content Plan",
  niche_intelligence: "Full niche intelligence",
  weekly_trend_roundup: "Weekly trend roundup",
  performance_change_alerts: "Performance-change alerts",
  weekly_summary: "Weekly performance summary",
  team: "Invite team members",
  auto_build: "Make This Video: SOCIA cuts the first draft from your clips (editable)",
  cross_platform_analytics: "Cross-platform analytics",
  comment_replies: "AI comment replies (draft, approve, send)",
  daily_recommendations: "Daily recommendations",
  repurposing: "Cross-platform content and repurposing recommendations",
  custom_date_ranges: "Custom date-range reports",
  platform_reports: "Platform-specific reports",
  report_exports: "Report exports",
  trend_alerts: "Trend alerts",
  opportunity_alerts: "Opportunity alerts",
  competitor_alerts: "Competitor alerts",
  cross_platform_alerts: "Cross-platform performance alerts",
  priority_support: "Priority support",
  cross_brand_analytics: "Cross-brand analytics",
  client_reports: "Client-ready reports",
  approval_workflow: "Approval workflows",
  dedicated_onboarding: "Dedicated onboarding",
  ai_assistants: "Connect Claude, ChatGPT and other AI assistants (read-only)",
  ai_assistant_publishing: "AI assistants can create, schedule and publish posts",
  developer_api: "Developer API",
  ai_clipper: "AI Clipper: long videos cut into short clips with captions",
  ai_studio: "Your earlier AI-made videos and images",
  stream_clipper: "Live stream clips: SOCIA watches Twitch chat and clips the moments it spikes",
  stream_clip_video: "Live stream clips saved as videos in SOCIA, on your own or edited Twitch channels",
  autopilot: "Autopilot",
};

export const LIMIT_LABEL: Record<LimitKey, string> = {
  workspaces: "Brand Workspaces",
  competitors: "Competitors",
  team_members: "Team members",
  analytics_history_days: "Analytics history",
  studio_clips_per_project: "Clips per project",
  studio_footage_minutes: "Footage per project",
  studio_upload_mb: "Upload per project",
  studio_storage_gb: "Clip storage",
  assistant_requests_per_minute: "AI assistant requests per minute",
  assistant_posts_per_hour: "Posts an AI assistant can create per hour",
  stream_channels: "Live streams watched at once",
  stream_hours_month: "Live stream watching a month",
};

export const METER_LABEL: Record<MeterKey, string> = {
  ask_socia: "Ask SOCIA",
  content_studio: "Content Studio",
  content_build: "Footage analyses",
  video_builds: "AI-made videos",
  animated_videos: "Animated videos",
  music_tracks: "Music tracks",
  voiceovers: "Voiceovers",
  content_generation: "Hooks and captions",
  account_audit: "Account audits",
  content_plan: "Content Plans",
  content_ideas: "Video idea batches",
  assistant_requests: "AI assistant requests",
};

/** Unit word for a meter, for "3 analyses left" style copy. */
export const METER_UNIT: Record<MeterKey, { one: string; many: string }> = {
  ask_socia: { one: "question", many: "questions" },
  content_studio: { one: "analysis", many: "analyses" },
  content_build: { one: "footage analysis", many: "footage analyses" },
  video_builds: { one: "video", many: "videos" },
  animated_videos: { one: "animated video", many: "animated videos" },
  music_tracks: { one: "track", many: "tracks" },
  voiceovers: { one: "voiceover", many: "voiceovers" },
  content_generation: { one: "generation", many: "generations" },
  account_audit: { one: "audit", many: "audits" },
  content_plan: { one: "plan", many: "plans" },
  content_ideas: { one: "batch of video ideas", many: "batches of video ideas" },
  assistant_requests: { one: "request", many: "requests" },
};

/** Unit word for a hard limit, for "Starter includes 2 Brand Workspaces" copy. */
export const LIMIT_UNIT: Record<LimitKey, { one: string; many: string }> = {
  workspaces: { one: "Brand Workspace", many: "Brand Workspaces" },
  competitors: { one: "competitor", many: "competitors" },
  team_members: { one: "team member", many: "team members" },
  analytics_history_days: { one: "day of analytics history", many: "days of analytics history" },
  studio_clips_per_project: { one: "clip per project", many: "clips per project" },
  studio_footage_minutes: { one: "minute of footage per project", many: "minutes of footage per project" },
  studio_upload_mb: { one: "MB per project", many: "MB per project" },
  studio_storage_gb: { one: "GB of clip storage", many: "GB of clip storage" },
  assistant_requests_per_minute: { one: "request per minute", many: "requests per minute" },
  assistant_posts_per_hour: { one: "post per hour", many: "posts per hour" },
  stream_channels: { one: "live stream at once", many: "live streams at once" },
  stream_hours_month: { one: "hour of live stream watching a month", many: "hours of live stream watching a month" },
};

export type PlanConfig = {
  id: PlanId;
  name: string;
  /**
   * USD per month a new member pays on a monthly plan right now (0 for Free): the standard price
   * since the 50% launch offer ended on December 31, 2026 (lib/launch.ts priceNow, read at the moment it is
   * used). The first-visit offer is a coupon on top (lib/visitOffer.ts), not a price. Subscribers keep the Stripe price they joined on; it never changes.
   */
  readonly priceMonthly: number;
  /**
   * The most this plan's AI may cost SOCIA in a calendar month (Claude, transcription, music), in USD.
   * Past it, AI features pause until the 1st (lib/aiSpend.ts). A safety net since AI runs on credits
   * (2026-11-15): it sits about 25% above what the plan's monthly credits cost SOCIA, so the background
   * work SOCIA does on its own (research, recommendations, alerts) never pauses someone who still has credits.
   */
  aiSpendCapUsd: number;
  /** The one-line story: what this plan is for. */
  tagline: string;
  /** "Best for" line. */
  audience: string;
  limits: Record<LimitKey, number>;
  /** Per period (see METER_PERIOD). Never "unlimited": AI has a real marginal cost. */
  meters: Record<MeterKey, number>;
  features: Record<FeatureKey, boolean>;
  /** Button label once a checkout exists. Until then paid plans say "Contact us". */
  cta: string;
  popular?: boolean;
};

/**
 * The cheapest plan that includes each feature. The ONE place a feature is
 * assigned to a tier: every plan ranked at or above it includes it.
 */
export const FEATURE_MIN_PLAN: Record<FeatureKey, PlanId> = {
  // Free
  scheduling: "free",
  breakout_alerts: "free",
  monthly_summary: "free",
  build_from_clips: "free",
  ai_assistants: "free",
  // Free gets one plan a month (plus one at onboarding, not counted); the
  // automatic Sunday plan is for paid plans (lib/weeklyPlanJob.ts).
  content_plan: "free",
  // Starter
  posting_time_analysis: "starter",
  growth_analysis: "starter",
  period_comparison: "starter",
  deeper_insights: "starter",
  niche_intelligence: "starter",
  weekly_trend_roundup: "starter",
  performance_change_alerts: "starter",
  weekly_summary: "starter",
  team: "starter",
  ai_assistant_publishing: "starter",
  // Who comments on your posts, with tags and notes, plus a sign-up page for emails (lib/contacts).
  contacts: "starter",
  // Starter gets a taste of SOCIA making videos (a few a month, see meters);
  // Growth and Pro get more.
  auto_build: "starter",
  // Growth
  cross_platform_analytics: "growth",
  comment_replies: "growth",
  daily_recommendations: "growth",
  repurposing: "growth",
  custom_date_ranges: "growth",
  platform_reports: "growth",
  report_exports: "growth",
  trend_alerts: "growth",
  opportunity_alerts: "growth",
  competitor_alerts: "growth",
  cross_platform_alerts: "growth",
  priority_support: "growth",
  // Pro
  cross_brand_analytics: "pro",
  client_reports: "pro",
  approval_workflow: "pro",
  dedicated_onboarding: "pro",
  developer_api: "pro",
  ai_clipper: "starter",
  ai_studio: "pro",
  stream_clipper: "starter",
  stream_clip_video: "growth",
  // Noah's brief, 2026-12-12: Growth, Pro and Scale.
  autopilot: "growth",
};

/** True when `plan` is at or above the feature's minimum plan. */
export function planIncludes(plan: PlanId, key: FeatureKey): boolean {
  return PLAN_RANK[plan] >= PLAN_RANK[FEATURE_MIN_PLAN[key]];
}

/** Every feature a plan includes: its own tier's and every tier below it. */
const featuresOf = (plan: PlanId): Record<FeatureKey, boolean> => {
  const out = {} as Record<FeatureKey, boolean>;
  for (const k of Object.keys(FEATURE_MIN_PLAN) as FeatureKey[]) out[k] = planIncludes(plan, k);
  return out;
};

// Build from Clips, per project: clips, minutes of footage and upload size
// grow with the plan (Noah, 2026-11-02). Tune here or in plan_config_overrides.
/** Live streams per plan (Noah, 2026-11-16): channels at once and watching hours a month. */
const STREAM_LIMITS = {
  free: { stream_channels: 0, stream_hours_month: 0 },
  starter: { stream_channels: 1, stream_hours_month: 10 },
  growth: { stream_channels: 2, stream_hours_month: 40 },
  pro: { stream_channels: 4, stream_hours_month: 120 },
  scale: { stream_channels: 4, stream_hours_month: 400 },
} as const;

const STUDIO_LIMITS = {
  free: { studio_clips_per_project: 10, studio_footage_minutes: 5, studio_upload_mb: 250 },
  starter: { studio_clips_per_project: 20, studio_footage_minutes: 10, studio_upload_mb: 500 },
  growth: { studio_clips_per_project: 40, studio_footage_minutes: 20, studio_upload_mb: 1000 },
  pro: { studio_clips_per_project: 60, studio_footage_minutes: 30, studio_upload_mb: 2000 },
  scale: { studio_clips_per_project: 60, studio_footage_minutes: 30, studio_upload_mb: 2000 },
} as const;

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    aiSpendCapUsd: 3,
    tagline: "Understand one brand.",
    audience: "People trying SOCIA and managing one brand.",
    limits: { workspaces: 1, competitors: 2, team_members: 1, analytics_history_days: 30, ...STUDIO_LIMITS.free, studio_storage_gb: 5, assistant_requests_per_minute: 10, assistant_posts_per_hour: 0, ...STREAM_LIMITS.free },
    meters: { ask_socia: 10, content_studio: 5, content_generation: 6, account_audit: 1, content_plan: 1, content_ideas: 2, content_build: 3, video_builds: 0, animated_videos: 0, music_tracks: 0, voiceovers: 0, assistant_requests: 100 },
    features: featuresOf("free"),
    cta: "Get started free",
  },
  starter: {
    id: "starter",
    name: "Starter",
    get priceMonthly() { return priceNow("starter"); },
    aiSpendCapUsd: 15,
    tagline: "Run up to two brands with SOCIA.",
    audience: "Creators and small businesses managing one or two brands.",
    limits: { workspaces: 2, competitors: 5, team_members: 2, analytics_history_days: 90, ...STUDIO_LIMITS.starter, studio_storage_gb: 10, assistant_requests_per_minute: 20, assistant_posts_per_hour: 5, ...STREAM_LIMITS.starter },
    meters: { ask_socia: 50, content_studio: 30, content_generation: 120, account_audit: 4, content_plan: 4, content_ideas: 5, content_build: 10, video_builds: 5, animated_videos: 30, music_tracks: 10, voiceovers: 10, assistant_requests: 1000 },
    features: featuresOf("starter"),
    cta: "Start Starter",
  },
  growth: {
    id: "growth",
    name: "Growth",
    get priceMonthly() { return priceNow("growth"); },
    aiSpendCapUsd: 28,
    tagline: "Grow multiple brands across every platform.",
    audience: "Growing creators and businesses managing multiple brands and social platforms.",
    limits: { workspaces: 5, competitors: 15, team_members: 5, analytics_history_days: 365, ...STUDIO_LIMITS.growth, studio_storage_gb: 25, assistant_requests_per_minute: 30, assistant_posts_per_hour: 10, ...STREAM_LIMITS.growth },
    meters: { ask_socia: 200, content_studio: 60, content_generation: 150, account_audit: 12, content_plan: 12, content_ideas: 10, content_build: 20, video_builds: 30, animated_videos: 60, music_tracks: 12, voiceovers: 30, assistant_requests: 5000 },
    features: featuresOf("growth"),
    cta: "Start Growth",
    popular: true,
  },
  pro: {
    id: "pro",
    name: "Pro",
    get priceMonthly() { return priceNow("pro"); },
    aiSpendCapUsd: 42,
    tagline: "Manage brands, clients, and teams at scale.",
    audience: "Agencies, teams, multi-location businesses, and people managing many brands or clients.",
    limits: { workspaces: 15, competitors: 30, team_members: 10, analytics_history_days: HISTORY_ALL_RETAINED, ...STUDIO_LIMITS.pro, studio_storage_gb: 50, assistant_requests_per_minute: 60, assistant_posts_per_hour: 20, ...STREAM_LIMITS.pro },
    // Prices first set 2026-11-02; since 2026-12-20 they come from lib/launch.ts. AI allowances
    // were trimmed so a customer who uses all of them roughly breaks even
    // (from estimated per-use AI costs; lib/aiUsage.ts records the real ones); Pro's extra
    // value is brands, seats and team features. Tune in plan_config_overrides.
    meters: { ask_socia: 300, content_studio: 60, content_generation: 160, account_audit: 30, content_plan: 40, content_ideas: 25, content_build: 25, video_builds: 100, animated_videos: 120, music_tracks: 15, voiceovers: 60, assistant_requests: 20000 },
    features: featuresOf("pro"),
    cta: "Start Pro",
  },
  scale: {
    id: "scale",
    name: "Scale",
    get priceMonthly() { return priceNow("scale"); },
    // Scale's AI budget is Pro's; the Clipper and AI Studio are paid for in
    // credits on top (lib/credits/config.ts), priced from what they cost SOCIA.
    aiSpendCapUsd: 42,
    tagline: "Clip, generate and publish at scale.",
    audience: "Teams and agencies that turn long videos into clips and make AI videos and images every week.",
    limits: { workspaces: 15, competitors: 30, team_members: 10, analytics_history_days: HISTORY_ALL_RETAINED, ...STUDIO_LIMITS.scale, studio_storage_gb: 100, assistant_requests_per_minute: 60, assistant_posts_per_hour: 20, ...STREAM_LIMITS.scale },
    meters: { ask_socia: 300, content_studio: 60, content_generation: 160, account_audit: 30, content_plan: 40, content_ideas: 25, content_build: 25, video_builds: 100, animated_videos: 120, music_tracks: 15, voiceovers: 60, assistant_requests: 20000 },
    features: featuresOf("scale"),
    cta: "Start Scale",
  },
};

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === "string" && (PLAN_ORDER as string[]).includes(v);
}

/** Unknown or missing values resolve to Free: features gate closed until the database says otherwise. */
export function normalizePlan(v: unknown): PlanId {
  const t = typeof v === "string" ? v.trim().toLowerCase() : v;
  return isPlanId(t) ? t : "free";
}

export function planRank(p: PlanId): number {
  return PLAN_RANK[p];
}

export function isAtLeast(p: PlanId, min: PlanId): boolean {
  return planRank(p) >= planRank(min);
}

/** The cheapest plan that includes a feature. */
export function minPlanWithFeature(key: FeatureKey): PlanId {
  return FEATURE_MIN_PLAN[key];
}

/** The cheapest plan whose limit for `key` is at least `n`, or null when none reaches it (custom pricing). */
export function minPlanWithLimit(key: LimitKey, n: number): PlanId | null {
  for (const id of SALE_ORDER) if (PLANS[id].limits[key] >= n) return id;
  return null;
}

/** The cheapest plan whose meter allows more than `n` uses per period. */
export function minPlanWithMeter(key: MeterKey, n: number): PlanId | null {
  for (const id of SALE_ORDER) if (PLANS[id].meters[key] > n) return id;
  return null;
}

/** The plan one step up that is on sale, or null on the top plan (where the answer is custom pricing). */
export function nextPlan(p: PlanId): PlanId | null {
  return SALE_ORDER.find((id) => planRank(id) > planRank(p)) ?? null;
}

export function formatPrice(p: PlanConfig): string {
  return p.priceMonthly === 0 ? "$0" : `$${p.priceMonthly}`;
}

/** How a subscription is billed: monthly, or yearly (lib/yearly.ts). */
export type BillingInterval = "month" | "year";

/** "30 days", "90 days", "1 year" or "All retained history" from the history limit. */
export function formatHistory(days: number): string {
  if (isAllHistory(days)) return "All retained history";
  if (days >= 365) return days === 365 ? "1 year" : `${Math.round(days / 365)} years`;
  return `${days} days`;
}

/** Where every "upgrade" moment sends people. One place to change when checkout lands. */
export const PRICING_PATH = "/pricing";

export function pricingHref(plan?: PlanId | null): string {
  return plan ? `${PRICING_PATH}?plan=${plan}` : PRICING_PATH;
}

/**
 * Where "Need more? Contact us" and paid-plan CTAs go while checkout is not
 * wired. The only address SOCIA publishes today (privacy, terms); override
 * with NEXT_PUBLIC_SUPPORT_EMAIL once a support mailbox exists.
 */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "socia.app2026@gmail.com";

export function contactHref(subject: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

/**
 * Whether people can buy a plan. Needs Stripe configured AND the switch
 * STRIPE_CHECKOUT_ENABLED=true, so keys can sit in the environment while the
 * setup is finished. Off, every paid CTA honestly says "Contact us" and the
 * checkout route refuses. The webhook does not depend on this: subscriptions
 * that already exist keep syncing.
 */
export function checkoutAvailable(): boolean {
  return (
    process.env.STRIPE_CHECKOUT_ENABLED?.trim().toLowerCase() === "true" &&
    Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET)
  );
}
