// Outlined text in the browser export, drawn the way the preview draws it.
//
// The export (@remotion/web-renderer) paints text on a canvas with strokeText and never sets a line join, so the
// outline is drawn with canvas defaults: miter joins cut off only past 10 times half the line width. At the sharp
// corners of capitals (the foot of a Y, the top of a W) that drew thin black spikes well clear of the letter,
// 2026-12-21. Chrome draws CSS -webkit-text-stroke with miter joins limited at 4 (Skia's default), which is what the
// preview shows. While a render runs, every strokeText call is made at that limit, and the context's own limit is put
// back straight after, so nothing else drawn on it changes. Outside a render, canvas is untouched.

/** The miter limit Chrome strokes CSS text with. */
export const BROWSER_TEXT_MITER_LIMIT = 4;

type Stroker = { miterLimit: number; strokeText: (...args: never[]) => void };

let running = 0;
let undo: (() => void) | null = null;

function install(): () => void {
  const g = globalThis as { CanvasRenderingContext2D?: { prototype: Stroker }; OffscreenCanvasRenderingContext2D?: { prototype: Stroker } };
  const protos = [...new Set([g.CanvasRenderingContext2D?.prototype, g.OffscreenCanvasRenderingContext2D?.prototype].filter((p): p is Stroker => !!p))];
  const restores = protos.map((proto) => {
    const own = Object.prototype.hasOwnProperty.call(proto, "strokeText");
    const original = proto.strokeText;
    proto.strokeText = function (this: Stroker, ...args: never[]) {
      const was = this.miterLimit;
      this.miterLimit = BROWSER_TEXT_MITER_LIMIT;
      try { return original.apply(this, args); } finally { this.miterLimit = was; }
    };
    return () => { if (own) proto.strokeText = original; else delete (proto as Partial<Stroker>).strokeText; };
  });
  return () => restores.forEach((r) => r());
}

/** Runs a render with outlined text stroked as the browser draws it. Renders may overlap; canvas is put back after the last. */
export async function withBrowserTextStroke<T>(render: () => Promise<T>): Promise<T> {
  if (running++ === 0) undo = install();
  try {
    return await render();
  } finally {
    if (--running === 0) { undo?.(); undo = null; }
  }
}
