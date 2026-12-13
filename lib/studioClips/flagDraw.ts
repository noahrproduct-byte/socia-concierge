// Whether this browser's font draws country flags. A flag is drawn by the font of the machine that makes the video
// (lib/assets/flags.ts), and Windows' does not: there a flag reads as two letters, so the video made there leaves
// flags out and says so. Browser only; cached.
let cached: boolean | null = null;

export function drawsFlags(): boolean {
  if (cached != null) return cached;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return (cached = false);
    g.textBaseline = "top";
    g.font = "28px sans-serif";
    g.fillText("\u{1F1EB}\u{1F1F7}", 0, 0);
    const px = g.getImageData(0, 0, 32, 32).data;
    // A drawn flag has colour; two letters drawn in place of it are one flat ink.
    for (let i = 0; i < px.length; i += 4) {
      const [r, gr, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
      if (a > 100 && (Math.abs(r - gr) > 40 || Math.abs(gr - b) > 40)) return (cached = true);
    }
    return (cached = false);
  } catch {
    return (cached = false);
  }
}
