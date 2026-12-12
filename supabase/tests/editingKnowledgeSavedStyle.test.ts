// A malformed saved style through the real store on the real migrations (PGlite): the default brand's profile holds a
// confirmed video style whose palette is a string (and a logo spot that is a number), beside a stored explicit
// preference. Retrieval returns a package, the explicit preference is in it and decides its path, the rest of the
// saved style is still read, and a constraint names the saved style's field and why it could not be read. Before the
// reader read stored data field by field (4f60bb46), retrieval threw here. lib/editingKnowledge/existingStyleReader.test.ts
// holds the in-memory side. Every record is synthetic: "TEST" in its name, is_synthetic true.

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { retrieveEditingContext, storeDeps } from "@/lib/editingKnowledge/retrieve";

let db: Db;
let A: BrandCtx;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
let prefId = "";
const AT = "2026-11-28T10:00:00.000Z";
const F_VS = "brand_detail.videoStyle";

const malformed = {
  videoStyle: {
    version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at: AT, limitations: [],
    sources: [1, 2, 3].map((i) => ({ id: String(i), from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 + i })),
    measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] } },
    identity: { background: "", text: "#FFFFFF", accent: "", palette: "#111111, #FFD400", font: "condensed", type: "TEST bold condensed capitals", logo: { spot: 3, what: "" }, characters: "", stage: "", formats: [] },
    structure: { hooks: [], pacing: "", spines: [], endings: [] },
  },
};

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  A = { client: pgClient(db, { role: "authenticated", uid: U.A }), ownerId: U.A, workspace: { id: W.WA } };
  svc = pgClient(db, { role: "service_role" });
  // WA is a default brand, so its brand fields are on the owner's profile (lib/context.ts brandWorkspace).
  await db.query(`update public.profiles set brand_detail = $1::jsonb where user_id = $2`, [JSON.stringify(malformed), U.A]);
  const p = await createPreference(A, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: "TEST A slow pacing", value: { pacing: { rhythm: "slow" } } }, "TEST");
  expect(p.ok).toBe(true);
  prefId = p.ok ? p.data.id : "";
}, 180_000);

describe("a confirmed saved style with a malformed palette, through the store", () => {
  it("retrieval returns a package with the explicit preference, the rest of the saved style, and a constraint naming the field", async () => {
    const pkg = await retrieveEditingContext({ brandId: W.WA, brief: { prompt: "TEST a video" }, maxChars: 1e9 }, { ...storeDeps(A, svc, { patternScope: null }), sequential: true });
    // The stored explicit preference is there and decides its path.
    expect(pkg.decisions.find((d) => d.path === "pacing.rhythm")!.winner).toMatchObject({ rank: "confirmed_preference", value: "slow", provenance: { entryId: prefId } });
    // The rest of the saved style was read: the confirmed type and text colour, and the measured pacing.
    const dna = pkg.parts.personal_dna.map((i) => i.provenance.entryId);
    expect(dna).toEqual(expect.arrayContaining([prefId, `${F_VS}.identity.type`, `${F_VS}.measured.own`]));
    expect(pkg.decisions.find((d) => d.path === "typography.color")!.winner).toMatchObject({ rank: "confirmed_preference", value: "#ffffff" });
    // The palette and the logo spot by name, at their rank, and said in constraints.
    for (const [field, name] of [[`${F_VS}.identity.palette`, `Video style palette "#111111, #FFD400"`], [`${F_VS}.identity.logo.spot`, "Video style logo spot 3"]]) {
      expect(pkg.filtered.items).toContainEqual(expect.objectContaining({ entryId: field, name, kind: "confirmed", rank: "confirmed_preference", library: "brand", stage: "load" }));
      expect(pkg.constraints.filter((c) => c.kind === "missing_data" && c.provenance.entryId === field && c.text.startsWith(`${name} (set or confirmed by the person) was not used:`))).toHaveLength(1);
    }
    // Retrieval did not give up on the existing style as a whole.
    expect(pkg.constraints.some((c) => c.text.startsWith("The brand's existing style (brand_detail) could not be read"))).toBe(false);
  });
});
