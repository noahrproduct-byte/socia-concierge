// Tell SOCIA's audio operations (Noah's brief 2026-12-12, sections 16 and 18): "add a whoosh to the transition at
// seven seconds", "a ticking sound while the stopwatch runs", "fade the music out at the end", "make the notification
// sound quieter", "remove the sound effect but keep everything else", "add a second song halfway through". Each turns
// into a targeted change of the cut's audio layers (audioMix.ts); nothing here re-cuts the video, re-reads footage or
// remakes a graphic. A sound is placed where its moment is: the line, graphic, cut, ending or stopwatch the person
// named, read from the cut itself. A sound SOCIA's library does not have is said so, never swapped. Pure.

import { z } from "zod";
import { addClip, addLayer, clipName, ensureLayer, removeClip, setClip, setMusicFades, setOriginal, moveClip, type AudioMix } from "./audioMix";
import { matchSfx, sfxList, sfxOf } from "./sfxLibrary";
import { END_CARD_SEC } from "./teach";
import type { Edl } from "./types";

export const anchorSchema = z.object({ kind: z.enum(["line", "graphic", "cut", "ending", "stopwatch", "start", "end"]), index: z.number().int().min(1).optional() });

export const audioOpSchemas = [
  /** A sound effect: what it is in the person's words, and when (an output time, or the moment it belongs to). */
  z.object({ op: z.literal("sfx_add"), sound: z.string().min(2).max(80), atSec: z.number().min(0).optional(), at: anchorSchema.optional(), untilSec: z.number().min(0).optional(), volume: z.number().min(0).max(2).optional(), why: z.string().max(60).optional() }),
  /** A sound effect already on the cut ("sound N"): its time, level (or quieter/louder) or another sound. */
  z.object({ op: z.literal("sfx_edit"), index: z.union([z.number().int().min(1), z.literal("all")]), atSec: z.number().min(0).optional(), at: anchorSchema.optional(), volume: z.number().min(0).max(2).optional(), change: z.enum(["quieter", "louder"]).optional(), sound: z.string().min(2).max(80).optional() }),
  z.object({ op: z.literal("sfx_remove"), index: z.union([z.number().int().min(1), z.literal("all")]) }),
  /** Another song from the person's playlist from `atSec` (to `endSec`), on a music layer of its own; it crossfades where it overlaps. */
  z.object({ op: z.literal("music_add"), track: z.string().max(80).optional(), atSec: z.number().min(0), endSec: z.number().min(0).optional() }),
  z.object({ op: z.literal("music_fade"), inSec: z.number().min(0).max(10).optional(), outSec: z.number().min(0).max(10).optional() }),
  /** The clips' own recorded sound over the whole cut: 0 mutes it, 1 as recorded, up to 2. */
  z.object({ op: z.literal("original_audio"), level: z.number().min(0).max(2) }),
  /** Background noise reduction on the clips' sound (done in the browser, on voices). */
  z.object({ op: z.literal("clean_sound"), on: z.boolean() }),
] as const;

export type AudioOp =
  | z.infer<(typeof audioOpSchemas)[0]> | z.infer<(typeof audioOpSchemas)[1]> | z.infer<(typeof audioOpSchemas)[2]>
  | z.infer<(typeof audioOpSchemas)[3]> | z.infer<(typeof audioOpSchemas)[4]> | z.infer<(typeof audioOpSchemas)[5]> | z.infer<(typeof audioOpSchemas)[6]>;

export const AUDIO_OPS = new Set(["sfx_add", "sfx_edit", "sfx_remove", "music_add", "music_fade", "original_audio", "clean_sound"]);
export const isAudioOp = (op: { op: string }): op is AudioOp => AUDIO_OPS.has(op.op);

/** The person's playlist, for "add a second song": id, name and stored path of each ready track. */
export type PlaylistTrack = { id: string; name: string; path: string };

