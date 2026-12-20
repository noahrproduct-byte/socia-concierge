// How SOCIA edits, taught by Noah's review of a hand cut (2026-11-06). The cut
// he approved: open on the one unbroken move, short hits of the repeated action
// through soft dissolves, a clean look at the finished thing, the logo, and the
// place and the ask in big type in the middle of the frame. The real sound of
// the action up front with steady music under it. These rules are the parts
// code can hold; the model's rules live in lib/studioClips/analysis.ts. Pure.
import { apart, type SegmentIntent } from "./director";
import { EDL_DEFAULTS, type ClipForEdl } from "./edl";
import { joinedTail, repeatsWords } from "./heardWords";
import { speechJump } from "./speech";
import { joinedPunches } from "./punch";
import { cutSpeaks } from "../music/taste";
import { linesAfterCut } from "./lineTiming";
import { timeline } from "./timeline";
import type { ClipCard, Edl, EdlSegment, EndCard } from "./types";

export const END_CARD_SEC = 1.7;
/** The last shot plays clean first, so the logo is seen before the frame softens. */
export const ENDING_MIN_SEC = END_CARD_SEC + 0.9;
/** Everything but the action's own sound sits this low: the action filter lifts a whole clip (lib/studioClips/cleanSound.ts). */
export const QUIET_ROOM_VOLUME = 0.08;

const LIMITS = { location: 40, cta: 24, site: 40 };
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").replace(/—/g, ",").trim().slice(0, n).trim() : "");

/** A website as people read it: "salvopizza.com", from whatever was typed in the brand settings. "" when it isn't one. */
export function siteName(url: string | null | undefined): string {
  const host = clip(url, 200).replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0].toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : "";
}

/** An ending card, bounded; null when it has nothing to say. Its look is kept when it is one there is; absent stays absent. */
export function cleanEndCard(v: unknown): EndCard | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const card: EndCard = { location: clip(o.location, LIMITS.location), cta: clip(o.cta, LIMITS.cta), site: clip(o.site, LIMITS.site), ...(o.look === "style" || o.look === "bold" ? { look: o.look } : {}) };
  return card.location || card.cta || card.site ? card : null;
}

/**
 * The size of one line of the ending card so it fits the frame: its own size, or smaller for longer words.
 * `perChar`: how wide a letter is in ems; Anton's capitals average under half their height wide (0.46 keeps a margin),
 * a heavy sans in mixed case about 0.62.
 */
export function endLineSize(text: string, base: number, frameWidth: number, perChar = 0.46): number {
  const fit = (frameWidth * 0.82) / Math.max(1, Array.from(text).length * perChar);
  return Math.round(Math.min(base * (frameWidth / 1080), fit));
}

/**
 * How many frames the editing model sees for one cut. Noah, 2026-12-11 (Dough to box): with 24 shared by four clips
 * it saw one frame every 6 seconds of a 35 s clip, wrote "No clip shows the lid closing" about a clip that shows it,
 * and missed the steady logo it should have ended on.
 */
export const EDIT_FRAME_BUDGET = 72;

/** Frames SOCIA shows the editing model: every clip gets at least one, the rest shared evenly, spread across each clip. */
export function editFrames<T extends { t: number }>(clips: { id: string; frames: T[] }[], budget = EDIT_FRAME_BUDGET): { clipId: string; frames: T[] }[] {
  const withFrames = clips.filter((c) => c.frames.length);
  const each = Math.max(1, Math.floor(budget / Math.max(1, withFrames.length)));
  return withFrames.map((c) => {
    if (c.frames.length <= each) return { clipId: c.id, frames: c.frames };
    const step = c.frames.length / each;
    return { clipId: c.id, frames: Array.from({ length: each }, (_, i) => c.frames[Math.floor(i * step + step / 2)]) };
  });
}

/**
 * Shots of the same clip closer than this in the footage are one shot. Noah,
 * 2026-11-10: a 25 s single take came back as nine pieces skipping 0.1 to 0.5 s
 * each, every skip under a dissolve: the picture jumped and doubled at every
 * join ("the cuts, the transitions aren't smooth at all").
 */
export const CONTINUOUS_GAP_SEC = 0.75;
/** Closer than this in one moving shot, a skip ahead reads as a glitch (cutCheck.ts CHECK.sameTakeGapSec). */
export const TAKE_GAP_SEC = 2.5;

/** Whether the clip changes shot (a sharp scene change) between two moments: then a short skip is a real cut. */
const sceneBetween = (c: ClipForEdl | undefined, a: number, b: number): boolean => Boolean(c?.sceneCuts?.some((t) => t > a - 0.05 && t < b + 0.05));

