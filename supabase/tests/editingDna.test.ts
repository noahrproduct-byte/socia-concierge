// Personal Editing DNA, data foundation (supabase/editing-dna.sql, lib/editingDna/store.ts) on the real migrations
// (PGlite), with the service-role client SOCIA's server uses and the sessions a browser has.
//   A    a customer with one brand (WA)
//   B    another customer (WB)
//   O    an owner with two brands (W1, W2); AD an Admin of W1; M a Member of W1
// Every video is synthetic ("TEST", is_synthetic true). No model is called and no video is fetched.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { addProfileCost, clearConfirmation, confirmProfile, ensureProfile, getProfile, getVideo, listVideos, removeVideo, saveVideo, setVideoExcluded, updateProfile } from "@/lib/editingDna/store";
import { styleAuthority } from "@/lib/editingDna/authority";
import { freshProgress, type DnaVideoInput } from "@/lib/editingDna/types";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const session = (uid: string) => ({ role: "authenticated" as const, uid });
const brand = (owner: string, ws: string, viewer?: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
const seen = { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false };
const unseen = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };
const video = (ref: string, over: Partial<DnaVideoInput> = {}): DnaVideoInput => ({ origin: "connected", platform: "instagram", sourceRef: ref, label: `TEST ${ref}`, availability: seen, isSynthetic: true, ...over });
const NOW = "2026-12-02T10:00:00.000Z";

