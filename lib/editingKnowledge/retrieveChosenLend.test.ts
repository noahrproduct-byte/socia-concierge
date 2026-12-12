// A reference the person chose lends what a look saw on it, mapped onto the editor's own places, at the competitive
// rank only, and only for a cut the decision step makes (RetrievalDeps.lendChosen). Synthetic records only.

import { describe, expect, it } from "vitest";
import { retrieveEditingContext, type RetrievalDeps } from "./retrieve";
import type { ReferenceInput } from "./types";
import { P1, WS_A, deps, pref, ref, seen, stated } from "./testFixtures";
import { proposalsFromReferences } from "@/lib/editingLearning/fromReferences";

const STARTED: ReferenceInput = {
  platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTlend01/", industry: "restaurant", source: "user_selected", isSynthetic: true,
  availability: seen, analysisStatus: "partial", format: "restaurant",
  characteristics: { captions: { seen: { position: "top", letterCase: "upper", weight: "bold" } }, composition: { seen: { framing: "close_up" } } },
  observations: [
    { fromSec: 0, toSec: 3, kind: "caption", text: "Look: Captions as a model saw them in 2 still frames; the model's confidence: high. Not measured.", basis: "described" },
    { fromSec: 0, toSec: 3, kind: "framing", text: "Look: framing as a model saw it in 3 still frames; the model's lowest confidence: medium. Not measured.", basis: "described" },
  ],
};
const on = (d: RetrievalDeps): RetrievalDeps => ({ ...d, lendChosen: true });
const ask = (id: string, extra: object = {}) => ({ brandId: WS_A, industry: "restaurant", format: "restaurant" as const, referenceIds: [id], ...extra });
const decided = (pkg: Awaited<ReturnType<typeof retrieveEditingContext>>, path: string) => pkg.decisions.find((d) => d.path === path);

describe("a chosen reference lends what a look saw", () => {
  it("lends the mapped values at the competitive rank, with the look's confidence", async () => {
    const r = ref(WS_A, STARTED);
    const pkg = await retrieveEditingContext(ask(r.id), on(deps({ refs: [r], techniques: [] })));
    const item = pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)!;
    expect(item.style).toEqual({ captions: { placement: { slot: "top" }, case: "upper" }, shots: { framing: ["close"] } });
    expect(item.why).toContain("captions.placement from captions as a model saw them in still frames (the model's confidence: high)");
    expect(item.why).toContain("shots.framing from framing as a model saw it in still frames (the model's confidence: medium)");
    expect(decided(pkg, "captions.placement")?.winner.rank).toBe("competitive_pattern");
  });

  it("never lends a place a preference or the person's words hold", async () => {
    const r = ref(WS_A, STARTED);
    const p = pref(WS_A, { ...stated, category: "captions", name: "TEST captions at the bottom", value: { captions: { placement: { slot: "bottom" } } } });
    const a = await retrieveEditingContext(ask(r.id), on(deps({ refs: [r], prefs: [p], techniques: [] })));
    expect(decided(a, "captions.placement")?.winner).toMatchObject({ rank: "confirmed_preference", value: { slot: "bottom" } });
    expect(decided(a, "captions.placement")?.losers.map((l) => l.rank)).not.toContain("competitive_pattern");
    // The person's words for this cut reach the ladder as a project instruction (a temporary preference of the project).
    const w = pref(WS_A, { kind: "temporary", confidence: "confirmed", source: "TEST customer words for this video", isSynthetic: true, projectId: P1, category: "captions", name: "TEST captions in the middle", value: { captions: { placement: { slot: "middle" } } } });
    const b = await retrieveEditingContext(ask(r.id, { projectId: P1 }), on(deps({ refs: [r], prefs: [w], techniques: [] })));
    expect(decided(b, "captions.placement")?.winner).toMatchObject({ rank: "project_instruction", value: { slot: "middle" } });
    expect(decided(b, "captions.placement")?.losers.map((l) => l.rank)).not.toContain("competitive_pattern");
  });

  it("never outranks SOCIA's own reading of the brand (an inferred preference), at any confidence", async () => {
    const r = ref(WS_A, STARTED);
    for (const confidence of ["low", "medium", "high"] as const) {
      const p = pref(WS_A, { kind: "inferred", confidence, source: "TEST read from the brand's videos", isSynthetic: true, category: "captions", name: "TEST inferred bottom", value: { captions: { placement: { slot: "bottom" } } } });
      const pkg = await retrieveEditingContext(ask(r.id), on(deps({ refs: [r], prefs: [p], techniques: [] })));
      expect(decided(pkg, "captions.placement")?.winner.value, confidence).toEqual({ slot: "bottom" });
      expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style?.captions?.placement, confidence).toBeUndefined();
    }
  });

  it("a niche scan's or trend watch's reference still lends nothing new", async () => {
    for (const source of ["competitor", "discover"] as const) {
      const r = ref(WS_A, { ...STARTED, source });
      const pkg = await retrieveEditingContext(ask(r.id), on(deps({ refs: [r], techniques: [] })));
      expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style).toBeUndefined();
    }
  });

  it("a description with no value lends nothing", async () => {
    const r = ref(WS_A, { ...STARTED, characteristics: { captions: { seen: { weight: "bold", letterCase: "mixed" } }, composition: { seen: { framing: "extreme_wide" } } } });
    const pkg = await retrieveEditingContext(ask(r.id), on(deps({ refs: [r], techniques: [] })));
    expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style).toBeUndefined();
  });

  it("with the decision step off it lends none of it", async () => {
    const r = ref(WS_A, STARTED);
    const pkg = await retrieveEditingContext(ask(r.id), deps({ refs: [r], techniques: [] }));
    expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style).toBeUndefined();
  });
});

describe("proposals from chosen references", () => {
  const three = () => [1, 2, 3].map((n) => ref(WS_A, { ...STARTED, contentUrl: `https://www.instagram.com/reel/TESTlend0${n}/` }));

  it("appears only at 3 agreeing references and changes no preference", () => {
    const [a, b, c] = three();
    expect(proposalsFromReferences([a, b], [])).toEqual([]);
    const p = pref(WS_A, { ...stated, category: "shots", name: "TEST wide", value: { shots: { framing: ["wide"] } } });
    const before = structuredClone(p);
    const out = proposalsFromReferences([a, b, c], [p]);
    expect(out.map((x) => x.path).sort()).toEqual(["captions.case", "captions.placement"]);
    expect(out.find((x) => x.path === "captions.placement")).toMatchObject({ value: { captions: { placement: { slot: "top" } } }, references: 3, of: 3, confidence: "high" });
    expect(p).toEqual(before);
    expect(proposalsFromReferences([a, b, c], [p], new Set(out.map((x) => x.key)))).toEqual([]);
  });
});
