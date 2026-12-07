// Generate Caption's prompt (app/api/publishing/caption/route.ts): the writer's instructions, the answer format, the
// notes per platform and the message built from the media, the verified facts and the task. Moved out of the route
// without a change, so the cost evaluation (lib/ai/evals) sends exactly the prompt the route sends. Pure.
import { HASHTAG_TARGET, hashtagMax } from "./captionRules";
import { PLATFORM_LABEL, type Platform } from "./types";

export type CaptionAction = "generate" | "regenerate" | "shorten" | "engaging" | "professional" | "cta" | "hashtags";
export type CaptionCurrent = { target: string; hook: string; body: string; cta: string; hashtags: string[] };

export const PLATFORM_NOTES: Record<Platform, string> = {
  instagram: `Instagram: the hook is the first line and must work alone (about 125 characters show before "more"). Short paragraphs with line breaks. ${HASHTAG_TARGET.instagram.min}–${HASHTAG_TARGET.instagram.max} hashtags at the end (Instagram allows at most 5).`,
  facebook: `Facebook: conversational, can run a little longer, reads like a neighbour talking. ${HASHTAG_TARGET.facebook.min}–${HASHTAG_TARGET.facebook.max} hashtags.`,
  tiktok: `TikTok: short and punchy, one or two lines before the ask. ${HASHTAG_TARGET.tiktok.min}–${HASHTAG_TARGET.tiktok.max} hashtags including the niche and local discovery.`,
  youtube: `YouTube (the description of a Short): the first line says what the video is; one short paragraph; ${HASHTAG_TARGET.youtube.min}–${HASHTAG_TARGET.youtube.max} hashtags.`,
};

export const CAPTION_SYSTEM = `You are SOCIA's caption writer. You write the caption for one specific social post by a business or creator, in the brand's voice, so the post does its job. The person will read it before posting.

Hard rules:
1. Use only what the brief gives you: the brand settings, the business locations listed, the people on the post, the Content Plan item or Content Studio cut, what the user told SOCIA, their caption so far, and what is actually visible or audible in the media. Never invent a location, collaborator, product, menu item, offer, price, discount, date, time, event, award, statistic, opening, or any other business fact. If SOCIA doesn't know something, leave it out: a shorter true caption beats a richer invented one.
2. Name a location only from "Business locations SOCIA knows" or when the media or the user says it, and only when it is relevant to this post. When a collaborator is the brand's own other location, the post may speak for both locations.
3. @mention only accounts listed as on this post or as the posting accounts. Say nothing about a person beyond what the brief says about them.
4. Describe only what the frames and transcript show. If you can't tell exactly what a dish, product or place is, describe it plainly ("this slice", "the new space") rather than naming it.
5. Past top posts are for style, length and hashtag choice only. They are older posts, not facts about this one.
6. Never predict performance, never mention algorithms, no generic filler ("elevate", "game-changer", "you won't believe"), no markdown, no quotes around the caption. Emojis: at most two, and none if the brand voice is professional.

Shape:
- hook: the first line, specific to this post (under 125 characters).
- body: one to three short paragraphs with line breaks; may be empty for a very short caption.
- cta: one clear ask that fits the purpose (come in, comment, save, share, tag someone, follow). Don't promise ordering, booking, delivery or a link unless the brief says the business offers it.
- hashtags: written without "#". Each one relevant: the brand, a known location, the niche, the subject of this post, or local discovery. No generic tags (love, instagood, viral, fyp, explore, foryou, trending).`;

/** The answer format: one caption per target. */
export function captionSchema(targets: string[]) {
  return {
    type: "object", additionalProperties: false,
    properties: {
      understanding: { type: "string" },
      purpose: { type: "string" },
      captions: {
        type: "array",
        items: {
          type: "object", additionalProperties: false,
          properties: {
            target: { type: "string", enum: targets },
            hook: { type: "string" }, body: { type: "string" }, cta: { type: "string" },
            hashtags: { type: "array", items: { type: "string" } },
          },
          required: ["target", "hook", "body", "cta", "hashtags"],
        },
      },
    },
    required: ["understanding", "purpose", "captions"],
  } as const;
}

