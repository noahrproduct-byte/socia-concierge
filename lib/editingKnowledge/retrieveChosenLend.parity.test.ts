// Parity: with the decision step off (no `lendChosen` on the loaders), a package with a started Reel's reference
// chosen for the edit is byte for byte what main's code made before chosen references could lend what a look saw.
// The hash below was taken from main's code (c0499d9c) before the change. Synthetic records only.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { retrieveEditingContext } from "./retrieve";
import { WS_A, deps, pref, ref, seen, stated } from "./testFixtures";

const T = "2026-11-01T00:00:00.000Z";
const fixed = (id: string) => ({ id, createdAt: T, updatedAt: T, discoveredAt: T });

describe("a chosen reference with the decision step off", () => {
  it("is the package main made", async () => {
    const r = ref(WS_A, {
      platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTpar01/", industry: "restaurant", source: "user_selected", isSynthetic: true,
      availability: seen, analysisStatus: "partial", format: "restaurant",
      characteristics: { pacing: { avgShotSec: { min: 2, max: 2 } }, captions: { seen: { position: "top", letterCase: "upper" } }, composition: { seen: { framing: "close_up" } } },
      observations: [
        { fromSec: 0, toSec: 3, kind: "caption", text: "Look: Captions as a model saw them in 2 still frames; the model's confidence: high. Not measured.", basis: "described" },
        { fromSec: 0, toSec: 3, kind: "framing", text: "Look: framing as a model saw it in 3 still frames; the model's lowest confidence: medium. Not measured.", basis: "described" },
      ],
    }, fixed("33333333-5555-4000-8000-000000000003"));
    const p = pref(WS_A, { ...stated, category: "captions", name: "TEST captions at the bottom", value: { captions: { placement: { slot: "bottom" } } } }, { id: "44444444-5555-4000-8000-000000000004" });
    const pkg = await retrieveEditingContext({ brandId: WS_A, industry: "restaurant", format: "restaurant", referenceIds: [r.id] }, { ...deps({ refs: [r], prefs: [p], techniques: [] }), clock: () => 0 });
    expect(createHash("sha256").update(JSON.stringify(pkg)).digest("hex")).toBe("5c428753a9ca1cb256c4c72a84a9e9a849c0f21c23094a4eb3be0932fa12b528");
  });
});
