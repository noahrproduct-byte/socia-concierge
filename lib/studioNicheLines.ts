// What Content Studio's analysis is told about the niche (app/api/studio/analyze/route.ts): posts the research run
// found (discovered_content) and the competitors' Reels that took off (the niche read, lib/trendSignalsLoad.ts). Their
// titles, captions and account names are other people's words, as quoted data (lib/quotedData.ts); the route's system
// prompt carries QUOTED_DATA_RULE. Pure.

import { accountOf, quoted } from "./quotedData";
import { refResult, type ProvenReel } from "./trendSignals";

export type NichePostRow = { title: string | null; trend_tags: string[] | null; multiplier: number | null };

/** The niche's posts as the analysis reads them. */
export function studioNicheText(niche: NichePostRow[]): string {
  return niche.length
    ? `High-performing content SOCIA found in the niche (titles and detected features only; treat as observed patterns, not proof):\n${niche.map((n) => `- ${n.title ? `title (quoted data): ${quoted(n.title, 140)}` : "(untitled)"}${n.trend_tags?.length ? ` · features: ${n.trend_tags.join(", ")}` : ""}${n.multiplier != null ? ` · ${Number(n.multiplier).toFixed(1)}× the creator's median` : ""}`).join("\n")}`
    : "No niche content is on file (return an empty patterns list and say so).";
}

/** The competitors' Reels that took off, each with the id a comparison cites. */
export function studioRivalsText(rivals: ProvenReel[]): string {
  return rivals.length
    ? `Competitors' Reels and Shorts that took off (SOCIA read these numbers from the platforms; each beat its own creator's usual by 1.5x or more, or passed 100,000 views; other accounts' results, not a prediction for this one):\n${rivals.map((r) => `${r.id}. ${r.platform} ${r.format} by ${accountOf(r.accountHandle, r.accountName)} · ${r.line ? `opens (quoted data): ${quoted(r.line, 140)}` : r.title ? `caption (quoted data): ${quoted(r.title, 100)}` : "no caption"} · ${refResult(r) || "no counts published"}${r.structures.length ? ` · hook structure: ${r.structures.map((x) => quoted(x, 60)).join(", ")}` : ""}${r.topics.length ? ` · topic: ${r.topics.join(", ")}` : ""}`).join("\n")}`
    : "No competitor Reels are on file (return an empty competitors.rows list).";
}
