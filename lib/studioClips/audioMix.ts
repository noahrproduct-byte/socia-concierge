// The cut's audio layers (Noah's brief 2026-12-12, sections 13 to 18): sound as its own editable part of the
// timeline, under the video and the text. The clips' own sound, the soundtrack (edl.soundtrack) and the voiceover
// (edl.voiceover) keep their own fields, so every stored cut plays exactly as before. On top of them, any number of
// audio layers, each holding sound clips placed one after another or overlapping: more music from the person's
// playlist, and sound effects from SOCIA's own library (sfxLibrary.ts).
//
// The person's hand edits in the timeline and Tell SOCIA's audio requests (instruct.ts) both change this one structure
// through the operations below, so an audio change never rebuilds the story, re-reads the footage or remakes a
// graphic. The preview and the export play it through the same composition (ClipComposition AudioLayers), so what
// is heard in the editor is what is exported. Pure, client-safe, unit-tested (audioMix.test.ts).

import { isSfxId, sfxOf, SFX_MAX_SEC, type SfxId } from "./sfxLibrary";

export const AUDIO_LAYER_KINDS = ["music", "sfx", "voice", "ambient"] as const;
export type AudioLayerKind = (typeof AUDIO_LAYER_KINDS)[number];
const isLayerKind = (v: unknown): v is AudioLayerKind => AUDIO_LAYER_KINDS.includes(v as AudioLayerKind);

/** Where a sound clip's audio comes from: a library sound, or a track from the person's own playlist (an imported file). */
export type AudioSource = { kind: "sfx"; id: SfxId } | { kind: "track"; trackId: string; name: string; path: string };

/** A volume point inside a clip: `t` seconds from the clip's start, `v` the level there (0 to 2). */
export type AudioKey = { t: number; v: number };

export type AudioClip = {
  id: string;
  /** the layer it sits on */
  layer: string;
  src: AudioSource;
  /** when it starts on the cut, output seconds */
  at: number;
  /** where in the source it starts, seconds (trimmed start) */
  from: number;
  /** how long it plays on the cut, output seconds */
  dur: number;
  /** 0 mutes, 1 as the file is, 2 twice as loud */
  volume: number;
  fadeIn?: number;
  fadeOut?: number;
  /** the source repeats to fill the clip */
  loop?: true;
  /** playback speed, 0.5 to 2 */
  rate?: number;
  muted?: true;
  /** volume points (keyframes), in clip time */
  keys?: AudioKey[];
  /** what it is for, in a few words ("when the price appears"): shown on the timeline */
  label?: string;
  /** SOCIA placed it; absent = the person did */
  by?: "socia";
};

export type AudioLayer = {
  id: string;
  name: string;
  kind: AudioLayerKind;
  muted?: true;
  solo?: true;
  /** the whole layer's level, 0 to 2; absent = 1 */
  volume?: number;
  /** music on this layer dips while someone speaks */
  duck?: true;
};

export type AudioMix = {
  layers: AudioLayer[];
  clips: AudioClip[];
  /** The clips' own recorded sound over the whole cut, on top of each cut's own volume: 0 mutes it. Absent = 1. */
  original?: { volume: number };
  /** Fades on the soundtrack (edl.soundtrack), seconds. Absent = the soundtrack's own 0.2 s in and 0.8 s out. */
  music?: { fadeIn?: number; fadeOut?: number };
};

export const MAX_LAYERS = 8;
export const MAX_AUDIO_CLIPS = 60;
export const MAX_KEYS = 16;
export const MAX_FADE_SEC = 10;
const MIN_DUR = 0.05;

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/—/g, ",").replace(/\s+/g, " ").trim().slice(0, max) : "");
const idOk = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v);

/** The longest a source can play from `from` (a library sound's length; a track up to the playlist's limit). */
export function sourceSec(src: AudioSource): number {
  return src.kind === "sfx" ? sfxOf(src.id).dur : SFX_MAX_SEC;
}

