// Other accounts' Reels in a cut's package (Phase 5): a competitor, trend watch or started Reel's reference is never
// named by its account, whatever an older row still holds, and what a look saw in its frames (its "as seen" places)
// never lends a value to a cut, even from a reference chosen for the edit (no techniques loaded, so nothing is cut for
// room). A test fixture's reference is named as
// before. Synthetic records only.

import { describe, expect, it } from "vitest";
import { retrieveEditingContext } from "./retrieve";
import type { ReferenceInput } from "./types";
import { WS_A, deps, ref, seen } from "./testFixtures";

const LOOKED: ReferenceInput = {
  platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTlook01/", accountHandle: "TEST_old_handle", accountName: "TEST old name", industry: "restaurant",
  source: "competitor", isSynthetic: true, availability: seen, analysisStatus: "partial", format: "restaurant",
  characteristics: {
    pacing: { avgShotSec: { min: 2, max: 2 } },
    captions: { seen: { weight: "bold", position: "bottom", background: "none" } },
    composition: { seen: { framing: "close_up" } },
  },
  observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: "Look: Captions as a model saw them in 2 still frames; the model's confidence: high. Not measured.", basis: "described" }],
};

describe("other accounts' Reels in a cut's package", () => {
  for (const source of ["competitor", "discover", "user_selected"] as const) {
    it(`a ${source} reference is never named by its account, even when the row holds a handle and a name`, async () => {
      const r = ref(WS_A, { ...LOOKED, source });
      const pkg = await retrieveEditingContext({ brandId: WS_A, industry: "restaurant", format: "restaurant", referenceIds: [r.id] }, deps({ refs: [r], techniques: [] }));
      const all = JSON.stringify(pkg);
      expect(all).not.toContain("TEST_old_handle");
      expect(all).not.toContain("TEST old name");
      expect(pkg.parts.competitive.some((i) => i.provenance.entryId === r.id)).toBe(true);
    });
  }

  it("a chosen reference in the cut's format lends its measured values, never what a look saw", async () => {
    const r = ref(WS_A, LOOKED);
    const pkg = await retrieveEditingContext({ brandId: WS_A, industry: "restaurant", format: "restaurant", referenceIds: [r.id] }, deps({ refs: [r], techniques: [] }));
    const item = pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)!;
    expect(item.style).toEqual({ pacing: { avgShotSec: { min: 2, max: 2 } } });
    // The look's observation stays, as data.
    expect(item.text).toContain("Look: Captions as a model saw them");
  });

  it("a reference with only what a look saw lends nothing", async () => {
    const r = ref(WS_A, { ...LOOKED, characteristics: { captions: { seen: { weight: "bold" } } } });
    const pkg = await retrieveEditingContext({ brandId: WS_A, industry: "restaurant", format: "restaurant", referenceIds: [r.id] }, deps({ refs: [r], techniques: [] }));
    expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style).toBeUndefined();
  });

  it("a test fixture's reference is named as before", async () => {
    const r = ref(WS_A, { ...LOOKED, source: "test_fixture" });
    const pkg = await retrieveEditingContext({ brandId: WS_A, industry: "restaurant", referenceIds: [r.id] }, deps({ refs: [r], techniques: [] }));
    expect(JSON.stringify(pkg.parts.competitive)).toContain("@TEST_old_handle");
  });
});
