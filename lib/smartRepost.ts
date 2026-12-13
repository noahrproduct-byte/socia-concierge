// Smart reposting (a brand-level setting, off by default): the brand's
// evergreen top performers, offered for posting again on the SAME platform
// once they are old enough. Approval first: a pick only becomes a draft when
// the person presses the button (through POST /api/repurpose), and the draft
// is scheduled in Create post like any other. Nothing here schedules,
// publishes or calls a model: it is deterministic code over the numbers the
// analytics sync already stored (lib/postResults via lib/repurposeLoad).
//
// Guards against what makes a repost a bad idea:
// - too soon: the post must be at least `minAgeDays` old, and the same text
//   must not have gone out on that platform again within `gapDays`;
// - duplicates: no draft, scheduled or publishing SOCIA post with the same
//   text exists already;
// - not for repeating: closures, hiring, apologies, tributes, news, anything tagging other people;
// - time-bound content: captions that read as a promotion, an event or a
//   date (sale, % off, today only, a month name with a day, a year) are
//   left out, because SOCIA can't tell whether they still hold;
// - small samples: only posts measured against at least MIN_SAMPLE posts
//   and at least MIN_LIFT times the account's own median (the same bar as
//   "Worth posting again"). A multiplier says how a post did, not why.
//
// Pure and client-safe.
import { MIN_LIFT, MIN_SAMPLE, sameText, type Candidate, type RepurposePost } from "./repurpose";
import { displayTitle } from "./overview";
import type { Platform } from "./publishing/types";

export type RepostSettings = {
  enabled: boolean;
  /** A post must be at least this old before it is offered again. */
  minAgeDays: number;
  /** The same text is not offered again on a platform it went out on within this many days. */
  gapDays: number;
  /** Platforms reposts are offered for. */
  platforms: Platform[];
  /** Suggest only: once a week SOCIA may put ONE repost DRAFT in the Calendar for the person to approve. Never schedules or publishes. */
  toCalendar: boolean;
};

export const REPOST_PLATFORMS: Platform[] = ["instagram", "facebook", "youtube"];
export const REPOST_DEFAULTS: RepostSettings = { enabled: false, minAgeDays: 60, gapDays: 90, platforms: ["instagram"], toCalendar: false };
export const MIN_AGE_RANGE = [30, 365] as const;
export const GAP_RANGE = [30, 365] as const;
export const MAX_REPOSTS = 3;
/** How far back reposts look. Older than this, the analytics sync may no longer hold the post. */
export const REPOST_WINDOW_DAYS = 365;

const DAY = 86_400_000;
const clamp = (n: unknown, [lo, hi]: readonly [number, number], d: number) => {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : d;
  return Math.min(hi, Math.max(lo, v));
};

/** A stored or sent setting, made safe: unknown fields dropped, numbers held to their ranges. */
export function normalizeRepostSettings(raw: unknown): RepostSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const platforms = Array.isArray(r.platforms) ? REPOST_PLATFORMS.filter((p) => (r.platforms as unknown[]).includes(p)) : REPOST_DEFAULTS.platforms;
  return {
    enabled: r.enabled === true,
    minAgeDays: clamp(r.minAgeDays ?? r.min_age_days, MIN_AGE_RANGE, REPOST_DEFAULTS.minAgeDays),
    gapDays: clamp(r.gapDays ?? r.gap_days, GAP_RANGE, REPOST_DEFAULTS.gapDays),
    platforms,
    toCalendar: r.toCalendar === true || r.calendar_drafts === true,
  };
}

