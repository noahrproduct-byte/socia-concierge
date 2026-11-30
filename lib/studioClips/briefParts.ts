// What a cut from a brief is made from, kept apart by who said it (Noah, 2026-11-29: "Internal guidance must never
// be interpreted as an explicit customer request"; docs/editor/CREATIVE_DECISIONS.md).
//
//   prompt    what the person typed, and nothing else
//   expanded  SOCIA's fuller version of what they typed (the prompt improver, "Help me write a prompt"), when the
//             cut is made from it: written by SOCIA, accepted or not by the person
//   chosen    the settings the person chose for this video, as text: a length, a pace, a direction they set, the
//             ready-made style they picked, the style sheet they approved
//   guide     SOCIA's own guidance: its general guide for a cut, the settings it recommended, the default
//             direction nobody touched, the style it read from the account's videos
//
// Who reads what:
//   - words that name an editing style ("calm", "tutorial", "behind the scenes") count only in `prompt`;
//   - settings the editor applies itself (the pace, the joins, the length) are read from `prompt` and `chosen`;
//   - the editing model is given all four, each under its own heading, so it knows a guide from a request.
// Until this file, all four travelled as one text and every reader took the whole of it for the person's words:
// SOCIA's guide ("show the making in the order it happens") made a talking video a food-and-process edit, and the
// default direction's "a slow push-in" made cuts "calm because your prompt asked for it".
// Pure, unit-tested (briefParts.test.ts).
export type BriefParts = { prompt: string | null; expanded?: string | null; chosen?: string | null; guide?: string | null };

const text = (s: string | null | undefined): string | null => (s?.trim() ? s.trim() : null);
/** Several texts as one, blank ones left out; null when nothing is left. */
export const joinText = (...parts: (string | null | undefined)[]): string | null => text(parts.map((p) => text(p)).filter(Boolean).join("\n\n"));

/** What the editor's own settings are read from (the pace, the joins, the length): the person's words and the settings they chose. Never SOCIA's guidance. */
export const askedOf = (b: BriefParts): string | null => joinText(b.prompt, b.chosen);

const block = (heading: string, body: string | null | undefined): string | null => (text(body) ? `${heading}\n"""\n${text(body)}\n"""` : null);

/**
 * The brief as the editing model reads it: each part under a heading that says whose it is. The person's words come
 * first and are never shortened; when the whole does not fit `max`, SOCIA's guidance gives way first, then its
 * fuller version of the prompt, then the chosen settings.
 */
export function partsForModel(b: BriefParts, max = 6000): string | null {
  const person = block("The person's own words:", b.prompt);
  const chosen = block("Settings the person chose for this video (follow them):", b.chosen);
  const expanded = block(b.prompt ? "SOCIA's fuller version of those words (written by SOCIA from them and from the clips; where the two differ, the person's own words win):" : "A brief SOCIA wrote for this video (the person typed nothing of their own):", b.expanded);
  const guide = block("SOCIA's own guidance (general advice written by SOCIA, not a request from the person; their words and choices win over it):", b.guide);
  // Dropped whole, in this order, until what is left fits: a part cut in the middle would read as a different ask.
  for (const keep of [[person, expanded, chosen, guide], [person, expanded, chosen], [person, chosen], [person]]) {
    const out = joinText(...keep);
    if (!out || out.length <= max || keep.length === 1) return out;
  }
  return person;
}
