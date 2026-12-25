// Opportunity discovery: one model call per brand, made only when the brand's footage library changed. The model
// reads every understood clip as one line (lib/autopilot/observations.ts promptLine), the videos already proposed or
// made, the brand's latest plan, what the customer confirmed or corrected, and their preferences, and proposes the
// videos the clips can make together, including clips uploaded weeks apart. It says which beats each clip plays and
// which shots are missing; whether a video is ready is decided afterwards in code (lib/autopilot/classify.ts).
import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage } from "@/lib/aiUsage";
import { promptLine, type Observation } from "./observations";
import { cleanBeats, cleanMissing, conceptKey, isContentType, type BrandMemory, type MemoryItem, type ContentType } from "./types";
import type { Proposal } from "./classify";

export const MAX_CLIPS_IN_PROMPT = 60;
/** No call was made (an empty library). */
const NO_MODEL = "none";

const SYSTEM = `You are SOCIA's producer for one business. You read the business's footage library (one line per clip: what was seen, heard and measured when the clip was analysed) and find the short vertical videos (Reels, TikToks, Shorts) the clips can make TOGETHER, including clips uploaded on different days.

How to work:
- Think like a producer, not a librarian. Relate clips by what happens in them: dough, sauce, toppings, the oven and a cheese pull are one process video even if they were uploaded weeks apart. A person talking to camera plus close-ups of what they talk about is one talking video with B-roll.
- A video needs a complete story: an opening that grabs attention (hook), what happens (steps, talk or details), and an ending that pays it off (payoff: the result, the reveal, the finished product, the answer). There is no fixed number of clips: one strong clip can be a video; ten unrelated clips may be none.
- Pick beats from the clips' listed moments and their seconds. Never invent a clip, a moment or seconds a clip doesn't have.
- Never use a clip marked as having text from an earlier edit on the picture: that text belongs to another video. Use other footage of the same thing, or list the shot as missing.
- Speech counts only when someone talks to the viewer, in the business's language, about the subject. Music, song lyrics, a radio and background chatter are not speech, even when the line lists words. A process, product or behind-the-scenes video without such speech is a montage: it has no "talk" beats.
- A process video: the hook is the most striking moment (often a short tease of the result); after it, the steps in the real order they happen, each step the title names with its own beat, ending on the payoff the title promises (if the title promises a cheese pull, the last beat is the cheese pull, or the shot is listed as missing).
- When an important shot is missing, name it precisely and physically (what, how close, how long), in a way a busy owner can film in under a minute. Mark it essential only when the video doesn't work without it. Never ask for a shot the library already has.
- Prefer variety and the business's goals. Don't propose a video that repeats one already made (list given); reuse a clip only for a genuinely different concept.
- Don't propose videos from footage the customer marked weak when better footage of the same thing exists. Note real quality problems.
- Identify things only as far as the footage shows them. Never name a specific person, a brand of product or a place unless the clip's own words or the customer's confirmed facts name it. Say "the chef", "a pizza", "the kitchen".
- If a planned video (list given) matches a concept, give its number so the video is linked to the plan instead of duplicating it.
- Keep each concept's key stable: if an existing opportunity (list given) is the same concept, reuse its key exactly.
- Also list what you can tell about the business from this footage (its products, how they are made, recurring places, formats that suit it), each with how many clips show it. Leave out anything the customer said is wrong.

Answer with JSON only:
{"opportunities":[{"key":"short-stable-slug","title":"plain title, sentence case, under 60 characters","kind":"process|talking|product|behind_scenes|before_after|list|other","hook":"the opening line or moment","story":"one sentence: what the viewer sees, start to end","beats":[{"role":"hook|step|talk|detail|payoff|broll","clip":"c3","start":0.0,"end":3.2,"label":"what happens"}],"missing":[{"shot":"a close-up of the finished pizza being sliced","seconds":5,"why":"the payoff","essential":true}],"have":"a few words for what the footage already covers, like: preparation footage","same_as":null,"quality_issue":null,"plan":null}],
"memory":[{"kind":"product|process|place|format","text":"plain words","clips":3}]}

At most 6 opportunities, best first. No em dashes.`;