// Words that tie a caption to a moment. Conservative: a false match only means
// a post isn't offered, never that a stale promotion goes out.
const TIME_BOUND = [
  /\b(sale|discount|promo(tion)?|coupon|giveaway|contest|limited[- ]time|today only|this (week|weekend)|tonight|tomorrow|ends? (soon|today|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|last (day|chance)|launch(ing)? (day|today)|now open|grand opening|pre-?order|black friday|cyber monday)\b/i,
  /\d+\s?% ?off\b/i,
  /\b(christmas|xmas|halloween|thanksgiving|easter|valentine'?s?|new year'?s?|hanukkah|ramadan|eid|diwali|mother'?s day|father'?s day|independence day|4th of july)\b/i,
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\.? \d{1,2}(st|nd|rd|th)?\b/i,
  /\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/,
  /\b20\d{2}\b/,
];

export function isTimeBound(caption: string): boolean {
  return TIME_BOUND.some((re) => re.test(caption));
}

// Posts that were right once and wrong later, or that are not the brand's to repeat: closures and stock, hiring,
// apologies and recalls, tributes, news, and anything that tags or thanks other people. Conservative: a false match
// only means a post is not suggested.
const NOT_FOR_REPOST = [
  /\b(closed|closing|sold out|out of stock|back in stock|restock|hiring|we'?re hiring|now hiring|job opening|recall|apolog(y|ies|ize|ise)|we'?re sorry|sorry for|rest in peace|r\.?i\.?p\b|in memory|passed away|condolences|breaking|announcement|update:|moving|relocat|new location|price (change|increase)|prices? (are|have) (going|gone)|waitlist|booking(s)? (open|close))\b/i,
  /@[a-z0-9._]{2,}/i,
];

/** True for a caption SOCIA never suggests again. */
export function isNotForRepost(caption: string): boolean {
  return NOT_FOR_REPOST.some((re) => re.test(caption));
}

/** A SOCIA post the account holds: its text, status, platforms and when it went out or is set to. */
export type HeldPost = { caption: string; status: string; platforms: Platform[]; at: string | null };

const PENDING = new Set(["draft", "scheduled", "publishing", "uploading", "processing"]);

export type RepostPick = Candidate & { ageDays: number };

/**
 * Which of the brand's measured posts to offer again, best first. `posts` are
 * the platform posts with their multiplier (lib/repurposeLoad), `held` SOCIA's
 * own non-cancelled posts, `connected` the platforms a draft can go to now.
 */
export function repostPicks(input: { posts: RepurposePost[]; held: HeldPost[]; connected: Platform[]; settings: RepostSettings; now: number }): RepostPick[] {
  const { posts, held, connected, settings, now } = input;
  if (!settings.enabled) return [];
  const out: RepostPick[] = [];
  const seen: string[] = [];
  const sorted = [...posts].sort((a, b) => b.multiplier - a.multiplier);
  for (const p of sorted) {
    if (!settings.platforms.includes(p.platform) || !connected.includes(p.platform)) continue;
    if (p.multiplier < MIN_LIFT || p.sample < MIN_SAMPLE) continue;
    const t = new Date(p.postedAt).getTime();
    if (!Number.isFinite(t)) continue;
    const ageDays = Math.floor((now - t) / DAY);
    if (ageDays < settings.minAgeDays || ageDays > REPOST_WINDOW_DAYS) continue;
    if (!p.caption.trim() || isTimeBound(p.caption) || isNotForRepost(p.caption)) continue;
    // The same text twice in the list (an earlier repost of it) is offered once at most.
    if (seen.some((s) => sameText(s, p.caption))) continue;
    // Went out again on this platform within the gap (a later post with the same text).
    const again = posts.some((o) => o !== p && o.platform === p.platform && sameText(o.caption, p.caption) && now - new Date(o.postedAt).getTime() < settings.gapDays * DAY);
    if (again) continue;
    // Already waiting in SOCIA, or sent by SOCIA within the gap.
    const dup = held.some((h) => sameText(h.caption, p.caption) && (PENDING.has(h.status)
      || (h.status === "published" && h.platforms.includes(p.platform) && h.at != null && now - new Date(h.at).getTime() < settings.gapDays * DAY)));
    if (dup) continue;
    seen.push(p.caption);
    out.push({
      key: `repost:${p.platform}:${p.externalId}`, ref: p.ref, from: p.platform, title: displayTitle(p.caption), format: p.format, kind: p.kind,
      thumb: p.thumb, permalink: p.permalink, postedAt: p.postedAt, multiplier: p.multiplier, metric: p.metric, sample: p.sample,
      targets: [p.platform], checked: [p.platform], ageDays,
    });
    if (out.length >= MAX_REPOSTS) break;
  }
  return out;
}
