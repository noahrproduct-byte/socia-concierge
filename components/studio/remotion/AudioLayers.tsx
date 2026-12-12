// The cut's audio layers (lib/studioClips/audioMix.ts), played inside the one composition the preview and the
// export share, so the editor plays exactly what is exported. Each sound clip is its own Sequence at its place, with
// its trimmed start, speed, loop and a level per frame (its volume, the layer's, fades and crossfades, volume points,
// a dip under speech for music layers that duck, and headroom so a busy moment never clips).

import React, { createContext, useContext } from "react";
import { Sequence } from "remotion";
import { Audio } from "@remotion/media";
import { clipGainAt, headroomAt, playingClips, type AudioMix } from "@/lib/studioClips/audioMix";
import { sfxOf } from "@/lib/studioClips/sfxLibrary";
import { duckLevel } from "@/lib/studioClips/musicDuck";

const PREMOUNT = 30;

/** Playable links to the playlist tracks on the layers, by track id (ClipComposition's trackUrls prop). */
export const TrackUrlsCtx = createContext<Record<string, string> | undefined>(undefined);

export function AudioLayers({ mix, fps, cutFrames, speech, base }: {
  mix: AudioMix | undefined;
  fps: number;
  cutFrames: number;
  /** spans where someone speaks (output seconds), for music layers that duck */
  speech: { start: number; end: number }[];
  /** the level the soundtrack and the voiceover take at that moment (ducked, and only while a line plays), so headroom counts them */
  base?: (t: number) => number;
}) {
  const trackUrls = useContext(TrackUrlsCtx);
  const cutSec = cutFrames / fps;
  const clips = playingClips(mix, cutSec);
  if (!mix || !clips.length) return null;
  return (
    <>
      {clips.map((c) => {
        const src = c.src.kind === "sfx" ? sfxOf(c.src.id).file : trackUrls?.[c.src.trackId];
        if (!src) return null;
        const from = Math.round(c.at * fps);
        const frames = Math.max(1, Math.min(Math.round(c.dur * fps), cutFrames - from));
        const layer = mix.layers.find((l) => l.id === c.layer);
        const ducks = Boolean(layer?.duck) && speech.length > 0;
        return (
          <Sequence key={c.id} from={from} durationInFrames={frames} premountFor={PREMOUNT} name={`audio · ${layer?.name ?? "layer"} · ${c.label ?? c.id}`}>
            <Audio
              src={src}
              trimBefore={c.from > 0 ? Math.round(c.from * fps) : undefined}
              playbackRate={c.rate}
              loop={c.loop}
              volume={(f) => {
                const t = f / fps;
                const at = c.at + t;
                return clipGainAt(mix, c, t) * (ducks ? duckLevel(at, speech) : 1) * headroomAt(mix, at, base ? base(at) : 0);
              }}
            />
          </Sequence>
        );
      })}
    </>
  );
}