beforeAll(async () => {
  // The file runs once with every migration and once more on top (re-runnable).
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["editing-dna.sql"] }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("the two tables are server only", () => {
  it("no customer session and no signed-out visitor can read, add, change or empty either table", async () => {
    expect((await ensureProfile(brand(U.O, W.W1))).ok).toBe(true);
    expect((await saveVideo(brand(U.O, W.W1), video("TEST-lock"))).ok).toBe(true);
    for (const who of [session(U.O), session(U.AD), session(U.M), session(U.A), { role: "anon" as const }]) {
      for (const t of ["editing_dna_profiles", "editing_dna_videos"]) {
        expect((await refused(db, who, `select * from public.${t}`)).refused, `${t} select`).toBe(true);
        expect((await refused(db, who, `update public.${t} set version = version`)).refused, `${t} update`).toBe(true);
        expect((await refused(db, who, `delete from public.${t}`)).refused, `${t} delete`).toBe(true);
      }
      expect((await refused(db, who, `insert into public.editing_dna_profiles (workspace_id, user_id) values ($1, $2)`, [W.WA, U.A])).refused).toBe(true);
      expect((await refused(db, who, `insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref) values ($1, $2, 'own_upload', 'x')`, [W.WA, U.A])).refused).toBe(true);
    }
    // The owner's own browser client cannot confirm its own profile.
    const own = pgClient(db, session(U.O));
    expect((await own.from("editing_dna_profiles").update({ confirmed_at: NOW, confirmed_by: U.O }).eq("workspace_id", W.W1)).error).not.toBeNull();
    expect((await getProfile(brand(U.O, W.W1))).ok && (await getProfile(brand(U.O, W.W1)) as { data: { confirmedAt: string | null } }).data.confirmedAt).toBeNull();
    await removeVideoByRef(U.O, W.W1, "TEST-lock");
  });

  it("row level security is on with no policy on both", async () => {
    for (const t of ["editing_dna_profiles", "editing_dna_videos"]) {
      const [r] = (await db.query<{ rls: boolean }>(`select relrowsecurity as rls from pg_class where oid = 'public.${t}'::regclass`)).rows;
      expect(r.rls).toBe(true);
      expect((await db.query(`select 1 from pg_policies where tablename = '${t}'`)).rows).toEqual([]);
    }
  });

  it("re-running the file keeps the tables and their rows", async () => {
    const before = (await db.query(`select workspace_id, version from public.editing_dna_profiles order by 1`)).rows;
    await db.exec(readFileSync(join(process.cwd(), "supabase", "editing-dna.sql"), "utf8"));
    expect((await db.query(`select workspace_id, version from public.editing_dna_profiles order by 1`)).rows).toEqual(before);
  });
});

async function removeVideoByRef(owner: string, ws: string, ref: string) {
  await db.query(`delete from public.editing_dna_videos where user_id = $1 and workspace_id = $2 and source_ref = $3`, [owner, ws, ref]);
}

describe("a row belongs to its brand and its brand's owner", () => {
  it("even the server cannot write a row for a brand under someone who does not own it", async () => {
    await expect(db.query(`insert into public.editing_dna_profiles (workspace_id, user_id) values ($1, $2)`, [W.WA, U.B])).rejects.toThrow(/owner of that brand/);
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref) values ($1, $2, 'own_upload', 'TEST-x')`, [W.W1, U.A])).rejects.toThrow(/owner of that brand/);
    // Through the store: a context that names another customer's brand under this owner writes nothing.
    const r = await saveVideo(brand(U.A, W.WB), video("TEST-cross"));
    expect(r.ok).toBe(false);
    expect((await db.query(`select 1 from public.editing_dna_videos where source_ref = 'TEST-cross'`)).rows).toEqual([]);
  });

  it("a row never moves to another owner or brand", async () => {
    const v = await saveVideo(brand(U.O, W.W1), video("TEST-move"));
    expect(v.ok).toBe(true);
    await expect(db.query(`update public.editing_dna_videos set workspace_id = $1 where source_ref = 'TEST-move'`, [W.W2])).rejects.toThrow(/cannot move/);
    await expect(db.query(`update public.editing_dna_videos set user_id = $1 where source_ref = 'TEST-move'`, [U.A])).rejects.toThrow(/cannot move/);
    await removeVideoByRef(U.O, W.W1, "TEST-move");
  });

  it("one brand never reads, changes, excludes or removes another brand's videos, including the same owner's other brand", async () => {
    const mine = await saveVideo(brand(U.O, W.W1), video("TEST-w1"));
    const theirs = await saveVideo(brand(U.A, W.WA), video("TEST-wa"));
    if (!mine.ok || !theirs.ok) throw new Error("setup");
    for (const other of [brand(U.O, W.W2, U.O), brand(U.A, W.WA, U.A), brand(U.B, W.WB, U.B)]) {
      const list = await listVideos(other, { includeExcluded: true });
      expect(list.ok && list.data.some((x) => x.id === mine.data.id)).toBe(false);
      expect((await getVideo(other, mine.data.id)).ok).toBe(false);
      expect((await setVideoExcluded(other, mine.data.id, true)).ok).toBe(false);
      expect((await removeVideo(other, mine.data.id)).ok).toBe(false);
    }
    const still = await getVideo(brand(U.O, W.W1), mine.data.id);
    expect(still.ok && still.data.excludedAt).toBeNull();
    // The same post id in two brands is two rows, one each.
    const same = await saveVideo(brand(U.O, W.W2), video("TEST-w1"));
    expect(same.ok && same.data.created).toBe(true);
    expect((await db.query(`select workspace_id from public.editing_dna_videos where source_ref = 'TEST-w1' order by 1`)).rows).toHaveLength(2);
  });

  it("deleting a brand removes its profile and its videos, and nothing of another brand", async () => {
    const ws = "99999999-1111-4000-8000-000000000009";
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST temp', false)`, [ws, U.B]);
    expect((await ensureProfile(brand(U.B, ws))).ok).toBe(true);
    expect((await saveVideo(brand(U.B, ws), video("TEST-temp"))).ok).toBe(true);
    const others = (await db.query(`select count(*)::int as n from public.editing_dna_videos where workspace_id <> $1`, [ws])).rows[0];
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
    expect((await db.query(`select 1 from public.editing_dna_profiles where workspace_id = $1`, [ws])).rows).toEqual([]);
    expect((await db.query(`select 1 from public.editing_dna_videos where workspace_id = $1`, [ws])).rows).toEqual([]);
    expect((await db.query(`select count(*)::int as n from public.editing_dna_videos where workspace_id <> $1`, [ws])).rows[0]).toEqual(others);
  });
});

