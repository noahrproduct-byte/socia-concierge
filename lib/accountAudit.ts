// The account audit's prompts (app/api/analyze-account/route.ts): the niche read from an Instagram account's profile
// and recent posts (task account_audit), and the niche structured from the person's own words (task niche_describe).
// Moved out of the route without a change, so the cost evaluation (lib/ai/evals) sends exactly the prompt the route
// sends. Pure.
import { NICHES } from "@/lib/niches";

export const AUDIT_SYSTEM = `You are SOCIA, an AI social media strategist. You are reading a creator's real Instagram profile and recent posts to work out their niche and set up their account.

Rules:
- Judge the niche from RECURRING PATTERNS in the actual post content. Content beats the bio: if the bio says "Entrepreneur" but the posts are pizza reviews, the niche is food.
- Never classify from a single post.
- signals: 3-6 short topic phrases that actually recur in the provided captions/bio. Only list things that are evidenced in the text you were given. Never invent topics.
- confidence: an honest 0-100 estimate. 85+ only when many posts clearly share one theme. 40-74 when the content points a few directions. Below 40 when you are mostly guessing.
- When confidence is below 75, provide 2-3 candidates (from the allowed niche list) with a one-line "why" each, most likely first. When confidence is 75+, candidates must be an empty array.
- sub_niche: a specific phrase like "Pizza / Italian food". content_style: how they create, like "Local food discovery Reels". audience: who it reaches, like "NYC food enthusiasts" — empty string if unclear.
- Never invent numbers. If the posts are too sparse to judge, say so plainly in the summary.`;

export const extractionSchema = {
  type: "object",
  properties: {
    niche: { type: "string", enum: NICHES },
    sub_niche: { type: "string" },
    content_style: { type: "string" },
    audience: { type: "string" },
    confidence: { type: "integer" },
    signals: { type: "array", items: { type: "string" } },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          niche: { type: "string", enum: NICHES },
          why: { type: "string" },
        },
        required: ["niche", "why"],
        additionalProperties: false,
      },
    },
    brand_name: { type: "string" },
    goal: { type: "string" },
    summary: { type: "string" },
    highlights: { type: "array", items: { type: "string" } },
    best_format: { type: "string" },
  },
  required: [
    "niche",
    "sub_niche",
    "content_style",
    "audience",
    "confidence",
    "signals",
    "candidates",
    "brand_name",
    "goal",
    "summary",
    "highlights",
    "best_format",
  ],
  additionalProperties: false,
} as const;

export type Extracted = {
  niche: string;
  sub_niche: string;
  content_style: string;
  audience: string;
  confidence: number;
  signals: string[];
  candidates: { niche: string; why: string }[];
  brand_name: string;
  goal: string;
  summary: string;
  highlights: string[];
  best_format: string;
};

/** The answer read the way the route reads it: code fences stripped, then the outermost {...} as a fallback. */
export function parseAuditJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const s = cleaned.indexOf("{"), e = cleaned.lastIndexOf("}");
    if (s !== -1 && e > s) {
      try {
        return JSON.parse(cleaned.slice(s, e + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** A post as the Instagram Graph API returns it (the fields the audit reads). */
export type IgMedia = {
  caption?: string;
  media_type?: string;
  like_count?: number;
  comments_count?: number;
  timestamp?: string;
};

/** The account as the route summarises it from the profile read. */
export type AuditAccount = { username: string | null; name: string | null; followers: number | null; media_count: number | null; account_type: string | null };

/** The posts the audit sends: the 20 newest, each with its type, likes, comments and the first 220 characters. */
export function auditPosts(media: IgMedia[]) {
  return media.slice(0, 20).map((m) => ({
    type: m.media_type,
    likes: m.like_count ?? null,
    comments: m.comments_count ?? null,
    caption: (m.caption || "").slice(0, 220),
  }));
}

/** The audit's user message: the account, its bio, its recent posts and the allowed niches. */
export function auditUserPrompt(account: AuditAccount, biography: string | null | undefined, posts: ReturnType<typeof auditPosts>): string {
  return `Instagram account to analyze:
Username: ${account.username ?? "(unknown)"}
Display name: ${account.name ?? "(none)"}
Bio: ${biography || "(none)"}
Followers: ${account.followers ?? "(unknown)"} · Posts: ${account.media_count ?? "(unknown)"} · Type: ${account.account_type ?? "(unknown)"}

Recent posts (newest first):
${JSON.stringify(posts, null, 1)}

Allowed niches: ${NICHES.join(", ")}`;
}

/** The answer made safe the way the route keeps it: confidence 0 to 100, at most 6 signals, 3 candidates, 3 highlights. */
export function tidyExtracted(extracted: Extracted): Extracted {
  extracted.confidence = Math.max(0, Math.min(100, Math.round(Number(extracted.confidence) || 0)));
  extracted.signals = (extracted.signals ?? []).slice(0, 6);
  extracted.candidates = (extracted.candidates ?? []).slice(0, 3);
  extracted.highlights = (extracted.highlights ?? []).slice(0, 3);
  return extracted;
}

/** Instructions for structuring a niche the person described in their own words (task niche_describe). */
export const DESCRIBE_SYSTEM = `You are SOCIA, an AI social media strategist. The creator has described, in their own words, what they plan to post about. Convert it into a structured niche. Pick the closest niche from the allowed list, a specific sub_niche, a content_style, and an audience if implied (empty string otherwise). signals: 3-5 short topic phrases taken from their description. confidence reflects how specific their description was. candidates must be an empty array. brand_name/goal/summary/highlights/best_format: infer briefly from the description; use plain short phrases, and never invent performance numbers (highlights should describe the plan, not results).`;

/** The describe call's user message. */
export const describeUserPrompt = (describe: string): string => `What I plan to create content about: ${describe}\n\nAllowed niches: ${NICHES.join(", ")}`;
