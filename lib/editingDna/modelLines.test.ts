// What the editing model is given for an answer to something SOCIA found, with the name ./decisions.ts gives it
// (the finding's own "what", in sentence case). A name long enough to push the numbers off the end of the line
// would leave the model told that something was rejected and not what. In-memory loaders, no model call,
// synthetic records only.
import { describe, expect, it } from "vitest";
import { compactValue, contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { CUT_LIMITS, cutRequest } from "@/lib/editingKnowledge/cut";
import { keyWordsRule } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { styleSpec, type StyleCategory } from "@/lib/editingKnowledge/style";
import { P1, WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import { DECISION_SOURCE } from "./answers";
import { MEASURES } from "./patterns";

const req = () => ({ ...cutRequest({ client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a video" }, industry: "TEST pizza shop", brandDetail: null, projectId: P1 })!, format: "restaurant" }) as Parameters<typeof retrieveEditingContext>[0];
const linesFor = async (prefs: ReturnType<typeof pref>[]) => {
  const pkg = await retrieveEditingContext(req(), deps({ techniques: [], prefs }));
  return contextBlock(pkg, { keyWords: keyWordsRule({ prompt: "TEST a video" }), maxChars: CUT_LIMITS.blockChars }).text.split("\n").filter((l) => l.startsWith("- "));
};
/** The name ./decisions.ts gives the preference an answer makes. */
const nameOf = (what: string) => (what.charAt(0).toUpperCase() + what.slice(1)).slice(0, 120);
/** The longest range each measure can be answered with: two places of decimals at the far end of its scale, or a long video's numbers. */
const widest = (m: (typeof MEASURES)[number]) => (m.scale ? (m.scale.min < 0 ? { min: Math.max(m.scale.min, -100) + 0.25, max: Math.max(m.scale.min, -100) + 3.75 } : { min: m.scale.max - 12.75, max: m.scale.max - 0.25 }) : [{ min: 112.25, max: 187.75 }, { min: 1.25, max: 3.75 }, { min: 0.25, max: 0.75 }].find((r) => styleSpec.safeParse(m.value(r)).success)!);

describe("an answer to a finding, as the editing model is given it", () => {
  it("a rejected finding is given with both of its numbers, whichever finding it is and however long its range is written", async () => {
    for (const m of MEASURES) {
      const range = widest(m);
      const value = m.value(range);
      expect(styleSpec.safeParse(value).success, m.path).toBe(true);
      const no = pref(WS_A, { ...stated, kind: "rejected", source: DECISION_SOURCE.rejected, category: m.path.split(".")[0] as StyleCategory, name: nameOf(m.what), value });
      const avoid = (await linesFor([no])).filter((l) => l.startsWith("- Avoid: "));
      expect(avoid, m.path).toHaveLength(1);
      // The range in full (a third's pace holds it one level down), and nothing cut off the line.
      expect(avoid[0], m.path).toContain(`(${m.path} `);
      expect(avoid[0], m.path).toContain(`${JSON.stringify(range)}`);
      expect(avoid[0], m.path).not.toContain("…");
    }
  });

  it("a confirmed finding is given with its range, whichever finding it is", async () => {
    for (const m of MEASURES) {
      const range = widest(m);
      const yes = pref(WS_A, { ...stated, source: DECISION_SOURCE.confirmed, category: m.path.split(".")[0] as StyleCategory, name: nameOf(m.what), value: m.value(range) });
      const line = (await linesFor([yes])).find((l) => l.includes(`${m.path} `));
      const said = line!.slice(line!.indexOf("confirmed): "));
      expect(said, m.path).toContain(`${m.path} `);
      expect(said.includes(compactValue(range)) || said.includes(`{min:${range.min},max:${range.max}}`), `${m.path}: ${said}`).toBe(true);
      expect(said, m.path).not.toContain("…");
    }
  });
});
