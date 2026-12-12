import { describe, expect, it } from "vitest";
import { addClip, addLayer, clipGainAt, duplicateClip, effectiveFades, ensureLayer, headroomAt, keyLevel, mixForNewCut, moveClip, playingClips, sanitizeAudioMix, setClip, setLayer, setOriginal, splitClip, trimClip, type AudioMix } from "./audioMix";
import { matchSfx } from "./sfxLibrary";
import { applyOps, describeCut, opSchema } from "./instruct";
import type { Edl } from "./types";

const CUT = 20;
const own = () => true;

function withSfx(): { mix: AudioMix; id: string } {
  const { mix, layer } = ensureLayer(undefined, "sfx");
  const r = addClip(mix, { layer: layer!.id, src: { kind: "sfx", id: "whoosh" }, at: 3 }, CUT);
  return { mix: r.mix, id: r.clip!.id };
}

describe("audio layers: the model", () => {
  it("a library sound takes its own length and never runs past the cut", () => {
    const { mix, id } = withSfx();
    expect(mix.clips.find((c) => c.id === id)!.dur).toBe(0.5);
    const { mix: m2, clip } = addClip(mix, { layer: mix.layers[0].id, src: { kind: "sfx", id: "ticks" }, at: 18, loop: true, dur: 60 }, CUT);
    expect(clip!.dur).toBe(2);
    expect(m2.clips).toHaveLength(2);
  });

  it("several clips on one layer and several layers play together", () => {
    let { mix } = withSfx();
    mix = addClip(mix, { layer: mix.layers[0].id, src: { kind: "sfx", id: "pop" }, at: 8 }, CUT).mix;
    const music = addLayer(mix, "music");
    mix = addClip(music.mix, { layer: music.layer!.id, src: { kind: "track", trackId: "t1", name: "Song", path: "o/music/t1.m4a" }, at: 0, dur: 20 }, CUT).mix;
    expect(mix.layers.map((l) => l.kind)).toEqual(["sfx", "music"]);
    expect(playingClips(mix, CUT)).toHaveLength(3);
  });

  it("trim, split, duplicate and move keep the sound where it was", () => {
    const music = addLayer(undefined, "music");
    let mix = addClip(music.mix, { layer: music.layer!.id, src: { kind: "track", trackId: "t1", name: "Song", path: "p" }, at: 2, dur: 10 }, CUT).mix;
    const id = mix.clips[0].id;
    mix = trimClip(mix, id, "start", 4, CUT);
    expect(mix.clips[0]).toMatchObject({ at: 4, from: 2, dur: 8 });
    mix = splitClip(mix, id, 7);
    expect(mix.clips.map((c) => [c.at, c.from, c.dur])).toEqual([[4, 2, 3], [7, 5, 5]]);
    mix = duplicateClip(mix, mix.clips[1].id, CUT);
    expect(mix.clips[2]).toMatchObject({ at: 12, dur: 5 });
    mix = moveClip(mix, mix.clips[2].id, 30, CUT);
    expect(mix.clips[2].at).toBe(15);
  });

  it("volume, mute, solo, fades and volume points shape the level", () => {
    const w = withSfx(); const id = w.id;
    let mix = w.mix;
    mix = setClip(mix, id, { volume: 0.8, fadeIn: 0.1, keys: [{ t: 0, v: 1 }, { t: 0.4, v: 0.5 }] }, CUT);
    expect(clipGainAt(mix, mix.clips[0], 0.05)).toBeCloseTo(0.8 * 0.5 * keyLevel(mix.clips[0].keys, 0.05));
    expect(clipGainAt(mix, mix.clips[0], 0.4)).toBeCloseTo(0.4);
    const muted = setClip(mix, id, { muted: true }, CUT);
    expect(clipGainAt(muted, muted.clips[0], 0.2)).toBe(0);
    const m = addLayer(mix, "music");
    const soloed = setLayer(m.mix, m.layer!.id, { solo: true });
    expect(clipGainAt(soloed, soloed.clips[0], 0.2)).toBe(0);
  });

  it("two songs that overlap on one layer crossfade", () => {
    const music = addLayer(undefined, "music");
    let mix = addClip(music.mix, { layer: music.layer!.id, src: { kind: "track", trackId: "a", name: "A", path: "a" }, at: 0, dur: 10 }, CUT).mix;
    mix = addClip(mix, { layer: music.layer!.id, src: { kind: "track", trackId: "b", name: "B", path: "b" }, at: 8, dur: 10 }, CUT).mix;
    expect(effectiveFades(mix, mix.clips[0]).fadeOut).toBe(2);
    expect(effectiveFades(mix, mix.clips[1]).fadeIn).toBe(2);
  });

  it("a busy moment is scaled down so the export never clips", () => {
    const music = addLayer(undefined, "music");
    let mix = music.mix;
    for (const id of ["a", "b", "c"]) mix = addClip(mix, { layer: music.layer!.id, src: { kind: "track", trackId: id, name: id, path: id }, at: 0, dur: 10, volume: 1 }, CUT).mix;
    expect(headroomAt(mix, 5)).toBeLessThan(1);
    expect(headroomAt(withSfx().mix, 3.2)).toBe(1);
  });

  it("sanitize drops another account's tracks, unknown sounds and nonsense", () => {
    const { mix } = withSfx();
    const raw = { ...mix, clips: [...mix.clips, { id: "x1", layer: mix.layers[0].id, src: { kind: "track", trackId: "t9", name: "Theirs", path: "other/t9" }, at: 1, from: 0, dur: 3, volume: 1 }, { id: "x2", layer: "nope", src: { kind: "sfx", id: "whoosh" }, at: 1, dur: 1, volume: 1 }, { id: "x3", layer: mix.layers[0].id, src: { kind: "sfx", id: "airhorn" }, at: 1, dur: 1, volume: 1 }] };
    const clean = sanitizeAudioMix(raw, (id) => id !== "t9", CUT)!;
    expect(clean.clips.map((c) => c.id)).toEqual([mix.clips[0].id]);
    expect(sanitizeAudioMix({ layers: [], clips: [] }, own)).toBeUndefined();
    expect(sanitizeAudioMix(setOriginal(undefined, 0), own)).toEqual({ layers: [], clips: [], original: { volume: 0 } });
  });

  it("a new cut keeps the music layers and drops effects timed to the old cut", () => {
    let { mix } = withSfx();
    const music = addLayer(mix, "music");
    mix = addClip(music.mix, { layer: music.layer!.id, src: { kind: "track", trackId: "t1", name: "Song", path: "p" }, at: 0, dur: 20 }, CUT).mix;
    const kept = mixForNewCut(mix, 12);
    expect(kept.droppedSfx).toBe(1);
    expect(kept.mix!.clips).toHaveLength(1);
    expect(kept.mix!.clips[0].dur).toBe(12);
  });
});

