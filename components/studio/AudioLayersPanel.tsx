"use client";

// The Audio controls under the timeline (lib/studioClips/audioMix.ts): add a sound effect or a song from the playlist
// at the playhead, set the clips' own sound over the whole video, mute, solo or level a layer, and change the selected
// sound clip (level, mute, fades, loop, speed, layer, sound, volume points, duplicate, split, delete). Every change is
// one undo step in the editor and plays at once; nothing here rebuilds the video. The same structure is what Tell SOCIA
// changes, so hand edits and asked-for edits never disagree.

import { useEffect, useRef, useState } from "react";
import { Copy, Headphones, Plus, Scissors, Trash2, Volume2, VolumeX } from "lucide-react";
import {
  addClip, addLayer, clipName, duplicateClip, ensureLayer, removeClip, removeLayer, setClip, setLayer, setOriginal, splitClip, tidyMix, clipGainAt,
  type AudioClip, type AudioMix,
} from "@/lib/studioClips/audioMix";
import { SFX, isSfxId, sfxOf, type SfxId } from "@/lib/studioClips/sfxLibrary";
import { MOODS, pickByMood, type Mood } from "@/lib/music/mood";
import { measureMissing } from "@/lib/music/profileClient";
import type { TrackProfile } from "@/lib/music/profile";

