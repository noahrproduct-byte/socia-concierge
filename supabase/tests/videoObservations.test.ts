// The one store of what was seen in a video (supabase/video-observations.sql, lib/videoObservations/store.ts) on
// the real migrations (PGlite). No model is called: what a model "saw" here is made up ("TEST").
//
// Noah, 2026-12-05: "The same authorized video should not require repeated paid analysis simply because multiple
// SOCIA features need to understand it. Separate reusable video observations from private brand-specific
// preferences and recommendations."

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { fileKey, igKey, OBSERVATION_LIMITS } from "@/lib/videoObservations/keys";
import { claimObservation, failObservation, finishObservation, readObservation } from "@/lib/videoObservations/store";
import { removeVideo, saveVideo } from "@/lib/editingDna/store";
import type { BrandCtx } from "@/lib/editingKnowledge/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-05T12:00:00.000Z");
const later = (min: number) => new Date(T0.getTime() + min * 60_000);
const SEEN = { text: [{ role: "caption", weight: "bold" }], note: "TEST made up" };
const FRAMES = [{ atSec: 0.2, why: ["opening"] }, { atSec: 9.8, why: ["ending"] }];
const FP = "d".repeat(64);

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["video-observations.sql"] }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("a video is claimed before it is paid for, and paid for once", () => {
  const key = igKey("TESTreel0001")!;
  it("the first request gets the claim; a second at the same moment does not, and is told the video is being looked at", async () => {
    const [a, b] = await Promise.all([claimObservation(svc, key, "typography", 1, T0), claimObservation(svc, key, "typography", 1, T0)]);
    expect([a, b].filter((c) => c.claimed)).toEqual([{ claimed: true, attempt: 1, priorCostMicros: 0 }]);
    expect([a, b].find((c) => !c.claimed)).toMatchObject({ claimed: false });
    expect(await claimObservation(svc, key, "typography", 1, later(1))).toMatchObject({ claimed: false, why: "busy" });
    const row = await readObservation(svc, key, "typography", 1);
    expect(row.ok && row.data).toMatchObject({ status: "pending", attempts: 1, observations: null, costMicros: 0, observedAt: null });
  });

  it("once it is done, everyone who asks is given what was seen, and nobody pays again", async () => {
    expect(await finishObservation(svc, key, "typography", 1, { attempt: 1 }, { observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 31_000 }, later(2))).toEqual({ ok: true, data: true });
    for (const when of [later(3), later(60 * 24 * 30)]) {
      const again = await claimObservation(svc, key, "typography", 1, when);
      expect(again).toMatchObject({ claimed: false, why: "done", row: { status: "ok", observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 31_000, attempts: 1 } });
    }
    // Finishing it twice writes nothing the second time, and does not count its cost twice: it is the same try.
    expect(await finishObservation(svc, key, "typography", 1, { attempt: 1 }, { observations: { other: true }, frames: [], model: "TEST-2", costMicros: 5 }, later(4))).toEqual({ ok: true, data: false });
    const row = await readObservation(svc, key, "typography", 1);
    expect(row.ok && [row.data!.observations, row.data!.model, row.data!.costMicros]).toEqual([SEEN, "TEST-model", 31_000]);
  });

  it("another kind of observation, or another version of the same kind, is its own row and its own claim", async () => {
    expect(await claimObservation(svc, key, "typography", 2, later(5))).toEqual({ claimed: true, attempt: 1, priorCostMicros: 0 });
    const v1 = await readObservation(svc, key, "typography", 1);
    expect(v1.ok && v1.data!.status).toBe("ok");
  });
});

