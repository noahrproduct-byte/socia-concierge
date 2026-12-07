// The fixed, made-up accounts the cost evaluation writes for (lib/ai/evals/cases.ts). No customer data: every brand
// here already appears as a fixture elsewhere in the repo, and their posts, numbers and comments are invented for
// the evaluation in the same spirit.
//   - Salvo's Brentwood (Italian restaurant, Brentwood, TN) and Rise Bakery (Nashville): lib/publishing/captionContext.test.ts
//   - BetaTwin, a pre-launch climbing app: lib/brandPitch.test.ts
//   - Dani Reyes, a video creator who teaches filming: components/home/exampleWeek.ts
//   - a smash burger counter and the niche Reels @cornerpatty and @smashlab: components/studio/labFixtures.ts
//   - pizza, SaaS and fitness niche lines ("The 6 AM dough nobody sees", "Day 1 of 30 scaling my app"): components/discover/FeedLab.tsx
// Every account handle is made obviously fictional (fixture_...), so none can be mistaken for, or mention, a real
// account. Pure data.
import type { BrandDetail } from "@/lib/profile";
import type { IgMediaItem } from "@/lib/instagramSync";
import type { ProvenReel, TrendingReel } from "@/lib/trendSignals";

export type FixtureBrand = {
  id: string;
  name: string;
  handle: string;
  niche: string;
  /** One of lib/niches.ts NICHES, what an account audit should land on. */
  category: string;
  goal: string;
  platform: "Instagram" | "YouTube";
  followers: number;
  detail: BrandDetail;
  media: IgMediaItem[];
  bio: string;
};

/** A post, newest first by the day it is given (days before 2026-12-01). */
const post = (daysAgo: number, caption: string, likes: number, comments: number, type: "VIDEO" | "IMAGE" | "CAROUSEL_ALBUM" = "VIDEO", views?: number): IgMediaItem => ({
  id: `m${daysAgo}`,
  caption,
  media_type: type,
  like_count: likes,
  comments_count: comments,
  timestamp: new Date(Date.UTC(2026, 11, 1) - daysAgo * 86_400_000).toISOString(),
  permalink: `https://www.instagram.com/reel/fixture${daysAgo}/`,
  ...(views != null ? { insights: { views } } : {}),
});

export const BRANDS: Record<string, FixtureBrand> = {
  salvos: {
    id: "salvos", name: "Salvo's Brentwood", handle: "fixture_salvos_brentwood", niche: "Italian restaurant", category: "Food & Restaurant",
    goal: "More dinner reservations on weeknights", platform: "Instagram", followers: 4180,
    bio: "Family Italian kitchen in Brentwood, TN. Fresh pasta every morning.",
    detail: {
      voice: "Casual",
      location: "Brentwood, TN",
      description: "A family-run Italian restaurant. Pasta is made by hand every morning; the pizza oven is wood fired.",
      avoid: "discounts, the word 'authentic'",
    },
    media: [
      post(2, "Rolling tonight's pappardelle at 7am. Who's coming in?", 212, 18, "VIDEO", 6100),
      post(5, "The wood oven at full heat, 90 seconds a pizza", 340, 29, "VIDEO", 11200),
      post(8, "Sunday sauce, start to finish", 188, 12, "VIDEO", 4900),
      post(11, "Our dining room before the dinner rush", 96, 4, "IMAGE"),
      post(14, "Meet Marco, who has made our dough for 12 years", 260, 41, "VIDEO", 8300),
      post(18, "Three pastas, one table", 121, 9, "CAROUSEL_ALBUM"),
      post(22, "Tiramisu, layered by hand", 154, 11, "VIDEO", 3800),
      post(26, "Weeknight table for two, candles included", 88, 6, "IMAGE"),
    ],
  },
  rise: {
    id: "rise", name: "Rise Bakery", handle: "fixture_rise_bakery", niche: "Neighbourhood bakery", category: "Food & Restaurant",
    goal: "More people in the shop before 10am", platform: "Instagram", followers: 2650,
    bio: "Sourdough and pastry in Nashville. Ovens on at 4.",
    detail: { voice: "Warm", location: "Nashville", description: "A small bakery: sourdough, laminated pastry and coffee. Two bakers start at 4am." },
    media: [
      post(1, "Croissants coming out of the oven, 6am", 301, 22, "VIDEO", 9800),
      post(4, "How we shape a sourdough loaf", 244, 15, "VIDEO", 7200),
      post(7, "The morning line", 133, 8, "IMAGE"),
      post(10, "Lamination day: 27 layers", 287, 31, "VIDEO", 10400),
      post(13, "Cardamom buns are back", 176, 19, "CAROUSEL_ALBUM"),
      post(17, "Our bakers at 4am", 159, 10, "VIDEO", 5100),
    ],
  },
  betatwin: {
    id: "betatwin", name: "BetaTwin", handle: "fixture_betatwin_app", niche: "Pre-launch climbing app", category: "Tech & Gadgets",
    goal: "Waitlist sign-ups before launch", platform: "Instagram", followers: 640,
    bio: "Scan the wall. 👉 DM to enter waitlist",
    detail: {
      voice: "Bold",
      description: "An app that scans a bouldering wall and suggests beta that fits your body. In beta; not yet public.",
      avoid: "promising results, saying the app is live",
    },
    media: [
      post(3, "The most advanced climbing buddy ever created.", 88, 14, "VIDEO", 2089),
      post(9, "Can an app read this V5?", 61, 9, "VIDEO", 1420),
      post(15, "Short climbers, this one is for you", 74, 12, "VIDEO", 1730),
      post(21, "Behind the build: training the wall scanner", 39, 5, "VIDEO", 860),
    ],
  },
  dani: {
    id: "dani", name: "Dani Reyes", handle: "fixture_dani_reyes", niche: "Video creator teaching filming and editing", category: "Education & How-to",
    goal: "Grow followers who make their own videos", platform: "Instagram", followers: 18300,
    bio: "I teach small creators to film with what they have.",
    detail: { voice: "Educational", description: "Short lessons on filming, lighting and editing with a phone and one lamp." },
    media: [
      post(1, "Light a video with one lamp", 1840, 96, "VIDEO", 52000),
      post(3, "Three edits people skip", 1210, 64, "VIDEO", 38100),
      post(6, "Behind the scenes: filming a week in one day", 990, 41, "VIDEO", 30500),
      post(9, "How I plan a month of posts", 640, 52, "CAROUSEL_ALBUM"),
      post(12, "Ask me anything about filming", 420, 133, "IMAGE"),
      post(16, "Phone settings I change first", 1500, 77, "VIDEO", 44700),
      post(20, "Why your audio sounds thin", 870, 39, "VIDEO", 21900),
    ],
  },
  smash: {
    id: "smash", name: "Smash Counter", handle: "fixture_smash_counter", niche: "Smash burger counter", category: "Food & Restaurant",
    goal: "More lunch orders", platform: "Instagram", followers: 3120,
    bio: "Twenty burgers a day, smashed to order. Downtown.",
    detail: { voice: "Funny", location: "Downtown", description: "A burger counter that smashes a limited batch to order every day." },
    media: [
      post(2, "Friday smash, start to finish", 214, 17, "VIDEO", 5012),
      post(6, "The griddle at 6am", 150, 9, "VIDEO", 3880),
      post(9, "Twenty a day", 121, 6, "VIDEO", 2940),
      post(13, "The bun we toast in butter", 98, 4, "IMAGE"),
      post(17, "Lunch line at noon", 77, 3, "IMAGE"),
    ],
  },
};

