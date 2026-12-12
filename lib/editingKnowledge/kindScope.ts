// A brand's own "kind of video" as a scope on a preference (Phase 3, Personal Editing DNA, slice "kinds"). Pure.
//
// A preference's `formats` holds either the ten fixed content formats of the shared style schema (style.ts FORMATS)
// or exactly one entry `kind:<key>`, never both and never two kinds (types.ts preferenceInput; the database checks
// the same, supabase/editing-dna-kinds.sql). The key is the brand's own name for a kind of video, normalised by
// kindKey, so names that differ only in capitals, spacing or the way an accent is written are one kind.
//
// Retrieval (retrieve.ts) uses a kind-scoped preference only on a cut whose request names that exact key, and
// otherwise leaves it out with a record and nothing else (inventory D66): no "avoid" constraint and no "kind
// unknown" constraint, so a cut that names no kind is exactly what it was without the kind's preferences. The
// kind's name and key are never given to the editing model. Nothing reads a kind from words: a kind is only ever
// an exact key match.
//
// A kind entry is written only by an answer for one kind on My editing style, and a cut names a kind only where the
// person chose one under "Kind of video" in Make a video your way (CUTS_NAME_KINDS; lib/editingDna/cutKinds.ts). Both
// are behind the setting EDITING_DNA_KINDS (kindsFlag.ts), which is set nowhere.

/** A kind's name as it is shown: one way of writing each accent, single spaces, none at the ends. */
export const kindName = (name: string): string => name.normalize("NFC").trim().replace(/\s+/g, " ");
/** What makes two names one kind: the shown name, whatever its capitals. */
export const kindKey = (name: string): string => kindName(name).toLowerCase();

/** The prefix of a kind entry in a preference's `formats`. */
export const KIND_PREFIX = "kind:";
/** The longest key, in code points (the database counts characters the same way: 5 for the prefix, 165 in all). */
export const KIND_KEY_MAX = 160;

/** Code points, not UTF-16 units, so a key is measured as the database measures it. */
const codePoints = (s: string): number => Array.from(s).length;

/** Whether `key` is a key as kindKey makes it, 1 to KIND_KEY_MAX code points long. */
export const isKindKey = (key: string): boolean => key.length > 0 && key === kindKey(key) && codePoints(key) <= KIND_KEY_MAX;

/**
 * The `formats` entry for a kind, from its name or its key (both give the same entry). Throws a RangeError for a
 * name with no key (nothing but spaces) or one whose key is longer than KIND_KEY_MAX: a caller checks isKindKey
 * first where a name comes from stored rows.
 */
export function kindScope(name: string): string {
  const key = kindKey(name);
  if (!isKindKey(key)) throw new RangeError(key ? `A kind of video's key is at most ${KIND_KEY_MAX} characters.` : "A kind of video needs a name.");
  return `${KIND_PREFIX}${key}`;
}

/** The key a `formats` entry scopes to, or null where it is not a well-formed kind entry (a fixed format, `kind:` alone, a key that is not normalised or too long). */
export function kindOfScope(entry: string): string | null {
  if (!entry.startsWith(KIND_PREFIX)) return null;
  const key = entry.slice(KIND_PREFIX.length);
  return isKindKey(key) ? key : null;
}

/**
 * A preference's `formats` split in two: the entries that are not kind entries (`fixed`; the schema lets only the
 * ten fixed formats in) and the keys of the kind entries (`kinds`). An entry that starts with KIND_PREFIX but is not
 * well formed is in `kinds` as `malformed`, so a reader can fail closed on it.
 */
export function splitScope(formats: readonly string[] | null | undefined): { fixed: string[]; kinds: string[]; malformed: number } {
  const fixed: string[] = [];
  const kinds: string[] = [];
  let malformed = 0;
  for (const f of formats ?? []) {
    if (!f.startsWith(KIND_PREFIX)) { fixed.push(f); continue; }
    const key = kindOfScope(f);
    if (key === null) malformed += 1;
    else kinds.push(key);
  }
  return { fixed, kinds, malformed };
}

/** Whether a preference's `formats` scope it to a kind of video, well formed or not. */
export const hasKindScope = (formats: readonly string[] | null | undefined): boolean => (formats ?? []).some((f) => f.startsWith(KIND_PREFIX));

/**
 * The one kind key a well-formed kind scope names: exactly one kind entry and nothing else. Null for a brand-wide or
 * fixed-format scope, and for any malformed or mixed one (which a reader treats as "not for this request").
 */
export function scopedKind(formats: readonly string[] | null | undefined): string | null {
  const s = splitScope(formats);
  return s.kinds.length === 1 && !s.fixed.length && !s.malformed ? s.kinds[0] : null;
}

/**
 * Whether cuts name a kind of video, by where a cut is started. One truth for the screen and the docs: true for the
 * brief route since step 3, which passes the kind the person chose (app/api/studio/projects/[id]/brief,
 * lib/editingDna/cutKinds.ts), and only while the setting is on (kindsFlag.ts cutsNameKinds) and the brand's confirmed
 * profile governs its cuts. No other place that starts a cut names one.
 */
export const CUTS_NAME_KINDS: { readonly brief: boolean } = { brief: true };
