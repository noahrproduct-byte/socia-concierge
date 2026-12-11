// The stopwatch in the cut's top-left corner (lib/studioClips/stopwatch.ts): a dial whose hand sweeps, and, only when
// the person gave the real final time, a reading that runs as a time-lapse and lands on it as the cut ends.
import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useSafeZone } from "./zoneContext";
import { formatStopwatch, stopwatchReading, STOPWATCH_HOLD_SEC, type EdlStopwatch } from "@/lib/studioClips/stopwatch";

/** How far down the stopwatch steps while a line of text is up at the top, as a share of the frame's height. */
const DODGE = 0.15;

export function StopwatchCorner({ stopwatch, fontFamily, accent, dodge = [] }: { stopwatch: EdlStopwatch; fontFamily: string; accent: string; dodge?: [number, number][] }) {
  const f = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const u = width / 1080;
  const sec = f / fps, cutSec = durationInFrames / fps;
  const final = stopwatch.final;
  const reading = final != null ? stopwatchReading(sec, cutSec, final) : null;
  const landed = final != null && sec >= cutSec - STOPWATCH_HOLD_SEC;
  const landAt = Math.max(0, durationInFrames - Math.round(STOPWATCH_HOLD_SEC * fps));
  const pop = landed ? spring({ frame: f - landAt, fps, config: { damping: 12, stiffness: 180 } }) : 0;
  // The hand follows the reading's seconds when there is one; without one it sweeps once every two seconds.
  const handTurn = reading != null ? (reading % 60) / 60 : (sec / 2) % 1;
  const enter = interpolate(f, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Under a line of text at the top while it is up, easing down before it lands and back up after it goes.
  const down = Math.max(0, ...dodge.map(([a, b]) => interpolate(f, [a - 8, a, b, b + 8], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
  const dial = Math.round(96 * u);
  const r = dial / 2 - 5 * u;
  const angle = handTurn * 2 * Math.PI - Math.PI / 2;
  return (
    <div
      style={{
        position: "absolute", left: zone.x, top: zone.y + down * DODGE * height, display: "flex", alignItems: "center", gap: Math.round(14 * u),
        padding: `${Math.round(10 * u)}px ${Math.round((reading != null ? 22 : 10) * u)}px ${Math.round(10 * u)}px ${Math.round(10 * u)}px`,
        borderRadius: 999, background: "rgba(0,0,0,0.62)", color: "#fff", opacity: enter,
        transform: `scale(${1 + 0.08 * pop})`, transformOrigin: "left top",
        boxShadow: landed ? `0 0 0 ${Math.round(4 * u)}px ${accent}` : "none",
      }}
    >
      <svg width={dial} height={dial + 8 * u} viewBox={`0 ${-8 * u} ${dial} ${dial + 8 * u}`} aria-hidden>
        <rect x={dial / 2 - 6 * u} y={-8 * u} width={12 * u} height={9 * u} rx={2 * u} fill="#fff" />
        <circle cx={dial / 2} cy={dial / 2} r={r} fill="none" stroke="#fff" strokeWidth={5 * u} />
        <line x1={dial / 2} y1={dial / 2} x2={dial / 2 + Math.cos(angle) * (r - 7 * u)} y2={dial / 2 + Math.sin(angle) * (r - 7 * u)} stroke={accent} strokeWidth={5 * u} strokeLinecap="round" />
        <circle cx={dial / 2} cy={dial / 2} r={4.5 * u} fill="#fff" />
      </svg>
      {reading != null && (
        <span style={{ fontFamily, fontSize: Math.round(80 * u), fontWeight: 700, lineHeight: 1, fontVariantNumeric: "tabular-nums", letterSpacing: "0.01em" }}>
          {formatStopwatch(landed ? final! : reading)}
        </span>
      )}
    </div>
  );
}
