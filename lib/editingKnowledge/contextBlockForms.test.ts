// P25.5: technique and data lines in full where the block has room (contextBlock.ts, "Lines in full where there is
// room"). At the production limits (CUT_LIMITS), in-memory loaders, no model call, synthetic records only.
import { describe, expect, it } from "vitest";
import { LINE_MAX, contextBlock, type ContextBlock } from "./contextBlock";
import { CUT_LIMITS, cutRequest } from "./cut";
import { keyWordsRule } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { P1, WS_A, deps, ref, seedTechniques, seen } from "./testFixtures";
import type { EditingContextPackage } from "./types";

const req = (format: string | null = "restaurant") => ({ ...cutRequest({ client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a video" }, industry: "TEST pizza shop", brandDetail: null, projectId: P1 })!, ...(format ? { format } : {}) }) as Parameters<typeof retrieveEditingContext>[0];
const block = (pkg: EditingContextPackage): ContextBlock => contextBlock(pkg, { keyWords: keyWordsRule({ prompt: "TEST a video" }), maxChars: CUT_LIMITS.blockChars });
const reference = (n: number, obs: string[]) => ref(WS_A, {
  platform: "instagram", contentUrl: `https://www.instagram.com/reel/TEST_forms_${n}/`, accountHandle: `TEST_forms_${n}`, industry: "pizza shop", format: "restaurant",
  source: "test_fixture", isSynthetic: true, availability: seen, analysisStatus: "completed",
  observations: obs.map((text, i) => ({ fromSec: i * 2, toSec: i * 2 + 2, kind: "shot" as const, text, basis: "described" as const })),
});
const lines = (b: ContextBlock) => b.text.split("\n").filter((l) => l.startsWith("- "));

describe("technique and data lines in full where there is room", () => {
  it("a technique line ends at a sentence, carries its first sentence whole, and stays within its line limit", async () => {
    const hero = seedTechniques().find((t) => t.id === "hero-shot-first")!;
    const pkg = await retrieveEditingContext(req(), deps({ techniques: [hero] }));
    const b = block(pkg);
    const l = lines(b).find((x) => x.includes("[technique hero-shot-first"))!;
    expect(l).toContain(hero.description.split(". ")[0]);
    const statement = l.replace(/^- /, "").replace(/ \[technique [^\]]+\]$/, "");
    expect(statement.endsWith(".")).toBe(true);
    expect(statement).not.toContain("…");
    expect(statement.length).toBeLessThanOrEqual(LINE_MAX.technique);
    // Its whole text is longer: the record says it was shortened, by the line's own limit.
    expect(b.shortened).toContainEqual(expect.objectContaining({ section: "guidance", limit: "line", text: l }));
  });

  it("a reference line keeps its observations whole, in time order", async () => {
    const obs = ["TEST opens on the cheese pull, held", "TEST the dough in three short shots", "TEST ends on the sign"];
    const pkg = await retrieveEditingContext(req(), deps({ techniques: [], refs: [reference(1, obs)] }));
    const l = lines(block(pkg)).find((x) => x.includes("@TEST_forms_1"))!;
    for (const o of obs) expect(l).toContain(`'${o}'`);
    expect(l.indexOf(obs[0])).toBeLessThan(l.indexOf(obs[1]));
    expect(l.indexOf(obs[1])).toBeLessThan(l.indexOf(obs[2]));
  });

  it("keeps the same lines and leaves out the same lines as the fixed cut, within the block, and records every line sent shorter than whole", async () => {
    // Many techniques and references: the block's limit bites, and some lines can grow, some cannot.
    const seen = { cut: 0, form: 0 };
    for (const n of [3, 8, 20]) {
      const refs = Array.from({ length: n }, (_, i) => reference(100 + i, [`TEST observation ${i} ${"of a long and careful shot ".repeat(1 + (i % 4))}`, `TEST second observation ${i}`]));
      const pkg = await retrieveEditingContext(req(null), deps({ techniques: seedTechniques().slice(0, n), refs }));
      const b = block(pkg);
      expect(b.text.length, `${n}`).toBeLessThanOrEqual(CUT_LIMITS.blockChars);
      // The fixed cut alone, as before P25.5: the same lines kept and the same left out, in the same order.
      const fixed = contextBlock(pkg, { keyWords: keyWordsRule({ prompt: "TEST a video" }), maxChars: CUT_LIMITS.blockChars, fullerLines: false });
      expect(b.kept, `${n}`).toEqual(fixed.kept);
      expect(b.omitted, `${n}`).toEqual(fixed.omitted);
      expect(b.text.length, `${n}`).toBeGreaterThanOrEqual(fixed.text.length);
      if (b.omitted.length && b.kept.length) expect(Math.max(...b.kept.map((k) => k.priority))).toBeLessThanOrEqual(Math.min(...b.omitted.map((o) => o.priority)));
      // Every line sent is either whole or in the record, with its reason and its whole text.
      for (const s of b.shortened) {
        expect(b.text, `${n}`).toContain(s.text);
        // Sent shorter than its whole text, and only shortened: a line cut mid-statement ("…") is the start of its whole
        // text; a fuller form (no "…") is made of the whole text's statements, each one in it.
        expect(s.text.length, `${n}`).toBeLessThan(s.whole.length);
        const at = s.text.lastIndexOf("…");
        seen[at >= 0 ? "cut" : "form"]++;
        if (at >= 0) expect(s.whole.startsWith(s.text.slice(0, at)), `${n}: ${s.text}`).toBe(true);
        else for (const part of s.text.replace(/^- |"$/g, "").split(/(?<=[.:;])\s+|"/).filter((x) => x.trim().length > 3)) expect(s.whole, `${n}: ${part}`).toContain(part.replace(/[.;]$/, ""));
        expect(s.reason.length).toBeGreaterThan(20);
        expect(["line", "block"]).toContain(s.limit);
      }
    }
    // Both kinds of shortening were checked.
    expect(seen.cut).toBeGreaterThan(0);
    expect(seen.form).toBeGreaterThan(0);
  });

  it("when the block has no room, a line stays at its fixed cut and the record says the block's room decided it", async () => {
    // A small block (the subject is a limit too small for the fuller form): the reference's fuller form cannot fit.
    const pkg = await retrieveEditingContext(req(), deps({ techniques: [], refs: [reference(2, ["TEST a very long observation ".repeat(6).trim()])] }));
    const roomy = block(pkg);
    const tight = contextBlock(pkg, { keyWords: keyWordsRule({ prompt: "TEST a video" }), maxChars: roomy.text.length - 60 }); // limit-test: no room to grow
    expect(tight.kept.length).toBe(roomy.kept.length);
    expect(tight.shortened).toContainEqual(expect.objectContaining({ section: "data", limit: "block", reason: expect.stringMatching(/did not fit in the block's/) }));
  });
});
