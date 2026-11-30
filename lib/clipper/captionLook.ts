// The AI Clipper's caption look (components/ai/renderClip.ts). Noah, 2026-11-29: "Remove outlined captions as the
// universal default. Use clean, modern, readable typography as the fallback style." So a clip's captions are the
// editor's clean default: white bold sans, a soft shadow, no outline, no box, a few words just under the middle of
// the frame (below the face, where 33 studied clip Reels put them). The outline and every other caption style stay a
// pick in the editor. The look is styling only: it never touches the caption words or their timing. Pure.
import { CAPCUT_STYLE, DEFAULT_STYLE, type EdlStyle } from "@/lib/studioClips/style";

export const CLIPPER_STYLE: EdlStyle = {
  ...DEFAULT_STYLE,
  // The colour a clip's headline and highlights have always used.
  accent: CAPCUT_STYLE.accent,
  // The headline (the "clip_headline" line, the only text line a clip has) keeps the outline it has always had; the
  // captions carry their own clean edge below, so this never reaches them.
  textBox: CAPCUT_STYLE.textBox,
  captions: { ...DEFAULT_STYLE.captions, size: "m", position: "lower" },
};
