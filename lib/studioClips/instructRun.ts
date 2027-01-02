// Tell SOCIA's engine (the editor's "Tell SOCIA what to change", and SOCIA's own passes over a cut it has just made):
// the person's words, or SOCIA's, turned into edit operations on the cut, the graphics asked for made, and what could
// not be done said. Moved here from the instruct route (2026-12-11) so the request check (requestCheck.ts) uses the
// same engine: whatever Tell SOCIA can do, SOCIA's own check can do. Server only. Nothing is saved here.

import { perUserLimit } from "@/lib/rateLimit";
import { asksNumberEach, numberEachShot } from "./numberedPick";
import { applyOps, describeCut, keepSaidFinals, type InstructClip } from "./instruct";
import { opsFor, type UnseenAsk } from "./instructModel";
import type { Told } from "@/lib/editingCraft/unseen";
import type { PlaylistTrack } from "./audioOps";
import { askedGraphics } from "./askedGraphics";
import type { Edl, RegenerateDirective } from "./types";
import { sameVideo } from "./askHistory";

export type InstructRun = { edl: Edl; reply: string; done: string[]; skipped: string[]; regenerate: RegenerateDirective | null; regenerateAsk?: string; /** the cut is made again first, and then the rest of the request is carried out on the new one (this again, with noRemake "remade") */ rest?: true; changed: boolean; /** the second of the video where the change shows, when it is at one moment */ sec?: number; /** what the model read about footage that must not be seen, when it was asked */ unseen?: Told };

/**
 * One request carried out on a cut. `typed` is the person's own words when the instruction carries more, "" when SOCIA
 * wrote the request (then no graphics are made); `noRemake` when this cut can't be made again from here. */
