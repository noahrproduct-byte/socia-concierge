// Storyboard first (components/studio/StoryboardReview.tsx): the person's mark on each shot of a planned cut,
// turned into one plain instruction for the editor's own "tell SOCIA what to change". Pure.
export type Mark = "keep" | "maybe" | "drop";

/** The person's marks as one plain instruction for the cut, or null when every shot is kept as it is. */
export function storyboardInstruction(marks: Mark[], notes: string[]): string | null {
  const drops = marks.flatMap((m, i) => (m === "drop" ? [i + 1] : []));
  const changes = marks.flatMap((m, i) => (m === "maybe" && notes[i]?.trim() ? [`Shot ${i + 1}: ${notes[i].trim().slice(0, 110)}.`] : []));
  const parts = [drops.length ? `Remove ${drops.length === 1 ? "shot" : "shots"} ${drops.join(", ")}.` : null, ...changes].filter(Boolean);
  return parts.length ? parts.join(" ").slice(0, 600) : null;
}


/** The approved style sheet as plain lines added to a brief, so every cut follows it. "" without one. */
export function sheetBrief(sheet: { notes: string[]; cutPauses: boolean } | null | undefined): string {
  if (!sheet) return "";
  const parts = [sheet.notes.length ? `Follow my style sheet: ${sheet.notes.join(" ")}` : null, sheet.cutPauses ? CUT_PAUSES_LINE : null].filter(Boolean);
  return parts.join(" ");
}
/** The line a brief carries when the person wants every pause out (lib/studioClips/speech.ts ASKS_EVERY_PAUSE reads it). */
export const CUT_PAUSES_LINE = "Cut every pause longer than 0.1 seconds.";

/** Up to three studied videos merged into one sheet: the direction most of them share, their notes in order. */
export function mergeLearned(learned: { name: string; direction: Record<string, string>; notes: string[] }[]): { direction: Record<string, string>; notes: string[]; sources: string[] } {
  const votes = new Map<string, Map<string, number>>();
  for (const l of learned) for (const [k, v] of Object.entries(l.direction)) votes.set(k, (votes.get(k) ?? new Map()).set(v, (votes.get(k)?.get(v) ?? 0) + 1));
  const direction = Object.fromEntries([...votes].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  const notes = learned.flatMap((l, i) => l.notes.slice(0, learned.length > 1 ? 3 : 6).map((n) => (learned.length > 1 ? `Video ${i + 1}: ${n}` : n))).slice(0, 8);
  return { direction, notes, sources: learned.map((l) => l.name) };
}