/** A skip inside one moving shot that reads as a glitch: same clip, a little ahead, no change of shot, nobody's speech edited there. */
export function jumpsInTake(prev: { clipId: string; out: number }, s: { clipId: string; in: number }, c: ClipForEdl | undefined): boolean {
  const gap = s.in - prev.out;
  return prev.clipId === s.clipId && gap >= CONTINUOUS_GAP_SEC && gap < TAKE_GAP_SEC && !sceneBetween(c, prev.out, s.in) && !speechJump(c?.words, prev.out, s.in);
}

/** What is heard of a shot: nothing, what happens in it up front, or its sound as it is. */
export const heardAs = (s: { volume?: number; sound?: boolean }): "off" | "action" | "normal" => (s.volume === 0 ? "off" : s.sound ? "action" : "normal");

/** A piece of a take with a sound of its own stays a shot of its own from this long: a word said before a pause is one. */
const HEARD_MIN_SEC = 0.5;
/** A pause taken out of a take comes back, up to this long, for a piece too short to stand alone. */
const PAUSE_BACK_SEC = 3;

const loudness = (s: { volume?: number }): number => s.volume ?? 1;
/** The short look at the result that opens a process video (lib/autopilot/montage.ts): shown again, whole, where it happens. */
export const isTease = (s: { id: string; tease?: true }): boolean => s.tease === true || s.id.endsWith("-tease");

/**
 * Two parts of one take at different levels, as a quiet one turned down beside one where someone speaks: the picture plays
 * straight through and each keeps its own level. Where they overlap the louder one has it. Null when that can't be done, or
 * when they sound the same.
 */
