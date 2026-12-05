// A planned video's shots as the storyboard shows them (Noah, 2026-12-05: a text storyboard, "a premium digital
// video director", no drawings, no new AI calls). Everything here is read from what the plan already holds: each
// beat's own words, and the post's filming direction and editing notes placed on the shot they talk about. Nothing
// is added: a shot shows only the parts its words give, and notes that fit no one shot stay with the whole video.
// Pure and browser-safe.

import type { PlanBeat } from "./schema";
import { MOVE_LABEL, shotMove } from "./shotMove";

export type ShotDetail = {
  /** What is on screen, without the words shown on it (those are `onScreen`). */
  film: string;
  /** The camera move the shot's words name, as a short label ("Push in"); null when they name none. */
  move: string | null;
  /** The framing the words name ("Close-up, chest height"); null when they name none. */
  framing: string | null;
  /** The filming direction written for this shot, as the plan wrote it. */
  camera: string[];
  /** Words written on screen, quoted in the shot's description. */
  onScreen: string | null;
  /** The words to say or show in this beat, as the plan wrote them. */
  words: string | null;
  editing: string[];
  audio: string[];
};

export type ShotPlanText = {
  shots: ShotDetail[];
  /** Filming direction that fits no single shot: it is for the whole video. */
  filming: string[];
  /** Editing notes that fit no single shot. */
  editing: string[];
};

const STOP = new Set(
  "the and with your from into that this then than them they their there each just very only also over onto under while when where which what will would should could have has had been being make made film filmed filming shot shots camera phone frame frames video clip clips first last next same one two three four five here keep take hold show shows shown looks look like about around through".split(" "),
);

function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** The content words of a text, lowercased and roughly stemmed. Pure. */
export function contentWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOP.has(raw)) continue;
    out.add(stem(raw));
  }
  return out;
}

/**
 * A note split into the parts it gives: at "Shot 1:", "Shot 2:" markers when it has them (the plan writes filming
 * direction shot by shot), otherwise sentence by sentence. Text before the first marker is a part of its own. Pure.
 */
export function noteParts(text: string | undefined | null): { text: string; shot: number | null }[] {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return [];
  const marker = /\bshots?\s+(\d{1,2})\s*[:.\-,]\s*/gi;
  const hits = [...t.matchAll(marker)];
  const tidy = (s: string) => {
    const x = s.trim().replace(/^[,;.\s]+/, "").replace(/[,;\s]+$/, "");
    return x ? x.charAt(0).toUpperCase() + x.slice(1) + (/[.!?]$/.test(x) ? "" : ".") : "";
  };
  if (hits.length) {
    const parts: { text: string; shot: number | null }[] = [];
    const lead = tidy(t.slice(0, hits[0].index));
    if (lead) parts.push({ text: lead, shot: null });
    hits.forEach((h, k) => {
      const end = k + 1 < hits.length ? hits[k + 1].index : t.length;
      const body = tidy(t.slice(h.index! + h[0].length, end));
      if (body) parts.push({ text: body, shot: Number(h[1]) });
    });
    return parts;
  }
  return t.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'])/).map((s) => ({ text: tidy(s), shot: null })).filter((p) => p.text);
}

/**
 * The shot a note part is about: the one whose words it clearly shares most. A part numbered "Shot N" goes to shot N
 * when its words agree, or when the note numbers as many shots as there are and its words point nowhere else (plans
 * number their direction loosely, so the number alone isn't trusted). Otherwise null: it is for the whole video. Pure.
 */
export function shotFor(part: { text: string; shot: number | null }, beats: PlanBeat[], numberedCount: number): number | null {
  const mine = contentWords(part.text);
  const scores = beats.map((b) => {
    const theirs = contentWords(`${b.label} ${b.show}`);
    let n = 0;
    for (const w of mine) if (theirs.has(w)) n++;
    return n;
  });
  const best = Math.max(0, ...scores);
  const at = scores.indexOf(best);
  const second = Math.max(0, ...scores.filter((_, k) => k !== at));
  // Clearly about one shot: two or more words shared, and at least two more than any other shot shares.
  if (best >= 2 && best - second >= 2) return at;
  const n = part.shot;
  if (n == null || n < 1 || n > beats.length) return null;
  // Its number, when its words agree (the shot it names shares the most, alone) or the note numbers every shot.
  if (scores[n - 1] >= 1 && scores[n - 1] === best && best > second) return n - 1;
  if (numberedCount === beats.length && best < 2) return n - 1;
  return null;
}

