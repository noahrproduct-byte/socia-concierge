// Writes main.json: what origin/main 49936fb6 does on every key-word scenario (keyWordScenarios.ts), and what its
// source says (sourceFacts.ts). Skipped unless WRITE_MAIN_SNAPSHOT=1, and refuses to run anywhere but a worktree of
// that commit whose only change to tracked files is `export` on shaped and withDefaultTheme in server.ts. To redo it:
//   git worktree add --detach <tmp>/main-wt 49936fb6 && ln -s <repo>/node_modules <tmp>/main-wt/node_modules
//   cp lib/studioClips/__mainSnapshot__/{keyWordScenarios,mainApi,sourceFacts,generateMain.test}.ts <tmp>/main-wt/lib/studioClips/__mainSnapshot__/
//   sed -i '' -e 's/^function shaped(/export function shaped(/' -e 's/^function withDefaultTheme(/export function withDefaultTheme(/' <tmp>/main-wt/lib/studioClips/server.ts
//   (cd <tmp>/main-wt && WRITE_MAIN_SNAPSHOT=1 npx vitest run lib/studioClips/__mainSnapshot__/generateMain.test.ts)
//   cp <tmp>/main-wt/lib/studioClips/__mainSnapshot__/main.json lib/studioClips/__mainSnapshot__/ && git worktree remove --force <tmp>/main-wt
import { describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const MAIN_COMMIT = "49936fb6c116949686c68fcd7de1468d35068d46";
const here = fileURLToPath(new URL(".", import.meta.url));
const root = join(here, "../../..");

describe("main.json", () => {
  it.runIf(process.env.WRITE_MAIN_SNAPSHOT === "1")("is written from origin/main", async () => {
    const git = (cmd: string) => execSync(`git ${cmd}`, { cwd: root }).toString();
    expect(git("rev-parse HEAD").trim()).toBe(MAIN_COMMIT);
    // The one change to main's tracked files: two declarations exported, nothing else.
    expect(git("diff --name-only").trim()).toBe("lib/studioClips/server.ts");
    const lines = git("diff -U0 lib/studioClips/server.ts").split("\n").filter((l) => /^[-+](?![-+])/.test(l));
    const removed = lines.filter((l) => l.startsWith("-")).map((l) => l.slice(1));
    const added = lines.filter((l) => l.startsWith("+")).map((l) => l.slice(1));
    expect(added).toHaveLength(2);
    expect(added.every((l) => /^export function (shaped|withDefaultTheme)\(/.test(l))).toBe(true);
    expect(added.map((l) => l.replace(/^export /, ""))).toEqual(removed);
    const { runScenarios } = await import("./keyWordScenarios");
    const { mainApi } = await import("./mainApi");
    const { UNTOUCHED, changedFileStrings, digest, rendererLines } = await import("./sourceFacts");
    const { THEMES } = await import("../themes");
    const { DEFAULT_THEME_ID } = await import("../themes");
    const snapshot = {
      commit: MAIN_COMMIT,
      defaultThemeId: DEFAULT_THEME_ID,
      themes: THEMES.map((t) => t.id),
      fallbackStyle: mainApi.fallbackStyle,
      clipperStyle: mainApi.clipperStyle,
      digests: Object.fromEntries(UNTOUCHED.map((f) => [f, digest(root, f)])),
      renderer: rendererLines(root),
      strings: changedFileStrings(root),
      scenarios: runScenarios(mainApi),
    };
    // One line per scenario, so a change to one shows as one line.
    const { scenarios, ...facts } = snapshot;
    const head = JSON.stringify(facts, null, 1).replace(/\n}$/, "");
    const body = Object.entries(scenarios).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n");
    writeFileSync(join(here, "main.json"), `${head},\n "scenarios": {\n${body}\n }\n}\n`);
  });
});
