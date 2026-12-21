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
export type WholeNote = { text: string; shot: number | null; last: number | null; list?: number[] };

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

/** A part of a note; `last` ends a range ("Shots 1-3"), `list` names several shots ("Shots 1 and 3"). */
export type NotePart = { text: string; shot: number | null; last?: number; list?: number[] };

/**
 * A note split into the parts it gives: at "Shot 1:" (or "Shots 1-3:") markers when it has them (the plan writes
 * filming direction shot by shot), otherwise sentence by sentence. A marker counts only where a part can begin (the
 * start, or after a sentence ends) and only with its colon, so "repeat the move from shot 1" stays inside its
 * sentence. Text before the first marker is a part of its own. Pure.
 */
export function noteParts(text: string | undefined | null): NotePart[] {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return [];
  // "Shot 2:", "Shot 2 -", "Shot 2. ", "Shots 1-3:", "Shots 1 and 3:", "Shots 1, 2 and 4:"; only where a part can begin.
  const marker = /(?:^|(?<=[.!?;]\s))shots?\s+(\d{1,2})((?:\s*(?:,|and|&)\s*\d{1,2})+|\s*(?:-|–|to)\s*\d{1,2})?(?:\s*:|\s*[-–]\s|\.\s+(?=[A-Z]))\s*/gi;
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
    const more = h[2] ?? "";
    const nums = [a, ...(more.match(/\d{1,2}/g) ?? []).map(Number)];
    if (nums.length === 1) parts.push({ text: body, shot: a });
    else if (/,|and|&/i.test(more)) parts.push({ text: body, shot: a, list: [...new Set(nums)] });
    else if (nums[1] > a) parts.push({ text: body, shot: a, last: nums[1] });
    else parts.push({ text: body, shot: a });
  });
  return parts;
}

/**
 * The shots a note part is about. A note that numbers exactly as many shots as there are is taken at its word. A
 * loosely numbered note (three "Shot N" parts for four shots, as plans write) is placed by the words a part clearly
 * shares with one shot, or by its number when its words agree. A range ("Shots 1-3") goes to each shot in it when
 * they all exist, a list ("Shots 1 and 3") to each shot it names. Otherwise none: the part is shown as written, not on a shot. Pure.
 */
