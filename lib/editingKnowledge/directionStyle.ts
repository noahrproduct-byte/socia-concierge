// The editor's direction choices (lib/studioClips/editDirection.ts) as style values of the shared schema
// (./style.ts). A fixed field-to-field translation of the editor's own options, not a reading of words. Options
// with no place in the schema (music mood, what leads) have no entry and stay words wherever they are kept.
//
// Read by two places, so a choice means one thing in both: the approved style sheet read at retrieval time
// (./existingStyle.ts) and a ready-made style picked as a brand's starting preference on My editing style
// (lib/editingDna/coldStart.ts). Pure and browser-safe.

import { DIRECTION_OPTIONS, type DirectionKey } from "@/lib/studioClips/editDirection";
import type { StyleSpec } from "./style";

export const DIRECTION_STYLE: { readonly [K in DirectionKey]?: Readonly<Record<string, StyleSpec>> } = {
  pace: { calm: { pacing: { rhythm: "slow" } }, steady: { pacing: { rhythm: "steady" } }, fast: { pacing: { rhythm: "fast" } } },
  captions: { clean: { captions: { highlight: { mode: "none" } } }, bold: { captions: { highlight: { mode: "selective" } } }, word: { captions: { wordsPerPage: 3 } } },
  animation: { none: { animation: { motionEffects: "none" } }, subtle: { animation: { motionEffects: "minimal" } }, lots: { animation: { motionEffects: "frequent" } } },
  transitions: { cuts: { transitions: { preferred: ["cut"], frequency: "minimal" } }, smooth: { transitions: { frequency: "moderate" } }, punchy: { transitions: { frequency: "frequent" } } },
  look: { natural: { color: { grade: "Natural colour" } }, cinematic: { color: { grade: "Cinematic: richer contrast, a soft grade" } }, bright: { color: { grade: "Bright, punchy colour" } } },
};

const own = (o: object, k: unknown): boolean => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);

/** The style value for one direction choice, or null where the schema has no place for it. */
export function directionStyle(key: string, value: string): StyleSpec | null {
  if (!own(DIRECTION_STYLE, key)) return null;
  const byValue = DIRECTION_STYLE[key as DirectionKey]!;
  return own(byValue, value) ? byValue[value] : null;
}

/** "Editing pace: Steady": the choice as the editor's own panel labels it, or null for a key or value it does not have. */
export function directionLabel(key: string, value: string): string | null {
  if (!own(DIRECTION_OPTIONS, key)) return null;
  const o = (DIRECTION_OPTIONS as Record<string, { label: string; options: readonly (readonly [string, string])[] }>)[key];
  const hit = o.options.find(([id]) => id === value);
  return hit ? `${o.label}: ${hit[1]}` : null;
}
