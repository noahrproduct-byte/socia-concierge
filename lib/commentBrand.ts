// The brand voice handed to the comment-reply drafter, assembled defensively
// from whatever the profile / workspace actually recorded. Anything missing is
// null — the prompt then falls back to neutral wording rather than inventing a
// brand personality.

import type { BrandVoice } from "./commentDrafts";
import { sanitizeKnowledge } from "./brandKnowledge";
import { readMemory } from "./manager/memory";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ProfileLike = any;

export function brandVoiceFrom(profile: ProfileLike, workspaceName: string | null): BrandVoice {
  const bd = (profile?.brand_detail ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
  const name = str(bd.name) ?? str(profile?.brand_name) ?? str(profile?.business_name) ?? workspaceName ?? null;
  const niche = str(profile?.niche) ?? str(bd.niche) ?? null;
  const location = str(bd.location) ?? null;
  // The fields Settings actually records (lib/profile.ts BrandDetail): voice,
  // description and the words or topics to avoid. There is no "tone" field.
  const voice = str(bd.voice);
  const avoid = str(bd.avoid);
  // What the customer told SOCIA Manager to always do or never do, in their words (lib/manager/memory.ts).
  const told = readMemory(bd.manager).remembered ?? [];
  const rules = told.filter((r) => r.kind !== "like").map((r) => (r.kind === "dislike" ? `Not wanted: ${r.text}` : r.text)).join("; ").slice(0, 500);
  const website = str(bd.website);
  // What it offers and the facts it states (lib/brandKnowledge.ts), so a question gets a real answer.
  const k = sanitizeKnowledge(bd.knowledge);
  const offers = k?.offerings.length ? `What it offers: ${k.offerings.map((o) => o.name).join(", ")}` : null;
  const facts = k?.facts.length ? `Facts: ${k.facts.join("; ")}` : null;
  const notesParts = [voice ? `Voice: ${voice}` : null, str(bd.description), website ? `Website: ${website}` : null, offers, facts, str(profile?.goals), avoid ? `Never mention: ${avoid}` : null, rules ? `The owner's rules: ${rules}` : null].filter((s): s is string => Boolean(s));
  return { name, niche, location, notes: notesParts.length ? notesParts.join(" · ").slice(0, 1400) : null };
}