export async function runInstruct(args: { ownerId: string; edl: Edl; clips: InstructClip[]; instruction: string; typed?: string; noRemake?: "manual" | "first" | "remade" | "later"; unseen?: UnseenAsk; playlist?: PlaylistTrack[]; /** the person asked for this on their finished cut: where they put the captions is theirs */ person?: boolean; /** the requests before this one (askHistory.ts askedBefore) */ earlier?: string }): Promise<InstructRun> {
    const clips = args.clips;
    const description = describeCut(args.edl, clips);
    const instruction = args.instruction;
    // The make screen and the automatic request check send a whole brief, or SOCIA's own words: nothing there is read as
    // one request (what it adds, where it goes, what it left out), and those screens have their own account of it.
    const brief = args.noRemake === "first" || args.typed === "";
    const { ops, reply, left = [], rejected, unseen } = await opsFor(args.noRemake === "remade" ? `${instruction}\n\n${REMADE}` : instruction, description, args.ownerId, args.unseen, args.earlier);
    const result = applyOps(args.edl, keepSaidFinals(ops, instruction), clips, { playlist: args.playlist, person: args.person ? args.typed ?? instruction : undefined, request: args.noRemake === "first" });
    const skipped = rejected ? [...result.skipped, `${rejected} step${rejected === 1 ? "" : "s"} SOCIA proposed did not fit the editor and ${rejected === 1 ? "was" : "were"} left out`] : [...result.skipped];
    let done = [...result.done];
    let edl = result.edl;
    let regenerate = result.regenerate;
    const regenerateAsk = result.regenerateAsk;
    let sec: number | undefined;
    // A remake that can't happen here is never reported as done.
    if (regenerate && args.noRemake === "remade") { done = done.filter((d) => !d.startsWith("SOCIA makes")); regenerate = null; }
    if (regenerate && args.noRemake) {
      for (let i = done.length - 1; i >= 0; i--) if (done[i].startsWith("SOCIA makes")) done.splice(i, 1);
      skipped.push(args.noRemake === "later" ? "the part that needs a new cut: ask for it in the editor, under Tell SOCIA" : args.noRemake === "manual" ? "making the cut again: this is your own edit, which SOCIA doesn't remake. Make that change on the timeline" : "making the cut again: open Tell SOCIA once the cut is made and ask for it there");
      regenerate = null;
    }
    const typed = typeof args.typed === "string" ? args.typed.slice(0, 600) : instruction;
    // The model's reply was written before anything here: it is replaced when part of the request was not done here.
    let graphicsLeft = Boolean(result.regenerate && args.noRemake && args.noRemake !== "remade");
    // SOCIA's own text (typed "" from the prompt path) never switches graphics on, even if the model asks for them.
    let graphicsAsked = args.typed === "" ? [] : result.graphics ?? [];
    // An animation was asked for and nothing came back to do: the motion designer is asked with the person's own words.
    const designerAsked = !brief && !graphicsAsked.length && !ops.length && Boolean(typed) && asksForGraphic(typed);
    if (designerAsked) graphicsAsked = [typed.slice(0, 400)];
    // A new cut is made from the stored video, so a graphic or a smaller change put on it now would be lost with it, and
    // the cut's own model makes no graphics. The cut comes first; the rest is carried out on the new one.
    if (regenerate && !brief && !args.noRemake && (!sameVideo(args.edl, edl) || graphicsAsked.length || asksForGraphic(typed))) {
      return { edl: args.edl, reply: "", done: done.filter((d) => d.startsWith("SOCIA makes")), skipped: [...left], regenerate, ...(regenerateAsk ? { regenerateAsk } : {}), rest: true, changed: true, ...(unseen ? { unseen } : {}) };
    }
    // Graphics asked for (an animation, a counter, a timer, a picture): the motion designer makes them now and
    // they go on the cut with the rest, so the request changes the video rather than being answered.
    // The graphics count against the same hourly cap as the editor's own graphics step.
    // "A number on each clip": every shot numbered 1 to N exactly (numberedPick.ts), no motion designer and no cap needed.
    // Only the asks that are about numbering: any other graphic in the same request still goes to the motion designer.
    const numberAsks = graphicsAsked.filter((a) => asksNumberEach(a) || asksNumberEach(typed) && /\bnumber/i.test(a));
    const before = edl.scenes ?? [];
    const numbered = numberAsks.length && !regenerate ? numberEachShot(edl, `${numberAsks.join(". ")}. ${typed}`) : edl;
    const otherAsks = numbered === edl ? graphicsAsked : graphicsAsked.filter((a) => !numberAsks.includes(a));
    const graphicsCapped = otherAsks.length && !regenerate ? await perUserLimit(args.ownerId, "studio_visuals", 30, "picture graphics") : null;
    if (graphicsCapped) graphicsLeft = true;
    if (graphicsCapped) skipped.push("the graphic you asked for: the hourly limit for graphics is reached. Ask again in an hour");
    if (numbered !== edl) {
      edl = numbered;
      const replaced = before.filter((g) => !(g.kind === "counter" && /^\d{1,2}$/.test(g.text))).length;
      done.push(`numbered every clip, 1 to ${new Set((numbered.scenes ?? []).map((g) => g.text)).size}, each on its own shot${replaced ? `, in place of the ${replaced === 1 ? "graphic" : `${replaced} graphics`} that ${replaced === 1 ? "was" : "were"} on the cut` : ""}`);
      // The numbers take every shot: another graphic would sit on top of one, so it is answered, not made.
      if (otherAsks.length) skipped.push(`the other graphic you asked for (${otherAsks.join("; ")}): the numbers are on every shot, so there is no room for it. Remove a number, or ask for it without the numbers`);
    } else if (otherAsks.length && !graphicsCapped && !regenerate) {
      const ask = otherAsks.join("; ").slice(0, 800);
      const words = Object.fromEntries(args.clips.map((s) => [s.id, s.words]));
      const positions = Object.fromEntries(args.clips.map((s) => [s.id, s.position]));
      const made = await askedGraphics(edl, words, ask, typed, args.ownerId, positions, !brief).catch((e) => {
        console.error("[studio] instruct graphics:", e instanceof Error ? e.message : e);
        return null;
      });
      if (made && made.on.length > 0 && brief) {
        edl = { ...edl, scenes: made.scenes };
        done.push(`${made.on.length} graphic${made.on.length === 1 ? "" : "s"} added: ${ask}. Change or remove ${made.on.length === 1 ? "it" : "them"} under Words`);
      } else if (made && made.on.length > 0) {
        edl = { ...edl, scenes: made.scenes };
        sec = made.on[0].sec;
        // What is on the video, by its own words; what was asked for only where a graphic has none.
        done.push(...made.on.map((g) => `graphic added at ${clock(g.sec)}: ${g.text ? `"${g.text}"` : ask}`));
        const short = Math.max(otherAsks.length, made.designed) - made.on.length;
        if (short > 0) skipped.push(`${short === 1 ? "one graphic" : `${short} graphics`} didn't make it onto the video (you asked for: ${ask}). Ask for ${short === 1 ? "it" : "them"} at another moment`);
        if (made.missed != null) skipped.push(`you asked for it at ${clock(made.missed)}, and it couldn't be shown there, so it is at ${made.on.map((g) => clock(g.sec)).join(", ")}`);
        if (made.replaced) done.push(`took off ${made.replaced} older graphic${made.replaced === 1 ? "" : "s"} to make room`);
      } else {
        graphicsLeft = true;
        skipped.push(made ? `the graphic you asked for (${ask}): nothing in the video or your words gave SOCIA what to put on it, so nothing was made up. Say the figure or the words it should show` : `the graphic you asked for (${ask}) couldn't be made this time. Ask again`);
      }
    }
    // The model's reply was written before the graphics were tried: when they weren't made, the reply says so instead.
    // Changed only when the video is: a step that found nothing to do ("there was no music") is not a change, and the
    // model's sentence about what it is doing is never shown over a video that stayed as it was.
    if (brief) {
      const told = graphicsLeft ? (done.length ? "Done, except what is listed below." : "Nothing changed: see below.") : reply || (done.length ? "Done." : "Nothing changed.");
      return { edl, reply: told, done, skipped, regenerate, ...(regenerate && regenerateAsk ? { regenerateAsk } : {}), changed: done.length > 0 && Boolean(ops.length), ...(unseen ? { unseen } : {}) };
    }
    const changed = Boolean(regenerate) || !sameVideo(args.edl, edl);
    // A part the model left out is not done, whatever else was: from its list, or from its sentence when it listed nothing.
    {
      const out = left.length ? left : changed || args.noRemake === "remade" ? saidLeft(reply, changed) : [];
      // The motion designer was asked after the model gave up on the graphic: made, it isn't left out.
      const oneThing = !/\b(?:and|then|also|plus)\b|[,;]|[.!?]\s+\S/i.test(typed);
      const made = (x: string) => designerAsked && sec != null && (oneThing || (new RegExp(`${GRAPHIC}|\\banimat(?:e|ing)\\b`, "i").test(x) && !/\b(?:sounds?|music|songs?|audio)\b/i.test(x)));
      for (const x of out) if (!skipped.includes(x) && !made(x)) skipped.push(x);
    }
    if (!changed) { skipped.push(...done.splice(0).map((d) => `already that way: ${d}`)); 
      // What is left after a new cut may be nothing at all, and that is the whole request done, not something missed.
      if (!skipped.length && args.noRemake !== "remade") skipped.push(whyNot(reply)); }
    const said = !changed ? "Nothing changed." : graphicsLeft || skipped.length ? "Done, except what is listed below." : reply || "Done.";
    return { edl: changed ? edl : args.edl, reply: said, done, skipped, regenerate, ...(regenerate && regenerateAsk ? { regenerateAsk } : {}), changed, ...(changed && sec != null ? { sec } : {}), ...(unseen ? { unseen } : {}) };
}

