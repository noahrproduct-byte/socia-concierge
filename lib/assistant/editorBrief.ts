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

/** Whether a draft is a script someone films (not a caption, hooks or a reply). */
export const isFilmedScript = (d: { kind: string; body: string } | null | undefined): boolean =>
  Boolean(d && d.kind === "script" && /\b(Film|Say|On screen):/i.test(d.body));
