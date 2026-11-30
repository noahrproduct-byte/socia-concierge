// What each screen sends when a cut is made from a brief, as the four parts of lib/studioClips/briefParts.ts. Kept
// here, pure and tested (briefRequest.test.ts), so the screens cannot drift back to joining SOCIA's text onto the
// person's words: QuickEdit (the one-screen editor) and BriefPanel (Build from clips) both call these.
import { DEFAULT_CREATIVE, asksText, type Creative, type CreativeKey } from "./creative";
import { joinText, type BriefParts } from "./briefParts";

const text = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);

/** The settings of `c` whose keys are in `keys`, as the asks text; "" when none of them says anything. */
const asksFor = (c: Creative, keys: CreativeKey[]): string => asksText({ ...DEFAULT_CREATIVE, ...Object.fromEntries(keys.map((k) => [k, c[k]])) } as Creative);

/**
 * Whose the text in the prompt box is. It is SOCIA's while it is, unchanged, the text SOCIA put there: the prompt
 * helper's or improver's (`helped`), or a brief handed over from another screen (`handed`: a planned post, a
 * Discover idea, Ask SOCIA, the Dashboard), which SOCIA wrote. `before` is what the person had typed themselves
 * before it: nothing, for a handed-over brief. Once the person changes the text, it is theirs.
 * Null when the text is the person's own.
 */
export function sociaText(a: { box: string; helped?: { before: string; after: string } | null; handed?: string | null }): { before: string } | null {
  const box = a.box.trim();
  if (!box) return null;
  if (a.helped && a.helped.after.trim() === box) return { before: a.helped.before };
  if (a.handed?.trim() && a.handed.trim() === box) return { before: "" };
  return null;
}

/**
 * What the person had typed themselves when the helper or the improver is asked to work on the box. Asked a second
 * time over its own unchanged text (or over a handed-over brief), that is still what they typed the first time:
 * SOCIA's text never becomes "what the person typed" by being improved again.
 */
export const typedBefore = (a: { box: string; helped?: { before: string; after: string } | null; handed?: string | null }): string => sociaText(a)?.before ?? a.box;

/**
 * Whether the direction on the prompt panel is the person's choice. It is when they changed a setting by hand, and
 * when it came from something they chose: a ready-made style they picked, the style sheet the owner approved, a
 * style chosen in Ask SOCIA. The direction the panel starts with, the one SOCIA read from the account's videos and
 * one SOCIA set from a reference video are SOCIA's.
 */
export function directionIsTheirs(a: { touched: boolean; template: boolean; sheet: boolean; askStyle: boolean; setFromReference: boolean }): boolean {
  if (a.touched) return true;
  if (a.setFromReference) return false;
  return a.template || a.sheet || a.askStyle;
}

/**
 * What the one-screen editor sends for a cut made from the picture.
 * `mine` holds the settings the person set themselves; every other setting in force was SOCIA's recommendation.
 * `helper`: the text in the box is SOCIA's (see sociaText) and was not changed since; `before` is what the person
 * had typed before it.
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
 * What the prompt panel (Build from clips) sends. `improved`: the text is SOCIA's (see sociaText) and was not
 * changed since. `directionTheirs`: see directionIsTheirs.
 */
export function panelBrief(a: { typed: string; improved?: { before: string } | null; directionText: string | null; directionTheirs: boolean; cutPausesLine?: string | null }): Required<BriefParts> {
  return {
    prompt: a.improved ? text(a.improved.before) : text(a.typed),
    expanded: a.improved ? text(a.typed) : null,
    chosen: joinText(a.cutPausesLine, a.directionTheirs ? a.directionText : null),
    guide: a.directionTheirs ? null : text(a.directionText),
  };
}
