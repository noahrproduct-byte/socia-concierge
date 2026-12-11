// The export's picture quality (Noah, 2026-12-11, the Dough to box test): the browser encoder at "high" wrote about
// 6 Mbps for 1080×1920, half what the hand-made cut of the same clips used, and the difference showed. A vertical
// 1080p Reel now exports at 12 Mbps ("High") or 6 Mbps ("Smaller file"), scaled to the frame's size. Pure.

/** Bits per second at 1080×1920 for each quality. */
export const EXPORT_BPS = { high: 12_000_000, medium: 6_000_000 } as const;
export type ExportQuality = keyof typeof EXPORT_BPS;

/** The finished file has to fit storage's 50 MB a file, with room for the sound and the container. */
const FILE_BUDGET_BITS = 42 * 1024 * 1024 * 8;
const AUDIO_BPS = 192_000;

/** The video bitrate for a frame size and length: never over what fits storage, never under 2 Mbps. */
export function exportBitrate(quality: ExportQuality, width: number, height: number, durationSec: number): number {
  const share = Math.max(0.1, (width * height) / (1080 * 1920));
  const fits = Math.floor(FILE_BUDGET_BITS / Math.max(1, durationSec) - AUDIO_BPS);
  return Math.max(2_000_000, Math.min(Math.round(EXPORT_BPS[quality] * share), fits));
}
