import { readFileSync } from "node:fs";
import { it } from "vitest";
import { BLEND, findBlends } from "./blends";
const S = "/private/tmp/claude-501/-Users-noah-my-project/e305ecf2-36e7-4dff-98c2-890bcaa59424/scratchpad/trans";
it("prints", () => {
  const out: string[] = [];
  for (const f of ["dissolve", "dissolve-long", "dissolve-short", "cut", "dip", "wipe", "slide", "pan", "zoom", "brighten", "fadeinout", "two", "salvos"]) {
    const t0 = performance.now();
    const b = findBlends(new Uint8Array(readFileSync(`${S}/${f}.raw`)), { width: BLEND.width, height: BLEND.height, fps: 30 });
    out.push(`${f}: ${JSON.stringify(b)} (${Math.round(performance.now() - t0)} ms)`);
  }
  throw new Error("\n" + out.join("\n"));
});
