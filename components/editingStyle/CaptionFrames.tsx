"use client";

// One frame of a caption sample on My editing style (./Previews.tsx), drawn by the editor itself: the editor's
// CaptionPage (components/studio/remotion/ClipComposition.tsx) inside @remotion/player's Thumbnail, as SceneLab
// draws its stills. The page and the frame are the editor's own paging of the sample line (./captionSample.ts).
// Loaded with next/dynamic from Previews.tsx, so the page ships the player only where a sample is shown.

import { useEffect } from "react";
import { Thumbnail } from "@remotion/player";
import { AbsoluteFill } from "remotion";
import type { TikTokPage } from "@remotion/captions";
import { CaptionPage } from "@/components/studio/remotion/ClipComposition";
import { familyOf, loadEditorFont } from "@/lib/editorFonts";
import { FPS } from "@/lib/studioClips/timeline";
import { captionFontOf, type EdlStyle, type FontId } from "@/lib/studioClips/style";
import { sampleFrame } from "./captionSample";

/** The face a "script" caption's key word is set in on a cut with no theme (ClipComposition: the sample has no theme). */
const SCRIPT_FONT: FontId = "kaushan";
const scriptFontOf = (style: EdlStyle): FontId | undefined => (style.captions.preset === "script" ? SCRIPT_FONT : undefined);

type SampleProps = { page: TikTokPage; style: EdlStyle; emphasis: string[]; durationInFrames: number };

/** The editor's frame: black behind the picture, as ClipComposition's own, and the caption page over it. */
function Sample({ page, style, emphasis, durationInFrames }: SampleProps) {
  const script = scriptFontOf(style);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <CaptionPage page={page} style={style} fontFamily={familyOf(captionFontOf(style))} scriptFamily={script ? familyOf(script) : undefined} emphasis={emphasis} theme={null} durationInFrames={durationInFrames} />
    </AbsoluteFill>
  );
}

export type CaptionFrameProps = {
  /** The sample line. */
  words: string;
  /** The editor's style object for this side. */
  style: EdlStyle;
  /** The words marked on this side. */
  emphasis: string[];
  /** The words that pick which page of the line is shown: the same on both sides, so both show the same moment. */
  keys: string[];
};

export default function CaptionFrame({ words, style, emphasis, keys }: CaptionFrameProps) {
  const capFont = captionFontOf(style);
  const script = scriptFontOf(style);
  // The faces are the site's own files; a face is registered the first time it is asked for (lib/editorFonts.ts).
  useEffect(() => { void loadEditorFont(capFont).catch(() => null); }, [capFont]);
  useEffect(() => { if (script) void loadEditorFont(script).catch(() => null); }, [script]);
  const at = sampleFrame(words, style, emphasis, keys);
  if (!at) return null;
  return (
    <Thumbnail
      component={Sample}
      inputProps={{ page: at.span.page, style, emphasis, durationInFrames: at.span.durationInFrames }}
      frameToDisplay={at.frame}
      durationInFrames={at.span.durationInFrames}
      fps={FPS}
      compositionWidth={1080}
      compositionHeight={1920}
      style={{ width: "100%", aspectRatio: "9 / 16" }}
    />
  );
}
