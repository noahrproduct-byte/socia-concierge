// One generic player for every motion spec (lib/motionSpec/spec.ts): the backdrop, the stage camera, each layer at
// its keyframed pose, staggered words, and the sound cues (only when the cut has sound on its graphics). Nothing here
// decides what is shown: a spec that reaches this component has passed validateSpec.
import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { landedAt, pose, staggerPieces } from "@/lib/motionSpec/play";
import type { Layer, MotionSpec, Token } from "@/lib/motionSpec/spec";
import { SCENE_ICONS } from "@/lib/studioClips/sceneIcons";
import { sfxOf } from "@/lib/studioClips/sfxLibrary";
import { soundLevel } from "@/lib/studioClips/sceneFx";
import { StillCtx } from "./SceneLayer";

export function MotionLayer({ spec, accent, fontFamily, sound }: { spec: MotionSpec; accent: string; fontFamily: string; /** the cut has sound on its graphics */ sound?: boolean }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const still = React.useContext(StillCtx);
  // With motion reduced, every layer is drawn as it stands once it has come on.
  const t = still ? landedAt(spec) : frame / fps;
  // Its own mask: two specs on screen at once (a hand-off, two players on a page) never share one.
  const maskId = `motion-holes-${React.useId().replace(/[^\w-]/g, "")}`;
  const colour = (c: Token) => (c === "ink" ? "#ffffff" : c === "paper" ? "#0b0b0b" : c === "accent" ? accent : "rgba(255,255,255,0.62)");
  const cam = pose(spec.camera, t);
  const windows = spec.layers.filter((l): l is Extract<Layer, { type: "window" }> => l.type === "window");
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {spec.backdrop !== "none" ? (
        // The darkened picture or the dark field, with a hole for each window onto the video.
        <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
          <defs>
            <mask id={maskId}>
              <rect width={width} height={height} fill="#fff" />
              {/* The holes move with the stage camera, as the layers do. */}
              <g transform={`translate(${cam.x * width} ${cam.y * height}) translate(${width / 2} ${height / 2}) scale(${cam.scale}) rotate(${cam.rotate}) translate(${-width / 2} ${-height / 2})`}>
              {windows.map((w) => {
                const p = pose(w.anim, t);
                const ww = w.w * width * p.scale, hh = w.h * height * p.scale;
                const cx = (w.x + p.x) * width, cy = (w.y + p.y) * height;
                return <rect key={w.id} x={cx - ww / 2} y={cy - hh / 2} width={ww} height={hh} rx={(w.radius ?? 0) * width} fill="#000" opacity={p.opacity} transform={p.rotate ? `rotate(${p.rotate} ${cx} ${cy})` : undefined} />;
              })}
              </g>
            </mask>
          </defs>
          <rect width={width} height={height} fill={spec.backdrop === "solid" ? "#0b0b0b" : "rgba(0,0,0,0.55)"} mask={`url(#${maskId})`} />
        </svg>
      ) : null}
      <AbsoluteFill style={{ transform: `translate(${cam.x * width}px, ${cam.y * height}px) scale(${cam.scale}) rotate(${cam.rotate}deg)`, transformOrigin: "50% 50%" }}>
        {spec.layers.map((l) => {
          const p = pose(l.anim, t);
          const base: React.CSSProperties = {
            position: "absolute", left: (l.x + p.x) * width, top: (l.y + p.y) * height, opacity: p.opacity,
            transform: `translate(-50%, -50%) scale(${p.scale}) rotate(${p.rotate}deg)`, filter: p.blur > 0.2 ? `blur(${(p.blur * width) / 1080}px)` : undefined,
          };
          if (l.type === "text") {
            const size = l.size * width;
            return (
              <div key={l.id} style={{ ...base, width: l.maxWidth ? l.maxWidth * width : undefined, whiteSpace: l.maxWidth ? "normal" : "nowrap", textAlign: "center", fontFamily, fontSize: size, lineHeight: 1.12, fontWeight: l.weight ?? 800, fontStyle: l.italic ? "italic" : undefined, color: colour(l.color), textShadow: spec.backdrop === "none" ? "0 2px 18px rgba(0,0,0,0.45)" : undefined, letterSpacing: "-0.01em" }}>
                {staggerPieces(l, t).map((w, i) => (
                  <span key={i} style={{ display: "inline-block", whiteSpace: "pre", opacity: w.opacity, transform: `translateY(${w.y * height}px) scale(${w.scale})`, filter: w.blur > 0.2 ? `blur(${(w.blur * width) / 1080}px)` : undefined }}>{w.text}</span>
                ))}
              </div>
            );
          }
          if (l.type === "shape") {
            const w = l.w * width, h = l.shape === "circle" ? w : l.shape === "line" ? Math.max(2, l.h * height) : l.h * height;
            return <div key={l.id} style={{ ...base, width: w, height: h, backgroundColor: colour(l.color), borderRadius: l.shape === "circle" ? "50%" : (l.radius ?? 0) * width }} />;
          }
          if (l.type === "icon") {
            const size = l.size * width;
            const shapes = SCENE_ICONS[l.icon].shapes as readonly ({ d: string } | { c: readonly number[] } | { r: readonly number[] } | { p: string })[];
            return (
              <svg key={l.id} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={colour(l.color)} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={base}>
                {shapes.map((sh, i) => ("d" in sh ? <path key={i} d={sh.d} /> : "c" in sh ? <circle key={i} cx={sh.c[0]} cy={sh.c[1]} r={sh.c[2]} /> : "r" in sh ? <rect key={i} x={sh.r[0]} y={sh.r[1]} width={sh.r[2]} height={sh.r[3]} rx={sh.r[4]} /> : <polygon key={i} points={sh.p} />))}
              </svg>
            );
          }
          // A window with no backdrop around it: its edge, so the frame within the frame reads.
          return spec.backdrop === "none" ? <div key={l.id} style={{ ...base, width: l.w * width, height: l.h * height, border: `${Math.max(2, Math.round(width / 270))}px solid #fff`, borderRadius: (l.radius ?? 0) * width }} /> : null;
        })}
      </AbsoluteFill>
      {sound && !still ? (spec.sound ?? []).map((c, i) => (
        <Sequence key={i} from={Math.round(c.t * fps)} durationInFrames={Math.ceil(Math.min(sfxOf(c.sfx).dur, 2) * fps) + 2} name="motion sound">
          <Audio src={sfxOf(c.sfx).file} volume={soundLevel(c.sfx)} />
        </Sequence>
      )) : null}
    </AbsoluteFill>
  );
}