describe("what a video may claim", () => {
  it("the database refuses visual facts, file measurements and heard facts for a video SOCIA could not reach, whoever writes", async () => {
    const base = `insert into public.editing_dna_videos (workspace_id, user_id, origin, platform, source_ref, access, availability`;
    const args = [W.W1, U.O];
    const meta = `'{"metadata": true, "thumbnail": true, "footage": false, "audio": false, "transcript": false}'::jsonb`;
    await expect(db.query(`${base}, characteristics) values ($1, $2, 'connected', 'youtube', 'TEST-m1', 'metadata_only', ${meta}, '{"typography": {"color": "#ffffff"}}')`, args)).rejects.toThrow(/metadata_only_check/);
    await expect(db.query(`${base}, measurements) values ($1, $2, 'connected', 'youtube', 'TEST-m2', 'metadata_only', ${meta}, '{"durationSec": 30, "cuts": 4}')`, args)).rejects.toThrow(/metadata_only_check/);
    await expect(db.query(`${base}, observations) values ($1, $2, 'connected', 'youtube', 'TEST-m3', 'metadata_only', ${meta}, '[{"fromSec": 0, "toSec": 1, "kind": "caption", "text": "TEST", "basis": "described"}]')`, args)).rejects.toThrow(/metadata_only_check/);
    await expect(db.query(`${base}, observations) values ($1, $2, 'connected', 'youtube', 'TEST-m4', 'metadata_only', ${meta}, '[{"fromSec": 0, "toSec": 1, "kind": "speech", "text": "TEST", "basis": "described"}]')`, args)).rejects.toThrow(/unheard_check/);
    // Saying "audiovisual" without the footage is refused too.
    await expect(db.query(`${base}) values ($1, $2, 'connected', 'youtube', 'TEST-m5', 'audiovisual', ${meta})`, args)).rejects.toThrow(/access_check/);
    // The published length alone is fine.
    await db.query(`${base}, measurements) values ($1, $2, 'connected', 'youtube', 'TEST-m6', 'metadata_only', ${meta}, '{"durationSec": 30}')`, args);
    await removeVideoByRef(U.O, W.W1, "TEST-m6");
  });

  it("an observation must say how it is known; an unknown basis is refused by the database", async () => {
    await expect(db.query(
      `insert into public.editing_dna_videos (workspace_id, user_id, origin, platform, source_ref, access, availability, observations)
       values ($1, $2, 'connected', 'instagram', 'TEST-b1', 'audiovisual', '{"metadata": true, "thumbnail": true, "footage": true, "audio": true, "transcript": false}', '[{"fromSec": 0, "toSec": 1, "kind": "shot", "text": "TEST", "basis": "certain"}]')`,
      [W.W1, U.O])).rejects.toThrow(/basis_check/);
  });

  it("the store saves a metadata-only video with what it could not read, and refuses a visual claim before the database does", async () => {
    const ok = await saveVideo(brand(U.O, W.W1), video("TEST-yt", { platform: "youtube", availability: unseen, measurements: { durationSec: 41 }, limitations: ["TEST only what YouTube publishes was read"] }));
    expect(ok.ok && ok.data.access).toBe("metadata_only");
    const bad = await saveVideo(brand(U.O, W.W1), video("TEST-yt2", { platform: "youtube", availability: unseen, characteristics: { pacing: { rhythm: "fast" } } }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe("invalid");
    expect((await db.query(`select 1 from public.editing_dna_videos where source_ref = 'TEST-yt2'`)).rows).toEqual([]);
  });

  it("a connected video names its platform and a format names who said so, in the database too", async () => {
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref) values ($1, $2, 'connected', 'TEST-c1')`, [W.W1, U.O])).rejects.toThrow(/connected_check/);
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref, format) values ($1, $2, 'own_upload', 'TEST-c2', 'TEST kind')`, [W.W1, U.O])).rejects.toThrow(/format_basis_check/);
  });
});

describe("studying a video once", () => {
  it("saving the same post again updates its row and counts a version; it is not a second video", async () => {
    const first = await saveVideo(brand(U.O, W.W2), video("TEST-once", { analysisStatus: "pending" }));
    const second = await saveVideo(brand(U.O, W.W2), video("TEST-once", { analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, measurements: { durationSec: 12, cutTimes: [2, 5], cuts: 2 } }));
    if (!first.ok || !second.ok) throw new Error("setup");
    expect(first.data.created).toBe(true);
    expect(second.data.created).toBe(false);
    expect(second.data.id).toBe(first.data.id);
    expect(second.data.version).toBe(first.data.version + 1);
    expect(second.data.measurements.cuts).toBe(2);
  });

  it("the same file reached a second way is recognised by its fingerprint and not saved again", async () => {
    const fp = "TESTfp-0123456789abcdef";
    const first = await saveVideo(brand(U.O, W.W2), video("TEST-ig-9", { fingerprint: fp }));
    const again = await saveVideo(brand(U.O, W.W2), video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp }));
    if (!first.ok || !again.ok) throw new Error("setup");
    expect(again.data.duplicate).toBe(true);
    expect(again.data.id).toBe(first.data.id);
    expect((await db.query(`select 1 from public.editing_dna_videos where workspace_id = $1 and fingerprint = $2`, [W.W2, fp])).rows).toHaveLength(1);
    // Another brand with the same file keeps its own row: a fingerprint is recognised inside one brand only.
    const other = await saveVideo(brand(U.A, W.WA), video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp }));
    expect(other.ok && other.data.created).toBe(true);
  });

  it("a customer's reference is kept apart from the brand's own videos", async () => {
    const ref = await saveVideo(brand(U.O, W.W2), video("upload:TESTref-0123456789", { origin: "selected_reference", platform: null }));
    expect(ref.ok).toBe(true);
    const own = await listVideos(brand(U.O, W.W2), { origin: "connected" });
    const refs = await listVideos(brand(U.O, W.W2), { origin: "selected_reference" });
    expect(own.ok && own.data.every((v) => v.origin === "connected")).toBe(true);
    expect(refs.ok && refs.data.map((v) => v.sourceRef)).toEqual(["upload:TESTref-0123456789"]);
  });
});