describe("sound library: words to sounds", () => {
  it("matches what the sound is for, and says no rather than swapping", () => {
    expect(matchSfx("a subtle whoosh")?.id).toBe("swish");
    expect(matchSfx("whoosh")?.id).toBe("whoosh");
    expect(matchSfx("notification sound")?.id).toBe("ping");
    expect(matchSfx("ticking sound while the stopwatch is running")?.id).toBe("ticks");
    expect(matchSfx("cinematic impact")?.id).toBe("boom");
    expect(matchSfx("button-click sound")?.id).toBe("click");
    expect(matchSfx("cash register")).toBeNull();
  });
});

// ----------------------------------------------------------- Tell SOCIA ----
function cut(): Edl {
  return {
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 10, max: 30 },
    segments: [
      { id: "s1", clipId: "c1", in: 0, out: 5, role: "opener", note: "" },
      { id: "s2", clipId: "c2", in: 0, out: 5, role: "body", note: "" },
      { id: "s3", clipId: "c1", in: 5, out: 10, role: "ending", note: "" },
    ],
    text: [{ id: "t1", at: 6, end: 8, text: "$12 a slice", role: "mid" }],
    captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
    soundtrack: { trackId: "m1", name: "Main", path: "o/music/m1.m4a", musicVolume: 0.6, originalVolume: 1 },
    stopwatch: {},
  };
}
const CLIPS = [{ id: "c1", position: 0, durationSec: 12, words: [] }, { id: "c2", position: 1, durationSec: 6, words: [] }];
const ops = (list: unknown[]) => list.map((o) => opSchema.parse(o));

describe("Tell SOCIA: audio requests change the audio and nothing else", () => {
  it("a sound on the moment it belongs to, as its own editable clip", () => {
    const before = cut();
    const r = applyOps(before, ops([{ op: "sfx_add", sound: "cash register ka-ching", at: { kind: "line", index: 1 } }, { op: "sfx_add", sound: "subtle whoosh", at: { kind: "cut", index: 2 } }, { op: "sfx_add", sound: "ticking", at: { kind: "stopwatch" } }]), CLIPS);
    expect(r.skipped[0]).toMatch(/no "cash register ka-ching" sound/);
    const sfx = r.edl.audioMix!.clips;
    expect(sfx.map((c) => c.src.kind === "sfx" && c.src.id)).toEqual(["ticks", "swish"]);
    expect(sfx[1].at).toBeCloseTo(5 - 0.12);
    expect(sfx[0]).toMatchObject({ at: 0, dur: 15, loop: true });
    // Nothing else moved.
    expect(r.edl.segments).toEqual(before.segments);
    expect(r.edl.text).toEqual(before.text);
    expect(r.regenerate).toBeNull();
    expect(describeCut(r.edl, CLIPS)).toMatch(/sound 2: soft swish 4\.9-5\.2s/);
  });

  it("edit, remove, fades, the clips' own sound and a second song", () => {
    const first = applyOps(cut(), ops([{ op: "sfx_add", sound: "notification", atSec: 7 }, { op: "sfx_add", sound: "boom", at: { kind: "end" } }]), CLIPS).edl;
    const r = applyOps(first, ops([{ op: "sfx_edit", index: 1, change: "quieter" }, { op: "sfx_remove", index: 2 }, { op: "music_fade", outSec: 2 }, { op: "original_audio", level: 0.3 }, { op: "music_add", atSec: 7.5 }]), CLIPS, { playlist: [{ id: "m1", name: "Main", path: "o/music/m1.m4a" }, { id: "m2", name: "Second", path: "o/music/m2.m4a" }] });
    const mix = r.edl.audioMix!;
    const sfx = mix.clips.filter((c) => c.src.kind === "sfx");
    expect(sfx).toHaveLength(1);
    expect(sfx[0].volume).toBeCloseTo(0.28);
    expect(mix.music).toEqual({ fadeOut: 2 });
    expect(mix.original).toEqual({ volume: 0.3 });
    const song = mix.clips.find((c) => c.src.kind === "track")!;
    expect(song).toMatchObject({ at: 7.5, src: { trackId: "m2" } });
    expect(r.edl.segments).toEqual(cut().segments);
  });
});
