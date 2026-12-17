// What the cut model is asked for when SOCIA directs (director.ts says what its reasons protect). Server only.
//
// Switched by STUDIO_DIRECTOR: unset or anything else, off; "accounts", on only for the owner ids listed in
// STUDIO_DIRECTOR_ACCOUNTS; "1", on for everyone. No extra model call.
import { MOVES } from "./director";

export function directorOn(ownerId?: string | null): boolean {
  const mode = process.env.STUDIO_DIRECTOR;
  if (mode === "1") return true;
  if (mode !== "accounts" || !ownerId) return false;
  return (process.env.STUDIO_DIRECTOR_ACCOUNTS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(ownerId);
}

/** The schema of the cut's answer with the director's fields. */
export function directorSchema<S extends { properties: Record<string, unknown> }>(schema: S): S {
  const p = schema.properties as Record<string, { items: { properties: object; required: string[] } }>;
  const add = (key: "segments" | "text", props: object) => ({ ...p[key], items: { ...p[key].items, properties: { ...p[key].items.properties, ...props }, required: [...p[key].items.required, ...Object.keys(props)] } });
  const str = { type: "string" };
  return { ...schema, properties: { ...schema.properties,
    segments: add("segments", { move: { type: "string", enum: [...MOVES] }, intent: { type: "object", additionalProperties: false, properties: { hold: str, pause: str, join: str, move: str, speed: str }, required: ["hold", "pause", "join", "move", "speed"] } }),
    text: add("text", { said: str }),
  } };
}

export const DIRECTOR_RULES = `You are the director of this video, not only its cutter. The lengths, joins and paces above are how these videos are usually made. They are advice. What is right for THIS request, these words and this footage comes first.

Before any times, decide what each moment needs so the viewer understands it and stays: the shot held, a new shot, a slow move, a faster pace, a different join, or nothing at all. Leaving a moment clean is a choice too, often the best one.

When your choice is not the usual one, say why in that segment's intent, in a few words about this video. SOCIA keeps a choice that has a reason. A choice with no reason is finished the usual way.
- intent.hold: why this shot runs longer than usual (over 10 seconds with speech, over 5 without), for example "the story only lands in one unbroken take". "" otherwise. Never hold because nothing better was found.
- intent.pause: why the silence in this shot, or at its end, stays, for example "the quiet before she answers is the story". SOCIA takes pauses, earlier takes and false starts out of every other shot, held ones too. "" otherwise.
- intent.join: why this join is the one you chose, whether a transition or a hard cut where shots are usually blended. "" otherwise. "fade", "zoom" and "whip" play both shots at once, so never use them where someone is speaking at the join, nor between two moments of one clip a few seconds apart; "cut", "flash" and "leak" are fine there.
- move: "push_in" closes in slowly, for a point that matters or a moment that builds; "pull_out" opens up, to reveal or to end. "none" keeps the frame still. intent.move says why, also when stillness is the point. "" leaves it to SOCIA.
- intent.speed: why this shot is sped up, also when it is the hook, the payoff or the close. A shot where someone talks is never sped up. "" at speed 1.
Most segments need no reason at all. A video where every shot is an exception has no rhythm.

text.said: when a line belongs to something said in the cut, the spoken words it goes with: 3 to 8 of them, copied exactly from the transcript, starting where the line should come on. SOCIA brings the line on with those words; at and end then only say how long it stays up. "" for a line that goes with the picture, for the opening line, and where the request gives the line a time.`;
