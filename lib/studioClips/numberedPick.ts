// "Pick your favourite" videos (Noah, 2026-12-11, the pasta and pizza cut): the person asks for a number on each clip
// and for viewers to comment which one they like. Every clip in the cut is an option, so each gets its own number, 1 to
// N in the order it is first seen, as a still number graphic over its shot; and their ask to comment goes on screen
// over the last shot, because they asked for it. SOCIA's first cut grouped the clips by dish (1 for both pastas, 3 for
// four pizzas), drew the numbers as small text bars, and moved the comment ask into the post caption.
// Run last in a build (lib/studioClips/server.ts), once the clips SOCIA adds, the joins and the theme are final. Pure.
// No import from scenes.ts or themes/: this module is imported by the build only, never in a cycle with them.

import { timeline, type TimelineSegment } from "./timeline";
import { MAX_TEXT_LAYERS } from "@/lib/textPresets";
import { END_CARD_SEC } from "./teach";
import type { EdlScene } from "./scenes";
import type { Edl } from "./types";

/** The most numbers: one graphic each, and a cut holds six graphics (scenes.ts MAX_SCENES). */
export const NUMBERED_MAX = 6;
/** A number leaves this long before the next shot comes on, so it never flashes over it. */
const NUMBER_LEAD_OUT = 0.15;
/** The shortest a number stays up: the shortest graphic a cut keeps (scenes.ts sanitizeScenes). */
const NUMBER_MIN_SEC = 0.8;
/** The longest a counter graphic stays up (scenes.ts sanitizeCard). */
const NUMBER_MAX_SEC = 5;
/** The closing ask to comment, in SOCIA's words, when the person asked for one. */
export const COMMENT_LINE = "Comment your favorite number";

const lower = (s: string | null | undefined) => ` ${(s ?? "").toLowerCase().replace(/\s+/g, " ")} `;
const NUM = "(?:\\d{1,2}|one|two|three|four|five|six)";
const RANGE = new RegExp(`\\b${NUM}\\s*(?:to|through|thru|-|–)\\s*${NUM}\\b|\\b1\\s*,\\s*2\\s*,\\s*3\\b`);
const EACH = "(?:each|every)\\s+(?:one\\s+of\\s+the\\s+|of\\s+the\\s+)?(?:clips?|shots?|dish(?:es)?|options?|items?|ones?)\\b";

/**
 * Whether the person asked for a number on each clip: "an animation number of one to three for each clip", "number out
 * each clip 1 through 6", "label each clip 1 to 6", "put 1, 2, 3 on each clip". Not a phone number, "any number of
 * clips" or a number of something.
 */
export function asksNumberEach(words: string | null | undefined): boolean {
  const w = lower(words)
    .replace(/\b(?:phone|page|order|table|house|street|whatsapp|contact)\s+number\b/g, " ")
    .replace(/\b(?:any|a|the|small|large|big|huge|certain)\s+number\s+of\b/g, " ")
    .replace(/\bnumber\s+of\s+(?!one\b|two\b|three\b|four\b|five\b|six\b|\d)/g, " ");
  // "number(s)" with "each clip" close after it, in the same sentence.
  if (new RegExp(`\\bnumber(?:s|ed|ing)?\\b[^.?!]{0,45}\\b(?:for|on|over|to|in)\\s+${EACH}`).test(w)) return true;
  // "number out / number each / number them / number the clips", with a run of numbers close by.
  if (/\bnumber(?:ed)?\s+(?:out\s+|them\b|each\b|every\b|all\b|the\s+(?:clips|shots|dishes)\b)/.test(w) && RANGE.test(w)) return true;
  // "label each clip 1 to 6", "put 1, 2, 3 on each clip".
  return new RegExp(`\\b(?:label|put|add|show)\\b[^.?!]{0,30}${EACH}[^.?!]{0,20}${RANGE.source}|\\b(?:label|put|add|show)\\b[^.?!]{0,10}(?:${RANGE.source})[^.?!]{0,20}\\b(?:on|over)\\s+${EACH}`).test(w);
}

