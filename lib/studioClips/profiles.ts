// Editing styles by the kind of video (Noah's editing playbook, 2026-11-10,
// phase 4: "a professional editor doesn't edit a restaurant video the same way
// they edit a software tutorial"). Each style sets the numbers the rest of the
// editor works to: how long shots run (pacing.ts), how shots join (joins.ts),
// how tightly speech is trimmed (speech.ts), and what the editing model is
// told (analysis.ts). They are starting points: the person can make the cut
// again in another style. Pure, unit-tested (profiles.test.ts).

import { asHookPair, asStepLabel, becomesStepLabel } from "@/lib/textPresets";
import { findMistakes } from "./speech";
import { findTakes } from "./takes";
import type { EdlText, TranscriptWord } from "./types";

export type EditStyleId = "process" | "talking" | "demo" | "energetic" | "calm";

export type EditStyle = {
  id: EditStyleId;
  label: string;
  /** what the style does, in one line for the editor */
  summary: string;
  /** pacing numbers that differ from the defaults (lib/studioClips/pacing.ts PACING) */
  pacing: { openerMaxSec: number; silentMaxSec: number; followMaxSec: number; speechMaxSec: number; endingMinSec: number; averageCutSec: readonly [number, number] };
  /** how two shots join when nobody is talking across the join */
  joins: "dissolve" | "cut";
  /** how much of each pause is kept (lib/studioClips/speech.ts) */
  speech: "tight" | "natural";
  /** what the editing model is told, on top of its general rules */
  prompt: string;
  /**
   * How on-screen words are set: "hook" (a designed opening line, the Hook
   * Pair) or "labels" (small step labels, as the food Reels that work do:
   * 2026-11-11 food study, docs/studio/edit-references.md).
   */
  text: "hook" | "labels";
};

export const EDIT_STYLES: Record<EditStyleId, EditStyle> = {
  process: {
    id: "process", label: "Food and process",
    summary: "The finished thing first, the making in order, the real sound of the work, one designed line of text, the finished thing again.",
    pacing: { openerMaxSec: 5, silentMaxSec: 5, followMaxSec: 3, speechMaxSec: 10, endingMinSec: 1.5, averageCutSec: [1, 4] },
    joins: "dissolve", speech: "tight", text: "hook",
    prompt: "Food and process, the way the food Reels that work are cut. Either ONE satisfying action shown whole (a slice pulled, a cheese pull, the knife through a crust: one or two shots, never chopped up), or a process: open on the finished thing for 1 to 2 seconds, then the making in the order it happens, one step a shot, slow steps may hold while the end speeds up, and close on the finished thing again from a different moment. Steps filmed from a camera that doesn't move can follow each other as jump cuts at least 1 second apart, so the dish builds up like stop motion. Keep the real sound of the work. Text: at most two text moments in the whole video, never a label on every shot and no reaction line: the hook in the shape the text rule gives, naming the dish or the moment, and optionally one closing line on the payoff.",
  },
  talking: {
    id: "talking", label: "Talking to camera",
    summary: "The words carry it: whole sentences, hard cuts between thoughts, pauses tightened, captions.",
    pacing: { openerMaxSec: 5, silentMaxSec: 4, followMaxSec: 3, speechMaxSec: 15, endingMinSec: 1.5, averageCutSec: [1.5, 8] },
    joins: "cut", speech: "tight", text: "hook",
    prompt: "Talking to camera: the words carry the video. Open on the strongest line, keep whole sentences, cut between thoughts, drop repeated points, and use other footage only to show what is being said. No reaction text: the captions carry the words.",
  },
  demo: {
    id: "demo", label: "Product demo or how-to",
    summary: "The problem, then each step held long enough to see what changed; hard cuts, natural pauses.",
    pacing: { openerMaxSec: 5, silentMaxSec: 7, followMaxSec: 3, speechMaxSec: 15, endingMinSec: 2, averageCutSec: [2, 7] },
    joins: "cut", speech: "natural", text: "hook",
    prompt: "Product demo or how-to: open on the result or the problem, never a logo; then show it working step by step, holding each step 2 to 5 seconds so the viewer can see what changed; end on the result. Text names the step, in a few words.",
  },
  energetic: {
    id: "energetic", label: "Fast and energetic",
    summary: "Quick hard cuts on the action, peak motion first, building to the biggest moment.",
    pacing: { openerMaxSec: 3, silentMaxSec: 3, followMaxSec: 2.5, speechMaxSec: 8, endingMinSec: 1.5, averageCutSec: [0.6, 2.5] },
    joins: "cut", speech: "tight", text: "hook",
    prompt: "Fast and energetic: cut quickly, 0.6 to 2 seconds a shot, always on the action; open on peak motion, build to the biggest moment, and end on a strong frame.",
  },
  calm: {
    id: "calm", label: "Calm and premium",
    summary: "Fewer, longer shots with slow reveals, a soft dissolve where time passes; restrained text.",
    pacing: { openerMaxSec: 6, silentMaxSec: 7, followMaxSec: 7, speechMaxSec: 12, endingMinSec: 2.5, averageCutSec: [2.5, 6] },
    joins: "dissolve", speech: "natural", text: "hook",
    prompt: "Calm and premium: fewer, longer shots of 2.5 to 6 seconds, slow reveals, no hype words, at most one line of text in the hook shape the text rule gives, and end on the most beautiful frame.",
  },
};