describe("excluding a video", () => {
  it("names the person, takes the video out of the list, keeps what was read, and survives a later save", async () => {
    const v = await saveVideo(brand(U.O, W.W1), video("TEST-ex", { measurements: { durationSec: 9 } }));
    if (!v.ok) throw new Error("setup");
    expect((await setVideoExcluded(brand(U.O, W.W1), v.data.id, true)).ok).toBe(false);
    const ex = await setVideoExcluded(brand(U.O, W.W1, U.AD), v.data.id, true, new Date(NOW));
    expect(ex.ok && ex.data.excludedBy).toBe(U.AD);
    const listed = await listVideos(brand(U.O, W.W1));
    expect(listed.ok && listed.data.some((x) => x.id === v.data.id)).toBe(false);
    const all = await listVideos(brand(U.O, W.W1), { includeExcluded: true });
    expect(all.ok && all.data.find((x) => x.id === v.data.id)?.measurements.durationSec).toBe(9);
    // A later analysis run saves the same post again: it stays excluded.
    const resaved = await saveVideo(brand(U.O, W.W1), video("TEST-ex", { analysisStatus: "completed", analysisVersion: 2, analyzedAt: NOW }));
    expect(resaved.ok && resaved.data.excludedAt).not.toBeNull();
    const back = await setVideoExcluded(brand(U.O, W.W1, U.O), v.data.id, false);
    expect(back.ok && back.data.excludedAt).toBeNull();
    expect(back.ok && back.data.excludedBy).toBeNull();
  });

  it("the database refuses an exclusion with no person", async () => {
    await expect(db.query(`update public.editing_dna_videos set excluded_at = now() where source_ref = 'TEST-ex'`)).rejects.toThrow(/excluded_check/);
  });

  it("removing a video deletes the row and what was read from it", async () => {
    const v = await saveVideo(brand(U.O, W.W1), video("TEST-rm"));
    if (!v.ok) throw new Error("setup");
    expect((await removeVideo(brand(U.O, W.W1), v.data.id)).ok).toBe(true);
    expect((await getVideo(brand(U.O, W.W1), v.data.id)).ok).toBe(false);
    expect((await removeVideo(brand(U.O, W.W1), v.data.id)).ok).toBe(false);
  });
});

