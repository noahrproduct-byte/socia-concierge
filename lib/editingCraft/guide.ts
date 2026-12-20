// What each creative step is told about the kind of video it is working on (kinds.ts), in that step's own terms. One
// source, so the cut, the graphics, the animation and the check of the finished video pull the same way. Pure.
import { CARRIERS, KIND_IDS, KINDS, type Kind, type KindId } from "./kinds";
import type { VideoRead } from "./read";

const k = (id: KindId): Kind => KINDS[id];

/** Holds for every kind of video there is, the ones no list names included. */
const ALWAYS = `- What the viewer stays for decides everything else. Protect it, and remove what competes with it.
- One thing to look at, at a time. Words said, words written and a picture of them all at once is three things.
- Never say the same thing twice: not a line that repeats the caption, not an offer shown two times, not a shot that adds nothing to the one before.
- Change something when the story changes, not on a timer. Rhythm is difference: short beside long, full beside empty, loud beside quiet.
- The video belongs to itself: one family of type, one set of colours, one way of moving, from the first frame to the last.`;

/** The cut: every kind, short, because deciding which one it is comes first. */
export const CUT_CRAFT = `# How professionals edit each kind of video
Decide what kind of video this is before anything else, from the footage, the words and the request together, and answer it in "read". Never from the business alone: a restaurant can post a joke, and a software company a true story.
- read.kind: the id that fits best. read.also: a second one only when the video clearly is both, else "". 
- read.carrier: what the viewer stays for in THIS video: ${Object.entries(CARRIERS).map(([id, what]) => `"${id}" (${what})`).join(", ")}.
- read.aim: who it is for and what it should leave them with, in one sentence. Never a fact nobody gave you.
- read.why: what you saw, heard or read that says so.
- read.hide: what the person says must not be seen, each as the one or two words this footage's notes use for it ("notebook", "kitchen"), or [] when they say nothing of the kind. Read what they mean: "don't cut out the dough", "don't show the dough for too long" and "skip straight to the dough" hide nothing, and neither does a step in what is made ("take out the bread and slice it").
- read.show: when you are told what was not to be shown before this change, the things on that list they now ask to see, each exactly as it is named there. Else [].
- read.pauses: "out" only when they ask for every pause or silence in the talking to go, or for jump cuts, however they put it. "natural" when they don't, and when they ask for the opposite ("no jump cuts", "keep the pauses").
- read.quiet: the stretches where nobody speaks that this video needs for what they show, each with its clip and clip seconds: the stare before the laugh, the pour between two sentences, the drag across the screen. Other silences between words are shortened or cut out as dead air, so one you want and don't name can be lost. [] when nobody speaks, or when every pause is only a pause.
Then edit it the way that kind is edited. The house shapes above give usual numbers; where those, or a general rule, and the kind's own way disagree, the kind wins, and the request wins over both.

${KIND_IDS.map((id) => { const x = k(id); return `${id} (${x.label}): ${x.tell}.\n  Its job: ${x.job}. Story: ${x.story} Cut: ${x.cut} Text: ${x.text} Sound: ${x.sound}`; }).join("\n")}

In every kind:
${ALWAYS}
When the video fits none of these, take the nearest for its rhythm and let what the viewer stays for decide the rest.`;

const named = (id: KindId, read: Pick<VideoRead, "also">) => `${k(id).label}${read.also ? `, and also: ${k(read.also).label}` : ""}`;
const each = (read: VideoRead, f: (x: Kind) => string) => [read.kind, ...(read.also ? [read.also] : [])].map((id) => f(k(id)));
const head = (read: VideoRead) => `This video is: ${named(read.kind, read)}. The viewer stays for ${CARRIERS[read.carrier]}.${read.aim ? ` Its aim: ${read.aim}` : ""}`;

/** With no read on the cut (one made before this, or without the cut model), the step decides the kind itself, from all of them. */
const undecided = (f: (x: Kind) => string) => `What kind of video this is has not been written down. Decide it first, from what is said and shown, then work the way that kind is made:\n${KIND_IDS.map((id) => `- ${k(id).label} (${k(id).tell}): ${f(k(id))}`).join("\n")}`;

/** Choosing and judging what goes over the picture: the graphics step, and the designer's explore and pick. */
export function graphicsCraft(read: VideoRead | null | undefined): string {
  return `# What a professional would put on screen in this kind of video
${read ? `${head(read)}
${each(read, (x) => `- The story: ${x.story}\n- On screen: ${x.graphics}\n- Its words: ${x.text}\n- What ruins it: ${x.faults.join("; ")}.`).join("\n")}` : undecided((x) => x.graphics)}
In every kind:
${ALWAYS}
- When this kind says none or almost none, nothing is the professional answer, unless the person asked for graphics. When the person asked for none, or for a plain edit, there are none.
- When the footage is covered, the design is the whole picture: use the whole frame, at a size a phone shows, with one idea that builds as it is said. A small drawing or a name of a thing on an empty field is unfinished.
- A design acts out the exact thing being said. One that would fit any other video belongs in none.`;
}

/** Drawing one chosen moment. */
export function designCraft(read: VideoRead | null | undefined): string {
  return read ? `${head(read)} On screen in this kind: ${each(read, (x) => x.graphics).join(" ")}` : "";
}

/** Judging the finished video. */
export function reviewCraft(read: VideoRead | null | undefined): string {
  return `${read ? `The editor took this for: ${named(read.kind, read)}. ${read.why ? `Why: ${read.why}. ` : ""}Say so if that is wrong, because then everything after it was judged by the wrong measure.
What this kind of video has to do: ${each(read, (x) => x.job).join("; and ")}.
How it is usually made: ${each(read, (x) => `${x.story} ${x.cut}`).join(" ")}
What a professional would be embarrassed by in it: ${each(read, (x) => x.faults.join("; ")).join("; ")}.` : undecided((x) => `its job is to ${x.job}. Embarrassing here: ${x.faults.join("; ")}.`)}
In any kind: the same thing shown or said twice; a frame mostly empty while someone talks; a label that names a drawing instead of helping; type or colours that change for no reason; a part that stops being worth watching.
These are what to look for, not a list to fill. How such a video is usually made is advice: one that does it another way and works has no fault. Report only what you can see in these frames, and how serious it is by the levels above.`;
}