/**
 * On-screen words as this edit's style sets them: in a label style (food and
 * process, calm) the opening and middle lines become small Step Labels, on one
 * line and shortened only at a whole word; calls to action keep their label.
 */
export function textForStyle<E extends { editStyle?: unknown; text: EdlText[]; style?: { textBox?: string } | null }>(edl: E): E {
  if (styleOf(edl.editStyle).text !== "labels") {
    // The clean look: a one-line opening title is set as a Hook Pair (bold line, big italic key word).
    if (edl.style?.textBox === "outline") return edl;
    let changed = false;
    const text = edl.text.map((t) => {
      if (t.role !== "opening" || (t.presetId ?? "hook_title") !== "hook_title") return t;
      const pair = asHookPair(t.text);
      if (!pair) return t;
      changed = true;
      return { ...t, text: pair, presetId: "hook_pair" as const };
    });
    return changed ? { ...edl, text } : edl;
  }
  const text = edl.text.map((t) => {
    if (!becomesStepLabel(t.presetId ?? (t.role === "cta" ? "callout_box" : "caption_bar"))) return t;
    const l = asStepLabel(t.text);
    // A label sits in the middle, its own place, so a slot meant for the old look goes.
    const rest: EdlText = { ...t };
    delete rest.slot;
    return { ...rest, text: l.text, presetId: "step_label" as const, ...(l.shortened || t.shortened ? { shortened: true as const } : {}) };
  });
  return { ...edl, text };
}

export const EDIT_STYLE_IDS = Object.keys(EDIT_STYLES) as EditStyleId[];
export const isEditStyle = (v: unknown): v is EditStyleId => typeof v === "string" && v in EDIT_STYLES;
export const styleOf = (id: unknown): EditStyle => EDIT_STYLES[isEditStyle(id) ? id : "process"];

/** Footage this quiet has nobody talking in it. */
const SILENT_SHARE = 0.1;
/** Words a prompt uses to rule something out ("no speech", "nobody talks", "without a voiceover"). */
const NEGATED = /\b(no|without|not any|zero)\s+(speech|talking|talk|dialogue|voice ?over|narration|words spoken)\b|\b(nobody|no one|no-one)\s+(talks|speaks|is talking|is speaking)\b/g;

/** Footage that is mostly someone talking: this share of it has words. */
export const TALKING_SHARE = 0.4;

const ASKED: [EditStyleId, RegExp][] = [
  ["demo", /\b(demo|tutorial|how[- ]to|walk ?through|step[- ]by[- ]step|screen ?record\w*|show (how|the app|the product))\b/],
  ["talking", /\b(talking head|talk(ing)? to (the )?camera|podcast|interview|vlog|my (story|thoughts)|speech|my talk)\b/],
  ["energetic", /\b(hype|energetic|high energy|fast[- ]paced|fast edit|montage|workout|game ?day|party)\b/],
  ["calm", /\b(calm|luxury|luxurious|premium|elegant|slow|aesthetic|relaxing|serene)\b/],
  ["process", /\b(making|being made|process|behind the scenes|recipe|prep|how we make)\b/],
];