describe("a try that fails or is abandoned", () => {
  const key = igKey("TESTreel0002")!;
  it("is tried again after a while, a few times at most, and what every try cost is kept", async () => {
    const first = await claimObservation(svc, key, "typography", 1, T0);
    expect(first).toEqual({ claimed: true, attempt: 1, priorCostMicros: 0 });
    expect(await failObservation(svc, key, "typography", 1, { attempt: 1 }, { error: "TEST the model answered nothing", costMicros: 10_000 })).toEqual({ ok: true, data: true });
    expect(await claimObservation(svc, key, "typography", 1, later(5))).toMatchObject({ claimed: false, why: "failed_recently" });
    const second = await claimObservation(svc, key, "typography", 1, later(OBSERVATION_LIMITS.retryAfterHours * 60 + 1));
    expect(second).toEqual({ claimed: true, attempt: 2, priorCostMicros: 10_000 });
    // The second try is abandoned (its request died). Not yet stale: nobody takes it. Stale: the next request does.
    const t2 = OBSERVATION_LIMITS.retryAfterHours * 60 + 1;
    expect(await claimObservation(svc, key, "typography", 1, later(t2 + OBSERVATION_LIMITS.staleClaimMinutes - 1))).toMatchObject({ claimed: false, why: "busy" });
    const third = await claimObservation(svc, key, "typography", 1, later(t2 + OBSERVATION_LIMITS.staleClaimMinutes + 1));
    expect(third).toEqual({ claimed: true, attempt: 3, priorCostMicros: 10_000 });
    // The abandoned second try comes back late: it is no longer the try on record, so what it saw is not written.
    // What it cost is counted all the same, because it was spent (the first review found it dropped).
    expect(await finishObservation(svc, key, "typography", 1, { attempt: 2 }, { observations: { late: true }, frames: FRAMES, model: "TEST-late", costMicros: 70_000 }, later(t2 + 30))).toEqual({ ok: true, data: false });
    const mid = await readObservation(svc, key, "typography", 1);
    expect(mid.ok && [mid.data!.status, mid.data!.attempts, mid.data!.costMicros, mid.data!.observations, mid.data!.model]).toEqual(["pending", 3, 80_000, null, null]);
    // The same for a late try that failed.
    expect(await failObservation(svc, key, "typography", 1, { attempt: 2 }, { error: "TEST late", costMicros: 9 })).toEqual({ ok: true, data: false });
    // The third finishes, and the total is every try's.
    expect(await finishObservation(svc, key, "typography", 1, { attempt: 3 }, { observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 30_000 }, later(t2 + 40))).toEqual({ ok: true, data: true });
    const row = await readObservation(svc, key, "typography", 1);
    // 10,000 (the first try) + 70,000 and 9 (the late second, twice) + 30,000 (the third).
    expect(row.ok && [row.data!.status, row.data!.attempts, row.data!.costMicros, row.data!.error, row.data!.observations, row.data!.model]).toEqual(["ok", 3, 110_009, null, SEEN, "TEST-model"]);
    // And a try that comes back after the video is done: its result is not written, its cost is counted.
    expect(await finishObservation(svc, key, "typography", 1, { attempt: 2 }, { observations: { late: true }, frames: [], model: "TEST-late", costMicros: 1 }, later(t2 + 50))).toEqual({ ok: true, data: false });
    const after = await readObservation(svc, key, "typography", 1);
    expect(after.ok && [after.data!.costMicros, after.data!.observations]).toEqual([110_010, SEEN]);
  });

  it("a cost is never negative and never erases what earlier tries cost; two tries closing at once both count", async () => {
    const k = igKey("TESTreel0005")!;
    await claimObservation(svc, k, "typography", 1, T0);
    await failObservation(svc, k, "typography", 1, { attempt: 1 }, { error: "TEST", costMicros: 5_000 });
    const again = await claimObservation(svc, k, "typography", 1, later(OBSERVATION_LIMITS.retryAfterHours * 60 + 1));
    expect(again).toMatchObject({ claimed: true, attempt: 2, priorCostMicros: 5_000 });
    for (const odd of [-9_000, Number.NaN, -Infinity]) await finishObservation(svc, k, "typography", 1, { attempt: 1 }, { observations: SEEN, frames: [], model: "TEST", costMicros: odd }, T0);
    const held = await readObservation(svc, k, "typography", 1);
    expect(held.ok && held.data!.costMicros).toBe(5_000);
    // The second try finishes while a late copy of the first reports its own cost at the same moment.
    await Promise.all([
      finishObservation(svc, k, "typography", 1, { attempt: 2 }, { observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 2_000.4 }, later(400)),
      failObservation(svc, k, "typography", 1, { attempt: 1 }, { error: "TEST late", costMicros: 300 }),
    ]);
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && [row.data!.status, row.data!.costMicros]).toEqual(["ok", 7_300]);
    // Only the server may close a try.
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }]) expect((await refused(db, who, `select public.socia_video_observation_close($1, 'typography', 1, 2, true, '{}'::jsonb, null, 'x', null, 0, now())`, [k])).refused).toBe(true);
  });

  it("out of tries is final", async () => {
    const k = igKey("TESTreel0003")!;
    let t = 0;
    for (let n = 1; n <= OBSERVATION_LIMITS.maxAttempts; n++) {
      const c = await claimObservation(svc, k, "typography", 1, later(t));
      expect(c).toMatchObject({ claimed: true, attempt: n });
      await failObservation(svc, k, "typography", 1, { attempt: n }, { error: "TEST", costMicros: 0 });
      t += OBSERVATION_LIMITS.retryAfterHours * 60 + 1;
    }
    expect(await claimObservation(svc, k, "typography", 1, later(t + 100_000))).toMatchObject({ claimed: false, why: "out_of_tries" });
  });

  it("an observation that is not an object, or a key or kind that is not one, writes nothing", async () => {
    const k = igKey("TESTreel0004")!;
    const c = await claimObservation(svc, k, "typography", 1, T0);
    expect(c.claimed).toBe(true);
    for (const bad of [null, "text", 5, [], [{ role: "caption" }]]) expect(await finishObservation(svc, k, "typography", 1, { attempt: 1 }, { observations: bad, frames: [], model: "TEST", costMicros: 0 }, T0)).toMatchObject({ ok: false });
    expect(await claimObservation(svc, "upload:whatever", "typography", 1, T0)).toMatchObject({ claimed: false, why: "error" });
    expect(await claimObservation(svc, k, "vibes" as never, 1, T0)).toMatchObject({ claimed: false, why: "error" });
    expect(await claimObservation(svc, k, "typography", 0, T0)).toMatchObject({ claimed: false, why: "error" });
    expect(await readObservation(svc, "ig:has space", "typography", 1)).toMatchObject({ ok: false });
  });
});