/** Whether the person asked viewers to comment ("so they can comment", "then make a comment"), and not the opposite. */
export function asksComment(words: string | null | undefined): boolean {
  const w = lower(words);
  if (!/\bcomments?\b/.test(w)) return false;
  return !/\b(?:don'?t|do not|no|without|never|skip)\b[^.?!]{0,25}\bcomments?\b/.test(w);
}

/** A line that is only a number ("1", "#2", "3."): the model's own numbering, replaced here. */
const NUMBER_ONLY = /^\s*#?\d{1,2}[.)]?\s*$/;
const ASKS_COMMENT = /\bcomment/i;

/** The cut's shots as the viewer counts them: pieces of one clip back to back (a jump cut) are one shot. */
function shotsOf(segs: TimelineSegment[]): { clipId: string; startSec: number }[] {
  const out: { clipId: string; startSec: number }[] = [];
  for (const s of segs) if (!out.length || out[out.length - 1].clipId !== s.clipId) out.push({ clipId: s.clipId, startSec: s.startSec });
  return out;
}

/**
 * The cut with one number on each shot, 1 to N in the order seen (a clip seen twice keeps its number), when the person
 * asked for it; their ask to comment on screen over the last shot when they asked for that and neither a line nor the
 * ending card says it. Untouched otherwise, and untouched when a shot is too short to hold its number.
 */
export function numberEachShot(edl: Edl, person: string | null | undefined): Edl {
  if (!asksNumberEach(person)) return edl;
  const t = timeline(edl);
  const shots = shotsOf(t.segments);
  if (shots.length < 2 || shots.length > NUMBERED_MAX) return edl;
  const cardAt = edl.endCard ? t.durationSec - END_CARD_SEC : t.durationSec;
  // A line near the top (the opening line) would sit under the numbers: then they go in the lower half, where no
  // captions are (2026-12-11: the "1" card covered "Which one is your favorite?").
  const topLine = edl.text.some((x) => !NUMBER_ONLY.test(x.text) && (x.slot ? x.slot === "top" : x.role === "opening"));
  const captionsOn = Boolean(edl.captions && !edl.captionsOff);
  // Not when a line sits in the middle of the frame: the lower half would put the number on it.
  const middleLine = edl.text.some((x) => x.slot === "middle" || (!x.slot && (x.presetId === "step_label" || x.presetId === "chapter" || x.presetId === "big_stat")));
  const place = topLine && !captionsOn && !middleLine ? ("lower" as const) : undefined;
  const numberOf = new Map<string, number>();
  const numbers: EdlScene[] = [];
  for (let i = 0; i < shots.length; i++) {
    const n = numberOf.get(shots[i].clipId) ?? numberOf.size + 1;
    numberOf.set(shots[i].clipId, n);
    const at = r2(shots[i].startSec);
    // Until the next shot comes on (during a dissolve too), so each number belongs to one shot.
    const next = i + 1 < shots.length ? shots[i + 1].startSec - NUMBER_LEAD_OUT : t.durationSec;
    const dur = r2(Math.min(next, cardAt, at + NUMBER_MAX_SEC) - at);
    if (dur < NUMBER_MIN_SEC) return edl;
    numbers.push({ id: `g${i + 1}`, kind: "counter", key: "", atSec: at, dur, text: String(n), still: true, plain: true, ...(place ? { place } : {}) });
  }
  // The model's own number lines and number key go: the graphics say it, one per shot. Other graphics would sit on
  // top of the numbers, so the numbers are the cut's graphics.
  let text = edl.text.filter((x) => !NUMBER_ONLY.test(x.text));
  const notes = edl.notes.filter((x) => !/\bnumber key\b/i.test(x));
  notes.push(`Numbered every clip 1 to ${numberOf.size} in the order it is seen, one number each, so viewers can comment theirs.`);
  const saidAlready = text.some((x) => ASKS_COMMENT.test(x.text)) || ASKS_COMMENT.test(edl.endCard?.cta ?? "") || ASKS_COMMENT.test(edl.cta ?? "");
  if (asksComment(person) && !saidAlready) {
    const last = shots[shots.length - 1];
    const at = r2(Math.max(last.startSec, Math.min(last.startSec + 0.3, cardAt - 1.5)));
    const end = r2(cardAt);
    if (end - at >= 1) {
      // In the place of the last plain line when the cut already has as many lines as it keeps (edl.ts MAX_TEXT_LAYERS).
      if (text.length >= MAX_TEXT_LAYERS) { const drop = text.map((y) => y.role).lastIndexOf("mid"); text = text.filter((_, k) => k !== drop); }
      text = [...text, { id: "ask", at, end, text: COMMENT_LINE, role: "cta", presetId: "caption_bar" }];
      notes.push(`Put your ask to comment on screen over the last shot: “${COMMENT_LINE}”.`);
    }
  }
  text = text.sort((a, b) => a.at - b.at);
  // The post's ask that names the numbers ("Comment 1, 2 or 3 for your favorite") names the right ones.
  const cta = edl.cta && /\bcomment/i.test(edl.cta) && /\b\d\b[^.]*\bor\b[^.]*\b\d\b/.test(edl.cta) ? `Comment your favorite, 1 to ${numberOf.size}` : edl.cta;
  return { ...edl, text, notes, cta, scenes: numbers };
}

/** Whether a cut carries the numbers the person asked for, one on every shot: SOCIA adds no pictures over those. */
export function numbersEveryShot(edl: Edl): boolean {
  const shots = shotsOf(timeline(edl).segments).length;
  const still = (edl.scenes ?? []).filter((s) => s.kind === "counter" && s.still);
  return shots >= 2 && still.length === shots;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