let seq = 0;
/** A short id for a new layer or clip. */
export const newAudioId = (prefix: "a" | "L"): string => `${prefix}${Date.now().toString(36)}${(seq++ % 1296).toString(36)}`;

export const LAYER_NAMES: Record<AudioLayerKind, string> = { music: "Music", sfx: "Sound effects", voice: "Voice", ambient: "Ambience" };

// ------------------------------------------------------------- sanitize ----

/**
 * A mix from anywhere (the browser, the model's operations, stored JSON), bounded. A playlist track is kept only when
 * `ownsTrack` says it is one of the person's (the server checks; the browser passes what it already has). Clips on a
 * layer that is not there, sources that are not real and nonsense numbers are dropped. Undefined when nothing is left.
 */
export function sanitizeAudioMix(v: unknown, ownsTrack: (trackId: string, path: string) => boolean, cutSec = Infinity): AudioMix | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const layers: AudioLayer[] = [];
  for (const raw of Array.isArray(o.layers) ? o.layers.slice(0, MAX_LAYERS) : []) {
    if (!raw || typeof raw !== "object") continue;
    const l = raw as Record<string, unknown>;
    if (!idOk(l.id) || !isLayerKind(l.kind) || layers.some((x) => x.id === l.id)) continue;
    const vol = num(l.volume);
    layers.push({ id: l.id, name: text(l.name, 40) || LAYER_NAMES[l.kind], kind: l.kind, ...(l.muted === true ? { muted: true as const } : {}), ...(l.solo === true ? { solo: true as const } : {}), ...(vol != null && vol !== 1 ? { volume: r2(clamp(vol, 0, 2)) } : {}), ...(l.duck === true && l.kind === "music" ? { duck: true as const } : {}) });
  }
  const layerIds = new Set(layers.map((l) => l.id));
  const clips: AudioClip[] = [];
  for (const raw of Array.isArray(o.clips) ? o.clips.slice(0, MAX_AUDIO_CLIPS) : []) {
    const c = sanitizeClip(raw, layerIds, ownsTrack, cutSec);
    if (c && !clips.some((x) => x.id === c.id)) clips.push(c);
  }
  const ov = num((o.original as { volume?: unknown } | undefined)?.volume);
  const original = ov != null && ov !== 1 ? { volume: r2(clamp(ov, 0, 2)) } : undefined;
  const mf = o.music as { fadeIn?: unknown; fadeOut?: unknown } | undefined;
  const fi = num(mf?.fadeIn), fo = num(mf?.fadeOut);
  const music = fi != null || fo != null ? { ...(fi != null ? { fadeIn: r2(clamp(fi, 0, MAX_FADE_SEC)) } : {}), ...(fo != null ? { fadeOut: r2(clamp(fo, 0, MAX_FADE_SEC)) } : {}) } : undefined;
  if (!layers.length && !original && !music) return undefined;
  return { layers, clips: clips.sort((a, b) => a.at - b.at), ...(original ? { original } : {}), ...(music ? { music } : {}) };
}

