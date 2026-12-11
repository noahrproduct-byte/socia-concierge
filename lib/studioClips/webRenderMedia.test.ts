// The browser export (@remotion/web-renderer) renders sound and video only from @remotion/media. A component that
// takes <Audio> from "remotion" fails every export (the stopwatch sounds did, 2026-12-11).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "components/studio/remotion");

describe("the browser export's sound", () => {
  it("no composition component takes Audio from remotion", () => {
    const files = readdirSync(DIR).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = readFileSync(join(DIR, f), "utf8");
      const fromRemotion = [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*"remotion"/g)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(/\s+as\s+/)[0]));
      expect(fromRemotion, f).not.toContain("Audio");
    }
  });
});
