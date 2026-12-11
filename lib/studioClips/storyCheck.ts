// The director's check (Noah, 2026-12-11, the Dough to box test): SOCIA's cut "doesn't make sense", while the same
// clips cut by hand told the story. The hand cut was looked at and fixed before it went out; SOCIA's went out as the
// model first wrote it. Now every cut the model plans is watched once, as a viewer would see it (the frames inside
// each shot, in order, at its speed, with its words), against what the person asked for. A cut with real problems is
// made once more with those problems named; the remake is kept only when it still has a usable cut.

import { storyVerdict, type ClipInput, type Content, type OnUsage } from "./analysis";
import { clipLabel, type Edl, type EdlBrief } from "./types";

/** Frames shown from inside one shot: its start, middle and end. */
const FRAMES_PER_SHOT = 3;
/** The most frames one check looks at. */
const MAX_FRAMES = 36;

/** On unless STUDIO_STORY_CHECK is "0" (an outage of the check's model, or a test that pins the calls made before it). */
export const storyCheckOn = (): boolean => process.env.STUDIO_STORY_CHECK !== "0";

export type StoryVerdict = { ok: boolean; problems: string[] };
/** The check's verdict with the cut as it saw it, for the remake. */
export type StoryReview = { problems: string[]; cut: string };

const SCHEMA = {
  type: "object", additionalProperties: false,
  properties: { ok: { type: "boolean" }, problems: { type: "array", items: { type: "string" } } },
  required: ["ok", "problems"],
} as const;

const SYSTEM = `You are the director of a short-form video, checking an editor's cut before it is posted. You see the cut as the viewer will: each shot's frames in order, how fast it plays, the words on screen and whether captions are on. Judge it against the request. Where the request has the person's own words, they win over anything SOCIA wrote.

Name a problem only when it is real and fixable from the footage, as one instruction to the editor naming the clip and the seconds ("End on Clip 2 at 31.0 to 34.5 s, the closed box with the logo; it's missing"). Check, in this order:
1. The story: every beat the request names is there, in its order, and the cut ends on the moment it names. Nothing jumps back to an earlier step.
2. Every shot is worth seeing: no camera swinging to the ceiling or floor, no blur, nothing covering the subject, no dead moment.
3. Pace: a request for speed ("fast", "against the clock", "quick") has short shots or sped-up shots, never one long take at normal speed.
4. Words: on-screen lines read as one clean thought; captions are only on when someone speaks to the viewer, never for background chatter or a line in another language.
If the cut does all of that, ok is true and problems is empty. Never ask for footage that isn't in the clips, never ask for a different idea, never ask for invented numbers or times.`;

/** The longest any one part of the request is shown. */
const PART_CHARS = 1500;
const part = (label: string, text: string | null | undefined) => { const t = (text ?? "").trim(); return t ? `${label}:\n${t.slice(0, PART_CHARS)}` : null; };

/**
 * What a cut from a brief asks of its check: the person's typed words first, the settings they chose, then SOCIA's
 * fuller version they made it from, each labelled. SOCIA's own guidance is never shown as their request. Pure.
 */
export function briefRequest(b: EdlBrief): string {
  return [
    part("What the person typed", b.prompt ?? b.asked),
    part("Settings the person chose", b.chosen),
    part("SOCIA's fuller version of it, which the person made the video from", b.expanded),
    b.reference ? part("The video the person gave as a reference", b.referenceName ?? "a reference video") : null,
  ].filter(Boolean).join("\n\n");
}

/** What a post SOCIA suggested asks of its check: labelled as SOCIA's suggestion, never as the person's words. Pure. */
export const suggestionRequest = (title: string, angle: string) => part("The post SOCIA suggested, which the person chose to make", `${title}. ${angle}`) ?? "";