const NICHE: [EditStyleId, RegExp][] = [
  ["energetic", /\b(gym|fitness|crossfit|sports?|dance|club|nightlife|events?|boxing|martial|athlet\w*|trainer)\b/],
  ["calm", /\b(spa|hotel|real estate|realtor|interior\w*|jewel\w*|boutique|wedding|florist|luxury|villa|resort)\b/],
  ["demo", /\b(software|saas|app|apps|tech|platform|tool|gadget\w*)\b/],
  ["process", /\b(restaurant|food|pizza\w*|bakery|cafe|café|coffee|barber\w*|tattoo|nails?|craft\w*|kitchen|chef|bar|catering|cake\w*)\b/],
];

/**
 * What a style choice rests on, strongest first: the person's own words; what was measured in the footage; the kind
 * of business (a guess: a restaurant can post an interview, a software company a cinematic video); nothing at all.
 * The two weak ones are said as what they are in the cut's notes, never as if the footage had decided.
 */
export type StyleBasis = "asked" | "footage" | "niche" | "default";
export type StylePick = { id: EditStyleId; why: string; basis?: StyleBasis; /** clips whose speech had not been read when the style was chosen */ unread?: number };

/**
 * The style a cut is edited in: what the person asked for, then whether the
 * footage is mostly someone talking, then the account's niche, then food and
 * process (how most of SOCIA's small businesses film).
 *
 * `brief` must be the person's own words and nothing else. The text SOCIA adds for the model (its general guide for
 * a cut, the account's style lines) is not something the person asked for: until 2026-11-29 it was passed in here
 * with the prompt, and the guide's own sentence "then show the making in the order it happens" matched the
 * food-and-process words below, so every video made on the one-screen editor was "food and process because your
 * prompt asked for it", whatever was in the footage.
 */
export function pickStyle(a: { brief?: string | null; niche?: string | null; speechShare: number }): StylePick {
  // "No speech in the clips" names speech to rule it out (the prompt improver writes it): negations don't count.
  const brief = (a.brief ?? "").toLowerCase().replace(NEGATED, " ");
  for (const [id, re] of ASKED) {
    if (!re.test(brief)) continue;
    // Footage nobody talks in is never cut as talking to camera, whatever word the prompt used (2026-11-12 launch test).
    if (id === "talking" && a.speechShare < SILENT_SHARE) continue;
    return { id, why: "your prompt asked for it", basis: "asked" };
  }
  // The footage decides before the kind of business does. A talking video is a talking video whoever posts it: until
  // 2026-11-29 a tech account's talking footage became "product demo" from the word "app" in its niche.
  if (a.speechShare >= TALKING_SHARE) return { id: "talking", why: "the speech in your clips can carry the video", basis: "footage" };
  const niche = (a.niche ?? "").toLowerCase();
  const nicheStyle = NICHE.find(([, re]) => re.test(niche))?.[0];
  // Neither of these two is a reading of the footage, and the note says so.
  if (nicheStyle) return { id: nicheStyle, why: "of the kind of business this is (the footage did not decide it)", basis: "niche" };
  return { id: "process", why: "nothing in your prompt or the speech pointed to another style", basis: "default" };
}

/** The share of the footage in which someone is speaking, 0..1, from the transcripts' word timings. */
export function speechShare(clips: { durationSec: number; words: { startMs: number; endMs: number }[] | null | undefined }[]): number {
  const total = clips.reduce((a, c) => a + Math.max(0, c.durationSec), 0);
  if (!total) return 0;
  const spoken = clips.reduce((a, c) => a + (c.words ?? []).reduce((b, w) => b + Math.max(0, w.endMs - w.startMs) / 1000, 0), 0);
  return Math.min(1, spoken / total);
}

/** The length a video is taken to be when nobody said one: the middle of what SOCIA makes by default. */
const USUAL_VIDEO_SEC = 20;