export function meetAtLevels<S extends { in: number; out: number; volume?: number; sound?: boolean; voiceTail?: number; transition?: Edl["segments"][number]["transition"]; intent?: SegmentIntent }>(prev: S, s: S): [S, S] | null {
  if (heardAs(prev) !== heardAs(s) || loudness(prev) === loudness(s) || prev.voiceTail || s.in <= prev.in || s.out <= prev.out) return null;
  const at = s.in >= prev.out || loudness(prev) < loudness(s) ? s.in : prev.out;
  if (at - prev.in < HEARD_MIN_SEC || s.out - at < HEARD_MIN_SEC) return null;
  const then = { ...s, in: at };
  if (!s.intent?.join) delete then.transition;
  return [{ ...prev, out: at }, then];
}
/** Joined into one shot all the same, it is as loud as the louder part: a line is never turned down by what it is joined to. */
export function atLouder<S extends { volume?: number }>(one: S, a: { volume?: number }, b: { volume?: number }): S {
  const { volume: _v, ...rest } = one; void _v;
  const loud = loudness(a) >= loudness(b) ? a.volume : b.volume;
  return (loud == null ? rest : { ...rest, volume: loud }) as S;
}
/** Neighbouring shots that are really one stretch of the same clip, joined back into one: no skip, no dissolve, no change of sound in the middle of it. */
export function joinContinuous<S extends { clipId: string; in: number; out: number; punches?: number[]; sound?: boolean; volume?: number; voiceTail?: number; transition?: Edl["segments"][number]["transition"]; role?: string; note?: string; intent?: SegmentIntent }>(segments: S[], keepApart?: (prev: S, s: S) => boolean, /** a shot chosen to play silent stays its own shot beside one that is heard (STUDIO_CRAFT) */ heardApart = false): S[] {
  const out: S[] = [], list = segments.slice();
  for (let i = 0; i < list.length; i++) {
    const s = list[i], prev = out[out.length - 1];
    const gap = prev ? s.in - prev.out : Infinity;
    // Same clip, and either a skip too small to read as a new shot or the footage running backwards.
    // A deliberate jump cut in someone's speech (a pause or a mistake taken out) stays apart.
    if (prev && prev.clipId === s.clipId && gap < CONTINUOUS_GAP_SEC && s.out > prev.in && !(gap > 0 && keepApart?.(prev, s))) {
      // A part of the take that is its own shot on purpose stays one (lib/studioClips/director.ts): a cut chosen there
      // keeps what it skips; a move or a speed of its own starts where the part before it ends, so nothing is skipped.
      const unlike = heardApart && heardAs(prev) !== heardAs(s);
      // Footage running backwards, with one of the two silent: the heard one stays whole, and the silent one shows only what
      // comes after it, or goes. With both heard it is one take shown twice, and plays once, from where it starts.
      if (unlike && s.in <= prev.in && heardAs(prev) === "off") {
        if (prev.out - s.out < HEARD_MIN_SEC) { out.pop(); i--; continue; }
        prev.in = s.out; out.push({ ...s }); continue;
      }
      if (unlike && s.in <= prev.in && heardAs(s) === "off") {
        if (s.out - prev.out >= HEARD_MIN_SEC) out.push({ ...s, in: prev.out });
        else if (s.role === "ending") prev.role = s.role;
        continue;
      }
      // What is left of it once the shot before it has played. Too short to stand alone, it still keeps its sound: the shot
      // before ends where it starts, or it goes with the next piece of the same take that sounds like it.
      // Where the two overlap, the one that is heard has it: a word is never lost under a silent part.
      if (unlike && heardAs(prev) === "off" && s.in < prev.out) {
        // With too little of the silent part left before it, the heard one takes its place.
        if (s.in - prev.in < HEARD_MIN_SEC) { out.pop(); i--; continue; }
        prev.out = s.in;
      }
      const rest = s.out - Math.max(prev.out, s.in), quiet = heardAs(s) === "off";
      if (unlike && s.in > prev.in && rest < HEARD_MIN_SEC) {
        // All of it plays, and is heard, in the part before it.
        if (heardAs(prev) !== "off" && s.out <= prev.out) continue;
        if (!quiet && s.out - s.in >= HEARD_MIN_SEC && s.in - prev.in >= HEARD_MIN_SEC) { prev.out = s.in; out.push({ ...s }); continue; }
        const next = list[i + 1];
        if (next && next.clipId === s.clipId && heardAs(next) === heardAs(s) && next.in >= s.out && next.in - s.out <= PAUSE_BACK_SEC) { list[i + 1] = { ...next, in: Math.max(prev.out, s.in) }; continue; }
        // A silent part with nothing left to see goes: joined, what was chosen not to be heard would be.
        if (quiet) continue;
        // A word or two said right after a silent part: it starts a moment sooner instead, so it is long enough and heard.
        let from = Math.round((s.out - HEARD_MIN_SEC) * 100) / 100;
        if (s.out - from < HEARD_MIN_SEC) from = Math.round((from - 0.01) * 100) / 100;
        if (heardAs(prev) === "off") {
          if (from - prev.in >= HEARD_MIN_SEC) { prev.out = from; out.push({ ...s, in: from }); continue; }
          // Both are slivers: the one that is heard takes the place of the silent one.
          list[i] = { ...s, in: Math.max(prev.in, from) }; out.pop(); i--; continue;
        }
      }
      const level = heardApart && !apart(prev, s) ? meetAtLevels(prev, s) : null;
      if (level) { out.splice(-1, 1, ...level); continue; }
      const why = apart(prev, s) ?? (unlike ? "move" : null);
      if (why && s.in > prev.in && rest >= (unlike ? HEARD_MIN_SEC : EDL_DEFAULTS.minSegmentSec)) {
        if (why === "move") prev.out = Math.max(prev.out, s.in);
        out.push({ ...s, in: Math.max(prev.out, s.in) });
        continue;
      }
      const sound = Boolean(prev.sound || (s.sound && !unlike));
      // Where the footage goes back to before the first part, the take plays from there, with all that is said in it.
      const merged = { ...(heardApart && !unlike ? atLouder(prev, prev, s) : prev), ...(heardApart ? { in: Math.min(prev.in, s.in) } : {}), out: Math.max(prev.out, s.out), role: s.role === "ending" ? "ending" : prev.role } as S;
      // Where it would have cut stays as a punch-in, so the take keeps its rhythm (lib/studioClips/punch.ts).
      const punches = joinedPunches(prev, s, prev.out);
      if (punches.length) merged.punches = punches; else delete merged.punches;
      // Two parts both chosen to be silent stay silent, whichever of them was for its action sound.
      if (sound) { merged.sound = true; if (!(heardApart && heardAs(prev) === "off" && heardAs(s) === "off")) delete merged.volume; }
      if (heardApart) { const tail = joinedTail(prev, s, merged.out); if (tail) merged.voiceTail = tail; else delete merged.voiceTail; }
      out[out.length - 1] = merged;
      continue;
    }
    // A copy where parts are kept apart: the caller compares what comes back with what it gave to see what changed.
    out.push(heardApart ? { ...s } : s);
  }
  return out;
}

/**
 * Shots put in another order (Autopilot): two that now sit side by side in one take, the same sound in both, play through as
 * one shot, or as two that meet where one is turned down. A jump cut in someone's speech, a join made for a reason, the short look at the result that opens a process video
 * and anything that would say a word twice stay as they are.
 */
