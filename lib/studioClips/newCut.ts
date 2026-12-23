// What a cut SOCIA has just built carries, and what a stored cut never gets (the
// 2026-11-29 ruling on PR #439: new defaults apply to newly built cuts only; a
// stored cut renders and saves exactly as before). Every build path calls
// asNewCut last (lib/studioClips/server.ts): the clean text look is written into
// the cut explicitly (textLook, the captions' own face and edge, the ending in the
// cut's own style), and a line the person quoted keeps its words as they typed
// them. keepPersonLines (called where the model's cut is shaped) keeps every line
// the person wrote. No rule here removes lines, turns captions off or changes case
// from words in a brief (Noah, 2026-11-30): that is the editing model's to follow.
// Pure, unit-tested (defaultLook.test.ts).
import type { Edl, EdlText } from "./types";
import { captionBoxOf, captionFontOf } from "./style";
import { deepDiff, withOverrides } from "./themes/schema";
import { themeById } from "./themes";
import { resolveTheme } from "./themes/apply";
import { briefQuotedLines, keepBriefWords } from "./briefIntent";
import { timeline } from "./timeline";
import { END_CARD_SEC } from "./teach";
import { designedLine } from "@/lib/textPresets";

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
    back.push({ id: `tp${i + 1}`, at, end, text: r.text.trim(), role: r.role === "opening" || r.role === "cta" ? r.role : "mid", ...(designedLine(r.text) !== null ? { presetId: "hook_pair" as const, designed: true as const } : { presetId: r.role === "opening" ? ("hook_title" as const) : ("caption_bar" as const) }) });
  });
  const changed = back.length > 0 || text.some((t, k) => t.text !== edl.text[k].text);
  if (!changed) return edl;
  text = [...text, ...back].sort((a, b) => a.at - b.at);
  return { ...edl, text, ...(back.length ? { notes: [...edl.notes, `Kept your own line${back.length === 1 ? "" : "s"} on screen: ${back.map((t) => `“${t.text}”`).join(", ")}.`] } : {}) };
}

/**
 * A cut SOCIA has just built, made a new cut: the clean text look written in explicitly. `brief` is the person's own
 * request when the cut came from one, and nothing else: what they typed and the settings they chose (askedOf in
 * lib/studioClips/briefParts.ts), never SOCIA's version of the prompt, its guidance or the account's style lines.
 * Their own lines were kept when the cut was shaped (keepPersonLines). Pure.
 *  - textLook "clean": live-type lines follow the Text background and wrap; a later change to the lines' font or
 *    background leaves the captions' own (lib/studioClips/style.ts pinCaptionLook).
 *  - The captions carry their own face and edge, on the style and on the theme, so the two are styled apart; captions
 *    set to "Same as the text" (followFont) keep following the lines' face and only get their edge.
 *  - The ending is drawn in the cut's own style ("style"), not the old capitals in a black outline.
 *  - A line the person quoted comes back word for word, in their own letters (keepBriefWords).
 */
export function asNewCut(edl: Edl, opts: { brief?: string | null } = {}): Edl {
  let out: Edl = { ...edl, textLook: "clean" };
  if (out.style) {
    const st = out.style;
    // Captions set to "Same as the text" keep following it through "Make it again": no face is written onto them
    // (pinCaptionLook honours the follow only while no face is set).
    const follow = st.captions.followFont === true && !st.captions.font;
    out.style = { ...st, captions: { ...st.captions, ...(follow ? {} : { font: captionFontOf(st) }), textBox: captionBoxOf(st) } };
    const base = themeById(out.theme?.id);
    const resolved = base ? resolveTheme(out) : null;
    if (base && resolved) {
      const face = follow ? { captionFont: undefined, captionFollow: true } : { captionFont: out.style.captions.font };
      const next = withOverrides(resolved, { typography: { ...face, captionTextBox: out.style.captions.textBox } });
      const overrides = deepDiff(base, next);
      out.theme = { id: base.id, ...(overrides ? { overrides } : {}) };
    }
  }
  if (out.endCard && !out.endCard.look) out.endCard = { ...out.endCard, look: "style" };
  if (opts.brief) out = { ...out, text: keepBriefWords(out.text, opts.brief) };
  return out;
}