/**
 * The length the person asked for the video, or null. A number of seconds counts only with a sign that it is the
 * video's length: what follows it ("a 14 second video", "a 30s reel", "20 seconds long", "30 seconds in total") or
 * what leads to it ("make it 30s", "keep it under 30 seconds", "about 15 seconds", "I want 1 min 30 sec"). A time
 * without one is left alone, because it is usually a moment or a part ("at 5 seconds", "hold 3 seconds on the
 * logo", "show the logo for 10 seconds", "5 second clips", "a 10s intro", "a pause longer than 0.1 seconds"). Of
 * several lengths, the longest is the video's.
 * Limits, kept on purpose: it reads words, not meaning. "The video is 2 min long, make it 30 seconds" reads as 120.
 * A reading that is too long only loses the gain of measuring speech against the video (styleForFootage falls back
 * to the footage); it never changes the cut's length.
 * (lib/studioClips/creative.ts reads a length too, to light a chip on the screen: it snaps to the chips' values.)
 */
export function askedSeconds(brief: string | null | undefined): number | null {
  const src = brief ?? "";
  let best: number | null = null;
  const take = (sec: number) => { if (sec >= 5 && sec <= 600 && (best == null || sec > best)) best = Math.round(sec); };
  const LEADS = /\b(make it|keep it|cut it to|trim it to|down to|about|around|roughly|under|less than|no longer than|no more than|at most|up to|max|maximum|maximum of|max of|length of|i want|should be|should run|runs|lasts)\s+(?:a\s+|an\s+|about\s+|around\s+|just\s+|only\s+)?$/i;
  const TAILS = /^\s*(?:long\b|in total\b|total\b|max\b|tops\b|or (?:less|under|shorter)\b|(?:vertical\s+|short\s+|quick\s+)?(?:video|reel|short|tiktok|clip|cut|edit|ad|version|montage|recap|teaser|trailer|story)\b)/i;
  // A moment in the footage, a hold, or a rule about pauses and shots: never the length, whatever follows.
  const MOMENT = /\b(at|from|after|until|by|first|last|every|within|hold|holds|held|wait|waits|linger|lingers|freeze|stay|stays)\s+(for\s+)?(the\s+|a\s+|about\s+)?$/i;
  const RULE = /\b(pauses?|gaps?|silences?|shots?|clips?|cuts?)\b[^.,;]{0,12}\b(than|over|under)\s+$/i;
  const re = /(?<![\d.:])(?:(\d{1,2})[\s-]*(?:min|mins|minutes?)\s*(?:and\s*)?(\d{1,2})[\s-]*(?:s|sec|secs|seconds?)\b|(\d{1,3}(?:\.\d{1,2})?)(?:\s*(?:to|-|–)\s*(\d{1,3}(?:\.\d{1,2})?))?[\s-]*(s|sec|secs|seconds?|min|mins|minutes?)\b)/gi;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const lead = src.slice(Math.max(0, m.index - 28), m.index);
    const tail = src.slice(m.index + m[0].length, m.index + m[0].length + 24);
    if (MOMENT.test(lead) || RULE.test(lead)) continue;
    if (!LEADS.test(lead) && !TAILS.test(tail)) continue;
    take(m[1] ? Number(m[1]) * 60 + Number(m[2]) : Number(m[4] ?? m[3]) * (/^min/i.test(m[5]) ? 60 : 1));
  }
  return best;
}

type FootageClip = {
  id: string; position: number; durationSec: number; words: TranscriptWord[] | null | undefined;
  /** this clip has sound that has not been transcribed yet: its speech is unknown, not absent (a clip with no sound, or measured silent, is never transcribed and is not unread) */
  unread?: boolean;
};

/**
 * The seconds of speech in the footage that a video would actually use: what is left when the editor's own speech
 * edit has taken the retakes out. An earlier take or a restart inside a clip (lib/studioClips/speech.ts
 * findMistakes) and a whole clip that repeats another's line (lib/studioClips/takes.ts) are left out, so retakes
 * never make footage look more spoken than it is. It is the editor's own judgement of what a retake is, with its
 * limits: two clips that open with the same few words count as takes of one line.
 */
