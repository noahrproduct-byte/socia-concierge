// How Autopilot makes a video from its own plan (Noah's review of the first measured Salvos build, 2026-12-13: a
// process Reel with no one talking was cut as "talking to camera" and captioned with the lyrics of a radio in the
// kitchen; a clip carried "The Process" written on it from an earlier SOCIA edit; the steps ran out of order; no music;
// a generic ask over the ending). Pure.
import type { ClipCard } from "@/lib/studioClips/types";
import type { Edl, EdlText } from "@/lib/studioClips/types";
import type { CreativePlan } from "@/lib/studioClips/creativePlan";
import type { Beat, Opportunity } from "./types";

/**
 * A video with no talking beat is a montage: what is seen carries it, under music. Its clips' sound is never speech
 * meant for the viewer (a radio, a song, the kitchen), so it is never captioned and is kept low.
 */
export const isMontage = (o: { beats: Pick<Beat, "role">[] }): boolean => o.beats.length > 0 && !o.beats.some((b) => b.role === "talk");

/** Clip sound under a montage's music: the room is heard, never over the music. */
export const MONTAGE_CLIP_VOLUME = 0.2;
/** The music under a montage. The clips' sound is set per shot (montageCut), so the soundtrack leaves it as it is. */
export const MONTAGE_MUSIC_VOLUME = 0.85;

/**
 * Text put on the picture by an earlier edit, as the clip's card describes it, or null. Only words that mean an edit
 * (an overlay, a caption, a title or text "on screen"), never a sign, a menu, a label or a logo filmed in the room,
 * which are part of the place. The card is read as the analysis wrote it; nothing is guessed.
 */
export function burnedText(card: Pick<ClipCard, "subject" | "action" | "setting" | "tags" | "moments" | "quality"> | null | undefined): string | null {
  if (!card) return null;
  const texts = [card.subject, card.action, card.setting, ...card.tags, ...card.moments.map((m) => m.label), ...card.quality.notes].filter((t): t is string => typeof t === "string" && Boolean(t));
  for (const t of texts) {
    // Each clause on its own, so "a sign reads Salvos; no other text" is judged part by part.
    for (const part of t.split(/[;,.]|\bbut\b/i)) {
      if (NOT_EDIT.test(part)) continue;
      if (!STRONG.some((re) => re.test(part)) && !(WEAK.some((re) => re.test(part)) && !IN_ROOM.test(part))) continue;
      return t.trim().slice(0, 120);
    }
  }
  return null;
}
const OVERLAY = "(?:text|title|titles|caption|captions|words?|lettering|subtitles?|graphic|headline)";
/** Words that only mean an edit: they count even when the same phrase names a thing in the room. */
const STRONG = [
  new RegExp(`\\b(?:on[- ]?screen|burn(?:ed|t)[- ]?in|overlaid|superimposed|edited[- ]in)\\s+${OVERLAY}\\b`, "i"),
  new RegExp(`\\b${OVERLAY}\\s+(?:overlay|overlaid|on[- ]?screen|burn(?:ed|t)[- ]?in|superimposed)\\b`, "i"),
  new RegExp(`\\b(?:written|printed|typed|placed)\\s+(?:over|across|on(?:to)?)\\s+(?:the\\s+)?(?:frame|picture|image|video|footage)\\b`, "i"),
  /\b(?:text overlay|title card|title text|graphic title|lower third)\b/i,
];
/** Words that may also describe a thing filmed in the room (a menu's text across the top): only without one named. */
const WEAK = [
  new RegExp(`\\badded\\s+${OVERLAY}\\b`, "i"),
  new RegExp(`\\b${OVERLAY}\\s+(?:across|over|at)\\s+(?:the\\s+)?(?:top|bottom|middle|centre|center|frame|picture|image|video|shot|screen|footage)\\b`, "i"),
  new RegExp(`\\b(?:title|caption|subtitle)\\s+(?:reading|reads|saying|says)\\b`, "i"),
];
/** None at all, or a screen being filmed or recorded: never text an edit added. */
const NOT_EDIT = /\b(?:no|without|free of|not any|zero)\s+(?:\S+\s+){0,2}(?:text|titles?|captions?|subtitles?|overlays?|graphics?|words?|lettering)\b|\b(?:screen ?recording|screen ?capture|screenshot|dashboard|laptop|monitor|phone screen|app screen|computer screen|website|browser)\b/i;
/** A thing in the room that carries words of its own. */
const IN_ROOM = /\b(?:sign|signs|signage|menu|label|board|chalkboard|poster|packag\w*|box|logo|banner|storefront|shirt|apron|mug|cup|bag|receipt|neon)\b/i;