export type DiscoveryInput = {
  observations: Observation[];
  existing: { key: string; title: string; status: string }[];
  made: { key: string; title: string }[];
  plan: { index: number; title: string; hook: string; format: string }[];
  memory: BrandMemory;
  preferences: { contentTypes: ContentType[]; platforms: string[]; reuse: "never" | "new_concepts" };
  business: { niche: string | null; goals: string | null };
  /** What the customer told SOCIA Manager they like or don't want (lib/manager/memory.ts managerLines). */
  told?: string[];
  /** What earlier decisions and results suggest (lib/autopilot/learning.ts) and what finished experiments taught (lessonsForAutopilot in lib/growthEngine/lessons.ts), already worded as correlation. */
  learned: string[];
};

export type DiscoveryResult = { proposals: Proposal[]; memory: MemoryItem[]; model: string };

/** The clips the prompt carries: skipped clips out (weak ones stay, marked weak, so a better take can win), newest first, at most MAX_CLIPS_IN_PROMPT. */
export function promptClips(obs: Observation[]): Observation[] {
  return obs.filter((o) => o.feedback !== "skip").slice(0, MAX_CLIPS_IN_PROMPT);
}

export function discoveryMessage(input: DiscoveryInput, clips: Observation[]): string {
  const lines: string[] = [];
  lines.push(`Business: ${input.business.niche ?? "not stated"}${input.business.goals ? ` | goals: ${input.business.goals}` : ""}`);
  if (input.preferences.contentTypes.length) lines.push(`The customer prefers these kinds of video: ${input.preferences.contentTypes.join(", ")}.`);
  if (input.preferences.platforms.length) lines.push(`For: ${input.preferences.platforms.join(", ")}.`);
  lines.push(input.preferences.reuse === "never" ? "Do not reuse a clip that is already in a made video." : "A clip already used may be used again only in a clearly different concept.");
  if (input.memory.confirmed.length) lines.push(`Facts the customer confirmed: ${input.memory.confirmed.join("; ")}.`);
  if (input.memory.wrong.length) lines.push(`The customer said these are WRONG; never assume them: ${input.memory.wrong.join("; ")}.`);
  if (input.told?.length) lines.push(...input.told);
  if (input.learned.length) lines.push(`From earlier decisions and results (patterns, not proof): ${input.learned.join(" ")}`);
  lines.push("", `Footage library (${clips.length} clips):`);
  clips.forEach((o, i) => lines.push(promptLine(`c${i + 1}`, o)));
  lines.push("", "Opportunities already found (reuse the key for the same concept):");
  lines.push(input.existing.length ? input.existing.map((e) => `- ${e.key}: ${e.title} (${e.status})`).join("\n") : "none");
  lines.push("", "Videos already made from this footage (don't repeat them):");
  lines.push(input.made.length ? input.made.map((e) => `- ${e.key}: ${e.title}`).join("\n") : "none");
  lines.push("", "The brand's planned videos (give the number in \"plan\" when a concept matches one):");
  lines.push(input.plan.length ? input.plan.map((p) => `${p.index}. ${p.title} | ${p.format} | hook: ${p.hook}`).join("\n") : "none");
  return lines.join("\n");
}

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.replace(/—|–/g, ", ").trim().slice(0, max) : null);