function sanitizeClip(raw: unknown, layers: Set<string>, ownsTrack: (trackId: string, path: string) => boolean, cutSec: number): AudioClip | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (!idOk(c.id) || typeof c.layer !== "string" || !layers.has(c.layer)) return null;
  const s = c.src as Record<string, unknown> | undefined;
  let src: AudioSource | null = null;
  if (s?.kind === "sfx" && isSfxId(s.id)) src = { kind: "sfx", id: s.id };
  else if (s?.kind === "track" && typeof s.trackId === "string" && typeof s.path === "string" && s.trackId.length <= 80 && s.path.length <= 400 && ownsTrack(s.trackId, s.path)) src = { kind: "track", trackId: s.trackId, name: text(s.name, 80) || "Sound", path: s.path };
  if (!src) return null;
  const at = num(c.at), from = num(c.from) ?? 0, dur = num(c.dur), volume = num(c.volume) ?? 1;
  if (at == null || dur == null || at < 0 || (Number.isFinite(cutSec) && at >= cutSec)) return null;
  const rate = num(c.rate);
  const r = rate != null && rate !== 1 ? r2(clamp(rate, 0.5, 2)) : undefined;
  const loop = c.loop === true;
  const srcLeft = Math.max(0, sourceSec(src) - Math.max(0, from));
  const maxDur = loop ? SFX_MAX_SEC : srcLeft / (r ?? 1);
  const d = r2(clamp(dur, MIN_DUR, Math.max(MIN_DUR, Math.min(maxDur, Number.isFinite(cutSec) ? cutSec - at : SFX_MAX_SEC))));
  const fadeIn = num(c.fadeIn), fadeOut = num(c.fadeOut);
  const keys = Array.isArray(c.keys) ? c.keys.slice(0, MAX_KEYS).map((k) => ({ t: num((k as AudioKey)?.t), v: num((k as AudioKey)?.v) })).filter((k): k is AudioKey => k.t != null && k.v != null && k.t >= 0 && k.t <= d).map((k) => ({ t: r2(k.t), v: r2(clamp(k.v, 0, 2)) })).sort((a, b) => a.t - b.t) : [];
  const label = text(c.label, 60);
  return {
    id: c.id, layer: c.layer, src, at: r2(at), from: r2(clamp(from, 0, Math.max(0, sourceSec(src) - MIN_DUR))), dur: d, volume: r2(clamp(volume, 0, 2)),
    ...(fadeIn != null && fadeIn > 0 ? { fadeIn: r2(Math.min(fadeIn, MAX_FADE_SEC, d)) } : {}),
    ...(fadeOut != null && fadeOut > 0 ? { fadeOut: r2(Math.min(fadeOut, MAX_FADE_SEC, d)) } : {}),
    ...(loop ? { loop: true as const } : {}), ...(r ? { rate: r } : {}), ...(c.muted === true ? { muted: true as const } : {}),
    ...(keys.length ? { keys } : {}), ...(label ? { label } : {}), ...(c.by === "socia" ? { by: "socia" as const } : {}),
  };
}

// ------------------------------------------------------------ operations ----
// Every operation takes a mix (or none) and gives a new one; nothing is changed in place. Each is one undo step in the editor.

export const emptyMix = (): AudioMix => ({ layers: [], clips: [] });

/** The first layer of this kind, made when there is none (and room for it). */
export function ensureLayer(mix: AudioMix | undefined, kind: AudioLayerKind): { mix: AudioMix; layer: AudioLayer | null } {
  const m = mix ?? emptyMix();
  const found = m.layers.find((l) => l.kind === kind);
  if (found) return { mix: m, layer: found };
  return addLayer(m, kind);
}

export function addLayer(mix: AudioMix | undefined, kind: AudioLayerKind): { mix: AudioMix; layer: AudioLayer | null } {
  const m = mix ?? emptyMix();
  if (m.layers.length >= MAX_LAYERS) return { mix: m, layer: null };
  const same = m.layers.filter((l) => l.kind === kind).length;
  const layer: AudioLayer = { id: newAudioId("L"), name: same ? `${LAYER_NAMES[kind]} ${same + 1}` : LAYER_NAMES[kind], kind };
  return { mix: { ...m, layers: [...m.layers, layer] }, layer };
}

export function removeLayer(mix: AudioMix, layerId: string): AudioMix {
  return { ...mix, layers: mix.layers.filter((l) => l.id !== layerId), clips: mix.clips.filter((c) => c.layer !== layerId) };
}

export function setLayer(mix: AudioMix, layerId: string, patch: Partial<{ muted: boolean; solo: boolean; volume: number; duck: boolean; name: string }>): AudioMix {
  return { ...mix, layers: mix.layers.map((l) => {
    if (l.id !== layerId) return l;
    const n: AudioLayer = { ...l };
    if (patch.name != null) n.name = text(patch.name, 40) || n.name;
    if (patch.muted != null) { if (patch.muted) n.muted = true; else delete n.muted; }
    if (patch.solo != null) { if (patch.solo) n.solo = true; else delete n.solo; }
    if (patch.duck != null && l.kind === "music") { if (patch.duck) n.duck = true; else delete n.duck; }
    if (patch.volume != null) { const v = r2(clamp(patch.volume, 0, 2)); if (v === 1) delete n.volume; else n.volume = v; }
    return n;
  }) };
}

