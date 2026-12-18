// One talking clip and a prompt (Noah's test, 2026-12-12: "Make a 60 second ad … don't show that part, use animated
// text and graphics over my voice instead … end on the 25% off offer"). The free word cut tidies a clip and adds
// captions; it never reads the prompt. Noah, 2026-12-13: "it should do whatever the prompt tells it to do." So the free
// cut is used only with no prompt, or one asking only for what that cut does, and no stretch of the clip that can't be
// shown while someone talks. Anything else goes to the full editor, at the price shown before Make the video.
//
// Then, in the full editor: footage that must not be seen (the prompt says not to show it, or the analysis rated it
// unusable while the person keeps talking) is never shown. The voice plays on and a full-frame cover sits directly
// over the picture, under every text line, graphic and caption (EdlCover, drawn in ClipComposition). Covers are kept
// in the clip's own time, so trims and moves keep them on the footage they hide. And the brand's own spelling
// ("SOCIA", not "Socia") is kept in captions, text and graphics. Pure.

import { clearGrid } from "./grid";
import { outputSecAt } from "./outputTime";
import { timeline, type Timeline } from "./timeline";
import { MIN_CUT_SEC } from "./tracks";
import type { ClipCard, Edl, TranscriptWord } from "./types";
import type { EdlScene } from "./scenes";

/** A stretch of one clip (clip seconds) that is covered wherever it plays: only its sound is heard. */
export type EdlCover = { id: string; clipId: string; start: number; end: number; why: string };
type Span = { start: number; end: number; why: string };

// ------------------------------------------------------------------ which path makes the video ----

