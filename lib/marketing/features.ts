// The public features registry: one list that the Features menu, the /features
// directory and every /features/<slug> page read from, so a feature's name,
// status and plan never disagree between them.
//
// Rules (Noah, 2026-12-12, and docs/design/anti-slop-standard.md):
// - Which plan includes a feature comes from lib/plans.ts (FEATURE_MIN_PLAN via
//   `gate`), never a hand-written plan name.
// - `status` is the marketing truth: "available" only for what customers can
//   use today; "beta" for features that work but are still being verified
//   (Autopilot, Guided creation, AI animations); "coming_soon" for features
//   that are switched off or not built (Editing DNA, the developer API).
// - No numbers that weren't measured, no customer names, no testimonials.
// - Client-safe: no server imports.

import { FEATURE_MIN_PLAN, FEATURE_STATUS, PLANS, PLAN_ORDER, type FeatureKey, type PlanId } from "@/lib/plans";

export type FeatureStatus = "available" | "beta" | "coming_soon";

export type CategoryId = "strategy" | "research" | "video" | "creation" | "publishing" | "analytics" | "automation" | "business";

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: "strategy", name: "Strategy & Planning" },
  { id: "research", name: "Research & Discovery" },
  { id: "video", name: "Video Editing" },
  { id: "creation", name: "Content Creation" },
  { id: "publishing", name: "Scheduling & Publishing" },
  { id: "analytics", name: "Analytics & Growth" },
  { id: "automation", name: "Automation" },
  { id: "business", name: "Business Management" },
];

export type IconName =
  | "compass" | "calendar-range" | "users" | "trending-up" | "clipboard-check" | "message-question"
  | "clapperboard" | "list-checks" | "scan-search" | "shapes" | "captions" | "fingerprint" | "layers" | "scissors"
  | "calendar-clock" | "calendar-days" | "inbox" | "chart-column" | "target" | "folder-open"
  | "check-check" | "contact" | "file-text" | "plug" | "radio" | "bell" | "clock" | "sun" | "building" | "code";

export type FeaturePage = {
  /** The page's h1: what the customer gets, in their words. */
  headline: string;
  /** Two or three sentences under the headline. */
  intro: string;
  benefits: { title: string; text: string }[];
  /** How it works, in order. */
  steps: string[];
  useCases: { who: string; text: string }[];
  faqs: { q: string; a: string }[];
  /** Search title and description (under 60 and 160 characters). */
  seoTitle: string;
  seoDescription: string;
};

export type MarketingFeature = {
  slug: string;
  name: string;
  icon: IconName;
  categories: CategoryId[];
  /** The card's one line: what it does for the customer. */
  summary: string;
  status: FeatureStatus;
  /** The plan key that decides the cheapest plan. Absent: every plan, or (for coming soon) not decided. */
  gate?: FeatureKey;
  /** A plan note the gate can't express (usage limits, credits). */
  planNote?: string;
  /** Key of an example window from the homepage's feature explorer (components/home/FeatureExplorer.tsx). */
  preview?: string;
  /** Related features, by slug. */
  related: string[];
  /** The full landing page, for the priority features. Others get the short page. */
  page?: FeaturePage;
  /** The short page's three points, for features without a full page. */
  points?: string[];
};

