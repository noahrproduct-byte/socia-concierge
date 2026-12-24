// The brief Ask SOCIA hands the AI editor (Content Studio, Video editor) with
// the clips the person filmed for a script it wrote: what the video is, the
// beats in order (what to show, the on-screen text, what is said, how each
// cut joins the next) and the editing directions. The parts the editor has no
// use for (the caption, the sound pick, the read-aloud lines) are left out so
// the beats fit the editor's prompt limit. Browser-safe.

import { PROMPT_MAX } from "@/lib/studioClips/reference";

/** Split a script into its parts by "Label:" lines at the start of a line. */
function sections(body: string): { head: string; parts: { label: string; text: string }[] } {
  const lines = body.replace(/\r/g, "").split("\n");
  const parts: { label: string; text: string }[] = [];
  const head: string[] = [];
  let cur: { label: string; lines: string[] } | null = null;
  for (const line of lines) {
    const m = /^(Caption|Sound|Your lines|Filming notes|Editing):\s*(.*)$/i.exec(line.trim());
    if (m) {
      if (cur) parts.push({ label: cur.label, text: cur.lines.join("\n").trim() });
      cur = { label: m[1], lines: [m[2]] };
    } else if (cur) cur.lines.push(line);
    else head.push(line);
  }
  if (cur) parts.push({ label: cur.label, text: cur.lines.join("\n").trim() });
  return { head: head.join("\n").trim(), parts };
}

const BEAT_HEAD = /^\d{1,2}\.\s/;
const BEAT_LINE = /^(Film|On screen|Say|Transition):\s*(.*)$/i;
type BeatLine = { label: string; text: string };
type Beat = { head: string; lines: BeatLine[] };

/** The words of a line with quotes, emoji and punctuation taken off, to tell a Say line that repeats its On screen line. */
const bare = (t: string) => t.toLowerCase().replace(/\bthen\b/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const firstSentence = (t: string) => /^.*?[.!?](?=\s|$)/.exec(t)?.[0] ?? t;
/** The whole lines of a text that fit (a single over-long line ends at a word), with "…" to say it goes on. */
function wholeLines(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, Math.max(0, max - 1));
  const at = cut.lastIndexOf("\n");
  return `${(at > max * 0.4 ? cut.slice(0, at) : cut.replace(/\s+\S*$/, "")).trimEnd()}…`;
}

/**
 * A filmed script fitted to a length without losing what goes on screen. The title, every beat's time and every
 * "On screen:" line are always kept. What gives way, in this order, only as far as needed: the blocks after the
 * beats (Your lines, Caption, Sound, Filming notes, Editing), the "Transition:" lines, all but the first sentence
 * of each "Film:" line, a "Say:" line that repeats its "On screen:" line, the "Film:" lines, the "Say:" lines.
 * A text that is not a script of numbered beats is cut at its last whole line. Until 2026-12-23 the hand-over cut
 * a script at 1,500 characters wherever that fell, so a five-beat script reached the editor without its last
 * two beats and the video was made without their lines.
 */
