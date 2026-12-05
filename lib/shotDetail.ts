// A planned video's shots as the storyboard shows them (Noah, 2026-12-05: a text storyboard, "a premium digital
// video director", no drawings, no new AI calls). Everything here is read from what the plan already holds: each
// beat's own words, and the post's filming direction and editing notes placed on the shot they talk about. Nothing
// is added: a shot shows only the parts its words give, and notes that fit no one shot stay with the whole video.
// Pure and browser-safe.

import type { PlanBeat } from "./schema";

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

/** A note that isn't on a shot: for the whole video, or numbered for a shot this storyboard can't match. */
export type WholeNote = { text: string; shot: number | null; last: number | null };

export type ShotPlanText = {
  shots: ShotDetail[];
  /** Filming direction that fits no single shot, as written. */
  filming: WholeNote[];
  /** Editing notes that fit no single shot, as written. */
  editing: WholeNote[];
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

export type NotePart = { text: string; shot: number | null; last?: number };

/**
 * A note split into the parts it gives: at "Shot 1:" (or "Shots 1-3:") markers when it has them (the plan writes
 * filming direction shot by shot), otherwise sentence by sentence. A marker counts only where a part can begin (the
 * start, or after a sentence ends) and only with its colon, so "repeat the move from shot 1" stays inside its
 * sentence. Text before the first marker is a part of its own. Pure.
 */
export function noteParts(text: string | undefined | null): NotePart[] {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return [];
  const marker = /(?:^|(?<=[.!?;]\s))shots?\s+(\d{1,2})(?:\s*(?:-|–|to|and|&)\s*(\d{1,2}))?\s*:\s*/gi;
  const hits = [...t.matchAll(marker)];
  const tidy = (x0: string) => {
    const x = x0.trim().replace(/^[,;.\s]+/, "").replace(/[,;\s]+$/, "");
    return x ? x.charAt(0).toUpperCase() + x.slice(1) + (/[.!?]$/.test(x) ? "" : ".") : "";
  };
  const sentences = (x: string): NotePart[] => x.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'])/).map((y) => ({ text: tidy(y), shot: null })).filter((y) => y.text);
  if (!hits.length) return sentences(t);
  const parts: NotePart[] = sentences(t.slice(0, hits[0].index));
  hits.forEach((h, k) => {
    const end = k + 1 < hits.length ? hits[k + 1].index : t.length;
    const body = tidy(t.slice(h.index! + h[0].length, end));
    if (!body) return;
    const a = Number(h[1]);
    const b = h[2] ? Number(h[2]) : null;
    parts.push(b != null && b > a ? { text: body, shot: a, last: b } : { text: body, shot: a });
  });
  return parts;
}

/**
 * The shots a note part is about. A note that numbers exactly as many shots as there are is taken at its word. A
 * loosely numbered note (three "Shot N" parts for four shots, as plans write) is placed by the words a part clearly
 * shares with one shot, or by its number when its words agree. A range ("Shots 1-3") goes to each shot in it when
 * they all exist. Otherwise none: the part is shown as written, not on a shot. Pure.
 */
export function shotsFor(part: NotePart, beats: PlanBeat[], numberedCount: number): number[] {
  const n = part.shot;
  if (n != null && part.last != null) {
    return n >= 1 && part.last <= beats.length ? Array.from({ length: part.last - n + 1 }, (_, k) => n - 1 + k) : [];
  }
  if (n != null && numberedCount === beats.length && n >= 1 && n <= beats.length) return [n - 1];
  const mine = contentWords(part.text);
  const scores = beats.map((b) => {
    const theirs = contentWords(`${b.label} ${b.show}`);
    let c = 0;
    for (const w of mine) if (theirs.has(w)) c++;
    return c;
  });
  const best = Math.max(0, ...scores);
  const at = scores.indexOf(best);
  const second = Math.max(0, ...scores.filter((_, k) => k !== at));
  // Clearly about one shot: two or more words shared, and at least two more than any other shot shares.
  if (best >= 2 && best - second >= 2) return [at];
  if (n != null && n >= 1 && n <= beats.length && scores[n - 1] >= 1 && scores[n - 1] === best && best > second) return [n - 1];
  return [];
}

const ON_SCREEN = /[,;]?\s*(?:with\s+)?(?:the\s+)?(?:(?:on-?screen\s+)?(?:text|caption|title)(?:\s+on\s+screen)?|words?\s+on\s+screen)\s*[:,]?\s*(['"‘“])(.+?)['"’”](?=[\s.,;!?)]|$)/i;

/** The words a shot's description quotes as shown on screen, and the description without them. Pure. */
export function splitOnScreen(show: string): { film: string; onScreen: string | null } {
  const m = ON_SCREEN.exec(show);
  if (!m) return { film: show.trim(), onScreen: null };
  const film = (show.slice(0, m.index) + show.slice(m.index + m[0].length)).replace(/\s+([.,;!?])/g, "$1").replace(/[,;\s]+$/, "").trim();
  const words = m[2].trim();
  return { film: film ? (/[.!?]$/.test(film) ? film : `${film}.`) : show.trim(), onScreen: words || null };
}

/** A match that a "no", "not", "don't", "never" or "without" earlier in its clause turns down. */
function negated(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 40), at);
  const clause = before.split(/[.,;!?]/).pop() ?? "";
  return /\b(no|not|don'?t|never|without|avoid)\b/i.test(clause);
}

function firstMatch(re: RegExp, text: string): RegExpExecArray | null {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  for (const m of text.matchAll(g)) if (!negated(text, m.index!)) return m as RegExpExecArray;
  return null;
}

// Only phrases that name a camera's framing, never a word that also means something else ("wide smile", "overhead
// lights", "vertical stripes").
const FRAMING: [RegExp, string][] = [
  [/\b(?:extreme )?close[- ]?ups?\b|\bclose on\b|\btight (?:shot|on)\b|\bmacro (?:shot|lens)\b|\bdetail shot\b/i, "Close-up"],
  [/\bmedium(?: close)? shot\b|\bwaist[- ]up\b|\bchest[- ]up\b/i, "Medium shot"],
  [/\bwide(?:[- ]angle)? shot\b|\bwide angle\b|\bwide frame\b|\bfull[- ]body shot\b|\bestablishing shot\b/i, "Wide shot"],
  [/\btop[- ]down\b|\boverhead (?:shot|angle|view)\b|\bfrom (?:directly )?(?:above|overhead)\b|\bbird'?s[- ]eye\b|\bflat ?lay\b/i, "Top-down"],
  [/\blow[- ]angle\b/i, "Low angle"],
  [/\bhigh[- ]angle\b/i, "High angle"],
  [/\b(?:at|from) (chest|eye|waist|hip|table|counter|shoulder)[- ](?:height|level)\b/i, "$1 height"],
  [/\bselfie\b|\bfront camera\b/i, "Selfie"],
];

/** The framing a shot's words name, as short labels joined; null when they name none. Pure. */
export function framingOf(text: string): string | null {
  const found: string[] = [];
  for (const [re, label] of FRAMING) {
    const m = firstMatch(re, text);
    if (!m) continue;
    const l = label.includes("$1") ? label.replace("$1", m[1].toLowerCase()) : label;
    if (!found.some((f) => f.toLowerCase() === l.toLowerCase())) found.push(found.length ? l.charAt(0).toLowerCase() + l.slice(1) : l.charAt(0).toUpperCase() + l.slice(1));
  }
  return found.length ? found.join(", ") : null;
}

// Camera moves, only as the camera's own: a slide or follow needs the camera or phone as its subject, a pan or tilt
// needs a direction ("in the pan" is a pan you cook in). A move the words turn down ("no zoom, don't push in") isn't one.
const MOVES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/\b(?:camera|phone)\s+(?:slides?|sliding|glides?|moves?|tracks?)\b[^.,;]*?\b(left|right)\b|\bslide (?:the )?(?:camera|phone)\b[^.,;]*?\b(left|right)\b/i, (m) => `Slide ${(m[1] ?? m[2]).toLowerCase()}`],
  [/\b(?:camera|phone)\s+follows?\b|\bfollow (?:it|them|him|her|the \w+) with (?:the )?(?:camera|phone)\b/i, () => "Follow"],
  [/\b(?:push|punch|zoom)(?:es|ing|s)? in\b|\bdolly in\b|\bmove (?:the (?:camera|phone) )?(?:in )?closer\b/i, () => "Push in"],
  [/\b(?:pull|zoom)(?:s|ing)? (?:out|back)\b|\bdolly out\b/i, () => "Pull back"],
  [/\bpan(?:s|ning)? (?:left|right|across|over|up|down|from|to)\b/i, () => "Pan"],
  [/\btilt(?:s|ing)? (?:up|down)\b/i, () => "Tilt"],
  [/\borbit(?:s|ing)?\b|\bcircle around\b/i, () => "Orbit"],
  [/\bhand-?held\b/i, () => "Handheld"],
  [/\bwalk(?:s|ing)? (?:in|into frame|toward|towards|up to)\b|\binto frame\b/i, () => "Walk in"],
  [/\bscreen[ -]?record/i, () => "Screen recording"],
  [/\b(?:static|locked[- ]off|on a tripod)\b/i, () => "Static"],
];

/** The camera move a shot's words name, as a short label; null when they name none. Pure. */
export function moveOf(text: string): string | null {
  for (const [re, name] of MOVES) {
    const m = firstMatch(re, text);
    if (m) return name(m);
  }
  return null;
}

// Audio is the sound itself. "Beat", "track" and "voice" are left out: "cut to the beat" is editing.
const AUDIO = /\b(music|sounds?|audio|voice ?-?over|song|sfx|silence|crunch|sizzle)\b/i;

/**
 * Every shot's detail and the notes for the whole video, from the beats and the post's direction and editing as
 * the plan wrote them. Pure.
 */
export function shotPlanText(beats: PlanBeat[], post: { direction?: string; editing?: string }): ShotPlanText {
  const shots: ShotDetail[] = beats.map((b) => {
    const { film, onScreen } = splitOnScreen(b.show);
    return { film, move: null, framing: null, camera: [], onScreen, words: b.say?.trim() || null, editing: [], audio: [] };
  });
  const filming: WholeNote[] = [];
  const editing: WholeNote[] = [];
  const asWritten = (p: NotePart): WholeNote => ({ text: p.text, shot: p.shot, last: p.last ?? null });

  const dir = noteParts(post.direction);
  const dirNumbered = dir.filter((p) => p.shot != null).length;
  for (const p of dir) {
    const ks = shotsFor(p, beats, dirNumbered);
    if (!ks.length) filming.push(asWritten(p));
    for (const k of ks) shots[k].camera.push(p.text);
  }
  const ed = noteParts(post.editing);
  const edNumbered = ed.filter((p) => p.shot != null).length;
  for (const p of ed) {
    const ks = shotsFor(p, beats, edNumbered);
    if (!ks.length) editing.push(asWritten(p));
    for (const k of ks) (AUDIO.test(p.text) ? shots[k].audio : shots[k].editing).push(p.text);
  }

  beats.forEach((b, k) => {
    // The shot's own description and the direction written for it; the description's on-screen words aren't camera words.
    const words = `${shots[k].film} ${shots[k].camera.join(" ")}`;
    shots[k].move = moveOf(words);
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
