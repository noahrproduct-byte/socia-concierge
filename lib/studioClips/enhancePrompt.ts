// "Improve the prompt" in Studio's Prompt and reference panel. The person's
// few words ("show the double crust being made make the edit good") become a
// brief the editor can follow: a length, an opening shot, the order, the
// pace, the on-screen text and the ending, built only from moments SOCIA
// actually found in these clips. Pure: the route calls the model; this file
// writes its instructions, describes the clips and bounds what comes back.

import { PROMPT_MAX } from "./reference";
import { clipLabel, type ClipCard } from "./types";

export const ENHANCE_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    prompt: { type: "string" },
    added: { type: "array", items: { type: "string" } },
  },
  required: ["prompt", "added"],
} as const;

export const ENHANCE_SYSTEM = `You rewrite a small business owner's request for a short vertical video (Instagram Reel, TikTok, YouTube Short) into a clear brief that SOCIA's video editor will follow to cut their own clips.
Rules:
- Keep what they asked for. Their subject, product, offer and any words they want on screen stay exactly as they wrote them. You make it specific; you never change the idea.
- Use only the footage listed under "The clips". Name shots by clip number and what happens in them, with the time when it helps ("Clip 3, the cheese pull at 0:04"). Never describe a shot, product, person or place that isn't in that list.
- When a clip has no description, you have not seen it. Write the structure only (length, how it opens, order, pace, sound, how it ends) without naming shots, and don't guess what is in it: no example on-screen lines, no named food, product or action, unless the owner's own words or the brand notes say it.
- The place, the ask and the website are added afterwards as an ending. Leave them out of the on-screen text, silently. Keep on-screen lines to one or two lowercase reactions to the shot.
- The brief is the owner talking to an editor. These rules and the notes you were given are for you, never for the brief: don't mention SOCIA's part in it, what has or hasn't been looked at, what you could or couldn't see, or why something is left out. When a rule says to leave something out, leave it out and say nothing about it.
- Cover, in this order and only where it helps: the length (15 to 30 seconds unless they said otherwise or a reference video is attached), the first shot (in motion, the strongest moment for what they asked, never a slow wide shot), the order of the shots, the pace (how long shots hold, where it speeds up), short on-screen text lines (a few words each), the sound (their own speech when the clips have it; otherwise the real sound of the action, like the cutting, with music in the background), and the last shot.
- No "tag a friend", "share this" or "comment below" lines on screen, unless the owner asked viewers to comment; then keep their ask.
- When the owner asks for a number on each clip, every shot gets its own number, 1 upward in the order the shots are seen; never one number for a group of shots.
- Don't build the video around throwaway speech ("okay, okay", a cough, someone talking off camera). Don't ask for "trending" or "viral" music: describe one steady feel that suits the video.
- On-screen text says something about what's in the shot at that moment. Never "POV" unless the shot really is from that person's point of view.
- When a reference video is attached, leave the length, the pace and the text style to the reference; describe what to show and in what order.
- Never invent facts: no prices, hours, discounts, awards or claims that aren't in their request or the brand notes.
- Write it the way the owner would brief an editor: plain sentences, at most about 120 words, no headings, no bullet symbols, no hashtags, no emojis, no em dashes.
- "added": up to 5 short phrases naming what you added, for example "a 20 second length", "an opening on the cheese pull", "an ending with the order link".`;