/** A new clip on a layer. Its length is the source's (a library sound), or `dur`, never past the cut's end. */
export function addClip(mix: AudioMix | undefined, c: { layer: string; src: AudioSource; at: number; dur?: number; from?: number; volume?: number; loop?: boolean; label?: string; by?: "socia"; fadeIn?: number; fadeOut?: number }, cutSec: number): { mix: AudioMix; clip: AudioClip | null } {
  const m = mix ?? emptyMix();
  if (m.clips.length >= MAX_AUDIO_CLIPS || !m.layers.some((l) => l.id === c.layer)) return { mix: m, clip: null };
  const at = r2(clamp(c.at, 0, Math.max(0, cutSec - MIN_DUR)));
  const from = Math.max(0, c.from ?? 0);
  const natural = Math.max(MIN_DUR, sourceSec(c.src) - from);
  const dur = r2(clamp(c.dur ?? natural, MIN_DUR, Math.min(c.loop ? SFX_MAX_SEC : natural, Math.max(MIN_DUR, cutSec - at))));
  const clip: AudioClip = {
    id: newAudioId("a"), layer: c.layer, src: c.src, at, from: r2(from), dur, volume: r2(clamp(c.volume ?? 1, 0, 2)),
    ...(c.loop ? { loop: true as const } : {}), ...(c.label ? { label: text(c.label, 60) } : {}), ...(c.by ? { by: c.by } : {}),
    ...(c.fadeIn ? { fadeIn: r2(Math.min(c.fadeIn, dur)) } : {}), ...(c.fadeOut ? { fadeOut: r2(Math.min(c.fadeOut, dur)) } : {}),
  };
  return { mix: { ...m, clips: [...m.clips, clip].sort((a, b) => a.at - b.at) }, clip };
}

export function removeClip(mix: AudioMix, clipId: string): AudioMix {
  return { ...mix, clips: mix.clips.filter((c) => c.id !== clipId) };
}

/** Move a clip in time and/or to another layer; it keeps its length and stays inside the cut. */
export function moveClip(mix: AudioMix, clipId: string, at: number, cutSec: number, layer?: string): AudioMix {
  const target = layer && mix.layers.some((l) => l.id === layer) ? layer : undefined;
  return { ...mix, clips: mix.clips.map((c) => (c.id === clipId ? { ...c, at: r2(clamp(at, 0, Math.max(0, cutSec - Math.min(c.dur, cutSec)))), ...(target ? { layer: target } : {}) } : c)).sort((a, b) => a.at - b.at) };
}

/**
 * Trim a clip's start or end, in output seconds on the cut. Trimming the start moves where in the source it starts too,
 * so the sound under the playhead stays where it was (like trimming a clip in any editor).
 */
export function trimClip(mix: AudioMix, clipId: string, edge: "start" | "end", t: number, cutSec: number): AudioMix {
  return { ...mix, clips: mix.clips.map((c) => {
    if (c.id !== clipId) return c;
    const rate = c.rate ?? 1;
    const end = c.at + c.dur;
    if (edge === "end") {
      const maxEnd = Math.min(cutSec, c.loop ? c.at + SFX_MAX_SEC : c.at + (sourceSec(c.src) - c.from) / rate);
      const nEnd = clamp(t, c.at + MIN_DUR, maxEnd);
      return fitFades({ ...c, dur: r2(nEnd - c.at) });
    }
    const minAt = c.loop ? Math.max(0, end - SFX_MAX_SEC) : Math.max(0, c.at - c.from / rate);
    const nAt = clamp(t, minAt, end - MIN_DUR);
    const from = c.loop ? c.from : Math.max(0, c.from + (nAt - c.at) * rate);
    return fitFades({ ...c, at: r2(nAt), from: r2(from), dur: r2(end - nAt), ...(c.keys ? { keys: c.keys.map((k) => ({ ...k, t: r2(k.t - (nAt - c.at)) })).filter((k) => k.t >= 0 && k.t <= end - nAt) } : {}) });
  }).sort((a, b) => a.at - b.at) };
}

