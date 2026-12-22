// Outlined captions in the browser export drew thin black spikes off sharp letter corners (under the Y of "EVERY",
// over the W of "WORTH"), which the preview never shows. The export draws text on a canvas, whose strokes default to
// a miter limit of 10; Chrome draws CSS -webkit-text-stroke at 4. withBrowserTextStroke strokes text at 4 while a
// render runs, and leaves every canvas as it was afterwards.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BROWSER_TEXT_MITER_LIMIT, withBrowserTextStroke } from "./textStroke";

const seen: number[] = [];
class FakeContext {
  miterLimit = 10;
  strokeText(_text: string, _x: number, _y: number) { seen.push(this.miterLimit); }
}
class FakeOffscreenContext extends FakeContext {}
const g = globalThis as Record<string, unknown>;
const originals = { canvas: FakeContext.prototype.strokeText, offscreen: FakeOffscreenContext.prototype.strokeText };

beforeEach(() => {
  seen.length = 0;
  g.CanvasRenderingContext2D = FakeContext;
  g.OffscreenCanvasRenderingContext2D = FakeOffscreenContext;
});
afterEach(() => { delete g.CanvasRenderingContext2D; delete g.OffscreenCanvasRenderingContext2D; });

describe("withBrowserTextStroke", () => {
  it("is the limit Chrome strokes CSS text with", () => expect(BROWSER_TEXT_MITER_LIMIT).toBe(4));

  it("strokes text at the browser's miter limit on canvas and offscreen contexts while the render runs", async () => {
    const onPage = new FakeContext(), offscreen = new FakeOffscreenContext();
    await withBrowserTextStroke(async () => { onPage.strokeText("EVERY", 0, 0); offscreen.strokeText("WORTH", 0, 0); });
    expect(seen).toEqual([4, 4]);
    // Each context keeps the limit it had: nothing else it draws changes.
    expect([onPage.miterLimit, offscreen.miterLimit]).toEqual([10, 10]);
  });

  it("leaves canvas as it was once the render is done, also when it fails", async () => {
    await withBrowserTextStroke(async () => {});
    await expect(withBrowserTextStroke(async () => { throw new Error("render failed"); })).rejects.toThrow("render failed");
    expect(FakeContext.prototype.strokeText).toBe(originals.canvas);
    new FakeContext().strokeText("EVERY", 0, 0);
    expect(seen).toEqual([10]);
  });

  it("holds while two renders overlap and lets go after the last", async () => {
    let finishFirst!: () => void;
    const first = withBrowserTextStroke(() => new Promise<void>((r) => { finishFirst = r; }));
    await withBrowserTextStroke(async () => { new FakeContext().strokeText("A", 0, 0); });
    new FakeContext().strokeText("B", 0, 0);
    finishFirst(); await first;
    new FakeContext().strokeText("C", 0, 0);
    expect(seen).toEqual([4, 4, 10]);
  });

  it("does nothing where there is no canvas (a server)", async () => {
    delete g.CanvasRenderingContext2D; delete g.OffscreenCanvasRenderingContext2D;
    await expect(withBrowserTextStroke(async () => 7)).resolves.toBe(7);
  });
});