/** The goal words of the brand's call to action, from what the brand wrote as its goals, or null. Never invented. */
export function goalWords(goals: string | null | undefined): string | null {
  const g = (goals ?? "").replace(/\s+/g, " ").trim();
  return g ? g.slice(0, 160) : null;
}

/** Extra lines for the cut's guide: how this kind of video is edited and how it ends. Pure. */
export function makingLines(o: Pick<Opportunity, "kind" | "beats">, goals: string | null): string[] {
  const montage = isMontage(o);
  const lines = [
    montage ? "No one talks to the viewer in this video: edit it as a music-led montage. Never caption the clips' sound (a radio, a song, background talk); keep the clips' own sound low under the music." : "",
    o.kind === "process" ? "Open on a one to two second tease of the result (the strongest moment), then the steps in the real order they happen, and end on the full result the title promises." : "Open on the strongest moment of the footage.",
    goalWords(goals) ? `End with one short call to action, on its own and over no other text, that serves the business's goal: ${goalWords(goals)}. Never a generic ask like "comment your favorite".` : "End with one short call to action, on its own and over no other text.",
  ];
  return lines.filter(Boolean);
}

/**
 * Autopilot's beats as the creative plan the cut is checked against (lib/studioClips/creativePlan.ts, the request
 * check): each beat with its clip, in order. The clips are the library's; the cut maps each to its copy in the new
 * project by the footage's fingerprint (lib/studioClips/server.ts planCopies). Pure.
 */
export function autopilotPlan(o: Pick<Opportunity, "title" | "summary" | "hook" | "kind" | "beats">, goals: string | null, seconds: number): CreativePlan {
  const montage = isMontage(o);
  return {
    v: 1, source: "workspace",
    storyline: o.summary ?? undefined,
    brief: { title: o.title, objective: goalWords(goals) ?? "", audience: "", platform: "Reels", format: o.kind ?? "", seconds: Math.max(6, Math.min(90, Math.round(seconds))), direction: montage ? "Music-led montage, steps in real order" : "" },
    ...(o.hook ? { hook: { visual: o.hook, text: "", say: "" } } : {}),
    beats: o.beats.slice(0, 16).map((b) => ({ label: b.label || b.role, from: b.start, to: b.end, film: b.label || b.role, clipId: b.clipId })),
    ...(montage ? { captions: "None: no one talks to the viewer; the clips' sound is never captioned.", music: "A fitting track from the brand's playlist, the clips' sound low under it." } : {}),
  };
}

/**
 * A montage's cut, finished: no captions from the clips' sound, the clips' own sound low unless it is the sound of the
 * action, and no talking-to-camera voice tails. Pure: returns a new cut.
 */
export function montageCut(edl: Edl): Edl {
  return {
    ...edl,
    captions: null,
    captionsOff: true,
    segments: edl.segments.map((s) => {
      const { voiceTail: _v, ...rest } = s; void _v;
      return s.sound ? { ...rest, volume: typeof s.volume === "number" ? s.volume : 1 } : { ...rest, volume: Math.min(typeof s.volume === "number" ? s.volume : 1, MONTAGE_CLIP_VOLUME) };
    }),
  };
}

const MIN_LINE_SEC = 0.8;