export const FEATURES: MarketingFeature[] = [
  /* ---------------------------------------------------------------- Strategy & Intelligence */
  {
    slug: "social-media-strategy",
    name: "AI Social Media Strategy",
    icon: "compass",
    categories: ["strategy"],
    summary: "A plain-language plan for what to post more of, what to stop and why, from your own posts and your niche.",
    status: "available",
    related: ["weekly-content-planner", "account-audits", "competitor-intelligence"],
    points: [
      "SOCIA reads your recent posts and the accounts in your niche before it suggests anything.",
      "You get a short strategy: the formats and topics to lean on, what to drop, and the reason for each.",
      "Your weekly plan follows the strategy, so you don't start from a blank page every week.",
    ],
  },
  {
    slug: "weekly-content-planner",
    name: "Weekly Content Planner",
    icon: "calendar-range",
    categories: ["strategy", "creation"],
    summary: "Know what to post each day of the week, with hooks, a script and a shot list for every post.",
    status: "available",
    gate: "content_plan",
    planNote: "Free includes one plan a month. Paid plans get a new plan every week.",
    preview: "plan",
    related: ["guided-creation", "trend-discovery", "content-calendar"],
    page: {
      headline: "Know exactly what to post this week",
      intro:
        "SOCIA builds your week of posts from what has worked on your own account and what is working in your niche. Every post comes with a hook, a short script and a shot list, so you can pick up your phone and film.",
      benefits: [
        { title: "No more blank-page Mondays", text: "Your week is planned before you sit down, with a reason for every post." },
        { title: "Ideas that fit your business", text: "Plans use your own results and accounts like yours, not generic trend lists." },
        { title: "Ready to film", text: "Hooks, a script and a shot list for the space you actually film in." },
        { title: "Straight to the calendar", text: "Accept a post and schedule it in a couple of clicks." },
      ],
      steps: [
        "Connect your Instagram, Facebook, YouTube or TikTok account.",
        "SOCIA reads your recent posts and the accounts in your niche.",
        "Your week arrives as one idea per day. Accept it, edit it or ask for another.",
        "Film the posts you accepted and schedule them from the calendar.",
      ],
      useCases: [
        { who: "Restaurants and cafes", text: "A week of dishes, behind-the-scenes and offers, planned around what your followers respond to." },
        { who: "Creators", text: "Series ideas that build on your best posts instead of starting over each week." },
        { who: "Service businesses", text: "Tips, before-and-afters and questions your customers ask, turned into short videos." },
      ],
      faqs: [
        { q: "How does SOCIA decide what goes in my plan?", a: "It looks at how your recent posts performed and at what is getting attention from accounts in your niche. Each idea says why it was chosen." },
        { q: "Can I change the plan?", a: "Yes. You can edit any post, ask for a different idea, or remove days you won't post." },
        { q: "What if my account is new?", a: "SOCIA leans more on your niche and on proven formats until your own posts give it enough to learn from, and it tells you when that is the case." },
        { q: "How often do I get a new plan?", a: "Free includes one plan a month. Paid plans get a new plan every week." },
      ],
      seoTitle: "Weekly Content Planner for Social Media | SOCIA",
      seoDescription: "Plan a week of social media posts in minutes. SOCIA suggests what to post each day, with hooks, scripts and shot lists based on your own results.",
    },
  },
  {
    slug: "competitor-intelligence",
    name: "Competitor Intelligence",
    icon: "users",
    categories: ["research"],
    summary: "See what accounts like yours are posting, how often, and which of their posts stand out.",
    status: "available",
    planNote: "Free follows 2 competitors per brand; paid plans follow more.",
    preview: "competitors",
    related: ["trend-discovery", "social-media-strategy", "analytics-reporting"],
    page: {
      headline: "See what is working for accounts like yours",
      intro:
        "Follow the competitors and peers that matter to you. SOCIA shows what they post, how often, and which posts did better than their usual, so you can learn from them without scrolling for hours.",
      benefits: [
        { title: "Save hours of scrolling", text: "Their recent posts and standouts in one place, refreshed for you." },
        { title: "Spot what stands out", text: "Posts that beat an account's own usual results are marked, with the comparison shown." },
        { title: "Turn it into your plan", text: "Use a competitor's idea as the starting point for your own post." },
        { title: "Honest numbers", text: "Only what the platforms make public about other accounts. Nothing private is guessed." },
      ],
      steps: [
        "Add the accounts you want to follow, or pick from accounts SOCIA suggests in your niche.",
        "SOCIA reads their public posts and keeps them up to date.",
        "See their posting rhythm, formats and the posts that did better than usual.",
        "Send an idea you like to your weekly plan.",
      ],
      useCases: [
        { who: "Local businesses", text: "Keep an eye on the other spots in town and what their customers respond to." },
        { who: "Creators", text: "Learn from bigger accounts in your niche without copying them." },
        { who: "Agencies", text: "Show clients how they compare with the accounts they care about." },
      ],
      faqs: [
        { q: "What can SOCIA see about competitors?", a: "Only what Instagram and the other platforms share publicly about other accounts, such as their posts and public engagement. Private numbers like their reach are never shown, because they aren't available." },
        { q: "How many competitors can I follow?", a: "Free follows 2 per brand, Starter 5, Growth 15, and Pro and Scale 30." },
        { q: "Will competitors know I follow them?", a: "No. SOCIA reads public posts; nothing is sent to the accounts you follow." },
      ],
      seoTitle: "Competitor Analysis for Social Media | SOCIA",
      seoDescription: "Follow competitors on Instagram and other platforms, see what they post and which posts stand out, and turn the best ideas into your own content plan.",
    },
  },
  {
    slug: "trend-discovery",
    name: "Trend Discovery",
    icon: "trending-up",
    categories: ["research"],
    summary: "Catch what is starting to take off in your niche while there is still time to join in.",
    status: "available",
    gate: "niche_intelligence",
    preview: "trending",
    related: ["competitor-intelligence", "weekly-content-planner", "guided-creation"],
    page: {
      headline: "Catch trends in your niche before they peak",
      intro:
        "SOCIA watches the accounts in your niche and shows the posts and formats that are picking up speed, with a note on how you could make your own version.",
      benefits: [
        { title: "Trends that fit you", text: "From accounts in your niche, not a global list of dances and memes." },
        { title: "Early, not late", text: "Posts are compared with each account's usual results, so rising ones show up sooner." },
        { title: "An idea, not just a link", text: "Each trend comes with a way to adapt it to your business." },
        { title: "Into your plan in one click", text: "Add a trend to this week's plan and film it." },
      ],
      steps: [
        "Tell SOCIA your niche, or let it read it from your account.",
        "SOCIA reads accounts in your niche and tracks how their new posts perform.",
        "Rising posts appear in Discover with the reason they were picked.",
        "Adapt one to your business and add it to your plan.",
      ],
      useCases: [
        { who: "Food and drink", text: "See which recipe, review or kitchen formats are rising this week." },
        { who: "Fitness and coaching", text: "Spot new workout and advice formats while they are still fresh." },
        { who: "Shops and brands", text: "Find product video styles your customers are starting to engage with." },
      ],
      faqs: [
        { q: "Where do the trends come from?", a: "From public posts by accounts in your niche that SOCIA reads. It compares each post with that account's usual results." },
        { q: "Does SOCIA list trending songs?", a: "No. The platforms don't share trending audio with apps like SOCIA, so it doesn't claim to." },
        { q: "Which plan includes it?", a: "Trend discovery is included from the Starter plan." },
      ],
      seoTitle: "Social Media Trend Discovery for Your Niche | SOCIA",
      seoDescription: "Find rising posts and formats in your niche early, with ideas for making your own version. Trend discovery for creators and businesses on Instagram and more.",
    },
  },
  {
    slug: "account-audits",
    name: "Account Audits",
    icon: "clipboard-check",
    categories: ["research", "strategy"],
    summary: "A clear read on your account: what is working, what isn't, and the first things to change.",
    status: "available",
    related: ["social-media-strategy", "analytics-reporting", "weekly-content-planner"],
    points: [
      "Connect an account and SOCIA reads its recent posts, formats and results.",
      "See what has worked, what hasn't, and what is missing compared with your niche.",
      "Get the first changes to make, in plain words, on the Free plan.",
    ],
  },
  {
    slug: "ask-socia",
    name: "Ask SOCIA",
    icon: "message-question",
    categories: ["strategy", "automation"],
    summary: "Ask about your account in plain words and get answers from your own data, or have SOCIA move a post for you.",
    status: "available",
    planNote: "Every plan includes Ask SOCIA; the number of questions a month depends on the plan.",
    related: ["weekly-content-planner", "analytics-reporting", "content-calendar"],
    page: {
      headline: "Ask anything about your social media",
      intro:
        "Ask SOCIA questions the way you would ask a colleague: why last week was quieter, what to post on Friday, or to move Thursday's post to the weekend. Answers come from your own accounts and say what they are based on.",
      benefits: [
        { title: "Answers from your data", text: "Replies use your connected accounts and say which numbers they used." },
        { title: "Get things done", text: "Ask SOCIA to schedule or move posts. You confirm before anything changes." },
        { title: "Research on request", text: "Ask about your niche or a competitor and get a short, sourced summary." },
        { title: "Always there", text: "Open it from any page in SOCIA without losing your place." },
      ],
      steps: [
        "Open Ask SOCIA from the corner of any page.",
        "Type a question or a request in your own words.",
        "Read the answer and what it is based on.",
        "Confirm any change, like moving a post, before SOCIA makes it.",
      ],
      useCases: [
        { who: "Busy owners", text: "Get a quick read on how the week went without opening the analytics." },
        { who: "Creators", text: "Ask for hook ideas for tomorrow's video, based on your best posts." },
        { who: "Teams", text: "Move or reschedule posts by asking, then confirm." },
      ],
      faqs: [
        { q: "Does Ask SOCIA make changes on its own?", a: "No. When you ask it to schedule or move a post it shows you the change first, and nothing happens until you confirm." },
        { q: "What does it know about my account?", a: "What SOCIA has read from your connected accounts. When it doesn't have the data to answer, it says so." },
        { q: "Is it included in every plan?", a: "Yes. Every plan includes Ask SOCIA; how many questions you can ask each month depends on the plan." },
      ],
      seoTitle: "Ask SOCIA: Your Social Media Questions Answered | SOCIA",
      seoDescription: "Ask questions about your social media in plain words and get answers from your own accounts. Schedule and move posts by asking, with your confirmation.",
    },
  },
  {
    slug: "daily-recommendations",
    name: "Daily Recommendations",
    icon: "sun",
    categories: ["strategy"],
    summary: "One clear thing to do today, based on your plan and your latest results.",
    status: "available",
    gate: "daily_recommendations",
    preview: "today",
    related: ["weekly-content-planner", "best-posting-times", "analytics-reporting"],
    points: [
      "Open your dashboard and see today's most useful step first.",
      "Recommendations follow your weekly plan and your time zone.",
      "Each one says why it matters today.",
    ],
  },

  /* ---------------------------------------------------------------- Content Creation */
  {
    slug: "ai-video-editor",
    name: "AI Video Editor",
    icon: "clapperboard",
    categories: ["video", "creation"],
    summary: "Upload your clips and get a first cut with captions, music and pacing you can change.",
    status: "available",
    gate: "build_from_clips",
    planNote: "Every plan can edit. SOCIA cutting the first draft for you starts on Starter, with more videos a month on higher plans.",
    preview: "editor",
    related: ["guided-creation", "ai-captions-and-hooks", "video-rater"],
    page: {
      headline: "Professional short videos from the clips on your phone",
      intro:
        "Upload the clips you filmed. SOCIA watches them, picks the best takes, cuts the pauses and adds captions and music. You get an editable first cut in a familiar timeline, not a finished video you can't change.",
      benefits: [
        { title: "Hours of editing saved", text: "The first cut is made for you: best takes, trimmed pauses and captions on the words you said." },
        { title: "No editor to hire", text: "Get the look of an edited Reel without paying an agency or learning complex software." },
        { title: "You stay in control", text: "Every cut, caption and song can be changed before you post." },
        { title: "Made for short video", text: "Vertical by default, sized for Reels, TikTok and Shorts." },
      ],
      steps: [
        "Upload your clips, or pick them from your SOCIA library.",
        "SOCIA watches every clip, including what is said and what is shown.",
        "Get a first cut with captions and music, or start editing yourself.",
        "Adjust anything you like, then schedule or download it.",
      ],
      useCases: [
        { who: "Restaurants", text: "Turn quick kitchen and plating clips into a clean Reel." },
        { who: "Talking-head creators", text: "Keep the best take of every sentence and drop the restarts." },
        { who: "Product businesses", text: "Cut unboxing and demo clips into short, captioned videos." },
      ],
      faqs: [
        { q: "Do I need editing experience?", a: "No. SOCIA makes the first cut, and the editor uses simple controls for trimming, captions and music." },
        { q: "Can I edit the video SOCIA makes?", a: "Yes. Every cut, caption, transition and song stays editable." },
        { q: "Which plans include it?", a: "Every plan can use the editor. SOCIA making the first cut for you starts on Starter, with more videos each month on higher plans." },
        { q: "Can I post straight from the editor?", a: "Yes. Schedule the finished video to your connected accounts, or download it." },
      ],
      seoTitle: "AI Video Editor for Reels, TikTok and Shorts | SOCIA",
      seoDescription: "Turn phone clips into edited short videos. SOCIA picks the best takes, trims pauses and adds captions and music, with every cut left editable.",
    },
  },
  {
    slug: "guided-creation",
    name: "Guided Creation",
    icon: "list-checks",
    categories: ["creation", "video"],
    summary: "Step-by-step help from idea to finished video: what to film, how to film it, and the edit.",
    status: "beta",
    related: ["weekly-content-planner", "ai-video-editor", "trend-discovery"],
    page: {
      headline: "Go from an idea to a finished video, one step at a time",
      intro:
        "Guided creation walks you through making a video: choosing the idea, a shot list for the place you film in, filming the shots, and the edit. It is for people who know they should post video but don't know where to start.",
      benefits: [
        { title: "Know what to film", text: "A short storyboard tells you each shot to take and roughly how long." },
        { title: "Built around your space", text: "Directions fit where you actually film, not a studio you don't have." },
        { title: "Edit included", text: "Your filmed shots go straight into the editor for a first cut." },
        { title: "Start from a video you like", text: "Pick a Reel from Discover and get a plan for making your own version." },
      ],
      steps: [
        "Pick an idea from your plan, or start from a video you like.",
        "Read the storyboard: the shots, their order and what each should show.",
        "Film the shots on your phone and upload them.",
        "SOCIA puts them together in the editor for you to finish.",
      ],
      useCases: [
        { who: "First-time video makers", text: "A clear list of shots instead of a blank camera." },
        { who: "Small teams", text: "One person plans, another films, both see the same steps." },
        { who: "Busy owners", text: "Film everything in one short session with the list in hand." },
      ],
      faqs: [
        { q: "Is guided creation finished?", a: "It is in beta. It has been tested on a real account, and we are still improving it based on how people use it." },
        { q: "Do I need special equipment?", a: "No. The directions are written for a phone." },
        { q: "Can I skip steps?", a: "Yes. You can mark a shot as done outside SOCIA, or go straight to the editor." },
      ],
      seoTitle: "Guided Video Creation for Small Businesses | SOCIA",
      seoDescription: "Make social media videos step by step: an idea, a shot list for your space, filming and the edit. Guided creation for creators and small businesses.",
    },
  },
  {
    slug: "video-rater",
    name: "Video Rater",
    icon: "scan-search",
    categories: ["video", "analytics"],
    summary: "Check a video before you post it: the hook, the pacing and what to fix first.",
    status: "available",
    preview: "rater",
    related: ["ai-video-editor", "ai-captions-and-hooks", "performance-learning"],
    points: [
      "Upload a finished video and SOCIA watches it the way a viewer would.",
      "See how the opening, pacing and captions hold up, with the reason for each note.",
      "Fix the biggest issue first. Predictions stay marked low confidence until your own results back them up.",
    ],
  },
  {
    slug: "ai-animations",
    name: "AI Animations",
    icon: "shapes",
    categories: ["creation"],
    summary: "Animated explainer videos built from a short story about your business, with no filming needed.",
    status: "beta",
    related: ["ai-video-editor", "weekly-content-planner", "ai-captions-and-hooks"],
    points: [
      "Describe what you want to explain, or pick an animated idea from your plan.",
      "SOCIA writes a storyboard for your account and builds the animation.",
      "Change the words and timing before you post. This feature is in beta.",
    ],
  },
  {
    slug: "ai-captions-and-hooks",
    name: "AI Captions & Hooks",
    icon: "captions",
    categories: ["creation"],
    summary: "Opening lines and captions written for your post, checked against what you actually said and showed.",
    status: "available",
    preview: "ideas",
    related: ["weekly-content-planner", "ai-video-editor", "social-media-scheduling"],
    points: [
      "Get several hooks for each planned post and pick the one that sounds like you.",
      "Captions are written from what is in your video, and claims are checked before you see them.",
      "Hashtags stay within Instagram's limit.",
    ],
  },
  {
    slug: "editing-dna",
    name: "Editing DNA",
    icon: "fingerprint",
    categories: ["video"],
    summary: "SOCIA learns your editing style from your own videos and applies it to new ones.",
    status: "coming_soon",
    related: ["ai-video-editor", "video-rater", "performance-learning"],
    points: [
      "SOCIA will study the videos you have already posted: their look, pacing and captions.",
      "New edits will follow your style, with you choosing what to keep.",
      "Not available yet. We will announce it when it is ready.",
    ],
  },
  {
    slug: "socia-autopilot",
    name: "SOCIA Autopilot",
    icon: "layers",
    categories: ["automation", "creation"],
    summary: "Upload footage as you go and SOCIA turns it into video ideas and drafts for you to approve.",
    status: "beta",
    gate: "autopilot",
    related: ["ai-video-editor", "content-library", "weekly-content-planner"],
    points: [
      "Add footage whenever you film something, without planning a video first.",
      "SOCIA sorts it and suggests videos it could make from what you uploaded.",
      "Drafts wait for your approval and nothing is posted without you. In beta: not yet run on real customer footage.",
    ],
  },
  {
    slug: "ai-clipper",
    name: "AI Clipper",
    icon: "scissors",
    categories: ["video"],
    summary: "Turn a long video into short, captioned clips ready for Reels, TikTok and Shorts.",
    status: "available",
    gate: "ai_clipper",
    planNote: "Uses AI credits from your plan's monthly allowance.",
    preview: "clipper",
    related: ["ai-video-editor", "live-stream-clips", "social-media-scheduling"],
    points: [
      "Upload a podcast, interview or long video.",
      "SOCIA finds the moments worth sharing and cuts them vertical with captions.",
      "Review each clip, adjust it, then schedule it.",
    ],
  },
  {
    slug: "live-stream-clips",
    name: "Live Stream Clips",
    icon: "radio",
    categories: ["video", "automation"],
    summary: "SOCIA watches your Twitch chat and clips the moments your audience reacts to most.",
    status: "beta",
    gate: "stream_clipper",
    related: ["ai-clipper", "ai-video-editor", "social-media-scheduling"],
    points: [
      "Connect your Twitch channel.",
      "When chat spikes during a stream, SOCIA marks the moment as a clip.",
      "Saving clips as videos starts on Growth. In beta: not yet tested on a real live stream.",
    ],
  },

  /* ---------------------------------------------------------------- Management & Growth */
  {
    slug: "social-media-scheduling",
    name: "Social Media Scheduling",
    icon: "calendar-clock",
    categories: ["publishing"],
    summary: "Schedule posts to Instagram, Facebook, YouTube and TikTok from one place.",
    status: "available",
    gate: "scheduling",
    preview: "publish",
    related: ["content-calendar", "best-posting-times", "approval-workflows"],
    page: {
      headline: "Schedule every post from one place",
      intro:
        "Write a post once, choose where it goes and when, and SOCIA publishes it to Instagram, Facebook and YouTube at that time. TikTok posts are sent to your TikTok inbox to finish in the app.",
      benefits: [
        { title: "One place for every account", text: "Instagram, Facebook, YouTube and TikTok side by side." },
        { title: "Post at the right time", text: "Schedule for the times your own audience is most active." },
        { title: "Platform settings handled", text: "Each platform's options, like Reels covers and YouTube titles, in the same form." },
        { title: "Clear status", text: "See which posts are scheduled, published or need your attention." },
      ],
      steps: [
        "Connect your accounts.",
        "Create a post, add your video or images and write the caption.",
        "Pick the accounts and the time.",
        "SOCIA publishes it and shows you when it is live, or what to fix if a platform refuses it.",
      ],
      useCases: [
        { who: "Owners", text: "Batch a week of posts on Sunday and stop posting by hand." },
        { who: "Creators", text: "Send one video to Reels, Shorts and TikTok without uploading three times." },
        { who: "Teams", text: "Plan together and keep every scheduled post in one calendar." },
      ],
      faqs: [
        { q: "Which platforms can I schedule to?", a: "Instagram, Facebook and YouTube publish automatically. TikTok posts are sent to your TikTok inbox, where you finish and post them in the TikTok app." },
        { q: "Is scheduling on the Free plan?", a: "Yes. Scheduling and publishing are included on every plan." },
        { q: "What happens if a post fails?", a: "SOCIA marks it as failed, says what the platform reported, and keeps the post so you can fix it and try again." },
      ],
      seoTitle: "Social Media Scheduler for Instagram, Facebook, YouTube | SOCIA",
      seoDescription: "Schedule and publish posts to Instagram, Facebook, YouTube and TikTok from one calendar. Included on every SOCIA plan, including Free.",
    },
  },
  {
    slug: "content-calendar",
    name: "Content Calendar",
    icon: "calendar-days",
    categories: ["publishing", "strategy"],
    summary: "Your planned, scheduled and published posts on one calendar, across every account.",
    status: "available",
    gate: "scheduling",
    preview: "publish",
    related: ["social-media-scheduling", "weekly-content-planner", "approval-workflows"],
    points: [
      "See the week or month at a glance, across every connected account.",
      "Add several posts at once and let SOCIA spread them across the week.",
      "Planned ideas, drafts and scheduled posts each look different, so nothing slips.",
    ],
  },
  {
    slug: "social-media-inbox",
    name: "Social Media Inbox",
    icon: "inbox",
    categories: ["business", "automation"],
    summary: "Comments from your posts in one place, with suggested replies you approve before they are sent.",
    status: "available",
    gate: "comment_replies",
    preview: "inbox",
    related: ["contacts", "analytics-reporting", "team-members"],
    points: [
      "Comments from your Instagram posts collected in one inbox.",
      "SOCIA drafts a reply in your voice; you approve, edit or skip it.",
      "Nothing is sent until you approve it.",
    ],
  },
  {
    slug: "analytics-reporting",
    name: "Analytics & Reporting",
    icon: "chart-column",
    categories: ["analytics"],
    summary: "See what changed, what is working and what to do next, across all your accounts.",
    status: "available",
    planNote: "Free shows the last 30 days. Paid plans add longer history, comparisons, cross-platform views and exports.",
    preview: "analytics",
    related: ["performance-learning", "best-posting-times", "client-reports"],
    page: {
      headline: "Understand your results without being a data person",
      intro:
        "SOCIA turns your account numbers into plain answers: what changed, which posts did better than usual, and what to try next. Each platform keeps its own definitions, so nothing is mixed up.",
      benefits: [
        { title: "What changed, in words", text: "A short summary of the week, not a wall of charts." },
        { title: "Your posts compared fairly", text: "Posts are compared with your own usual results, not someone else's." },
        { title: "Every account together", text: "Instagram, Facebook, YouTube and TikTok in one place, each measured its own way." },
        { title: "Reports you can share", text: "Weekly and monthly summaries, and exports on higher plans." },
      ],
      steps: [
        "Connect your accounts. SOCIA reads your posts and their results.",
        "See your overview: what changed and which posts stood out.",
        "Open any post or period for the detail behind it.",
        "Use the suggestion at the end of each view to plan what is next.",
      ],
      useCases: [
        { who: "Owners", text: "Know in two minutes whether social media is working for the business." },
        { who: "Creators", text: "See which formats and topics grow your audience." },
        { who: "Agencies", text: "Report to clients with clear, comparable numbers." },
      ],
      faqs: [
        { q: "How far back does SOCIA show my results?", a: "Free shows 30 days, Starter 90 days, Growth a year, and Pro and Scale everything SOCIA has." },
        { q: "Why are some numbers missing?", a: "Some platforms don't share every number with apps. When a number isn't available, SOCIA says so instead of showing zero." },
        { q: "Can I export reports?", a: "Report exports are included from the Growth plan; client-ready reports from Pro." },
      ],
      seoTitle: "Social Media Analytics and Reports | SOCIA",
      seoDescription: "Plain-language social media analytics for Instagram, Facebook, YouTube and TikTok. See what changed, what is working and what to post next.",
    },
  },
  {
    slug: "performance-learning",
    name: "Performance Learning",
    icon: "target",
    categories: ["analytics", "automation"],
    summary: "Each new plan learns from how your last posts actually performed.",
    status: "available",
    related: ["weekly-content-planner", "analytics-reporting", "video-rater"],
    points: [
      "SOCIA checks how each planned post did once it has had time to settle.",
      "Ideas that worked shape the next plan; ones that didn't are used less.",
      "You see what was learned, so the plan never changes for unexplained reasons.",
    ],
  },
  {
    slug: "best-posting-times",
    name: "Best Posting Times",
    icon: "clock",
    categories: ["analytics", "publishing"],
    summary: "Post when your own audience is most likely to see it.",
    status: "available",
    gate: "posting_time_analysis",
    preview: "times",
    related: ["social-media-scheduling", "analytics-reporting", "daily-recommendations"],
    points: [
      "Times come from your own posts' results, not a generic chart.",
      "When there isn't enough data yet, SOCIA says so and uses a sensible starting point.",
      "Use them when you schedule, in your own time zone.",
    ],
  },
  {
    slug: "alerts",
    name: "Alerts",
    icon: "bell",
    categories: ["analytics", "automation"],
    summary: "Hear about a breakout post, a drop in reach or a rising trend when it happens.",
    status: "available",
    gate: "breakout_alerts",
    planNote: "Breakout alerts are on every plan; performance, trend and competitor alerts are added on Starter and Growth.",
    related: ["analytics-reporting", "trend-discovery", "competitor-intelligence"],
    points: [
      "Breakout alerts when a post does much better than your usual.",
      "Performance-change alerts when reach or followers move sharply.",
      "Trend, opportunity and competitor alerts on higher plans.",
    ],
  },
  {
    slug: "content-library",
    name: "Content Library",
    icon: "folder-open",
    categories: ["creation", "business"],
    summary: "Your clips, drafts and finished videos kept together and ready to reuse.",
    status: "available",
    planNote: "Storage grows with the plan, from 5 GB on Free.",
    related: ["ai-video-editor", "socia-autopilot", "social-media-scheduling"],
    points: [
      "Upload clips once and use them in any video.",
      "Drafts and finished videos stay next to the clips they were made from.",
      "Storage starts at 5 GB on Free and grows with each plan.",
    ],
  },
  {
    slug: "repurposing",
    name: "Repurposing",
    icon: "layers",
    categories: ["creation", "publishing"],
    summary: "Find posts worth sharing again, on the same platform or another one.",
    status: "available",
    gate: "repurposing",
    related: ["analytics-reporting", "social-media-scheduling", "content-library"],
    points: [
      "SOCIA picks past posts that did well and could work again.",
      "See where each could go next, such as a Reel as a YouTube Short.",
      "Copy it into a draft and adjust it before scheduling.",
    ],
  },

  /* ---------------------------------------------------------------- Business management */
  {
    slug: "approval-workflows",
    name: "Approval Workflows",
    icon: "check-check",
    categories: ["business", "publishing"],
    summary: "Team members submit posts; owners and admins approve them before they are scheduled.",
    status: "available",
    gate: "approval_workflow",
    preview: "approvals",
    related: ["team-members", "content-calendar", "client-reports"],
    points: [
      "Members submit posts for review instead of scheduling them directly.",
      "Owners and admins approve, which schedules the post, or send it back.",
      "Everyone gets a notice when something needs them.",
    ],
  },
  {
    slug: "team-members",
    name: "Team Members",
    icon: "users",
    categories: ["business"],
    summary: "Invite people to help, with roles that decide what each person can do.",
    status: "available",
    gate: "team",
    related: ["approval-workflows", "multi-brand-workspaces", "content-calendar"],
    points: [
      "Invite people by link and give them an admin or member role.",
      "Members draft and submit posts; owners and admins publish and connect accounts.",
      "Seats grow with the plan, from 2 on Starter.",
    ],
  },
  {
    slug: "multi-brand-workspaces",
    name: "Multi-Brand Workspaces",
    icon: "building",
    categories: ["business"],
    summary: "Run several brands or clients, each with its own accounts, plan and results.",
    status: "available",
    related: ["team-members", "client-reports", "approval-workflows"],
    points: [
      "Each brand keeps its own connected accounts, plans and analytics.",
      "Switch between brands without signing out.",
      "One brand on Free, up to 15 on Pro and Scale.",
    ],
  },
  {
    slug: "client-reports",
    name: "Client Reports",
    icon: "file-text",
    categories: ["business", "analytics"],
    summary: "Clean, client-ready reports with your workspace's name, plus exports and custom date ranges.",
    status: "available",
    gate: "client_reports",
    related: ["analytics-reporting", "multi-brand-workspaces", "approval-workflows"],
    points: [
      "Weekly and monthly summaries in plain language.",
      "Custom date ranges and exports from Growth.",
      "Client-ready reports with your workspace name and logo on Pro.",
    ],
  },
  {
    slug: "contacts",
    name: "Contacts",
    icon: "contact",
    categories: ["business"],
    summary: "Turn the people who comment on your posts into a contact list, with a sign-up page for emails.",
    status: "beta",
    gate: "contacts",
    related: ["social-media-inbox", "team-members", "analytics-reporting"],
    points: [
      "See who comments on your posts, with tags and notes.",
      "Share a simple sign-up page to collect emails.",
      "Export your list whenever you need it.",
    ],
  },
  {
    slug: "ai-assistants",
    name: "Connect Claude and ChatGPT",
    icon: "plug",
    categories: ["automation"],
    summary: "Let Claude, ChatGPT and other AI assistants read your SOCIA data, and on paid plans create posts.",
    status: "available",
    gate: "ai_assistants",
    planNote: "Reading your data is on every plan; creating and scheduling posts starts on Starter.",
    related: ["ask-socia", "social-media-scheduling", "analytics-reporting"],
    points: [
      "Connect your own AI assistant to SOCIA in Settings.",
      "Ask it about your results and plan using your real SOCIA data.",
      "On paid plans it can create, schedule and publish posts for you.",
    ],
  },
  {
    slug: "developer-api",
    name: "Developer API",
    icon: "code",
    categories: ["automation", "business"],
    summary: "Build your own tools on top of SOCIA's data and publishing.",
    status: "coming_soon",
    gate: "developer_api",
    related: ["ai-assistants", "client-reports", "multi-brand-workspaces"],
    points: [
      "A programmatic way to read your SOCIA data and schedule posts.",
      "Planned for the Pro plan.",
      "Not available yet. Connecting an AI assistant covers many of the same jobs today.",
    ],
  },
];

