// What Autopilot learns from the customer's decisions: which kinds of video they dismiss and which they keep. It is
// handed to the next discovery pass as patterns, never as rules: an explicit preference the customer set always wins,
// and nothing here claims a cause. Pure, apart from readLearning.
import type { Opportunity } from "./types";
import { typeLabel } from "./types";

export type Learning = {
  /** kind -> how many the customer dismissed / how many were made (kept) */
  dismissed: Record<string, number>;
  made: Record<string, number>;
};

export function learningFrom(opps: Pick<Opportunity, "kind" | "status">[]): Learning {
  const dismissed: Record<string, number> = {}, made: Record<string, number> = {};
  for (const o of opps) {
    const k = o.kind ?? "other";
    if (o.status === "dismissed") dismissed[k] = (dismissed[k] ?? 0) + 1;
    if (o.status === "created") made[k] = (made[k] ?? 0) + 1;
  }
  return { dismissed, made };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readLearning(_svc: any, _ownerId: string, _wsId: string | null, opps: Opportunity[]): Promise<Learning> {
  return learningFrom(opps);
}

/** Lines for the discovery prompt. Two or more of a kind before anything is said: one decision is not a pattern. */
export function learnedLines(l: Learning): string[] {
  const out: string[] = [];
  const dis = Object.entries(l.dismissed).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (dis.length) out.push(`The customer dismissed several ${dis.map(([k, n]) => `${typeLabel(k).toLowerCase()} (${n})`).join(", ")} ideas; propose those only when the footage is clearly strong.`);
  const kept = Object.entries(l.made).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (kept.length) out.push(`Videos the customer kept: ${kept.map(([k, n]) => `${typeLabel(k).toLowerCase()} (${n})`).join(", ")}.`);
  return out;
}
