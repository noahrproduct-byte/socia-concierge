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
import { HEARD_KINDS, LOOK_KINDS, fileKey, igKey, OBSERVATION_LIMITS } from "@/lib/videoObservations/keys";
import { NOT_AN_OBSERVATION, NOT_A_NOTE, OBSERVATION_GONE, claimObservation, failObservation, finishObservation, noteTry, readObservation, readObservationStates, readObservations } from "@/lib/videoObservations/store";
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
    // The first try is closed a second time now that the row has moved on (a retry of its own request, say). It
    // was counted when it first closed, so nothing is added: the second review found the 10,000 counted twice here.
    expect(await failObservation(svc, key, "typography", 1, { attempt: 1 }, { error: "TEST again", costMicros: 10_000 })).toEqual({ ok: true, data: false });
    const once = await readObservation(svc, key, "typography", 1);
    expect(once.ok && [once.data!.status, once.data!.attempts, once.data!.costMicros, once.data!.error]).toEqual(["pending", 2, 10_000, null]);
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
    // The same late try closing again, as failed this time: it has been counted, so nothing is added.
    expect(await failObservation(svc, key, "typography", 1, { attempt: 2 }, { error: "TEST late", costMicros: 9 })).toEqual({ ok: true, data: false });
    // The third finishes, and the total is every try's.
    expect(await finishObservation(svc, key, "typography", 1, { attempt: 3 }, { observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 30_000 }, later(t2 + 40))).toEqual({ ok: true, data: true });
    const row = await readObservation(svc, key, "typography", 1);
    // 10,000 (the first try) + 70,000 (the late second, once) + 30,000 (the third).
    expect(row.ok && [row.data!.status, row.data!.attempts, row.data!.costMicros, row.data!.error, row.data!.observations, row.data!.model]).toEqual(["ok", 3, 110_000, null, SEEN, "TEST-model"]);
    // Any try closing again after the video is done: nothing of the finished row changes, and nothing is added.
    for (const attempt of [1, 2, 3]) {
      expect(await finishObservation(svc, key, "typography", 1, { attempt }, { observations: { late: true }, frames: [], model: "TEST-late", costMicros: 1 }, later(t2 + 50))).toEqual({ ok: true, data: false });
      expect(await failObservation(svc, key, "typography", 1, { attempt }, { error: "TEST late", costMicros: 1, model: "TEST-late" })).toEqual({ ok: true, data: false });
    }
    const after = await readObservation(svc, key, "typography", 1);
    expect(after.ok && [after.data!.status, after.data!.costMicros, after.data!.observations, after.data!.model, after.data!.error]).toEqual(["ok", 110_000, SEEN, "TEST-model", null]);
    expect((await db.query<{ costed: number[] }>(`select costed from public.video_observations where video_key = $1 and version = 1`, [key])).rows[0].costed).toEqual([1, 2, 3]);
  });

  it("a try that was taken over and never closed is counted when it comes back, once, and a try the row never had is not", async () => {
    const k = igKey("TESTreel0006")!;
    await claimObservation(svc, k, "typography", 1, T0);
    // Abandoned, taken over when stale.
    expect(await claimObservation(svc, k, "typography", 1, later(OBSERVATION_LIMITS.staleClaimMinutes + 1))).toMatchObject({ claimed: true, attempt: 2, priorCostMicros: 0 });
    const cost = async () => { const r = await readObservation(svc, k, "typography", 1); return r.ok ? r.data!.costMicros : null; };
    expect(await failObservation(svc, k, "typography", 1, { attempt: 1 }, { error: "TEST late", costMicros: 4_000 })).toEqual({ ok: true, data: false });
    expect(await cost()).toBe(4_000);
    expect(await failObservation(svc, k, "typography", 1, { attempt: 1 }, { error: "TEST late", costMicros: 4_000 })).toEqual({ ok: true, data: false });
    expect(await cost()).toBe(4_000);
    // A try with a number the row has never had: nothing is known about it, so nothing is written or counted.
    for (const attempt of [3, 9, 0, -1]) expect(await failObservation(svc, k, "typography", 1, { attempt }, { error: "TEST", costMicros: 999 }), String(attempt)).toEqual({ ok: false, error: OBSERVATION_GONE });
    expect(await cost()).toBe(4_000);
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && [row.data!.status, row.data!.attempts]).toEqual(["pending", 2]);
  });

  it("a cost is never negative and never erases what earlier tries cost; two tries closing at once both count", async () => {
    const k = igKey("TESTreel0005")!;
    await claimObservation(svc, k, "typography", 1, T0);
    // The first try is abandoned and taken over; it has not closed yet.
    const again = await claimObservation(svc, k, "typography", 1, later(OBSERVATION_LIMITS.staleClaimMinutes + 1));
    expect(again).toMatchObject({ claimed: true, attempt: 2, priorCostMicros: 0 });
    // The second try finishes while the first comes back late and reports its own cost at the same moment.
    await Promise.all([
      finishObservation(svc, k, "typography", 1, { attempt: 2 }, { observations: SEEN, frames: FRAMES, model: "TEST-model", costMicros: 2_000.4 }, later(400)),
      failObservation(svc, k, "typography", 1, { attempt: 1 }, { error: "TEST late", costMicros: 300 }),
    ]);
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && [row.data!.status, row.data!.costMicros, row.data!.observations]).toEqual(["ok", 2_300, SEEN]);

    // A cost that is not a count of money spent adds nothing, on the try on record and on a late one, through the
    // store and when the database's own function is handed one.
    const n = igKey("TESTreel0007")!;
    const cost = async () => { const r = await readObservation(svc, n, "typography", 1); return r.ok ? r.data!.costMicros : null; };
    let at = 0;
    for (const odd of [-9_000, Number.NaN, -Infinity]) {
      const c = await claimObservation(svc, n, "typography", 1, later(at));
      if (!c.claimed) throw new Error(`not claimed at ${at}`);
      expect(await failObservation(svc, n, "typography", 1, c, { error: "TEST", costMicros: odd }), String(odd)).toEqual({ ok: true, data: true });
      expect(await cost(), String(odd)).toBe(0);
      at += OBSERVATION_LIMITS.retryAfterHours * 60 + 1;
    }
    const m = igKey("TESTreel0008")!;
    await claimObservation(svc, m, "typography", 1, T0);
    const direct = await db.query<{ r: string }>(`select public.socia_video_observation_close($1, 'typography', 1, 1, false, null, null, null, 'TEST', $2, null) as r`, [m, -500]);
    expect(direct.rows[0].r).toBe("written");
    const held = await readObservation(svc, m, "typography", 1);
    expect(held.ok && [held.data!.status, held.data!.costMicros]).toEqual(["failed", 0]);
    // Only the server may close a try.
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }]) expect((await refused(db, who, `select public.socia_video_observation_close($1, 'typography', 1, 2, true, '{}'::jsonb, null, 'x', null, 0, now())`, [k])).refused).toBe(true);
  });

  it("two requests taking over the same failed or abandoned try at the same moment: one gets it, the other is told it was taken", async () => {
    // The consolidated review found no test holding this: without the check that nobody took the row since it was
    // read, both would get a claim and both would pay.
    for (const [short, wait] of [["TESTreel0030", OBSERVATION_LIMITS.retryAfterHours * 60 + 1], ["TESTreel0031", OBSERVATION_LIMITS.staleClaimMinutes + 1]] as [string, number][]) {
      const k = igKey(short)!;
      const first = await claimObservation(svc, k, "typography", 1, T0);
      if (!first.claimed) throw new Error("not claimed");
      // One failed and waited out its retry time; the other was abandoned and went stale.
      if (short === "TESTreel0030") await failObservation(svc, k, "typography", 1, first, { error: "TEST", costMicros: 0 });
      const both = await Promise.all([claimObservation(svc, k, "typography", 1, later(wait)), claimObservation(svc, k, "typography", 1, later(wait))]);
      expect(both.filter((c) => c.claimed), short).toEqual([{ claimed: true, attempt: 2, priorCostMicros: 0 }]);
      expect(both.find((c) => !c.claimed), short).toMatchObject({ claimed: false, why: "taken" });
      const row = await readObservation(svc, k, "typography", 1);
      expect(row.ok && [row.data!.status, row.data!.attempts], short).toEqual(["pending", 2]);
    }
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

  it("something that is not an observation is a failed try, with what it cost; a key or kind that is not one writes nothing", async () => {
    const k = igKey("TESTreel0004")!;
    let at = 0;
    let total = 0;
    for (const bad of [null, "text", [{ role: "caption" }]]) {
      const c = await claimObservation(svc, k, "typography", 1, later(at));
      if (!c.claimed) throw new Error(`not claimed at ${at}`);
      // The second review found the row left pending with a cost of 0 here, though the call was paid for.
      expect(await finishObservation(svc, k, "typography", 1, c, { observations: bad, frames: [], model: "TEST-model", costMicros: 7_000 }, later(at))).toEqual({ ok: false, error: NOT_AN_OBSERVATION });
      total += 7_000;
      const row = await readObservation(svc, k, "typography", 1);
      expect(row.ok && [row.data!.status, row.data!.costMicros, row.data!.observations, row.data!.error, row.data!.model]).toEqual(["failed", total, null, NOT_AN_OBSERVATION, "TEST-model"]);
      at += OBSERVATION_LIMITS.retryAfterHours * 60 + 1;
    }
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
    expect(cols).toEqual(["attempts", "claimed_at", "cost_micros", "costed", "error", "frames", "kind", "model", "observations", "observed_at", "owner_id", "status", "version", "video_key"]);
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

  it("a try that closes after its row has gone is told so: nothing is written, and its cost is on no row", async () => {
    const fp = "a".repeat(64);
    const k = fileKey(U.O, fp)!;
    const v = await video(brand(U.O, W.W1), "TEST-obs-gone", fp);
    const c = await claimObservation(svc, k, "typography", 1, T0);
    if (!c.claimed) throw new Error("not claimed");
    // The customer takes the video out of their profile while it is being looked at.
    await removeVideo(brand(U.O, W.W1), v.id);
    expect(await finishObservation(svc, k, "typography", 1, c, { observations: SEEN, frames: FRAMES, model: "TEST", costMicros: 6_000 }, later(1))).toEqual({ ok: false, error: OBSERVATION_GONE });
    expect(await failObservation(svc, k, "typography", 1, c, { error: "TEST", costMicros: 6_000 })).toEqual({ ok: false, error: OBSERVATION_GONE });
    expect((await db.query(`select 1 from public.video_observations where video_key = $1`, [k])).rows).toEqual([]);
  });

  it("a video's row that comes to hold another file leaves the old file's observation behind only while another of the customer's videos holds that file", async () => {
    const [fp1, fp2] = ["b".repeat(64), "c".repeat(64)];
    const [k1, k2, theirs] = [fileKey(U.O, fp1)!, fileKey(U.O, fp2)!, fileKey(U.A, fp1)!];
    for (const key of [k1, k2, theirs]) { await claimObservation(svc, key, "typography", 1, T0); await finishObservation(svc, key, "typography", 1, { attempt: 1 }, { observations: SEEN, frames: FRAMES, model: "TEST", costMicros: 1 }, T0); }
    const [a, b] = [await video(brand(U.O, W.W1), "TEST-obs-fp-1", fp1), await video(brand(U.O, W.W2), "TEST-obs-fp-2", fp1)];
    const there = async (key: string) => { const r = await readObservation(svc, key, "typography", 1); return r.ok && r.data !== null; };
    const setFile = (id: string, fp: string) => db.query(`update public.editing_dna_videos set fingerprint = $2 where id = $1`, [id, fp]);
    // One of two videos with the file now holds another file: the other still holds the first.
    await setFile(a.id, fp2);
    expect([await there(k1), await there(k2)]).toEqual([true, true]);
    // A change that is not to the file changes nothing.
    await db.query(`update public.editing_dna_videos set label = 'TEST renamed' where id = $1`, [b.id]);
    await setFile(b.id, fp1);
    expect([await there(k1), await there(k2)]).toEqual([true, true]);
    // The last video with the first file now holds another: what was seen in the first file goes. Another
    // customer's row for the same file stays, and so does the row of the file both videos hold now.
    await setFile(b.id, fp2);
    expect([await there(k1), await there(k2), await there(theirs)]).toEqual([false, true, true]);
  });

  it("the file can be run again and nothing changes", async () => {
    const before = JSON.stringify((await db.query(`select * from public.video_observations order by video_key, kind, version`)).rows);
    await db.exec(readFileSync(join(process.cwd(), "supabase", "video-observations.sql"), "utf8"));
    expect(JSON.stringify((await db.query(`select * from public.video_observations order by video_key, kind, version`)).rows)).toBe(before);
  });
});

describe("what is heard in a video is the customer's: never kept under a public post", () => {
  const post = igKey("TESTheard0001")!;
  const BAD = "That is not a video SOCIA keeps observations for.";
  const WORDS = { version: 1, source: "transcribed", provider: "TEST", language: "en", heardSec: 30, videoSec: 30, words: [{ t: "TEST", s: 0.5, e: 0.8, c: null }], notes: [] };
  const rows = async (key: string) => (await db.query(`select kind from public.video_observations where video_key = $1`, [key])).rows;

  it("a heard kind under a public post's key is refused by claim, read, read many, note, finish and fail, before the database is asked; a look's kind is not", async () => {
    for (const kind of HEARD_KINDS) {
      expect(await claimObservation(svc, post, kind, 1, T0)).toEqual({ claimed: false, why: "error", row: null, error: BAD });
      expect(await readObservation(svc, post, kind, 1)).toEqual({ ok: false, error: BAD });
      expect(await noteTry(svc, post, kind, 1, { attempt: 1 }, { wavPath: "TEST" })).toEqual({ ok: false, error: BAD });
      expect(await finishObservation(svc, post, kind, 1, { attempt: 1 }, { observations: WORDS, frames: null, model: "TEST", costMicros: 5 }, T0)).toEqual({ ok: false, error: BAD });
      expect(await failObservation(svc, post, kind, 1, { attempt: 1 }, { error: "TEST", costMicros: 5 })).toEqual({ ok: false, error: BAD });
      const many = await readObservations(svc, [post], kind, 1);
      expect(many.ok && many.data.size).toBe(0);
    }
    expect(await rows(post)).toEqual([]);
    // The same post may still be looked at.
    for (const kind of LOOK_KINDS) expect(await claimObservation(svc, post, kind, 1, T0)).toEqual({ claimed: true, attempt: 1, priorCostMicros: 0 });
    expect((await rows(post)).length).toBe(LOOK_KINDS.length);
  });

  it("the table refuses a heard row with no owner by itself, whoever writes it; a heard row under a customer's file is kept", async () => {
    for (const kind of HEARD_KINDS) {
      await expect(db.query(`insert into public.video_observations (video_key, kind, version, owner_id) values ($1, $2, 1, null)`, ["ig:TESTheard0002", kind])).rejects.toThrow(/video_observations_heard_owned/);
    }
    await db.query(`insert into public.video_observations (video_key, kind, version, owner_id) values ($1, 'transcript', 9, $2)`, [fileKey(U.O, "9".repeat(64)), U.O]);
    await db.query(`delete from public.video_observations where video_key = $1`, [fileKey(U.O, "9".repeat(64))]);
    // The table's list of heard kinds is the code's.
    const sql = readFileSync(join(process.cwd(), "supabase", "video-observations.sql"), "utf8");
    const listed = /check \(kind not in \(([^)]*)\) or owner_id is not null\)/.exec(sql)?.[1].split(",").map((k) => k.trim().replace(/'/g, ""));
    expect(listed).toEqual([...HEARD_KINDS]);
  });

  it("a try notes what it was made from while it is the try on record; the note outlives a failed try and is there for the try that takes over", async () => {
    const key = fileKey(U.O, "7".repeat(64))!;
    const c = await claimObservation(svc, key, "transcript", 1, T0);
    if (!c.claimed) throw new Error("not claimed");
    const sent = { sound: { seconds: 30.02 }, wavPath: `${U.O}/dna/TEST.wav` };
    expect(await noteTry(svc, key, "transcript", 1, c, sent)).toEqual({ ok: true, data: true });
    const job = { ...sent, job: { provider: "TEST", id: "TEST-job-1" } };
    expect(await noteTry(svc, key, "transcript", 1, c, job)).toEqual({ ok: true, data: true });
    // A note that is not an object, or from a try that is not the one on record, writes nothing.
    for (const bad of [null, "TEST", [job], 3]) expect(await noteTry(svc, key, "transcript", 1, c, bad)).toEqual({ ok: false, error: NOT_A_NOTE });
    expect(await noteTry(svc, key, "transcript", 1, { attempt: 2 }, { TEST: "other" })).toEqual({ ok: true, data: false });
    expect(await noteTry(svc, key, "transcript", 1, { attempt: 0 }, { TEST: "other" })).toEqual({ ok: true, data: false });
    let row = await readObservation(svc, key, "transcript", 1);
    expect(row.ok && [row.data!.status, row.data!.frames, row.data!.observations, row.data!.costMicros]).toEqual(["pending", job, null, 0]);
    // The try fails: its note stays, so the job it sent is known.
    expect(await failObservation(svc, key, "transcript", 1, c, { error: "TEST the request died", costMicros: 0 })).toEqual({ ok: true, data: true });
    expect(await noteTry(svc, key, "transcript", 1, c, { TEST: "late" })).toEqual({ ok: true, data: false });
    row = await readObservation(svc, key, "transcript", 1);
    expect(row.ok && [row.data!.status, row.data!.frames]).toEqual(["failed", job]);
    // The next try takes over and finds the job; finishing writes what it finished with.
    const next = await claimObservation(svc, key, "transcript", 1, later(OBSERVATION_LIMITS.retryAfterHours * 60 + 1));
    if (!next.claimed) throw new Error("not claimed again");
    row = await readObservation(svc, key, "transcript", 1);
    expect(row.ok && [row.data!.status, row.data!.attempts, row.data!.frames]).toEqual(["pending", 2, job]);
    expect(await noteTry(svc, key, "transcript", 1, c, { TEST: "the first try, late" })).toEqual({ ok: true, data: false });
    expect(await finishObservation(svc, key, "transcript", 1, next, { observations: WORDS, frames: job, model: "TEST", costMicros: 1750 }, later(OBSERVATION_LIMITS.retryAfterHours * 60 + 2))).toEqual({ ok: true, data: true });
    expect(await noteTry(svc, key, "transcript", 1, next, { TEST: "after it closed" })).toEqual({ ok: true, data: false });
    row = await readObservation(svc, key, "transcript", 1);
    expect(row.ok && [row.data!.status, row.data!.frames, row.data!.observations, row.data!.costMicros]).toEqual(["ok", job, WORDS, 1750]);
    const states = await readObservationStates(svc, [key, post]);
    expect(states.ok && states.data.filter((s) => s.videoKey === key).map((s) => [s.kind, s.status])).toEqual([["transcript", "ok"]]);
  });

  it("two customers with the same file have two transcripts; neither reads the other's", async () => {
    const fp = "6".repeat(64);
    const [mine, theirs] = [fileKey(U.O, fp)!, fileKey(U.A, fp)!];
    const c = await claimObservation(svc, mine, "transcript", 1, T0);
    if (!c.claimed) throw new Error("not claimed");
    await finishObservation(svc, mine, "transcript", 1, c, { observations: WORDS, frames: null, model: "TEST", costMicros: 1 }, T0);
    const other = await readObservation(svc, theirs, "transcript", 1);
    expect(other).toEqual({ ok: true, data: null });
    const many = await readObservations(svc, [theirs], "transcript", 1);
    expect(many.ok && many.data.size).toBe(0);
    expect(await claimObservation(svc, theirs, "transcript", 1, T0)).toEqual({ claimed: true, attempt: 1, priorCostMicros: 0 });
  });

  it("a customer's file that leaves their profiles takes its transcript and its reading with it", async () => {
    const fp = "5".repeat(64);
    const key = fileKey(U.O, fp)!;
    const brand: BrandCtx = { client: svc, ownerId: U.O, workspace: { id: W.W1 }, viewerId: U.O };
    const v = await saveVideo(brand, { origin: "connected", platform: "instagram", sourceRef: "TEST-heard-gone", fingerprint: fp, label: "TEST heard", isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "pending", analysisVersion: 1 });
    if (!v.ok) throw new Error(v.error);
    for (const kind of HEARD_KINDS) {
      const c = await claimObservation(svc, key, kind, 1, T0);
      if (!c.claimed) throw new Error("not claimed");
      await finishObservation(svc, key, kind, 1, c, { observations: { TEST: kind }, frames: null, model: "TEST", costMicros: 1 }, T0);
    }
    expect((await rows(key)).length).toBe(2);
    await removeVideo(brand, v.data.id);
    expect(await rows(key)).toEqual([]);
  });
});