export function usableSpeechSec(clips: FootageClip[]): number {
  const repeats = findTakes(clips).repeats;
  let sec = 0;
  for (const c of clips) {
    if (repeats.has(c.id) || !c.words?.length) continue;
    const dropped = findMistakes(c.words).filter((m) => m.why === "retake" || m.why === "restart");
    for (const w of c.words) {
      const a = w.startMs / 1000, b = w.endMs / 1000;
      if (dropped.some((m) => a >= m.start - 0.05 && b <= m.end + 0.05)) continue;
      sec += Math.max(0, b - a);
    }
  }
  return sec;
}

/**
 * The editing style for this footage and this request: pickStyle, fed with what can be measured.
 *   typed    what the person typed, and nothing else: the only text in which a word can name a style
 *   videoSec the length asked for, from their words or the settings they chose (askedSeconds); the usual length otherwise
 * Speech is set against the length of the video being made, not against everything that was uploaded: silent clips
 * beside a talking one do not make it less of a talking video (one 27 second talking clip with two silent clips
 * measured 28% of the footage). A clip marked unread is unknown, and the pick says how many there were.
 */
export function styleForFootage(a: { typed?: string | null; videoSec?: number | null; niche?: string | null; clips: FootageClip[] }): StylePick {
  const total = a.clips.reduce((n, c) => n + Math.max(0, c.durationSec), 0);
  const videoSec = a.videoSec && a.videoSec > 0 ? a.videoSec : USUAL_VIDEO_SEC;
  const share = total ? Math.min(1, usableSpeechSec(a.clips) / Math.min(total, videoSec)) : 0;
  const pick = pickStyle({ brief: a.typed, niche: a.niche, speechShare: share });
  const unread = a.clips.filter((c) => c.unread).length;
  return unread && pick.basis !== "asked" ? { ...pick, unread } : pick;
}

/** The editing style each footage genre (lib/studioClips/houseStyle.ts HOUSE_GENRE_IDS) goes with; a genre with no entry says nothing about the style. */
export const GENRE_STYLE: Readonly<Record<"talking_head_reel" | "saas_demo" | "food_reel" | "food_reel_text_led" | "sports_montage", EditStyleId>> = { talking_head_reel: "talking", saas_demo: "demo", food_reel: "process", food_reel_text_led: "process", sports_montage: "energetic" };

/**
 * Two parts of SOCIA can describe the same video: this style choice, made before the cut, and the genre the editing
 * model gives the cut after looking at the footage (lib/studioClips/houseStyle.ts). When they disagree and the style
 * was not the person's own request, the cut's notes say so, in plain words, with what to do. It is not resolved here:
 * one decision step that reads the footage first is the roadmap's phase 6 (docs/editor/CREATIVE_DECISIONS.md).
 * Until then a disagreement is never silent.
 */
export function styleDisagreement(pick: StylePick, genre: string | null | undefined): string | null {
  const seen = genre && Object.prototype.hasOwnProperty.call(GENRE_STYLE, genre) ? GENRE_STYLE[genre as keyof typeof GENRE_STYLE] : undefined;
  if (!seen || seen === pick.id || pick.basis === "asked") return null;
  return `SOCIA's read of the footage and its editing style disagree: the footage looks like ${EDIT_STYLES[seen].label.toLowerCase()}, and it was edited as ${EDIT_STYLES[pick.id].label.toLowerCase()} because ${pick.why}. If that is wrong, make it again in another style.`;
}

/** One line for the cut's notes. */
export const styleNote = (pick: StylePick) => `SOCIA edited this as ${EDIT_STYLES[pick.id].label.toLowerCase()} because ${pick.why}. In that style: ${EDIT_STYLES[pick.id].summary.charAt(0).toLowerCase()}${EDIT_STYLES[pick.id].summary.slice(1)}${pick.unread ? ` The sound of ${pick.unread} clip${pick.unread === 1 ? "" : "s"} had not been transcribed when this was chosen.` : ""} Regenerate can make it again in another style.`;
