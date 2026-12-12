// The one caption page a caption sample shows (components/editingStyle/CaptionFrames.tsx), worked out the editor's
// own way: the sample line is paged by the editor's captionPages (lib/studioClips/timeline.ts) with the caption
// style's own words per page and page length, exactly as ClipComposition pages a cut, and the page shown is the one
// with the key word. Nothing is drawn here; CaptionFrames hands the page to the editor's CaptionPage.
//
// The sample line has no timings of its own (it is not from anyone's videos): each word is given the same short
// slot, only so the editor's paging has times to page by.

import { CAPTION_MOTIONS, fitPhases } from "@/lib/studioClips/captionMotion";
import { captionStyle, type EdlStyle } from "@/lib/studioClips/style";
import { FPS, captionPages, type CaptionPageSpan } from "@/lib/studioClips/timeline";
import type { Edl, TranscriptWord } from "@/lib/studioClips/types";
import { emphasisIndex } from "@/lib/clipper/emphasis";

/** Each sample word's slot, and how much of it the word is said for. */
const WORD_MS = 400;
const SAID_MS = 360;

export type SampleFrame = {
  span: CaptionPageSpan;
  /** The frame of the page shown: everything on the page has come in and nothing has started to leave. */
  frame: number;
};

/** The sample line as a one-shot cut in `style`, with its words as the shot's transcript. */
function sampleEdl(words: string[], style: EdlStyle, emphasis: string[]): { edl: Edl; said: Record<string, TranscriptWord[]> } {
  const sec = Math.max(1, (words.length * WORD_MS) / 1000);
  const edl: Edl = {
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: sec, max: sec },
    segments: [{ id: "sample", clipId: "sample", in: 0, out: sec, role: "opener", note: "" }],
    text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
    style, emphasis,
  };
  const said = { sample: words.map((text, i) => ({ text, startMs: i * WORD_MS, endMs: i * WORD_MS + SAID_MS, confidence: null })) };
  return { edl, said };
}

/**
 * The page of the sample line that holds the key word (`keys`, the line's marked words; the first page where none is
 * on any), in `style`, and the frame of it to show. Null where the editor would draw no page.
 */
export function sampleFrame(line: string, style: EdlStyle, emphasis: string[], keys: string[]): SampleFrame | null {
  const words = line.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const { edl, said } = sampleEdl(words, style, emphasis);
  const spec = captionStyle(style.captions.preset);
  const spans = captionPages(edl, said, FPS, spec.pageMs, spec.maxWords);
  if (!spans.length) return null;
  const span = spans.find((s) => emphasisIndex(s.page.tokens.map((t) => t.text), keys) >= 0) ?? spans[0];
  const last = span.durationInFrames - 1;
  // A motion caption (lib/studioClips/captionMotion.ts) leaves with an exit of its own: the frame shown is the last
  // before it starts. Every other caption style holds to the page's last frame.
  const motion = spec.mark === "motion" ? CAPTION_MOTIONS.find((m) => m.id === spec.id) : undefined;
  const frame = motion ? last - fitPhases(span.durationInFrames, motion.timing).out : last;
  return { span, frame: Math.max(0, frame) };
}