describe("a customer's file is theirs; a public post is nobody's", () => {
  it("the same file given by two customers is two rows: neither reads, pays for or overwrites the other's", async () => {
    const [mine, theirs] = [fileKey(U.O, FP)!, fileKey(U.A, FP)!];
    expect(mine).not.toBe(theirs);
    expect(await claimObservation(svc, mine, "typography", 1, T0)).toEqual({ claimed: true, attempt: 1, priorCostMicros: 0 });
    await finishObservation(svc, mine, "typography", 1, { attempt: 1 }, { observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0);
    // The other customer's is not done because this one is: it is claimed afresh.
    expect(await claimObservation(svc, theirs, "typography", 1, T0)).toEqual({ claimed: true, attempt: 1, priorCostMicros: 0 });
    const rows = (await db.query<{ video_key: string; owner_id: string | null }>(`select video_key, owner_id from public.video_observations where video_key like 'file:%' order by video_key`)).rows;
    expect(rows).toEqual([{ video_key: mine, owner_id: U.O }, { video_key: theirs, owner_id: U.A }].sort((a, b) => (a.video_key < b.video_key ? -1 : 1)));
  });

  it("the table holds nothing about a brand, a public post's row has no owner, and a file's row names the customer its key names", async () => {
    const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'video_observations' order by column_name`)).rows.map((r) => r.column_name);
    expect(cols).toEqual(["attempts", "claimed_at", "cost_micros", "error", "frames", "kind", "model", "observations", "observed_at", "owner_id", "status", "version", "video_key"]);
    const insert = (key: string, owner: string | null) => db.query(`insert into public.video_observations (video_key, kind, version, owner_id) values ($1, 'typography', 7, $2)`, [key, owner]);
    await expect(insert("ig:TESTreel0009", U.O)).rejects.toThrow(/video_observations_whose/);
    await expect(insert(fileKey(U.O, "e".repeat(64))!, null)).rejects.toThrow(/video_observations_whose/);
    await expect(insert(fileKey(U.O, "e".repeat(64))!, U.A)).rejects.toThrow(/video_observations_whose/);
    await expect(insert("upload:whatever", null)).rejects.toThrow(/video_observations_whose/);
    await expect(db.query(`update public.video_observations set status = 'ok' where video_key = $1 and version = 2`, [igKey("TESTreel0001")])).rejects.toThrow(/video_observations_done/);
  });

  it("no signed-in or signed-out session reads or writes a row", async () => {
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }, { role: "authenticated" as const, uid: U.A }]) {
      expect((await refused(db, who, `select * from public.video_observations`)).refused).toBe(true);
      expect((await refused(db, who, `insert into public.video_observations (video_key, kind, version) values ('ig:TESTreel0010', 'typography', 1)`)).refused).toBe(true);
      expect((await refused(db, who, `update public.video_observations set observations = '{}'::jsonb`)).refused).toBe(true);
      expect((await refused(db, who, `delete from public.video_observations`)).refused).toBe(true);
    }
    const granted = (await db.query(`select grantee from information_schema.role_table_grants where table_schema = 'public' and table_name = 'video_observations' and grantee in ('anon', 'authenticated', 'PUBLIC')`)).rows;
    expect(granted).toEqual([]);
    const facts = (await db.query<{ rls: boolean; anon: boolean }>(`select (select c.relrowsecurity from pg_class c where c.oid = 'public.video_observations'::regclass) as rls, has_function_privilege('anon', 'public.socia_video_observations_orphan()', 'execute') as anon`)).rows[0];
    expect(facts).toEqual({ rls: true, anon: false });
  });
});

describe("a customer's file that leaves their editing profiles takes what was seen in it with it", () => {
  const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
  const video = async (b: BrandCtx, ref: string, fingerprint: string) => {
    const v = await saveVideo(b, { origin: "connected", platform: "instagram", sourceRef: ref, fingerprint, label: `TEST ${ref}`, isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "pending", analysisVersion: 1 });
    if (!v.ok) throw new Error(v.error);
    return v.data;
  };
  it("when the last of the customer's videos with that file is removed; not before; and never another customer's or a public post's", async () => {
    const fp = "f".repeat(64);
    const [k, other, post] = [fileKey(U.O, fp)!, fileKey(U.A, fp)!, igKey("TESTreel0020")!];
    for (const key of [k, other, post]) { await claimObservation(svc, key, "typography", 1, T0); await finishObservation(svc, key, "typography", 1, { attempt: 1 }, { observations: SEEN, frames: FRAMES, model: "TEST", costMicros: 1 }, T0); }
    // The same file is in two of the customer's brands.
    const [a, b] = [await video(brand(U.O, W.W1), "TEST-obs-1", fp), await video(brand(U.O, W.W2), "TEST-obs-2", fp)];
    const there = async (key: string) => { const r = await readObservation(svc, key, "typography", 1); return r.ok && r.data !== null; };
    await removeVideo(brand(U.O, W.W1), a.id);
    expect(await there(k)).toBe(true);
    await removeVideo(brand(U.O, W.W2), b.id);
    expect([await there(k), await there(other), await there(post)]).toEqual([false, true, true]);
  });

  it("the file can be run again and nothing changes", async () => {
    const before = JSON.stringify((await db.query(`select * from public.video_observations order by video_key, kind, version`)).rows);
    await db.exec(readFileSync(join(process.cwd(), "supabase", "video-observations.sql"), "utf8"));
    expect(JSON.stringify((await db.query(`select * from public.video_observations order by video_key, kind, version`)).rows)).toBe(before);
  });
});