/** What the model is told when the cut has just been made again for the same request. */
const REMADE = "The cut below has just been made again for this request, so its order, length, pace and choice of shots are finished: never use regenerate, and leave the shots as they are. Do only what is left of the request on this cut: a graphic or animation, text, captions, sound, colour. ops is [] when nothing is left. A part that can't be done on it goes in left; what the new cut was for (its length, order, pace, shots) never does.";

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

const GRAPHIC = "(?:animations?|graphics?|visuals?|icons?|pop-?ups?)\\b(?!\\s+(?:novels?|studios?|design(?:er|ers)?|compan(?:y|ies)|artists?)\\b)";
// A word here ends what the verb is about: "put the logo where the graphic is", "add music that matches the graphics".
const ENDS = "(?:to|on|of|from|for|in|at|behind|under|over|with|that|which|where|when|while|before|after|about|around|like|as|saying|says|so|if|is|are|and|but|then|make|change|move|keep|fix|let|remove|delete)\\b";
const upTo = (n: number) => `(?:(?!${ENDS})[\\w'-]+\\s+){0,${n}}?`;
/** "Don't add any graphics", "without animations", "remove the music": what they don't want, taken out before looking for what they do. */
const UNWANTED = new RegExp(`\\b(?:(?:do(?:n't| not)|never|not)\\s+(?:want|need|add|put|use|include|insert|create|make|show|like|animate)|remove|delete|without|fewer|less|reduce|no|avoid|skip|stop|take\\s+(?:off|out|away)|get\\s+rid\\s+of)\\b(?:\\s+(?:in|of|the|any|more))*\\s+${upTo(6)}(?:${GRAPHIC}|anything\\b)`, "gi");
// "The part where I add icons" says what is filmed; "can we add an icon" asks.
const TOLD = "(?<!(?<!\\b(?:can|could|should|may)\\s)\\b(?:i|we|he|she|they)\\s)";
const ADDS = new RegExp(`${TOLD}\\b(?:add|put|insert|include|create|throw|drop)\\s+(?:in\\s+|at\\s+(?:the\\s+)?[\\w:]+\\s+(?:seconds?\\s+)?)?${upTo(6)}${GRAPHIC}`, "i");
// "Make the animations slower" is about those already there: with these a new one is "an" animation, or "some".
const WANTS = new RegExp(`\\b(?:show|make|give|want|need|have|get|(?:i'd|we'd|would)\\s+(?:like|love))\\s+(?:(?:me|us|it|this|there|to|be|see|have)\\s+)*(?:an?|some|more|another|one|two|three|\\d+)\\s+${upTo(4)}${GRAPHIC}`, "i");

