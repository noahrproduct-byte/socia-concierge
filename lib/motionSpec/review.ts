// Review, the third step of explore, then execute, then review (docs/finance/creative-freedom-investigation-2026-12-13.md):
// key frames of each designed moment, drawn from the composition in the editor (components/studio/sampleComposition.ts,
// no export), looked at once by the model, which keeps, removes or asks for one revision of each. The revision is one
// more execute call told what the review saw; the validator still decides. Pure: no SDK (server.ts makes the calls).
import type { FramePick } from "@/lib/studioClips/renderedReviewPlan";
import type { EdlScene } from "@/lib/studioClips/scenes";
import { landedAt } from "./play";

/** Most moments one review looks at, and frames for each. */
export const REVIEW_MOMENTS = 6;
export const FRAMES_PER_MOMENT = 2;

/** The frames each designed moment is looked at in: as it comes on, and landed (everything on and still). */
export function reviewPicks(scenes: EdlScene[]): FramePick[] {
  return scenes.filter((s) => s.motion && s.atSec != null).slice(0, REVIEW_MOMENTS).flatMap((s) => {
    const spec = s.motion!, at = s.atSec!;
    const land = landedAt(spec);
    const enter = Math.min(land, Math.max(0.15, land / 2));
    return [
      { t: Math.round((at + enter) * 100) / 100, why: `${s.id} coming on`, role: "sequence" as const, seq: s.id },
      { t: Math.round((at + land) * 100) / 100, why: `${s.id} landed`, role: "sequence" as const, seq: s.id },
    ];
  });
}

export type Verdict = { id: string; verdict: "keep" | "revise" | "remove"; note: string };

export const REVIEW_SYSTEM = `You are the senior motion designer reviewing designed moments in a short vertical social video, from still frames of the finished composition. Each moment has two frames: as it comes on, and landed. You also get what each moment was meant to do and its spec.

For each moment decide:
- "keep": it reads at a glance, sits off the face, fits the look, and helps the story.
- "revise": one or two concrete changes would make it clearly better (say exactly what: size, position, timing, hierarchy, fewer layers, contrast).
- "remove": it distracts, repeats the obvious, covers something important, or can't be fixed by a small change; the footage is better clean.

Judge only what the frames show. Never ask for words, figures or claims that were not said. Plain words, no dashes as punctuation.

Answer with JSON only: {"moments":[{"id":"...","verdict":"keep"|"revise"|"remove","note":"one or two sentences"}]}`;

export function reviewMessage(scenes: EdlScene[], why: Record<string, string>): string {
  return scenes.filter((s) => s.motion).map((s) => `Moment ${s.id} at ${s.atSec?.toFixed(1)} s for ${s.dur.toFixed(1)} s. Meant to: ${why[s.id] || "design the words said there"}. Spec: ${JSON.stringify(s.motion)}`).join("\n\n");
}

/** The verdicts, one per known moment; a moment the answer leaves out is kept as it is. */
export function parseReview(raw: unknown, ids: string[]): Verdict[] {
  const list = (raw as { moments?: unknown })?.moments;
  const got = new Map<string, Verdict>();
  if (Array.isArray(list)) for (const m of list as Record<string, unknown>[]) {
    if (!m || typeof m.id !== "string" || !ids.includes(m.id) || got.has(m.id)) continue;
    const verdict = m.verdict === "revise" || m.verdict === "remove" ? m.verdict : "keep";
    got.set(m.id, { id: m.id, verdict, note: typeof m.note === "string" ? m.note.slice(0, 400) : "" });
  }
  return ids.map((id) => got.get(id) ?? { id, verdict: "keep", note: "" });
}