const fitFades = (c: AudioClip): AudioClip => {
  const n = { ...c };
  if (n.fadeIn != null) n.fadeIn = r2(Math.min(n.fadeIn, n.dur));
  if (n.fadeOut != null) n.fadeOut = r2(Math.min(n.fadeOut, n.dur));
  if (n.keys) { n.keys = n.keys.filter((k) => k.t <= n.dur); if (!n.keys.length) delete n.keys; }
  return n;
};

/** Split a clip at an output time into two clips that play exactly as the one did. */
export function splitClip(mix: AudioMix, clipId: string, t: number): AudioMix {
  const c = mix.clips.find((x) => x.id === clipId);
  if (!c || t <= c.at + MIN_DUR || t >= c.at + c.dur - MIN_DUR || mix.clips.length >= MAX_AUDIO_CLIPS) return mix;
  const cut = r2(t - c.at);
  const rate = c.rate ?? 1;
  const { fadeOut: _fo, ...firstRest } = c; void _fo;
  const first: AudioClip = { ...firstRest, dur: cut, ...(c.keys ? { keys: c.keys.filter((k) => k.t <= cut) } : {}) };
  const { fadeIn: _fi, ...secondRest } = c; void _fi;
  const second: AudioClip = { ...secondRest, id: newAudioId("a"), at: r2(t), from: c.loop ? c.from : r2(c.from + cut * rate), dur: r2(c.dur - cut), ...(c.keys ? { keys: c.keys.filter((k) => k.t >= cut).map((k) => ({ ...k, t: r2(k.t - cut) })) } : {}) };
  const tidy = (x: AudioClip) => (x.keys && !x.keys.length ? (({ keys: _k, ...rest }) => (void _k, rest))(x) : x);
  return { ...mix, clips: mix.clips.flatMap((x) => (x.id === clipId ? [tidy(first), tidy(second)] : [x])).sort((a, b) => a.at - b.at) };
}

/** A copy of a clip right after it on the same layer (or at `at`). */
export function duplicateClip(mix: AudioMix, clipId: string, cutSec: number, at?: number): AudioMix {
  const c = mix.clips.find((x) => x.id === clipId);
  if (!c || mix.clips.length >= MAX_AUDIO_CLIPS) return mix;
  const start = r2(clamp(at ?? c.at + c.dur, 0, Math.max(0, cutSec - MIN_DUR)));
  const copy: AudioClip = fitFades({ ...c, id: newAudioId("a"), at: start, dur: r2(Math.min(c.dur, cutSec - start)) });
  delete copy.by;
  return { ...mix, clips: [...mix.clips, copy].sort((a, b) => a.at - b.at) };
}

export type ClipPatch = Partial<{ volume: number; muted: boolean; fadeIn: number; fadeOut: number; loop: boolean; rate: number; keys: AudioKey[]; label: string; src: AudioSource }>;

