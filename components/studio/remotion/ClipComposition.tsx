"use client";

// The post as video: the EDL rendered by Remotion, identical in the Player
// (preview) and in the browser render (export). Nothing here is invented at
// render time — segments, text lines, measured gain and transcript captions
// all come from the validated EDL. Text lines are PNGs from the one text
// renderer (lib/textRender.ts), so the preview, the export and the Rate
// preview share every pixel of them. Styles stay inside the client-side
// renderer's supported subset (no CSS filters, no backdrop effects); picture
// corrections use @remotion/effects' colorCorrection(), a WebGL pass that
// the Player, the browser render and Safari all support.
import React, { useEffect, useMemo, useState } from "react";
import { AbsoluteFill, Easing, Img, Sequence, Video as Html5Video, continueRender, delayRender, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { sfxOf } from "@/lib/studioClips/sfxLibrary";
import { Audio, Video } from "@remotion/media";
import { createContext, useContext } from "react";
import { colorCorrection } from "@remotion/effects/color-correction";
import { zoomBlur } from "@remotion/effects/zoom-blur";
import { blur } from "@remotion/effects/blur";
import { vignette } from "@remotion/effects/vignette";
import { noise } from "@remotion/effects/noise";
import { chromaticAberration } from "@remotion/effects/chromatic-aberration";
import { scanlines } from "@remotion/effects/scanlines";
import { clipSecAt, footageFrames, motionAt, speedPieces, transformCss } from "@/lib/studioClips/motion";
import { clipLevel, letterboxPx, lookCssFilter, lookPlan, type LookStep } from "@/lib/studioClips/look";
import { resolveTheme } from "@/lib/studioClips/themes/apply";
import { themeById } from "@/lib/studioClips/themes";
import type { Theme } from "@/lib/studioClips/themes/schema";
import { placeOf } from "@/lib/studioClips/placement";
import { clearOfCards, heldPlaces } from "@/lib/studioClips/placeShots";
import { LEGACY_STYLE, SPOKEN_GROW, captionEdgeDrawn, captionFontOf, captionLayout, captionStyle, captionStyleOf, withCaptionStyle, type CaptionPosition, type CaptionStyleId, type EdlStyle, type FontId } from "@/lib/studioClips/style";
import { MotionCaption, captionMotionOf } from "./CaptionMotion";
import { tearClip, type CaptionOverride } from "@/lib/studioClips/captionMotion";
import type { Beat } from "@/lib/studioClips/beats";
import { TEXT_PRESETS, isTextPresetId, presetForRole, presetOf, safeZoneFor } from "@/lib/textPresets";
import { liveTypeBaseSize, liveTypeBleed, liveTypeLook, liveTypeSize, type LiveTypeLook } from "@/lib/studioClips/liveType";
import { endCardDraw, endCardFace } from "@/lib/studioClips/endCardLook";
import { renderTextLayer } from "@/lib/textRender";
import { ZoneCtx, useSafeZone } from "./zoneContext";
import { StopwatchCorner } from "./StopwatchCorner";
import { stopwatchStopSec } from "@/lib/studioClips/stopwatch";
import { zoneIdOf } from "@/lib/safeZones";
import { familyOf, loadEditorFont } from "@/lib/editorFonts";
import type { TikTokPage } from "@remotion/captions";
import type { CaptionAnimation } from "@/lib/studioClips/style";
import { rankingBox, type RankingOverlay } from "@/lib/clipper/ranking";
import { emphasisIndex } from "@/lib/clipper/emphasis";
import { RankingLayer } from "./RankingLayer";
import { onStage, SceneLayer, StillCtx, splitShare } from "./SceneLayer";
import { MotionLayer } from "./MotionLayer";
import { coverSpans, respell } from "@/lib/studioClips/oneClip";
import { clearOfLines, clearOfShown, linesClearOfGraphics, shownWords } from "@/lib/studioClips/captionClear";
import { cardTime, endBeforeCard, linePlace } from "@/lib/studioClips/lineClear";
import type { CutoutSpan } from "@/lib/studioClips/scenes";
import { pictureWindow, skinOf, type SplitSkinId } from "@/lib/studioClips/splitSkins";
import { cutoutSpans, sceneSpans, type SceneSpan } from "@/lib/studioClips/scenes";
import { PersonCutout } from "./PersonCutout";
import { EffectFront, EffectLayer, fxShare, pictureFx } from "./EffectLayer";
import { fxNeedsPerson, fxShakes, landingShake, sceneSound } from "@/lib/studioClips/sceneFx";
import type { BuildSource, Edl, EdlText, EndCard } from "@/lib/studioClips/types";
import { END_CARD_SEC, endLineSize } from "@/lib/studioClips/teach";
import { viewAt, viewBox } from "@/lib/clipper/reframe";
import type { SegmentFrame } from "@/lib/studioClips/types";
import { timeline, captionPages, clearOfText, dbToGain, edgeEnvelope, secToFrames, underVoice, voiceTailEnvelope, videoBox, EDGE_FADE_FRAMES, FPS, type TimelineSegment } from "@/lib/studioClips/timeline";
import { duckLevel, speechSpans } from "@/lib/studioClips/musicDuck";
import { originalLevel } from "@/lib/studioClips/audioMix";
import { AudioLayers, TrackUrlsCtx } from "./AudioLayers";
import { UNDER_VOICEOVER, voiceSpans } from "@/lib/studioClips/voiceover";
import { transitionLook, transitionSound } from "@/lib/studioClips/transitions";
import { punchScaleAt } from "@/lib/studioClips/punch";
import type { TransitionKind } from "@/lib/studioClips/types";
import { gainAtDb } from "@/lib/studioClips/sound";
import { SPEECH_CUT_DB } from "@/lib/studioClips/edl";

// Faces come from the site's own files (lib/editorFonts.ts); a face is registered the first time a cut asks for it.
const familyFor = (id: FontId): string => { void loadEditorFont(id); return familyOf(id); };

export type ClipCompositionProps = {
  edl: Edl;
  sources: Record<string, BuildSource>;
  captionsOn: boolean;
  /** the AI Clipper's countdown: its title and numbered list over the picture */
  ranking?: RankingOverlay;
  /** the most words a caption line shows at once (the AI Clipper). Absent = as many as fit the page's time. */
  captionWords?: number;
  /** the AI Clipper's marked words: one word per caption line takes the colour. Absent = no colouring. */
  emphasis?: string[];
  /** false shows the cut without the measured corrections (Before); omitted = After */
  finishOn?: boolean;
  /** a playable link to the cut's soundtrack (edl.soundtrack), when it has one */
  musicUrl?: string | null;
  /** playable links to the voiceover's voiced lines, by storage path (edl.voiceover) */
  voiceUrls?: Record<string, string>;
  /** playable links to the playlist tracks on the cut's audio layers (edl.audioMix), by track id */
  trackUrls?: Record<string, string>;
  /** each clip's sound with the background noise reduced (lib/studioClips/cleanSound.ts), played instead of its own when edl.cleanSound is on */
  cleanAudio?: Record<string, string>;
  /** the measured beat of the cut's soundtrack, when it has one: the Beat Cutout captions land on it */
  beat?: Beat | null;
  /** draw the text safe zone over the picture (preview check only; the export never sets it) */
  safeZoneGuide?: boolean;
  /** the brand mark for a theme with a watermark slot; absent = the slot stays empty */
  watermarkUrl?: string | null;
  /**
   * The Player is showing the cut (renderProps.ts previewProps). Shots are then drawn with the browser's
   * own video element, which loads and seeks each shot during its premount, so a cut never shows black
   * while the next shot decodes (bug 37). The export keeps @remotion/media's frame-accurate decoder.
   */
  preview?: boolean;
};

/** Whether this composition is the Player's preview (see ClipCompositionProps.preview). */
const PreviewCtx = createContext(false);

/** The soundtrack fades in over 0.2 s and out over the last 0.8 s, so it never starts or stops abruptly. */
const MUSIC_FADE_IN = 6, MUSIC_FADE_OUT = 24;

/** The ending: the frame softens behind big type in the middle (lib/studioClips/teach.ts). */
const END_FRAMES = Math.round(END_CARD_SEC * FPS);
const END_SOFTEN_FRAMES = 9;
/** How long the logo holds the ending when the cut has no ending card. */
const LOGO_END_FRAMES = Math.round(1.5 * FPS);
const NO_SPANS: SceneSpan[] = [];

/** The cut sound (public/editor-sfx, made with ffmpeg: filtered noise, no recording): half a second, led in by six frames. */
const SFX_WHOOSH = "/editor-sfx/whoosh.m4a";
const SFX_FRAMES = 15, SFX_LEAD_FRAMES = 6, SFX_LEVEL = 0.5;
const SFX_POP = "/editor-sfx/pop.m4a";
const POP_FRAMES = 8, POP_LEVEL = 0.5;
const SCENE_SOUND_LEVEL = 0.42;
/** Effects that type or spell their words out letter by letter (lib/studioClips/sceneFx.ts). */
const TYPED_FX = new Set(["search", "code", "keys", "comment", "name"]);
/** Frames a cover wipes up over before its start (founder ad, 2026-12-13: a hard cut into the black). */
const COVER_WIPE = 6;
/** Two graphics this many frames apart or closer hand off: one pushes up and out as the next comes up under it. */
const HAND_GAP = 3;
/** Frames the one going overlaps the next one's entrance when they hand off. */
const HAND_OVERLAP = 4;

/** How long before a shot appears the Player starts loading it. */
const PREMOUNT_FRAMES = 45;

/** Heavier type for the outline look: a thin weight disappears inside its outline. */
const outlineWeight = (font: EdlStyle["font"]) => (font === "anton" || font === "bebas" ? 400 : 800);

/**
 * One line of text: the preset, the words and the frame size go through the
 * one renderer (lib/textRender.ts) and come back as a PNG the size of the
 * frame; the Player and the browser export draw that same image. The render
 * waits for the fonts, and delayRender() holds the frame until it is ready,
 * so neither path ever paints a fallback face. Only the way in and out is
 * animated here: a fade or a small pop, as the preset says.
 */
function TextLayer({ line, width, height, font, textBox, accent, animation, captionsOn, rule, pill, follow }: { line: EdlText; width: number; height: number; font: FontId; textBox: EdlStyle["textBox"]; accent: string; /** the theme's entrance; absent = the look's own */ animation?: "pop" | "rise" | "wipe" | "settle" | "letters"; /** captions are on screen in this cut: a live-type line without a slot of its own sits at the top, clear of them */ captionsOn?: boolean; /** a "letters" line: the theme asks for the accent rule under it */ rule?: boolean; /** a "letters" line: the theme asks for a dark pill behind it on the clean shadow */ pill?: boolean; /** the cut was built with the clean default (edl.textLook): a "letters" line follows the Text background and wraps */ follow?: boolean }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const preset = presetOf(line);
  const zone = useContext(ZoneCtx);
  const args = useMemo(() => ({ presetId: preset.id, text: line.text, slot: line.slot, width, height, font, textBox, accent, zone }), [preset.id, line.text, line.slot, width, height, font, textBox, accent, zone]);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const handle = delayRender(`text ${line.id}`, { timeoutInMilliseconds: 60_000 });
    renderTextLayer(args)
      .then((r) => { if (r.layout.fits) lastLayouts.set(line.id, { width: args.width, box: r.layout.box }); if (alive) setSrc(r.layout.fits ? r.url : null); })
      .catch(() => { if (alive) setSrc(null); })
      .finally(() => continueRender(handle));
    return () => { alive = false; };
  }, [args, line.id]);
  // The Showroom and Mograph themes' lines are live type, not an image: letters rise in one by one. A stored cut draws
  // them as it always has; a cut built with the clean default follows the Text background (lib/studioClips/liveType.ts).
  if (animation === "letters") {
    const look = liveTypeLook({ textBox, accent, themePill: Boolean(pill), themeRule: Boolean(rule), follow: Boolean(follow) });
    return <KineticLine text={line.text} slot={line.slot ?? (captionsOn ? "top" : preset.slot)} family={familyFor(font)} accent={accent} width={width} height={height} look={look} />;
  }
  if (!src) return null;
  const inF = Math.max(1, Math.round(fps * 0.25)), outF = Math.max(1, Math.round(fps * 0.25));
  const leave = interpolate(frame, [durationInFrames - outF, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fadeIn = interpolate(frame, [0, inF], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const out3 = interpolate(frame, [durationInFrames - 3, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // A theme's entrance (lib/studioClips/themes): a spring pop, a rise from below, a wipe from the left; "settle" is the clean look below.
  if (animation && animation !== "settle") {
    const k = spring({ frame, fps, config: { damping: animation === "pop" ? 12 : 18, stiffness: animation === "pop" ? 240 : 180, mass: 0.7 }, durationInFrames: 12 });
    const style: React.CSSProperties =
      animation === "pop" ? { opacity: Math.min(1, frame / 2, out3), transform: `scale(${interpolate(k, [0, 1], [0.7, 1])})` }
      : animation === "rise" ? { opacity: Math.min(1, frame / 3, out3), transform: `translateY(${interpolate(k, [0, 1], [3, 0])}%)` }
      : { opacity: Math.min(1, out3) };
    const box = layout(line, width, height);
    return (
      <AbsoluteFill style={style}>
        {animation === "wipe" ? (
          // The wipe: a window the width of the line's box that opens from its left edge; the image behind it never moves.
          <div style={{ position: "absolute", left: box.x, top: box.y, width: box.width * interpolate(k, [0, 1], [0, 1]), height: box.height, overflow: "hidden" }}>
            <Img src={src} style={{ position: "absolute", left: -box.x, top: -box.y, width, height }} pauseWhenLoading />
          </div>
        ) : <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} pauseWhenLoading />}
      </AbsoluteFill>
    );
  }
  if (textBox !== "outline") {
    // The clean look: the line arrives a little big and soft and settles sharp in WORD_SETTLE_FRAMES, then drifts
    // up very slowly while it is on screen, so it is never static (Noah's picks, 2026-11-12).
    const k = interpolate(frame, [0, WORD_SETTLE_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const ease = 1 - (1 - k) * (1 - k);
    const drift = interpolate(frame, [0, durationInFrames], [0, -0.6], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return (
      <AbsoluteFill style={{ opacity: Math.min(ease, out3), transform: `translateY(${drift + (1 - ease) * 1.2}%) scale(${1 + (1 - ease) * 0.08})`, filter: ease < 1 ? `blur(${(1 - ease) * 8}px)` : undefined }}>
        <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} pauseWhenLoading />
      </AbsoluteFill>
    );
  }
  const pop = preset.animation === "pop" ? interpolate(frame, [0, 5, 9], [0.9, 1.04, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
  const appear = preset.animation === "pop" ? interpolate(frame, [0, 3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : fadeIn;
  return (
    <AbsoluteFill style={{ opacity: Math.min(appear, leave), transform: pop !== 1 ? `scale(${pop})` : undefined }}>
      <Img src={src} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} pauseWhenLoading />
    </AbsoluteFill>
  );
}

/**
 * A line of live type (the Showroom and Mograph themes, from the hand-cut rug reels): the letters rise out of a
 * clipping mask one after another on a spring; out is a short rise and fade. Sits in the line's slot of the safe zone,
 * inside 92% of the frame's width. `look` (lib/studioClips/liveType.ts liveTypeLook) says what is around the words: a
 * stored cut's look is the one it always had (a dark pill, a soft shadow, the accent rule, one line), drawn exactly as
 * before; a cut built with the clean default follows its Text background and wraps at whole words, each word its own
 * mask, padded so the shadow or outline is never cut off, and sized so the longest word fits the frame.
 * Everything is frame-driven.
 */
function KineticLine({ text, slot, family, accent, width, height, look }: { text: string; slot: "top" | "middle" | "bottom"; family: string; accent: string; width: number; height: number; look: LiveTypeLook }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const letters = lines.join(" ").length;
  const out = interpolate(frame, [durationInFrames - 6, durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ruleAt = letters * 1.2 + 4;
  const rule = interpolate(frame, [ruleAt, ruleAt + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const z = useSafeZone(width, height);
  const top = slot === "top" ? z.y + z.height * 0.06 : slot === "middle" ? z.y + z.height * 0.42 : z.y + z.height * 0.74;
  const px = (n: number) => Math.round((n * width) / 1080);
  const ruleBar = <div style={{ height: px(6), width: `${rule * 100}%`, backgroundImage: `linear-gradient(90deg, ${lighten(accent)} 0%, ${accent} 50%, ${darken(accent)} 100%)`, borderRadius: 3, marginBottom: px(10) }} />;
  let n = 0;
  if (!look.wrap) {
    // A stored cut: exactly the look it was saved with (one line per written line, in a dark pill, under the rule).
    const size = liveTypeBaseSize(lines, width);
    return (
      <AbsoluteFill style={{ opacity: 1 - out, transform: `translateY(${-out * 40}px)` }}>
        <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ overflow: "hidden", padding: `${px(10)}px ${px(36)}px ${px(4)}px`, borderRadius: px(24), backgroundColor: look.fill ?? "transparent", display: "flex", flexDirection: "column", alignItems: "center", maxWidth: "92%" }}>
            {lines.map((l, li) => (
              <div key={li} style={{ overflow: "hidden", display: "flex", lineHeight: 1.1, paddingBottom: px(6), fontFamily: family, fontWeight: 800, fontSize: size, letterSpacing: 1, color: look.ink, textShadow: "0 3px 10px rgba(0,0,0,0.6)", whiteSpace: "pre" }}>
                {l.split("").map((ch, i) => {
                  const k = spring({ frame: frame - n++ * 1.2, fps, config: { damping: 14, stiffness: 190, mass: 0.7 }, durationInFrames: 16 });
                  return <span key={i} style={{ display: "inline-block", transform: `translateY(${(1 - k) * 110}%)` }}>{ch}</span>;
                })}
              </div>
            ))}
            {look.rule && ruleBar}
          </div>
        </div>
      </AbsoluteFill>
    );
  }
  const padX = look.fill ? px(36) : 0;
  const size = liveTypeSize(lines, width, padX);
  const edge: React.CSSProperties = look.edge === "outline" ? { WebkitTextStroke: `${Math.max(2, Math.round(size * 0.1))}px #000`, paintOrder: "stroke fill" } : look.edge === "shadow" ? { textShadow: "0 3px 10px rgba(0,0,0,0.6)" } : {};
  const bleed = liveTypeBleed(look.edge, size, width);
  const drop = px(6) + bleed;
  return (
    <AbsoluteFill style={{ opacity: 1 - out, transform: `translateY(${-out * 40}px)` }}>
      <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ padding: look.fill ? `${px(10)}px ${padX}px ${px(4)}px` : `${px(10)}px 0 ${px(4)}px`, borderRadius: look.fill ? px(24) : 0, backgroundColor: look.fill ?? "transparent", display: "flex", flexDirection: "column", alignItems: "center", maxWidth: "92%", boxSizing: "border-box" }}>
          {lines.map((l, li) => (
            <div key={li} style={{ lineHeight: 1.1, textAlign: "center", fontFamily: family, fontWeight: 800, fontSize: size, letterSpacing: 1, color: look.ink, whiteSpace: "normal", maxWidth: "100%", ...edge }}>
              {l.split(/(\s+)/).map((word, wi) => {
                if (!word.trim()) return " ";
                // Each word is its own mask, so the line can wrap between words and the letters still rise out of it. The mask
                // reaches past the letters by the edge's bleed (pulled back by a negative margin, so nothing moves); the type is
                // sized (liveTypeSize) so the longest word fits the line. It clips top and bottom only, so a word that still runs
                // a little wide shows its last letters instead of losing them.
                return (
                  <span key={wi} style={{ display: "inline-block", overflowX: "visible", overflowY: "clip", whiteSpace: "nowrap", verticalAlign: "top", padding: `${bleed}px ${bleed}px ${drop}px`, margin: `${-bleed}px ${-bleed}px ${-bleed}px` }}>
                    {word.split("").map((ch, i) => {
                      const k = spring({ frame: frame - n++ * 1.2, fps, config: { damping: 14, stiffness: 190, mass: 0.7 }, durationInFrames: 16 });
                      return <span key={i} style={{ display: "inline-block", transform: `translateY(calc(${(1 - k) * 110}% + ${(1 - k) * drop}px))` }}>{ch}</span>;
                    })}
                  </span>
                );
              })}
            </div>
          ))}
          {look.rule && ruleBar}
        </div>
      </div>
    </AbsoluteFill>
  );
}

/** The box a text line occupies in the frame (from the renderer's layout), for the wipe window; the safe zone when unknown. */
function layout(line: EdlText, width: number, height: number): { x: number; y: number; width: number; height: number } {
  const hit = lastLayouts.get(line.id);
  if (hit && hit.width === width) return hit.box;
  const z = safeZoneFor(width, height);
  return { x: z.x, y: z.y, width: z.width, height: z.height };
}
const lastLayouts = new Map<string, { width: number; box: { x: number; y: number; width: number; height: number } }>();

/** The Instagram/TikTok safe zone as a dashed box, for checking the preview; never in the export. */
function SafeZoneLayer({ width, height }: { width: number; height: number }) {
  const z = useSafeZone(width, height);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: z.x, top: z.y, width: z.width, height: z.height, border: "4px dashed rgba(45,156,255,0.9)", borderRadius: 12, boxSizing: "border-box" }} />
    </AbsoluteFill>
  );
}


/**
 * The place, the ask and the website over the last shot, no box. Set to leave
 * the picture readable behind it (the payoff, like the pizza cut into four,
 * stays the last thing seen), and the right side clear of the app's icons.
 */
function EndCardLayer({ card, width, accent, variant, scriptFamily, style }: { card: EndCard; width: number; /** the theme's accent for the ask; white without a theme */ accent?: string; /** "lockup": the Showroom ending, the ask in the script face over a soft dim */ variant?: "cta" | "lockup"; scriptFamily?: string; /** the cut's style: a card in the "style" look takes its face, case and edge */ style: EdlStyle }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // The card's look (lib/studioClips/endCardLook.ts): the cut's own style, or the bold capitals every ending had before.
  const draw = variant === "lockup" ? ({ look: "bold" } as const) : endCardDraw(card, style);
  const face: FontId = endCardFace(card, style, variant === "lockup");
  const family = familyFor(face);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const handle = delayRender(`ending font ${face}`, { timeoutInMilliseconds: 30_000 });
    loadEditorFont(face).catch(() => null).finally(() => { if (alive) setReady(true); continueRender(handle); });
    return () => { alive = false; };
  }, [face]);
  const appear = interpolate(frame, [0, 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pop = interpolate(frame, [0, 5], [0.92, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const line = (text: string, base: number, stroke: number) => {
    if (!text) return null;
    const size = endLineSize(text, base, width);
    return <div style={{ fontSize: size, lineHeight: 1.12, WebkitTextStroke: `${Math.round((stroke * 2 * width) / 1080)}px #000`, paintOrder: "stroke fill", whiteSpace: "nowrap" }}>{text}</div>;
  };
  if (!ready) return null;
  if (variant === "lockup") {
    // The hand-cut rug reels' close: the picture dims softly, the ask lands in gold script on a spring, the place
    // and the site under it in spaced capitals.
    const gold = accent ?? "#f2c25b";
    const dim = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
    const cta = spring({ frame: frame - 6, fps, config: { damping: 20, stiffness: 120, mass: 0.9 }, durationInFrames: 22 });
    const sub = interpolate(frame, [18, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const px = (n: number) => Math.round((n * width) / 1080);
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(ellipse 90% 70% at 50% 45%, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.78) 100%)", opacity: dim }} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", paddingBottom: "8%" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: px(18), textAlign: "center", opacity: cta, transform: `translateY(${(1 - cta) * 40}px)` }}>
            <div style={{ fontFamily: scriptFamily ?? family, fontWeight: 400, fontSize: endLineSize(card.cta, scriptFamily ? 104 : 150, width), lineHeight: 1.1, padding: `0 ${px(20)}px`, backgroundImage: `linear-gradient(180deg, ${lighten(gold)} 0%, ${gold} 45%, ${darken(gold)} 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", filter: "drop-shadow(0 3px 3px rgba(0,0,0,0.6))", whiteSpace: "pre-wrap", maxWidth: "92%" }}>{card.cta}</div>
            {card.location && <div style={{ fontFamily: family, fontWeight: 400, fontSize: endLineSize(card.location.toUpperCase(), 44, width), letterSpacing: px(6), color: "#fff", textShadow: "0 2px 4px rgba(0,0,0,0.55), 0 8px 24px rgba(0,0,0,0.45)", opacity: sub, textTransform: "uppercase", whiteSpace: "nowrap" }}>{card.location}</div>}
            {card.site && <div style={{ fontFamily: family, fontWeight: 400, fontSize: endLineSize(card.site, 38, width), letterSpacing: px(3), color: "rgba(255,255,255,0.85)", opacity: sub, whiteSpace: "nowrap" }}>{card.site}</div>}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }
  if (draw.look === "style") {
    // The cut's own look: its face and weight, its captions' case, its text background as the edge, the brand colour on
    // the ask. Case as written unless the cut sets its words in capitals.
    const k = (s: string) => (draw.uppercase ? s.toUpperCase() : s);
    const edge: React.CSSProperties = draw.edge === "outline" ? { WebkitTextStroke: `${Math.max(2, Math.round((5 * width) / 1080))}px #000`, paintOrder: "stroke fill" } : draw.edge === "shadow" ? { textShadow: "0 2px 4px rgba(0,0,0,0.5), 0 6px 24px rgba(0,0,0,0.45)" } : {};
    const own = (text: string, base: number, color: string) => text ? <div style={{ fontSize: endLineSize(text, base, width, draw.widthRatio), lineHeight: 1.15, color, whiteSpace: "nowrap" }}>{text}</div> : null;
    const px = (n: number) => Math.round((n * width) / 1080);
    return (
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingRight: `${(40 / 1080) * 100}%`, paddingBottom: "30%", opacity: appear, transform: `scale(${pop})` }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: px(12), fontFamily: family, fontWeight: draw.weight, textAlign: "center", ...(draw.fill ? { backgroundColor: draw.fill, padding: `${px(18)}px ${px(36)}px`, borderRadius: px(24), maxWidth: "88%" } : {}), ...edge }}>
          {own(k(card.location), 60, draw.ink)}
          {own(k(card.cta), 120, draw.ask)}
          {own(card.site, 48, draw.ink)}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingRight: `${(40 / 1080) * 100}%`, paddingBottom: "30%", opacity: appear, transform: `scale(${pop})` }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: (18 * width) / 1080, fontFamily: family, fontWeight: 400, color: "#fff", textAlign: "center", textShadow: "0 2px 24px rgba(0,0,0,0.55)" }}>
        {line(card.location.toUpperCase(), 92, 5)}
        <div style={{ color: accent ?? "#fff" }}>{line(card.cta.toUpperCase(), 190, 7)}</div>
        {line(card.site.toUpperCase(), 84, 5)}
      </div>
    </AbsoluteFill>
  );
}

/** A caption word settles in this many frames: from a little big and soft to sharp (measured on Noah's picks, 2026-11-12). */
const WORD_SETTLE_FRAMES = 5;

/** Words that never carry a line: the key word of a "script" caption page is the last word that is not one of these. */
const SMALL_WORDS = new Set(["the", "a", "an", "and", "or", "but", "so", "to", "of", "in", "on", "at", "for", "with", "by", "from", "is", "are", "was", "were", "be", "been", "it", "its", "it's", "this", "that", "these", "those", "i", "you", "we", "they", "he", "she", "me", "my", "your", "our", "us", "them", "his", "her", "if", "as", "than", "then", "just", "very", "really", "here", "there", "do", "does", "did", "have", "has", "had", "can", "could", "would", "should", "will", "not", "no", "yes", "up", "out", "how", "what", "huh", "um", "uh", "like"]);
export function keyWordOf(words: string[]): number {
  const clean = words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}'$%]/gu, ""));
  for (let i = clean.length - 1; i >= 0; i--) if (clean[i].length >= 3 && !SMALL_WORDS.has(clean[i])) return i;
  return clean.length ? clean.length - 1 : -1;
}
const hexRgb = (hex: string): [number, number, number] => { const h = hex.replace("#", ""); const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h; return [parseInt(v.slice(0, 2), 16) || 0, parseInt(v.slice(2, 4), 16) || 0, parseInt(v.slice(4, 6), 16) || 0]; };
const mix = (hex: string, to: number, k: number): string => { const [r, g, b] = hexRgb(hex); const m = (c: number) => Math.round(c + (to - c) * k).toString(16).padStart(2, "0"); return `#${m(r)}${m(g)}${m(b)}`; };
/** A lighter and a darker step of the highlight colour, for the gold's top light and bottom shade. */
const lighten = (hex: string) => mix(hex, 255, 0.45);
const darken = (hex: string) => mix(hex, 0, 0.35);
/** A voiced line fades in and out over this many frames, and keeps this many after its last word, so it never clicks or clips a breath. */
const VOICE_FADE_FRAMES = 3;
const VOICE_TAIL_FRAMES = 6;

/** The track's caption style with this caption's own place, when SOCIA moved it (placement.ts captionPlaces). */
function CaptionPlaced({ style, place, family, own, children }: { style: EdlStyle; place?: CaptionPosition; family: string; /** this caption's own style, on a cut whose captions were placed (edl.captionPlaces held or own): its look, in that place */ own?: CaptionStyleId; children: (style: EdlStyle, family: string) => React.ReactNode }) {
  const placed = useMemo(() => captionStyleOf(place && place !== style.captions.position ? { ...style, captions: { ...style.captions, position: place } } : style, own, true), [style, place, own]);
  return <>{children(placed, placed.captions.preset === style.captions.preset ? family : familyFor(captionFontOf(placed)))}</>;
}

/**
 * One caption page in the cut's caption style (lib/studioClips/style.ts
 * CAPTION_STYLES): the words of the page, the spoken word marked the style's
 * way (brighter, filled, coloured, boxed or underlined with a marker), and
 * the page coming in with the style's motion. Everything is driven by the
 * frame, so the Player and the browser render agree.
 */
export function CaptionPage({ page, style: trackStyle, fontFamily: trackFamily, scriptFamily, emphasis, theme, lowerThird, override, durationInFrames, beat }: { page: TikTokPage; style: EdlStyle; fontFamily: string; /** the face the key word of a "script" page is set in; absent = the caption face */ scriptFamily?: string; /** normalised words to colour, one a line at most (lib/clipper/emphasis.ts) */ emphasis?: string[]; /** the cut's theme, for its type scale, spacing, alignment and pill colour */ theme?: Theme | null; /** a lower third is on screen: captions keep clear of it */ lowerThird?: boolean; /** the person's changes to this one caption (lib/studioClips/captionMotion.ts) */ override?: CaptionOverride; /** frames this page is on screen */ durationInFrames?: number; /** the cut's measured beat, for Beat Cutout */ beat?: Beat | null }) {
  const frame = useCurrentFrame();
  const { fps, width, durationInFrames: seqFrames } = useVideoConfig();
  // A caption styled on its own takes that style's face and colour; the track's size, position and case stay.
  const style = override?.preset && override.preset !== trackStyle.captions.preset ? withCaptionStyle(trackStyle, override.preset) : trackStyle;
  // The captions' own face and edge (lib/studioClips/style.ts captionFontOf, captionBoxOf), else the video's.
  const capFont = captionFontOf(style);
  const fontFamily = style === trackStyle ? trackFamily : familyFor(capFont);
  const nowMs = page.startMs + (frame / fps) * 1000;
  const spec = captionStyle(style.captions.preset);
  if (spec.mark === "motion") {
    return <MotionCaption page={page} durationInFrames={durationInFrames ?? seqFrames} style={style} spec={captionMotionOf(spec.id)} fontFamily={fontFamily} override={override} highlighted={emphasis} beat={beat} lowerThird={lowerThird} />;
  }
  const base0 = captionLayout(style.captions);
  const ty = theme?.typography;
  // The theme's weight, letter spacing and alignment belong to the theme's own caption style. On a style the person
  // picked instead they made every style look like the theme's (a left-set, wide-spaced "Classic"), so they are left out.
  const own = !theme || (themeById(theme.id)?.typography.captionPreset ?? style.captions.preset) === style.captions.preset;
  const tyOwn = own ? ty : undefined;
  // A lower third sits at the bottom of the safe zone: captions set low move up above it so the two never overlap.
  const base = lowerThird && base0.bottom && style.captions.position === "bottom" ? { ...base0, bottom: "38%" } : base0;
  // One word at a time reads at half again the size; a theme scales the type on top.
  const l = { ...base, fontSize: Math.round(base.fontSize * (spec.maxWords === 1 ? 1.5 : 1) * (ty?.sizeScale ?? 1) * (width / 1080)) };
  // What is around the words (lib/studioClips/style.ts captionEdgeDrawn, which the Caption edge control reads too).
  const edgeDrawn = captionEdgeDrawn(style);
  const outline = edgeDrawn === "outline";
  const hi = style.captions.highlight;
  const left = spec.id === "vox" || tyOwn?.align === "left";
  const animation: CaptionAnimation = style.captions.animation ?? spec.animation;
  // The page's entrance: a spring pop, a short rise, a fade, a bounce, letters typed in, or nothing.
  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 220, mass: 0.6 }, durationInFrames: 10 });
  const bounce = spring({ frame, fps, config: { damping: 7, stiffness: 260, mass: 0.7 }, durationInFrames: 14 });
  const pageStyle: React.CSSProperties =
    animation === "pop" ? { transform: `scale(${interpolate(enter, [0, 1], [0.6, 1])})`, opacity: Math.min(1, frame / 2) }
    : animation === "rise" ? { transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`, opacity: Math.min(1, frame / 3) }
    : animation === "fade" ? { opacity: Math.min(1, frame / 4) }
    : animation === "bounce" ? { transform: `scale(${interpolate(bounce, [0, 1], [0.5, 1])})`, opacity: Math.min(1, frame / 2) }
    : {};
  // Highlight ("colour") lays the page out at the spoken word's size and draws the other words smaller inside their
  // boxes, so the spoken word never covers the space beside it (lib/studioClips/style.ts SPOKEN_GROW). The line pitch
  // and the outline stay what they were at the style's size, so nothing moves on the frame.
  const grow = spec.mark === "colour" ? SPOKEN_GROW : 1;
  const laid = Math.round(l.fontSize * grow * 100) / 100;
  const stroke = outline ? { fontWeight: outlineWeight(capFont), WebkitTextStroke: `${Math.round(Math.max(9, Math.round(l.fontSize * 0.18)) * grow * 100) / 100}px #000`, paintOrder: "stroke fill" as const } : {};
  const tokens = page.tokens.filter((t) => t.text.trim());
  // Typewriter: the page's letters arrive a few a frame; the words before the cursor are shown, the rest held back.
  const typed = animation === "typewriter" ? Math.floor(frame * 2.5) : Infinity;
  let seen = 0;
  const pill = style.captions.box ? (theme ? `${theme.color.captionBg}b8` : "rgba(0,0,0,0.42)") : "transparent";
  // The key word of the line (a marked word, else a number) keeps the highlight colour the whole time the page is up.
  const keyWord = emphasis?.length ? emphasisIndex(tokens.map((t) => t.text), emphasis) : spec.mark === "script" ? keyWordOf(tokens.map((t) => t.text)) : -1;
  const wordColor = (i: number, fallback: string) => (i === keyWord ? hi : fallback);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center" }}>
      <div style={{ position: "absolute", ...(l.top ? { top: l.top } : { bottom: l.bottom! }), left: left ? "8%" : "6%", right: left ? "14%" : "6%", textAlign: left ? "left" : "center", ...pageStyle }}>
        <span
          style={{
            display: "inline-block", fontFamily, fontWeight: outlineWeight(capFont) === 400 ? 400 : tyOwn?.weight && tyOwn.weight >= 700 ? tyOwn.weight : 700, fontSize: laid, lineHeight: Math.round(((left ? 1.35 : 1.2) / grow) * 10000) / 10000, whiteSpace: "pre-wrap",
            textTransform: style.captions.uppercase ? "uppercase" : "none",
            letterSpacing: tyOwn?.letterSpacing ? `${tyOwn.letterSpacing}em` : undefined,
            padding: "10px 18px", borderRadius: 16, backgroundColor: pill,
            textShadow: edgeDrawn === "shadow" ? "0 2px 14px rgba(0,0,0,0.8)" : "none",
            ...stroke,
          }}
        >
          {tokens.map((t, i) => {
            const active = t.fromMs <= nowMs && t.toMs > nowMs;
            const spoken = t.toMs <= nowMs;
            // How far the marker or fill has swept across this word, 0..1.
            const sweep = active ? Math.min(1, Math.max(0, (nowMs - t.fromMs) / Math.max(80, t.toMs - t.fromMs))) : spoken ? 1 : 0;
            const full = i === 0 ? t.text.trimStart() : t.text;
            const start = seen; seen += full.length;
            if (typed <= start) return null;
            const text = typed >= seen ? full : full.slice(0, typed - start);
            if (spec.mark === "script") {
              // The hand-cut rug reels: each word slams in (big, a touch of tilt) as it is said and stays; the key
              // word is set in the script face, in gold, a size up. The pill is laid out for the whole phrase from
              // the start, so nothing jumps as words land.
              const since = (nowMs - t.fromMs + 100) / 1000 * fps;
              const landed = since >= 0;
              const k = spring({ frame: Math.max(0, since), fps, config: { damping: 14, stiffness: 190, mass: 0.7 }, durationInFrames: 14 });
              const slam = 1.55 - 0.55 * k;
              const key = i === keyWord;
              return (
                <span
                  key={`${t.fromMs}-${i}`}
                  style={{
                    display: "inline-block", whiteSpace: "pre", visibility: landed ? "visible" : "hidden",
                    opacity: Math.min(1, Math.max(0, since) / 3),
                    transform: key ? `scale(${slam}) rotate(${-6 * (1 - k)}deg)` : `scale(${slam}) translateY(${(1 - k) * 10}px)`,
                    transformOrigin: key ? "center 70%" : "center bottom",
                    ...(key ? { fontFamily: scriptFamily ?? fontFamily, fontWeight: 400, fontSize: Math.round(l.fontSize * 1.5), lineHeight: 1, padding: "0 0.08em", backgroundImage: `linear-gradient(180deg, ${lighten(hi)} 0%, ${hi} 45%, ${darken(hi)} 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", filter: `drop-shadow(0 3px 3px rgba(0,0,0,0.6)) drop-shadow(0 0 22px ${hi}${since < 24 ? "80" : "50"})` } : { color: "#fff" }),
                  }}
                >
                  {text}
                </span>
              );
            }
            if (spec.mark === "marker") {
              // Vox: a highlighter bar grows under the word as it is said and stays.
              return (
                <span key={`${t.fromMs}-${i}`} style={{ position: "relative", color: wordColor(i, "#fff"), zIndex: 1 }}>
                  <span style={{ position: "absolute", left: 0, bottom: "8%", height: "38%", width: `${sweep * 100}%`, background: hi, opacity: 0.85, zIndex: -1, borderRadius: 4 }} />
                  {text}
                </span>
              );
            }
            if (spec.mark === "box") {
              return (
                <span key={`${t.fromMs}-${i}`} style={{ display: "inline-block", color: i === keyWord && !active ? hi : "#fff", padding: "0 0.18em", margin: "0 0.1em", borderRadius: Math.round(l.fontSize * 0.18), backgroundColor: active ? hi : "transparent", transform: active ? "scale(1.06)" : "scale(1)" }}>
                  {t.text.trim()}
                </span>
              );
            }
            if (spec.mark === "fill") {
              // Karaoke: a coloured copy of the word, clipped to how much of it has been said, over the white one.
              return (
                <span key={`${t.fromMs}-${i}`} style={{ position: "relative", display: "inline-block", color: wordColor(i, "#fff"), whiteSpace: "pre" }}>
                  {text}
                  <span aria-hidden style={{ position: "absolute", left: 0, top: 0, width: `${sweep * 100}%`, overflow: "hidden", whiteSpace: "pre", color: hi }}>{text}</span>
                </span>
              );
            }
            if (spec.mark === "colour") {
              // The space before the word stays outside its box: a box drawn smaller must not shrink it.
              const lead = text.length - text.trimStart().length;
              return (
                <React.Fragment key={`${t.fromMs}-${i}`}>
                  {text.slice(0, lead)}
                  <span style={{ display: "inline-block", color: active ? hi : wordColor(i, "#fff"), transform: active ? "scale(1)" : `scale(${Math.round((1 / grow) * 10000) / 10000})` }}>{text.slice(lead)}</span>
                </React.Fragment>
              );
            }
            if (spec.mark === "bright") {
              return <span key={`${t.fromMs}-${i}`} style={{ color: wordColor(i, active ? "#fff" : "rgba(255,255,255,0.72)") }}>{text}</span>;
            }
            return <span key={`${t.fromMs}-${i}`} style={{ color: wordColor(i, "#fff") }}>{text}</span>;
          })}
        </span>
      </div>
    </AbsoluteFill>
  );
}

type Effects = ReturnType<typeof colorCorrection>[];

/**
 * One cut, with its transitions: how it comes in from the cut before and how
 * it leaves into the next (lib/studioClips/transitions.ts). Blur is a WebGL
 * effect on the video itself, so the Player and the browser render agree.
 */
/** The theme's look as WebGL effects for one frame (lib/studioClips/look.ts). */
function lookEffects(plan: LookStep[]): Effects {
  return plan.map((st) => {
    switch (st.kind) {
      case "color": return colorCorrection(st.params);
      case "vignette": return vignette({ amount: st.amount, radius: st.radius, feather: st.feather });
      case "grain": return noise({ amount: st.amount, seed: st.seed });
      case "chroma": return chromaticAberration({ amount: st.amount, angle: 0 });
      case "scanlines": return scanlines({ amount: st.amount, spacing: st.spacing });
    }
  }) as Effects;
}

function SegmentLayer({ s, index, into, out, effects, theme, softenFrom, level, children }: {
  /** the clip's measured level after its own correction (0..1): the theme's contrast keeps it where it is (look.ts holdLevel) */
  level?: number;
  s: TimelineSegment; index: number; into: TransitionKind | undefined; out: TransitionKind | undefined; effects: Effects | undefined;
  theme: Theme | null;
  /** The frame of this cut where it softens behind the ending, when it is the last one and the cut has an ending card. */
  softenFrom?: number;
  children: (p: { effects: Effects | undefined; frame: number; cssFilter?: string }) => React.ReactNode;
}) {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  const soft = softenFrom == null ? 0 : interpolate(f, [softenFrom, softenFrom + END_SOFTEN_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const look = transitionLook({ frame: f, frames: s.durationFrames, into, overlapIn: s.overlapIn, out, overlapOut: s.overlapOut });
  // Punch-ins: a continuous take steps in and back out where it would have cut (lib/studioClips/punch.ts).
  const clipSec = clipSecAt(s, f);
  const punch = s.punches?.length ? punchScaleAt(s, clipSec) : 1;
  // The cut's own motion (lib/studioClips/motion.ts): the slow move, word punches and shake, one transform with the transition's.
  const mo = motionAt(s.motion, f, s.durationFrames, clipSec, index);
  const css = transformCss({ ...mo, scale: mo.scale * look.scale * punch, x: mo.x + look.x / 100, y: mo.y + look.y / 100 });
  // The Player's video element takes no WebGL effects, so none are built there (they were made and thrown away on every frame of every shot).
  const preview = useContext(PreviewCtx);
  const fx: Effects = preview ? [] : [...(effects ?? []), ...lookEffects(lookPlan(theme?.color.grade, s.startFrame + f, width, level))];
  if (!preview && look.zoomBlur > 0.5) fx.push(zoomBlur({ amount: look.zoomBlur, samples: 16 }));
  if (!preview && look.blur > 0.5) fx.push(blur({ radius: look.blur, horizontal: look.blurAxis !== "y", vertical: look.blurAxis !== "x" }));
  if (!preview && look.noise > 0) fx.push(noise({ amount: 0.6 * look.noise, seed: f }));
  // What the CSS filter can't carry is drawn over the shot in the Player, so the preview is closer to the export:
  // the look's darkened corners and its scanlines (grain and the colour split are export only).
  const grade = preview ? theme?.color.grade : undefined;
  // The Player's video element takes no WebGL effects: the grade and a join's blur become a CSS filter there.
  const cssFilter = [lookCssFilter(theme?.color.grade, level), look.blur > 0.5 ? `blur(${Math.round(look.blur / 4)}px)` : undefined, look.zoomBlur > 0.5 ? `blur(${Math.round(look.zoomBlur / 8)}px)` : undefined].filter(Boolean).join(" ") || undefined;
  // Behind the ending the picture stays sharp (its last shot is the payoff); only the bottom darkens for the words.
  // A paper tear (lib/studioClips/transitions.ts): the incoming shot is revealed behind a torn edge that crosses the frame,
  // with a strip of paper showing along the tear.
  const tearing = look.tearing;
  return (
    <AbsoluteFill style={{ opacity: look.opacity, transform: css.transform, transformOrigin: css.transformOrigin, clipPath: tearing ? tearClip(Math.min(1, look.wipe + 0.035), 3) : undefined }}>
      {tearing ? <AbsoluteFill style={{ background: "#f3ead8", pointerEvents: "none" }} /> : null}
      <AbsoluteFill style={{ clipPath: tearing ? tearClip(look.wipe, 3) : undefined }}>
        {children({ effects: fx.length ? fx : undefined, frame: f, cssFilter })}
      </AbsoluteFill>
      {grade && grade.vignette > 0 ? <AbsoluteFill style={{ background: `radial-gradient(ellipse at center, rgba(0,0,0,0) ${Math.round((0.7 - grade.vignette * 0.15) * 70)}%, rgba(0,0,0,${Math.min(1, grade.vignette * 0.9).toFixed(2)}) 115%)`, pointerEvents: "none" }} /> : null}
      {grade && grade.scanlines > 0 ? <AbsoluteFill style={{ backgroundImage: `repeating-linear-gradient(to bottom, rgba(0,0,0,${Math.min(1, grade.scanlines * 0.6).toFixed(2)}) 0px, rgba(0,0,0,0) ${Math.max(2, Math.round((4 * width) / 1080))}px)`, pointerEvents: "none" }} /> : null}
      {look.flash > 0 ? <AbsoluteFill style={{ background: "#fff", opacity: look.flash, pointerEvents: "none" }} /> : null}
      {look.leak > 0 ? <AbsoluteFill style={{ background: "linear-gradient(115deg, rgba(255,140,40,0.95) 0%, rgba(255,232,190,1) 55%, rgba(255,110,30,0.9) 100%)", opacity: Math.min(1, look.leak * 1.05), mixBlendMode: "screen", pointerEvents: "none" }} /> : null}
      {soft > 0 && <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.25) 45%, rgba(0,0,0,0) 70%)", opacity: soft }} />}
    </AbsoluteFill>
  );
}

/**
 * The person in a cut, drawn again above a graphic scene (PersonCutout): the same move the cut under it makes
 * (its slow move, punch-ins and shake), shown only in the band at the top of the frame where the scenes sit, so
 * nothing of the second copy is seen anywhere a graphic is not.
 */
function CutoutFrame({ s, index, offset, low, full, grow, lift = 0, children }: { s: TimelineSegment; index: number; /** frames into the cut where this run starts */ offset: number; low: boolean; /** the whole frame, not just the band a card sits in (an effect scene) */ full?: boolean; /** how much larger the person is drawn, from their feet (a dolly zoom) */ grow?: number; /** how far down they are moved, in pixels (the open canvas, where they stand in the smaller picture) */ lift?: number; children: React.ReactNode }) {
  const f = useCurrentFrame() + offset;
  const { width, height } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const clipSec = clipSecAt(s, f);
  const punch = s.punches?.length ? punchScaleAt(s, clipSec) : 1;
  const mo = motionAt(s.motion, f, s.durationFrames, clipSec, index);
  const css = transformCss({ ...mo, scale: mo.scale * punch });
  const top = full ? 0 : Math.max(0, Math.round(zone.y + (low ? zone.height * 0.3 : 0) - height * 0.02));
  const band = full ? height : Math.round(height * 0.42);
  if (full && grow && grow !== 1) {
    return (
      <div style={{ position: "absolute", left: 0, top: 0, width, height, pointerEvents: "none", transform: `translateY(${lift}px) scale(${grow})`, transformOrigin: "50% 100%" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width, height, transform: css.transform, transformOrigin: css.transformOrigin }}>{children}</div>
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", left: 0, top, width, height: band, overflow: "hidden", pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: 0, top: -top, width, height, transform: css.transform, transformOrigin: css.transformOrigin }}>{children}</div>
    </div>
  );
}

/** A clip's picture inside a cut, in constant-rate pieces (a speed ramp is two or three of them). Sound stays on the first child's volume callback. */
function SegmentVideo({ s, src, effects, cssFilter, volume, muted, objectFit, style }: { s: TimelineSegment; src: string; effects: Effects | undefined; /** the look for the Player's video element (no WebGL there) */ cssFilter?: string; volume: (f: number) => number; muted: boolean; objectFit: "cover" | "fill"; style: React.CSSProperties }) {
  const preview = useContext(PreviewCtx);
  // Worked out once per shot, not per frame: a new volume function on every frame made Remotion compute the piece's
  // whole volume curve again each time.
  const pieces = useMemo(() => { let from = 0; return speedPieces(s).map((p) => { const at = from; from += p.frames; return { ...p, at, volume: (f: number) => volume(at + f) }; }); }, [s, volume]);
  if (pieces.length === 1 && pieces[0].rate === 1) {
    return <ShotVideo preview={preview} src={src} trimBefore={s.inFrame} frames={s.durationFrames} effects={effects} cssFilter={cssFilter} volume={volume} muted={muted} objectFit={objectFit} style={style} />;
  }
  return (
    <>
      {pieces.map((p, i) => (
        // Each piece after the first loads before it is due, like a shot does: a speed ramp used to hitch where the rate changes.
        <Sequence key={i} from={p.at} durationInFrames={p.frames} premountFor={i ? Math.min(PREMOUNT_FRAMES, p.at) : undefined} name={`${p.rate}x`}>
          <ShotVideo preview={preview} src={src} trimBefore={secToFrames(p.in)} frames={footageFrames(p)} playbackRate={p.rate} effects={effects} cssFilter={cssFilter} volume={p.volume} muted={muted} objectFit={objectFit} style={style} />
        </Sequence>
      ))}
    </>
  );
}

/**
 * One run of a clip at one rate, for `frames` frames of its footage. In the export: @remotion/media's decoder, frame-accurate, with the WebGL look.
 * In the Player: the browser's video element, which buffers and seeks during the shot's premount so the cut
 * lands on a drawn frame (the decoder started at the cut and left ~0.4 s of black at every join: bug 37);
 * the look is a CSS filter there, and playback pauses to buffer rather than skipping.
 */
function ShotVideo({ preview, src, trimBefore, frames, playbackRate, effects, cssFilter, volume, muted, objectFit, style }: { preview: boolean; src: string; trimBefore: number; frames: number; playbackRate?: number; effects: Effects | undefined; cssFilter?: string; volume: ((f: number) => number) | number; muted: boolean; objectFit: "cover" | "fill"; style: React.CSSProperties }) {
  if (!preview) return <Video src={src} trimBefore={trimBefore} durationInFrames={frames} playbackRate={playbackRate} effects={effects} volume={volume} muted={muted} objectFit={objectFit} style={style} />;
  return <Html5Video src={src} trimBefore={trimBefore} trimAfter={trimBefore + frames} playbackRate={playbackRate} volume={volume} muted={muted} pauseWhenBuffering style={{ ...style, objectFit, filter: cssFilter }} />;
}

/** A B-roll shot over the picture: in and out over 4 frames, with the theme's look. */
function BrollLayer({ frames, theme, children }: { frames: number; theme: Theme | null; children: (fx: Effects | undefined) => React.ReactNode }) {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  const op = Math.min(1, (f + 1) / 4, (frames - f) / 4);
  const fx = lookEffects(lookPlan(theme?.color.grade, f, width));
  return <AbsoluteFill style={{ opacity: Math.max(0, op) }}>{children(fx.length ? fx : undefined)}</AbsoluteFill>;
}

/** Black bars top and bottom (the Cinematic theme). */
function Letterbox({ px }: { px: number }) {
  if (px <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: px, background: "#000" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: px, background: "#000" }} />
    </AbsoluteFill>
  );
}

/** A thin bar along the bottom that fills as the video plays (a theme's progress bar). */
function ProgressBar({ total, color }: { total: number; color: string }) {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  const h = Math.max(4, Math.round((8 * width) / 1080));
  return (
    <AbsoluteFill style={{ pointerEvents: "none", justifyContent: "flex-end" }}>
      <div style={{ height: h, width: "100%", background: "rgba(255,255,255,0.18)" }}>
        <div style={{ height: "100%", width: `${Math.min(100, (f / Math.max(1, total - 1)) * 100)}%`, background: color }} />
      </div>
    </AbsoluteFill>
  );
}

/**
 * The lower third: a name and a line under it, bottom-left inside the safe
 * zone, in the theme's style (a dark tag, an accent pill, or a bar with an
 * accent edge). It slides in over 8 frames and stays.
 */
function LowerThird({ name, line, theme, fontFamily }: { name: string; line: string; theme: Theme; fontFamily: string }) {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const k = spring({ frame: f, fps, config: { damping: 18, stiffness: 180 }, durationInFrames: 10 });
  const s = width / 1080;
  const kind = theme.layout.lowerThird;
  if (kind === "none" || (!name && !line)) return null;
  const base: React.CSSProperties = { position: "absolute", left: zone.x, bottom: height - (zone.y + zone.height), maxWidth: zone.width * 0.8, fontFamily, color: "#fff", transform: `translateX(${(1 - k) * -40}px)`, opacity: Math.min(1, f / 4) };
  const nameStyle: React.CSSProperties = { fontSize: 40 * s, fontWeight: 700, lineHeight: 1.15 };
  const lineStyle: React.CSSProperties = { fontSize: 28 * s, fontWeight: 600, opacity: 0.85, lineHeight: 1.2 };
  if (kind === "bar") {
    return (
      <div style={{ ...base, borderLeft: `${Math.round(10 * s)}px solid ${theme.color.accent}`, paddingLeft: 22 * s, textShadow: "0 2px 14px rgba(0,0,0,0.7)" }}>
        {name && <div style={nameStyle}>{name}</div>}
        {line && <div style={lineStyle}>{line}</div>}
      </div>
    );
  }
  const fill = kind === "pill" ? theme.color.accent : "rgba(0,0,0,0.72)";
  const color = kind === "pill" ? readable(theme.color.accent) : "#fff";
  return (
    <div style={{ ...base, background: fill, color, padding: `${12 * s}px ${22 * s}px`, borderRadius: kind === "pill" ? 999 : 12 * s }}>
      {name && <div style={nameStyle}>{name}</div>}
      {line && <div style={lineStyle}>{line}</div>}
    </div>
  );
}

const readable = (hex: string): string => { const n = parseInt(hex.slice(1), 16); const l = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); return l > 150 ? "#000" : "#fff"; };

/** A camcorder corner: REC with a blinking dot and the running time (the Retro theme). Never an invented date. */
function DateStamp({ fontFamily, color, hideFrames }: { fontFamily: string; color: string; /** frame ranges a text line is up: the stamp steps aside so the two never overlap */ hideFrames: [number, number][] }) {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const s = width / 1080;
  const t = f / FPS;
  if (hideFrames.some(([a, b]) => f >= a - 2 && f < b + 2)) return null;
  const mm = String(Math.floor(t / 60)).padStart(2, "0"), ss = String(Math.floor(t % 60)).padStart(2, "0");
  return (
    <div style={{ position: "absolute", left: zone.x, top: zone.y, fontFamily, color, fontSize: 36 * s, letterSpacing: "0.08em", textShadow: "0 2px 10px rgba(0,0,0,0.8)", display: "flex", alignItems: "center", gap: 14 * s }}>
      <span style={{ width: 18 * s, height: 18 * s, borderRadius: "50%", background: "#ff2a2a", opacity: Math.floor(f / 15) % 2 ? 1 : 0.25 }} />
      REC {mm}:{ss}
    </div>
  );
}

/** A small brand mark in the top-right corner, inside the safe zone. */
function Watermark({ url }: { url: string }) {
  const { width, height } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const size = Math.round(88 * (width / 1080));
  return <Img src={url} style={{ position: "absolute", right: width - (zone.x + zone.width), top: zone.y, width: size, height: size, objectFit: "contain", opacity: 0.85 }} pauseWhenLoading />;
}

/** The cut's logo in the top-right corner, inside the safe zone; it steps aside for the ending. */
export function LogoCorner({ src, until }: { src: string; until: number }) {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const zone = useSafeZone(width, height);
  const size = Math.round(120 * (width / 1080));
  const opacity = interpolate(f, [0, 8, until - 6, until], [0, 0.92, 0.92, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <Img src={src} style={{ position: "absolute", right: width - (zone.x + zone.width), top: zone.y, width: size, height: size, objectFit: "contain", objectPosition: "right top", opacity }} />;
}

/**
 * The logo on the ending. With an ending card it lands above the card's lines; on its own the picture
 * dims and the logo lands in the middle with the brand's name under it and a rule drawn in the accent.
 */
export function LogoEnding({ src, name, accent, withCard, fontFamily }: { src: string; name?: string; accent: string; withCard: boolean; fontFamily: string }) {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const s = width / 1080;
  const land = spring({ frame: f - 2, fps, config: { damping: 13, stiffness: 150 }, durationInFrames: 18 });
  const seen = Math.min(1, Math.max(0, (f - 2) / 4));
  if (withCard) {
    const size = 230 * s;
    return <Img src={src} style={{ position: "absolute", left: (width - size) / 2, top: height * 0.16, width: size, height: size, objectFit: "contain", opacity: seen, transform: `translateY(${(1 - land) * -30 * s}px) scale(${0.7 + 0.3 * land})` }} />;
  }
  const size = 380 * s;
  const rule = interpolate(f, [12, 26], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ backgroundColor: "#000", opacity: interpolate(f, [0, 10], [0, 0.62], { extrapolateRight: "clamp" }) }} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", paddingBottom: "6%" }}>
        <Img src={src} style={{ width: size, height: size, objectFit: "contain", opacity: seen, transform: `scale(${0.6 + 0.4 * land})` }} />
        <div style={{ marginTop: 34 * s, width: 220 * s * rule, height: Math.max(3, Math.round(7 * s)), borderRadius: 999, backgroundColor: accent }} />
        {name && <div style={{ marginTop: 30 * s, fontFamily, fontWeight: 800, fontSize: 62 * s, letterSpacing: `${0.06 * 62 * s}px`, textTransform: "uppercase", color: "#fff", textAlign: "center", maxWidth: "84%", opacity: interpolate(f, [16, 26], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), transform: `translateY(${interpolate(f, [16, 26], [16, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) * s}px)` }}>{name}</div>}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

/** The person over an effect: for a dolly zoom they grow toward the camera while the effect is in. */
function FxPerson({ span, at, children }: { span: SceneSpan; /** frames into the scene where this run starts */ at: number; children: (share: number) => React.ReactNode }) {
  const f = useCurrentFrame() + at;
  const { fps } = useVideoConfig();
  return <>{children(fxShare(f, span.durationInFrames, fps))}</>;
}

/** Split screen: while a graphic scene holds the top of the frame, the picture sits lower so the person stays in view under the panel. */
function PictureShift({ spans, effects, skin, focus, children }: { spans: SceneSpan[]; /** effect scenes that move the picture itself (frame pop, pull-out reveal) */ effects: SceneSpan[]; /** the split screen's look: where the picture sits under the field */ skin: SplitSkinId | undefined; /** where the person's face is in the picture, top to bottom, when the cut was looked at */ focus: number | undefined; children: React.ReactNode }) {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const fxNow = effects.find((sp) => f >= sp.from && f < sp.from + sp.durationInFrames);
  const p = fxNow ? pictureFx(fxNow.scene.fx, fxShare(f - fxNow.from, fxNow.durationInFrames, fps), width, height) : null;
  const share = p ? 0 : spans.reduce((m, sp) => (f >= sp.from && f < sp.from + sp.durationInFrames ? Math.max(m, splitShare(f - sp.from, sp.durationInFrames, fps)) : m), 0);
  const look = skinOf(skin);
  const win = pictureWindow(look, share, width, height, focus);
  // A hard landing shakes the picture for a moment.
  const hit = effects.find((sp) => fxShakes(sp.scene.fx) && f >= sp.from + 4 && f < sp.from + 4 + fps / 2);
  const shake = hit && !p ? landingShake((f - hit.from - 4) / fps) : null;
  // The same three boxes whatever is happening, so the shots inside are never mounted again when a scene starts:
  // the ground, the box the picture is clipped to, and the full-size picture moved inside that box.
  return (
    <AbsoluteFill style={p ? { backgroundColor: p.ground ?? "#0b0c10" } : share ? { backgroundColor: look.bg } : undefined}>
      <div style={p ? { position: "absolute", left: 0, top: 0, width, height, transform: p.transform, borderRadius: p.radius, overflow: "hidden" } : { position: "absolute", ...win.box, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: p ? 0 : win.inner.left, top: p ? 0 : win.inner.top, width, height, ...(shake ? { transform: `translate(${(shake.x * width) / 1080}px, ${(shake.y * width) / 1080}px) scale(${1 + 0.03 * shake.k})` } : {}) }}>{children}</div>
      </div>
    </AbsoluteFill>
  );
}

const ClipCompositionView: React.FC<ClipCompositionProps> = ({ edl, sources, captionsOn, ranking, captionWords, emphasis, finishOn, musicUrl, voiceUrls, cleanAudio, safeZoneGuide, watermarkUrl, preview, beat }) => {
  const { fps, width, height } = useVideoConfig();
  const style = edl.style ?? LEGACY_STYLE;
  // The cut's theme with the person's overrides (lib/studioClips/themes): the look, the overlays, the caption type.
  const theme = useMemo(() => resolveTheme(edl), [edl]);
  const bars = letterboxPx(theme?.color.grade, height);
  const hasLowerThird = Boolean(theme && theme.layout.lowerThird !== "none" && edl.lowerThird && (edl.lowerThird.name || edl.lowerThird.line));
  const fontFamily = useMemo(() => familyFor(style.font), [style.font]);
  // The captions may be set in a face of their own (a caption style or caption font picked on top); it loads with the cut.
  const capFont = captionFontOf(style);
  const captionFamily = useMemo(() => familyFor(capFont), [capFont]);
  // The theme's second face (the key word of a "script" caption page, the ending's line): loaded with the cut's own.
  // The "Script key word" caption style promises a script face on any cut, so it brings one when the theme has none.
  const usesScript = style.captions.preset === "script" || Object.values(edl.captionOverrides ?? {}).some((o) => o.preset === "script");
  const scriptFont = (theme?.typography.scriptFont ?? (usesScript ? "kaushan" : undefined)) as FontId | undefined;
  const scriptFamily = useMemo(() => (scriptFont ? familyFor(scriptFont) : undefined), [scriptFont]);
  useEffect(() => {
    if (!scriptFont) return;
    const handle = delayRender(`font ${scriptFont}`, { timeoutInMilliseconds: 30_000 });
    loadEditorFont(scriptFont).catch(() => null).finally(() => continueRender(handle));
  }, [scriptFont]);
  // Captions and the lower third are DOM text: the frame waits for the face so no frame is painted in a fallback.
  useEffect(() => {
    const handle = delayRender(`font ${style.font}`, { timeoutInMilliseconds: 30_000 });
    loadEditorFont(style.font).catch(() => null).finally(() => continueRender(handle));
  }, [style.font]);
  // A caption styled on its own may be set in another face: those load with the cut too.
  const overrideFonts = useMemo(() => Array.from(new Set([capFont, ...Object.values(edl.captionOverrides ?? {}).flatMap((o) => (o.preset ? [captionFontOf(withCaptionStyle(style, o.preset))] : []))])).filter((f) => f !== style.font).join(","), [edl.captionOverrides, style, capFont]);
  // The first frame waits for every face the cut opens with, from the first render: an effect runs only after it, so
  // the export could draw frame 0 before the font was even asked for (founder ad rerun, 2026-12-14: the first caption,
  // "IF", in the browser's default serif and every later one in the cut's sans). The effects keep later changes.
  useState(() => {
    const handle = delayRender("fonts for the first frame", { timeoutInMilliseconds: 30_000 });
    const faces = Array.from(new Set([style.font, capFont, ...(scriptFont ? [scriptFont] : []), ...(overrideFonts ? overrideFonts.split(",") : [])]));
    Promise.all(faces.map((f) => loadEditorFont(f as FontId).catch(() => null))).finally(() => continueRender(handle));
    return handle;
  });
  useEffect(() => {
    if (!overrideFonts) return;
    const handle = delayRender(`caption fonts ${overrideFonts}`, { timeoutInMilliseconds: 30_000 });
    Promise.all(overrideFonts.split(",").map((f) => loadEditorFont(f as FontId).catch(() => null))).finally(() => continueRender(handle));
  }, [overrideFonts]);
  // Shots that change during the cut (the AI Clipper): the picture for this frame on its path.
  const pathBox = (s: { clipId: string; frame?: SegmentFrame }, local: number) => {
    const src = sources[s.clipId];
    if (ranking && src?.width && src?.height) return rankingBox(src.width, src.height, width, height, ranking.items.length, s.frame?.path ? viewAt(s.frame.path, local / FPS).c : 0.5);
    return s.frame?.path && src?.width && src?.height ? viewBox(src.width, src.height, width, height, viewAt(s.frame.path, local / FPS)) : null;
  };
  const box = (s: { clipId: string; frame?: { zoom: number; x: number; y: number } }) => videoBox(sources[s.clipId]?.width ?? null, sources[s.clipId]?.height ?? null, width, height, s.frame);
  const tl = useMemo(() => timeline(edl), [edl]);
  // Measured balance, expressed as attenuation so no clip is pushed above unity; a raise larger than
  // SPEECH_CUT_DB is not taken out of the others (that pulled a voice down 8 dB to lift a quiet clip).
  const maxGain = useMemo(() => Math.min(SPEECH_CUT_DB, Math.max(0, ...tl.segments.map((s) => s.gainDb))), [tl]);
  // The brand's own spelling in the captions ("SOCIA", not the transcript's "Socia"; lib/studioClips/oneClip.ts).
  const words = useMemo(() => Object.fromEntries(Object.values(sources).map((s) => [s.clipId, edl.spellings?.length && s.words ? s.words.map((w) => ({ ...w, text: respell(w.text, edl.spellings!) })) : s.words])), [sources, edl.spellings]);
  // With a soundtrack, the clips' own sound plays at the level the person chose for it.
  const music = edl.soundtrack && musicUrl ? edl.soundtrack : null;
  // The clips' own sound over the whole cut (edl.audioMix.original) comes on top of the soundtrack's level for it.
  const original = (music ? music.originalVolume : 1) * originalLevel(edl.audioMix);
  // The soundtrack's fades, when the person or Tell SOCIA set them (audioMix.music); else 0.2 s in and 0.8 s out.
  const musicFadeIn = edl.audioMix?.music?.fadeIn != null ? Math.round(edl.audioMix.music.fadeIn * FPS) : MUSIC_FADE_IN;
  const musicFadeOut = edl.audioMix?.music?.fadeOut != null ? Math.round(edl.audioMix.music.fadeOut * FPS) : MUSIC_FADE_OUT;
  const finish = finishOn === false ? undefined : edl.finish;
  // The ending card shows when the theme has an outro (or the cut has no theme).
  const card = edl.endCard && (!theme || theme.layout.outro !== "none") ? edl.endCard : null;
  // The ending's font (the one it is drawn in, lib/studioClips/endCardLook.ts endCardFace) starts loading with the
  // video, not when the card is due (a first play hitched at the card).
  const endFace = card ? endCardFace(card, style, theme?.layout.outro === "lockup") : null;
  useEffect(() => { if (endFace) void loadEditorFont(endFace).catch(() => null); }, [endFace]);
  // One effect instance per graded clip, so the WebGL program isn't rebuilt every frame.
  // The level each clip sits at before the theme's contrast (look.ts clipLevel).
  const levelOf = (clipId: string): number | undefined => clipLevel(finish, sources[clipId], clipId);
  const effects = useMemo(() => {
    if (!finish || finish.look === "off") return {} as Record<string, ReturnType<typeof colorCorrection>[]>;
    return Object.fromEntries(Object.entries(finish.grades).map(([id, g]) => [id, [colorCorrection(g.params)]]));
  }, [finish]);
  // Each caption style sets its own words per page and page length (lib/studioClips/style.ts).
  const capSpec = captionStyle(style.captions.preset);
  const pageWords = captionWords ?? capSpec.maxWords;
  const pageMs = capSpec.pageMs;
  // One text at a time: the captions step aside while a designed line or the ending card is up.
  const cardFrom = card ? tl.durationFrames - END_FRAMES + END_SOFTEN_FRAMES : Infinity;
  // A theme whose lines are live type at the top (Showroom's "letters") keeps the captions up under them: the
  // words are the edit there, and a line over the first sentence must not take them away (rug reel, 2026-11-14).
  // The Editorial theme's captions sit lower left, away from any line, so they stay up there too.
  const linesClearCaptions = theme?.typography.titleAnimation !== "letters" && theme?.typography.captionPreset !== "vox";
  const pages = useMemo(() => (captionsOn ? clearOfText(captionPages(edl, words, fps, pageMs, pageWords), linesClearCaptions ? edl : { text: [] }, fps, cardFrom) : []), [edl, words, captionsOn, fps, pageMs, pageWords, cardFrom, linesClearCaptions]);
  // Graphic scenes (lib/studioClips/scenes.ts): each sits where the word it is anchored to is now.
  const scenes = useMemo(() => sceneSpans(edl, words, fps), [edl, words, fps]);
  // With the scenes behind the person: the stretch of each cut a scene runs over, where the person is drawn again on top.
  // Effect scenes (lib/studioClips/sceneFx.ts) are drawn by EffectLayer; the rest are cards.
  const usable = (sp: SceneSpan) => tl.segments.every((s) => {
    if (sp.from >= s.startFrame + s.durationFrames || sp.from + sp.durationInFrames <= s.startFrame) return true;
    const srcOf = sources[s.clipId];
    return Boolean(srcOf?.width && srcOf?.height) && !s.frame?.path && !effects[s.clipId]?.length && (!s.motion?.speed || s.motion.speed.rate === 1);
  });
  // An effect that needs the person in front is left out where they cannot be cut out (it would cover them).
  const fxSpans = scenes.filter((sp) => sp.scene.kind === "effect" && sp.scene.fx && (!fxNeedsPerson(sp.scene.fx) || usable(sp)));
  const cards = scenes.filter((sp) => sp.scene.kind !== "effect");
  // Title lines are never drawn over a graphic or another line in their place, and end when the ending card comes on (lineClear.ts): the
  // check repairs the saved cut; this holds for a cut saved before it or changed since. Only what is drawn here counts.
  const livePages = pages.length > 0;
  const busyKey = JSON.stringify([...cards, ...fxSpans].map((sp) => ({ at: sp.from / fps, end: (sp.from + sp.durationInFrames) / fps })));
  const lines = useMemo(() => linesClearOfGraphics(endBeforeCard(edl.text, cardTime(edl)), JSON.parse(busyKey) as { at: number; end: number }[], linePlace(edl, livePages), true), [edl, busyKey, livePages]);
  const lined = useMemo(() => ({ ...edl, text: lines }), [edl, lines]);
  // What is drawn: the same pages, but a quickly said word keeps its caption (captionClear.ts; the line above is pinned).
  const shown = useMemo(() => (captionsOn ? clearOfLines(captionPages(edl, words, fps, pageMs, pageWords), linesClearCaptions ? lined : { text: [] }, fps, cardFrom) : []), [edl, lined, words, captionsOn, fps, pageMs, pageWords, cardFrom, linesClearCaptions]);
  // A caption whose words a graphic on screen already shows is left out: the same words are never stacked twice.
  // Effects count too (founder ad rerun, 2026-12-14: "Expensive agencies" on a card pair and again in the captions),
  // except those that type or spell their words out: the caption carries them until they are written.
  // Where SOCIA places the captions (placeShots.ts): one place a shot, off the face, worked out from this cut as it is now.
  const places = useMemo(() => heldPlaces(edl, Object.values(sources), words), [edl, sources, words]);
  const unshown = clearOfCards(clearOfShown(shown, [...cards, ...fxSpans.filter((sp) => !TYPED_FX.has(sp.scene.fx!))].map((sp) => ({ from: sp.from, to: sp.from + sp.durationInFrames, text: shownWords(sp.scene) }))), edl, words, places);
  // Reduced motion, in the Player only: graphic cards are drawn landed. The export never reads it, so it draws as before.
  const still = Boolean(preview) && typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Covered footage (oneClip.ts) is never drawn again as a person cut out of it, in front of a graphic.
  const coverFrames = coverSpans(edl, tl).map((c) => [Math.floor(c.at * fps), Math.ceil(c.end * fps)] as const);
  const uncovered = (c: CutoutSpan) => !coverFrames.some(([a, b]) => c.from < b && c.from + c.frames > a);
  const fxCutouts = cutoutSpans(fxSpans.filter((sp) => sp.scene.fx && fxNeedsPerson(sp.scene.fx)), tl.segments).filter(uncovered);
  const split = Boolean(edl.scenesSplit);
  const cutouts = useMemo(() => (edl.scenesBehind && !split ? cutoutSpans(scenes.filter((sp) => sp.scene.kind !== "effect"), tl.segments).filter(uncovered) : []), [edl.scenesBehind, split, scenes, tl, coverFrames.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const logo = edl.logo;
  // With ducking on, the music sits low under speech and comes up between (lib/studioClips/musicDuck.ts).
  const layersDuck = Boolean(edl.audioMix?.layers.some((l) => l.duck));
  const spoken = useMemo(() => (music?.duck || layersDuck ? speechSpans(edl, words) : []), [music?.duck, layersDuck, edl, words]);
  // A voiceover (lib/studioClips/voiceover.ts): its voiced lines play where they sit, and the
  // clips' own sound and the music dip under it.
  const voice = edl.voiceover?.on && voiceUrls ? edl.voiceover : null;
  const voiced = useMemo(() => (voice ? voice.lines.filter((l) => l.path && voiceUrls?.[l.path] && l.dur && l.at < tl.durationSec) : []), [voice, voiceUrls, tl.durationSec]);
  const voiceSp = useMemo(() => (voiced.length ? voiceSpans(voice, tl.durationSec) : []), [voiced, voice, tl.durationSec]);
  const underVoiceover = (t: number) => (voiceSp.length ? duckLevel(t, voiceSp, UNDER_VOICEOVER) : 1);

  return (
    <PreviewCtx.Provider value={Boolean(preview)}>
    <ZoneCtx.Provider value={zoneIdOf(edl)}>
    <AbsoluteFill style={{ backgroundColor: "#000", fontFamily }}>
      <PictureShift spans={split ? cards : NO_SPANS} effects={fxSpans} skin={edl.scenesSkin} focus={edl.scenesFocus}>
      {tl.segments.map((s, i) => {
        const src = sources[s.clipId];
        if (!src) return null;
        const gain = dbToGain(s.gainDb - maxGain);
        const sound = finish?.sound ? finish.sounds[s.clipId] : undefined;
        const next = tl.segments[i + 1];
        // Noise reduction is for voices: a shot with no one talking keeps its real sound, the sizzle and the clatter
        // the cleaning filter would cut (Noah, 2026-12-11).
        const cleaned = edl.cleanSound && src.words?.length ? cleanAudio?.[s.clipId] : undefined;
        // An L-cut (s.voiceTail): this shot's voice runs on over the next shot, so its sound doesn't fade
        // out at the cut, and the next shot's own sound sits low under it.
        const tailFrames = s.voiceTail && next ? Math.min(secToFrames(s.voiceTail), next.durationFrames) : 0;
        const prevTail = i ? tl.segments[i - 1] : null;
        const underFrames = prevTail?.voiceTail ? Math.min(secToFrames(prevTail.voiceTail), s.durationFrames) : 0;
        const envelope = (f: number) => (tailFrames ? Math.min(1, (f + 1) / EDGE_FADE_FRAMES) : edgeEnvelope(f, s.durationFrames));
        const gainAt = (t: number) => (sound ? dbToGain(gainAtDb(sound, t)) : Math.min(1, gain)) * (s.volume ?? 1) * original;
        const level = (f: number) => gainAt(s.in + f / FPS) * envelope(f) * underVoice(f, underFrames) * transitionSound(f, s.durationFrames, s.overlapIn, s.overlapOut) * underVoiceover(s.startSec + f / FPS);
        // premountFor: the Player loads the next shot before it is on screen. Without it the shot started
        // loading as the transition began, so it arrived late and the join stuttered. A render ignores it.
        return (
          <React.Fragment key={s.id}>
            <Sequence from={s.startFrame} durationInFrames={s.durationFrames} premountFor={PREMOUNT_FRAMES} name={`${s.role} · clip ${src.position + 1}`}>
              <SegmentLayer s={s} index={i} into={i ? s.transition : undefined} out={next?.transition} effects={effects[s.clipId]} theme={theme} level={levelOf(s.clipId)} softenFrom={card && !next ? Math.max(0, s.durationFrames - END_FRAMES) : undefined}>
                {({ effects: fx, frame: local, cssFilter }) => (
                  <SegmentVideo
                    s={s}
                    cssFilter={cssFilter}
                    // The stabilized copy when the cut asks for one and it has been made (lib/studioClips/stabilize.ts).
                    src={(s.stabilize && src.stable?.[s.stabilize.strength]) || src.url}
                    effects={fx}
                    // Cleanup on: the measured gain curve (it may lift quiet sound; its peaks were measured
                    // to stay under -1 dBFS). Off: the Phase B balance, as attenuation only. Sound crossfades
                    // with the picture through a transition.
                    // With the noise reduced, the clip's own sound is replaced by the cleaned track below.
                    volume={cleaned ? () => 0 : level}
                    muted={Boolean(cleaned)}
                    // Cover the frame, never letterboxed: sized to the footage's own aspect and the
                    // person's reframe (videoBox), or centred cover when the size isn't known.
                    objectFit={box(s) ? "fill" : "cover"}
                    style={pathBox(s, local) ?? box(s) ?? { width: "100%", height: "100%" }}
                  />
                )}
              </SegmentLayer>
              {cleaned && <Audio src={cleaned} trimBefore={s.inFrame} durationInFrames={s.durationFrames} volume={level} />}
            </Sequence>
            {tailFrames > 0 && (
              <Sequence from={s.startFrame + s.durationFrames} durationInFrames={tailFrames} premountFor={PREMOUNT_FRAMES} name="voice carries over">
                <Audio src={cleaned ?? src.url} trimBefore={s.inFrame + s.durationFrames} durationInFrames={tailFrames} volume={(f) => gainAt(s.out + f / FPS) * voiceTailEnvelope(f, tailFrames)} />
              </Sequence>
            )}
          </React.Fragment>
        );
      })}
      {theme?.audio.sfx && tl.segments.slice(1).map((s) => (
        // A whoosh on every join (the Energetic theme): starts a few frames before the cut so the sound lands on it.
        <Sequence key={`sfx-${s.id}`} from={Math.max(0, s.startFrame - SFX_LEAD_FRAMES)} durationInFrames={SFX_FRAMES} name="cut sound">
          <Audio src={SFX_WHOOSH} volume={SFX_LEVEL} />
        </Sequence>
      ))}
      {theme?.audio.pops && [...lines.filter((t) => t.text.trim()).map((t) => ({ id: t.id, at: secToFrames(t.at) })), ...(card ? [{ id: "ending", at: Math.max(0, tl.durationFrames - END_FRAMES + END_SOFTEN_FRAMES + 4) }] : [])].map((p) => (
        // A soft pop as a line or the ending lands (the hand-cut rug reels): a short sine, made with ffmpeg.
        <Sequence key={`pop-${p.id}`} from={p.at} durationInFrames={POP_FRAMES} name="pop">
          <Audio src={SFX_POP} volume={POP_LEVEL} />
        </Sequence>
      ))}
      {/* Footage that must not be seen (the person asked, or nobody could use it while they talk): covered while the
          voice plays on, directly over the shots, under b-roll (which replaces the picture there), every text line, graphic and caption (oneClip.ts). */}
      {coverSpans(edl, tl).map((c) => {
        const from = Math.max(0, Math.floor(c.at * fps)), frames = Math.ceil(c.end * fps) - from;
        // The cover wipes up over the frames before it (footage that may be seen), so it is whole from its first
        // covered frame; none where the picture before it is a cover too, at the cut's start, or with motion reduced.
        const wipe = !still && from >= COVER_WIPE && !coverFrames.some(([a, b]) => a < from - 1 && b > from - COVER_WIPE) ? COVER_WIPE : 0;
        return frames > 0 ? (
          <Sequence key={c.id} from={from - wipe} durationInFrames={frames + wipe} name="cover over unusable footage">
            <CoverLayer accent={theme?.color.accent ?? style.accent} wipe={wipe} />
            {wipe > 0 && edl.scenesSound ? <Sequence durationInFrames={Math.ceil(sfxOf("whoosh").dur * fps) + 2} name="cover sound"><Audio src={sfxOf("whoosh").file} volume={SCENE_SOUND_LEVEL} /></Sequence> : null}
          </Sequence>
        ) : null;
      })}
      {(edl.broll ?? []).map((b) => {
        const src = sources[b.clipId];
        const frames = Math.max(1, secToFrames(b.out - b.in));
        if (!src) return null;
        return (
          <Sequence key={b.id} from={secToFrames(b.at)} durationInFrames={frames} premountFor={PREMOUNT_FRAMES} name={`b-roll · clip ${src.position + 1}`}>
            <BrollLayer frames={frames} theme={theme}>
              {(fx) => <ShotVideo preview={Boolean(preview)} src={src.url} trimBefore={secToFrames(b.in)} frames={frames} effects={fx} cssFilter={lookCssFilter(theme?.color.grade)} muted volume={0} objectFit={box(b) ? "fill" : "cover"} style={box(b) ?? { width: "100%", height: "100%" }} />}
            </BrollLayer>
          </Sequence>
        );
      })}
      </PictureShift>
      {/* A wall of clips over the start of the cut, when the reference is built that way (lib/studioClips/grid.ts): each tile
          is one of the project's clips from its own in point, muted; the cut underneath keeps the sound. */}
      {edl.grid && (() => {
        const g = edl.grid;
        const frames = Math.min(tl.durationFrames, Math.max(1, secToFrames(g.sec)));
        const gap = Math.round(edl.width * 0.008);
        return (
          <Sequence from={0} durationInFrames={frames} name={`grid · ${g.cols} by ${g.rows}`}>
            <AbsoluteFill style={{ background: "#000", display: "grid", gridTemplateColumns: `repeat(${g.cols}, 1fr)`, gridTemplateRows: `repeat(${g.rows}, 1fr)`, gap, padding: gap }}>
              {g.tiles.map((t, k) => {
                const src = sources[t.clipId];
                // A tile never runs past its clip: a short clip holds its last frame rather than going black.
                const tileFrames = src ? Math.max(1, Math.min(frames, secToFrames(Math.max(0.2, src.durationSec - t.in)))) : 0;
                return (
                  <div key={k} style={{ position: "relative", overflow: "hidden", minWidth: 0, minHeight: 0 }}>
                    {src && <ShotVideo preview={Boolean(preview)} src={src.url} trimBefore={secToFrames(t.in)} frames={tileFrames} effects={undefined} cssFilter={lookCssFilter(theme?.color.grade)} muted volume={0} objectFit="cover" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />}
                  </div>
                );
              })}
            </AbsoluteFill>
          </Sequence>
        );
      })()}
      {bars > 0 && <Letterbox px={bars} />}
      {theme?.layout.progressBar && <ProgressBar total={tl.durationFrames} color={theme.color.accent} />}
      {hasLowerThird && theme && edl.lowerThird && (
        <Sequence from={secToFrames(0.4)} durationInFrames={Math.max(1, tl.durationFrames - secToFrames(0.4))} name="lower third">
          <LowerThird name={edl.lowerThird.name} line={edl.lowerThird.line} theme={theme} fontFamily={fontFamily} />
        </Sequence>
      )}
      {theme?.layout.dateStamp && <Sequence from={0} durationInFrames={tl.durationFrames} name="rec"><DateStamp fontFamily={fontFamily} color={theme.color.text} hideFrames={lines.filter((t) => t.text.trim()).map((t) => [secToFrames(t.at), secToFrames(t.end)] as [number, number])} /></Sequence>}
      {logo?.corner
        ? <Sequence from={0} durationInFrames={tl.durationFrames} name="logo"><LogoCorner src={logo.src} until={logo.ending ? Math.max(8, tl.durationFrames - LOGO_END_FRAMES) : tl.durationFrames + 99} /></Sequence>
        : theme?.layout.watermark && watermarkUrl && <Watermark url={watermarkUrl} />}
      {edl.stopwatch && <Sequence from={0} durationInFrames={tl.durationFrames} name="stopwatch"><StopwatchCorner stopwatch={edl.stopwatch} quiet={tl.segments.filter((s) => s.volume !== 0 && (sources[s.clipId]?.words ?? []).some((w) => w.endMs / 1000 > s.in && w.startMs / 1000 < s.out)).map((s) => [s.startSec, s.startSec + s.durationFrames / FPS] as [number, number])} stopSec={stopwatchStopSec(tl.segments.length > 1 ? tl.segments[tl.segments.length - 1].startSec : null, tl.durationSec)} fontFamily={fontFamily} accent={theme?.color.accent ?? style.accent} dodge={lines.filter((t) => t.text.trim() && (t.slot ?? (isTextPresetId(t.presetId) ? TEXT_PRESETS[t.presetId].slot : presetForRole(t.role).slot)) === "top").map((t) => [secToFrames(t.at), secToFrames(t.end)] as [number, number])} /></Sequence>}
      {music && (
        <Sequence from={0} durationInFrames={tl.durationFrames} name="soundtrack">
          <Audio
            src={musicUrl!}
            // This video's part of the sound (Soundtrack.startSec): it plays from there.
            trimBefore={music.startSec ? Math.round(music.startSec * fps) : undefined}
            volume={(f) => music.musicVolume * Math.min(music.duck && spoken.length ? duckLevel(f / fps, spoken) : 1, underVoiceover(f / fps)) * Math.min(1, musicFadeIn > 0 ? f / musicFadeIn : 1, musicFadeOut > 0 ? (tl.durationFrames - f) / musicFadeOut : 1)}
          />
        </Sequence>
      )}
      {voice && voiced.map((l) => {
        const from = secToFrames(l.at);
        const frames = Math.max(1, Math.min(secToFrames(l.dur ?? 0) + VOICE_TAIL_FRAMES, tl.durationFrames - from));
        return (
          <Sequence key={l.id} from={from} durationInFrames={frames} premountFor={PREMOUNT_FRAMES} name={`voiceover · ${l.id}`}>
            <Audio src={voiceUrls![l.path!]} volume={(f) => voice.volume * Math.min(1, (f + 1) / VOICE_FADE_FRAMES, (frames - f) / VOICE_FADE_FRAMES)} />
          </Sequence>
        );
      })}
      <AudioLayers mix={edl.audioMix} fps={fps} cutFrames={tl.durationFrames} speech={spoken} base={(t) => (music ? music.musicVolume * Math.min(music.duck && spoken.length ? duckLevel(t, spoken) : 1, underVoiceover(t)) : 0) + (voice && voiceSp.some((v) => t >= v.start && t < v.end) ? voice.volume : 0)} />
      {lines.filter((t) => t.text.trim()).map((t) => (
        // premountFor: the line's image is drawn before it is due. Without it the Player paused about 170 ms
        // the moment a line came on ("sliced to order" at 8.9 s, 2026-11-12): a visible hitch in picture and sound.
        <Sequence key={t.id} from={secToFrames(t.at)} durationInFrames={Math.max(1, secToFrames(t.end) - secToFrames(t.at))} premountFor={PREMOUNT_FRAMES} name={`text · ${presetOf(t).label}`}>
          <TextLayer line={t} width={width} height={height} font={style.font} textBox={style.textBox} accent={style.accent} animation={theme?.typography.titleAnimation} captionsOn={livePages} rule={theme?.typography.titleRule} pill={theme?.typography.titlePill} follow={edl.textLook === "clean"} />
        </Sequence>
      ))}
      {ranking && <RankingLayer ranking={ranking} fontFamily={fontFamily} />}
      {edl.scenesSound && [...fxSpans, ...cards].filter((sp) => !sp.scene.motion).map((sp) => {
        // A short sound as each one lands (synthesised originals from Motus's style packs).
        const snd = sceneSound(sp.scene.kind, sp.scene.fx);
        if (snd.delay + snd.frames > sp.durationInFrames) return null;
        return <Sequence key={`snd-${sp.scene.id}`} from={sp.from + snd.delay} durationInFrames={snd.frames} name="graphic sound"><Audio src={snd.src} volume={SCENE_SOUND_LEVEL} /></Sequence>;
      })}
      {fxSpans.map((sp) => (
        <Sequence key={sp.scene.id} from={sp.from} durationInFrames={sp.durationInFrames} name={`effect · ${sp.scene.fx}`}>
          <EffectLayer span={sp} fontFamily={fontFamily} accent={theme?.color.accent ?? style.accent} />
        </Sequence>
      ))}
      {fxCutouts.map((c) => {
        const s = tl.segments[c.seg];
        const src = s ? sources[s.clipId] : undefined;
        const b = s ? box(s) : null;
        const sp = fxSpans.find((x) => c.id.startsWith(`${x.scene.id}-`));
        if (!s || !src || !b || !sp) return null;
        const fx = sp.scene.fx;
        return (
          <Sequence key={`fx-${c.id}`} from={c.from} durationInFrames={c.frames} premountFor={PREMOUNT_FRAMES} name="person in front of the effect">
            <FxPerson span={sp} at={c.from - sp.from}>
              {(share) => (
                // Dolly zoom: the person grows from their feet.
                <CutoutFrame s={s} index={c.seg} offset={c.offset} low={false} full grow={fx === "dolly" ? 1 + 0.16 * share : 1}>
                  <PersonCutout src={(s.stabilize && src.stable?.[s.stabilize.strength]) || src.url} trimBefore={s.inFrame + c.offset} frames={c.frames} style={b} filter={lookCssFilter(theme?.color.grade, levelOf(s.clipId))} edge={fx === "paper" ? { width: 0.012, color: "#ffffff" } : fx === "sketch" ? { width: 0.006, color: "#ffffff", wobble: true } : undefined} />
                </CutoutFrame>
              )}
            </FxPerson>
          </Sequence>
        );
      })}
      {fxSpans.filter((sp) => sp.scene.fx === "ribbon" && sp.scene.label).map((sp) => (
        <Sequence key={`front-${sp.scene.id}`} from={sp.from} durationInFrames={sp.durationInFrames} name="effect · line in front">
          <EffectFront span={sp} fontFamily={fontFamily} accent={theme?.color.accent ?? style.accent} />
        </Sequence>
      ))}
      {cards.map((sp) => {
        // Handing off, the one going keeps leaving a few frames over the next one's entrance, so the two move as one.
        // Only on the stage (SceneLayer onStage), to the nearest one; never with motion reduced.
        const staged = (q: typeof sp) => onStage(q.scene, coverFrames.some(([a, b]) => q.from >= a - 1 && q.from + q.durationInFrames <= b + 1), Boolean(split));
        const next = still || !staged(sp) ? undefined : cards.filter((q) => q !== sp && Math.abs(sp.from + sp.durationInFrames - q.from) <= HAND_GAP && staged(q)).sort((a, b) => a.from - b.from)[0];
        const span = next ? { ...sp, durationInFrames: next.from - sp.from + HAND_OVERLAP } : sp;
        return (
        <Sequence key={sp.scene.id} from={sp.from} durationInFrames={span.durationInFrames} name={`scene · ${sp.scene.kind}`}>
          <StillCtx.Provider value={still}>{sp.scene.motion ? <MotionLayer spec={sp.scene.motion} accent={theme?.color.accent ?? style.accent} fontFamily={fontFamily} sound={Boolean(edl.scenesSound)} /> : <SceneLayer span={span} fontFamily={fontFamily} accent={theme?.color.accent ?? style.accent} low={style.captions.position === "top"} split={split} skin={edl.scenesSkin} logo={edl.logo?.src} covered={coverFrames.some(([a, b]) => sp.from >= a - 1 && sp.from + sp.durationInFrames <= b + 1)} handIn={!still && staged(sp) && cards.some((q) => q !== sp && Math.abs(q.from + q.durationInFrames - sp.from) <= HAND_GAP && staged(q))} handOut={Boolean(next)} />}</StillCtx.Provider>
        </Sequence>
        );
      })}
      {cutouts.map((c) => {
        const s = tl.segments[c.seg];
        const src = s ? sources[s.clipId] : undefined;
        const b = s ? box(s) : null;
        // Not where the picture's size is unknown, the frame moves on a path, or the clip carries a measured
        // colour correction the cut-out could not match: the graphic stays in front there.
        if (!s || !src || !b || s.frame?.path || effects[s.clipId]?.length) return null;
        return (
          <Sequence key={c.id} from={c.from} durationInFrames={c.frames} premountFor={PREMOUNT_FRAMES} name="person in front">
            <CutoutFrame s={s} index={c.seg} offset={c.offset} low={style.captions.position === "top"}>
              <PersonCutout src={(s.stabilize && src.stable?.[s.stabilize.strength]) || src.url} trimBefore={s.inFrame + c.offset} frames={c.frames} style={b} filter={lookCssFilter(theme?.color.grade, levelOf(s.clipId))} />
            </CutoutFrame>
          </Sequence>
        );
      })}
      {unshown.filter((p) => !fxSpans.some((sp) => sp.scene.fx === "ribbon" && sp.scene.label && p.from < sp.from + sp.durationInFrames && sp.from < p.from + p.durationInFrames)).map((p, i) => (
        <Sequence key={`c${i}`} from={p.from} durationInFrames={p.durationInFrames} name="captions">
          {/* A caption SOCIA moved off the face on its shot (placement.ts captionPlaces) sits there; the rest keep the track's place. */}
          <CaptionPlaced style={style} place={p.place ?? placeOf({ captionPlaces: edl.captionPlaces, style }, p.key)} family={captionFamily} own={edl.captionPlaces?.held || edl.captionPlaces?.own ? edl.captionOverrides?.[p.key]?.preset : undefined}>{(style, captionFamily) => (
            <CaptionPage page={p.page} style={style} fontFamily={captionFamily} scriptFamily={scriptFamily} emphasis={emphasis ?? edl.emphasis} theme={theme} lowerThird={hasLowerThird} override={edl.captionOverrides?.[p.key]} durationInFrames={p.durationInFrames} beat={beat} />
          )}</CaptionPlaced>
        </Sequence>
      ))}
      {card && (
        <Sequence from={Math.max(0, tl.durationFrames - END_FRAMES + END_SOFTEN_FRAMES)} premountFor={PREMOUNT_FRAMES} name="ending">
          <EndCardLayer card={card} width={width} accent={theme?.color.accent} variant={theme?.layout.outro === "lockup" ? "lockup" : "cta"} scriptFamily={scriptFamily} style={style} />
        </Sequence>
      )}
      {logo?.ending && tl.durationFrames > LOGO_END_FRAMES + 20 && (
        <Sequence from={card ? Math.max(0, tl.durationFrames - END_FRAMES + END_SOFTEN_FRAMES) : tl.durationFrames - LOGO_END_FRAMES} premountFor={PREMOUNT_FRAMES} name="logo ending">
          <LogoEnding src={logo.src} name={logo.name} accent={theme?.color.accent ?? style.accent} withCard={Boolean(card)} fontFamily={fontFamily} />
        </Sequence>
      )}
      {safeZoneGuide && <SafeZoneLayer width={width} height={height} />}
    </AbsoluteFill>
    </ZoneCtx.Provider>
    </PreviewCtx.Provider>
  );
};

/**
 * The composition the Player and the browser render are given. Memoised: the Player draws its child again on every
 * frame (its own UI reads the frame), and before 2026-11-26 that re-ran this whole component 30 times a second, with
 * new volume functions for every shot each time, so Remotion worked every shot's volume curve out again per frame.
 * That was the largest single cause of the preview stuttering. Now it runs when the cut or its media change, and
 * only the layers that read the frame (a shot's move, a caption page, a transition) run per frame.
 */
// The audio layers' playlist links reach AudioLayers through context (TrackUrlsCtx), so the view's own props are unchanged.
// The editor's Player gives them by a provider around the Player; an export gives them as the trackUrls prop.
const ClipCompositionWithTracks: React.FC<ClipCompositionProps> = (p) => { const outer = useContext(TrackUrlsCtx); return <TrackUrlsCtx.Provider value={p.trackUrls ?? outer}><ClipCompositionView {...p} /></TrackUrlsCtx.Provider>; };
export const ClipComposition: React.FC<ClipCompositionProps> = React.memo(ClipCompositionWithTracks);

/** A full-frame cover with a slow moving grid, so a stretch with no usable picture reads as a designed graphic moment
 *  rather than a black hole; the captions and graphics on top carry the words. */
function CoverLayer({ accent, wipe = 0 }: { accent: string; /** frames before the cover's start it wipes up over */ wipe?: number }) {
  const f0 = useCurrentFrame();
  const f = Math.max(0, f0 - wipe);
  // Opaque from its first covered frame: the footage under it is never seen, not even for a fade. Before that it
  // pushes up from the bottom edge over the picture that may be seen; only the grid eases in.
  const up = wipe > 0 && f0 < wipe ? 1 - Easing.out(Easing.cubic)(f0 / wipe) : 0;
  const grid = Math.min(1, f / 8);
  const drift = (f * 0.6) % 120;
  return (
    <AbsoluteFill style={{ background: "#0b0b0b", transform: up ? `translateY(${(up * 100).toFixed(2)}%)` : undefined }}>
      <AbsoluteFill style={{ opacity: grid, backgroundImage: "linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)", backgroundSize: "120px 120px", backgroundPosition: `0 ${drift}px` }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% ${40 + 10 * Math.sin(f / 40)}%, ${accent}22 0%, transparent 60%)` }} />
    </AbsoluteFill>
  );
}