export function shotsFor(part: NotePart, beats: PlanBeat[], numberedCount: number): number[] {
  const n = part.shot;
  if (part.list) return part.list.every((x) => x >= 1 && x <= beats.length) ? part.list.map((x) => x - 1) : [];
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

/** The clauses of a text: what a camera label may be read from, one at a time. */
const clauses = (text: string) => text.split(/[.;!?]+|,\s+/).map((c) => c.trim()).filter(Boolean);
/** The words that can be the filming device. */
const DEVICE = /\b(camera|phone|lens|tripod|gimbal)\b/gi;
/** Someone else who could be holding or using a phone or camera in the shot. */
const AGENT = /\b(hands?|fingers?|thumbs?|customers?|guests?|owner|chef|cook|barista|bartender|waiter|waitress|server|staff|kids?|children|people|someone|couple|friends?|she|he|they|her|his|their)\b/i;

/**
 * Where a clause names the filming device: the camera or phone as the one filming, not a phone someone holds, uses or
 * owns in the shot ("her phone", "the customer grabs the phone", "the phone rings"). Word positions, for nearness.
 */
function deviceAt(clause: string): number[] {
  const out: number[] = [];
  for (const m of clause.matchAll(DEVICE)) {
    const before = clause.slice(0, m.index);
    const after = clause.slice(m.index! + m[0].length);
    if (/\b(her|his|their|its|a|an|someone'?s|customer'?s)\s+$/i.test(before)) continue;
    // The phone ringing, or the word naming something else ("phone notification", "lens cap", "camera store").
    if (/^\s+(rings?|ringing|buzz(es|ing)?|vibrat\w*|screens?|case|cover|calls?|lights? up|glows?|notifications?|alerts?|messages?|texts?|apps?|caps?|stores?|shops?|bags?|straps?|battery|charger|number|roll|wallpaper|lock ?screen|ringtone|pop-?ups?|widgets?|icons?|banners?|badges?|keyboards?|home ?screen|alarms?|timer|flash|torch)\b/i.test(after)) continue;
    if (AGENT.test(before)) continue;
    out.push(before.split(/\s+/).filter(Boolean).length);
  }
  return out;
}

/**
 * Between the device and a move, the person the camera is on is its target, not someone else acting: "hold the phone on
 * her and push in", "the phone stays on the waiter and follows him". Those words are set aside before the check.
 */
const withoutTargets = (between: string) =>
  between.replace(/\b(?:on|at|toward|towards|to|past|after|behind|with)\s+(?:the\s+|a\s+|your\s+)?(?:hands?|fingers?|thumbs?|customers?|guests?|owner|chef|cook|barista|bartender|waiter|waitress|server|staff|kids?|children|people|someone|couple|friends?|her|him|them)\b/gi, " ");

/** What may stay between the camera's target and its move: a step joined by "and" or "then". */
const TARGET_THEN = /^(?:(?:stays?|keeps?|kept|holds?|held|remains?|is)\s+)?(?:and|then|and then)$/i;

type Rule = { re: RegExp; label: (m: RegExpExecArray) => string; anywhere?: boolean };

/** How many words a phrase may sit from the camera or phone it is about. */
const NEAR = 4;

/**
 * The first label a text gives: from a phrase that is always about the camera ("close-up", "wide shot", "dolly in")
 * anywhere, or from any other phrase only beside the filming device in the same clause ("slide the phone right",
 * "the camera follows the blade", "phone at chest height"); never where it is turned down (Noah, 2026-12-05).
 */
function firstLabel(rules: Rule[], text: string): string | null {
  const cs = clauses(text);
  for (const r of rules) {
    for (const c of cs) {
      const devices = r.anywhere ? [] : deviceAt(c);
      if (!r.anywhere && !devices.length) continue;
      const g = new RegExp(r.re.source, r.re.flags.includes("g") ? r.re.flags : `${r.re.flags}g`);
      for (const m of c.matchAll(g)) {
        if (negated(c, m.index!)) continue;
        if (!r.anywhere) {
          const from = c.slice(0, m.index).split(/\s+/).filter(Boolean).length;
          const to = from + m[0].split(/\s+/).filter(Boolean).length - 1;
          const words = c.split(/\s+/).filter(Boolean);
          // Beside the device (the person the camera is on doesn't count), with nobody else named between them:
          // "phone propped as kids walk in" is the kids walking; "phone on the chef and push in" is the camera.
          const beside = devices.some((d) => {
            const raw = words.slice(Math.min(d, to) + 1, Math.max(d, from)).join(" ");
            const left = withoutTargets(raw).replace(/\s+/g, " ").trim();
            // A person set aside as the camera's target counts only when the move is a new step for the camera ("on her
            // and push in", "stays on the waiter and follows him"), never their own action ("on the chef pulling back
            // the foil", "on the chef who walks in").
            if (left !== raw.replace(/\s+/g, " ").trim()) return TARGET_THEN.test(left);
            return left.split(" ").filter(Boolean).length < NEAR && !AGENT.test(left);
          });
          if (!beside) continue;
        }
        return r.label(m as RegExpExecArray);
      }
    }
  }
  return null;
}

// Framing: "wide smile", "overhead lights", "vertical stripes", "close on Sunday", "takes a selfie" are not framing.
const FRAMING: Rule[] = [
  { re: /\b(?:extreme )?close[- ]?ups?\b|\btight shot\b|\bmacro shot\b|\bdetail shot\b/i, label: () => "Close-up", anywhere: true },
  { re: /\bclose on\b|\btight on\b/i, label: () => "Close-up" },
  { re: /\bmedium(?: close)? shot\b/i, label: () => "Medium shot", anywhere: true },
  { re: /\bwaist[- ]up\b|\bchest[- ]up\b/i, label: () => "Medium shot" },
  { re: /\bwide(?:[- ]angle)? shot\b|\bfull[- ]body shot\b|\bestablishing shot\b/i, label: () => "Wide shot", anywhere: true },
  { re: /\btop[- ]down (?:shot|angle|view)\b|\boverhead (?:shot|angle|view)\b|\bbird'?s[- ]eye (?:shot|view|angle)\b/i, label: () => "Top-down", anywhere: true },
  { re: /\btop[- ]down\b|\bfrom (?:directly )?(?:above|overhead)\b|\bflat ?lay\b/i, label: () => "Top-down" },
  { re: /\blow[- ]angle\b/i, label: () => "Low angle", anywhere: true },
  { re: /\bhigh[- ]angle\b/i, label: () => "High angle", anywhere: true },
  { re: /\b(?:at|from) (chest|eye|waist|hip|table|counter|shoulder)[- ](?:height|level)\b/i, label: (m) => `${m[1].toLowerCase()} height` },
  { re: /\bselfie\b|\bfront camera\b/i, label: () => "Selfie" },
];

/** The framing a shot's words name for the camera, as short labels joined; null when they name none. Pure. */
export function framingOf(text: string): string | null {
  const found: string[] = [];
  for (const r of FRAMING) {
    const l = firstLabel([r], text);
    if (!l || found.some((f) => f.toLowerCase() === l.toLowerCase())) continue;
    found.push(found.length ? l.charAt(0).toLowerCase() + l.slice(1) : l.charAt(0).toUpperCase() + l.slice(1));
  }
  return found.length ? found.join(", ") : null;
}

// Moves: only "dolly", "zoom", "handheld", "screen recording" and the like are always the camera's; "walk in",
// "pull back", "move closer", "pan", "slide", "follow" are the camera's only where the clause names it.
const MOVES: Rule[] = [
  { re: /\b(?:slides?|sliding|glides?|moves?|moving|tracks?|tracking)\b[^,;]*?\b(left|right)\b/i, label: (m) => `Slide ${m[1].toLowerCase()}` },
  { re: /\bfollow(?:s|ing)?\b/i, label: () => "Follow" },
  { re: /\bzoom(?:s|ing)? in\b|\bdolly in\b/i, label: () => "Push in", anywhere: true },
  { re: /\b(?:push|punch)(?:es|ing)? in\b|\bmove(?:s)? (?:in )?closer\b/i, label: () => "Push in" },
  { re: /\bzoom(?:s|ing)? out\b|\bdolly out\b/i, label: () => "Pull back", anywhere: true },
  { re: /\bpull(?:s|ing)? (?:out|back)\b/i, label: () => "Pull back" },
  { re: /\b(?:pan(?:s|ning)? (?:the )?(?:camera|phone)|(?:camera|phone) pans?)\b|\bpan(?:s|ning)? (?:left|right|across|up|down)\b/i, label: () => "Pan" },
  { re: /\btilt(?:s|ing)? (?:up|down)\b|\btilt (?:the )?(?:camera|phone)\b/i, label: () => "Tilt" },
  { re: /\borbit(?:s|ing)?\b|\bcircles? around\b/i, label: () => "Orbit" },
  { re: /\bhand-?held\b/i, label: () => "Handheld", anywhere: true },
  { re: /\bwalk(?:s|ing)? (?:in|into frame|toward|towards|up to)\b/i, label: () => "Walk in" },
  { re: /\bscreen[ -]?record/i, label: () => "Screen recording", anywhere: true },
  { re: /\blocked[- ]off\b|\bon a tripod\b/i, label: () => "Static", anywhere: true },
  { re: /\b(?:keep|hold|leave)(?:s|ing)?\s+(?:the |your |my )?(?:camera|phone)\s+(?:\w+\s+){0,3}still\b(?!\s+ring)|\b(?:static|stays still|held still|doesn'?t move)\b/i, label: () => "Static" },
];

/** The camera move a shot's words name, as a short label; null when they name none. Pure. */
export function moveOf(text: string): string | null {
  return firstLabel(MOVES, text);
}

// Audio is the sound itself. "Beat", "track" and "voice" are left out: "cut to the beat" is editing.
const AUDIO = /\b(music|sounds?|audio|voice ?-?over|song|sfx|silence|crunch|sizzle)\b/i;
/** A note that tells the edit what to do ("cut on the music drop", "trim when it sounds right") is editing. */
const EDIT_VERB = /^(cut|trim|speed|ramp|hold|start|end|open|close|transition|jump|match|time|sync|freeze|slow|split|crop|fade)\b/i;

/**
 * Every shot's detail and the notes for the whole video, from the beats and the post's direction and editing as
 * the plan wrote them. Pure.
 */
export function shotPlanText(beats: PlanBeat[], post: { direction?: string; editing?: string }): ShotPlanText {
  const shots: ShotDetail[] = beats.map((b) => {
    const { film, onScreen } = splitOnScreen(b.show);
    // The shot's own "how to film" sentence (plans from 2026-12-21) comes first; older plans have only the direction.
    return { film, move: null, framing: null, camera: b.how?.trim() ? [b.how.trim()] : [], onScreen, words: b.say?.trim() || null, editing: [], audio: [] };
  });
  const filming: WholeNote[] = [];
  const editing: WholeNote[] = [];
  const asWritten = (p: NotePart): WholeNote => ({ text: p.text, shot: p.shot, last: p.last ?? null, ...(p.list ? { list: p.list } : {}) });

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
    for (const k of ks) (AUDIO.test(p.text) && !EDIT_VERB.test(p.text) ? shots[k].audio : shots[k].editing).push(p.text);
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

/** The start times worth a mark on the timeline: each at least a tenth of the length from the last mark and the end. */
export function timeMarks(beats: PlanBeat[], end: number): number[] {
  const out: number[] = [];
  for (const b of beats) {
    if (end <= 0 || (end - b.from) / end < 0.1) continue;
    if (out.length && (b.from - out[out.length - 1]) / end < 0.1) continue;
    out.push(b.from);
  }
  return out;
}