/** The call to action on its own: any other line on screen ends where it starts. Pure: returns new lines. */
export function ctaAlone(text: EdlText[]): EdlText[] {
  const cta = text.filter((t) => t.role === "cta").sort((a, b) => a.at - b.at)[0];
  if (!cta) return text;
  return text.flatMap((t) => {
    if (t === cta || t.role === "cta" || t.end <= cta.at || t.at >= cta.end) return t.role === "cta" && t !== cta ? [] : [t];
    if (t.at >= cta.at) return [];
    // A line left too short to read once it stops at the ask is dropped (the cut stretches short lines back over it).
    return cta.at - t.at >= MIN_LINE_SEC ? [{ ...t, end: cta.at }] : [];
  });
}

/** Whether the cut's shots follow the plan's beats in order (each segment matched to the beat it falls in). Pure. */
export function inBeatOrder(segments: { clipId: string; in: number; out: number }[], beats: { clipId: string; start: number; end: number; role?: string }[]): boolean {
  let last = -1;
  for (const [n, s] of segments.entries()) {
    const i = beats.findIndex((b) => b.clipId === s.clipId && s.in < b.end && s.out > b.start);
    if (i < 0) continue;
    if (n === 0 && beats[i].role === "payoff") continue; // a short tease of the result may open the video
    if (i < last) return false;
    last = i;
  }
  return true;
}

type SegLike = Edl["segments"][number];
type BeatOnCopy = { clipId: string; start: number; end: number; role: Beat["role"] };

/** Which beat a shot plays: the beat on its clip that it overlaps most, or -1 (a shot the plan didn't ask for). */
function beatOf(s: Pick<SegLike, "clipId" | "in" | "out">, beats: BeatOnCopy[]): number {
  let best = -1, most = 0;
  beats.forEach((b, i) => {
    if (b.clipId !== s.clipId) return;
    const o = Math.min(s.out, b.end) - Math.max(s.in, b.start);
    if (o > most) { most = o; best = i; }
  });
  if (best < 0) best = beats.findIndex((b) => b.clipId === s.clipId);
  return best;
}

/** How long a tease of the result at the start runs. */
export const TEASE_SEC = 1.5;

/**
 * The shots in the plan's order: each shot sorted by the beat it plays, then by time in its clip; a shot from a clip
 * the plan doesn't use is dropped. The video always ends on the payoff when the plan has one: a payoff shot that
 * opened the cut moves to the end, unless another payoff shot ends it. A process video (`tease`) opens on a short
 * tease of the result taken from the payoff shot's last moments, when it doesn't already. Roles follow the new
 * order. Null when nothing changes or nothing would be left. Pure.
 */
export function orderByBeats(segments: SegLike[], beats: BeatOnCopy[], opts: { tease?: boolean } = {}): SegLike[] | null {
  if (!beats.length || !segments.length) return null;
  const isPayoff = (i: number) => beats[i]?.role === "payoff";
  const tagged = segments.map((s, n) => ({ s, n, i: beatOf(s, beats) }));
  const kept = tagged.filter((t) => t.i >= 0);
  if (!kept.length) return null;
  const payoffs = kept.filter((t) => isPayoff(t.i));
  // A payoff shot first stays a tease only when another payoff shot (not the same frames) ends the video.
  const first = kept[0];
  const tease = first.n === 0 && isPayoff(first.i) && payoffs.some((t) => t !== first && !(t.s.clipId === first.s.clipId && t.s.in < first.s.out && t.s.out > first.s.in)) ? first : null;
  // The payoff ends the video wherever the plan listed it: every other shot by beat, then the payoff shots.
  const rest = kept.filter((t) => t !== tease).sort((a, b) => Number(isPayoff(a.i)) - Number(isPayoff(b.i)) || a.i - b.i || a.s.in - b.s.in);
  let ordered = [...(tease ? [tease.s] : []), ...rest.map((t) => t.s)];
  // A process video opens on the result: a short piece of the payoff shot's last moments, the full shot still at the end.
  if (opts.tease && !tease && payoffs.length && kept.length > 1) {
    const end = rest.filter((t) => isPayoff(t.i)).at(-1)!.s;
    const len = Math.min(TEASE_SEC, end.out - end.in);
    if (len >= 0.8) ordered = [{ ...end, id: `${end.id}-tease`, in: end.out - len, out: end.out }, ...ordered];
  }
  if (ordered.length === segments.length && ordered.every((s, k) => s === segments[k])) return null;
  return ordered.map((s, k) => ({ ...s, role: k === 0 ? "opener" : k === ordered.length - 1 ? "ending" : "body", ...(k === 0 ? { transition: undefined } : {}) }));
}