/** The frames that show one shot: the stored frames inside it, spread over it, or the nearest one. Pure. */
export function shotFrames(frames: { t: number; url: string }[], inSec: number, outSec: number, n = FRAMES_PER_SHOT): { t: number; url: string }[] {
  const inside = frames.filter((f) => f.t >= inSec - 0.05 && f.t <= outSec + 0.05);
  if (!inside.length) {
    const mid = (inSec + outSec) / 2;
    const near = [...frames].sort((a, b) => Math.abs(a.t - mid) - Math.abs(b.t - mid))[0];
    return near ? [near] : [];
  }
  if (inside.length <= n) return inside;
  return Array.from({ length: n }, (_, i) => inside[Math.round((i * (inside.length - 1)) / (n - 1))]);
}

/** The cut, written out for the check. Pure. */
export function cutText(edl: Edl, clips: Pick<ClipInput, "id" | "position">[]): string {
  const pos = new Map(clips.map((c) => [c.id, c.position]));
  let t = 0;
  const shots = edl.segments.map((s, i) => {
    const rate = s.motion?.speed?.rate ?? 1;
    const len = (s.out - s.in) / rate;
    const line = `${i + 1}. ${t.toFixed(1)} to ${(t + len).toFixed(1)} s on screen: ${clipLabel(pos.get(s.clipId) ?? 0)} ${s.in.toFixed(1)} to ${s.out.toFixed(1)} s${rate !== 1 ? `, played at ${rate}x` : ""}${s.purpose ? ` (${s.purpose})` : ""}`;
    t += len;
    return line;
  });
  const words = edl.text.filter((x) => x.text.trim()).map((x) => `"${x.text}" from ${x.at.toFixed(1)} s`);
  return `The cut, ${t.toFixed(1)} s:\n${shots.join("\n")}\nOn-screen lines: ${words.length ? words.join("; ") : "none"}.\nCaptions of the speech: ${edl.captions ? "on" : "off"}.${edl.stopwatch ? "\nA stopwatch counts up in the corner." : ""}`;
}

/** Watch the cut once against the request. A failed check never costs the person their cut: it says ok. */
export async function checkStory(edl: Edl, clips: ClipInput[], request: string, usage: { ownerId?: string; onUsage?: OnUsage }): Promise<StoryVerdict> {
  if (!edl.segments.length || !request.trim()) return { ok: true, problems: [] };
  const byId = new Map(clips.map((c) => [c.id, c]));
  const content: Content = [{ type: "text", text: `The request:\n${request.trim()}\n\n${cutText(edl, clips)}\n\nThe frames of each shot follow, in the order the viewer sees them.` }];
  let n = 0;
  edl.segments.forEach((s, i) => {
    const c = byId.get(s.clipId);
    if (!c || n >= MAX_FRAMES) return;
    for (const f of shotFrames(c.frames, s.in, s.out).slice(0, MAX_FRAMES - n)) {
      content.push({ type: "text", text: `Shot ${i + 1}, ${clipLabel(c.position)} at ${f.t.toFixed(1)} s:` }, { type: "image", source: { type: "url", url: f.url } });
      n++;
    }
  });
  try {
    const { data } = await storyVerdict<StoryVerdict>(SYSTEM, content, SCHEMA, usage);
    // The model's own verdict decides: an ok cut is never remade over a remark it listed anyway.
    if (data?.ok === true) return { ok: true, problems: [] };
    const problems = (Array.isArray(data?.problems) ? data.problems : []).filter((p) => typeof p === "string" && p.trim()).map((p) => p.trim().slice(0, 400)).slice(0, 8);
    return { ok: problems.length === 0, problems };
  } catch (e) {
    console.error("[studio] story check failed; the cut stands:", (e as Error)?.name ?? "error");
    return { ok: true, problems: [] };
  }
}

/** What the editor is told when its cut is made again after the check. Pure. */
export const remakeAsk = (problems: string[], firstCut: string, minSec: number) => `A director watched your first cut against the request and found problems. This was your first cut:\n${firstCut}\n\nMake it again with every problem fixed, keeping every shot and line that worked, and keep it at least ${Math.ceil(minSec)} seconds long. The problems:\n${problems.map((p) => `- ${p}`).join("\n")}`;
