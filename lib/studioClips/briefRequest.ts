// What each screen sends when a cut is made from a brief, as the four parts of lib/studioClips/briefParts.ts. Kept
// here, pure and tested (briefRequest.test.ts), so the screens cannot drift back to joining SOCIA's text onto the
// person's words: QuickEdit (the one-screen editor) and BriefPanel (Build from clips) both call these.
import { DEFAULT_CREATIVE, asksText, type Creative, type CreativeKey } from "./creative";
import { joinText, type BriefParts } from "./briefParts";

const text = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);

/** The settings of `c` whose keys are in `keys`, as the asks text; "" when none of them says anything. */
const asksFor = (c: Creative, keys: CreativeKey[]): string => asksText({ ...DEFAULT_CREATIVE, ...Object.fromEntries(keys.map((k) => [k, c[k]])) } as Creative);

/**
 * What the one-screen editor sends for a cut made from the picture.
 * `mine` holds the settings the person set themselves; every other setting in force was SOCIA's recommendation.
 * `helper`: the text in the box is SOCIA's ("Help me write a prompt") and was not changed since; `before` is what
 * the person had typed before asking for help.
 */
export function quickEditBrief(a: { typed: string; helper?: { before: string } | null; creative: Creative; mine: Partial<Creative>; voiceLength?: string | null; guide: string }): Required<BriefParts> {
  const keys = Object.keys(a.creative) as CreativeKey[];
  const own = keys.filter((k) => k in a.mine);
  const recommended = asksFor(a.creative, keys.filter((k) => !(k in a.mine)));
  return {
    prompt: a.helper ? text(a.helper.before) : text(a.typed),
    expanded: a.helper ? text(a.typed) : null,
    chosen: joinText(asksFor(a.creative, own), a.voiceLength),
    guide: joinText(a.guide, recommended ? `Settings SOCIA suggests for this footage: ${recommended}` : null),
  };
}

/**
 * What the prompt panel (Build from clips) sends. `improved`: the text is SOCIA's improved version of `before` and
 * was not changed since. The direction is the person's only when they changed it themselves; the one it starts
 * with (the default, or the one read from a reference or the account's style) is SOCIA's.
 */
export function panelBrief(a: { typed: string; improved?: { before: string } | null; directionText: string | null; directionTouched: boolean; cutPausesLine?: string | null }): Required<BriefParts> {
  return {
    prompt: a.improved ? text(a.improved.before) : text(a.typed),
    expanded: a.improved ? text(a.typed) : null,
    chosen: joinText(a.cutPausesLine, a.directionTouched ? a.directionText : null),
    guide: a.directionTouched ? null : text(a.directionText),
  };
}