type Track = { id: string; name: string; url: string | null; durationSec: number; unavailable?: true; profile?: TrackProfile };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export default function AudioLayersPanel({ mix, cutSec, now, selectedId, canEdit, onChange, onLiveStart, onLive, onSelect, onTrackUrl, unloaded = [], onRetryLoad }: {
  mix: AudioMix | undefined;
  cutSec: number;
  /** the playhead, output seconds */
  now: () => number;
  selectedId: string | null;
  canEdit: boolean;
  /** a new mix, one undo step */
  onChange: (next: AudioMix | undefined) => void;
  /** a slider or number field starts changing: one undo step for the whole gesture */
  onLiveStart: () => void;
  /** a slider or number field's value as it moves, without a new undo step */
  onLive: (next: AudioMix | undefined) => void;
  onSelect: (id: string | null) => void;
  /** a playlist track's playable link, so a song added here plays at once */
  onTrackUrl: (id: string, url: string) => void;
  /** songs on the layers whose links couldn't be loaded after retrying: they are silent until loaded */
  unloaded?: { trackId: string }[];
  onRetryLoad?: () => void;
}) {
  const [sfx, setSfx] = useState<SfxId>("whoosh");
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [trackId, setTrackId] = useState("");
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/studio/tracks").then((r) => (r.ok ? r.json() : null)).then((j: { tracks?: Track[] } | null) => {
      if (!alive) return;
      const list = (j?.tracks ?? []).filter((t) => !t.unavailable && t.url);
      setTracks(list);
      if (list[0]) setTrackId(list[0].id);
      // Songs not measured yet are measured here, once, so a mood can be read from how they sound.
      void measureMissing(list, (id, profile) => { if (alive) setTracks((cur) => cur?.map((t) => (t.id === id ? { ...t, profile } : t)) ?? cur); });
    }).catch(() => { if (alive) setTracks([]); });
    return () => { alive = false; };
  }, []);

  const commit = (next: AudioMix | undefined) => onChange(tidyMix(next));
  // Sliders and number fields: the first change of a gesture opens one undo step, the rest only move the value.
  const liveOpen = useRef(false);
  const live = (next: AudioMix | undefined) => { if (!liveOpen.current) { onLiveStart(); liveOpen.current = true; } onLive(tidyMix(next)); };
  const gesture = { onPointerDown: () => { liveOpen.current = false; }, onFocus: () => { liveOpen.current = false; }, onBlur: () => { liveOpen.current = false; } };
  const sel = selectedId ? mix?.clips.find((c) => c.id === selectedId) ?? null : null;
  const original = mix?.original?.volume ?? 1;

  const addSfx = () => {
    const s = sfxOf(sfx);
    const { mix: m, layer } = ensureLayer(mix, "sfx");
    if (!layer) return setNote("This video has as many audio layers as it can hold.");
    const r = addClip(m, { layer: layer.id, src: { kind: "sfx", id: s.id }, at: Math.max(0, now() - s.lead), volume: s.level, ...(s.id === "ticks" ? { loop: true, dur: Math.min(10, cutSec - now()) } : {}) }, cutSec);
    if (!r.clip) return setNote("This video has as many sounds as it can hold.");
    setNote(null); commit(r.mix); onSelect(r.clip.id);
  };
  const addSong = () => {
    const t = tracks?.find((x) => x.id === trackId);
    if (!t?.url) return;
    // A song goes on a music layer that is free at the playhead, or a new one, so two songs can overlap and crossfade.
    const at = now();
    const free = mix?.layers.filter((l) => l.kind === "music").find((l) => !mix.clips.some((c) => c.layer === l.id && c.at <= at && c.at + c.dur > at));
    const made = free ? { mix: mix!, layer: free } : addLayer(mix, "music");
    if (!made.layer) return setNote("This video has as many audio layers as it can hold.");
    const r = addClip(made.mix, { layer: made.layer.id, src: { kind: "track", trackId: t.id, name: t.name, path: "" }, at, dur: t.durationSec > 0 ? Math.min(t.durationSec, cutSec - at) : cutSec - at, volume: 0.6, fadeIn: 0.5, fadeOut: 0.8 }, cutSec);
    if (!r.clip) return setNote("This video has as many sounds as it can hold.");
    onTrackUrl(t.id, t.url);
    setNote(null); commit(r.mix); onSelect(r.clip.id);
  };
  const patch = (p: Parameters<typeof setClip>[2]) => { if (mix && sel) commit(setClip(mix, sel.id, p, cutSec)); };
  const patchLive = (p: Parameters<typeof setClip>[2]) => { if (mix && sel) live(setClip(mix, sel.id, p, cutSec)); };
  const level = (c: AudioClip) => (mix ? clipGainAt(mix, c, Math.max(0, Math.min(c.dur, now() - c.at))) : c.volume);

  return (
    <section className="cbb-aud" aria-label="Audio">
      <div className="cbb-aud-row">
        <strong className="cbb-aud-title">Audio</strong>
        <label className="cbb-aud-field">
          <span>Sound effect</span>
          <select value={sfx} onChange={(e) => isSfxId(e.target.value) && setSfx(e.target.value)} disabled={!canEdit}>
            {SFX.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <button type="button" className="cbb-tl-btn" onClick={addSfx} disabled={!canEdit}><Plus size={14} aria-hidden /> <span>Add at playhead</span></button>
        <span className="cbb-tl-sep" aria-hidden />
        {tracks && tracks.length > 0 ? (
          <>
            <label className="cbb-aud-field">
              <span>Song</span>
              <select value={trackId} onChange={(e) => setTrackId(e.target.value)} disabled={!canEdit}>
                {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="cbb-aud-field">
              <span>By mood</span>
              <select value="" disabled={!canEdit} onChange={(e) => {
                const mood = e.target.value as Mood;
                if (!mood) return;
                const pick = pickByMood(tracks, mood);
                if (pick) { setTrackId(pick.track.id); setNote(`"${pick.track.name}" is ${mood} ${pick.by === "name" ? "by its name" : "by its measured tempo and energy"}.`); }
                else setNote(`No song in your playlist is known to be ${mood}. SOCIA reads a song's mood from its name, or from its tempo and energy once measured; make one with that mood in Sound.`);
              }}>
                <option value="">Choose</option>
                {MOODS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
              </select>
            </label>
            <button type="button" className="cbb-tl-btn" onClick={addSong} disabled={!canEdit}><Plus size={14} aria-hidden /> <span>Add at playhead</span></button>
          </>
        ) : tracks ? <span className="cbb-aud-hint">Add songs to your playlist in Sound to layer them here.</span> : null}
        <span className="cbb-tl-sep" aria-hidden />
        <label className="cbb-aud-field">
          <span>Clip sound {pct(original)}</span>
          <input type="range" min={0} max={2} step={0.05} value={original} disabled={!canEdit} aria-label="The clips' own sound over the whole video" {...gesture} onChange={(e) => live(setOriginal(mix, Number(e.target.value)))} />
        </label>
      </div>

      {mix && mix.layers.length > 0 && (
        <ul className="cbb-aud-layers" aria-label="Audio layers">
          {mix.layers.map((l) => (
            <li key={l.id} className="cbb-aud-row">
              <span className="cbb-aud-name">{l.name}</span>
              <button type="button" className="cbb-tl-btn" aria-pressed={Boolean(l.muted)} onClick={() => commit(setLayer(mix, l.id, { muted: !l.muted }))} disabled={!canEdit} title={l.muted ? "Unmute this layer" : "Mute this layer"}>
                {l.muted ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />} <span>{l.muted ? "Muted" : "Mute"}</span>
              </button>
              <button type="button" className="cbb-tl-btn" aria-pressed={Boolean(l.solo)} onClick={() => commit(setLayer(mix, l.id, { solo: !l.solo }))} disabled={!canEdit} title="Hear only the soloed layers">
                <Headphones size={14} aria-hidden /> <span>Solo</span>
              </button>
              <label className="cbb-aud-field">
                <span>Level {pct(l.volume ?? 1)}</span>
                <input type="range" min={0} max={2} step={0.05} value={l.volume ?? 1} disabled={!canEdit} aria-label={`${l.name} level`} {...gesture} onChange={(e) => live(setLayer(mix, l.id, { volume: Number(e.target.value) }))} />
              </label>
              {l.kind === "music" && (
                <label className="cbb-aud-check"><input type="checkbox" checked={Boolean(l.duck)} disabled={!canEdit} onChange={(e) => commit(setLayer(mix, l.id, { duck: e.target.checked }))} /> Lower while someone talks</label>
              )}
              <button type="button" className="cbb-tl-btn" onClick={() => { commit(removeLayer(mix, l.id)); if (sel?.layer === l.id) onSelect(null); }} disabled={!canEdit} aria-label={`Remove the ${l.name} layer and its sounds`} title="Remove this layer and its sounds"><Trash2 size={14} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}

      {sel && mix && (
        <div className="cbb-aud-sel" aria-label={`Selected sound: ${clipName(sel)}`}>
          <div className="cbb-aud-row">
            <strong>{clipName(sel)}</strong>
            <span className="cbb-aud-hint">{sel.at.toFixed(1)}s to {(sel.at + sel.dur).toFixed(1)}s{sel.label ? `, ${sel.label}` : ""}{sel.by ? ", placed by SOCIA" : ""}</span>
          </div>
          <div className="cbb-aud-row">
            <label className="cbb-aud-field">
              <span>Volume {pct(sel.volume)}</span>
              <input type="range" min={0} max={2} step={0.05} value={sel.volume} disabled={!canEdit} {...gesture} onChange={(e) => patchLive({ volume: Number(e.target.value) })} />
            </label>
            <button type="button" className="cbb-tl-btn" aria-pressed={Boolean(sel.muted)} onClick={() => patch({ muted: !sel.muted })} disabled={!canEdit}>{sel.muted ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />} <span>{sel.muted ? "Unmute" : "Mute"}</span></button>
            <label className="cbb-aud-field cbb-aud-num"><span>Fade in (s)</span><input type="number" min={0} max={10} step={0.1} value={sel.fadeIn ?? 0} disabled={!canEdit} {...gesture} onChange={(e) => patchLive({ fadeIn: Number(e.target.value) || 0 })} /></label>
            <label className="cbb-aud-field cbb-aud-num"><span>Fade out (s)</span><input type="number" min={0} max={10} step={0.1} value={sel.fadeOut ?? 0} disabled={!canEdit} {...gesture} onChange={(e) => patchLive({ fadeOut: Number(e.target.value) || 0 })} /></label>
            <label className="cbb-aud-check"><input type="checkbox" checked={Boolean(sel.loop)} disabled={!canEdit} onChange={(e) => patch({ loop: e.target.checked })} /> Loop</label>
            <label className="cbb-aud-field">
              <span>Speed</span>
              <select value={sel.rate ?? 1} disabled={!canEdit} onChange={(e) => patch({ rate: Number(e.target.value) })}>{SPEEDS.map((r) => <option key={r} value={r}>{r}x</option>)}</select>
            </label>
          </div>
          <div className="cbb-aud-row">
            {mix.layers.length > 1 && (
              <label className="cbb-aud-field">
                <span>Layer</span>
                <select value={sel.layer} disabled={!canEdit} onChange={(e) => commit({ ...mix, clips: mix.clips.map((c) => (c.id === sel.id ? { ...c, layer: e.target.value } : c)) })}>
                  {mix.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
            )}
            {sel.src.kind === "sfx" && (
              <label className="cbb-aud-field">
                <span>Sound</span>
                <select value={sel.src.id} disabled={!canEdit} onChange={(e) => isSfxId(e.target.value) && patch({ src: { kind: "sfx", id: e.target.value }, ...(e.target.value === "ticks" ? { loop: true } : {}) })}>
                  {SFX.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
            )}
            <button type="button" className="cbb-tl-btn" disabled={!canEdit} title="A volume point at the playhead, at the level the sound has there; drag the volume after it to shape the sound" onClick={() => { const n = now(); if (n < sel.at || n > sel.at + sel.dur) { setNote("Move the playhead inside the selected sound to add a volume point there."); return; } setNote(null); const t = Math.max(0, n - sel.at); patch({ keys: [...(sel.keys ?? []).filter((k) => Math.abs(k.t - t) > 0.05), { t, v: Math.round((level(sel) / Math.max(0.01, sel.volume)) * 100) / 100 }] }); }}>
              <Plus size={14} aria-hidden /> <span>Volume point here</span>
            </button>
            {sel.keys?.length ? (
              <>
                <label className="cbb-aud-field">
                  <span>Point at {sel.keys.at(-1)!.t.toFixed(1)}s: {pct(sel.keys.at(-1)!.v)}</span>
                  <input type="range" min={0} max={2} step={0.05} value={sel.keys.at(-1)!.v} disabled={!canEdit} {...gesture} onChange={(e) => patchLive({ keys: sel.keys!.map((k, i, a) => (i === a.length - 1 ? { ...k, v: Number(e.target.value) } : k)) })} />
                </label>
                <button type="button" className="cbb-tl-btn" disabled={!canEdit} onClick={() => patch({ keys: [] })}>Clear volume points</button>
              </>
            ) : null}
            <button type="button" className="cbb-tl-btn" disabled={!canEdit} onClick={() => commit(duplicateClip(mix, sel.id, cutSec))}><Copy size={14} aria-hidden /> <span>Duplicate</span></button>
            <button type="button" className="cbb-tl-btn" disabled={!canEdit} onClick={() => commit(splitClip(mix, sel.id, now()))} title="Split this sound at the playhead"><Scissors size={14} aria-hidden /> <span>Split</span></button>
            <button type="button" className="cbb-tl-btn" disabled={!canEdit} onClick={() => { commit(removeClip(mix, sel.id)); onSelect(null); }}><Trash2 size={14} aria-hidden /> <span>Remove</span></button>
          </div>
        </div>
      )}
      {unloaded.length > 0 && (
        <p className="cbb-aud-hint" role="alert">
          {(() => { const names = unloaded.map((u) => mix?.clips.find((c) => c.src.kind === "track" && c.src.trackId === u.trackId)).filter(Boolean).map((c) => `"${clipName(c!)}"`); return `${names.length ? names.join(", ") : "A song"} couldn't be loaded, so ${unloaded.length === 1 ? "it is" : "they are"} silent here and the video can't be made with ${unloaded.length === 1 ? "it" : "them"} yet. `; })()}
          {onRetryLoad && <button type="button" className="cbb-review-link" onClick={onRetryLoad}>Try again</button>}
        </p>
      )}
      {note && <p className="cbb-aud-hint" role="status">{note}</p>}
    </section>
  );
}