/** The model's answer into proposals over real clip ids. Anything naming a clip alias that doesn't exist is dropped. */
export function parseDiscovery(raw: unknown, clips: Observation[], planIndexes: Set<number>): { proposals: Proposal[]; memory: MemoryItem[] } {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const byAlias = new Map<string, Observation>(clips.map((c, i) => [`c${i + 1}`, c]));
  const seen = new Set<string>();
  const proposals: Proposal[] = [];
  for (const x of Array.isArray(o.opportunities) ? o.opportunities.slice(0, 6) : []) {
    const p = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const key = conceptKey(p.key ?? p.title);
    const title = str(p.title, 80);
    if (!key || !title || seen.has(key)) continue;
    seen.add(key);
    // A beat on a clip with text from an earlier edit is never kept: the shot is listed as missing instead.
    const tainted: { label: string; essential: boolean }[] = [];
    const beatsRaw = (Array.isArray(p.beats) ? p.beats : []).filter((b) => {
      const r = b && typeof b === "object" ? (b as Record<string, unknown>) : {};
      const clip = typeof r.clip === "string" ? byAlias.get(r.clip.trim()) : undefined;
      if (clip?.burnedText) {
        const label = typeof r.label === "string" && r.label.trim() ? r.label.trim() : "that shot";
        if (!tainted.some((t) => t.label === label)) tainted.push({ label, essential: r.role === "payoff" || r.role === "hook" });
        return false;
      }
      return true;
    });
    const beats = cleanBeats(beatsRaw.map((b) => {
      const r = b && typeof b === "object" ? (b as Record<string, unknown>) : {};
      const clip = typeof r.clip === "string" ? byAlias.get(r.clip.trim()) : undefined;
      if (!clip) return null;
      const end = typeof r.end === "number" ? Math.min(r.end, clip.durationSec || r.end) : r.end;
      return { role: r.role, clipId: clip.clipId, start: r.start, end, label: r.label };
    }));
    const plan = typeof p.plan === "number" && planIndexes.has(p.plan) ? p.plan : null;
    proposals.push({
      key, title, kind: isContentType(p.kind) ? p.kind : null, hook: str(p.hook, 200), story: str(p.story, 300),
      beats, missing: cleanMissing(withTainted(Array.isArray(p.missing) ? p.missing : [], tainted)), have: str(p.have, 60), sameAs: conceptKey(p.same_as) || null,
      qualityIssue: str(p.quality_issue, 200), planIndex: plan,
    });
  }
  const memory: MemoryItem[] = [];
  for (const x of Array.isArray(o.memory) ? o.memory.slice(0, 16) : []) {
    const m = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const text = str(m.text, 120);
    if (!text || !["product", "process", "place", "format"].includes(m.kind as string)) continue;
    const clipsN = typeof m.clips === "number" && m.clips >= 1 ? Math.min(Math.round(m.clips), clips.length) : 1;
    memory.push({ kind: m.kind as MemoryItem["kind"], text, clips: clipsN });
  }
  return { proposals, memory };
}

/** The call. Throws on an outage; the job leaves the brand's library marked changed so the next run tries again. */
export async function discover(input: DiscoveryInput, ownerId: string): Promise<DiscoveryResult> {
  const clips = promptClips(input.observations);
  if (!clips.length) return { proposals: [], memory: [], model: NO_MODEL };
  const model = modelFor("autopilot_discover");
  const params = {
    model, max_tokens: TASKS.autopilot_discover.maxTokens, system: cachedSystem(SYSTEM),
    messages: [{ role: "user", content: discoveryMessage(input, clips) }],
    output_config: { ...effortFor(model, TASKS.autopilot_discover.effort ?? undefined) },
  };
  // output_config (the effort setting) is ahead of the SDK's types, as in lib/studioClips/requestCheck.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(ownerId, "autopilot_discover", res, { task: "autopilot_discover" });
  const block = res.content.find((b) => b.type === "text");
  const raw = readDiscoveryAnswer(block && "text" in block ? block.text : "", res.stop_reason ?? null);
  return { ...parseDiscovery(raw, clips, new Set(input.plan.map((p) => p.index))), model };
}

/**
 * The answer's JSON. An unreadable answer is an error, never "no videos in this footage": the pass isn't recorded
 * as done and the job tries again (at most MAX_PASSES_PER_DAY). A cut-off answer is DiscoveryCutOff: it would be cut
 * off again on the same footage, so the pass is recorded with a lookIssue the page shows, until the footage changes.
 * Pure apart from throwing.
 */
export class DiscoveryCutOff extends Error {}

export function readDiscoveryAnswer(text: string, stopReason: string | null): unknown {
  // Cut off: the same footage would be cut off again, so the caller records the look as unfinished (no retry loop).
  if (stopReason === "max_tokens") throw new DiscoveryCutOff(`Autopilot discovery answer was cut off (${text.length} characters)`);
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error(`Autopilot discovery answer had no JSON (${text.length} characters, stop ${stopReason ?? "unknown"})`);
  try { return JSON.parse(t.slice(a, b + 1)); } catch { throw new Error(`Autopilot discovery answer wasn't valid JSON (${text.length} characters)`); }
}

/**
 * The model's missing shots with the shots left out for text from an earlier edit: its essential ones first, then
 * these, then the rest, so none of its essential shots is pushed out of the four kept. Pure.
 */
export function withTainted(missing: unknown[], tainted: { label: string; essential: boolean }[]): unknown[] {
  const isEssential = (m: unknown) => Boolean(m && typeof m === "object" && (m as Record<string, unknown>).essential === true);
  const ours = tainted.map((t) => ({ shot: `${t.label}, filmed without text on the picture`, seconds: 4, why: "the take used had text from an earlier edit on it", essential: t.essential }));
  return [...missing.filter(isEssential), ...ours, ...missing.filter((m) => !isEssential(m))];
}