export function fitScript(body: string, max: number): string {
  const whole = body.replace(/\r/g, "").trim();
  if (whole.length <= max) return whole;
  const { head } = sections(whole);
  const intro: string[] = [];
  const beats: Beat[] = [];
  for (const raw of head.split("\n")) {
    const line = raw.trim();
    if (BEAT_HEAD.test(line)) { beats.push({ head: line, lines: [] }); continue; }
    const beat = beats.at(-1);
    if (!beat) { if (line) intro.push(line); continue; }
    const m = BEAT_LINE.exec(line);
    if (m) beat.lines.push({ label: m[1].toLowerCase(), text: m[2].trim() });
    else if (line && beat.lines.length) beat.lines[beat.lines.length - 1].text += ` ${line}`;
    else if (line) beat.head += ` ${line}`;
  }
  if (!beats.length || !beats.some((b) => b.lines.some((l) => l.label === "on screen"))) return wholeLines(head.replace(/\n{3,}/g, "\n\n") || whole, max);
  const LABEL: Record<string, string> = { film: "Film", "on screen": "On screen", say: "Say", transition: "Transition" };
  const write = (bs: Beat[]) => [intro.join("\n"), ...bs.map((b) => [b.head, ...b.lines.map((l) => `${LABEL[l.label] ?? l.label}: ${l.text}`)].join("\n"))].filter(Boolean).join("\n\n");
  const each = (bs: Beat[], f: (l: BeatLine, b: Beat) => BeatLine | null) => bs.map((b) => ({ head: b.head, lines: b.lines.flatMap((l) => { const out = f(l, b); return out ? [out] : []; }) }));
  const repeats = (l: BeatLine, b: Beat) => l.label === "say" && b.lines.some((o) => o.label === "on screen" && bare(o.text) === bare(l.text));
  const steps: ((bs: Beat[]) => Beat[])[] = [
    (bs) => bs,
    (bs) => each(bs, (l) => (l.label === "transition" ? null : l)),
    (bs) => each(bs, (l) => (l.label === "film" ? { ...l, text: firstSentence(l.text) } : l)),
    (bs) => each(bs, (l, b) => (repeats(l, b) ? null : l)),
    (bs) => each(bs, (l) => (l.label === "film" ? null : l)),
    (bs) => each(bs, (l) => (l.label === "say" ? null : l)),
  ];
  let now = beats;
  for (const step of steps) {
    now = step(now);
    const out = write(now);
    if (out.length <= max) return out;
  }
  return wholeLines(write(now), max);
}

export function editorPrompt(draft: { title: string; body: string }, opts: { approach?: string | null } = {}): string {
  const { head, parts } = sections(draft.body);
  const editing = parts.find((p) => /^editing$/i.test(p.label))?.text ?? "";
  const intro = [
    `Edit my clips into this video: ${draft.title.trim() || "the script below"}.`,
    opts.approach?.trim() ? opts.approach.trim() : "",
    "Follow the script's beats in order: match each beat to the clip that shows it, put the on-screen text on, keep what is said, and use the transitions it names.",
    editing ? `Editing: ${editing.replace(/\s+/g, " ")}` : "",
  ].filter(Boolean).join(" ");
  const room = PROMPT_MAX - intro.length - 10;
  // Fitted, never cut at the end: every beat's on-screen line reaches the editor (fitScript).
  const script = fitScript(head.replace(/\n{3,}/g, "\n\n"), Math.max(200, room));
  return `${intro}\n\nScript:\n${script}`.slice(0, PROMPT_MAX);
}

/** One beat of a filmed script as SOCIA writes it: its times and the lines it puts on screen, in order. */
export type ScriptBeat = { n: number; from: number; to: number; lines: string[] };

