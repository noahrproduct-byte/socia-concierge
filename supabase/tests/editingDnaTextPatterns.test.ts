// A brand's text patterns from the real rows (lib/editingDna/textPatternsLoad.ts) on the real migrations (PGlite):
// the brand's own videos, and what was seen in each file as the store of what was seen holds it. Every observation
// here is made up ("TEST"): no model was called.
//   O    an owner with two brands (W1, W2)
//   A    another customer (WA)

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { saveVideo, setVideoExcluded } from "@/lib/editingDna/store";
import { brandTextPatterns } from "@/lib/editingDna/textPatternsLoad";
import { TEXT_NOTES } from "@/lib/editingDna/textPatterns";
import { fileKey, igKey } from "@/lib/videoObservations/keys";
import { READ_MANY_AT_ONCE, claimObservation, failObservation, finishObservation, readObservations } from "@/lib/videoObservations/store";
import { typographyFrom, type Typography } from "@/lib/videoObservations/typography";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-05T12:00:00.000Z");
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }];
const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
const caption = (over: Record<string, unknown> = {}) => ({
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell",
  highlight: "none", highlightColor: "cannot_tell", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high", ...over,
});
const seenAs = (over: Record<string, unknown> = {}): Typography => typographyFrom({ hasText: true, elements: [caption(over)] }, FRAMES);
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
const video = async (b: BrandCtx, ref: string, n: number, over: Record<string, unknown> = {}) => {
  const v = await saveVideo(b, { origin: "connected", platform: "instagram", sourceRef: ref, fingerprint: fp(n), label: `TEST ${ref}`, isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, measurements: { durationSec: 10 }, publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`, ...over } as never);
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const looked = async (key: string, t: Typography) => {
  const c = await claimObservation(svc, key, "typography", 1, T0);
  if (!c.claimed) throw new Error(`not claimed: ${key}`);
  const done = await finishObservation(svc, key, "typography", 1, c, { observations: t, frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0);
  if (!done.ok) throw new Error(done.error);
};
const patterns = async (b: BrandCtx) => { const p = await brandTextPatterns(b, svc); if (!p.ok) throw new Error(p.error); return p.data; };
const weight = (p: Awaited<ReturnType<typeof patterns>>) => p.patterns.find((x) => x.role === "caption" && x.property === "weight");

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("a brand's text patterns come from its own videos and what was seen in this customer's files", () => {
  const O1 = () => brand(U.O, W.W1);
  let ids: string[] = [];

  it("a brand nobody has looked at says so, and states nothing", async () => {
    ids = [];
    for (const n of [1, 2, 3, 4]) ids.push((await video(O1(), `TEST-tp-${n}`, n)).id);
    expect(await patterns(O1())).toEqual({ looked: 0, withText: 0, roles: [], patterns: [], notes: [TEXT_NOTES.noneLooked] });
  });

  it("the videos that were looked at are counted, and the one that was not is not", async () => {
    for (const n of [1, 2, 3]) await looked(fileKey(U.O, fp(n))!, seenAs({ weight: n === 3 ? "regular" : "bold" }));
    const p = await patterns(O1());
    expect([p.looked, p.withText, p.roles.map((r) => [r.role, r.seen, r.of])]).toEqual([3, 3, [["caption", 3, 3]]]);
    expect(weight(p)).toMatchObject({ usual: true, value: "bold", seen: 2, of: 3, differing: [ids[2]], says: "Captions: the weight is bold in 2 of 3 videos." });
    expect([...weight(p)!.agreeing].sort()).toEqual([ids[0], ids[1]].sort());
  });

  it("another customer's look at the same file, a public post's row, a failed try, a try under way and another version are none of them read", async () => {
    const before = await patterns(O1());
    // The fourth video's file: looked at by another customer, and tried and failed by this one.
    await looked(fileKey(U.A, fp(4))!, seenAs({ weight: "thin" }));
    await looked(fileKey(U.A, fp(1))!, seenAs({ weight: "thin" }));
    await looked(igKey("TESTtp0001")!, seenAs({ weight: "thin" }));
    const failed = await claimObservation(svc, fileKey(U.O, fp(4))!, "typography", 1, T0);
    if (!failed.claimed) throw new Error("not claimed");
    await failObservation(svc, fileKey(U.O, fp(4))!, "typography", 1, failed, { error: "TEST", costMicros: 0 });
    // Another version of the shape for a file that is counted.
    await db.query(`insert into public.video_observations (video_key, kind, version, owner_id, status, observations, observed_at) values ($1, 'typography', 2, $2, 'ok', $3::jsonb, now())`, [fileKey(U.O, fp(1)), U.O, JSON.stringify(seenAs({ weight: "thin" }))]);
    expect(await patterns(O1())).toEqual(before);
    expect(JSON.stringify((await patterns(O1())).patterns)).not.toContain('"thin"');
    // A try under way for a file that was looked at before is not possible (the row is done); one for a new file is not read.
    const under = await video(O1(), "TEST-tp-5", 5);
    expect((await claimObservation(svc, fileKey(U.O, fp(5))!, "typography", 1, T0)).claimed).toBe(true);
    expect((await patterns(O1())).looked).toBe(3);
    ids.push(under.id);
  });

  it("the customer's other brand with the same file has it too: what was seen in a customer's file is theirs across their brands", async () => {
    const O2 = brand(U.O, W.W2);
    for (const n of [1, 2, 3]) await video(O2, `TEST-tp2-${n}`, n);
    expect(weight(await patterns(O2))).toMatchObject({ value: "bold", seen: 2, of: 3 });
    // The other customer's brand, holding the same three files, has only what was seen for that customer.
    const A = brand(U.A, W.WA);
    for (const n of [1, 2, 4]) await video(A, `TEST-tpa-${n}`, n);
    const theirs = await patterns(A);
    expect([theirs.looked, theirs.roles.map((r) => [r.seen, r.of]), theirs.patterns]).toEqual([2, [[2, 2]], []]);
    expect(theirs.notes).toContain(TEXT_NOTES.roleTooFew("caption", 2));
  });

  it("a video the customer takes out of the profile leaves the counts at once, and comes back when put back", async () => {
    expect((await setVideoExcluded(O1(), ids[2], true)).ok).toBe(true);
    const p = await patterns(O1());
    expect([p.looked, p.patterns]).toEqual([2, []]);
    expect((await setVideoExcluded(O1(), ids[2], false)).ok).toBe(true);
    expect(weight(await patterns(O1()))).toMatchObject({ seen: 2, of: 3 });
  });

  it("a video the customer uploaded is the brand's own, and a brand with many videos is asked about all of them", async () => {
    const N = brand(U.N, "99999999-6666-4000-8000-000000000001");
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST many', false)`, [N.workspace!.id, U.N]);
    // 130 videos; the six that were looked at are the first, the middle and the last ones listed, in whichever
    // order the rows come back, and one of them is an upload.
    for (let n = 1; n <= 130; n++) await video(N, `TEST-many-${n}`, 20 + n, { publishedAt: "2026-10-01T12:00:00.000Z", ...(n === 65 ? { origin: "own_upload" } : {}) });
    for (const n of [1, 2, 65, 66, 129, 130]) await looked(fileKey(U.N, fp(20 + n))!, seenAs({ weight: "heavy" }));
    const p = await patterns(N);
    expect([p.looked, weight(p)?.value, weight(p)?.seen, weight(p)?.of]).toEqual([6, "heavy", 6, 6]);
  }, 120_000);

  it("a store of what was seen that cannot be read is an error, never \"nothing was looked at\"", async () => {
    const answersWithError: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "TEST the store is down" } }) : answersWithError), apply: () => answersWithError });
    const r = await brandTextPatterns(O1(), { from: () => answersWithError } as never);
    expect(r).toEqual({ ok: false, code: "db", error: "SOCIA couldn't read what was seen in the brand's videos: TEST the store is down" });
  });
});

describe("reading what was seen in many videos at once", () => {
  it("gives the finished observations among the keys asked for, however many are asked, and nothing for what is not a key", async () => {
    const many = Array.from({ length: 450 }, (_, i) => fileKey(U.O, fp(100 + (i % 150)).slice(0, 60) + i.toString(16).padStart(4, "0"))!);
    await looked(many[7], seenAs());
    await looked(many[333], seenAs({ weight: "light" }));
    const r = await readObservations(svc, [...many, "upload:whatever", "ig:has space", many[7]], "typography", 1);
    if (!r.ok) throw new Error(r.error);
    expect(Array.from(r.data.keys()).sort()).toEqual([many[7], many[333]].sort());
    expect((r.data.get(many[333])!.observations as Typography).elements[0].weight).toBe("light");
    expect(await readObservations(svc, [], "typography", 1)).toEqual({ ok: true, data: new Map() });
    // Few enough keys in one request that its address stays short.
    expect(READ_MANY_AT_ONCE * 110).toBeLessThan(5_000);
    expect(await readObservations(svc, many, "vibes" as never, 1)).toMatchObject({ ok: false });
    expect(await readObservations(svc, many, "typography", 0)).toMatchObject({ ok: false });
  });
});