/** The Features menu: Noah's three groups, in his order. */
export const MENU_GROUPS: { title: string; slugs: string[] }[] = [
  { title: "Strategy & Intelligence", slugs: ["social-media-strategy", "weekly-content-planner", "competitor-intelligence", "trend-discovery", "account-audits", "ask-socia"] },
  { title: "Content Creation", slugs: ["ai-video-editor", "guided-creation", "video-rater", "ai-animations", "ai-captions-and-hooks", "editing-dna", "socia-autopilot"] },
  { title: "Management & Growth", slugs: ["social-media-scheduling", "content-calendar", "social-media-inbox", "analytics-reporting", "performance-learning", "content-library"] },
];

export const FEATURES_PATH = "/features";
export const featureHref = (slug: string) => `${FEATURES_PATH}/${slug}`;

const BY_SLUG = new Map(FEATURES.map((f) => [f.slug, f]));
export const featureBySlug = (slug: string): MarketingFeature | undefined => BY_SLUG.get(slug);

/** The cheapest plan that includes the feature, or null when every plan has it or it has no gate. */
export function minPlanOf(f: MarketingFeature): PlanId | null {
  if (!f.gate) return null;
  const p = FEATURE_MIN_PLAN[f.gate];
  return p === PLAN_ORDER[0] ? null : p;
}

