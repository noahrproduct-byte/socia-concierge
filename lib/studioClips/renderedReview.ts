// The review of the exported video: one model call over the frames the browser took from the file, the measured sound
// in numbers and the cut's description (renderedReviewPlan.ts plans and parses). Server only. Off unless
// STUDIO_RENDERED_REVIEW is "1": every review is a paid call, so it runs only once Noah switches it on.

import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage } from "@/lib/aiUsage";
import { AnalysisError } from "./analysis";
import { AREAS, parseRendered, type RenderedNote } from "./renderedReviewPlan";

export const renderedReviewOn = (): boolean => process.env.STUDIO_RENDERED_REVIEW === "1";

const SYSTEM = `You review a short social video that was just exported, as its viewer gets it. You get frames taken from the exported file (each with its time and why it was taken; frames marked as motion across a join, when there are any, are a short sequence a fraction of a second apart), the file's measured sound as numbers, the editor's description of the cut (shots and their clips, text lines, graphics, captions, sounds, music, the ending), what SOCIA saw in each clip when it watched the footage, and what the person asked for.

Judge each of these areas from that evidence only: ${AREAS.join(", ")}.
- request: does the video do what they asked; hook: do the first frames make someone stop; story: does it read in order; pacing: from the shot times; composition: subject framed, nothing important cut off or covered; typography: text readable, inside the frame, not over a face or another line; animation: graphics and transitions in the motion frames look clean; captions: match what is said (from the description) and sit well; images: the shots show what the video is about; music: fits the video's mood; sfx: each sound effect lands on its moment and is not lost or harsh; balance: speech clear over music and effects (from the numbers); brand: colours and type consistent across frames; payoff: the ending gives a reason to have watched.
- "verdict": "good", "issue", or "unclear" when the evidence does not show it (say what would be needed). Never claim to have seen or heard more than you were given.
- "note": one plain sentence for the person, naming the frame time or shot when it helps. No dashes as punctuation.
- "at": the second the note is about, or null.
- "fix": only for an issue, one short instruction to the video editor that would fix it with what it can do (trim, move, swap or remove a shot; change speed or zoom; edit, move or remove a text line; captions on or off and their style; graphic look or removal; music volume, ducking, fades or another playlist song; add, move, change or remove a sound effect; the clips' own sound level; noise reduction; the ending card). Leave it "" when the editor can't fix it here. Never ask for a remake.

Answer with JSON only: {"areas":[{"area":"...","verdict":"good"|"issue"|"unclear","note":"...","at":S|null,"fix":"..."}]}, one entry per area.`;

export type ReviewFrame = { t: number; why: string; data: string };

/** The message: what was asked, the cut, the footage, the sound, then each frame after its label. */
export function renderedMessage(args: { asked: string; description: string; sound: string[]; frames: ReviewFrame[] }) {
  const head = [
    args.asked.trim() ? `What they asked for: """${args.asked.trim().slice(0, 1200)}"""` : "They gave no request beyond the footage.",
    `The cut:\n${args.description}`,
    args.sound.length ? `The exported file's sound, measured:\n${args.sound.join("\n")}` : "The exported file's sound was not measured: leave music, sfx and balance out.",
    `${args.frames.length} frames from the exported file follow.`,
  ].join("\n\n");
  return [
    { type: "text" as const, text: head },
    ...args.frames.flatMap((f) => [
      { type: "text" as const, text: `Frame at ${f.t.toFixed(1)}s: ${f.why}` },
      { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: f.data } },
    ]),
  ];
}

/** The review: one model call. Notes only from what was given; nothing is changed here. */
export async function reviewRendered(args: { ownerId: string; asked: string; description: string; sound: string[]; frames: ReviewFrame[]; totalSec: number }): Promise<RenderedNote[]> {
  const model = modelFor("studio_rendered_review");
  const params = { model, max_tokens: TASKS.studio_rendered_review.maxTokens, system: cachedSystem(SYSTEM), messages: [{ role: "user", content: renderedMessage(args) }], output_config: { ...effortFor(model, TASKS.studio_rendered_review.effort) } };
  // output_config (the effort setting) is ahead of the SDK's types, as in requestCheck.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(args.ownerId, "studio_rendered_review", res, { task: "studio_rendered_review" });
  if (res.stop_reason === "refusal") throw new AnalysisError("refusal", "The model declined this request.");
  const block = res.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "";
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return [];
  try { return parseRendered(JSON.parse(t.slice(a, b + 1)), args.sound.length > 0, args.totalSec); } catch { return []; }
}
