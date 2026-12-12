// The browser export (@remotion/web-renderer) renders sound and video only from @remotion/media: remotion's own media
// tags throw there ("<Html5Audio> is not supported in @remotion/web-renderer"). A component that takes one fails every
// export (the stopwatch sounds did, 2026-12-11).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "components/studio/remotion");
/** remotion's media tags, which throw under the browser export. */
const BANNED = ["Audio", "Html5Audio", "Video", "Html5Video", "OffthreadVideo"];
/** ClipComposition's preview-only player (it renders only with `preview`, which no export sets). */
const ALLOWED = new Set(["ClipComposition.tsx:Video"]);

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
});

describe("the browser export's media", () => {
  const all = files(DIR);
  it("finds the composition components", () => expect(all.length).toBeGreaterThan(5));
  for (const p of all) {
    const name = relative(DIR, p);
    it(name, () => {
      const src = readFileSync(p, "utf8");
      expect(/import\s+\*\s+as\s+\w+\s+from\s+["']remotion["']/.test(src), `${name}: a namespace import of remotion`).toBe(false);
      const taken = [...src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']remotion["']/g)]
        .flatMap((m) => m[1].split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]).filter(Boolean));
      for (const t of taken) if (BANNED.includes(t)) expect(ALLOWED.has(`${name}:${t}`), `${name} takes ${t} from remotion`).toBe(true);
    });
  }
});

describe("the preview never loads a sound every second", () => {
  // Each <Audio> the player mounts is fetched and decoded as it starts, and the preview's picture waits for it: one
  // per stopwatch tick froze the editor about once a second (2026-12-11). Repeated sounds play from one track.
  it("no composition component mounts an Audio for each of a run of items (Array.from: ticks, seconds)", () => {
    for (const p of files(DIR)) {
      const src = readFileSync(p, "utf8");
      expect(/Array\.from\([^;]*?=>[^;]{0,300}<Audio\b/s.test(src), relative(DIR, p)).toBe(false);
    }
  });
  it("the stopwatch ticks come from the one tick track", () => {
    const src = readFileSync(join(DIR, "StopwatchCorner.tsx"), "utf8");
    expect(src).toContain('"/editor-sfx/sw-ticks.m4a"');
    expect(src).not.toContain("sw-tick.m4a");
    // Turned down over speech, never to 0 (0 drops the track and reloads it, the same freeze).
    expect(src).toMatch(/const TICK_UNDER_SPEECH = 0\.0\d*[1-9]/);
    expect(src).not.toMatch(/\?\s*0\s*:\s*1\)/);
  });
});
