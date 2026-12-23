// Small shared words for Home and the filming page (Home redesign, 2026-12-21). Pure.
import type { PlanBeat } from "./schema";

export const PLATFORM_NAME: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };

/** "Instagram · Reel · 20 seconds · 5 shots", leaving out what the plan doesn't say. */
export function metaOf(it: { platform?: string | null; format?: string | null; seconds?: number | null; shots?: number | null }): string {
  return [
    it.platform ? PLATFORM_NAME[it.platform.toLowerCase()] ?? it.platform : null,
    it.format || null,
    it.seconds ? `${it.seconds} seconds` : null,
    it.shots ? `${it.shots} ${it.shots === 1 ? "shot" : "shots"}` : null,
  ].filter(Boolean).join(" · ");
}

/** The video's length in seconds from its shot list; null when there is none. */
export const lengthOf = (beats?: PlanBeat[] | null) => {
  const end = beats?.length ? beats[beats.length - 1].to : null;
  return typeof end === "number" && end > 0 ? end : null;
};

/** The filming page for one plan post: by its stable id, else its position in the plan. */
export function filmHref(it: { planId: string; id: string | null; index: number }, part?: "all"): string {
  const q = new URLSearchParams({ plan: it.planId, post: it.id ?? `i${it.index}` });
  return `/dashboard/film?${q.toString()}${part ? `#${part}` : ""}`;
}

/** The post a filming link names, back from its `post` value. */
export function postFromParam(v: string | undefined | null): { id: string | null; index: number } | null {
  if (!v) return null;
  const m = /^i(\d{1,3})$/.exec(v);
  return m ? { id: null, index: Number(m[1]) } : { id: v.slice(0, 120), index: -1 };
}

/**
 * At most `max` words of SOCIA's reason, ending on a whole sentence when one fits, always ending in a full stop.
 * Returns null for an empty reason.
 */
export function shortReason(text: string, max = 25): string | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  const sentences = t.split(/(?<=[.!?])\s+(?=[A-Z"\u201c])/);
  let out = "";
  for (const s of sentences) {
    const next = `${out} ${s.trim()}`.trim();
    if (next.split(" ").length > max) break;
    out = next;
  }
  // A first sentence longer than the limit is left out rather than cut: half a sentence with a full stop reads as whole.
  if (!out) return null;
  return /[.!?]$/.test(out) ? out : `${out}.`;
}
