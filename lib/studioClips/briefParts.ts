// The two texts a cut from a brief is made with, kept apart (Noah, 2026-11-29: "Internal guidance must never be
// interpreted as an explicit customer request").
//   - asked: the person's own words, with the settings they chose. Everything that reads "what they asked for"
//     (the editing style, the pace, the joins, whether to keep the whole video) reads this and nothing else.
//   - forModel: what the editing model is given: the person's words, then SOCIA's general guide for a cut. The
//     account's style lines are added to this by the brief route, never to `asked`.
// Pure, unit-tested (briefParts.test.ts).

/** SOCIA's guide is cut before the person's words are: their words always go in whole while there is room for them. */
export function briefParts(prompt: string | null, guide: string | null, max: number): { asked: string | null; forModel: string | null } {
  const asked = prompt?.trim() ? prompt.trim() : null;
  const extra = guide?.trim() ? guide.trim() : null;
  if (!extra) return { asked, forModel: asked };
  if (!asked) return { asked: null, forModel: extra.slice(0, max) };
  const room = max - asked.length - 2;
  return { asked, forModel: room > 40 ? `${asked}\n\n${extra.slice(0, room)}` : asked.slice(0, max) };
}
