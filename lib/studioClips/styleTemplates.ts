// The style every cut is made in (Umar, 2026-11-28). By default it is the account's own: read from its Reels
// and from the best-performing Reels of its competitors (lib/videoStyle.ts), and turned here into the editor's
// terms: a direction, a caption look, and what SOCIA saw, in words. A sheet the owner approved
// (components/studio/StyleSheetDialog.tsx) comes before it. The person can also pick one of a few ready-made
// styles instead. Whichever applies is added to the brief on the server, after the prompt's own intent is read
// (lib/studioClips/briefIntent.ts), so "add captions" stays a finishing-only ask. Pure and browser-safe.
import { fontMatchOf, type VideoStyle } from "../videoStyle";
import type { FontMatch } from "./fontMatch";
import { DEFAULT_DIRECTION, directionText, type EditDirection } from "./editDirection";
import { DEFAULT_STYLE, sanitizeStyle, type EdlStyle, type FontId, type StyleSheet } from "./style";

/** `keyWords`: the style's own definition highlights the key word of each caption line, so picking it turns them on. */
export type StyleTemplate = { id: string; label: string; sub: string; direction: EditDirection; notes: string[]; keyWords?: true };

/** Ready-made styles, named for what they are. */
export const STYLE_TEMPLATES: StyleTemplate[] = [
  {
    id: "explainer", label: "Explainer", sub: "Graphics that teach", keyWords: true,
    direction: { pace: "steady", captions: "clean", animation: "lots", transitions: "smooth", music: "calm", lead: "balanced", look: "natural" },
    notes: ["Explain one idea step by step, like a short documentary.", "Put a map, a chart, a number or a labelled picture on screen for each point, with the key word highlighted.", "Calm, even voice pacing; let each graphic finish before the next."],
  },
  {
    id: "documentary", label: "Cinematic", sub: "Slow, rich, dramatic",
    direction: { pace: "calm", captions: "clean", animation: "subtle", transitions: "smooth", music: "dramatic", lead: "person", look: "cinematic" },
    notes: ["A cinematic, high-end feel: slow push-ins, longer shots, cutaway footage over the voice.", "Few words on screen, small and clean, one strong line at a time.", "Music builds under the voice toward the last line."],
  },
  {
    id: "simple", label: "Simple", sub: "Clean cuts and captions",
    direction: { pace: "steady", captions: "clean", animation: "none", transitions: "cuts", music: "none", lead: "person", look: "natural" },
    notes: ["Keep it plain: the person talking, clean cuts, readable captions, nothing else on screen."],
  },
  {
    id: "fast", label: "Fast and punchy", sub: "Quick cuts, big words",
    direction: { pace: "fast", captions: "word", animation: "lots", transitions: "punchy", music: "upbeat", lead: "balanced", look: "bright" },
    notes: ["Fast and loud: a cut every second or two, big word-by-word captions, a zoom or a graphic on every key point.", "Cut every pause longer than 0.1 seconds."],
  },
];
export const templateById = (id: unknown): StyleTemplate | null => STYLE_TEMPLATES.find((t) => t.id === id) ?? null;

const hex = (v: unknown): string | null => (typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : null);
const one = (s: string | null | undefined, max: number): string => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Cuts per 10 seconds as the editor's pace: under 1.8 s a shot is fast, up to 4 s steady, longer calm. */
export function paceOfCuts(cutsPer10s: number | null | undefined): EditDirection["pace"] | null {
  if (!cutsPer10s || cutsPer10s <= 0) return null;
  const shot = 10 / cutsPer10s;
  return shot < 1.8 ? "fast" : shot <= 4 ? "steady" : "calm";
}

/**
 * The account's own style and the best of its niche as one sheet: how it looks comes from its own Reels, how it
 * is built (pace, hooks, endings) from both, the pace being the middle of the two when both were measured.
 */
export function sheetFromVideoStyle(vs: VideoStyle | null | undefined): StyleSheet | null {
  if (!vs) return null;
  const own = vs.measured.own.cutsPer10s, theirs = vs.measured.competitors.cutsPer10s;
  const blend = own && theirs ? (own + theirs) / 2 : own ?? theirs ?? null;
  const pace = paceOfCuts(blend);
  const direction: Record<string, string> = { ...(pace ? { pace, transitions: pace === "fast" ? "punchy" : "cuts" } : {}) };
  const key = hex(vs.identity.key) ?? hex(vs.identity.accent);
  const notes = [
    vs.identity.type ? `Your look: ${one(vs.identity.type, 170)}` : null,
    // The editor font the type is set in, said honestly: the font itself only when the read named one the editor has.
    fontNote(fontMatchOf(vs)),
    // The text colour and the key-word colour only. The background read from the Reels is the page or the footage behind
    // the words, never a box to put behind them (2026-11-29: "text #F2F1EC on #07080A" came back as a dark text box).
    hex(vs.identity.text) ? `Your colours: text ${vs.identity.text}${key ? `, key words in ${key}` : ""}.` : null,
    own ? `Your Reels: ${own} cuts every 10 seconds${vs.measured.own.seconds ? `, about ${Math.round(vs.measured.own.seconds)} seconds long` : ""}.` : null,
    theirs || vs.structure.pacing ? `Best in your niche: ${theirs ? `${theirs} cuts every 10 seconds. ` : ""}${one(vs.structure.pacing, 140)}`.trim() : null,
    vs.structure.hooks.length ? `Openings that work in your niche: ${one(vs.structure.hooks.slice(0, 2).join("; "), 170)}` : null,
    vs.structure.endings.length ? `Endings that work in your niche: ${one(vs.structure.endings.slice(0, 2).join("; "), 150)}` : null,
  ].filter((x): x is string => Boolean(x));
  if (!notes.length && !pace) return null;
  const sources = [...new Set(vs.sources.map((s) => (s.from === "own" ? "your Reels" : "competitors' Reels")))];
  return { direction, notes, cutPauses: false, sources, at: vs.read_at };
}