export type AudioCtx = {
  /** output start and end of every cut, in order */
  cuts: { start: number; end: number }[];
  /** output start of every graphic, in the order describeCut numbers them */
  graphics: { start: number; end: number }[];
  cutSec: number;
  playlist?: PlaylistTrack[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** The sound effects on the cut, in play order, as describeCut numbers them ("sound 1"). */
export const sfxClips = (mix: AudioMix | undefined) => (mix?.clips ?? []).filter((c) => c.src.kind === "sfx").sort((a, b) => a.at - b.at);

/** The output time a named moment starts at, or null when the cut has no such moment. */
export function anchorTime(edl: Edl, a: z.infer<typeof anchorSchema>, ctx: AudioCtx): { t: number; end?: number; what: string } | null {
  const i = (a.index ?? 1) - 1;
  switch (a.kind) {
    case "start": return { t: 0, what: "at the start" };
    case "end": return { t: Math.max(0, ctx.cutSec - 0.5), what: "at the end" };
    case "line": { const l = edl.text[i]; return l ? { t: l.at, end: l.end, what: `when line ${i + 1} appears` } : null; }
    case "graphic": { const g = ctx.graphics[i]; return g ? { t: g.start, end: g.end, what: `when graphic ${i + 1} comes in` } : null; }
    case "cut": { const c = ctx.cuts[i]; return c && i > 0 ? { t: c.start, end: c.end, what: `on the join into cut ${i + 1}` } : c ? { t: c.start, end: c.end, what: "on the first cut" } : null; }
    case "ending": return edl.endCard && (edl.endCard.cta || edl.endCard.location) ? { t: Math.max(0, ctx.cutSec - END_CARD_SEC), what: "when the ending comes in" } : null;
    case "stopwatch": return edl.stopwatch ? { t: 0, end: ctx.cutSec, what: "while the stopwatch runs" } : null;
  }
}

export type AudioApply = { edl: Edl; done: string[]; skipped: string[] };

/** Apply one audio operation to the cut. The rest of the cut is left exactly as it was. */
export function applyAudioOp(edl: Edl, op: AudioOp, ctx: AudioCtx, sfxOrder: string[]): AudioApply {
  const done: string[] = [], skipped: string[] = [];
  let out = edl;
  const mix = edl.audioMix;
  const setMix = (m: AudioMix | undefined) => { out = { ...out, ...(m ? { audioMix: m } : {}) }; if (!m) { const { audioMix: _a, ...rest } = out; void _a; out = rest; } };
  const when = (o: { atSec?: number; at?: z.infer<typeof anchorSchema> }) => {
    if (o.at) { const a = anchorTime(out, o.at, ctx); if (a) return a; }
    if (o.atSec != null) return { t: clamp(o.atSec, 0, Math.max(0, ctx.cutSec - 0.05)), what: `at ${r1(o.atSec).toFixed(1)}s` };
    return null;
  };
  switch (op.op) {
    case "sfx_add": {
      const s = matchSfx(op.sound);
      if (!s) { skipped.push(`SOCIA's sound library has no "${op.sound.trim()}" sound yet (it has: ${sfxList()}), so none was added`); break; }
      const w = when(op);
      if (!w) { skipped.push(op.at ? `there is no ${op.at.kind}${op.at.index ? ` ${op.at.index}` : ""} on the cut to put the ${s.label.toLowerCase()} on` : `say when the ${s.label.toLowerCase()} should play`); break; }
      // A whoosh starts a little early so its loudest part lands on the moment.
      const at = Math.max(0, w.t - s.lead);
      const loop = s.id === "ticks";
      const until = op.untilSec != null ? op.untilSec : loop ? (w.end ?? ctx.cutSec) : undefined;
      const dur = until != null ? Math.max(0.2, until - at) : undefined;
      const { mix: m1, layer } = ensureLayer(mix, "sfx");
      if (!layer) { skipped.push("the cut has no room for another audio layer"); break; }
      const { mix: m2, clip } = addClip(m1, { layer: layer.id, src: { kind: "sfx", id: s.id }, at, dur, volume: op.volume ?? s.level, loop, label: (op.why ?? w.what).slice(0, 60), by: "socia", ...(loop ? { fadeOut: 0.3 } : {}) }, ctx.cutSec);
      if (!clip) { skipped.push("the cut already has as many sounds as it can hold"); break; }
      setMix(m2);
      done.push(`added a ${s.label.toLowerCase()} ${w.what}${loop ? ` (${r1(clip.dur).toFixed(1)}s)` : ""}`);
      break;
    }
    case "sfx_edit": {
      const list = sfxClips(mix);
      const ids = op.index === "all" ? list.map((c) => c.id) : sfxOrder[op.index - 1] ? [sfxOrder[op.index - 1]] : [];
      if (!ids.length || !mix) { skipped.push(op.index === "all" ? "there are no sound effects on the cut" : `there is no sound ${op.index} (the cut has ${list.length})`); break; }
      let m = mix;
      for (const id of ids) {
        const c = m.clips.find((x) => x.id === id);
        if (!c) continue;
        if (op.sound) { const s = matchSfx(op.sound); if (!s) { skipped.push(`SOCIA's sound library has no "${op.sound.trim()}" sound (it has: ${sfxList()})`); continue; } m = setClip(m, id, { src: { kind: "sfx", id: s.id }, ...(s.id === "ticks" ? { loop: true } : {}) }, ctx.cutSec); }
        const vol = op.volume ?? (op.change === "quieter" ? c.volume * 0.5 : op.change === "louder" ? c.volume * 1.6 : undefined);
        if (vol != null) m = setClip(m, id, { volume: vol }, ctx.cutSec);
        const w = op.at || op.atSec != null ? when(op) : null;
        if (w) { const cur = m.clips.find((x) => x.id === id)!; const lead = cur.src.kind === "sfx" ? sfxOf(cur.src.id).lead : 0; m = moveClip(m, id, Math.max(0, w.t - lead), ctx.cutSec); }
      }
      setMix(m);
      const n = ids.length === 1 && op.index !== "all" ? `sound ${op.index}` : "the sound effects";
      done.push([op.sound && `${n} is now a different sound`, (op.volume != null || op.change) && `${n} ${op.change ?? `at ${Math.round((op.volume ?? 1) * 100)}%`}`, (op.at || op.atSec != null) && `${n} moved`].filter(Boolean).join("; ") || `${n} unchanged`);
      break;
    }
    case "sfx_remove": {
      const list = sfxClips(mix);
      const ids = op.index === "all" ? list.map((c) => c.id) : sfxOrder[op.index - 1] ? [sfxOrder[op.index - 1]] : [];
      if (!ids.length || !mix) { skipped.push(op.index === "all" ? "there are no sound effects on the cut" : `there is no sound ${op.index} (the cut has ${list.length})`); break; }
      const names = ids.map((id) => mix.clips.find((c) => c.id === id)).filter(Boolean).map((c) => clipName(c!).toLowerCase());
      let m = mix; for (const id of ids) m = removeClip(m, id);
      setMix(m);
      done.push(op.index === "all" ? "removed the sound effects; everything else is as it was" : `removed sound ${op.index} (${names[0]}); everything else is as it was`);
      break;
    }
    case "music_add": {
      if (!ctx.playlist) { skipped.push("SOCIA couldn't read your playlist just now; try again in a moment"); break; }
      const list = ctx.playlist;
      const want = (op.track ?? "").trim().toLowerCase();
      const used = new Set([edl.soundtrack?.trackId, ...(mix?.clips ?? []).map((c) => (c.src.kind === "track" ? c.src.trackId : null))].filter(Boolean));
      const t = want ? list.find((x) => x.name.toLowerCase() === want) ?? list.find((x) => x.name.toLowerCase().includes(want)) : list.find((x) => !used.has(x.id));
      if (!t) { skipped.push(list.length ? (want ? `there is no "${op.track}" in your playlist` : "every sound in your playlist is already on this cut; add another in Sound") : "your playlist has no sounds yet; add one in Sound, then ask again"); break; }
      const at = clamp(op.atSec, 0, Math.max(0, ctx.cutSec - 1));
      const end = op.endSec != null ? clamp(op.endSec, at + 1, ctx.cutSec) : ctx.cutSec;
      // A music layer free at that time, else a new one, so it can sit over another song and crossfade with it.
      const free = (mix?.layers ?? []).filter((l) => l.kind === "music").find((l) => !(mix?.clips ?? []).some((c) => c.layer === l.id && c.at < end && c.at + c.dur > at));
      const made = free ? { mix: mix!, layer: free } : addLayer(mix, "music");
      if (!made.layer) { skipped.push("the cut has no room for another audio layer"); break; }
      const fade = Math.min(1.5, (end - at) / 3);
      const { mix: m3, clip } = addClip(made.mix, { layer: made.layer.id, src: { kind: "track", trackId: t.id, name: t.name, path: t.path }, at, dur: end - at, volume: edl.soundtrack?.musicVolume ?? 0.6, fadeIn: fade, fadeOut: fade, label: `song from ${r1(at).toFixed(1)}s`, by: "socia" }, ctx.cutSec);
      if (!clip) { skipped.push("the cut already has as many sounds as it can hold"); break; }
      setMix(m3);
      done.push(`"${t.name}" plays from ${r1(at).toFixed(1)}s${end < ctx.cutSec - 0.05 ? ` to ${r1(end).toFixed(1)}s` : ""}, fading in over ${fade.toFixed(1)}s`);
      if (edl.soundtrack) done.push(`the first song keeps playing under it; ask to fade it out at ${r1(at).toFixed(1)}s if you want only the new one`);
      break;
    }
    case "music_fade": {
      if (!edl.soundtrack && !(mix?.clips ?? []).some((c) => c.src.kind === "track")) { skipped.push("there is no music to fade"); break; }
      if (op.inSec == null && op.outSec == null) { skipped.push("say whether the music should fade in, out, or both"); break; }
      let m = edl.soundtrack ? setMusicFades(mix, { fadeIn: op.inSec, fadeOut: op.outSec }) : mix!;
      // Songs on layers that run to the end fade out with it too.
      if (op.outSec != null) for (const c of (m.clips ?? []).filter((x) => x.src.kind === "track" && x.at + x.dur >= ctx.cutSec - 0.1)) m = setClip(m, c.id, { fadeOut: op.outSec }, ctx.cutSec);
      if (op.inSec != null && !edl.soundtrack) for (const c of (m.clips ?? []).filter((x) => x.src.kind === "track" && x.at < 0.1)) m = setClip(m, c.id, { fadeIn: op.inSec }, ctx.cutSec);
      setMix(m);
      done.push([op.inSec != null && `music fades in over ${op.inSec.toFixed(1)}s`, op.outSec != null && `music fades out over the last ${op.outSec.toFixed(1)}s`].filter(Boolean).join(", "));
      break;
    }
    case "original_audio": {
      setMix(setOriginal(mix, op.level));
      done.push(op.level === 0 ? "the clips' own sound is muted; music and effects stay" : `the clips' own sound at ${Math.round(op.level * 100)}%`);
      break;
    }
    case "clean_sound": {
      out = { ...out, cleanSound: op.on };
      done.push(op.on ? "background noise reduced on the clips where someone talks" : "background noise reduction off");
      break;
    }
  }
  return { edl: out, done, skipped };
}

/** The audio part of the cut, described for the editor chat: the sound effects numbered in play order, the music layers, the clips' own level. */
export function describeAudio(edl: Edl): string[] {
  const mix = edl.audioMix;
  const sfx = sfxClips(mix).map((c, i) => `sound ${i + 1}: ${clipName(c).toLowerCase()} ${c.at.toFixed(1)}-${(c.at + c.dur).toFixed(1)}s at ${Math.round(c.volume * 100)}%${c.label ? ` (${c.label})` : ""}${c.muted ? ", muted" : ""}`);
  const songs = (mix?.clips ?? []).filter((c) => c.src.kind === "track").map((c) => `"${clipName(c)}" ${c.at.toFixed(1)}-${(c.at + c.dur).toFixed(1)}s at ${Math.round(c.volume * 100)}%`);
  return [
    sfx.length ? `Sound effects:\n${sfx.join("\n")}` : "No sound effects.",
    songs.length ? `More music on layers: ${songs.join("; ")}.` : "",
    mix?.original ? `Clips' own sound over the whole cut: ${Math.round(mix.original.volume * 100)}%.` : "",
    mix?.music && (mix.music.fadeIn != null || mix.music.fadeOut != null) ? `Music fades: in ${mix.music.fadeIn ?? 0.2}s, out ${mix.music.fadeOut ?? 0.8}s.` : "",
    `Noise reduction: ${edl.cleanSound ? "on" : "off"}. Sound library: ${sfxList()}.`,
  ].filter(Boolean);
}