/** The short availability label for a card or a menu row: "Beta", "Coming soon", "Starter and up", or null. */
export function statusLabel(f: MarketingFeature): string | null {
  if (f.status === "coming_soon") return "Coming soon";
  if (f.status === "beta") return "Beta";
  const p = minPlanOf(f);
  return p ? `${PLANS[p].name} and up` : null;
}

/** The plan sentence on a feature's page. */
export function planSentence(f: MarketingFeature): string {
  if (f.status === "coming_soon") {
    const p = f.gate ? FEATURE_MIN_PLAN[f.gate] : null;
    return p ? `Not available yet. Planned for the ${PLANS[p].name} plan and up.` : "Not available yet.";
  }
  const p = minPlanOf(f);
  const base = !f.gate ? "" : p ? `Included from the ${PLANS[p].name} plan.` : "Included on every plan, including Free.";
  const beta = f.status === "beta" ? "In beta: new, and still being tested and improved." : "";
  return [beta, base, f.planNote ?? ""].filter(Boolean).join(" ");
}

/** Features in a category, in registry order. */
export const inCategory = (c: CategoryId | "all") => (c === "all" ? FEATURES : FEATURES.filter((f) => f.categories.includes(c)));

/** For tests: the plan table's own status for a gate. */
export const gateStatus = (f: MarketingFeature) => (f.gate ? FEATURE_STATUS[f.gate] : null);