/** Change a clip's level, fades, loop, speed, volume points or sound. A new sound keeps the clip's place. */
export function setClip(mix: AudioMix, clipId: string, p: ClipPatch, cutSec: number): AudioMix {
  return { ...mix, clips: mix.clips.map((c) => {
    if (c.id !== clipId) return c;
    const n: AudioClip = { ...c };
    if (p.volume != null) n.volume = r2(clamp(p.volume, 0, 2));
    if (p.muted != null) { if (p.muted) n.muted = true; else delete n.muted; }
    if (p.loop != null) { if (p.loop) n.loop = true; else delete n.loop; }
    if (p.rate != null) { const r = r2(clamp(p.rate, 0.5, 2)); if (r === 1) delete n.rate; else n.rate = r; }
    if (p.src) { n.src = p.src; n.from = 0; if (!n.loop) n.dur = r2(Math.min(n.dur > sourceSec(p.src) ? sourceSec(p.src) : n.dur, cutSec - n.at)); }
    if (!n.loop) n.dur = r2(Math.max(MIN_DUR, Math.min(n.dur, (sourceSec(n.src) - n.from) / (n.rate ?? 1), cutSec - n.at)));
    if (p.fadeIn != null) { if (p.fadeIn > 0) n.fadeIn = r2(Math.min(p.fadeIn, MAX_FADE_SEC)); else delete n.fadeIn; }
    if (p.fadeOut != null) { if (p.fadeOut > 0) n.fadeOut = r2(Math.min(p.fadeOut, MAX_FADE_SEC)); else delete n.fadeOut; }
    if (p.keys) { const k = p.keys.slice(0, MAX_KEYS).map((x) => ({ t: r2(clamp(x.t, 0, n.dur)), v: r2(clamp(x.v, 0, 2)) })).sort((a, b) => a.t - b.t); if (k.length) n.keys = k; else delete n.keys; }
    if (p.label != null) { const l = text(p.label, 60); if (l) n.label = l; else delete n.label; }
    return fitFades(n);
  }) };
}

export function setOriginal(mix: AudioMix | undefined, volume: number): AudioMix {
  const m = mix ?? emptyMix();
  const v = r2(clamp(volume, 0, 2));
  const { original: _o, ...rest } = m; void _o;
  return v === 1 ? rest : { ...rest, original: { volume: v } };
}

export function setMusicFades(mix: AudioMix | undefined, f: { fadeIn?: number; fadeOut?: number }): AudioMix {
  const m = mix ?? emptyMix();
  const music = { ...(m.music ?? {}) };
  if (f.fadeIn != null) music.fadeIn = r2(clamp(f.fadeIn, 0, MAX_FADE_SEC));
  if (f.fadeOut != null) music.fadeOut = r2(clamp(f.fadeOut, 0, MAX_FADE_SEC));
  return { ...m, music };
}

/** A mix with nothing in it is no mix (the cut stays as stored before layers existed). */
export function tidyMix(mix: AudioMix | undefined): AudioMix | undefined {
  if (!mix) return undefined;
  const layers = mix.layers.filter((l) => mix.clips.some((c) => c.layer === l.id) || l.kind !== "sfx" || mix.layers.length === 1);
  if (!layers.length && !mix.original && !mix.music) return undefined;
  return { ...mix, layers };
}

// --------------------------------------------------------------- playback ----

/** The clips' own sound level over the whole cut (audioMix.original), 1 when not set. */
export const originalLevel = (mix: AudioMix | undefined): number => mix?.original?.volume ?? 1;

/** Whether any layer is soloed: then only soloed layers play. */
export const anySolo = (mix: AudioMix | undefined): boolean => Boolean(mix?.layers.some((l) => l.solo));

/** Whether a layer is heard (not muted, and soloed when any layer is). */
export function layerHeard(mix: AudioMix, layer: AudioLayer): boolean {
  if (layer.muted) return false;
  return anySolo(mix) ? Boolean(layer.solo) : true;
}

/**
 * The fades a clip plays with: its own, and where it overlaps the clip before or after it on the same layer, at
 * least the length of the overlap, so two songs on one layer crossfade instead of playing on top of each other.
 */
export function effectiveFades(mix: AudioMix, c: AudioClip): { fadeIn: number; fadeOut: number } {
  const same = mix.clips.filter((x) => x.layer === c.layer && x.id !== c.id);
  let fadeIn = c.fadeIn ?? 0, fadeOut = c.fadeOut ?? 0;
  for (const o of same) {
    const oEnd = o.at + o.dur, cEnd = c.at + c.dur;
    if (o.at < c.at && oEnd > c.at) fadeIn = Math.max(fadeIn, Math.min(oEnd, cEnd) - c.at);
    if (o.at > c.at && o.at < cEnd) fadeOut = Math.max(fadeOut, cEnd - o.at);
  }
  return { fadeIn: Math.min(fadeIn, c.dur), fadeOut: Math.min(fadeOut, c.dur) };
}

