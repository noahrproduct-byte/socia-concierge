// What a cut SOCIA has just built carries, and what a stored cut never gets (the
// 2026-11-29 ruling on PR #439: new defaults apply to newly built cuts only; a
// stored cut renders and saves exactly as before). Every build path calls
// asNewCut last (lib/studioClips/server.ts): the clean text look is written into
// the cut explicitly (textLook, the captions' own face and edge, the ending in the
// cut's own style), and a brief that asks for no text gets none. keepPersonLines
// (called where the model's cut is shaped) keeps every line the person wrote.
// Pure, unit-tested (defaultLook.test.ts).
import type { Edl, EdlText } from "./types";
import { captionBoxOf, captionFontOf } from "./style";
import { deepDiff, withOverrides } from "./themes/schema";
import { themeById } from "./themes";
import { resolveTheme } from "./themes/apply";
import { briefNoText, briefQuotedLines, keepBriefWords } from "./briefIntent";
import { timeline } from "./timeline";
import { END_CARD_SEC } from "./teach";

/** Notes that tell the person to add an opening line: never on a cut whose brief asked for no text. */
const ADD_LINE_NOTE = /\b(add|put) (an|a) (opening|text) line\b/i;
// "Text lines": the captions of what is said and any picture graphic may still be on screen, so the note says only what was done.
const NO_TEXT_NOTE = "No text lines, as the brief asked.";
const NO_CAPTIONS_NOTE = "No captions, as the brief asked.";

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The brief's own lines that the model put on screen, whole and in the cut, whatever a later step did (the ask moved to
 * the post caption, a line under the ending card dropped, a line shortened to fit a look or a step label): a line the
 * person wrote is always kept, word for word (Noah, 2026-11-29). A person's line is one the brief has in quotes. `asked`
 * is the person's own request only (askedOf in lib/studioClips/briefParts.ts): a line in quotes in SOCIA's version of
 * the prompt, its guidance or the account's style is not theirs. `raw`
 * is the model's lines before the cut was shaped. A line that is gone comes back at its time, inside the cut, ending
 * before the ending card when it can; a line that was shortened gets its words back. Pure.
 */
export function keepPersonLines(edl: Edl, raw: { at?: number; end?: number; text: string; role?: string }[] | null | undefined, asked: string | null | undefined): Edl {
  const quoted = briefQuotedLines(asked).map(norm).filter(Boolean);
  if (!quoted.length || !raw?.length) return edl;
  const total = timeline(edl).durationSec;
  const cardAt = edl.endCard ? total - END_CARD_SEC : total;
  let text = edl.text.map((t) => ({ ...t }));
  const back: EdlText[] = [];
  raw.forEach((r, i) => {
    const n = norm(r.text ?? "");
    if (!n || !quoted.includes(n)) return;
    if (text.some((t) => norm(t.text) === n)) return;
    // Shortened at a whole word somewhere on the way: the words come back.
    const cut = text.findIndex((t) => { const m = norm(t.text); return m.length > 0 && n.startsWith(`${m} `); });
    if (cut >= 0) { const { shortened: _s, ...rest } = text[cut]; void _s; text[cut] = { ...rest, text: r.text.trim() }; return; }
    const at = r2(Math.min(Math.max(0, r.at ?? 0), Math.max(0, total - 0.5)));
    const room = cardAt - at >= 0.5 ? cardAt : total;
    const end = r2(Math.min(Math.max(at + 0.5, r.end ?? at + 2.5), Math.max(at + 0.5, room)));
    back.push({ id: `tp${i + 1}`, at, end, text: r.text.trim(), role: r.role === "opening" || r.role === "cta" ? r.role : "mid", presetId: r.role === "opening" ? "hook_title" : "caption_bar" });
  });
  const changed = back.length > 0 || text.some((t, k) => t.text !== edl.text[k].text);
  if (!changed) return edl;
  text = [...text, ...back].sort((a, b) => a.at - b.at);
  return { ...edl, text, ...(back.length ? { notes: [...edl.notes, `Kept your own line${back.length === 1 ? "" : "s"} on screen: ${back.map((t) => `“${t.text}”`).join(", ")}.`] } : {}) };
}

/**
 * A cut with what the brief said about words on screen done: no text lines (and no note telling the person to add one)
 * when it asked for no text, captions off when it asked for no captions. Anything else is left as it is. `asked` is
 * the person's own request and nothing else (askedOf in lib/studioClips/briefParts.ts): never SOCIA's version of the
 * prompt, its guidance or the account's style lines. Pure.
 */
export function withoutAskedText(edl: Edl, asked: string | null | undefined): Edl {
  const no = briefNoText(asked);
  if (!no.text && !no.captions) return edl;
  let out: Edl = edl;
  if (no.text) {
    const notes = out.notes.filter((n) => !ADD_LINE_NOTE.test(n));
    out = { ...out, text: [], notes: notes.includes(NO_TEXT_NOTE) ? notes : [...notes, NO_TEXT_NOTE] };
  }
  if (no.captions && out.captions) out = { ...out, captions: null, captionsOff: true, notes: out.notes.includes(NO_CAPTIONS_NOTE) ? out.notes : [...out.notes, NO_CAPTIONS_NOTE] };
  return out;
}

/**
 * A cut SOCIA has just built, made a new cut: the clean text look written in explicitly. `brief` is the person's own
 * request when the cut came from one, and nothing else: what they typed and the settings they chose (askedOf in
 * lib/studioClips/briefParts.ts), never SOCIA's version of the prompt, its guidance or the account's style lines.
 * Their own lines were kept when the cut was shaped (keepPersonLines). Pure.
 *  - textLook "clean": live-type lines follow the Text background and wrap; a later change to the lines' font or
 *    background leaves the captions' own (lib/studioClips/style.ts pinCaptionLook).
 *  - The captions carry their own face and edge, on the style and on the theme, so the two are styled apart.
 *  - The ending is drawn in the cut's own style ("style"), not the old capitals in a black outline.
 *  - The brief's words come back as it spells them; a brief asking for no text gets none.
 */
export function asNewCut(edl: Edl, opts: { brief?: string | null } = {}): Edl {
  let out: Edl = { ...edl, textLook: "clean" };
  if (out.style) {
    const st = out.style;
    out.style = { ...st, captions: { ...st.captions, font: captionFontOf(st), textBox: captionBoxOf(st) } };
    const base = themeById(out.theme?.id);
    const resolved = base ? resolveTheme(out) : null;
    if (base && resolved) {
      const next = withOverrides(resolved, { typography: { captionFont: out.style.captions.font, captionTextBox: out.style.captions.textBox } });
      const overrides = deepDiff(base, next);
      out.theme = { id: base.id, ...(overrides ? { overrides } : {}) };
    }
  }
  if (out.endCard && !out.endCard.look) out.endCard = { ...out.endCard, look: "style" };
  if (opts.brief) out = { ...out, text: keepBriefWords(out.text, opts.brief) };
  return withoutAskedText(out, opts.brief);
}
