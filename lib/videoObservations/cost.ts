// What looking at a video's frames is expected to cost, worked out BEFORE any
// paid call (Phase 3, part 14d). Pure arithmetic over the app's own price
// table (lib/aiSpend.ts) and the model maker's documented rule for images.
//
// Noah, 2026-12-05: "Estimate the cost of model-based analysis before paid
// execution. Do not introduce new customer credit charges."
//
// An estimate, never a bill: what a call really cost is read from the call's
// own usage and written on the observation's row (./store.ts cost_micros).

import { claudeMicros, transcriptionMicros } from "@/lib/aiSpend";

/**
 * How an image is counted, from Anthropic's vision documentation
 * (platform.claude.com/docs/en/build-with-claude/vision, read 2026-12-05):
 *   - verbatim on the page: "An image, therefore, costs ⌈width / 28⌉ × ⌈height / 28⌉ visual tokens."
 *   - the two tiers' limits below were read from a machine-made summary of the rest of that page, not from its
 *     own words, because the page was cut short when it was fetched: standard, longest edge 1,568 px and 1,568
 *     tokens; high resolution (the newest models), longest edge 2,576 px and 4,784 tokens. An image over a limit
 *     is scaled down to fit. The limits only matter for frames larger than SOCIA sends (see FRAME_SIZE), and
 *     are to be read again from the page before they are relied on for anything larger.
 */
export const IMAGE_RULE = {
  patchPx: 28,
  standard: { maxLongEdgePx: 1568, maxTokens: 1568 },
  high: { maxLongEdgePx: 2576, maxTokens: 4784 },
} as const;
export type ImageTier = "standard" | "high";

/**
 * The largest a frame is sent at for reading on-screen text: 720 by 1280, which is what a 9:16 video's still is.
 * A video of any other shape gives a still that fits inside this size (./stills.ts stillArgs), so no still counts
 * for more than this one does. Small text has to be legible (the trend watch's 480 px is enough to name a format,
 * not to tell a font's weight), and at this size a frame is under both tiers' limits, so it is counted by the
 * documented formula alone.
 */
export const FRAME_SIZE = { width: 720, height: 1280 } as const;

/** The tokens one image is counted as. */
export function imageTokens(width: number, height: number, tier: ImageTier = "standard"): number {
  if (!(width > 0) || !(height > 0)) return 0;
  const lim = IMAGE_RULE[tier];
  const fit = Math.min(1, lim.maxLongEdgePx / Math.max(width, height));
  const [w, h] = [Math.max(1, Math.round(width * fit)), Math.max(1, Math.round(height * fit))];
  return Math.min(lim.maxTokens, Math.ceil(w / IMAGE_RULE.patchPx) * Math.ceil(h / IMAGE_RULE.patchPx));
}

export type CostEstimate = {
  frames: number;
  tokensPerFrame: number;
  inputTokens: number;
  outputTokens: number;
  /** Millionths of a dollar, at the app's own prices for that model. */
  micros: number;
  usd: number;
};

/**
 * What one look at one video is expected to cost: its frames, the words sent with them, and the most the answer
 * may run to. `outputTokens` is the answer's ceiling, so the estimate is an upper one for the answer.
 */
export function estimateLook(a: { frames: number; model: string; promptTokens: number; outputTokens: number; width?: number; height?: number; tier?: ImageTier }): CostEstimate {
  const frames = Math.max(0, Math.floor(a.frames));
  const tokensPerFrame = imageTokens(a.width ?? FRAME_SIZE.width, a.height ?? FRAME_SIZE.height, a.tier ?? "standard");
  const inputTokens = frames * tokensPerFrame + Math.max(0, Math.round(a.promptTokens));
  const outputTokens = Math.max(0, Math.round(a.outputTokens));
  const micros = claudeMicros(a.model, { input_tokens: inputTokens, output_tokens: outputTokens });
  return { frames, tokensPerFrame, inputTokens, outputTokens, micros, usd: micros / 1_000_000 };
}

/** The same for a set of videos, each with its own number of frames: one total, and the dearest single video. */
export function estimateStudy(videos: { frames: number }[], per: Omit<Parameters<typeof estimateLook>[0], "frames">): { videos: number; frames: number; micros: number; usd: number; dearestUsd: number } {
  const each = videos.map((v) => estimateLook({ ...per, frames: v.frames }));
  const micros = each.reduce((n, e) => n + e.micros, 0);
  return { videos: each.length, frames: each.reduce((n, e) => n + e.frames, 0), micros, usd: micros / 1_000_000, dearestUsd: Math.max(0, ...each.map((e) => e.usd)) };
}

// What hearing a video is expected to cost: its transcript, and one reading of that transcript (./transcript.ts,
// ./story.ts). Estimates, never bills, as above.

/** What transcribing this many seconds of sound is expected to cost, at the app's own price for the recogniser (lib/aiSpend.ts). */
export function estimateTranscript(seconds: number): { seconds: number; micros: number; usd: number } {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const micros = transcriptionMicros(s);
  return { seconds: s, micros, usd: micros / 1_000_000 };
}

/**
 * How words sent as text are counted for an estimate: SOCIA's own generous rule, not a documented one. Text is
 * counted at one token for every 3 characters (English runs nearer 4), and each numbered segment adds a few tokens
 * for its number and line, so the estimate errs high.
 */
export const TEXT_RULE = { charsPerToken: 3, tokensPerSegment: 4 } as const;

/**
 * The length a text is counted at for an estimate, in the rule's own characters. A character of plain Latin text
 * counts as one. Any other character (Japanese, Chinese, Korean, Arabic, an emoji, an accented letter) counts as
 * its bytes in UTF-8 times TEXT_RULE.charsPerToken, so the rule then counts one token for each of its bytes: a
 * token is never shorter than one byte, so that part of the count cannot run low. Pure.
 */
export function countedChars(text: string): number {
  let plain = 0;
  let bytes = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c < 0x80) plain += 1;
    else bytes += c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return plain + bytes * TEXT_RULE.charsPerToken;
}

export type TextEstimate = { inputTokens: number; outputTokens: number; micros: number; usd: number };

/**
 * What one call that sends text alone is expected to cost: the fixed words of the prompt (`promptTokens`), the text
 * sent (`chars` characters, in `segments` numbered lines), and the most the answer may run to (`outputTokens`, all
 * of it counted), at the app's own prices for that model.
 */
export function estimateText(a: { model: string; promptTokens: number; chars: number; segments: number; outputTokens: number }): TextEstimate {
  const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  const inputTokens = Math.round(n(a.promptTokens)) + Math.ceil(n(a.chars) / TEXT_RULE.charsPerToken) + Math.floor(n(a.segments)) * TEXT_RULE.tokensPerSegment;
  const outputTokens = Math.round(n(a.outputTokens));
  const micros = claudeMicros(a.model, { input_tokens: inputTokens, output_tokens: outputTokens });
  return { inputTokens, outputTokens, micros, usd: micros / 1_000_000 };
}