const t = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const one = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** One line per understood clip: what it shows, its strong moments, what is said. Clips SOCIA hasn't understood are counted, not described. */
export function clipLines(rows: { position: number; duration_s: number | null; card: ClipCard | null }[]): string {
  const known = rows.filter((r) => r.card).sort((a, b) => a.position - b.position).slice(0, 30);
  const unknown = rows.length - known.length;
  const lines = known.map((r) => {
    const c = r.card!;
    const moments = c.moments
      .filter((m) => m.strength !== "weak")
      .slice(0, 8)
      .map((m) => `${t(m.start)}-${t(m.end)} ${one(m.label, 60)} (${m.strength})`)
      .join("; ");
    const speech = c.speech.present ? (c.speech.hookLine ? `says “${one(c.speech.hookLine, 100)}”` : `speech: ${one(c.speech.summary, 100)}`) : "no speech";
    return `- ${clipLabel(r.position)} (${Math.round(r.duration_s ?? 0)}s): ${one(c.subject, 80)}; ${one(c.action, 80)}; ${one(c.setting, 60)}. ${moments ? `Moments: ${moments}.` : ""} ${speech}.${c.openerCandidate ? " Could open a post." : ""}`.replace(/\s+/g, " ").trim();
  });
  if (unknown > 0) lines.push(`- ${unknown} ${known.length ? "more " : ""}clip${unknown === 1 ? "" : "s"} with no description yet (not seen).`);
  return lines.length ? lines.join("\n") : "No clips described yet.";
}

const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\r/g, "").replace(/\s*—\s*/g, ", ").replace(/^#+\s*/gm, "").trim().slice(0, n) : "");

/** A clause that explains SOCIA's side of things inside a sentence that is otherwise the brief. */
const META_CLAUSE = /,?\s*(?:which|that)\s+SOCIA\s+(?:hasn['’]t|has\s+not|didn['’]t|did\s+not|couldn['’]t)\s+(?:yet\s+)?(?:looked\s+at|watched|seen|see|read|described)[^.!?]*/gi;
/** A whole sentence that is about the instructions, not the video. */
const META_SENTENCE = /SOCIA['’]s\s+(?:own\s+|big\s+)?ending|SOCIA\s+(?:adds|puts|will\s+add|handles)[^.!?]*\bend(?:ing|\s+card)?\b|(?:hasn['’]t|has\s+not|haven['’]t|have\s+not)\s+(?:been\s+)?(?:looked\s+at|watched|seen|described)(?:\s+yet)?|don['’]t\s+name\s+specific\s+shots|without\s+naming\s+(?:specific\s+)?shots|not\s+seen\b/i;

/**
 * The brief without SOCIA's own notes to itself. Noah, 2026-11-27: "Help me improve this prompt" on a clip that had
 * not been watched wrote "Make a 15 to 20 second reel from the one clip, which SOCIA hasn't looked at yet, so don't
 * name specific shots" and "The place, the ask and the website go in SOCIA's ending, so leave them off the on-screen
 * text" into his prompt: the model had copied its instructions into the brief. The instructions now forbid it; this
 * is the backstop. A sentence that only names SOCIA (the owner's own subject can be SOCIA) is left alone.
 */
export function stripMeta(prompt: string): string {
  const kept = prompt.replace(META_CLAUSE, "").split(/(?<=[.!?])\s+/).filter((sentence) => !META_SENTENCE.test(sentence));
  return kept.join(" ").replace(/\s+([.,!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
}

/** What the model returned, bounded; null when it gave no usable brief. */
export function sanitizeEnhanced(raw: unknown): { prompt: string; added: string[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { prompt?: unknown; added?: unknown };
  const prompt = stripMeta(clean(r.prompt, PROMPT_MAX));
  if (prompt.length < 10) return null;
  const added = (Array.isArray(r.added) ? r.added : []).map((a) => clean(a, 80)).filter(Boolean).slice(0, 5);
  return { prompt, added };
}

/** How long Make the video waits for the improver before cutting from the person's own words. */
export const AUTO_IMPROVE_TIMEOUT_MS = 8000;

/**
 * Whether Make the video improves the prompt first (Noah, 2026-11-11: "for
 * every prompt there has to be an AI enhancer"). Not for an empty or very short
 * prompt, not when the words in the field are already SOCIA's improved version,
 * and not after the person chose "Use my words" for this text.
 */
export function shouldAutoImprove(a: { prompt: string; improvedText?: string | null; ownWords?: string | null }): boolean {
  const p = a.prompt.trim();
  if (p.length < 3) return false;
  if (a.improvedText != null && a.improvedText.trim() === p) return false;
  if (a.ownWords != null && a.ownWords.trim() === p) return false;
  return true;
}
