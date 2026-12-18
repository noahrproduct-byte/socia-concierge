// The kind of video decides how it is paced, joined and lettered. Until 2026-12-18 that style was chosen before anyone
// had looked at the footage (profiles.ts pickStyle: the words typed, how much talk there is, the account's niche), told
// to the cut model as the rule that wins, and enforced on its cut: a florist's working day was read rightly as a day
// and still cut as "calm and premium". A style the person asked for always wins. Pure.
import type { EditStyleId } from "@/lib/studioClips/profiles";
import { KINDS, type Kind } from "./kinds";
import { cleanRead } from "./read";

export type KindStyle = { id: EditStyleId; why: string; /** the house shapes (houseStyle.ts) this kind can be cut as */ genres: readonly string[] };

/** The style of a cut whose kind was read (RawEdl or Edl `read`); null with no usable read. */
export function kindStyle(read: unknown): KindStyle | null {
  const r = cleanRead(read);
  if (!r) return null;
  const kind: Kind = KINDS[r.kind], also: Kind | null = r.also ? KINDS[r.also] : null;
  return { id: kind.style, why: `of the kind of video it is: ${kind.label.toLowerCase()}`, genres: [...kind.genres, ...(also?.genres ?? [])] };
}
