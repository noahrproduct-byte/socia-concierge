// What each screen sends when a cut is made from a brief, as the four parts of lib/studioClips/briefParts.ts. Kept
// here, pure and tested (briefRequest.test.ts), so the screens cannot drift back to joining SOCIA's text onto the
// person's words: QuickEdit (the one-screen editor) and BriefPanel (Build from clips) both call these.
import { DEFAULT_CREATIVE, asksText, type Creative, type CreativeKey } from "./creative";
import { joinText, type BriefParts } from "./briefParts";
import { directionText, type DirectionKey, type EditDirection } from "./editDirection";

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
 * Which settings of the prompt panel's direction are the person's choice, one by one. A setting is theirs when it
 * still has the value they set by hand (`touched`: the value they last set for each setting), or when its value is
 * the one a choice of theirs stands for (`sources`: the ready-made style they picked, the style sheet approved for
 * the account, a style chosen in Ask SOCIA). Every other setting is SOCIA's: the value the panel starts with, one
 * SOCIA read from the account's videos, one SOCIA set from a reference video. A setting they once changed by hand
 * and that something else has since overwritten is no longer theirs.
 */
export function directionOwners(a: { direction: EditDirection; touched: Partial<Record<DirectionKey, string>>; sources: (Partial<Record<DirectionKey, string>> | null | undefined)[] }): DirectionKey[] {
  return (Object.keys(a.direction) as DirectionKey[]).filter((k) => a.touched[k] === a.direction[k] || a.sources.some((s) => s?.[k] !== undefined && s[k] === a.direction[k]));
}

/**
 * Whether a setting of the one-screen editor is the person's: set by hand (`mine`), or the value a style they chose
 * in Ask SOCIA stands for, while still in force (`chose`). Every other setting in force is SOCIA's recommendation.
 */
export const creativeIsTheirs = (a: { creative: Creative; mine: Partial<Creative>; chose?: Partial<Creative> | null }, k: CreativeKey): boolean =>
  k in a.mine || (a.chose?.[k] !== undefined && a.chose[k] === a.creative[k]);

/**
 * The prompt panel's key-word choice, as data for the build (the brief route's `keyWords`): "on" when "Bold key
 * words" is the captions setting and the setting is the person's choice (see directionOwners). The panel starts on
 * "Bold key words" by default; left as SOCIA's, it asks for nothing. Never read from the text the brief carries.
 */
export function panelKeyWords(a: { direction: EditDirection; theirs: DirectionKey[] }): "on" | null {
  return a.direction.captions === "bold" && a.theirs.includes("captions") ? "on" : null;
}

/**
 * The key-word choice a brief carries, read by the brief route from the request's data only: the panel's `keyWords`
 * ("on", see panelKeyWords), or a ready-made style the person picked whose own definition highlights them
 * (styleTemplates.ts `keyWords`). Undefined otherwise: the new cut colours no key word by itself.
 */
export function briefKeyWords(a: { sent: unknown; template: { keyWords?: true } | null }): "on" | undefined {
  return a.sent === "on" || a.template?.keyWords === true ? "on" : undefined;
}

/**
 * What the one-screen editor sends for a cut made from the picture.
 * `mine` holds the settings the person set themselves; `chose` the settings a choice of theirs stands for (a style
 * chosen in Ask SOCIA), theirs while still in force. Every other setting in force was SOCIA's recommendation.
 * `helper`: the text in the box is SOCIA's (see sociaText) and was not changed since; `before` is what the person
 * had typed before it.
 */
export function quickEditBrief(a: { typed: string; helper?: { before: string } | null; creative: Creative; mine: Partial<Creative>; chose?: Partial<Creative> | null; voiceLength?: string | null; guide: string }): Required<BriefParts> {
  const keys = Object.keys(a.creative) as CreativeKey[];
  const theirs = (k: CreativeKey) => creativeIsTheirs(a, k);
  const recommended = asksFor(a.creative, keys.filter((k) => !theirs(k)));
  return {
    prompt: a.helper ? text(a.helper.before) : text(a.typed),
    expanded: a.helper ? text(a.typed) : null,
    chosen: joinText(asksFor(a.creative, keys.filter(theirs)), a.voiceLength),
    guide: joinText(a.guide, recommended ? `Settings SOCIA suggests for this footage: ${recommended}` : null),
  };
}

/**
 * What the prompt panel (Build from clips) sends. `improved`: the text is SOCIA's (see sociaText) and was not
 * changed since. `theirs`: the direction's settings that are the person's choice (see directionOwners); they go
 * with what they chose, and the rest of the direction goes as SOCIA's guidance.
 */
export function panelBrief(a: { typed: string; improved?: { before: string } | null; direction: EditDirection; theirs: DirectionKey[]; cutPausesLine?: string | null }): Required<BriefParts> {
  const all = Object.keys(a.direction) as DirectionKey[];
  return {
    prompt: a.improved ? text(a.improved.before) : text(a.typed),
    expanded: a.improved ? text(a.typed) : null,
    chosen: joinText(a.cutPausesLine, directionText(a.direction, all.filter((k) => a.theirs.includes(k)))),
    guide: text(directionText(a.direction, all.filter((k) => !a.theirs.includes(k)))),
  };
}