/** The separate lines of an "On screen:" entry: each quoted line ("A" then "B"), or the whole entry when it has no quotes. */
function onScreenLines(text: string): string[] {
  const quoted = [...text.matchAll(/["\u201c]([^"\u201c\u201d]{1,200})["\u201d]/g)].map((m) => m[1].trim()).filter(Boolean);
  if (quoted.length) return quoted;
  const one = text.replace(/\s+/g, " ").trim();
  return one && !/^(none|no text|nothing)\.?$/i.test(one) ? [one] : [];
}

/**
 * The beats of a filmed script in the format SOCIA's own writer gives it (lib/assistant/brief.ts full_script):
 * "1. 0 to 4s", then "Film:", "On screen:", "Say:", "Transition:". Reads the format's fixed headings only, never
 * free text: a text that is not such a script has no beats. Pure.
 */
export function scriptBeats(body: string | null | undefined): ScriptBeat[] {
  const out: ScriptBeat[] = [];
  let cur: ScriptBeat | null = null;
  let inScreen = false;
  for (const raw of (body ?? "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    const head = /^(\d{1,2})\.\s*(\d+(?:\.\d+)?)\s*(?:to|-|\u2013)\s*(\d+(?:\.\d+)?)\s*s\b/i.exec(line);
    if (head) { cur = { n: Number(head[1]), from: Number(head[2]), to: Number(head[3]), lines: [] }; out.push(cur); inScreen = false; continue; }
    if (/^(Caption|Sound|Your lines|Filming notes|Editing):/i.test(line)) { cur = null; inScreen = false; continue; }
    if (!cur) continue;
    const m = BEAT_LINE.exec(line);
    if (m) { inScreen = /^on screen$/i.test(m[1]); if (inScreen) cur.lines.push(...onScreenLines(m[2])); continue; }
    if (inScreen && line) cur.lines.push(...onScreenLines(line));
  }
  // One numbered line with times is not a script: a person's own "1. 0 to 4s" in a typed request is left to the
  // model to read, and adds no guidance and no checks.
  const beats = out.filter((b) => b.to > b.from);
  return beats.length >= 2 ? beats : [];
}

/** How long the script says the video is: the end of its last beat, in seconds. Null when the text is not a timed script. */
export function scriptSeconds(body: string | null | undefined): number | null {
  const beats = scriptBeats(body);
  return beats.length >= 2 ? Math.round(Math.max(...beats.map((b) => b.to))) : null;
}

/**
 * What the person wrote before the first beat of a timed script ("Make it 20 seconds." above the beats). Empty when
 * the text is not a timed script. A length is read from here only, never from a beat's own times.
 */
export function scriptIntro(body: string | null | undefined): string {
  if (!scriptBeats(body).length) return "";
  const lines = (body ?? "").replace(/\r/g, "").split("\n");
  const first = lines.findIndex((l) => /^\d{1,2}\.\s*\d+(?:\.\d+)?\s*(?:to|-|\u2013)\s*\d+(?:\.\d+)?\s*s\b/i.test(l.trim()));
  return first > 0 ? lines.slice(0, first).join("\n").trim() : "";
}

/**
 * The words a timed script has someone say, one beat to a paragraph, in the script's order: each beat's "Say:"
 * line as written. Empty when the text is not a timed script or nothing is said in it. Reads the format's fixed
 * headings only. These are the words the editor offers as the voiceover script (QuickEdit, Add a voiceover).
 */
export function scriptSpoken(body: string | null | undefined): string {
  if (!scriptBeats(body).length) return "";
  const said: string[] = [];
  let inBeat = false, inSay = false;
  for (const raw of (body ?? "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (/^\d{1,2}\.\s*\d+(?:\.\d+)?\s*(?:to|-|\u2013)\s*\d+(?:\.\d+)?\s*s\b/i.test(line)) { inBeat = true; inSay = false; continue; }
    if (/^(Caption|Sound|Your lines|Filming notes|Editing):/i.test(line)) { inBeat = false; inSay = false; continue; }
    if (!inBeat) continue;
    const m = BEAT_LINE.exec(line);
    if (m) { inSay = /^say$/i.test(m[1]); if (inSay) said.push(m[2].trim()); continue; }
    // A Say line can wrap, or start on the line under its heading. A blank line ends it.
    if (!line) { inSay = false; continue; }
    if (inSay) said[said.length - 1] = `${said[said.length - 1]} ${line}`.trim();
  }
  return said.map(spokenWords).filter(Boolean).join("\n\n");
}

/**
 * The words of one Say entry, as written: nothing for "none" or for a direction wholly in brackets, and the quote
 * marks off a line that is one quoted sentence. Anything else is left exactly as the script has it, for the person
 * to read and edit before approving (sentinel, 2026-12-23: joining quoted phrases lost the words around them).
 */
function spokenWords(entry: string): string {
  const text = entry.replace(/\s+/g, " ").trim();
  if (!text || /^(none|nothing)\.?$/i.test(text) || /^[[(][^\])]*[\])]\.?$/.test(text)) return "";
  const whole = /^["\u201c]([^"\u201c\u201d]+)["\u201d]$/.exec(text);
  return whole ? whole[1].trim() : text;
}

/**
 * What SOCIA tells the editor when the brief is a timed script, as its own guidance: the script's length instead of
 * the general "15 to 30 seconds", and every on-screen line, word for word, inside its beat. Null when the text is
 * not a timed script with on-screen lines.
 */
/** How SOCIA's script guidance starts: the mark the check reads to know the editor was told to follow the script. */
export const SCRIPT_GUIDE_MARK = "This video follows a script with times.";

export function scriptGuide(body: string | null | undefined, opts: { /** false when the person chose a length themselves: theirs stands */ length?: boolean } = {}): string | null {
  const beats = scriptBeats(body);
  const secs = scriptSeconds(body);
  const count = beats.reduce((n, b) => n + b.lines.length, 0);
  if (!secs || !count) return null;
  const parts = opts.length === false
    ? `Make one part for each of the script's ${beats.length} beats, in the script's order, sharing the length the person chose in the script's proportions.`
    : `Make it about ${secs} seconds: one part for each of the script's ${beats.length} beats, in the script's order, each about as long as the script says.`;
  return `${SCRIPT_GUIDE_MARK} ${parts} Put every "On screen" line on, word for word, inside its own beat (${count} lines in all); where a beat has more than one line, show them one after the other, each long enough to read, never two at once. Add no other text. The script's last lines are the ending: add no other closing ask or end card.`;
}

/** The script's on-screen lines as lines the finished cut is checked against (requestCheck.ts PlanCheck "plan"). */
export function scriptCheckLines(body: string | null | undefined, opts: { length?: boolean } = {}): string[] {
  const beats = scriptBeats(body);
  const secs = scriptSeconds(body);
  const lines = beats.flatMap((b) => b.lines.map((l) => `Beat ${b.n} (${b.from} to ${b.to} s of the script): the text "${l}" is on screen, word for word, long enough to read`));
  if (!lines.length) return [];
  const ending = "The video ends on the script's last on-screen line: no other closing ask and no ending card";
  return secs && opts.length !== false ? [...lines, ending, `The video is about ${secs} seconds long, as the script says (a few seconds either way is fine)`] : [...lines, ending];
}

/**
 * The script lines a finished cut is checked against, from the cut's own brief. Only what the editor was told:
 * nothing when the guidance did not carry the script (a production plan or a reference set the video instead), and
 * no length when the person chose one. The script is the text in the box when the cut was made: the person's own
 * words, or SOCIA's fuller version of them when the prompt helper wrote it.
 */
export function scriptChecksFor(brief: { prompt?: string | null; expanded?: string | null; guide?: string | null } | null | undefined): string[] {
  const guide = brief?.guide?.trim() ?? "";
  if (!guide.startsWith(SCRIPT_GUIDE_MARK)) return [];
  const opts = { length: /^This video follows a script with times\. Make it about \d+ seconds/.test(guide) };
  const own = scriptCheckLines(brief?.prompt, opts);
  return own.length ? own : scriptCheckLines(brief?.expanded, opts);
}

/** Whether the editor was told to follow a timed script for this cut: its guidance starts with SOCIA's script mark. */
export const followsScript = (brief: { guide?: string | null } | null | undefined): boolean => (brief?.guide?.trim() ?? "").startsWith(SCRIPT_GUIDE_MARK);

/** Whether a draft is a script someone films (not a caption, hooks or a reply). */
export const isFilmedScript = (d: { kind: string; body: string } | null | undefined): boolean =>
  Boolean(d && d.kind === "script" && /\b(Film|Say|On screen):/i.test(d.body));
