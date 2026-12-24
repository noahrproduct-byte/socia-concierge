// The request check (Noah, 2026-12-11: "SOCIA should automatically know how to do this. I shouldn't have to fix every
// small detail."). After a cut is made and Tell SOCIA has carried out the prompt, SOCIA reads the person's own words
// again as separate asks and checks each against the finished cut as the viewer gets it: the shots, the text lines,
// the graphics, the ending, captions, music (describeCut). What is not done comes back as the change that would do
// it, and goes through Tell SOCIA's engine (instructRun.ts), so the first cut does everything Tell SOCIA could.
// Corrections the person gave Tell SOCIA on earlier videos of the brand (lessons.ts) are checked too, unless this
// request says otherwise. One pass: one model call when all is done, two when something is missing.
// See docs/plans/request-checklist.md. The model call is server only; the rest is pure.

import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage } from "@/lib/aiUsage";
import { AnalysisError } from "./analysis";

export type CheckItem = {
  /** one thing asked for, in the person's words */
  ask: string;
  /** whether the cut already does it */
  met: boolean;
  /** what to change so it does, as an instruction to the editor; "" when met or when it can't be done */
  fix: string;
  /** why it can't be done with this footage and editor, when not met and no fix */
  why: string;
  /** "lesson" when it comes from an earlier correction, "plan" from the video plan the cut was made from (creativePlan.ts), not this request */
  from: "request" | "lesson" | "plan";
};

const SYSTEM = `You check a short video cut against what the person asked for, before they see it. You get what they wrote, sometimes corrections they gave on earlier videos, and the finished cut as the editor describes it: numbered shots with their clips and times, text lines with their times, graphics with their times, captions, music, the ending card.

Split what they wrote into the separate things they asked for (a hook line, an order, a number on each clip, an ask to comment, a length, music, a look). Leave out filler and anything that is only a description of the footage. For each, decide from the description whether the cut does it, exactly as asked: every clip when they said each clip, the words they wrote when they gave words, on screen when they asked for something on screen. A note that something was moved to the post caption does not count as on screen.

For each thing not done, write "fix": one short instruction to the editor that would do it, in plain words, naming shots, lines or graphics by number when that helps ("put a number on each clip, 1 to 6, in order", "add the line 'Comment your favorite' over the last shot", "move graphic 1 below the hook"). If it cannot be done with this footage and editor (a shot that is not in any clip), leave fix empty and say why in "why", in one short sentence.

Earlier corrections apply to this video too unless what they wrote now says otherwise; check them the same way. Never invent an ask they did not make.

Sometimes the video was made from a plan: the clip the person filmed for each beat and the order, which they chose, and the words SOCIA planned for the beats, which they accepted. Check each plan line as one item ("from":"plan") unless what they wrote says otherwise. For a beat in the wrong place or with the wrong clip, the fix moves or swaps that shot ("move cut 4 to be cut 2", "use clip 3 for cut 2"). A skipped beat needs nothing in its place.

Answer with JSON only: {"items":[{"ask":"...","met":true|false,"fix":"...","why":"...","from":"request"|"lesson"|"plan"}]}.`;

/** On unless STUDIO_REQUEST_CHECK is "0" (an outage of the check's model, or a test that pins the calls made before it). */
export const requestCheckOn = (): boolean => process.env.STUDIO_REQUEST_CHECK !== "0";

/** The most asks checked: more is a brief, not a list of asks. */
export const MAX_ITEMS = 16;
/** The longest instruction made of fixes. */
export const FIX_CHARS = 1200;
/** Order kept when items are capped: what the person asked first, then their earlier corrections, then the plan. */
const RANK = { request: 0, lesson: 1, plan: 2 } as const;

/** The video plan's lines the cut is held to (creativePlan.ts planLines): the person's choices, then SOCIA's plan they accepted. */
export type PlanCheck = { chosen: string[]; plan: string[] };

/** The message for the model: the person's words, the brand's earlier corrections, the cut. */
export function checkMessage(asked: string, lessons: string[], description: string, reference = false, plan: PlanCheck | null = null): string {
  const copied = reference ? "\n\nThis cut copies a reference video's order of shots and timing: keep those; fixes may change text, graphics, the ending, captions and music only." : "";
  const earlier = lessons.length ? `\n\nCorrections they gave SOCIA on earlier videos of this brand, newest first:\n${lessons.map((l) => `- "${l}"`).join("\n")}` : "";
  const planned = plan && (plan.chosen.length || plan.plan.length)
    ? `\n\nThe plan this video was made from:${plan.chosen.length ? `\nChosen by the person:\n${plan.chosen.map((l) => `- ${l}`).join("\n")}` : ""}${plan.plan.length ? `\nSOCIA's plan they accepted:\n${plan.plan.map((l) => `- ${l}`).join("\n")}` : ""}`
    : "";
  return `What they wrote for this video: """${asked.trim().slice(0, 1200)}"""${earlier}${planned}${copied}\n\nThe cut now:\n${description}`;
}

