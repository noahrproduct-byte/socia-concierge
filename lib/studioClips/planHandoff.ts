// The plan post a cut was started from, sent with the brief only while the prompt is still the one the plan handed
// over (components/studio/QuickEdit.tsx). Once the person rewrites the prompt, the video may no longer be that post,
// so its destination is not sent. Pure.

/** The plan post to send with this prompt, or null: only where the prompt is the handed one, unchanged (ends trimmed). */
export function handedPlanFor(handed: { prompt?: string | null; plan?: { id: string; index: number } | null } | null | undefined, prompt: string, max: number): { id: string; index: number } | null {
  if (!handed?.plan) return null;
  const first = handed.prompt?.trim().slice(0, max);
  return first && first === prompt.trim() ? handed.plan : null;
}
