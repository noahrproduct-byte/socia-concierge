// "Pick your favourite" videos (Noah, 2026-12-11, the pasta and pizza cut): the person asks for a number on each clip
// and for viewers to comment which one they like. Every shot is an option, so every shot gets its own number, 1 to N
// in the order it is seen, as a number graphic (the counter Tell SOCIA uses) that comes on as the shot starts; and the ask to comment goes on screen at the end, because
// the person asked for it. SOCIA's first cut grouped the clips by dish (1 for both pastas, 3 for four pizzas), drew
// the numbers as small text bars, and moved the comment ask into the post caption. Pure.

import { timeline } from "./timeline";
import { MAX_SCENES, type EdlScene } from "./scenes";
import { END_CARD_SEC } from "./teach";
import type { Edl } from "./types";

/** The most shots that get a number: one number graphic each, and a cut holds this many graphics. */
export const NUMBERED_MAX = MAX_SCENES;
/** A number leaves this long before its shot ends, so it never flashes over the next one. */
const NUMBER_LEAD_OUT = 0.15;
/** The shortest a number stays up. */
const NUMBER_MIN_SEC = 0.6;
/** The closing ask to comment, in SOCIA's words, when the person asked for one but gave no line for it. */
export const COMMENT_LINE = "Comment your favorite number";

const lower = (s: string | null | undefined) => (s ?? "").toLowerCase();
const RANGE = /\b(?:1|one)\s*(?:to|through|thru|-|–)\s*(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\b/;

/** Whether the person asked for a number on each clip (or shot, dish, option): "number each clip 1 through 6", "an animation number of one to three for each clip". */
export function asksNumberEach(words: string | null | undefined): boolean {
  const w = lower(words);
  if (!/\bnumber(?:s|ed|ing)?\b/.test(w)) return false;
  return /\b(?:each|every)\s+(?:of\s+the\s+)?(?:clips?|shots?|ones?|dish(?:es)?|options?|items?|videos?|parts?)\b/.test(w) || /\bnumber(?:s|ed)?\s+(?:out\s+|them\s+|each\s+)?/.test(w) && RANGE.test(w);
}

/** Whether the person asked viewers to comment which one they like. */
export function asksComment(words: string | null | undefined): boolean {
  const w = lower(words);
  return /\bcomments?\b/.test(w) && /\b(?:favou?rite|which\s+one|pick|vote|choose|best)\b/.test(w);
}

/** A line that is only a number ("1", "#2", "3."): the model's own numbering, replaced here. */
const NUMBER_ONLY = /^\s*#?\d{1,2}[.)]?\s*$/;
/** A line that already asks for a comment. */
const ASKS_COMMENT = /\bcomment/i;

/**
 * The cut with one number on each shot, 1 to N in order, when the person asked for it; and their ask to comment on
 * screen over the last shot when they asked for that and no line says it yet. Untouched otherwise.
 */
export function numberEachShot(edl: Edl, person: string | null | undefined): Edl {
  if (!asksNumberEach(person)) return edl;
  const spans = timeline(edl).segments;
  if (spans.length < 2 || spans.length > NUMBERED_MAX) return edl;
  const total = timeline(edl).durationSec;
  const cardAt = edl.endCard ? total - END_CARD_SEC : total;
  const numbers = placeNumbers(edl);
  if (!numbers) return edl;
  // The model's own number lines and number key go: the graphics say it, one per shot.
  let text = edl.text.filter((t) => !NUMBER_ONLY.test(t.text));
  const notes = edl.notes.filter((n) => !/\bnumber key\b/i.test(n));
  notes.push(`Numbered every shot 1 to ${numbers.length} in the order it is seen, one number each, so viewers can comment theirs.`);
  // With every shot numbered, any ask to comment ("then make a comment") is the viewers' comment.
  if (/\bcomments?\b/i.test(person ?? "") && !text.some((t) => ASKS_COMMENT.test(t.text))) {
    const last = spans[spans.length - 1];
    const at = r2(Math.max(last.startSec, Math.min(last.startSec + 0.3, cardAt - 1.5)));
    const end = r2(Math.min(total, cardAt));
    if (end - at >= 1) {
      text = [...text, { id: "ask", at, end, text: COMMENT_LINE, role: "cta", presetId: "caption_bar" }];
      notes.push(`Put your ask to comment on screen over the last shot: “${COMMENT_LINE}”.`);
    }
  }
  text = text.sort((a, b) => a.at - b.at);
  return { ...edl, text, notes, scenes: numbers };
}

/** Whether a cut already carries one number graphic on every shot: SOCIA adds no pictures over those. */
export function numbersEveryShot(edl: Edl): boolean {
  const n = timeline(edl).segments.length;
  const counters = (edl.scenes ?? []).filter((s) => s.kind === "counter" && /^\d{1,2}$/.test(s.text));
  return n >= 2 && counters.length === n && counters.every((c, i) => c.text === String(i + 1));
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** One number graphic per shot, 1 to N, each from the moment its shot comes on until the next one does; null when a shot is too short to hold one. */
function placeNumbers(edl: Edl): EdlScene[] | null {
  const t = timeline(edl);
  const spans = t.segments;
  const cardAt = edl.endCard ? t.durationSec - END_CARD_SEC : t.durationSec;
  const out: EdlScene[] = [];
  for (let i = 0; i < spans.length; i++) {
    const at = r2(spans[i].startSec);
    // Until the next shot comes on (during a dissolve too), so each number belongs to one shot.
    const next = i + 1 < spans.length ? spans[i + 1].startSec - NUMBER_LEAD_OUT : t.durationSec;
    const dur = r2(Math.min(next, cardAt) - at);
    if (dur < NUMBER_MIN_SEC) return null;
    out.push({ id: `g${i + 1}`, kind: "counter", key: "", atSec: at, dur, text: String(i + 1) });
  }
  return out;
}

/** After the joins change (a theme's transitions move where shots start), the numbers move with their shots. */
export function realignNumbers(edl: Edl): Edl {
  if (!numbersEveryShot(edl)) return edl;
  const placed = placeNumbers(edl);
  return placed ? { ...edl, scenes: placed } : edl;
}