/** The model's answer as items, every field bounded; anything malformed is dropped. */
export function parseCheck(raw: unknown): CheckItem[] {
  const items = raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : [];
  // Model text is shown in the notes: no em or en dashes there (the copy rule), one line, bounded.
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s*[\u2014\u2013]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, n) : "");
  return items.flatMap((it) => {
    const o = it as Record<string, unknown> | null;
    const ask = str(o?.ask, 160);
    if (!o || !ask || typeof o.met !== "boolean") return [];
    const met = o.met;
    return [{ ask, met, fix: met ? "" : str(o.fix, 240), why: met ? "" : str(o.why, 200), from: o.from === "lesson" ? "lesson" as const : o.from === "plan" ? "plan" as const : "request" as const }];
  }).sort((a, b) => RANK[a.from] - RANK[b.from]).slice(0, MAX_ITEMS);
}

/** The instruction for Tell SOCIA's engine: every fix, in order. "" when nothing needs changing. */
export function fixInstruction(items: CheckItem[]): string {
  // Whole fixes only: a fix cut in the middle would ask for something else. Until 2026-12-23 the list was cut at 600
  // characters wherever that fell, which lost the later lines of a script with several lines missing.
  const out: string[] = [];
  let used = 0;
  for (const fix of items.filter((i) => !i.met && i.fix).map((i) => i.fix.replace(/[.;]+$/, ""))) {
    if (used + fix.length + 2 > FIX_CHARS) break;
    out.push(fix);
    used += fix.length + 2;
  }
  return out.join("; ");
}

/**
 * What the person reads in the cut's notes: what was checked, what SOCIA changed, what it could not do and why. Only
 * what is known is claimed: the changes are the engine's own list (which ask each one served is not known, so they are
 * not matched to asks); asks with a fix are "not done" when nothing changed; earlier corrections are named as checked,
 * and as already in the cut only when the check found them met.
 */
export function checkNotes(items: CheckItem[], run: { done: string[]; skipped: string[] } | null): string[] {
  if (!items.length) return [];
  const asked = items.filter((i) => i.from === "request");
  const lessons = items.filter((i) => i.from === "lesson");
  const planned = items.filter((i) => i.from === "plan");
  const missing = asked.filter((i) => !i.met);
  const notes: string[] = [];
  // With only earlier corrections (nothing typed this time), nothing is said about "your request".
  if (asked.length) notes.push(missing.length
    ? `SOCIA checked the cut against your request (${asked.length} thing${asked.length === 1 ? "" : "s"} you asked for) and found ${missing.length} not done yet.`
    : `SOCIA checked the cut against your request: all ${asked.length} thing${asked.length === 1 ? "" : "s"} you asked for ${asked.length === 1 ? "is" : "are"} in it.`);
  const changed = Boolean(run?.done.length);
  if (changed) notes.push(`Changed before showing you: ${run!.done.slice(0, 6).join("; ")}.`);
  const cannot = [
    ...items.filter((i) => !i.met && !i.fix && i.why).map((i) => `${i.ask} (${i.why.replace(/\.$/, "")})`),
    // A fix that changed nothing: said, never passed over.
    ...(changed ? [] : items.filter((i) => !i.met && i.fix).map((i) => `${i.ask} (SOCIA couldn't make that change here; ask Tell SOCIA once the cut is open)`)),
    ...(run?.skipped ?? []),
  ];
  if (cannot.length) notes.push(`Not done: ${cannot.slice(0, 4).join("; ")}.`);
  if (planned.length) {
    const kept = planned.filter((i) => i.met).length;
    notes.push(`Checked against your video plan: ${planned.length} part${planned.length === 1 ? "" : "s"}, ${kept === planned.length ? "all" : kept === 0 ? "none" : kept} already in the cut.`);
  }
  if (lessons.length) {
    const already = lessons.filter((l) => l.met);
    notes.push(`Also checked against what you told SOCIA on earlier videos: ${lessons.map((l) => `“${l.ask}”`).slice(0, 3).join(", ")}${already.length ? ` (${already.length === lessons.length ? "all" : already.length} already in the cut)` : ""}.`);
  }
  return notes;
}

/** The check itself: one model call. */
export async function checkCut(asked: string, lessons: string[], description: string, ownerId: string, reference = false, plan: PlanCheck | null = null): Promise<CheckItem[]> {
  const model = modelFor("studio_instruct");
  const params = { model, max_tokens: TASKS.studio_instruct.maxTokens, system: cachedSystem(SYSTEM), messages: [{ role: "user", content: checkMessage(asked, lessons, description, reference, plan) }], output_config: { ...effortFor(model, TASKS.studio_instruct.effort) } };
  // output_config (the effort setting) is ahead of the SDK's types, as in instructModel.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(ownerId, "studio_instruct", res, { task: "studio_instruct" });
  if (res.stop_reason === "refusal") throw new AnalysisError("refusal", "The model declined this request.");
  const block = res.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "";
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return [];
  try { return parseCheck(JSON.parse(t.slice(a, b + 1))); } catch { return []; }
}