/** Words a request for only the free cut is made of: tidy it, cut the pauses and mistakes, add captions. */
const PLAIN = /\b(please|pls|just|only|this|that|the|a|an|my|it|its|me|for|of|and|with|in|on|to|up|out|all|any|some|clip|video|reel|make|turn|into|give|add|put|keep|tidy|clean|cleanup|edit|cut|trim|remove|take|get|rid|skip|drop|lose|don'?t|do|not|use|ums?|uhs?|ahs?|erm|filler|fillers|words?|pauses?|silences?|silent|gaps?|dead|air|mistakes?|stumbles?|retakes?|bad|takes?|captions?|subtitles?|bold|big|readable|auto|automatic|simple|quick|nice|neat|tight|tighter|short|from|footage|raw|as|is|can|you|could|would|i|want|need|like|parts?|bits?)\b/g;
/** Whether a prompt asks only for what the free cut does. */
export function plainCutOnly(prompt: string | null | undefined): boolean {
  const p = (prompt ?? "").toLowerCase();
  // Refusing what the free cut always does ("no captions", "don't add subtitles") is a request it can't carry out.
  if (/\b(no|without|don'?t (?:add|use|want|put)|do not (?:add|use|want|put))\s+(?:any\s+)?(captions?|subtitles?)\b/.test(p)) return false;
  return p.replace(PLAIN, " ").replace(/[^a-z]+/g, " ").trim() === "";
}

/**
 * What a prompt asks for beyond a tidy word cut and captions, in plain words; empty = the free word cut does all of it.
 * Any prompt that is not only a plain cut is carried out by the full editor; the named kinds explain the price line.
 */
export function editorAsks(prompt: string | null | undefined): string[] {
  const p = (prompt ?? "").toLowerCase();
  if (!p.trim() || plainCutOnly(p)) return [];
  const out: string[] = [];
  const has = (re: RegExp) => re.test(p);
  if (has(/\b(graphics?|animat\w*|motion graphics|text on screen|on-screen text|animated text|title card|overlay|icons?|counter|chart|infographic|b-?roll)\b/)) out.push("graphics or animation");
  if (has(/\b\d{1,3}\s*(s|sec|secs|second|seconds)\b|\b(under a minute|minute long|\d{1,2} ?min(ute)? (video|reel|ad|clip))\b/)) out.push("a length");
  if (has(/\b(black and white|b&w|colou?r grade|cinematic|tech ad|aesthetic|filter|(clean|dark|bright|moody|minimal|retro|vintage|modern|warm|cool|premium|luxury) (look|style|feel))\b/)) out.push("a look");
  if (has(/\b(music|song|soundtrack|sound effects?|sfx)\b/)) out.push("music or sound");
  if (hideTerms(prompt).length) out.push("hiding part of the picture");
  if (has(/\b(end (on|with)|call to action|cta|link in bio|sign up|book now|dm me)\b|\d+ ?% off/)) out.push("an ending or a call to action");
  return out.length ? out : ["what your prompt describes"];
}

// ------------------------------------------------------------------ footage that must not be seen ----

/** Words that never name a thing in the picture to hide. */
const NOT_A_THING = new Set(["the", "a", "an", "my", "our", "your", "that", "this", "these", "those", "part", "parts", "bit", "bits", "section", "it", "there", "camera", "phone", "footage", "shot", "shots", "clip", "video", "where", "when", "while", "of", "at", "on", "to", "and", "i", "me", "we", "he", "she", "they", "look", "looks", "looking", "talk", "talking", "say", "saying", "am", "is", "are", "was", "be", "um", "ums", "uh", "pause", "pauses", "silence", "silences", "filler", "fillers", "word", "words", "music", "sound", "audio", "voice", "background", "mistake", "mistakes", "take", "takes", "any", "all", "some", "first", "last", "end", "start", "middle", "half", "way", "down", "up", "just", "only", "also", "again", "instead", "use", "show", "hide"]);

/** The things the prompt says not to show ("the camera points at my notebook, so don't show that part"): the nouns
 *  after "at" when there is one, else the words named, to match against what the analysis saw in each moment. */
export function hideTerms(prompt: string | null | undefined): string[] {
  const p = (prompt ?? "").toLowerCase();
  const terms = new Set<string>();
  const grab = (phrase: string) => {
    const after = / at (.+)$/.exec(` ${phrase}`)?.[1] ?? phrase;
    after.split(/[^a-z]+/).filter((w) => w.length >= 3 && !NOT_A_THING.has(w)).slice(0, 3).forEach((w) => terms.add(w.replace(/s$/, "")));
  };
  // "don't show the notebook", "never show my desk", "hide the pen"
  for (const m of p.matchAll(/\b(?:don'?t|do not|never) show\s+([a-z ]{3,50}?)(?=[,.;!]|\binstead\b|\buse\b|$)/g)) grab(m[1]);
  for (const m of p.matchAll(/\bhide\s+([a-z ]{3,40}?)(?=[,.;!]|\bwith\b|\binstead\b|$)/g)) grab(m[1]);
  // "the camera points at my notebook", "the phone is pointed at the desk"
  for (const m of p.matchAll(/\b(?:camera|phone|lens)\b[a-z ]{0,20}?\b(?:points?|pointing|pointed|aimed|turns?|turned) (?:at|to|towards?|down at)\s+([a-z ]{3,40}?)(?=[,.;!]|\bso\b|\band\b|$)/g)) grab(`at ${m[1]}`);
  return [...terms].slice(0, 6);
}

/** What the person said not to show, kept on the cut so a later "make it faster" doesn't forget it. The server's own
 *  record, like motionRun: never taken from the browser (server.ts saveBuildEdl). */
type Hiding = Edl & { hides?: string[]; shows?: string[]; said?: string };
/** The text this video was last made from, as they typed it: sent again unchanged, it says nothing new. The server's own. */
export const saidOf = (e: Edl | null | undefined): string | undefined => (e as Hiding | null | undefined)?.said ?? e?.brief?.prompt?.trim();
export const withSaid = (e: Edl, said: string | undefined): Edl => { const { said: _s, ...rest } = e as Hiding; void _s; return { ...rest, ...(said && said !== e.brief?.prompt?.trim() ? { said } : {}) } as Edl; };
export const hidesOf = (e: Edl | null | undefined): string[] => (e as Hiding | null | undefined)?.hides ?? [];
/** The same, or undefined where nothing was ever decided on this cut: an empty list says they asked to see it all again. */
export const hidesKept = (e: Edl | null | undefined): string[] | undefined => (e as Hiding | null | undefined)?.hides;
/** Hidden before and asked for since (unseen.ts). */
export const showsOf = (e: Edl | null | undefined): string[] => (e as Hiding | null | undefined)?.shows ?? [];
export const withHides = (e: Edl, hides: string[] | undefined, shows: string[] = []): Edl => { const { hides: _h, shows: _s, ...rest } = e as Hiding; void [_h, _s]; return { ...rest, ...(hides ? { hides } : {}), ...(shows.length ? { shows } : {}) } as Edl; };
const ASKED_WHY = "you asked not to show the ";
/** The covers as what is hidden now has them: those over things nobody may see are worked out again, every time, since the make screen starts each version from its first cut. */
export function coversAfter(edl: Edl, rows: { id: string; card?: ClipCard | null; transcript?: { words?: TranscriptWord[] | null } | null }[], hides: string[]): Edl {
  const had = edl.covers ?? [], kept = had.filter((c) => !c.why.startsWith(ASKED_WHY));
  let out = edl;
  if (kept.length !== had.length) { out = { ...edl, covers: kept }; if (!kept.length) delete out.covers; }
  if (!hides.length) return out;
  return withCovers(out, new Map(rows.map((r) => [r.id, unusableSpans(r.card, hides, r.transcript?.words).filter((s) => s.why.startsWith(ASKED_WHY))] as const).filter(([, v]) => v.length)));
}

/** The longest part of a stretch of a clip that none of these reach, when it is long enough to be a shot. */
export function inSight(s: { clipId: string; in: number; out: number }, hidden: { clipId: string; start: number; end: number }[]): { in: number; out: number } | null {
  let parts = [{ in: s.in, out: s.out }];
  for (const c of hidden) if (c.clipId === s.clipId) parts = parts.flatMap((p) => (c.end <= p.in || c.start >= p.out ? [p] : [{ in: p.in, out: c.start }, { in: c.end, out: p.out }]));
  const best = parts.reduce((a, b) => (b.out - b.in > a.out - a.in ? b : a), { in: 0, out: 0 });
  return best.out - best.in >= MIN_CUT_SEC ? { in: r2(best.in), out: r2(best.out) } : null;
}

/**
 * What is drawn over the covers, which can't hide it there, without what is hidden: the wall of clips over the opening
 * (grid.ts), and footage laid over the talking, whoever laid it (a theme lays its own before this request was read).
 */
export function overCovers(edl: Edl, rows: { id: string; duration_s?: number | null; card?: ClipCard | null; transcript?: { words?: TranscriptWord[] | null } | null }[], hides: string[]): Edl {
  if ((!edl.grid && !edl.broll) || !hides.length) return edl;
  const hidden = rows.flatMap((r) => unusableSpans(r.card, hides, r.transcript?.words).filter((s) => s.why.startsWith(ASKED_WHY)).map((s) => ({ ...s, clipId: r.id })));
  if (!hidden.length) return edl;
  let out = edl;
  const broll = edl.broll?.flatMap((b) => { const left = inSight(b, hidden); return !left ? [] : left.in === b.in && left.out === b.out ? [b] : [{ ...b, ...left }]; });
  if (broll && (broll.length !== edl.broll!.length || broll.some((b, i) => b !== edl.broll![i]))) { out = { ...out, broll }; if (!broll.length) delete out.broll; }
  if (!edl.grid) return out;
  const grid = clearGrid(edl.grid, rows.map((r) => ({ id: r.id, durationSec: r.duration_s ?? 0 })), (id, from, to) => hidden.some((s) => s.clipId === id && s.start < to && s.end > from));
  if (grid === edl.grid) return out;
  if (grid) return { ...out, grid };
  const { grid: _g, ...rest } = out; void _g;
  return { ...rest, notes: edl.notes.filter((n) => !n.startsWith(GRID_NOTE)) };
}
/** How the note about the wall of clips begins (server.ts): it goes when the wall does. */
export const GRID_NOTE = "SOCIA laid the opening out as a ";

/** A thing's word in a label, its plural too. `\\b` knows only unaccented letters, so a name with an accent has its own ends. */
const named = (w: string) => (/^[a-z-]+$/.test(w) ? new RegExp(`\\b${w}s?\\b`) : new RegExp(`(?<!\\p{L})${w}s?(?!\\p{L})`, "u"));

const spoken = (words: TranscriptWord[] | null | undefined, a: number, b: number) => (words ?? []).filter((w) => w.endMs / 1000 > a && w.startMs / 1000 < b).length;
/**
 * The clip's stretches (clip seconds) that must not be shown: moments of what the prompt said not to show, and
 * moments the analysis rated unusable while the person talks over them (silent ones the editor simply leaves out).
 * Only the moment's own label is matched ("no notebook visible" is in a note, never a label). The analysis's fallback
 * for a clip it couldn't log ("whole clip") is no judgement of the picture, so never counts.
 */
export function unusableSpans(card: ClipCard | null | undefined, terms: string[], words?: TranscriptWord[] | null): Span[] {
  if (!card) return [];
  const out: Span[] = [];
  for (const m of card.moments ?? []) {
    if (!(m.end > m.start) || m.label === "whole clip") continue;
    const label = m.label.normalize("NFC").toLowerCase();
    if (/\b(no|not|without)\b/.test(label)) continue;
    // A thing of several words is in the label when all of them are, in any order: "notebook page", "a page of the notebook".
    const hit = terms.map((t) => { const found = t.split(" ").map((w) => named(w).exec(label)?.[0]); return found.every(Boolean) ? found.join(" ") : undefined; }).find(Boolean);
    if (hit) out.push({ start: lead(m.start), end: m.end, why: `${ASKED_WHY}${hit}` });
    else if (m.strength === "weak" && m.end - m.start >= 1 && spoken(words, m.start, m.end) >= 3) out.push({ start: lead(m.start), end: m.end, why: "the picture there can't be used while you talk" });
  }
  return out;
  // A stretch read from the words starts on its first word, but the camera usually turns in the pause before it
  // (founder ad, 2026-12-13: the notebook showed for 1.2 s after "place."). The cover takes in that pause, back to
  // the end of the last word said, 1.5 s at most; the clip has no shot changes measured to start it on instead.
  function lead(start: number): number {
    const said = (words ?? []).filter((w) => w.text.trim());
    // No words to go by, or a word being said across the start: the stretch starts where it was read.
    if (!said.length || said.some((w) => w.startMs / 1000 < start - 0.01 && w.endMs / 1000 > start + 0.01)) return start;
    const before = said.filter((w) => w.endMs / 1000 <= start + 0.01).map((w) => w.endMs / 1000);
    const last = before.length ? Math.max(...before) : 0;
    return r2(Math.max(last, start - 1.5, 0));
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** The covers a cut needs for those stretches, in clip time, one per stretch of a clip the cut plays. */
/** Every showing of a hidden thing is covered, in a video of many clips too (a cut made without the craft guide keeps its old limit, withCovers). */
const COVERS_MAX = 60;
export function coversFor(edl: Edl, spans: Map<string, Span[]>): EdlCover[] {
  const used = new Set(edl.segments.map((s) => s.clipId));
  return [...spans].filter(([id]) => used.has(id)).flatMap(([clipId, list]) => list.map((u) => ({ clipId, start: r2(u.start), end: r2(u.end), why: u.why }))).map((c, i) => ({ id: `cover-${i + 1}`, ...c }));
}

/** Where covers play in the finished video (output seconds), merged: one cover over neighbouring stretches, never a
 *  flash of footage between two. */
export function coverSpans(edl: Pick<Edl, "covers" | "segments"> & Edl, tl: Timeline = timeline(edl)): { id: string; at: number; end: number; why: string }[] {
  const covers = edl.covers ?? [];
  if (!covers.length || !edl.segments.length) return [];
  const raw: { at: number; end: number; why: string }[] = [];
  edl.segments.forEach((s, i) => {
    for (const c of covers) {
      if (c.clipId !== s.clipId) continue;
      const a = Math.max(s.in, c.start), b = Math.min(s.out, c.end);
      if (b - a < 0.05) continue;
      raw.push({ at: outputSecAt(edl, i, a, tl), end: outputSecAt(edl, i, b, tl), why: c.why });
    }
  });
  raw.sort((x, y) => x.at - y.at);
  const merged: typeof raw = [];
  for (const c of raw) { const last = merged.at(-1); if (last && c.at <= last.end + 0.5) last.end = Math.max(last.end, c.end); else merged.push({ ...c }); }
  return merged.map((c, i) => ({ id: `cover-out-${i + 1}`, at: r2(Math.max(0, c.at)), end: r2(Math.min(tl.durationSec, c.end)), why: c.why }));
}

/** Footage still shown that must not be (output seconds): each stretch's part that plays with no cover over it. */
export function uncoveredShown(edl: Edl, spans: Map<string, Span[]>): { at: number; end: number; why: string }[] {
  const covers = edl.covers ?? [];
  const left = new Map<string, Span[]>();
  for (const [clipId, list] of spans) {
    const mine = covers.filter((c) => c.clipId === clipId);
    left.set(clipId, list.flatMap((u) => {
      let parts: Span[] = [u];
      for (const c of mine) parts = parts.flatMap((p) => (c.end <= p.start || c.start >= p.end ? [p] : [{ ...p, end: c.start }, { ...p, start: c.end }].filter((x) => x.end - x.start >= 0.1)));
      return parts;
    }));
  }
  return coverSpans({ ...edl, covers: coversFor(edl, left) });
}

/** The covers with every stretch still shown added (the repair). */
export function withCovers(edl: Edl, spans: Map<string, Span[]>): Edl {
  const add = coversFor(edl, spans).filter((n) => !(edl.covers ?? []).some((c) => c.clipId === n.clipId && c.start <= n.start && c.end >= n.end));
  if (!add.length) return edl;
  // Those over footage the cut plays come first, so a limit never leaves one of them out.
  const plays = (c: { clipId: string; start: number; end: number }) => edl.segments.some((s) => s.clipId === c.clipId && s.in < c.end && s.out > c.start);
  const all = [...(edl.covers ?? []), ...add], ordered = edl.read && all.length > COVERS_MAX ? [...all.filter(plays), ...all.filter((c) => !plays(c))] : all;
  return { ...edl, covers: ordered.slice(0, edl.read ? COVERS_MAX : 12).map((c, i) => ({ ...c, id: `cover-${i + 1}` })) };
}

// ------------------------------------------------------------------ the brand's own spelling ----

/** Capitals that are emphasis, not a name. */
const SHOUT = new Set(["PLEASE", "REALLY", "VERY", "DON", "DONT", "NOT", "NEVER", "ALWAYS", "ONLY", "MUST", "FREE", "NEW", "SALE", "NOW", "BIG", "HUGE", "ALL", "AND", "THE", "YOU", "YOUR", "STOP", "WOW", "OMG", "LOL", "USA", "CTA", "FAQ", "DIY", "ASAP", "AKA", "ETC", "BTW", "FYI", "TBH", "IMO", "NYC", "LA", "AI"]);
/** The brand's own spellings: its name as stored, and a name the person wrote in capitals or with inner capitals
 *  ("SOCIA", "iPhone"). A word in capitals counts as a name when it follows "my app / brand / business / company /
 *  shop / store", "called" or "named", or is written that way twice; emphasis ("PLEASE", "DON'T") never does. */
export function brandSpellings(prompt: string | null | undefined, brandName?: string | null): string[] {
  const out = new Set<string>();
  for (const w of (brandName ?? "").split(/\s+/)) { const x = w.replace(/[^\p{L}\p{N}]/gu, ""); if (x.length >= 3 && /\p{Lu}/u.test(x) && x !== x[0] + x.slice(1).toLowerCase()) out.add(x); }
  const p = prompt ?? "";
  const caps = [...p.matchAll(/(?<![\p{L}\p{N}'’])(\p{Lu}[\p{Lu}\p{N}]{2,})(?![\p{L}\p{N}'’])/gu)].map((m) => ({ w: m[1], i: m.index ?? 0 })).filter((x) => !SHOUT.has(x.w));
  for (const { w, i } of caps) {
    const before = p.slice(Math.max(0, i - 40), i).toLowerCase();
    if (/\b(app|brand|business|company|shop|store|product|called|named)\s+$/.test(before) || caps.filter((c) => c.w === w).length >= 2) out.add(w);
  }
  for (const m of p.matchAll(/(?<![\p{L}'’])(\p{Ll}+\p{Lu}[\p{L}\p{N}]*)(?![\p{L}'’])/gu)) if (m[1].length >= 3) out.add(m[1]);
  return [...out].slice(0, 6);
}

/** A text with every other casing of those names in their own spelling. */
export function respell(text: string, spellings: string[]): string {
  let t = text;
  for (const s of spellings) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}'’])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}'’])`, "giu"), s);
  return t;
}

// ------------------------------------------------------------------ applied to a cut ----

/** The cut with its covers set and the brand's spelling kept in its text, graphics and post caption. Unchanged (the
 *  same object) when there is nothing to do. */
export function coverAndSpell(edl: Edl, rows: { id: string; card?: ClipCard | null; transcript?: { words?: TranscriptWord[] | null } | null }[], prompt: string | null | undefined, brandName?: string | null, /** what is hidden on this cut already decided (hidesOf), in place of reading the prompt */ hides?: string[]): Edl {
  const terms = hides ?? hideTerms(prompt);
  const spans = new Map(rows.map((r) => [r.id, unusableSpans(r.card, terms, r.transcript?.words)] as const).filter(([, v]) => v.length));
  const covered = withCovers(edl, spans);
  const spellings = brandSpellings(prompt, brandName);
  if (covered === edl && !spellings.length) return edl;
  return spellings.length ? spelled({ ...covered, spellings }) : covered;
}

/** Whether a stretch of a clip holds footage that must not be seen: for footage about to be laid over the talking. */
export function mustNotShow(rows: { id: string; card?: ClipCard | null; transcript?: { words?: TranscriptWord[] | null } | null }[], prompt?: string | null, /** what is hidden on this cut already decided (hidesOf), in place of reading the prompt */ hides?: string[]): (clipId: string, from: number, to: number) => boolean {
  const terms = hides ?? hideTerms(prompt ?? null), spans = new Map(rows.map((r) => [r.id, unusableSpans(r.card, terms, r.transcript?.words)] as const));
  return (clipId, from, to) => (spans.get(clipId) ?? []).some((s) => s.start < to && s.end > from);
}

/** The brand's spelling applied to the cut's text lines, graphics and post caption (captions apply it as they draw). */
export function spelled(edl: Edl): Edl {
  const names = edl.spellings ?? [];
  if (!names.length) return edl;
  const sp = (t: string) => respell(t, names);
  const scene = (c: EdlScene): EdlScene => ({ ...c, text: sp(c.text), ...(c.label ? { label: sp(c.label) } : {}), ...(c.lines ? { lines: c.lines.map(sp) } : {}), ...(c.items ? { items: c.items.map((x) => ({ ...x, text: sp(x.text) })) } : {}) });
  return { ...edl, text: edl.text.map((t) => ({ ...t, text: sp(t.text) })), caption: sp(edl.caption), ...(edl.scenes ? { scenes: edl.scenes.map(scene) } : {}) };
}

/** For the graphics step: where the footage is covered, so graphics carry those stretches ("" when none). */
export function coverNote(edl: Edl): string {
  const c = coverSpans(edl);
  if (!c.length) return "";
  const when = c.map((x) => `${x.at.toFixed(1)}s to ${x.end.toFixed(1)}s`).join(", ");
  return `\n\nThe footage is hidden behind a full-screen panel from ${when} while the person keeps talking. They are the video's picture there: fill them with graphics back to back, a new one every 1 to 3 seconds, each carrying what is said under it (a list as its items are said, a tick for each benefit, a number as it is said, the brand's name as a big wordmark when it is said). No stretch of the panel stays empty for longer than 3 seconds.`;
}

// ------------------------------------------------------------------ kept by the editor's save ----

/** Covers from anywhere (the browser, stored JSON), bounded, for clips the cut still has; undefined when none. */
export function sanitizeCovers(v: unknown, clipIds: Set<string>): EdlCover[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, COVERS_MAX).flatMap((c, i) => {
    const o = c as Partial<EdlCover> | null;
    if (!o || typeof o.clipId !== "string" || !clipIds.has(o.clipId) || typeof o.start !== "number" || typeof o.end !== "number" || !Number.isFinite(o.start) || !Number.isFinite(o.end)) return [];
    const start = Math.max(0, o.start), end = Math.max(0, o.end);
    if (end - start < 0.1) return [];
    return [{ id: typeof o.id === "string" && /^[\w-]{1,24}$/.test(o.id) ? o.id : `cover-${i + 1}`, clipId: o.clipId, start: r2(start), end: r2(end), why: typeof o.why === "string" ? o.why.slice(0, 120) : "" }];
  });
  return out.length ? out : undefined;
}

/** Spellings from anywhere, bounded; undefined when there are none. */
export function sanitizeSpellings(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.filter((s): s is string => typeof s === "string" && /^[\p{L}\p{N}]{2,30}$/u.test(s)).slice(0, 6);
  return out.length ? out : undefined;
}