/**
 * The account's own face and brand colour, on top of the editor's clean default: white words, a soft shadow, no box
 * behind lines or captions. A box only ever comes from a choice (the person's, a reference that shows one, or a
 * saved brand style that has one), never from colours read off the account's Reels.
 */
export function edlStyleFromVideoStyle(vs: VideoStyle | null | undefined): EdlStyle | null {
  if (!vs) return null;
  const accent = hex(vs.identity.key) ?? hex(vs.identity.accent);
  // The face comes from the font matcher (lib/studioClips/fontMatch.ts): by category, weight, width and traits, never
  // one fixed face per category; handwriting never becomes the face of the words. Lines and captions both take it.
  const font: FontId = fontMatchOf(vs).font;
  return sanitizeStyle({ ...DEFAULT_STYLE, font, captions: { ...DEFAULT_STYLE.captions, font }, ...(accent ? { accent } : {}) }) ?? null;
}

/** The note that says which editor font the learned type is set in: the font, or the closest match to it. */
export const fontNote = (m: FontMatch): string => (m.match === "exact" ? `Your font: ${m.label}.` : `Closest font match: ${m.label}.`);

/** A colours note saved before 2026-11-29 ("text #F2F1EC on #07080A, ..."), without the background colour. */
const colourNote = (n: string): string => n.replace(/^(Your colours: text #[0-9A-Fa-f]{6}) on #[0-9A-Fa-f]{6}/, "$1");

export const STYLE_LINES_MAX = 700;
/** What a brief gains from the style in force. `hasDirection`: the brief already carries its own direction lines. */
export function styleLines(style: { direction: Record<string, string>; notes: string[]; cutPauses?: boolean } | null, opts: { name: string; hasDirection: boolean }): string {
  if (!style) return "";
  const d = { ...DEFAULT_DIRECTION, ...style.direction } as EditDirection;
  const parts = [
    style.notes.length ? `${opts.name}: ${style.notes.map(colourNote).join(" ")}` : null,
    style.cutPauses ? "Cut every pause longer than 0.1 seconds." : null,
  ].filter(Boolean).join(" ").slice(0, STYLE_LINES_MAX);
  return [parts, opts.hasDirection ? null : directionText(d)].filter(Boolean).join("\n");
}

/** A prompt with the style added after it, inside the prompt's own length limit: the style gives way, never the person's words. */
export function withStyle(prompt: string | null, lines: string, max: number): string | null {
  const p = (prompt ?? "").trim();
  const room = max - p.length - (p ? 2 : 0);
  if (!lines || room < 40) return prompt;
  return `${p}${p ? "\n\n" : ""}${lines.slice(0, room)}`;
}

/**
 * The name the brief route writes before a style's lines (styleLines `name`): a ready-made style the person picked,
 * the sheet approved for the account (`theirs`), or the style SOCIA read from the account's videos.
 */
export const styleName = (template: Pick<StyleTemplate, "label"> | null, theirs: boolean): string =>
  template ? `${template.label} style` : theirs ? "The style approved for this account" : "The style SOCIA read from this account's videos";

/**
 * Every name the brief route has written before a style's lines, today's and those it wrote before (stored briefs
 * keep them): "Follow this account's style" until 2026-11-29, then "The style you approved" for a day.
 */
const STYLE_NAMES = [...STYLE_TEMPLATES.map((t) => styleName(t, true)), styleName(null, true), styleName(null, false), "The style you approved", "Follow this account's style"];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STYLE_START = new RegExp(`(?:^|\\n\\n)(?:${STYLE_NAMES.map(escapeRe).join("|")}): `, "g");

/**
 * A text with the style lines the brief route put at its end taken off: everything from the last paragraph that
 * starts with a style's name (styleLines always writes its lines last, after a blank line: joinText in the route,
 * withStyle before 2026-11-29). The text before it is left exactly as it was; null when nothing is left. Pure.
 */
export function withoutStyleLines(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  if (!t) return null;
  const starts = [...t.matchAll(STYLE_START)];
  const cut = starts.length ? starts[starts.length - 1].index! : t.length;
  return t.slice(0, cut).trim() || null;
}
