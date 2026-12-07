// What SOCIA's editor does with each preference a ready-made style saves (./coldStart.ts), said before it is saved,
// as AddRange says it for a range. Worked out on the server and handed to the page, so the browser does not load
// the level rules. Each is the level a preference the customer added by hand has at that place, for the whole brand
// (./supportLevel.ts pathLevel, holder "stated"); a value at several places is said at its weakest (overallLevel).
// None of these places is one where the brand's other preferences change the level (those are the places for what
// a look saw), so the brand is not needed. Pure.

import type { StyleSpec } from "@/lib/editingKnowledge/style";
import { startingStyles, type StartingStyle } from "./coldStart";
import { overallLevel, pathLevel } from "./supportLevel";

const levelOf = (value: StyleSpec) => {
  const paths = Object.entries(value).flatMap(([section, leaves]) => Object.keys(leaves ?? {}).map((leaf) => `${section}.${leaf}`));
  const all = overallLevel(paths.map((path) => pathLevel(path, "stated", false, value)));
  return all ? { label: all.label, says: all.says } : undefined;
};

/** Every ready-made style, each save with its level. */
export function startingStylesWithLevels(): StartingStyle[] {
  return startingStyles().map((s) => ({ ...s, saves: s.saves.map((p) => ({ ...p, level: levelOf(p.add.value) })) }));
}
