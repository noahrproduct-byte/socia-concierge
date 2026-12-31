// The words under "Why this worked" in the post drawer (components/ov/ContentDrawer.tsx): what the numbers are, one
// possible explanation and one recommendation. A post is called below the median only when it was a week or older
// when its numbers were read, the same wait the card's tag and the views reading use (lib/reelPace.ts ageWhenRead):
// a younger post's likes and comments are still arriving, and without a read time its age can't be told.

import { fmtNum, type PostCard } from "./overview";
import { ageWhenRead } from "./reelPace";

export const TOO_YOUNG = "Under a week old when these numbers were read, so it is too early to compare it with your median.";
export const AGE_UNKNOWN = "SOCIA doesn't know how old this post was when its numbers were read, so it isn't compared with your median yet.";
// One line for both: it promises nothing about this post (a stale sync or a deleted post never gets new numbers).
export const WAIT_A_WEEK = "Nothing to change yet. SOCIA calls a post below your median only when its numbers were read at a week old or more.";

export function postWhy(p: PostCard, baseline: number | null, usualViews: number | null, readIso: string | null) {
  const observed: string[] = [];
  const parts = [p.likes != null ? `${p.likes} likes` : "likes hidden", p.comments != null ? `${p.comments} comments` : null].filter(Boolean);
  observed.push(`${p.engagements.toLocaleString("en-US")} engagements (${parts.join(", ")})`);
  if (p.views != null) observed.push(`${p.views.toLocaleString("en-US")} views${usualViews ? ` vs. your usual ${fmtNum(Math.round(usualViews))}` : ""}`);
  if (p.reach != null) observed.push(`${p.reach.toLocaleString("en-US")} accounts reached`);
  if (p.saves != null) observed.push(`${p.saves.toLocaleString("en-US")} saves`);
  if (p.shares != null) observed.push(`${p.shares.toLocaleString("en-US")} shares`);
  if (p.multiplier != null && baseline) observed.push(`${p.multiplier.toFixed(1)}× your median post (${Math.round(baseline)} engagements)`);
  const strong = p.multiplier != null && p.multiplier >= 1.5;
  const low = p.multiplier != null && p.multiplier < 0.7;
  const age = ageWhenRead(p, readIso);
  const weak = low && age === "settled";
  const tooSoon = low && age !== "settled";
  const viewsButLowEng = p.views != null && p.reach != null && p.reach > 0 && p.engagements / p.reach < 0.01;
  const interpretation = strong
    ? `Well above your median. The ${p.format === "Reel" ? "format, the opening" : "opening"} or the subject may explain it; one post can't show which, so test it again.`
    : weak
      ? "Below your own median. A weaker opening or a subject your audience has seen before are possible reasons; the numbers alone can't say which."
      : tooSoon
        ? (age === "young" ? TOO_YOUNG : AGE_UNKNOWN)
        : "Around your median: solid, not a breakout. Useful as a control when you test a bolder version.";
  const recommendation = strong
    ? `Make a second post with the same format and hook structure as "${p.title.slice(0, 40)}" and compare it against the ${baseline ? Math.round(baseline) : "median"} baseline.`
    : tooSoon
      ? WAIT_A_WEEK
      : viewsButLowEng
        ? "Reach is there but people aren't reacting; add a question or a clear ask in the first line next time."
        : "Re-shoot the strongest idea in this post with a spoken or on-screen hook in the first two seconds.";
  return { observed, interpretation, recommendation };
}