describe("the profile", () => {
  it("starts idle and unconfirmed, one per brand, and is created once however often it is asked for", async () => {
    const a = await ensureProfile(brand(U.A, W.WA));
    const b = await ensureProfile(brand(U.A, W.WA));
    if (!a.ok || !b.ok) throw new Error("setup");
    expect(a.data.analysisStatus).toBe("idle");
    expect(a.data.confirmedAt).toBeNull();
    expect(b.data.version).toBe(a.data.version);
    expect((await db.query(`select 1 from public.editing_dna_profiles where workspace_id = $1`, [W.WA])).rows).toHaveLength(1);
    expect((await getProfile(brand(U.B, W.WB))).ok && (await getProfile(brand(U.B, W.WB)) as { data: unknown }).data).toBeNull();
  });

  it("keeps the run's real progress and refuses progress that claims a step finished out of order", async () => {
    const p = freshProgress(NOW);
    const running = { ...p, steps: { ...p.steps, retrieving: { state: "done" as const, startedAt: NOW, endedAt: NOW, done: 14, total: 14 }, sampling: { state: "running" as const, startedAt: NOW } } };
    const ok = await updateProfile(brand(U.A, W.WA), { analysisStatus: "running", analysisStartedAt: NOW, progress: running });
    expect(ok.ok && ok.data.progress?.steps.retrieving.done).toBe(14);
    const jump = { ...p, steps: { ...p.steps, profile: { state: "done" as const, startedAt: NOW, endedAt: NOW } } };
    const bad = await updateProfile(brand(U.A, W.WA), { progress: jump });
    expect(bad.ok).toBe(false);
    const after = await getProfile(brand(U.A, W.WA));
    expect(after.ok && after.data?.progress?.steps.profile.state).toBe("waiting");
  });

  it("adds each run's measured cost to the total and keeps the last run apart", async () => {
    await addProfileCost(brand(U.A, W.WA), { vision: 0.04, transcription: 0.01, seconds: 30 });
    const two = await addProfileCost(brand(U.A, W.WA), { vision: 0.02, reanalysis: 0.02, seconds: 12 });
    if (!two.ok) throw new Error("setup");
    expect(two.data.cost).toMatchObject({ vision: 0.06, transcription: 0.01, reanalysis: 0.02, seconds: 42, runs: 2 });
    expect((two.data.cost as { lastRun?: unknown }).lastRun).toEqual({ vision: 0.02, reanalysis: 0.02, seconds: 12 });
    expect("retrieval" in two.data.cost).toBe(false);
  });

  it("is confirmed by a named person, and the database refuses a confirmation by nobody", async () => {
    expect((await confirmProfile(brand(U.A, W.WA))).ok).toBe(false);
    const c = await confirmProfile(brand(U.A, W.WA, U.A), new Date(NOW));
    expect(c.ok && c.data.confirmedBy).toBe(U.A);
    expect(c.ok && c.data.confirmedAt).toBe(NOW);
    await expect(db.query(`update public.editing_dna_profiles set confirmed_by = null where workspace_id = $1`, [W.WA])).rejects.toThrow(/confirmed_check/);
  });

  it("updating the analysis never changes the confirmation, and taking the confirmation back touches nothing else", async () => {
    const before = await getProfile(brand(U.A, W.WA));
    const upd = await updateProfile(brand(U.A, W.WA), { analysisStatus: "completed", analysisFinishedAt: NOW, progress: null });
    expect(upd.ok && upd.data.confirmedAt).toBe(NOW);
    const cleared = await clearConfirmation(brand(U.A, W.WA));
    expect(cleared.ok && cleared.data?.confirmedAt).toBeNull();
    expect(cleared.ok && cleared.data?.analysisStatus).toBe("completed");
    if (!cleared.ok || !before.ok) throw new Error("setup");
    expect(cleared.data?.cost).toEqual(before.data?.cost);
  });

  it("one brand's confirmation says nothing about another brand, the same owner's included", async () => {
    await confirmProfile(brand(U.O, W.W1, U.O), new Date(NOW));
    const w1 = await getProfile(brand(U.O, W.W1));
    const w2 = await getProfile(brand(U.O, W.W2));
    expect(w1.ok && w1.data?.confirmedAt).toBe(NOW);
    expect(w2.ok && (w2.data?.confirmedAt ?? null)).toBeNull();
    expect(styleAuthority({ enabled: true, profile: w1.ok ? w1.data : null }).governs).toBe("dna");
    expect(styleAuthority({ enabled: true, profile: w2.ok ? w2.data : null }).governs).toBe("legacy");
    expect(styleAuthority({ enabled: false, profile: w1.ok ? w1.data : null }).governs).toBe("legacy");
    await clearConfirmation(brand(U.O, W.W1));
  });
});

describe("nothing existing changes", () => {
  it("the file adds two tables and one function and touches no other table", async () => {
    const sql = readFileSync(join(process.cwd(), "supabase", "editing-dna.sql"), "utf8").replace(/--.*$/gm, "");
    const named = Array.from(new Set(Array.from(sql.matchAll(/public\.([a-z_]+)/g)).map((m) => m[1]))).sort();
    expect(named).toEqual(["editing_dna_profiles", "editing_dna_videos", "socia_dna_guard", "workspaces"]);
    expect(sql).not.toMatch(/\bdrop\s+table\b|\btruncate\b|\bdelete\s+from\b|\balter\s+table\s+public\.(?!editing_dna_)/i);
    // workspaces is only read (the owner check) and referenced.
    expect(sql).not.toMatch(/(insert\s+into|update)\s+public\.workspaces/i);
  });

  it("the service role keeps full use of both tables", async () => {
    expect(await rowsAs(db, { role: "service_role" }, `select count(*)::int as n from public.editing_dna_profiles where workspace_id = $1`, [W.WA])).toEqual([{ n: 1 }]);
  });
});
