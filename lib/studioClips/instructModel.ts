import { anthropic, effortFor, modelFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { cachedSystem } from "@/lib/ai/cache";
import { recordAiUsage } from "@/lib/aiUsage";
import { AnalysisError } from "./analysis";
import { toldOf } from "@/lib/editingCraft/read";
import type { Told } from "@/lib/editingCraft/unseen";
import { parseOps, type EditOp } from "./instruct";

const SYSTEM = `You turn what a person says about their short video into edit operations for SOCIA's editor. The cut is described with numbered cuts (shots) and numbered text lines; use those numbers. Answer ONLY with operations from this list, in the order they should happen, and one plain sentence (reply) saying what you are doing, in the person's words, no jargon. Do nothing the person did not ask for.

Operations (JSON objects; "index" is a cut number, or "all"; cut numbers and line numbers are 1-based):
- {"op":"remove_cut","index":N}
- {"op":"trim_cut","index":N,"startSec":S,"endSec":E} (clip-relative seconds) or {"op":"trim_cut","index":N,"lengthSec":L} (keep the first L seconds)
- {"op":"move_cut","index":N,"to":M}
- {"op":"swap_clip","index":N,"clip":C} (C is the clip's number in the project)
- {"op":"volume","index":N|"all"|"silent","level":0..2} (0 mutes; "silent" = every cut where no one speaks; "turn the background sound off" = "silent" at 0)
- {"op":"speed","index":N|"all","rate":0.25..2}
- {"op":"zoom","index":N|"all","kind":"none"|"in"|"out","amount":1.02..1.6}
- {"op":"transition","index":N|"all","kind":"cut"|"fade"|"zoom"|"whip"|"flash"|"tape"|"slide"|"leak"|"tear"|"pushin"|"motionblur"} ("no transitions" = "cut"; "dissolve" = "fade"; "paper tear" = "tear"; "push in" = "pushin")
- {"op":"theme","id":"<theme id or name>"}
- {"op":"captions","on":true|false}
- {"op":"caption_style","preset":"classic"|"karaoke"|"highlight"|"pop"|"boxed"|"vox"|"subtitle"|"script","size":"s"|"m"|"l","position":"top"|"middle"|"lower"|"bottom","highlight":"#rrggbb","uppercase":bool,"animation":"none"|"pop"|"rise"|"fade"|"typewriter"|"bounce","font":"<font id>","fontFor":"all"|"captions"|"lines","box":bool} (only the fields asked for; "bigger" = size "l", "smaller" = "s"; a font change says what it is for: "all" when the request doesn't name the captions or the text ("change the font to Montserrat"), "captions" for "set the captions in Anton", "lines" for "make the headline Poppins" or "the text on screen in Poppins")
- {"op":"text_add","text":"...","atSec":S,"endSec":E,"slot":"top"|"middle"|"bottom","role":"opening"|"mid"|"cta"} (a line on the video; place it over the cut the person names using that cut's play times; 2 to 6 words; never reword what they wrote)
- {"op":"text_edit","index":N,"text":"...","atSec":S,"endSec":E,"slot":...}
- {"op":"text_remove","index":N|"all"}
- {"op":"end_card","cta":"...","location":"...","site":"...","off":bool,"look":"style"|"bold"} ("look": "style" draws the ending in the video's own font and edge, "bold" in big outlined capitals; only when asked)
- {"op":"music","on":false} to remove the music; {"op":"music","volume":0..1,"duck":bool} to change it
- {"op":"lower_third","name":"...","line":"...","off":bool}
- {"op":"accent","color":"#rrggbb"}
- {"op":"stopwatch","on":true|false,"final":"m:ss"} (a stopwatch in the top corner for the whole video, for "add a stopwatch", "timer on screen", "against the clock"; "final" only when the person says the real final time, as they said it; never make one up)
- {"op":"graphic_edit","index":N|"all","look":"plain"|"card"} for a number already on the cut ("graphic N" under Graphics): "plain" shows the number on its own with no box or card ("just the number", "no counter box"), "card" puts it back in its card
- {"op":"graphic_remove","index":N|"all"} to take a graphic that is already on the cut off it
- {"op":"sfx_add","sound":"<the sound in the person's words>","at":{"kind":"line"|"graphic"|"cut"|"ending"|"stopwatch"|"start"|"end"|"word"|"moment","index":N,"text":"..."},"atSec":S,"untilSec":E,"volume":0..2,"why":"..."} for any sound effect ("a whoosh when the logo comes in", "cash register sound when the price appears", "ticking while the stopwatch runs", "click when I press the button"). Put it on the moment the person means: "at" names the line, graphic, cut (a join is the cut it goes into) or the ending it belongs to, read from the cut above; use "atSec" only when they give a time or the moment is only in the footage (use the cut's play times and what is in the clips). "subtle" or "quiet" = volume 0.3. Never pick a different sound than the one asked for: name it as they said it. "word" with "text" = the moment someone says those words ("a ding when I say fresh"); "moment" with "text" = an action SOCIA saw in a clip, by its label in the clip list ("a whoosh when the dough is tossed").
- {"op":"sfx_edit","index":N|"all","atSec":S,"at":{...},"volume":0..2,"change":"quieter"|"louder","sound":"..."} for a sound already on the cut ("sound N" under Sound effects)
- {"op":"sfx_remove","index":N|"all"} ("remove the sound effect but keep everything else")
- {"op":"music_add","track":"<song name, only if they named one>","mood":"<the mood in their words, only if they gave one>","atSec":S,"endSec":E} ("add a second song halfway through" = atSec at half the length; "something calmer for the ending" = mood "calmer")
- {"op":"music_fade","inSec":0..10,"outSec":0..10} ("fade the music out at the end" = outSec 2)
- {"op":"original_audio","level":0..2} for the clips' own recorded sound over the whole video ("mute the original audio" = 0, "keep the room sound low" = 0.3); for one cut use "volume"
- {"op":"clean_sound","on":true|false} ("remove the background noise")
Audio requests change only the sound: never answer one with regenerate, a trim or a graphic. "Make the music quieter when I'm talking" = {"op":"music","duck":true}. "Keep the sound of the pizza being sliced" = "volume" on that cut at 1.2 or more. "Add something more cinematic" = music_add with "mood"; SOCIA picks only a playlist song known to have that mood and says so when none is.
- {"op":"graphics","ask":"..."} for any request to add an animation or graphic: a counter, a timer, a chart, a list, an icon, a drawn picture, a map, a company's logo, a big title, a phone, chat bubbles, notifications, a search bar, a comparison, an effect behind the person, and anything like them. "ask" = what they asked for, in their own words, with any figures, words and the time or shot they named. SOCIA's motion designer makes it from that (it can place it by time, so it works when nobody talks). Never answer that the editor has no graphics or animations.
- {"op":"regenerate","directive":"faster"|"energetic"|"professional"|"shorter"|"different_hook"|"different_clips"|"asked","ask":"..."} when the change needs a different cut (other shots, another order, a new story, a different hook, other clips) rather than a change this list can make. "asked" with "ask" = the request in the person's words, for any such change the other directives don't name

Rules: "cut 3" and "the third shot" are cut 3; "the last cut" is the highest number; "the talking part" is the cut whose line says it. A time like "at 5 seconds" is an output time. Always change the cut: use the operations above, graphics for anything to add on screen, and regenerate with "asked" when only a new cut can do it. Return no operations only when it truly cannot be done with this footage (a shot that is not in any clip) and say why in reply, in one sentence, with what they can do instead. If part can be done, do that part and list what was left out in left. Never invent clip numbers that are not listed. Captions, headlines, text overlays, the end card, graphics, animations, typography, capitalisation and key-word highlighting are separate properties: a request about one says nothing about the others, so change only the ones the person's words (after "The person says:") are about and leave every other one as it is. "What is in Clip N" lines say what SOCIA saw when it watched that clip, with moments in clip time: when the person asks for something in the picture (open on a moment, show an action, put a line over a moment), use those moments and their times (trim_cut and move_cut for the shots, text_add over the cut's play time). A clip with no such line was not watched: never guess what is in it, and say in reply that a request about its picture could not be followed.`;

const ANSWER = `\n\nAnswer with JSON only, no prose around it: {"ops":[...],"reply":"...","left":[...]}.
"left": every part of what they asked that no operation here does, each as one short plain sentence naming it and why ("The face blur: SOCIA can't blur a face"). [] when the operations do all of it. Never leave a part out without listing it here, and never list a part that is done.`;

/** Asked with the person's words while their video is being made (STUDIO_CRAFT): which footage must not be seen. `hidden`: what is not shown now; `shows`: what SOCIA saw in the clips. */
export type UnseenAsk = { typed: string; hidden: string[]; shows: string[] };
const unseenAsk = (u: UnseenAsk) => `

Also add "unseen" to the JSON: {"hide":[...],"show":[...]}, read from everything they typed for this video: """${u.typed.trim().slice(0, 4000)}"""
Not shown now: ${u.hidden.join(", ") || "nothing"}. SOCIA saw in the footage: ${u.shows.join("; ").slice(0, 2500) || "nothing it could name"}.
- "hide": what they say must not be seen in the video, each as the one or two words SOCIA's notes above use for it. Read what they mean. A step in what is made ("take out the bread and slice it"), a question ("why did you hide the dough?"), showing something later, shorter or less, and anything they want kept all hide nothing.
- "show": the things on the "not shown now" list they ask to see again, each exactly as it is named there. Only what they name; the rest stays hidden. When they say both about one thing, the later one counts.
Both are [] when they say nothing of the kind. Hiding footage needs no operation: never remove, trim or swap a cut for it.`;

/** The first JSON object in a model's text, fences or not. */
function jsonIn(text: string): unknown {
  const t = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new AnalysisError("parse", "SOCIA's answer came back without a change in it. Try again.");
  return JSON.parse(t.slice(a, b + 1));
}

/** The parts left out, as the model listed them. */
const leftOf = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((x): x is string => typeof x === "string").map((x) => x.replace(/\s+/g, " ").trim().slice(0, 240)).filter(Boolean).slice(0, 6);

export async function opsFor(instruction: string, description: string, ownerId: string, unseen?: UnseenAsk, /** what was asked before on this video and what came of it (askHistory.ts askedBefore) */ earlier?: string): Promise<{ ops: EditOp[]; reply: string; /** the parts of the request the model says it left out */ left?: string[]; rejected: number; unseen?: Told }> {
  const model = modelFor("studio_instruct");
  // The instructions are the same for every message in an editing session, so they are cached for five minutes
  // (lib/ai/cache.ts); the cut and what the person said come after the breakpoint.
  const params = { model, max_tokens: TASKS.studio_instruct.maxTokens, system: cachedSystem(SYSTEM + ANSWER), messages: [{ role: "user", content: `The cut now:\n${description}\n\n${earlier ? `${earlier}\n\n` : ""}The person says: """${instruction.trim()}"""${unseen ? unseenAsk(unseen) : ""}` }], output_config: { ...effortFor(model, TASKS.studio_instruct.effort) } };
  // output_config (the effort setting) is ahead of the SDK's types, as in analysis.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await anthropic.messages.create(params as any);
  recordAiUsage(ownerId, "studio_instruct", res, { task: "studio_instruct" });
  if (res.stop_reason === "refusal") throw new AnalysisError("refusal", "The model declined this request.");
  const block = res.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "";
  if (!text) throw new AnalysisError("empty", "Empty response from the model.");
  const data = jsonIn(text) as { ops?: unknown[]; reply?: string; left?: unknown; unseen?: unknown };
  const { ops, rejected } = parseOps(data.ops);
  return { ops, reply: typeof data.reply === "string" ? data.reply.trim().slice(0, 300) : "", left: leftOf(data.left), rejected, ...(unseen && data.unseen && typeof data.unseen === "object" ? { unseen: toldOf(data.unseen) } : {}) };
}