/** Reels in a niche that took off, as Discover and the plan writer see them (the lab fixtures' numbers and lines). */
const reel = (id: string, name: string, title: string, views: number, multiplier: number, structures: string[], topics: string[], daysAgo: number): ProvenReel => ({
  url: `https://www.instagram.com/reel/fixture${id}abcd/`, platform: "instagram", accountName: `fixture_${name}`, accountHandle: `fixture_${name}`, accountAvatar: null,
  title, thumb: null, publishedAt: new Date(Date.UTC(2026, 11, 1) - daysAgo * 86_400_000).toISOString(),
  views, likes: Math.round(views / 25), comments: Math.round(views / 600), multiplier, basis: "views", format: "Reel",
  id, proven: true, line: title, structures, topics,
});

export const PROVEN: Record<"food" | "app" | "creator", ProvenReel[]> = {
  food: [
    reel("R1", "cornerpatty", "POV: the first bite", 240_000, 6.0, ["POV"], ["Food close-up"], 4),
    reel("R2", "smashlab", "Why is nobody talking about this bun?", 88_000, 3.1, ["Question"], ["Food close-up"], 6),
    reel("R3", "pizzeria_3", "The 6 AM dough nobody sees", 160_000, 2.1, ["Behind the scenes"], ["Behind the scenes"], 5),
    reel("R4", "pizzeria_4", "Rating every slice on our street", 510_000, 6.2, ["Listicle hook"], ["Local"], 3),
  ],
  app: [
    reel("R1", "buildsaas_1", "Day 1 of 30 scaling my app", 42_000, 3.4, ["Day count"], ["Founder story"], 2),
    reel("R2", "buildsaas_3", "3 features users actually asked for", 510_000, 6.2, ["Listicle hook"], ["Product"], 5),
    reel("R3", "studiofit_1", "Form check: the deadlift", 160_000, 2.1, ["How to"], ["Technique"], 4),
  ],
  creator: [
    reel("R1", "studiofit_2", "5 moves for a stronger back", 230_000, 2.4, ["Listicle hook"], ["Tutorial"], 6),
    reel("R2", "buildsaas_2", "Our onboarding before and after", 88_000, 3.1, ["Before and after"], ["Product"], 3),
    reel("R3", "pizzeria_6", "Pizza oven at full heat", 2_400_000, 14, ["POV"], ["Behind the scenes"], 9),
  ],
};

/** The niche's recent Reels the trends are read from: the proven ones plus everyday ones from more accounts. */
export function nicheReels(kind: keyof typeof PROVEN): TrendingReel[] {
  const extra: TrendingReel[] = Array.from({ length: 6 }, (_, i) => ({
    url: `https://www.instagram.com/reel/fixture${kind}n${i}/`, platform: "instagram", accountName: `fixture_${kind}_acct_${i % 4}`, accountHandle: `fixture_${kind}_acct_${i % 4}`, accountAvatar: null,
    title: ["POV: your order is ready before you sit", "Why does nobody film this part?", "3 things I wish I knew sooner", "Day 12 of filming every day", "Before and after: one lamp", "POV: the first customer of the day"][i],
    thumb: null, publishedAt: new Date(Date.UTC(2026, 11, 1) - (i + 1) * 86_400_000).toISOString(),
    views: 18_000 + i * 7_300, likes: 900 + i * 40, comments: 30 + i, multiplier: 1.5 + (i % 4) * 0.9, basis: "views", format: "Reel",
  }));
  return [...PROVEN[kind], ...extra];
}