const ON_SCREEN = /[,;]?\s*(?:with\s+)?(?:the\s+)?(?:on-?screen\s+)?(?:text|caption|title|words?)(?:\s+on\s+screen)?\s*[:,]?\s*(['"‘“])(.+?)['"’”](?=[\s.,;!?)]|$)/i;

/** The words a shot's description quotes as shown on screen, and the description without them. Pure. */
export function splitOnScreen(show: string): { film: string; onScreen: string | null } {
  const m = ON_SCREEN.exec(show);
  if (!m) return { film: show.trim(), onScreen: null };
  const film = (show.slice(0, m.index) + show.slice(m.index + m[0].length)).replace(/\s+([.,;!?])/g, "$1").replace(/[,;\s]+$/, "").trim();
  const words = m[2].trim();
  return { film: film ? (/[.!?]$/.test(film) ? film : `${film}.`) : show.trim(), onScreen: words || null };
}

const FRAMING: [RegExp, string][] = [
  [/\b(extreme )?close[- ]?ups?\b|\bclose on\b|\btight (shot|on|close)\b|\bmacro\b|\bdetail shot\b/i, "Close-up"],
  [/\bmedium( close)? shot\b|\bwaist[- ]up\b|\bchest[- ]up\b/i, "Medium shot"],
  [/\bwide( shot)?\b|\bfull[- ]body\b|\bestablishing\b/i, "Wide shot"],
  [/\btop[- ]down\b|\boverhead\b|\bbird'?s[- ]eye\b|\bflat ?lay\b/i, "Top-down"],
  [/\blow[- ]angle\b/i, "Low angle"],
  [/\bhigh[- ]angle\b/i, "High angle"],
  [/\b(chest|eye|waist|hip|table|counter|shoulder) (height|level)\b/i, "$1 height"],
  [/\bselfie\b|\bfront camera\b/i, "Selfie"],
  [/\bvertical\b|\b9:16\b/i, "Vertical"],
];

/** The framing a shot's words name, as short labels joined; null when they name none. Pure. */
export function framingOf(text: string): string | null {
  const found: string[] = [];
  for (const [re, label] of FRAMING) {
    const m = re.exec(text);
    if (!m) continue;
    const l = label.includes("$1") ? label.replace("$1", m[1].toLowerCase()) : label;
    if (!found.some((f) => f.toLowerCase() === l.toLowerCase())) found.push(found.length ? l.charAt(0).toLowerCase() + l.slice(1) : l.charAt(0).toUpperCase() + l.slice(1));
  }
  return found.length ? found.join(", ") : null;
}

/** Moves the shared drawing set doesn't name but plans often write. */
const MORE_MOVES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/\bslid(?:e|es|ing)\b[^.]*?\b(left|right)\b/i, (m) => `Slide ${m[1].toLowerCase()}`],
  [/\b(?:camera|phone) follows?\b|\bfollow(?:s|ing)? (?:the|it|its)\b/i, () => "Follow"],
];

const AUDIO = /\b(music|sound|sounds|audio|voice ?over|voice|song|track|beat|sfx|silence|crunch|sizzle)\b/i;

/**
 * Every shot's detail and the notes for the whole video, from the beats and the post's direction and editing as
 * the plan wrote them. Pure.
 */
export function shotPlanText(beats: PlanBeat[], post: { direction?: string; editing?: string }): ShotPlanText {
  const shots: ShotDetail[] = beats.map((b) => {
    const { film, onScreen } = splitOnScreen(b.show);
    return { film, move: null, framing: null, camera: [], onScreen, words: b.say?.trim() || null, editing: [], audio: [] };
  });
  const filming: string[] = [];
  const editing: string[] = [];

  const dir = noteParts(post.direction);
  const dirNumbered = dir.filter((p) => p.shot != null).length;
  for (const p of dir) {
    const k = shotFor(p, beats, dirNumbered);
    if (k == null) filming.push(p.text);
    else shots[k].camera.push(p.text);
  }
  const ed = noteParts(post.editing);
  const edNumbered = ed.filter((p) => p.shot != null).length;
  for (const p of ed) {
    const k = shotFor(p, beats, edNumbered);
    if (k == null) editing.push(p.text);
    else (AUDIO.test(p.text) ? shots[k].audio : shots[k].editing).push(p.text);
  }

  beats.forEach((b, k) => {
    const words = `${b.show} ${shots[k].camera.join(" ")}`;
    const move = shotMove(words);
    // Close-ups and words on screen are framing and text, shown as such; "still" means no move was named.
    let label = move === "still" || move === "close" || move === "text" ? null : MOVE_LABEL[move];
    for (const [re, name] of MORE_MOVES) {
      if (label) break;
      const m = re.exec(words);
      if (m) label = name(m);
    }
    shots[k].move = label;
    shots[k].framing = framingOf(words);
  });
  return { shots, filming, editing };
}

/** The short label a storyboard card carries for its shot: the move, else the framing; null when neither is named. Pure. */
export function cardLabel(s: ShotDetail): string | null {
  return s.move ?? s.framing?.split(", ")[0] ?? null;
}

/** 0:03 style. Pure. */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
