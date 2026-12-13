// One talking clip and a prompt (Noah's test, 2026-12-12: "Make a 60 second ad … don't show that part, use animated
// text and graphics over my voice instead … end on the 25% off offer"). The free word cut tidies a clip and adds
// captions; it never reads the prompt. So it is used only when the prompt asks for nothing more and the footage has no
// stretch nobody can use. Anything else goes to the full editor, at the price shown before Make the video.
//
// Then, in the full editor: footage that must not be seen (the prompt says not to show it, or the clip's analysis
// rated it unusable) is never shown while it plays. The voice keeps playing and a full-frame cover sits over the
// picture, with captions and graphics on top (EdlCover, drawn in ClipComposition). And the brand's own spelling
// ("SOCIA", not "Socia") is kept in captions, text and graphics. Pure.

import { outputSecAt } from "./outputTime";
import { timeline } from "./timeline";
import type { ClipCard, Edl } from "./types";
import type { EdlScene } from "./scenes";

/** A stretch of the finished video (output seconds) where the footage is covered and only the sound plays. */
export type EdlCover = { id: string; at: number; end: number; why: string };

/**
 * What a prompt asks for beyond a tidy word cut and captions, in plain words; empty = the free word cut does all of it.
 * Noah, 2026-12-13: "it should do whatever the prompt tells it to do." So any prompt is carried out by the full editor
 * unless every word of it asks only for what the free cut does (tidy, cut pauses or mistakes, captions).
 */
