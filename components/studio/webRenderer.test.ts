// Every browser export and every frame SOCIA draws to check a cut goes through loadWebRenderer, so outlined text is
// stroked the way the preview draws it (lib/studioClips/textStroke.ts): no spikes off sharp letter corners.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const seen: number[] = [];
class FakeContext { miterLimit = 10; strokeText() { seen.push(this.miterLimit); } }
const stroke = () => new FakeContext().strokeText();
vi.mock("@remotion/web-renderer", () => ({
  canRenderMediaOnWeb: async () => ({ canRender: true, issues: [] }),
  renderMediaOnWeb: async () => { stroke(); return { getBlob: async () => new Blob() }; },
  renderStillOnWeb: async () => { stroke(); return { blob: async () => new Blob() }; },
}));
import { loadWebRenderer } from "./webRenderer";

afterEach(() => { seen.length = 0; delete (globalThis as Record<string, unknown>).CanvasRenderingContext2D; });

describe("loadWebRenderer", () => {
  it("renders videos and stills with outlined text stroked as the browser draws it", async () => {
    (globalThis as Record<string, unknown>).CanvasRenderingContext2D = FakeContext;
    const wr = await loadWebRenderer();
    await wr.renderMediaOnWeb({} as never);
    await wr.renderStillOnWeb({} as never);
    stroke();
    expect(seen).toEqual([4, 4, 10]);
  });
});

describe("nothing renders around it", () => {
  const ROOT = process.cwd();
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? (f === "node_modules" ? [] : files(p)) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
  it("only components/studio/webRenderer.ts loads @remotion/web-renderer", () => {
    const loaders = ["components", "lib", "app"].flatMap((d) => files(join(ROOT, d)))
      .filter((p) => /(?:import\s*\(|from)\s*["']@remotion\/web-renderer["']/.test(readFileSync(p, "utf8")))
      .map((p) => relative(ROOT, p));
    expect(loaders).toEqual(["components/studio/webRenderer.ts"]);
  });
});
