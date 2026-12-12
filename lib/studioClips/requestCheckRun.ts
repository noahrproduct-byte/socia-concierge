// The request check run on a cut (requestCheck.ts): the brand's earlier corrections read, the cut checked against the
// person's words and them, and what is missing done with Tell SOCIA's engine. Used at the end of a build from a brief
// (server.ts buildFromBrief) and by the make screen after its own steps (app/api/studio/builds/[id]/check). Never
// throws: a check that can't run leaves the cut as it was and claims nothing. Server only.

import { describeCut, type InstructClip } from "./instruct";
import { runInstruct } from "./instructRun";
import { checkCut, checkNotes, fixInstruction, requestCheckOn, type CheckItem } from "./requestCheck";
import { lessonsFor } from "./lessons";
import type { Edl } from "./types";

export type Checked = { edl: Edl; changed: boolean; items: CheckItem[]; notes: string[] };

export async function requestChecked(args: { ownerId: string; wsId: string | null; edl: Edl; clips: InstructClip[]; asked: string; reference?: boolean }): Promise<Checked> {
  const unchanged: Checked = { edl: args.edl, changed: false, items: [], notes: [] };
  if (!requestCheckOn()) return unchanged;
  try {
    const asked = args.asked.trim().slice(0, 1200);
    const lessons = await lessonsFor(args.ownerId, args.wsId);
    if (!asked && !lessons.length) return unchanged;
    const items = await checkCut(asked, lessons, describeCut(args.edl, args.clips), args.ownerId, Boolean(args.reference));
    const instruction = fixInstruction(items);
    // The fixes restate the person's asks, so graphics may be made from them: typed is their own words, with only the
    // earlier corrections this cut still needs (one the new request overrides makes nothing).
    const needed = items.filter((i) => i.from === "lesson" && !i.met && i.fix).map((i) => i.ask);
    const run = instruction ? await runInstruct({ ownerId: args.ownerId, edl: args.edl, clips: args.clips, instruction, typed: [asked, ...needed].filter(Boolean).join(". "), noRemake: "first" }) : null;
    return { edl: run?.changed ? run.edl : args.edl, changed: Boolean(run?.changed), items, notes: checkNotes(items, run) };
  } catch (e) {
    console.error("[studio] request check:", e instanceof Error ? e.message : e);
    return unchanged;
  }
}
