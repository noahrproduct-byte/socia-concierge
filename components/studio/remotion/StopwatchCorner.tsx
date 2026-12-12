// The stopwatch in the cut's top-left corner (lib/studioClips/stopwatch.ts). Noah, 2026-12-11: "a digital clock showing
// the time going up, like 1, 2, 3, 4, 5, 6", not a dial. A dark pill with a running red dot and the reading counting
// up, each new second rolling in; it stops as the last shot starts (stopwatchStopSec) with a click and a bell, the
// border lighting in the accent. A start click and a soft tick every second while it runs.
import React from "react";
import { Easing, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";
// The browser export (@remotion/web-renderer) plays only @remotion/media sound; remotion's own <Audio> fails the render.
import { Audio } from "@remotion/media";
import { useSafeZone } from "./zoneContext";
import { formatStopwatch, stopwatchAt, type EdlStopwatch } from "@/lib/studioClips/stopwatch";

/** How far down the stopwatch steps while a line of text is up at the top, as a share of the frame's height. */
const DODGE = 0.15;
// The stopwatch sounds (public/editor-sfx, made with ffmpeg from sine tones, no recording).
/**
 * Every tick in one track: a tick on each second from 1 s to 300 s, at the levels the single tick played at (about
 * -46 dB, -42 dB on the even seconds), played once and cut off before the stop. One sound per tick made the preview
 * load a sound every second, and the player froze the picture while it loaded each one (Noah, 2026-12-11: the editor
 * lagged).
 */
const SFX_TICKS = "/editor-sfx/sw-ticks.m4a";
/** The last second the tick track has a tick on; a longer cut's clock runs on silently after it. */
export const TICK_TRACK_SEC = 300;
/**
 * Over speech the ticks are turned this far down, never to 0: the player treats 0 as muted, drops the track, and loads
 * it again when the sound comes back, freezing the picture while it does.
 */
const TICK_UNDER_SPEECH = 0.001;
/** How long the last tick plays before it is cut. */
const TICK_TAIL_SEC = 0.25;
const SFX_CLICK = "/editor-sfx/sw-click.m4a";
const SFX_DING = "/editor-sfx/sw-ding.m4a";
const RED = "#E5383B";
/** Frames a new reading takes to roll in. */
const ROLL_FRAMES = 6;

export function StopwatchCorner({ stopwatch, fontFamily, accent, stopSec, sound = true, quiet = [], dodge = [] }: { stopwatch: EdlStopwatch; fontFamily: string; accent: string; /** when it stops, seconds into the cut */ stopSec: number; sound?: boolean; /** seconds of the cut where someone is heard: no ticks there */ quiet?: [number, number][]; dodge?: [number, number][] }) {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const u = width / 1080;
  const sec = f / fps;
  const stopFrame = Math.round(stopSec * fps);
  const { reading, stopped } = stopwatchAt(sec, stopSec, stopwatch.final);
  // The frame the reading last changed on, for the roll.
  const since = (() => { let k = 0; while (k < 30 && f - k > 0 && stopwatchAt((f - k - 1) / fps, stopSec, stopwatch.final).reading === reading) k++; return k; })();
  // Sped up to a final time, the reading changes faster than a roll can finish: the digits then change in place.
  const rolls = stopwatch.final == null || (fps * stopSec) / Math.max(1, stopwatch.final) >= ROLL_FRAMES + 2;
  const roll = rolls ? interpolate(since, [0, ROLL_FRAMES], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }) : 1;
  const before = f - since - 1 >= 0 ? stopwatchAt((f - since - 1) / fps, stopSec, stopwatch.final).reading : reading;
  const pop = stopped ? spring({ frame: f - stopFrame, fps, config: { damping: 9, stiffness: 200 } }) : 0;
  const enter = spring({ frame: f, fps, config: { damping: 15, stiffness: 150 } });
  const blink = stopped ? 1 : (f % fps) < fps * 0.6 ? 1 : 0.3;
  // Under a line of text at the top while it is up, easing down before it lands and back up after it goes.
  const down = Math.max(0, ...dodge.map(([a, b]) => interpolate(f, [a - 8, a, b, b + 8], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
  const size = Math.round(72 * u), lh = Math.round(80 * u);
  // The ticks run until the stop, silent wherever someone is heard.
  // A tick on every whole second before the stop's own second (the stop has its click), as the single ticks were.
  const lastTick = Math.min(Math.floor(stopSec) - 1, TICK_TRACK_SEC);
  const tickFrames = sound && lastTick >= 1 ? Math.min(stopFrame, Math.round((lastTick + TICK_TAIL_SEC) * fps)) : 0;
  const tickVolume = (f: number) => (quiet.some(([a, b]) => f / fps >= a && f / fps < b) ? TICK_UNDER_SPEECH : 1);
  return (
    <>
      <div
        style={{
          position: "absolute", left: zone.x, top: zone.y + down * DODGE * height, display: "flex", alignItems: "center", gap: Math.round(18 * u),
          padding: `${Math.round(16 * u)}px ${Math.round(30 * u)}px ${Math.round(16 * u)}px ${Math.round(24 * u)}px`,
          borderRadius: 999, background: "rgba(14,12,10,0.72)", color: "#fff", opacity: enter,
          border: `${Math.max(1, Math.round(2 * u))}px solid ${stopped ? accent : "rgba(255,255,255,0.16)"}`,
          boxShadow: `0 ${Math.round(14 * u)}px ${Math.round(36 * u)}px rgba(0,0,0,0.35)`,
          transform: `scale(${(0.75 + 0.25 * enter) * (1 + 0.08 * pop)})`, transformOrigin: "left center",
        }}
      >
        <div style={{ width: Math.round(18 * u), height: Math.round(18 * u), borderRadius: 999, background: stopped ? accent : RED, opacity: blink, boxShadow: `0 0 ${Math.round(14 * u)}px ${stopped ? accent : RED}` }} />
        <div style={{ position: "relative", height: lh, overflow: "hidden", fontFamily, fontSize: size, lineHeight: `${lh}px`, fontWeight: 800, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.01em" }}>
          {/* the new second slides up over the old one */}
          {roll < 1 && before !== reading && <div style={{ position: "absolute", top: 0, transform: `translateY(${-roll * lh}px)`, opacity: 1 - roll }}>{formatStopwatch(before)}</div>}
          <div style={{ transform: `translateY(${before !== reading ? (1 - roll) * lh : 0}px)` }}>{formatStopwatch(reading)}</div>
        </div>
      </div>
      {sound && <Sequence from={0} durationInFrames={Math.round(0.3 * fps)} name="stopwatch start"><Audio src={SFX_CLICK} volume={0.5} /></Sequence>}
      {tickFrames > 0 && <Sequence from={0} durationInFrames={tickFrames} name="stopwatch ticks"><Audio src={SFX_TICKS} volume={tickVolume} /></Sequence>}
      {sound && <Sequence from={stopFrame} durationInFrames={Math.round(0.3 * fps)} name="stopwatch stop"><Audio src={SFX_CLICK} volume={0.6} /></Sequence>}
      {sound && <Sequence from={stopFrame + 2} name="stopwatch bell"><Audio src={SFX_DING} volume={0.4} /></Sequence>}
    </>
  );
}