/** A generic ask that serves no goal of the business. */
const GENERIC_ASK = /\bcomment (?:your|ur) (?:fav|favou?rite)|\bwhich (?:one|is) your fav|\bdrop a (?:comment|like)\b|\blike (?:and|&) (?:follow|share)\b/i;

export type FinishInput = {
  montage: boolean;
  /** the beats, with clip ids already mapped to this project's copies */
  beats: BeatOnCopy[];
  /** the playlist track chosen for a montage, with how it was chosen, or null when the playlist has none */
  track: { trackId: string; name: string; path: string; known: boolean } | null;
  /** the playlist has tracks, but none is known to suit this video */
  noFit?: boolean;
  /** the playlist or the chosen track couldn't be read or checked just now */
  musicUnread?: boolean;
  /** a process video: it opens on a short tease of the result */
  process?: boolean;
};

/**
 * Autopilot's cut, finished in code after the model made it: the shots in the plan's order, a montage without
 * captions and with the clips' sound low under music from the brand's playlist, and one call to action on its own
 * that isn't a generic ask. Notes say what was done or couldn't be. Pure.
 */
export function finishAutopilotCut(edl: Edl, f: FinishInput): { edl: Edl; notes: string[] } {
  const notes: string[] = [];
  let out: Edl = { ...edl };
  const ordered = orderByBeats(out.segments, f.beats, { tease: f.process });
  if (ordered) {
    out.segments = ordered;
    // Text put on a shot moves away from it when the shots move: only the opening line and the ask stay.
    out.text = out.text.filter((t) => t.role !== "mid");
    notes.push(f.process ? "The shots follow the steps in order, open on a short look at the result and end on it." : "The shots were put back in the plan's order.");
  }
  if (f.montage) {
    out = montageCut(out);
    if (f.track) {
      out.soundtrack = { trackId: f.track.trackId, name: f.track.name, path: f.track.path, musicVolume: MONTAGE_MUSIC_VOLUME, originalVolume: 1 };
      notes.push(f.track.known ? `Music: "${f.track.name}" from your playlist, with the clips' own sound low under it.` : `Music: "${f.track.name}" from your playlist. No track there is known to suit this mood, so change it in the editor if it doesn't fit.`);
    } else if (f.musicUnread && !out.soundtrack) {
      notes.push("No music yet: your playlist couldn't be read just now. Add a track in the editor.");
    } else if (f.noFit && !out.soundtrack) {
      notes.push("No music yet: the tracks in your playlist read as dark, dramatic or romantic, which doesn't suit this video. Add a brighter track in the editor.");
    } else if (!out.soundtrack) {
      notes.push("No music yet: your playlist has no tracks. Add one in the editor and it plays under the clips.");
    }
  }
  // One call to action: the end card's, or else one line on its own. A generic ask is never kept.
  out.text = out.text.filter((t) => !(t.role === "cta" && GENERIC_ASK.test(t.text)));
  if (out.endCard?.cta && GENERIC_ASK.test(out.endCard.cta)) out.endCard = { ...out.endCard, cta: "" };
  if (out.endCard?.cta) out.text = out.text.filter((t) => t.role !== "cta");
  out.text = ctaAlone(out.text);
  if (out.cta && GENERIC_ASK.test(out.cta)) out.cta = null;
  return { edl: out, notes };
}

