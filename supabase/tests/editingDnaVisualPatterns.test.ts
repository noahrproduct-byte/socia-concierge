// A brand's composition, editing technique and colour patterns from the real rows
// (lib/editingDna/visualPatternsLoad.ts) on the real migrations (PGlite): the brand's own videos, and what was seen in
// each file as the store of what was seen holds it. Every observation here is made up ("TEST"): no model was called.
//   O    an owner with a brand (W1)
//   A    another customer (WA)

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { saveVideo, setVideoExcluded } from "@/lib/editingDna/store";
import { brandVisualPatterns } from "@/lib/editingDna/visualPatternsLoad";
import { VISUAL_NOTES } from "@/lib/editingDna/visualPatterns";
import { fileKey, igKey, type ObservationKind } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { colorFrom, compositionFrom, techniquesFrom } from "@/lib/videoObservations/visual";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-05T12:00:00.000Z");
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
const comp = (framing: string) => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing, subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) }, FRAMES);
const tech = (layout: string) => techniquesFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, layout, graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) }, FRAMES);
const col = (temperature: string) => colorFrom({ palette: ["#ffffff"], temperature, saturation: "natural", contrast: "medium", brightness: "bright", grade: "none_apparent", consistent: "yes", confidence: "high" }, FRAMES);
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
const video = async (b: BrandCtx, ref: string, n: number) => {
  const v = await saveVideo(b, { origin: "connected", platform: "instagram", sourceRef: ref, fingerprint: fp(n), label: `TEST ${ref}`, isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, measurements: { durationSec: 10 }, publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z` } as never);
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const looked = async (key: string, kind: ObservationKind, observations: unknown) => {
  const c = await claimObservation(svc, key, kind, 1, T0);
  if (!c.claimed) throw new Error(`not claimed: ${key} ${kind}`);
  const done = await finishObservation(svc, key, kind, 1, c, { observations, frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0);
  if (!done.ok) throw new Error(done.error);
};
/** All three kinds for one file, alike but for the framing, the layout and the temperature. */
const lookedAll = async (key: string, framing: string, layout = "full_frame", temperature = "warm") => {
  await looked(key, "composition", comp(framing));
  await looked(key, "techniques", tech(layout));
  await looked(key, "color", col(temperature));
};
const patterns = async (b: BrandCtx) => { const p = await brandVisualPatterns(b, svc); if (!p.ok) throw new Error(p.error); return p.data; };
const of = (p: Awaited<ReturnType<typeof patterns>>, kind: string, property: string) => p.patterns.find((x) => x.kind === kind && x.property === property);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("a brand's visual patterns come from its own videos and what was seen in this customer's files", () => {
  const O1 = () => brand(U.O, W.W1);
  let ids: string[] = [];

  it("a brand nobody has looked at says so, and states nothing", async () => {
    ids = [];
    for (const n of [1, 2, 3, 4]) ids.push((await video(O1(), `TEST-vp-${n}`, n)).id);
    expect(await patterns(O1())).toEqual({ looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.noneLooked] });
  });

  it("each of the three kinds is read at its own version, and the video that was not looked at is not counted", async () => {
    for (const n of [1, 2, 3]) await lookedAll(fileKey(U.O, fp(n))!, n === 3 ? "wide" : "close_up");
    const p = await patterns(O1());
    expect([p.looked, p.kinds.map((k) => [k.kind, k.described, k.counted])]).toEqual([3, [["composition", 3, 3], ["techniques", 3, 3], ["color", 3, 3]]]);
    expect(of(p, "composition", "framing")).toMatchObject({ usual: true, value: "close_up", seen: 2, of: 3, differing: [ids[2]] });
    expect(of(p, "techniques", "layout")).toMatchObject({ value: "full_frame", seen: 3, of: 3 });
    expect(of(p, "color", "temperature")).toMatchObject({ value: "warm", seen: 3, of: 3 });
  });

  it("another customer's rows for the same files, a public post's row and another version are never read", async () => {
    const before = await patterns(O1());
    // The other customer looked at this customer's fourth file and at a counted one, and saw something else.
    await lookedAll(fileKey(U.A, fp(4))!, "extreme_wide", "collage", "cool");
    await lookedAll(fileKey(U.A, fp(1))!, "extreme_wide", "collage", "cool");
    // A public post's row.
    await lookedAll(igKey("TESTvp0001")!, "extreme_wide", "collage", "cool");
    // Another version of the shape for a counted file.
    await db.query(`insert into public.video_observations (video_key, kind, version, owner_id, status, observations, observed_at) values ($1, 'composition', 2, $2, 'ok', $3::jsonb, now())`, [fileKey(U.O, fp(1)), U.O, JSON.stringify({ ...comp("extreme_wide"), version: 2 })]);
    const after = await patterns(O1());
    expect(after).toEqual(before);
    expect(JSON.stringify(after.patterns)).not.toMatch(/extreme_wide|collage|cool/);
    // The other customer's brand holding the same files sees only what was seen for that customer.
    const A = brand(U.A, W.WA);
    for (const n of [1, 4]) await video(A, `TEST-vpa-${n}`, n);
    const theirs = await patterns(A);
    expect([theirs.looked, theirs.patterns]).toEqual([2, []]);
    expect(theirs.notes).toContain(VISUAL_NOTES.kindTooFew("composition", 2));
  });

  it("a video the customer takes out of the profile is not counted, and comes back when put back", async () => {
    expect((await setVideoExcluded(O1(), ids[2], true)).ok).toBe(true);
    const p = await patterns(O1());
    expect([p.looked, p.patterns]).toEqual([2, []]);
    expect(JSON.stringify(p)).not.toContain(ids[2]);
    expect((await setVideoExcluded(O1(), ids[2], false)).ok).toBe(true);
    expect(of(await patterns(O1()), "composition", "framing")).toMatchObject({ seen: 2, of: 3 });
  });

  it("a store of what was seen that cannot be read is an error, never \"nothing was looked at\"", async () => {
    const answersWithError: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "TEST the store is down" } }) : answersWithError), apply: () => answersWithError });
    const r = await brandVisualPatterns(O1(), { from: () => answersWithError } as never);
    expect(r).toEqual({ ok: false, code: "db", error: "SOCIA couldn't read what was seen in the brand's videos: TEST the store is down" });
  });
});