/** A clip's volume-point level at `t` seconds into it (straight lines between points; flat before the first and after the last). */
export function keyLevel(keys: AudioKey[] | undefined, t: number): number {
  if (!keys?.length) return 1;
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
  }
  return keys[keys.length - 1].v;
}

/** One clip's level at `t` seconds into it: its volume, the layer's, the fades and the volume points. 0 when muted or not heard. */
export function clipGainAt(mix: AudioMix, c: AudioClip, t: number): number {
  const layer = mix.layers.find((l) => l.id === c.layer);
  if (!layer || c.muted || !layerHeard(mix, layer)) return 0;
  const { fadeIn, fadeOut } = effectiveFades(mix, c);
  const fin = fadeIn > 0 ? clamp(t / fadeIn, 0, 1) : 1;
  const fout = fadeOut > 0 ? clamp((c.dur - t) / fadeOut, 0, 1) : 1;
  return c.volume * (layer.volume ?? 1) * keyLevel(c.keys, t) * Math.min(fin, fout);
}

/**
 * Headroom: when the layers that are playing at `t` add up to more than a full mix (music, voice and effects all
 * loud at once), they are scaled down together so the export never clips. 1 for any ordinary mix.
 */
export const MIX_CEILING = 1.6;
export function headroomAt(mix: AudioMix | undefined, t: number, base = 0): number {
  if (!mix?.clips.length) return 1;
  let sum = base;
  for (const c of mix.clips) if (t >= c.at && t < c.at + c.dur) sum += clipGainAt(mix, c, t - c.at);
  return sum > MIX_CEILING ? MIX_CEILING / sum : 1;
}

/** The clips that play on the cut: heard, and starting before its end. */
export function playingClips(mix: AudioMix | undefined, cutSec: number): AudioClip[] {
  if (!mix) return [];
  return mix.clips.filter((c) => c.at < cutSec && !c.muted && (() => { const l = mix.layers.find((x) => x.id === c.layer); return l ? layerHeard(mix, l) : false; })());
}

/** Every playlist track the mix plays (for signing links and checking ownership). */
export const mixTrackIds = (mix: AudioMix | undefined): { trackId: string; path: string }[] =>
  Array.from(new Map((mix?.clips ?? []).flatMap((c) => (c.src.kind === "track" ? [[c.src.trackId, { trackId: c.src.trackId, path: c.src.path }] as const] : []))).values());

/** The clip's sound in words, for the timeline and the editor chat. */
export const clipName = (c: AudioClip): string => (c.src.kind === "sfx" ? sfxOf(c.src.id).label : c.src.name);

/**
 * The mix a new cut of the same footage keeps (Make it again): the layers, the music on them (cut to the new length),
 * the clips' own sound level and the soundtrack's fades. Sound effects are dropped: each was timed to a moment of
 * the old cut. What was dropped is counted so the note can say so.
 */
export function mixForNewCut(mix: AudioMix | undefined, cutSec: number): { mix: AudioMix | undefined; droppedSfx: number } {
  if (!mix) return { mix: undefined, droppedSfx: 0 };
  const music = new Set(mix.layers.filter((l) => l.kind !== "sfx").map((l) => l.id));
  const kept = mix.clips.filter((c) => music.has(c.layer) && c.src.kind === "track" && c.at < cutSec).map((c) => fitFades({ ...c, dur: r2(Math.min(c.dur, cutSec - c.at)) }));
  const droppedSfx = mix.clips.filter((c) => !music.has(c.layer) || c.src.kind === "sfx").length;
  return { mix: tidyMix({ ...mix, clips: kept }), droppedSfx };
}