export function joinReordered(segments: EdlSegment[], clips: Map<string, ClipForEdl>): EdlSegment[] {
  return segments.reduce<EdlSegment[]>((out, s, i) => {
    const prev = out.at(-1), c = clips.get(s.clipId);
    if (!prev || prev.clipId !== s.clipId || s.in <= prev.in || s.out <= prev.out || heardAs(prev) !== heardAs(s) || (out.length === 1 && isTease(prev))) return [...out, s];
    if (apart(prev, s) || s.intent?.join || !(s.in - prev.out < CONTINUOUS_GAP_SEC || jumpsInTake(prev, s, c)) || (s.in > prev.out && speechJump(c?.words, prev.out, s.in))) return [...out, s];
    const { voiceTail: _v, punches: _p, ...rest } = prev; void _v; void _p;
    const tail = joinedTail(prev, s, s.out), punches = joinedPunches(prev, s, prev.out);
    const level = meetAtLevels(prev, s);
    const one: EdlSegment = { ...atLouder(rest, prev, s), out: s.out, role: s.role === "ending" ? "ending" : prev.role, ...(tail ? { voiceTail: tail } : {}), ...(punches.length ? { punches } : {}) };
    const now = level ?? [one], before = [...out, ...segments.slice(i)], after = [...out.slice(0, -1), ...now, ...segments.slice(i + 1)];
    return repeatsWords(before, after, clips) ? [...out, s] : [...out.slice(0, -1), ...now];
  }, []);
}

type Brand = { location: string | null; website: string | null | undefined };

/**
 * What the model chose, held to what's true and what works on screen:
 *  - the card's site comes from the brand settings, never the model; a place is
 *    used only when the brand has one, so nothing is invented;
 *  - with a card, no line of on-screen text repeats the ask or runs into it;
 *  - the last shot is long enough for the logo and then the card;
 *  - the action's sound goes up front only when no one is talking.
 */
export function teachEdit(edl: Edl, brand: Brand, clips: { id: string; durationSec: number; words: { startMs: number }[] | null }[], raw: { location?: unknown; cta?: unknown } | null | undefined): Edl {
  const out: Edl = { ...edl, segments: joinContinuous(edl.segments.map((s) => ({ ...s })), undefined, Boolean(edl.read)) };
  // Pieces joined, and below a last shot that starts sooner, take the lines with them.
  out.text = linesAfterCut(edl, out).map((t) => ({ ...t }));
  out.segments.forEach((s, i) => { s.id = `s${i + 1}`; if (i === 0) delete s.transition; });
  const card = cleanEndCard({ location: brand.location ? raw?.location : "", cta: raw?.cta, site: siteName(brand.website) });
  // The place and the ask are what the card is for; a website alone isn't an ending.
  const shown = card && (card.location || card.cta) ? card : null;
  delete out.endCard;
  const last = out.segments[out.segments.length - 1];
  if (shown && last) {
    out.endCard = shown;
    const src = clips.find((c) => c.id === last.clipId);
    if (src && last.out - last.in < ENDING_MIN_SEC) {
      // Start the last shot earlier rather than run it past where it was chosen to end: that end was
      // picked before a hand or a tool crossed the subject (Noah, 2026-11-12, the wheel over the slices).
      const prev = out.segments[out.segments.length - 2];
      const floor = prev && prev.clipId === last.clipId ? prev.out : 0;
      const need = ENDING_MIN_SEC - (last.out - last.in);
      last.in = Math.round(Math.max(floor, last.in - need) * 100) / 100;
      if (last.out - last.in < ENDING_MIN_SEC) {
        const room = src.durationSec - last.in;
        last.out = Math.round(Math.min(src.durationSec, last.in + Math.min(room, ENDING_MIN_SEC)) * 100) / 100;
      }
    }
    out.text = linesAfterCut(edl, out).filter((t) => t.role !== "cta");
    const cardAt = timeline(out).durationSec - END_CARD_SEC;
    out.text = out.text.filter((t) => t.at < cardAt - 0.5).map((t) => ({ ...t, end: Math.min(t.end, Math.round(cardAt * 100) / 100) }));
  }
  const speaks = cutSpeaks(out.segments, Object.fromEntries(clips.map((c) => [c.id, c.words])));
  if (speaks || !out.segments.some((s) => s.sound)) {
    delete out.actionSound;
    // Where the kind of video was read, the sound was decided shot by shot: the thud of a fall stays in a cut where somebody also talks.
    if (!(speaks && edl.read)) out.segments.forEach((s) => { delete s.sound; });
  } else {
    out.actionSound = true;
    out.segments.forEach((s) => { if (!s.sound && !(edl.read && s.volume === 0)) s.volume = QUIET_ROOM_VOLUME; });
  }
  return out;
}

/** Card detail: 2 = moments picked from dense frames. A card older than this isn't reused for new uploads. */
export const CARD_DETAIL = 2;
export const cardIsCurrent = (c: Pick<ClipCard, "detail"> | null | undefined): boolean => (c?.detail ?? 1) >= CARD_DETAIL;
