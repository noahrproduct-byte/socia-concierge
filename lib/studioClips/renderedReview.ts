// The review of a finished video: one model call over frames of the composition (taken from the exported file, or
// drawn frame by frame from the composition itself for the automatic check, no export needed), the measured sound in
// numbers, the cut's actual timeline events and its description (renderedReviewPlan.ts plans and parses). Server only.
//
// Switched by STUDIO_RENDERED_REVIEW: unset or anything else, off; "accounts", on only for the owner ids listed in
// STUDIO_RENDERED_REVIEW_ACCOUNTS (the test accounts, until the approved evaluation); "1", on for everyone. Every
// review is a paid call.

import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage } from "@/lib/aiUsage";
import { AnalysisError } from "./analysis";
import { AREAS, parseRendered, type Evidence, type FrameRole, type RenderedNote } from "./renderedReviewPlan";

export function renderedReviewOn(ownerId?: string | null): boolean {
  const mode = process.env.STUDIO_RENDERED_REVIEW;
  if (mode === "1") return true;
  if (mode !== "accounts" || !ownerId) return false;
  return (process.env.STUDIO_RENDERED_REVIEW_ACCOUNTS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(ownerId);
}

const SYSTEM = `You review a short social video as its viewer gets it. You get frames of the video (each with its time and why it was taken; frames that share a sequence name are a fraction of a second apart and are the only evidence of motion), its measured sound as numbers, the cut's actual timeline events (joins and their kind, text lines in and out, captions, sound effects, the music and its measured sections), the editor's description of the cut, what SOCIA saw in each clip when it watched the footage, and what the person asked for.

Judge each of these areas from that evidence only: ${AREAS.join(", ")}.
- request: does the video do what they asked; hook: do the hook frames make someone stop; story: does it read in order; pacing: from the event times and the sequences; composition: subject framed, nothing important cut off or covered; typography: text readable, inside the frame, not over a face or another line; animation: only from sequences, whether text and transitions come in and go out cleanly; captions: match what is said (from the description) and sit well; images: the shots show what the video is about; music: only from the measured sound and the song's measured tempo, energy and sections, whether it suits the video; sfx: each sound effect lands on an event and stands out without being harsh (from the numbers); balance: speech clear over music and effects (from the numbers); brand: colours and type consistent across frames; payoff: the payoff frames give a reason to have watched.
- You never heard the audio and never watched continuous video: say "unclear" for anything only those would show.
- "verdict": "good", "issue", or "unclear" when the evidence does not show it. Never claim to have seen or heard more than you were given.
- "note": one plain sentence for the person, naming the time or shot when it helps. No dashes as punctuation.
- "at": the second the note is about, or null.
- "fix": only for an issue, one short instruction to the video editor that would fix it with what it can do (trim, move, swap or remove a shot; change speed or zoom; edit, move or remove a text line; captions on or off and their style; graphic look or removal; music volume, ducking, fades or another playlist song; add, move, change or remove a sound effect; the clips' own sound level; noise reduction; the ending card). Leave it "" when the editor can't fix it here. Never ask for a remake.

Answer with JSON only: {"areas":[{"area":"...","verdict":"good"|"issue"|"unclear","note":"...","at":S|null,"fix":"..."}]}, one entry per area.`;

export type ReviewFrame = { t: number; why: string; data: string; role?: FrameRole; seq?: string };

/** The message: what was asked, the cut, its events, the footage, the sound, then each frame after its label. */
export function renderedMessage(args: { asked: string; description: string; sound: string[]; events?: string[]; frames: ReviewFrame[]; source?: "export" | "composition" }) {
  const head = [
    args.asked.trim() ? `What they asked for: """${args.asked.trim().slice(0, 1200)}"""` : "They gave no request beyond the footage.",
    `The cut:\n${args.description}`,
    args.events?.length ? `Its timeline events:\n${args.events.join("\n")}` : "",
    args.sound.length ? `The video's sound, measured:\n${args.sound.join("\n")}` : "The video's sound was not measured: leave music, sfx and balance out.",
    `${args.frames.length} frames ${args.source === "composition" ? "drawn from the composition at these times" : "from the exported file"} follow.`,
  ].filter(Boolean).join("\n\n");
  return [
    { type: "text" as const, text: head },
    ...args.frames.flatMap((f) => [
      { type: "text" as const, text: `Frame at ${f.t.toFixed(1)}s: ${f.why}` },
      { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: f.data } },
    ]),
  ];
}

/** The review: one model call. Notes only from what was given; nothing is changed here. */
export async function reviewRendered(args: { ownerId: string; asked: string; description: string; sound: string[]; events?: string[]; frames: ReviewFrame[]; totalSec: number; evidence: Evidence; source?: "export" | "composition" }): Promise<RenderedNote[]> {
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
  try { return parseRendered(JSON.parse(t.slice(a, b + 1)), args.evidence, args.totalSec); } catch { return []; }
}
