// A cut's text safe zone (lib/safeZones.ts) and the brand look decided for it (brandLook.ts) survive a person's save
// (revalidateEdl), and a value that is not one of theirs is not carried. No model, no database.
import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "./opportunityEdl.fixtures";
import { revalidateEdl, validateEdl, type ClipForEdl } from "./edl";
import { DEFAULT_STYLE } from "./style";
import type { Edl } from "./types";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));

function cut(): Edl {
  const { edl } = validateEdl({
    segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4 }],
    text: [{ at: 0, end: 2, text: "TEST the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [],
  }, forEdl);
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  return edl;
}

describe("revalidateEdl keeps a cut's safe zone and brand look", () => {
  it("keeps both as they were", () => {
    const at = "2026-12-08T00:00:00.000Z";
    const saved = revalidateEdl({ ...cut(), safeZone: "meta_ad", brandLook: { id: "TEST-look", at } }, forEdl).edl;
    expect(saved.safeZone).toBe("meta_ad");
    expect(saved.brandLook).toEqual({ id: "TEST-look", at });
  });

  it("carries neither where the cut had none, or one that is not a zone or a look", () => {
    const plain = revalidateEdl(cut(), forEdl).edl;
    expect(plain.safeZone).toBeUndefined();
    expect(plain.brandLook).toBeUndefined();
    const bad = revalidateEdl({ ...cut(), safeZone: "TEST-nowhere" as never, brandLook: { id: "TEST-look", at: "not a time" } }, forEdl).edl;
    expect(bad.safeZone).toBeUndefined();
    expect(bad.brandLook).toBeUndefined();
  });
});