/** The person asks for an animation or a graphic to be put on the video (not for less of them, and not a caption's own movement). Pure. */
export function asksForGraphic(said: string): boolean {
  const wanted = said.replace(/[’‘]/g, "'").replace(UNWANTED, " . ").replace(/\b(?:do(?:n't| not)|never)\s+animate\b/gi, " . ");
  return (ADDS.test(wanted) || WANTS.test(wanted) || new RegExp(`${TOLD}\\banimate\\b`, "i").test(wanted)) && !/\bcaptions?\b/i.test(wanted);
}

const CANT = "(?:can(?:no|')t|cannot|can not|couldn't|could not|(?:am |'m |is |was |were )?(?:not able|unable)|wasn't able|isn't able)";
const OWN = "(?:playlist|library)";
// The model owning up to a part it didn't do. How the video is now is not that: "muted, so it can't be heard", "there's no sound now".
const OWNS_UP = new RegExp(`^not done\\b|^(?:(?!\\b(?:so|because|until|unless|where|which)\\b).)*?(?:\\b(?:i|we|socia)\\s*${CANT}\\b(?!\\s+(?:hear|see)\\b)|\\bbut\\s+(?:it\\s+)?${CANT}\\b|\\b(?:can't|cannot|couldn't|could not)\\s+be\\s+(?:done|made|added|found|followed)\\b|\\b(?:isn't|is not|not)\\s+something\\s+(?:i|we|socia)\\s+can\\b|\\bthere(?:'s| is| are| was| were)\\s+no\\b.*\\bin\\s+(?:your|the)\\s+${OWN}\\b(?!\\s+now)|\\b(?:isn't|is not|aren't)\\s+in\\s+(?:your|the)\\s+${OWN}\\b|\\b${OWN}\\s+(?:has|have)\\s+no\\b)`, "i");
/** The sentences of a reply that say something was left out. `changed`: whether the video changed; when it didn't, "there is no music on it" is a reason too. Pure. */
export function saidLeft(reply: string, changed = true): string[] {
  return reply.replace(/[’‘]/g, "'").split(/(?<=[.!?])\s+/).filter((x) => OWNS_UP.test(x) || (!changed && /^there(?:'s| is| are| was| were)\s+no\b(?!\s+(?:more|other|further|need|changes?)\b)/i.test(x))).map((x) => x.replace(/^not done:\s*/i, "").trim()).filter(Boolean);
}

/** Why nothing was done, when the model did nothing: its sentence only when it is a reason, never one that says it is doing it. Pure. */
export function whyNot(reply: string): string {
  return /\b(?:can(?:no|')t|cannot|couldn(?:'|’)t|can’t|isn(?:'|’)t|aren(?:'|’)t|doesn(?:'|’)t|don(?:'|’)t|wasn(?:'|’)t|not|no|only|already|nothing|there(?:'|’)s no)\b/i.test(reply) ? reply : "SOCIA couldn't tell what to change. Say which moment, and what should be there";
}