export type CaptionPromptInput = {
  action: CaptionAction;
  kind: "video" | "image" | "carousel" | "none";
  count: number;
  duration: number | null;
  /** How many frames the browser sampled (sent as images before the text) and at which seconds. */
  frames: number;
  times: number[];
  /** How many stored images are sent (by link) when no frames were sampled. */
  images: number;
  transcript: string | null;
  audio: string;
  perPlatform: boolean;
  targets: string[];
  /** The platforms the "all" caption goes to. */
  everyPlatform: Platform[];
  current: CaptionCurrent[];
  understanding: string;
  purpose: string;
  ctaGoal: string;
  /** The verified-facts part (lib/publishing/captionContext.ts buildCaptionContext). */
  factsPrompt: string;
};

/** The text part of the caption request, and its media section (the repair pass sends that again). */
export function captionPromptText(o: CaptionPromptInput): { mediaSection: string; text: string } {
  const { action, kind, count, duration, frames, times, images, transcript, audio, perPlatform, targets, everyPlatform, current, understanding, purpose, ctaGoal, factsPrompt } = o;
  const mediaLine =
    kind === "none" ? "No media has been added yet."
    : kind === "video" ? `A ${duration ? `${duration}-second ` : ""}video.${frames ? ` The images are ${frames} frames sampled at ${times.map((t) => `${t.toFixed(1)}s`).join(", ")}.` : " SOCIA couldn't sample its frames in this browser."}`
    : kind === "carousel" ? `A ${count}-image carousel.${frames || images ? " The images are the post's images in order." : ""}`
    : `A single image.${frames || images ? " The image is attached." : ""}`;
  const mediaSection = [
    `# The post's media\n${mediaLine}`,
    transcript ? `What is said in the video (automatic transcript of its own audio):\n"""${transcript}"""` : kind === "video" ? "No transcript: either no speech or it couldn't be transcribed." : "",
    audio ? `Measured sound: ${audio}` : "",
  ].filter(Boolean).join("\n");

  const targetLine = perPlatform
    ? `Write one caption for each of: ${targets.map((t) => PLATFORM_LABEL[t as Platform]).join(", ")}.\n${targets.map((t) => `- ${PLATFORM_NOTES[t as Platform]}`).join("\n")}`
    : `Write one caption (target "all") that is posted unchanged to ${everyPlatform.map((p) => PLATFORM_LABEL[p]).join(", ")}. Use at most ${hashtagMax(everyPlatform)} hashtags.\n${everyPlatform.map((p) => `- ${PLATFORM_NOTES[p]}`).join("\n")}`;

  const prev = current.length ? `# The current caption${current.length > 1 ? "s" : ""} (JSON)\n${JSON.stringify(current)}` : "";
  const known = action !== "generate" ? [`What SOCIA understood about the post: ${understanding || "(not given)"}`, `Its purpose: ${purpose || "(not given)"}`].join("\n") : "";
  const TASK: Record<CaptionAction, string> = {
    generate: `${targetLine}\nFirst fill "understanding": one or two sentences on what this post shows and says, from the media and transcript only (say plainly if there is no media yet). Then "purpose": one sentence on what the post should accomplish for the business, from the plan item, the user's notes and the brand's goal; if none of those say, the most likely aim stated plainly.`,
    regenerate: `${targetLine}\nWrite a clearly different take from the current caption: a different hook and angle, the same facts. Repeat "understanding" and "purpose" as given unless the take changes the purpose.`,
    shorten: `Make each caption about half as long. Keep the hook's idea, every fact you keep must still come from the brief, keep the ask and the hashtags. Repeat "understanding" and "purpose" as given.`,
    engaging: `Rewrite each caption to be more engaging: a sharper, more specific hook, more personality, and an ask that invites a reply. Same facts, same hashtags unless one is weak. Repeat "understanding" and "purpose" as given.`,
    professional: `Rewrite each caption in a more polished, professional tone: clear, warm, no slang, at most one emoji. Same facts and hashtags. Repeat "understanding" and "purpose" as given.`,
    cta: `Replace only the ask ("cta") with one aimed at: ${ctaGoal ? `${ctaGoal} (the user chose this, so it is allowed; still add no link, price or detail the brief doesn't give)` : "a different, stronger ask that fits the purpose"}. Keep hook, body and hashtags as they are. Repeat "understanding" and "purpose" as given.`,
    hashtags: `Replace only the hashtags with a fresh, relevant set (follow the per-platform counts). Keep hook, body and cta exactly as they are. Repeat "understanding" and "purpose" as given.`,
  };

  const text = [mediaSection, factsPrompt, known, prev, `# Task\n${TASK[action]}`].filter(Boolean).join("\n\n");
  return { mediaSection, text };
}