export function editorAsks(prompt: string | null | undefined): string[] {
  const p = (prompt ?? "").toLowerCase();
  if (!p.trim()) return [];
  const out: string[] = [];
  const has = (re: RegExp) => re.test(p);
  if (has(/\b(graphic|graphics|animat\w*|motion|text on screen|on-screen text|animated text|title card|overlay|icon|counter|chart|infographic|b-?roll)\b/)) out.push("graphics or animation");
  if (has(/\b\d{1,3}\s*(s|sec|secs|second|seconds|min|minute|minutes)\b|\b(short|shorter|longer|under a minute|minute long)\b/)) out.push("a length");
  if (has(/\b(black and white|b&w|colou?r grade|cinematic|tech ad|aesthetic|filter|theme|vibe|(clean|dark|bright|moody|minimal|retro|vintage|modern|warm|cool|premium|luxury) (look|style|feel))\b/)) out.push("a look");
  if (has(/\b(music|song|soundtrack|beat|sound effects?|sfx)\b/)) out.push("music or sound");
  if (hideTerms(prompt).length || has(/\b(don'?t|do not|never) (show|use|include)\b|\b(hide|cover|replace|cut out|skip)\b/)) out.push("hiding or replacing part of the picture");
  if (has(/\b(end (on|with)|ending|call to action|cta|comment|link in bio|offer|discount|sign up|book now|dm me)\b|% off/)) out.push("an ending or a call to action");
  if (out.length) return out;
  // Anything else the prompt says, beyond the plain cut, is still carried out by the full editor.
  return plainCutOnly(p) ? [] : ["what your prompt describes"];
}

/** Words a request for only the free cut is made of: tidy it, cut the pauses and mistakes, add captions. */
const PLAIN = /\b(please|pls|just|only|this|that|the|a|an|my|it|its|me|for|of|and|with|in|on|to|up|out|all|any|some|clip|video|reel|short|make|turn|into|give|add|put|keep|tidy|clean|cleanup|edit|cut|trim|remove|take|get|rid|ums?|uhs?|ahs?|erm|filler|fillers|words?|pauses?|silences?|gaps?|dead|air|mistakes?|stumbles?|retakes?|bad|takes?|captions?|subtitles?|bold|big|readable|auto|automatic|simple|quick|nice|neat|tight|tighter|from|footage|raw|as|is|can|you|could|would|i|want|need|like|do)\b/g;
function plainCutOnly(p: string): boolean {
  return p.replace(PLAIN, " ").replace(/[^a-z]+/g, " ").trim() === "";
}

const STOP = new Set(["the", "a", "an", "my", "our", "your", "that", "this", "part", "bit", "section", "it", "there", "camera", "phone", "footage", "shot", "shots", "clip", "video", "where", "when", "of", "at", "on", "to", "and"]);
/** The things the prompt says not to show ("the camera points at my notebook, so don't show that part"): nouns to match
 *  against what the analysis saw in each moment. */
export function hideTerms(prompt: string | null | undefined): string[] {
  const p = (prompt ?? "").toLowerCase();
  const terms = new Set<string>();
  const grab = (phrase: string) => phrase.split(/[^a-z]+/).filter((w) => w.length >= 3 && !STOP.has(w)).slice(0, 4).forEach((w) => terms.add(w.replace(/s$/, "")));
  // "don't show the notebook", "hide my desk", "cut out the pen"
  for (const m of p.matchAll(/\b(?:don'?t|do not|never) (?:show|use|include)\s+([a-z ]{3,40}?)(?=[,.;!]|\binstead\b|\buse\b|$)/g)) grab(m[1]);
  for (const m of p.matchAll(/\b(?:hide|cover|cut out|skip|replace)\s+([a-z ]{3,40}?)(?=[,.;!]|\bwith\b|\binstead\b|$)/g)) grab(m[1]);
  // "the camera points at my notebook", "it's just pointing at the desk", "filming my pen"
  for (const m of p.matchAll(/\b(?:points?|pointing|pointed|aimed|aims?|turns?|turned) (?:at|to|towards?|down at)\s+([a-z ]{3,40}?)(?=[,.;!]|\bso\b|\band\b|$)/g)) grab(m[1]);
  return [...terms].slice(0, 8);
}

/** The clip's stretches (clip seconds) that must not be shown: moments the analysis rated unusable, and moments of
 *  what the prompt said not to show. */
export function unusableSpans(card: ClipCard | null | undefined, terms: string[]): { start: number; end: number; why: string }[] {
  if (!card) return [];
  const out: { start: number; end: number; why: string }[] = [];
  for (const m of card.moments ?? []) {
    if (!(m.end > m.start)) continue;
    const said = `${m.label} ${m.why}`.toLowerCase();
    const hit = terms.find((t) => new RegExp(`\\b${t}s?\\b`).test(said));
    if (hit) out.push({ start: m.start, end: m.end, why: `you asked not to show ${hit}` });
    else if (m.strength === "weak" && m.end - m.start >= 1) out.push({ start: m.start, end: m.end, why: "the picture there can't be used" });
  }
  return out;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Where those stretches play in the finished video (output seconds), merged; each one covered. */
export function coversFor(edl: Edl, spans: Map<string, { start: number; end: number; why: string }[]>): EdlCover[] {
  if (!edl.segments.length || !spans.size) return [];
  const tl = timeline(edl);
  const raw: { at: number; end: number; why: string }[] = [];
  edl.segments.forEach((s, i) => {
    for (const u of spans.get(s.clipId) ?? []) {
      const a = Math.max(s.in, u.start), b = Math.min(s.out, u.end);
      if (b - a < 0.2) continue;
      raw.push({ at: outputSecAt(edl, i, a, tl), end: outputSecAt(edl, i, b, tl), why: u.why });
    }
  });
  raw.sort((x, y) => x.at - y.at);
  const merged: typeof raw = [];
  // Within half a second of each other: one cover, never a flash of footage between two.
  for (const c of raw) { const last = merged.at(-1); if (last && c.at <= last.end + 0.5) { last.end = Math.max(last.end, c.end); } else merged.push({ ...c }); }
  return merged.map((c, i) => ({ id: `cover-${i + 1}`, at: r2(Math.max(0, c.at)), end: r2(Math.min(tl.durationSec, c.end)), why: c.why }));
}

/** Seconds of footage still shown that must not be: each stretch's part no cover hides. */
export function uncoveredShown(edl: Edl, spans: Map<string, { start: number; end: number; why: string }[]>): { at: number; end: number; why: string }[] {
  const covers = edl.covers ?? [];
  return coversFor(edl, spans).flatMap((need) => {
    let left: { at: number; end: number }[] = [{ at: need.at, end: need.end }];
    for (const c of covers) left = left.flatMap((p) => (c.end <= p.at || c.at >= p.end ? [p] : [{ at: p.at, end: c.at }, { at: c.end, end: p.end }].filter((x) => x.end - x.at >= 0.1)));
    return left.map((p) => ({ ...p, why: need.why }));
  });
}

/** The brand's own spellings: its name as stored, and any word the person wrote in capitals or with inner capitals
 *  ("SOCIA", "iPhone"): the person's spelling of a name is the one shown. */
export function brandSpellings(prompt: string | null | undefined, brandName?: string | null): string[] {
  const out = new Set<string>();
  const add = (w: string) => { if (w.length >= 3 && /[A-Z]/.test(w) && w !== w[0] + w.slice(1).toLowerCase()) out.add(w); };
  for (const w of (brandName ?? "").split(/\s+/)) add(w.replace(/[^\p{L}\p{N}]/gu, ""));
  for (const w of (prompt ?? "").match(/\b[\p{L}\p{N}]{3,}\b/gu) ?? []) if (w === w.toUpperCase() && /\p{L}{3}/u.test(w) && !/^(I|OK|AM|PM|USA|UK|AI|CTA)$/.test(w)) add(w); else if (/^\p{Ll}+\p{Lu}/u.test(w)) add(w);
  return [...out].slice(0, 6);
}

/** A text with every other casing of those names in their own spelling. */
export function respell(text: string, spellings: string[]): string {
  let t = text;
  for (const s of spellings) t = t.replace(new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), s);
  return t;
}

/** Covers from anywhere (the browser, stored JSON), bounded to the cut's length; undefined when there are none. */
export function sanitizeCovers(v: unknown, totalSec: number): EdlCover[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, 12).flatMap((c, i) => {
    const o = c as Partial<EdlCover> | null;
    if (!o || typeof o.at !== "number" || typeof o.end !== "number" || !Number.isFinite(o.at) || !Number.isFinite(o.end)) return [];
    const at = Math.max(0, Math.min(totalSec, o.at)), end = Math.max(0, Math.min(totalSec, o.end));
    if (end - at < 0.1) return [];
    return [{ id: typeof o.id === "string" && /^[\w-]{1,24}$/.test(o.id) ? o.id : `cover-${i + 1}`, at: r2(at), end: r2(end), why: typeof o.why === "string" ? o.why.slice(0, 120) : "" }];
  });
  return out.length ? out : undefined;
}

/** Spellings from anywhere, bounded; undefined when there are none. */
export function sanitizeSpellings(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((s): s is string => typeof s === "string" && /^[\p{L}\p{N}]{2,30}$/u.test(s)).slice(0, 6);
  return out.length ? out : undefined;
}

/** The cut with its covers set and the brand's spelling kept in its text, graphics and post caption. Unchanged (the
 *  same object) when there is nothing to do. */
export function coverAndSpell(edl: Edl, rows: { id: string; card?: ClipCard | null }[], prompt: string | null | undefined, brandName?: string | null): Edl {
  const terms = hideTerms(prompt);
  const spans = new Map(rows.map((r) => [r.id, unusableSpans(r.card, terms)] as const).filter(([, v]) => v.length));
  const covers = coversFor(edl, spans);
  const spellings = brandSpellings(prompt, brandName);
  if (!covers.length && !spellings.length) return edl;
  const sp = (t: string) => (spellings.length ? respell(t, spellings) : t);
  const scene = (c: EdlScene): EdlScene => ({ ...c, text: sp(c.text), ...(c.label ? { label: sp(c.label) } : {}), ...(c.lines ? { lines: c.lines.map(sp) } : {}), ...(c.items ? { items: c.items.map((x) => ({ ...x, text: sp(x.text) })) } : {}) });
  return {
    ...edl,
    ...(covers.length ? { covers } : {}),
    ...(spellings.length ? { spellings, text: edl.text.map((t) => ({ ...t, text: sp(t.text) })), caption: sp(edl.caption), ...(edl.scenes ? { scenes: edl.scenes.map(scene) } : {}) } : {}),
  };
}

/** For the graphics step: where the footage is covered, so graphics carry those stretches ("" when none). */
export function coverNote(edl: Pick<Edl, "covers">): string {
  const c = edl.covers ?? [];
  if (!c.length) return "";
  const when = c.map((x) => `${x.at.toFixed(1)}s to ${x.end.toFixed(1)}s`).join(", ");
  return `\n\nThe footage is hidden behind a full-screen panel from ${when} while the person keeps talking. Fill those stretches with graphics, one after another, each carrying what is said there; they are the video's picture there.`;
}
