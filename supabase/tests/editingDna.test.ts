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
import { addProfileCost, clearConfirmation, confirmProfile, ensureProfile, evidenceVideos, getProfile, getVideo, listVideoForStudy, listVideos, removeVideo, saveReadFailure, saveReading, saveVideo, setVideoExcluded, setVideoFavorite, setVideoKind, updateProfile } from "@/lib/editingDna/store";
import { planSample } from "@/lib/editingDna/samplePlan";
import { styleAuthority } from "@/lib/editingDna/authority";
import { COST_KINDS, LISTING_NOTES, OBSERVATION_BASES, METRIC_KEYS, freshProgress, type DnaVideoInput } from "@/lib/editingDna/types";
const metricsShape = Object.fromEntries(METRIC_KEYS.map((k) => [k, true]));
import { KIND_IS_THE_CUSTOMERS_TO_SET, KIND_NAME, NO_PERSON, ROW_BUSY, VIDEO_EXCLUDED, type ReadingInput } from "@/lib/editingDna/store";
import { SAME_ID_OTHER_PLATFORM } from "@/lib/editingDna/store";
import { KIND_IS_THE_CUSTOMERS, LISTING_BUSY, LISTING_HOLDS_NO_READING, MAX_BRAND_VIDEOS, NOTHING_TO_CONFIRM, STILL_STUDYING, TOO_MANY_VIDEOS } from "@/lib/editingDna/store";
import { STYLE_CATEGORIES, audio as audioSection, isFoundPath } from "@/lib/editingKnowledge/style";
import { AUDIO_OBSERVATION_KINDS, OBSERVATION_KINDS } from "@/lib/editingKnowledge/types";
import { createPreference } from "@/lib/editingKnowledge/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const session = (uid: string) => ({ role: "authenticated" as const, uid });
const brand = (owner: string, ws: string, viewer?: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
const seen = { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false };
const unseen = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };
const video = (ref: string, over: Partial<DnaVideoInput> = {}): DnaVideoInput => ({ origin: "connected", platform: "instagram", sourceRef: ref, label: `TEST ${ref}`, availability: seen, isSynthetic: true, ...over });
const NOW = "2026-12-01T10:00:00.000Z";
const SQL = () => readFileSync(join(process.cwd(), "supabase", "editing-dna.sql"), "utf8");
/** Marks a brand's analysis finished, the way a run that read its videos would leave it. */
const studied = async (owner: string, ws: string) => {
  const v = await saveVideo(brand(owner, ws), video(`TEST-read-${ws.slice(0, 8)}`, { analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, measurements: { durationSec: 12 } }));
  if (!v.ok) return v;
  return updateProfile(brand(owner, ws), { analysisStatus: "completed", analysisFinishedAt: NOW, progress: null });
};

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
    const server = { role: "service_role" as const };
    const p = await refused(db, server, `insert into public.editing_dna_profiles (workspace_id, user_id) values ($1, $2)`, [W.WA, U.B]);
    expect(p.refused).toBe(true);
    expect(p.error).toMatch(/owner of that brand/);
    const v = await refused(db, server, `insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref) values ($1, $2, 'own_upload', 'TEST-x')`, [W.W1, U.A]);
    expect(v.refused).toBe(true);
    expect(v.error).toMatch(/owner of that brand/);
    // The same insert under the brand's real owner is accepted, so the refusal above is the owner check and nothing else.
    expect((await refused(db, server, `insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref) values ($1, $2, 'own_upload', 'TEST-x')`, [W.W1, U.O])).refused).toBe(false);
    await removeVideoByRef(U.O, W.W1, "TEST-x");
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
      const list = await listVideos(other);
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

describe("deleting an account", () => {
  it("removes the profiles and videos of every brand it owned", async () => {
    const uid = "99999999-0000-4000-8000-00000000000a", ws = "99999999-1111-4000-8000-00000000000a";
    await db.query(`insert into auth.users (id, email) values ($1, 'TEST-delete@example.test')`, [uid]);
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST gone', true) on conflict (id) do nothing`, [ws, uid]);
    const [w] = (await db.query<{ id: string }>(`select id from public.workspaces where owner_id = $1 limit 1`, [uid])).rows;
    expect((await ensureProfile(brand(uid, w.id))).ok).toBe(true);
    expect((await saveVideo(brand(uid, w.id), video("TEST-gone"))).ok).toBe(true);
    await db.query(`delete from auth.users where id = $1`, [uid]);
    expect((await db.query(`select 1 from public.editing_dna_profiles where user_id = $1`, [uid])).rows).toEqual([]);
    expect((await db.query(`select 1 from public.editing_dna_videos where user_id = $1`, [uid])).rows).toEqual([]);
  });
});

describe("what a video may claim", () => {
  it("the database refuses visual facts, file measurements and heard facts for a video SOCIA could not reach, whoever writes", async () => {
    const base = `insert into public.editing_dna_videos (workspace_id, user_id, origin, platform, source_ref, access, availability`;
    const args = [W.W1, U.O];
    const meta = `'{"metadata": true, "thumbnail": true, "footage": false, "audio": false, "transcript": false}'::jsonb`;
    await expect(db.query(`${base}, characteristics) values ($1, $2, 'connected', 'youtube', 'TEST-m1', 'metadata_only', ${meta}, '{"typography": {"color": "#ffffff"}}')`, args)).rejects.toThrow(/claims_check/);
    await expect(db.query(`${base}, measurements) values ($1, $2, 'connected', 'youtube', 'TEST-m2', 'metadata_only', ${meta}, '{"durationSec": 30, "cuts": 4}')`, args)).rejects.toThrow(/claims_check/);
    await expect(db.query(`${base}, observations) values ($1, $2, 'connected', 'youtube', 'TEST-m3', 'metadata_only', ${meta}, '[{"fromSec": 0, "toSec": 1, "kind": "caption", "text": "TEST", "basis": "described"}]')`, args)).rejects.toThrow(/claims_check/);
    await expect(db.query(`${base}, observations) values ($1, $2, 'connected', 'youtube', 'TEST-m4', 'metadata_only', ${meta}, '[{"fromSec": 0, "toSec": 1, "kind": "speech", "text": "TEST", "basis": "described"}]')`, args)).rejects.toThrow(/claims_check/);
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
      [W.W1, U.O])).rejects.toThrow(/claims_check/);
  });

  it("ill-typed values do not get round the rule: the database reads types, not look-alikes", async () => {
    const meta = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };
    const full = { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false };
    let n = 0;
    const insert = (o: { availability: unknown; access?: string; characteristics?: unknown; measurements?: unknown; observations?: unknown }) => db.query(
      `insert into public.editing_dna_videos (workspace_id, user_id, origin, platform, source_ref, access, availability, characteristics, measurements, observations)
       values ($1, $2, 'connected', 'youtube', $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb)`,
      [W.W1, U.O, `TEST-typed-${n++}`, o.access ?? "metadata_only", JSON.stringify(o.availability), JSON.stringify(o.characteristics ?? {}), JSON.stringify(o.measurements ?? {}), JSON.stringify(o.observations ?? [])]);
    const obs = (over: Record<string, unknown>) => [{ fromSec: 0, toSec: 1, kind: "speech", text: "TEST", basis: "described", ...over }];
    const refusedCases: [string, Parameters<typeof insert>[0]][] = [
      ["a kind that is a number", { availability: meta, observations: obs({ kind: 5 }) }],
      ["a kind that is true", { availability: meta, observations: obs({ kind: true }) }],
      ["a kind nobody defined", { availability: full, access: "audiovisual", observations: obs({ kind: "vibe" }) }],
      ["a basis that is a number", { availability: full, access: "audiovisual", observations: obs({ basis: 1 }) }],
      ["no basis", { availability: full, access: "audiovisual", observations: [{ fromSec: 0, toSec: 1, kind: "shot", text: "TEST" }] }],
      ["times that are words", { availability: full, access: "audiovisual", observations: obs({ fromSec: "0" }) }],
      ["an observation that is not an object", { availability: full, access: "audiovisual", observations: ["a caption in yellow"] }],
      ["a visual fact hidden in the audio section", { availability: { ...meta, audio: true }, characteristics: { audio: { typography: "big" } } }],
      ["a visual fact hidden one level down in an audio field", { availability: { ...meta, audio: true }, characteristics: { audio: { voiceover: { typography: { color: "#ffffff" } } } } }],
      ["an audio field of the wrong type", { availability: { ...meta, audio: true }, characteristics: { audio: { musicGenres: "yellow captions" } } }],
      ["an audio list holding an object", { availability: { ...meta, audio: true }, characteristics: { audio: { musicGenres: [{ captions: "yellow" }] } } }],
      ["a tempo carrying another field", { availability: { ...meta, audio: true }, characteristics: { audio: { tempoBpm: { min: 90, max: 120, captions: "yellow" } } } }],
      ["an audio value nobody defined", { availability: { ...meta, audio: true }, characteristics: { audio: { energy: "captions in yellow" } } }],
      ["an extra field riding on an observation", { availability: { ...meta, audio: true }, observations: obs({ typography: { color: "#ffffff" } }) }],
      ["a length below zero", { availability: meta, measurements: { durationSec: -4 } }],
      ["an observation that ends before it starts", { availability: full, access: "audiovisual", observations: obs({ kind: "shot", fromSec: 5, toSec: 2 }) }],
      ["an observation before the start", { availability: full, access: "audiovisual", observations: obs({ kind: "shot", fromSec: -1, toSec: 2 }) }],
      ["a section nobody defined", { availability: full, access: "audiovisual", characteristics: { vibe: { strong: true } } }],
      ["a section that is not an object", { availability: full, access: "audiovisual", characteristics: { pacing: "fast" } }],
      ["a file measurement hidden in the length", { availability: meta, measurements: { durationSec: { cuts: 5 } } }],
      ["footage that is the word true", { availability: { ...meta, footage: "true" }, access: "audiovisual", characteristics: { pacing: { rhythm: "fast" } } }],
      ["footage that is the word true, said to be metadata only", { availability: { ...meta, footage: "true" } }],
      ["a missing availability key", { availability: { metadata: true, thumbnail: true, footage: false, audio: false } }],
      ["an extra availability key", { availability: { ...meta, vision: true } }],
      ["availability that is a list", { availability: [true] }],
    ];
    for (const [name, o] of refusedCases) await expect(insert(o), name).rejects.toThrow(/claims_check|access_check|shape_check/);
    // Well-typed rows of each kind are accepted, so the refusals above are about the values, not the insert.
    await insert({ availability: meta, measurements: { durationSec: 30 } });
    await insert({ availability: { ...meta, transcript: true }, characteristics: { audio: { energy: "high", musicGenres: ["TEST lo-fi"], tempoBpm: { min: 90, max: 120 }, voiceover: "own_voice", soundEffects: "minimal", musicVolume: 0.4, beatSync: true, ducking: false } }, observations: obs({}) });
    await insert({ availability: full, access: "audiovisual", characteristics: { pacing: { rhythm: "fast" } }, observations: obs({ kind: "shot", basis: "interpreted" }) });
    await db.query(`delete from public.editing_dna_videos where source_ref like 'TEST-typed-%'`);
  });

  it("the database's lists are the code's lists", () => {
    const sql = SQL();
    /** The quoted values of the first "in (...)" list after an anchor that must be in the file. */
    const list = (anchor: string) => {
      const at = sql.indexOf(anchor);
      expect(at, anchor).toBeGreaterThan(-1);
      const open = sql.indexOf(" in (", at);
      return Array.from(sql.slice(open, sql.indexOf(")", open)).matchAll(/'([^']+)'/g)).map((m) => m[1]);
    };
    expect(list("c.key not in ('typography'")).toEqual([...STYLE_CATEGORIES]);
    expect(list("(o ->> 'basis') not in")).toEqual([...OBSERVATION_BASES]);
    expect(list("(o ->> 'kind') not in ('shot'")).toEqual([...OBSERVATION_KINDS]);
    expect(list("not a.heard and (o ->> 'kind') in")).toEqual([...AUDIO_OBSERVATION_KINDS]);
    const audioAt = sql.indexOf("and (a - 'musicGenres'");
    expect(audioAt).toBeGreaterThan(-1);
    const audioKeys = Array.from(sql.slice(audioAt, sql.indexOf("= '{}'::jsonb", audioAt)).matchAll(/- '([^']+)'/g)).map((m) => m[1]);
    // The check is on one video's own audio section. A place that holds what was found ACROSS a brand's videos
    // (lib/editingKnowledge/style.ts FOUND_LEAVES: `audio.heard`) is a preference's, is never written on a video, and
    // is not one of the check's keys: the database refuses it there, as it should.
    const videoAudioKeys = Object.keys(audioSection.shape).filter((k) => !isFoundPath(`audio.${k}`));
    expect(videoAudioKeys.length).toBeLessThan(Object.keys(audioSection.shape).length);
    expect(audioKeys.sort()).toEqual(videoAudioKeys.sort());
    // Every audio key has its own typed line, and the three lists of words are the schema's.
    for (const k of videoAudioKeys) expect(sql, k).toContain(`not a ? '${k}' or`);
    const words = (k: "energy" | "soundEffects" | "voiceover") => [...(audioSection.shape[k].unwrap() as unknown as { options: string[] }).options];
    expect(list("(a ->> 'energy')")).toEqual(words("energy"));
    expect(list("(a ->> 'soundEffects')")).toEqual(words("soundEffects"));
    expect(list("(a ->> 'voiceover')")).toEqual(words("voiceover"));
    expect(list("c.key not in ('retrieval'").slice(0, COST_KINDS.length)).toEqual([...COST_KINDS]);
    expect(list("c.key not in ('views'").sort()).toEqual(Object.keys(metricsShape).sort());
  });

  it("the numbers a platform reports are a closed list of numbers: nothing else can be put in metrics", async () => {
    const insert = (metrics: unknown) => db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, platform, source_ref, metrics) values ($1, $2, 'connected', 'youtube', 'TEST-metrics', $3::jsonb)`, [W.W1, U.O, JSON.stringify(metrics)]);
    for (const bad of [{ captions: { color: "#ffff00" }, cuts: 7 }, { cuts: 7 }, { views: "a lot" }, { views: -3 }, { views: { captions: "yellow" } }, ["views"], { engagementRate: 0.2 }]) {
      await expect(insert(bad), JSON.stringify(bad)).rejects.toThrow(/metrics_check|shape_check/);
    }
    await insert({ views: 1200, likes: 40, comments: 3, shares: 1, saves: 0 });
    await removeVideoByRef(U.O, W.W1, "TEST-metrics");
  });

  it("a cost holds measured numbers only", async () => {
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref, cost) values ($1, $2, 'own_upload', 'TEST-cost', '{"vision": "0.1"}')`, [W.W1, U.O])).rejects.toThrow(/cost_check/);
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref, cost) values ($1, $2, 'own_upload', 'TEST-cost', '{"vision": -1}')`, [W.W1, U.O])).rejects.toThrow(/cost_check/);
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref, cost) values ($1, $2, 'own_upload', 'TEST-cost', '{"guess": 1}')`, [W.W1, U.O])).rejects.toThrow(/cost_check/);
  });

  it("the store saves a metadata-only video with what it could not read, and refuses a visual claim before the database does", async () => {
    const ok = await saveVideo(brand(U.O, W.W1), video("TEST-yt", { platform: "youtube", availability: unseen, measurements: { durationSec: 41 }, limitations: ["TEST only what YouTube publishes was read"] }));
    expect(ok.ok && ok.data.access).toBe("metadata_only");
    const bad = await saveVideo(brand(U.O, W.W1), video("TEST-yt2", { platform: "youtube", availability: unseen, characteristics: { pacing: { rhythm: "fast" } } }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe("invalid");
    expect((await db.query(`select 1 from public.editing_dna_videos where source_ref = 'TEST-yt2'`)).rows).toEqual([]);
  });

  it("a video SOCIA saw keeps a look for each kind of text and the pace of each part; one it did not see may claim none of them", async () => {
    const wide = {
      typography: { headline: { italic: true, case: "title" as const, color: "#ffd400" }, endCard: { align: "center" as const } },
      pacing: { opening: { cutsPerMin: { min: 40, max: 60 } }, ending: { rhythm: "fast" as const }, shotLengthCv: { min: 0.3, max: 0.3 } },
    };
    const kept = await saveVideo(brand(U.O, W.W1), video("TEST-wide", { characteristics: wide }));
    if (!kept.ok) throw new Error(kept.error);
    const back = await getVideo(brand(U.O, W.W1), kept.data.id);
    expect(back.ok && back.data.characteristics).toEqual(wide);
    // A look that says nothing is refused by the store before anything is written.
    expect((await saveVideo(brand(U.O, W.W1), video("TEST-wide-empty", { characteristics: { typography: { headline: {} } } }))).ok).toBe(false);
    const unseen = { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false };
    for (const [name, characteristics] of Object.entries(wide)) {
      const r = await saveVideo(brand(U.O, W.W1), video(`TEST-wide-unseen-${name}`, { availability: unseen, characteristics: { [name]: (wide as Record<string, unknown>)[name] } }));
      expect(r.ok, name).toBe(false);
      expect(!r.ok && r.error, name).toMatch(/Without the footage there are no visual characteristics/);
      await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, platform, source_ref, access, availability, characteristics) values ($1, $2, 'connected', 'youtube', $3, 'metadata_only', $4, $5)`,
        [W.W1, U.O, `TEST-wide-sql-${name}`, JSON.stringify(unseen), JSON.stringify({ [name]: characteristics })]), name).rejects.toThrow(/claims_check/);
    }
  });

  it("a connected video names its platform and a format names who said so, in the database too", async () => {
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref) values ($1, $2, 'connected', 'TEST-c1')`, [W.W1, U.O])).rejects.toThrow(/connected_check/);
    await expect(db.query(`insert into public.editing_dna_videos (workspace_id, user_id, origin, source_ref, format) values ($1, $2, 'own_upload', 'TEST-c2', 'TEST kind')`, [W.W1, U.O])).rejects.toThrow(/format_basis_check/);
  });
});

describe("every post keeps its row; a file is counted once", () => {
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

  it("the same file reached as a post and as an upload is two rows, told about each other, and one piece of evidence", async () => {
    const fp = "TESTfp-0123456789abcdef";
    const b = brand(U.O, W.W2);
    const post = await saveVideo(b, video("TEST-ig-9", { fingerprint: fp }));
    const upload = await saveVideo(b, video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp }));
    if (!post.ok || !upload.ok) throw new Error("setup");
    expect(upload.data.created).toBe(true);
    expect(upload.data.id).not.toBe(post.data.id);
    expect(upload.data.sameFile).toEqual({ sameClass: [post.data.id], otherClass: [] });
    const counted = await evidenceVideos(b);
    if (!counted.ok) throw new Error("setup");
    expect(counted.data.filter((v) => v.fingerprint === fp).map((v) => v.id)).toEqual([post.data.id]);
    // Another brand with the same file keeps its own row and its own count.
    const other = await saveVideo(brand(U.A, W.WA), video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp }));
    expect(other.ok && other.data.sameFile).toEqual({ sameClass: [], otherClass: [] });
  });

  it("a file that is both the brand's own video and a reference the customer picked counts once as each", async () => {
    const fp = "TESTfp-both-0123456789";
    const b = brand(U.B, W.WB);
    const ref = await saveVideo(b, video("upload:" + fp, { origin: "selected_reference", platform: null, fingerprint: fp }));
    const own = await saveVideo(b, video("TEST-ig-own", { fingerprint: fp }));
    if (!ref.ok || !own.ok) throw new Error("setup");
    expect(own.data.origin).toBe("connected");
    expect(own.data.sameFile).toEqual({ sameClass: [], otherClass: [ref.data.id] });
    const mine = await evidenceVideos(b, { origin: "connected" });
    const refs = await evidenceVideos(b, { origin: "selected_reference" });
    expect(mine.ok && mine.data.map((v) => v.sourceRef)).toEqual(["TEST-ig-own"]);
    expect(refs.ok && refs.data.map((v) => v.id)).toEqual([ref.data.id]);
  });

  it("a post saved from its published details, then found to hold a file the brand already has, stays updatable and the file stays counted once through every later save", async () => {
    const fp = "TESTfp-late-0123456789";
    const b = brand(U.B, W.WB);
    const count = async () => { const r = await evidenceVideos(b); if (!r.ok) throw new Error("setup"); return r.data.filter((v) => v.fingerprint === fp || v.sourceRef === "TEST-late-ig").map((v) => v.sourceRef); };
    const upload = await saveVideo(b, video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW }));
    const post = await saveVideo(b, video("TEST-late-ig", { availability: unseen, metrics: { views: 900 }, metricsAt: NOW }));
    if (!upload.ok || !post.ok) throw new Error("setup");
    // Before its file is read the post cannot be known to be the same video: both count.
    expect(await count()).toHaveLength(2);
    // The post's file is read: it is the upload's file. The caller gets the row it saved, updated.
    const read = await saveVideo(b, video("TEST-late-ig", { fingerprint: fp, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, metrics: { views: 1200 }, metricsAt: NOW }));
    if (!read.ok) throw new Error("setup");
    expect([read.data.id, read.data.sourceRef, read.data.analysisStatus, read.data.metrics.views, read.data.fingerprint]).toEqual([post.data.id, "TEST-late-ig", "completed", 1200, fp]);
    expect(read.data.sameFile.sameClass).toEqual([upload.data.id]);
    expect(await count()).toEqual(["upload:" + fp]);
    // The reviewer's case: a later save that carries only new numbers, no fingerprint. Still one.
    const refresh = await saveVideo(b, video("TEST-late-ig", { metrics: { views: 5 }, metricsAt: NOW }));
    expect(refresh.ok && refresh.data.fingerprint).toBe(fp);
    expect(refresh.ok && refresh.data.metrics.views).toBe(5);
    expect(await count()).toEqual(["upload:" + fp]);
    // The first holder is removed, then a third copy of the file arrives: still one.
    await removeVideo(b, upload.data.id);
    expect(await count()).toEqual(["TEST-late-ig"]);
    const third = await saveVideo(b, video("upload:third-" + fp, { origin: "own_upload", platform: null, fingerprint: fp }));
    expect(third.ok && third.data.sameFile.sameClass).toEqual([post.data.id]);
    expect(await count()).toEqual(["TEST-late-ig"]);
    // Every post is still there as a row.
    const all = await listVideos(b);
    expect(all.ok && all.data.filter((v) => v.fingerprint === fp && v.origin !== "selected_reference").map((v) => v.sourceRef).sort()).toEqual(["TEST-late-ig", "upload:third-" + fp]);
  });

  it("excluding any post of a file takes the file out, whichever post it came from", async () => {
    const fp = "TESTfp-excl-0123456789";
    const b = brand(U.B, W.WB, U.B);
    const a = await saveVideo(b, video("TEST-excl-a", { fingerprint: fp }));
    const c = await saveVideo(b, video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp }));
    if (!a.ok || !c.ok) throw new Error("setup");
    await setVideoExcluded(b, c.data.id, true);
    const counted = await evidenceVideos(b);
    expect(counted.ok && counted.data.some((v) => v.fingerprint === fp)).toBe(false);
    await setVideoExcluded(b, c.data.id, false);
    const back = await evidenceVideos(b);
    expect(back.ok && back.data.filter((v) => v.fingerprint === fp).map((v) => v.id)).toEqual([a.data.id]);
  });

  it("a later save that does not know the file never erases the stored fingerprint", async () => {
    const fp = "TESTfp-keep-0123456789";
    const first = await saveVideo(brand(U.B, W.WB), video("TEST-keep", { fingerprint: fp }));
    const second = await saveVideo(brand(U.B, W.WB), video("TEST-keep", { label: "TEST keep, saved again" }));
    expect(first.ok && second.ok && second.data.fingerprint).toBe(fp);
    expect((await db.query(`select fingerprint from public.editing_dna_videos where workspace_id = $1 and source_ref = 'TEST-keep'`, [W.WB])).rows).toEqual([{ fingerprint: fp }]);
  });

  it("two saves of the same post arriving together leave one row and no error", async () => {
    const both = await Promise.all([saveVideo(brand(U.B, W.WB), video("TEST-race")), saveVideo(brand(U.B, W.WB), video("TEST-race", { label: "TEST race again" }))]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect((await db.query(`select 1 from public.editing_dna_videos where workspace_id = $1 and source_ref = 'TEST-race'`, [W.WB])).rows).toHaveLength(1);
  });

  it("the same file arriving together under two posts is two rows and still one piece of evidence", async () => {
    const fp = "TESTfp-race-0123456789";
    const b = brand(U.B, W.WB);
    const both = await Promise.all([
      saveVideo(b, video("TEST-race-a", { fingerprint: fp })),
      saveVideo(b, video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp })),
    ]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect((await db.query(`select 1 from public.editing_dna_videos where workspace_id = $1 and fingerprint = $2`, [W.WB, fp])).rows).toHaveLength(2);
    const counted = await evidenceVideos(b);
    expect(counted.ok && counted.data.filter((v) => v.fingerprint === fp)).toHaveLength(1);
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

/**
 * The service client, with `hook` run just before a write of the given kind to
 * editing_dna_videos reaches the database: what another writer does between
 * this code's read and its write. `times` is how many writes it gets in front of.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const interleaved = (kind: "update" | "upsert", hook: () => Promise<unknown>, times = 1): any => {
  let left = times;
  return {
    rpc: svc.rpc.bind(svc),
    from(table: string) {
      const b = svc.from(table);
      if (table !== "editing_dna_videos") return b;
      const real = b[kind].bind(b);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      b[kind] = (...args: any[]) => {
        const w = real(...args);
        const run = w.maybeSingle.bind(w);
        w.maybeSingle = async () => { if (left > 0) { left--; await hook(); } return run(); };
        return w;
      };
      return b;
    },
  };
};

describe("listing a video for study", () => {
  const ws = "99999999-1111-4000-8000-00000000000e";
  const b = () => brand(U.B, ws, U.B);
  /** A video as a listing holds it: nothing reached but its published details. */
  const listing = (ref: string, over: Partial<DnaVideoInput> = {}): DnaVideoInput => video(ref, { availability: unseen, ...over });
  const stored = async (ref: string) => (await db.query<{ format: string | null; format_basis: string; sample_reasons: string[]; analysis_status: string; measurements: unknown; excluded_at: unknown; version: number }>(
    `select format, format_basis, sample_reasons, analysis_status, measurements, excluded_at, version from public.editing_dna_videos where workspace_id = $1 and source_ref = $2`, [ws, ref])).rows;

  it("creates a row for a new post and never overwrites what was already read from an old one", async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST plan', false)`, [ws, U.B]);
    const first = await listVideoForStudy(b(), listing("TEST-plan", { availability: unseen, metrics: { views: 100 }, metricsAt: NOW, sampleReasons: ["recent"] }));
    expect(first.ok && first.data.created).toBe(true);
    // The analysis reads the file.
    const read = await saveVideo(b(), video("TEST-plan", { analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, fingerprint: "TESTfp-plan-0123456789", measurements: { durationSec: 14, cutTimes: [3, 8], cuts: 2 }, observations: [{ fromSec: 0, toSec: 3, kind: "shot", text: "TEST opening shot", basis: "measured" }], cost: { vision: 0.02 }, metrics: { views: 100 }, metricsAt: NOW, sampleReasons: ["recent"] }));
    expect(read.ok).toBe(true);
    // The next sample lists the same post again, with new numbers and a new reason.
    const again = await listVideoForStudy(b(), listing("TEST-plan", { availability: unseen, metrics: { views: 450 }, metricsAt: NOW, sampleReasons: ["typical"], performance: "typical" }));
    if (!again.ok) throw new Error(again.error);
    expect(again.data.created).toBe(false);
    expect(again.data.metrics.views).toBe(450);
    expect(again.data.sampleReasons).toEqual(["typical"]);
    expect(again.data.performance).toBe("typical");
    // Everything read from the file is as it was.
    expect(again.data.analysisStatus).toBe("completed");
    expect(again.data.access).toBe("audiovisual");
    expect(again.data.fingerprint).toBe("TESTfp-plan-0123456789");
    expect(again.data.measurements).toEqual({ durationSec: 14, cutTimes: [3, 8], cuts: 2 });
    expect(again.data.observations).toHaveLength(1);
    expect(again.data.cost).toEqual({ vision: 0.02 });
    // A listing that brings no numbers leaves the stored ones and their date alone.
    const bare = await listVideoForStudy(b(), listing("TEST-plan", { availability: unseen }));
    expect(bare.ok && [bare.data.metrics.views, bare.data.metricsAt]).toEqual([450, NOW]);
  });

  it("keeps the customer's own marks: a kind they set, a favourite, an exclusion", async () => {
    const v = await saveVideo(b(), video("TEST-marks", { sampleReasons: ["recent"] }));
    if (!v.ok) throw new Error("setup");
    // The customer's marks are made the only way they can be: by the customer.
    expect((await setVideoKind(b(), v.data.id, "TEST offer of the week")).ok).toBe(true);
    expect((await setVideoFavorite(b(), v.data.id, true)).ok).toBe(true);
    await setVideoExcluded(b(), v.data.id, true);
    for (const again of [listing("TEST-marks", { format: "TEST talking", formatBasis: "observed", sampleReasons: ["typical"] }), listing("TEST-marks")]) {
      const listed = await listVideoForStudy(b(), again);
      if (!listed.ok) throw new Error(listed.error);
      expect([listed.data.format, listed.data.formatBasis]).toEqual(["TEST offer of the week", "customer"]);
      expect(listed.data.sampleReasons).toContain("customer_favorite");
      expect(listed.data.sampleReasons).not.toContain("recent");
      expect(listed.data.excludedAt).not.toBeNull();
    }
  });

  it("never marks anything as the customer's: not a kind, not a favourite", async () => {
    // A kind marked as the customer's is refused outright, on a new post and on an old one, and nothing is written.
    for (const ref of ["TEST-claim-new", "TEST-marks"]) {
      const before = await stored(ref);
      const claimed = await listVideoForStudy(b(), listing(ref, { format: "TEST claimed", formatBasis: "customer" }));
      expect(claimed.ok).toBe(false);
      if (!claimed.ok) expect([claimed.code, claimed.error]).toEqual(["invalid", KIND_IS_THE_CUSTOMERS]);
      expect(await stored(ref)).toEqual(before);
    }
    // Nor does a listing carry anything read from a file: each of these is refused whole, new post or old.
    for (const ref of ["TEST-claim-new", "TEST-marks"]) {
      const before = await stored(ref);
      for (const over of [
        { availability: seen }, { availability: { ...unseen, audio: true } }, { availability: { ...unseen, transcript: true } },
        { fingerprint: "TESTfp-listing-0123456789" }, { analysisStatus: "completed" as const }, { analysisVersion: 1 }, { analyzedAt: NOW },
        { measurements: { durationSec: 9 } }, { cost: { vision: 0.01 } },
        { availability: { ...unseen, audio: true }, characteristics: { audio: { energy: "high" as const } } },
        { availability: { ...unseen, audio: true }, observations: [{ fromSec: 0, toSec: 1, kind: "music" as const, text: "TEST music", basis: "described" as const }] },
      ]) {
        const r = await listVideoForStudy(b(), listing(ref, over));
        expect(r.ok, JSON.stringify(over)).toBe(false);
        if (!r.ok) expect(r.error, JSON.stringify(over)).toBe(LISTING_HOLDS_NO_READING);
      }
      expect(await stored(ref)).toEqual(before);
    }
    // A favourite named by a listing is not one: on a new post it is not stored, on an old one it is not added.
    const fresh = await listVideoForStudy(b(), listing("TEST-notfav", { sampleReasons: ["customer_favorite", "customer_added", "recent"] }));
    expect(fresh.ok && fresh.data.sampleReasons).toEqual(["recent"]);
    const again = await listVideoForStudy(b(), listing("TEST-notfav", { sampleReasons: ["customer_favorite", "typical"] }));
    expect(again.ok && again.data.sampleReasons).toEqual(["typical"]);
  });

  it("a kind SOCIA only observed follows the read: replaced by a newer one and withdrawn when the read no longer names it", async () => {
    const o = await listVideoForStudy(b(), listing("TEST-kind", { format: "TEST talking", formatBasis: "observed" }));
    expect(o.ok && [o.data.format, o.data.formatBasis]).toEqual(["TEST talking", "observed"]);
    const o2 = await listVideoForStudy(b(), listing("TEST-kind", { format: "TEST making of", formatBasis: "observed" }));
    expect(o2.ok && [o2.data.format, o2.data.formatBasis]).toEqual(["TEST making of", "observed"]);
    const blank = await listVideoForStudy(b(), listing("TEST-kind", {}));
    expect(blank.ok && [blank.data.format, blank.data.formatBasis]).toEqual([null, "unknown"]);
  });

  it("a mark the customer sets between the read and the write is not overwritten", async () => {
    const made = await listVideoForStudy(b(), listing("TEST-race", { format: "TEST talking", formatBasis: "observed", sampleReasons: ["recent"] }));
    if (!made.ok) throw new Error("setup");
    // While the listing is between its read and its write, the customer names the kind, marks a favourite and excludes the video.
    const customer = () => db.query(`update public.editing_dna_videos set format = 'TEST theirs', format_basis = 'customer', sample_reasons = array['customer_favorite']::text[], excluded_at = now(), excluded_by = $2 where id = $1`, [made.data.id, U.B]);
    const racing = { ...b(), client: interleaved("update", customer) };
    const listed = await listVideoForStudy(racing, listing("TEST-race", { format: "TEST making of", formatBasis: "observed", sampleReasons: ["typical"], metrics: { views: 9 }, metricsAt: NOW }));
    if (!listed.ok) throw new Error(listed.error);
    expect([listed.data.format, listed.data.formatBasis]).toEqual(["TEST theirs", "customer"]);
    expect(listed.data.sampleReasons).toEqual(["customer_favorite", "typical"]);
    expect(listed.data.excludedAt).not.toBeNull();
    // The listing's own part still landed, on top of the customer's write.
    expect(listed.data.metrics.views).toBe(9);
    expect(listed.data.version).toBe(made.data.version + 2);
  });

  it("a row the analyser makes between the look and the insert is kept whole, and only refreshed", async () => {
    const analyser = () => saveVideo(b(), video("TEST-race-new", { analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, fingerprint: "TESTfp-race-0123456789", measurements: { durationSec: 9, cutTimes: [4], cuts: 1 }, cost: { vision: 0.01 }, sampleReasons: ["recent"] }));
    const racing = { ...b(), client: interleaved("upsert", analyser) };
    const listed = await listVideoForStudy(racing, listing("TEST-race-new", { availability: unseen, sampleReasons: ["typical"], metrics: { views: 3 }, metricsAt: NOW }));
    if (!listed.ok) throw new Error(listed.error);
    expect(listed.data.created).toBe(false);
    expect(listed.data.analysisStatus).toBe("completed");
    expect(listed.data.access).toBe("audiovisual");
    expect(listed.data.fingerprint).toBe("TESTfp-race-0123456789");
    expect(listed.data.measurements).toEqual({ durationSec: 9, cutTimes: [4], cuts: 1 });
    expect(listed.data.cost).toEqual({ vision: 0.01 });
    expect(listed.data.sampleReasons).toEqual(["typical"]);
    expect(await stored("TEST-race-new")).toHaveLength(1);
  });

  it("a row that keeps changing under it is given up on, with nothing overwritten", async () => {
    const made = await listVideoForStudy(b(), listing("TEST-busy", { sampleReasons: ["recent"] }));
    if (!made.ok) throw new Error("setup");
    let n = 0;
    const other = () => db.query(`update public.editing_dna_videos set label = $2 where id = $1`, [made.data.id, `TEST busy ${++n}`]);
    const busy = await listVideoForStudy({ ...b(), client: interleaved("update", other, 99) }, listing("TEST-busy", { sampleReasons: ["typical"], format: "TEST talking", formatBasis: "observed" }));
    expect(busy.ok).toBe(false);
    if (!busy.ok) expect(busy.error).toBe(LISTING_BUSY);
    expect(n).toBe(4);
    const row = (await stored("TEST-busy"))[0];
    expect([row.sample_reasons, row.format]).toEqual([["recent"], null]);
  });

  it("a whole sample is listed for the brand it was made for and no other", async () => {
    const media = Array.from({ length: 12 }, (_, i) => ({ id: `TEST-s${i}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(), media_url: "https://scontent.cdninstagram.com/v/TEST.mp4", like_count: 10 + i, comments_count: 1, insights: { views: 500 + i * 10 } }));
    const have = await listVideos(b());
    if (!have.ok) throw new Error("setup");
    const plan = planSample({ instagram: { media, collectedAt: NOW }, existing: have.data });
    for (const v of plan.videos) expect((await listVideoForStudy(b(), { ...v, isSynthetic: true })).ok, v.sourceRef).toBe(true);
    expect((await updateProfile(b(), { sampling: plan.record })).ok).toBe(true);
    const mine = await listVideos(b(), { origin: "connected" });
    expect(mine.ok && plan.videos.every((v) => mine.data.some((r) => r.sourceRef === v.sourceRef && r.metricsAt === NOW))).toBe(true);
    expect((await db.query(`select 1 from public.editing_dna_videos where source_ref like 'TEST-s%' and workspace_id <> $1`, [ws])).rows).toEqual([]);
    const p = await getProfile(b());
    expect(p.ok && [p.data?.sampling.considered, p.data?.sampling.chosenTotal]).toEqual([12, 12]);
    // Listing through another brand's context writes to that brand, never to this one: the row count here is unchanged.
    const n = (await db.query(`select count(*)::int as n from public.editing_dna_videos where workspace_id = $1`, [ws])).rows[0];
    expect((await listVideoForStudy(brand(U.A, W.WA), { ...plan.videos[0], isSynthetic: true })).ok).toBe(true);
    expect((await db.query(`select count(*)::int as n from public.editing_dna_videos where workspace_id = $1`, [ws])).rows[0]).toEqual(n);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
  });
});

describe("keeping what was read from a video's file", () => {
  const ws = "99999999-1111-4000-8000-0000000000e1";
  const b = () => brand(U.B, ws, U.B);
  const fp = "a".repeat(64);
  const reading = (over: Partial<ReadingInput> = {}): ReadingInput => ({
    status: "completed", fingerprint: fp, had: { footage: true, audio: true }, measurements: { durationSec: 12, width: 1080, height: 1920, aspect: "9:16", fps: 30, cutTimes: [3, 7], cuts: 2, avgShotSec: 4, medianShotSec: 4, openingShotSec: 3, hasAudio: true, silenceShare: 0.2 },
    limitations: ["TEST cuts are found where the picture changes sharply"], cost: { seconds: 2.5, bytes: 4000 }, analysisVersion: 1, at: NOW, ...over,
  });
  const planned = async (ref: string) => {
    const r = await listVideoForStudy(b(), video(ref, { availability: unseen, format: "TEST talking", formatBasis: "observed", sampleReasons: ["recent"], metrics: { views: 50 }, metricsAt: NOW, performance: "typical", permalink: "https://www.instagram.com/reel/TEST/" }));
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  it("writes the reading and nothing else: the customer's marks, the kind, the sample's reasons and the post's numbers stay", async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST reading', false)`, [ws, U.B]);
    const row = await planned("TEST-read-1");
    // The customer marks it before it is read.
    await db.query(`update public.editing_dna_videos set format = 'TEST theirs', format_basis = 'customer', sample_reasons = array['customer_favorite','recent']::text[] where id = $1`, [row.id]);
    const saved = await saveReading(b(), row.id, reading());
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.data).toMatchObject({ analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, fingerprint: fp, access: "audiovisual", cost: { seconds: 2.5, bytes: 4000 } });
    expect(saved.data.availability).toEqual({ metadata: true, thumbnail: true, footage: true, audio: true, transcript: false });
    expect(saved.data.measurements.cuts).toBe(2);
    expect(saved.data.limitations).toEqual(["TEST cuts are found where the picture changes sharply"]);
    expect([saved.data.format, saved.data.formatBasis, saved.data.sampleReasons, saved.data.metrics, saved.data.metricsAt, saved.data.performance, saved.data.permalink])
      .toEqual(["TEST theirs", "customer", ["customer_favorite", "recent"], { views: 50 }, NOW, "typical", "https://www.instagram.com/reel/TEST/"]);
  });

  it("nothing is saved on a video the customer has taken out, also when they take it out as the reading is being saved; what was read before stays", async () => {
    const row = await planned("TEST-read-out");
    const first = await saveReading(b(), row.id, reading({ fingerprint: "2".repeat(64) }));
    if (!first.ok) throw new Error(first.error);
    await setVideoExcluded(b(), row.id, true);
    const before = await getVideo(b(), row.id);
    // A new reading and a failed read are both refused, and the row is as the customer left it.
    const again = await saveReading(b(), row.id, reading({ fingerprint: "3".repeat(64), cost: { seconds: 9 } }));
    expect(again).toMatchObject({ ok: false, code: "invalid", error: VIDEO_EXCLUDED });
    expect(await saveReadFailure(b(), row.id, { status: "failed", reason: "TEST could not be fetched", cost: { seconds: 9 } })).toMatchObject({ ok: false, error: VIDEO_EXCLUDED });
    expect(await getVideo(b(), row.id)).toEqual(before);
    expect(before.ok && [before.data.analysisStatus, before.data.fingerprint, before.data.cost]).toEqual(["completed", "2".repeat(64), { seconds: 2.5, bytes: 4000 }]);
    // The exclusion lands between the save's own read of the row and its write: the write misses, the row is read
    // again, and the save is refused. Nothing of the reading is on the row.
    const racing = await planned("TEST-read-out-2");
    const exclude = () => setVideoExcluded(b(), racing.id, true);
    const lost = await saveReading({ ...b(), client: interleaved("update", exclude) }, racing.id, reading({ fingerprint: "4".repeat(64) }));
    expect(lost).toMatchObject({ ok: false, error: VIDEO_EXCLUDED });
    const after = await getVideo(b(), racing.id);
    expect(after.ok && [after.data.analysisStatus, after.data.fingerprint, after.data.measurements, after.data.cost, after.data.excludedAt !== null]).toEqual(["pending", null, {}, {}, true]);
    // The same for a failed read.
    const third = await planned("TEST-read-out-3");
    const lostFailure = await saveReadFailure({ ...b(), client: interleaved("update", () => setVideoExcluded(b(), third.id, true)) }, third.id, { status: "failed", reason: "TEST could not be fetched", cost: { seconds: 1 } });
    expect(lostFailure).toMatchObject({ ok: false, error: VIDEO_EXCLUDED });
    const thirdAfter = await getVideo(b(), third.id);
    expect(thirdAfter.ok && [thirdAfter.data.analysisStatus, thirdAfter.data.limitations, thirdAfter.data.cost]).toEqual(["pending", [], {}]);
  });

  it("adds each reading's cost to the row's own, and a second reading replaces the first's measurements", async () => {
    const row = await planned("TEST-read-2");
    expect((await saveReading(b(), row.id, reading({ fingerprint: "b".repeat(64) }))).ok).toBe(true);
    const again = await saveReading(b(), row.id, reading({ fingerprint: "b".repeat(64), status: "partial", had: { footage: true, audio: false }, measurements: { durationSec: 12, cutTimes: [], cuts: 0, hasAudio: false }, limitations: ["TEST the sound could not be read"], cost: { seconds: 1, bytes: 4000 }, analysisVersion: 2 }));
    if (!again.ok) throw new Error(again.error);
    expect(again.data.cost).toEqual({ seconds: 3.5, bytes: 8000 });
    expect([again.data.analysisStatus, again.data.analysisVersion, again.data.measurements, again.data.availability.audio]).toEqual(["partial", 2, { durationSec: 12, cutTimes: [], cuts: 0, hasAudio: false }, false]);
  });

  it("says which of the brand's other rows hold the same file, so it is counted once", async () => {
    const post = await planned("TEST-read-3");
    const upload = await saveVideo(b(), video("upload:" + "c".repeat(64), { origin: "own_upload", platform: null, fingerprint: "c".repeat(64), analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW }));
    if (!upload.ok) throw new Error("setup");
    const saved = await saveReading(b(), post.id, reading({ fingerprint: "c".repeat(64) }));
    expect(saved.ok && saved.data.sameFile).toEqual({ sameClass: [upload.data.id], otherClass: [] });
    const counted = await evidenceVideos(b());
    expect(counted.ok && counted.data.filter((v) => v.fingerprint === "c".repeat(64))).toHaveLength(1);
  });

  it("refuses a reading the row could not hold, and writes nothing", async () => {
    const row = await planned("TEST-read-4");
    const before = (await getVideo(b(), row.id));
    for (const bad of [
      reading({ had: { footage: false, audio: false } }),
      reading({ had: { footage: false, audio: false }, measurements: { durationSec: 12 } }),
      // "completed" is only for a whole reading: not for one with nothing measured, no shot lengths, a partial scan or no share of silence.
      reading({ measurements: {} }),
      reading({ measurements: { durationSec: 12, cutTimes: [3], cuts: 1, hasAudio: false } }),
      reading({ measurements: { durationSec: 12, cutTimes: [3], cuts: 1, avgShotSec: 3, cutScanSec: 6, hasAudio: false } }),
      reading({ measurements: { durationSec: 12, cutTimes: [3], cuts: 1, avgShotSec: 6, hasAudio: true } }),
      // More limitations than a row holds are refused, not cut.
      reading({ limitations: Array.from({ length: 21 }, (_, i) => `TEST limitation ${i}`) }),
      reading({ measurements: { fps: 1000 } as never }),
      reading({ fingerprint: "short" }),
      reading({ cost: { seconds: -1 } }),
      reading({ limitations: [""] }),
      reading({ at: "yesterday" }),
    ]) {
      const r = await saveReading(b(), row.id, bad);
      expect(r.ok, JSON.stringify(bad).slice(0, 80)).toBe(false);
      if (!r.ok) expect(r.code).toBe("invalid");
    }
    expect(await getVideo(b(), row.id)).toEqual(before);
    // The same measurements are kept when they are called what they are.
    expect((await saveReading(b(), row.id, reading({ status: "partial", fingerprint: "9".repeat(64), measurements: { durationSec: 12, cutTimes: [3], cuts: 1, hasAudio: false } }))).ok).toBe(true);
  });

  it("what was described of one file does not stay on the row when a different file is read under the same post", async () => {
    const seenIt = { characteristics: { captions: { placement: { slot: "bottom" as const } } }, observations: [{ fromSec: 0, toSec: 2, kind: "shot" as const, text: "TEST opening shot", basis: "described" as const }] };
    const row = await saveVideo(b(), video("TEST-read-file", { fingerprint: "7".repeat(64), analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, ...seenIt }));
    if (row.ok) await setVideoFavorite(b(), row.data.id, true);
    if (!row.ok) throw new Error(row.error);
    // The same file read again: the description stays.
    const same = await saveReading(b(), row.data.id, reading({ fingerprint: "7".repeat(64) }));
    expect(same.ok && [same.data.observations.length, Object.keys(same.data.characteristics)]).toEqual([1, ["captions"]]);
    // A different file: the description was of the old one and goes; the customer's mark stays.
    const other = await saveReading(b(), row.data.id, reading({ fingerprint: "8".repeat(64) }));
    if (!other.ok) throw new Error(other.error);
    expect([other.data.fingerprint, other.data.observations, other.data.characteristics, other.data.sampleReasons]).toEqual(["8".repeat(64), [], {}, ["customer_favorite"]]);
  });

  it("what a row held before it had any fingerprint is not kept as if it described the file now read", async () => {
    const row = await saveVideo(b(), video("TEST-read-nofp", { analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, characteristics: { captions: { placement: { slot: "bottom" } } }, observations: [{ fromSec: 0, toSec: 2, kind: "shot", text: "TEST opening shot", basis: "described" }] }));
    if (!row.ok) throw new Error(row.error);
    expect(row.data.fingerprint).toBeNull();
    const read = await saveReading(b(), row.data.id, reading({ fingerprint: "5".repeat(64) }));
    expect(read.ok && [read.data.observations, read.data.characteristics, read.data.fingerprint]).toEqual([[], {}, "5".repeat(64)]);
  });

  it("an id the brand already holds as a post on another platform is not refreshed with a different post's details", async () => {
    const tiktok = await listVideoForStudy(b(), video("TEST-read-shared", { platform: "tiktok", availability: unseen, metrics: { views: 9 }, metricsAt: NOW, permalink: "https://www.tiktok.com/@test/video/1" }));
    if (!tiktok.ok) throw new Error(tiktok.error);
    const before = await getVideo(b(), tiktok.data.id);
    const instagram = await listVideoForStudy(b(), video("TEST-read-shared", { platform: "instagram", availability: unseen, metrics: { views: 5000 }, metricsAt: NOW, permalink: "https://www.instagram.com/reel/TEST/" }));
    expect(instagram.ok).toBe(false);
    if (!instagram.ok) expect([instagram.code, instagram.error]).toEqual(["invalid", SAME_ID_OTHER_PLATFORM]);
    expect(await getVideo(b(), tiktok.data.id)).toEqual(before);
    // The same platform's listing still refreshes it.
    const again = await listVideoForStudy(b(), video("TEST-read-shared", { platform: "tiktok", availability: unseen, metrics: { views: 12 }, metricsAt: NOW }));
    expect(again.ok && [again.data.platform, again.data.metrics]).toEqual(["tiktok", { views: 12 }]);
  });

  it("never reports another brand's rows as holding the same file", async () => {
    const shared = "6".repeat(64);
    const theirs = await saveVideo(brand(U.A, W.WA), video("TEST-read-theirs", { fingerprint: shared }));
    const mineOther = await saveVideo(brand(U.B, W.WB), video("TEST-read-other-brand", { fingerprint: shared }));
    expect(theirs.ok && mineOther.ok).toBe(true);
    const row = await planned("TEST-read-10");
    const saved = await saveReading(b(), row.id, reading({ fingerprint: shared }));
    expect(saved.ok && saved.data.sameFile).toEqual({ sameClass: [], otherClass: [] });
  });

  it("one brand cannot save a reading on another brand's video, the same owner's other brand included", async () => {
    const row = await planned("TEST-read-5");
    for (const other of [brand(U.A, W.WA), brand(U.B, W.WB), brand(U.O, ws)]) {
      const r = await saveReading(other, row.id, reading());
      expect(r.ok).toBe(false);
      const f = await saveReadFailure(other, row.id, { status: "failed", reason: "TEST" });
      expect(f.ok).toBe(false);
    }
    const mine = await getVideo(b(), row.id);
    expect(mine.ok && [mine.data.analysisStatus, mine.data.fingerprint]).toEqual(["pending", null]);
  });

  it("a mark the customer sets while the file is being read is kept, and the cost is counted once", async () => {
    const row = await planned("TEST-read-6");
    const customer = () => db.query(`update public.editing_dna_videos set sample_reasons = array['customer_favorite']::text[], format = 'TEST theirs', format_basis = 'customer' where id = $1`, [row.id]);
    const saved = await saveReading({ ...b(), client: interleaved("update", customer) }, row.id, reading({ fingerprint: "d".repeat(64) }));
    if (!saved.ok) throw new Error(saved.error);
    expect([saved.data.sampleReasons, saved.data.format, saved.data.formatBasis, saved.data.cost]).toEqual([["customer_favorite"], "TEST theirs", "customer", { seconds: 2.5, bytes: 4000 }]);
    let n = 0;
    const other = () => db.query(`update public.editing_dna_videos set label = $2 where id = $1`, [row.id, `TEST busy ${++n}`]);
    const busy = await saveReading({ ...b(), client: interleaved("update", other, 99) }, row.id, reading({ fingerprint: "e".repeat(64), cost: { seconds: 9 } }));
    expect(busy.ok).toBe(false);
    if (!busy.ok) expect(busy.error).toBe(ROW_BUSY);
    const after = await getVideo(b(), row.id);
    expect(after.ok && [after.data.fingerprint, after.data.cost]).toEqual(["d".repeat(64), { seconds: 2.5, bytes: 4000 }]);
  });

  it("what the listing said about the post's numbers stays beside a reading, and a later listing replaces it", async () => {
    const listed = await listVideoForStudy(b(), video("TEST-read-8", { availability: unseen, performance: "outperformer", limitations: [LISTING_NOTES.classNumberNotKept] }));
    if (!listed.ok) throw new Error(listed.error);
    const read = await saveReading(b(), listed.data.id, reading({ fingerprint: "1".repeat(64) }));
    expect(read.ok && read.data.limitations).toEqual([LISTING_NOTES.classNumberNotKept, "TEST cuts are found where the picture changes sharply"]);
    // Read again: the first reading's words go, the listing's stay.
    const again = await saveReading(b(), listed.data.id, reading({ fingerprint: "1".repeat(64), limitations: ["TEST second reading"] }));
    expect(again.ok && again.data.limitations).toEqual([LISTING_NOTES.classNumberNotKept, "TEST second reading"]);
    // The next listing has undated numbers instead: its note replaces the old one, and the reading's words stay.
    const next = await listVideoForStudy(b(), video("TEST-read-8", { availability: unseen, limitations: [LISTING_NOTES.noNumbersDate] }));
    expect(next.ok && next.data.limitations).toEqual(["TEST second reading", LISTING_NOTES.noNumbersDate]);
    // A listing that brings dated numbers says nothing, and "not kept" is never said of a row that holds numbers.
    const dated = await listVideoForStudy(b(), video("TEST-read-8", { availability: unseen, metrics: { views: 4 }, metricsAt: NOW }));
    expect(dated.ok && dated.data.limitations).toEqual(["TEST second reading"]);
    const stale = await listVideoForStudy(b(), video("TEST-read-8", { availability: unseen, limitations: [LISTING_NOTES.noNumbersDate, "TEST not a listing note"] }));
    expect(stale.ok && [stale.data.limitations, stale.data.metrics]).toEqual([["TEST second reading"], { views: 4 }]);
    // A row that holds dated numbers is not re-classed from numbers a listing does not bring: numbers, class and notes stay together.
    const kept = await listVideoForStudy(b(), video("TEST-read-8", { availability: unseen, performance: "outperformer", limitations: [LISTING_NOTES.noNumbersDate] }));
    expect(kept.ok && [kept.data.metrics, kept.data.metricsAt, kept.data.performance, kept.data.limitations]).toEqual([{ views: 4 }, NOW, "unknown", ["TEST second reading"]]);
    // A new row: only the listing's own notes are written, and none beside numbers.
    const fresh = await listVideoForStudy(b(), video("TEST-read-8b", { availability: unseen, metrics: { views: 5 }, metricsAt: NOW, limitations: [LISTING_NOTES.noNumbersDate, "The file has no sound track."] }));
    expect(fresh.ok && fresh.data.limitations).toEqual([]);
    // Which note a row carries is not taken on trust. A class with no numbers behind it on the row always says so,
    // whether or not the listing did; no class carries no note about a class; undated numbers say that instead.
    const classed = await listVideoForStudy(b(), video("TEST-read-8c", { availability: unseen, performance: "typical", limitations: ["The file has no sound track."] }));
    expect(classed.ok && [classed.data.performance, classed.data.limitations]).toEqual(["typical", [LISTING_NOTES.classNumberNotKept]]);
    const unclassed = await listVideoForStudy(b(), video("TEST-read-8c", { availability: unseen, limitations: [LISTING_NOTES.classNumberNotKept, LISTING_NOTES.classNumberNotKept] }));
    expect(unclassed.ok && [unclassed.data.performance, unclassed.data.limitations]).toEqual(["unknown", []]);
    const undatedNew = await listVideoForStudy(b(), video("TEST-read-8d", { availability: unseen, performance: "outperformer", limitations: [LISTING_NOTES.noNumbersDate] }));
    expect(undatedNew.ok && undatedNew.data.limitations).toEqual([LISTING_NOTES.noNumbersDate]);
    // After any listing, a row either holds numbers with their date and no note, or holds none and its class is explained.
    const rows = await listVideos(b());
    if (!rows.ok) throw new Error(rows.error);
    for (const r of rows.data) {
      const has = Object.keys(r.metrics).length > 0;
      const notes = r.limitations.filter((l) => (Object.values(LISTING_NOTES) as string[]).includes(l));
      expect(has ? r.metricsAt !== null && notes.length === 0 : r.performance === "unknown" ? notes.every((n) => n === LISTING_NOTES.noNumbersDate) : notes.length === 1, r.sourceRef).toBe(true);
    }
    // A failed read keeps the listing's note too.
    const other = await listVideoForStudy(b(), video("TEST-read-9", { availability: unseen, limitations: [LISTING_NOTES.noNumbersDate] }));
    if (!other.ok) throw new Error(other.error);
    const failed = await saveReadFailure(b(), other.data.id, { status: "failed", reason: "TEST the file could not be fetched" });
    expect(failed.ok && failed.data.limitations).toEqual([LISTING_NOTES.noNumbersDate, "TEST the file could not be fetched"]);
    const failedAgain = await saveReadFailure(b(), other.data.id, { status: "unavailable", reason: "TEST no file" });
    expect(failedAgain.ok && failedAgain.data.limitations).toEqual([LISTING_NOTES.noNumbersDate, "TEST no file"]);
  });

  it("a read that failed is recorded with its reason on a row never read, and leaves an earlier reading alone", async () => {
    const row = await planned("TEST-read-7");
    const failed = await saveReadFailure(b(), row.id, { status: "unavailable", reason: "TEST Instagram gave no file for this post", cost: { seconds: 0.4 } });
    if (!failed.ok) throw new Error(failed.error);
    expect([failed.data.kept, failed.data.analysisStatus, failed.data.limitations, failed.data.cost, failed.data.access, failed.data.sampleReasons]).toEqual([false, "unavailable", ["TEST Instagram gave no file for this post"], { seconds: 0.4 }, "metadata_only", ["recent"]]);
    expect((await saveReadFailure(b(), row.id, { status: "failed", reason: "  " })).ok).toBe(false);
    // It is read later; a failure after that does not erase the reading.
    expect((await saveReading(b(), row.id, reading({ fingerprint: "f".repeat(64) }))).ok).toBe(true);
    const later = await saveReadFailure(b(), row.id, { status: "failed", reason: "TEST the file could not be fetched" });
    if (!later.ok) throw new Error(later.error);
    expect([later.data.kept, later.data.analysisStatus, later.data.measurements.cuts, later.data.limitations]).toEqual([true, "completed", 2, ["TEST cuts are found where the picture changes sharply"]]);
    // What a failed try cost is counted even though the reading is kept: 0.4 (first failure) + 2.5 (the reading) + 5.
    const costly = await saveReadFailure(b(), row.id, { status: "failed", reason: "TEST too large", cost: { seconds: 5, bytes: 999 } });
    expect(costly.ok && [costly.data.kept, costly.data.cost, costly.data.analysisStatus]).toEqual([true, { seconds: 7.9, bytes: 4999 }, "completed"]);
    // And once only, when the row changes under it; on a row never read, a write in between does not lose the failure.
    const bump = (id: string) => () => db.query(`update public.editing_dna_videos set label = 'TEST changed' where id = $1`, [id]);
    // Another failed try lands in between with its own cost: both are counted, neither twice (7.9 + 2 + 1).
    const another = () => saveReadFailure(b(), row.id, { status: "failed", reason: "TEST in between", cost: { seconds: 2 } });
    const raced = await saveReadFailure({ ...b(), client: interleaved("update", another) }, row.id, { status: "failed", reason: "TEST again", cost: { seconds: 1 } });
    expect(raced.ok && [raced.data.cost, raced.data.kept]).toEqual([{ seconds: 10.9, bytes: 4999 }, true]);
    const unread = await planned("TEST-read-7b");
    const racedNew = await saveReadFailure({ ...b(), client: interleaved("update", bump(unread.id)) }, unread.id, { status: "failed", reason: "TEST could not be fetched", cost: { seconds: 1 } });
    expect(racedNew.ok && [racedNew.data.kept, racedNew.data.analysisStatus, racedNew.data.limitations, racedNew.data.cost, racedNew.data.label]).toEqual([false, "failed", ["TEST could not be fetched"], { seconds: 1 }, "TEST changed"]);
    let n = 0;
    const always = () => db.query(`update public.editing_dna_videos set label = $2 where id = $1`, [unread.id, `TEST busy ${++n}`]);
    const busy = await saveReadFailure({ ...b(), client: interleaved("update", always, 99) }, unread.id, { status: "failed", reason: "TEST", cost: { seconds: 1 } });
    expect(!busy.ok && busy.error).toBe(ROW_BUSY);
    expect((await saveReadFailure(b(), "99999999-9999-4000-8000-000000000000", { status: "failed", reason: "TEST" })).ok).toBe(false);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
  });
});

describe("a brand with more videos than one request returns", () => {
  const ws = "99999999-1111-4000-8000-0000000000f0";
  const b = () => brand(U.B, ws, U.B);
  const fp = "TESTfp-old-file-0123456789";
  const many = (from: number, to: number) => db.query(
    `insert into public.editing_dna_videos (user_id, workspace_id, origin, platform, source_ref, published_at, is_synthetic)
     select $2, $1, 'connected', 'instagram', 'TEST-bulk-' || lpad(i::text, 6, '0'), timestamptz '2026-01-01' + (i || ' minutes')::interval, true from generate_series($3::int, $4::int) i`, [ws, U.B, from, to]);

  it("is read whole: every row is listed, and a file excluded long ago stays out however many newer rows there are", async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST large', false)`, [ws, U.B]);
    // The oldest post holds file F and the customer excluded it. 1,205 newer rows follow, then an upload of F.
    const old = await saveVideo(b(), video("TEST-old", { fingerprint: fp, publishedAt: "2020-01-01T00:00:00.000Z", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW }));
    if (old.ok) await setVideoFavorite(b(), old.data.id, true);
    if (!old.ok) throw new Error("setup");
    await setVideoExcluded(b(), old.data.id, true);
    await many(1, 1205);
    const upload = await saveVideo(b(), video("upload:" + fp, { origin: "own_upload", platform: null, fingerprint: fp, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW }));
    expect(upload.ok).toBe(true);

    const all = await listVideos(b());
    if (!all.ok) throw new Error(all.error);
    expect(all.data).toHaveLength(1207);
    expect(new Set(all.data.map((v) => v.id)).size).toBe(1207);
    // Newest post first, the dated ones before the undated, the same order every time.
    expect(all.data[0].sourceRef).toBe("TEST-bulk-001205");
    expect(all.data[1205].sourceRef).toBe("TEST-old");
    expect(all.data[1206].sourceRef).toBe("upload:" + fp);
    expect((await listVideos(b())).ok && all.data.map((v) => v.id)).toEqual(all.data.map((v) => v.id));
    expect((await listVideos(b(), { origin: "own_upload" })).ok).toBe(true);

    const counted = await evidenceVideos(b());
    if (!counted.ok) throw new Error(counted.error);
    expect(counted.data).toHaveLength(1205);
    expect(counted.data.some((v) => v.fingerprint === fp)).toBe(false);
    // The marks the next sample needs are all there, the oldest row's included.
    expect(all.data.find((v) => v.sourceRef === "TEST-old")?.sampleReasons).toEqual(["customer_favorite"]);
  }, 120_000);

  it("is not confirmed on the strength of a file the customer excluded", async () => {
    // Two rows were read, and both hold the excluded file; the 1,205 others were only listed.
    await updateProfile(b(), { analysisStatus: "completed", analysisFinishedAt: NOW });
    const refused = await confirmProfile(b());
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toBe(NOTHING_TO_CONFIRM);
    // One row read far down the list, past any single request, is enough.
    await db.query(`update public.editing_dna_videos set analysis_status = 'partial' where workspace_id = $1 and source_ref = 'TEST-bulk-000003'`, [ws]);
    expect((await confirmProfile(b())).ok).toBe(true);
  }, 120_000);

  it("past the most SOCIA reads at once, the read fails and says so; it never returns a part as the whole", async () => {
    // Exactly the most: read whole. (1,205 listed rows, the old post and its upload are there already.)
    await many(1206, MAX_BRAND_VIDEOS - 2);
    const most = await listVideos(b());
    expect(most.ok && most.data.length).toBe(MAX_BRAND_VIDEOS);
    // One more: refused.
    await many(MAX_BRAND_VIDEOS - 1, MAX_BRAND_VIDEOS - 1);
    for (const r of [await listVideos(b()), await evidenceVideos(b())]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect([r.code, r.error]).toEqual(["db", TOO_MANY_VIDEOS]);
    }
    await clearConfirmation(b());
    const c = await confirmProfile(b());
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.error).toBe(TOO_MANY_VIDEOS);
    // A preference the customer chose needs no video, so the brand can still confirm on that.
    const asOwner: BrandCtx = { client: pgClient(db, session(U.B)), ownerId: U.B, workspace: { id: ws } };
    const pref = await createPreference(asOwner, { category: "captions", value: { captions: { placement: { slot: "bottom" } } }, isSynthetic: true, name: "TEST chosen", kind: "explicit", confidence: "confirmed", source: "TEST customer choice" }, "TEST");
    if (!pref.ok) throw new Error(pref.error);
    expect((await confirmProfile(b())).ok).toBe(true);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
  }, 300_000);
});

describe("excluding a video", () => {
  it("names the person, takes the video out of the list, keeps what was read, and survives a later save", async () => {
    const v = await saveVideo(brand(U.O, W.W1), video("TEST-ex", { measurements: { durationSec: 9 } }));
    if (!v.ok) throw new Error("setup");
    expect((await setVideoExcluded(brand(U.O, W.W1), v.data.id, true)).ok).toBe(false);
    const ex = await setVideoExcluded(brand(U.O, W.W1, U.AD), v.data.id, true, new Date(NOW));
    expect(ex.ok && ex.data.excludedBy).toBe(U.AD);
    const listed = await evidenceVideos(brand(U.O, W.W1));
    expect(listed.ok && listed.data.some((x) => x.id === v.data.id)).toBe(false);
    const all = await listVideos(brand(U.O, W.W1));
    expect(all.ok && all.data.find((x) => x.id === v.data.id)?.measurements.durationSec).toBe(9);
    // A later analysis run saves the same post again: it stays excluded.
    const resaved = await saveVideo(brand(U.O, W.W1), video("TEST-ex", { analysisStatus: "completed", analysisVersion: 2, analyzedAt: NOW }));
    expect(resaved.ok && resaved.data.excludedAt).not.toBeNull();
    // Taking it out again, by someone else and later, keeps who took it out first and when, and writes nothing.
    const before = await getVideo(brand(U.O, W.W1), v.data.id);
    const twice = await setVideoExcluded(brand(U.O, W.W1, U.O), v.data.id, true, new Date("2026-12-09T00:00:00.000Z"));
    expect(twice.ok && before.ok && [twice.data.excludedBy, twice.data.excludedAt, twice.data.version]).toEqual([U.AD, before.ok && before.data.excludedAt, before.ok && before.data.version]);
    const back = await setVideoExcluded(brand(U.O, W.W1, U.O), v.data.id, false);
    expect(back.ok && back.data.excludedAt).toBeNull();
    expect(back.ok && back.data.excludedBy).toBeNull();
    // Putting back a video that is in changes nothing, and a video that is not the brand's is still not found.
    const backAgain = await setVideoExcluded(brand(U.O, W.W1, U.O), v.data.id, false);
    expect(backAgain.ok && back.ok && [backAgain.data.excludedAt, backAgain.data.version]).toEqual([null, back.ok && back.data.version]);
    for (const excluded of [true, false]) expect(await setVideoExcluded(brand(U.A, W.WA, U.A), v.data.id, excluded)).toMatchObject({ ok: false, code: "not_found" });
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
  });

  it("asked for by several requests at once it is still one row and no error", async () => {
    const ws = "99999999-1111-4000-8000-00000000000b";
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST many', false)`, [ws, U.B]);
    const all = await Promise.all([1, 2, 3, 4].map(() => ensureProfile(brand(U.B, ws))));
    expect(all.every((r) => r.ok)).toBe(true);
    expect((await db.query(`select 1 from public.editing_dna_profiles where workspace_id = $1`, [ws])).rows).toHaveLength(1);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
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

  it("runs that finish together all count: no figure is lost to another write", async () => {
    const before = await getProfile(brand(U.A, W.WA));
    if (!before.ok || !before.data) throw new Error("setup");
    const runs = (before.data.cost as { runs?: number }).runs ?? 0;
    const all = await Promise.all(Array.from({ length: 6 }, () => addProfileCost(brand(U.A, W.WA), { vision: 0.01, bytes: 100 })));
    expect(all.every((r) => r.ok)).toBe(true);
    const after = await getProfile(brand(U.A, W.WA));
    if (!after.ok || !after.data) throw new Error("setup");
    expect((after.data.cost as { runs?: number }).runs).toBe(runs + 6);
    expect(after.data.cost.vision).toBeCloseTo((before.data.cost.vision ?? 0) + 0.06, 6);
    expect(after.data.cost.bytes).toBe((before.data.cost.bytes ?? 0) + 600);
  });

  it("the database's own adder refuses anything but measured numbers, and no session may call it", async () => {
    expect((await svc.rpc("socia_dna_add_cost", { p_workspace: W.WA, p_owner: U.A, p_run: { vision: "0.1" } })).error).not.toBeNull();
    expect((await svc.rpc("socia_dna_add_cost", { p_workspace: W.WA, p_owner: U.A, p_run: { runs: 50 } })).error).not.toBeNull();
    await expect(db.query(`update public.editing_dna_profiles set cost = '{"runs": 2.5}' where workspace_id = $1`, [W.WA])).rejects.toThrow(/cost_check/);
    await expect(db.query(`update public.editing_dna_profiles set cost = '{"runs": 99999999999}' where workspace_id = $1`, [W.WA])).rejects.toThrow(/cost_check/);
    // Naming a brand under the wrong owner changes nothing.
    expect((await svc.rpc("socia_dna_add_cost", { p_workspace: W.WA, p_owner: U.B, p_run: { vision: 1 } })).data).toBeNull();
    for (const who of [session(U.A), { role: "anon" as const }]) {
      expect((await pgClient(db, who).rpc("socia_dna_add_cost", { p_workspace: W.WA, p_owner: U.A, p_run: { vision: 1 } })).error).not.toBeNull();
    }
  });

  it("cannot be confirmed while there is nothing in it, and asking never creates one", async () => {
    // No profile at all, and no video read (earlier tests left some for this brand).
    await db.query(`delete from public.editing_dna_videos where workspace_id = $1`, [W.WB]);
    await db.query(`delete from public.editing_dna_profiles where workspace_id = $1`, [W.WB]);
    const none = await confirmProfile(brand(U.B, W.WB, U.B));
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error).toBe(NOTHING_TO_CONFIRM);
    expect((await db.query(`select 1 from public.editing_dna_profiles where workspace_id = $1`, [W.WB])).rows).toEqual([]);
    // An empty, idle profile.
    await ensureProfile(brand(U.B, W.WB));
    const idle = await confirmProfile(brand(U.B, W.WB, U.B));
    expect(idle.ok).toBe(false);
    // A run under way.
    await updateProfile(brand(U.B, W.WB), { analysisStatus: "running", analysisStartedAt: NOW });
    const running = await confirmProfile(brand(U.B, W.WB, U.B));
    expect(running.ok).toBe(false);
    if (!running.ok) expect(running.error).toBe(STILL_STUDYING);
    // A failed run with nothing read.
    await updateProfile(brand(U.B, W.WB), { analysisStatus: "failed", analysisError: "TEST nothing could be read" });
    expect((await confirmProfile(brand(U.B, W.WB, U.B))).ok).toBe(false);
    const p = await getProfile(brand(U.B, W.WB));
    expect(p.ok && p.data?.confirmedAt).toBeNull();
    expect(styleAuthority({ enabled: true, profile: p.ok ? p.data : null }).governs).toBe("legacy");
  });

  it("a run that finished without reading a single video is not enough, whatever its status says", async () => {
    const ws = "99999999-1111-4000-8000-00000000000c";
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST empty run', false)`, [ws, U.B]);
    for (const status of ["completed", "partial"] as const) {
      await updateProfile(brand(U.B, ws), { analysisStatus: status, analysisFinishedAt: NOW });
      const r = await confirmProfile(brand(U.B, ws, U.B));
      expect(r.ok, status).toBe(false);
      if (!r.ok) expect(r.error).toBe(NOTHING_TO_CONFIRM);
    }
    // A video that was only listed, one the customer excluded, and one that failed to read do not count either.
    await saveVideo(brand(U.B, ws), video("TEST-pending", { analysisStatus: "pending" }));
    await saveVideo(brand(U.B, ws), video("TEST-failed", { analysisStatus: "failed" }));
    const gone = await saveVideo(brand(U.B, ws), video("TEST-excluded", { analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW }));
    if (!gone.ok) throw new Error("setup");
    await setVideoExcluded(brand(U.B, ws, U.B), gone.data.id, true);
    expect((await confirmProfile(brand(U.B, ws, U.B))).ok).toBe(false);
    // One video actually read, even in part, is something to confirm.
    await saveVideo(brand(U.B, ws), video("TEST-partly", { analysisStatus: "partial", analysisVersion: 1, analyzedAt: NOW, limitations: ["TEST the sound could not be read"] }));
    expect((await confirmProfile(brand(U.B, ws, U.B))).ok).toBe(true);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
  });

  it("only a preference the customer chose for the brand counts: not an observation, an inference, a rejection or a one-project instruction", async () => {
    const ws = "99999999-1111-4000-8000-00000000000d";
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST weak prefs', false)`, [ws, U.B]);
    await ensureProfile(brand(U.B, ws));
    const owner: BrandCtx = { client: pgClient(db, session(U.B)), ownerId: U.B, workspace: { id: ws } };
    const base = { category: "captions" as const, value: { captions: { placement: { slot: "bottom" as const } } }, isSynthetic: true };
    const weak = [
      { ...base, name: "TEST observed", kind: "observed" as const, confidence: "low" as const, source: "TEST read from Reels" },
      { ...base, name: "TEST inferred", kind: "inferred" as const, confidence: "low" as const, source: "TEST guess" },
      { ...base, name: "TEST rejected", kind: "rejected" as const, confidence: "confirmed" as const, source: "TEST customer dislike" },
    ];
    for (const w of weak) expect((await createPreference(owner, w, "TEST")).ok, w.name).toBe(true);
    await db.query(`insert into public.studio_projects (id, user_id, workspace_id, name) values ('99999999-2222-4000-8000-00000000000d', $1, $2, 'TEST project') on conflict do nothing`, [U.B, ws]).catch(() => null);
    expect((await createPreference(owner, { ...base, name: "TEST one project", kind: "temporary", confidence: "confirmed", source: "TEST this video only", projectId: "99999999-2222-4000-8000-00000000000d" }, "TEST")).ok).toBe(true);
    // The store refuses a stated choice that names a project, and so does the database: the one-project filter in the
    // confirmation is a second line, which only a row no writer can make would reach.
    const scoped = await createPreference(owner, { ...base, name: "TEST chosen for one project", kind: "explicit", confidence: "confirmed", source: "TEST customer choice", projectId: "99999999-2222-4000-8000-00000000000d" } as never, "TEST");
    expect(scoped.ok).toBe(false);
    expect((await refused(db, { role: "service_role" }, `update public.editing_preferences set kind = 'explicit' where workspace_id = '${ws}' and name = 'TEST one project'`)).refused).toBe(true);
    const r = await confirmProfile(brand(U.B, ws, U.B));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe(NOTHING_TO_CONFIRM);
    // A removed choice does not count; a standing one does.
    const chosen = await createPreference(owner, { ...base, name: "TEST chosen", kind: "explicit", confidence: "confirmed", source: "TEST customer choice" }, "TEST");
    if (!chosen.ok) throw new Error("setup");
    await db.query(`update public.editing_preferences set status = 'removed' where id = $1`, [chosen.data.id]);
    expect((await confirmProfile(brand(U.B, ws, U.B))).ok).toBe(false);
    await db.query(`update public.editing_preferences set status = 'active' where id = $1`, [chosen.data.id]);
    expect((await confirmProfile(brand(U.B, ws, U.B))).ok).toBe(true);
    // A brand with preferences, a confirmed profile and studied videos is deleted whole (the Phase 2 history trigger
    // used to stop this; fixed in supabase/editing-knowledge.sql, PR #455).
    expect((await saveVideo(brand(U.B, ws), video("TEST-with-prefs"))).ok).toBe(true);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
    for (const t of ["editing_dna_profiles", "editing_dna_videos", "editing_preferences", "editing_knowledge_history"]) {
      expect((await db.query(`select 1 from public.${t} where workspace_id = $1`, [ws])).rows, t).toEqual([]);
    }
  });

  it("a run that starts between the look and the write is not confirmed: the write checks again", async () => {
    await clearConfirmation(brand(U.O, W.W2));
    await studied(U.O, W.W2);
    let fired = false;
    // The moment confirmProfile goes on from the profile to its next read, a run is queued for the brand.
    const racing = { ...svc, from: (t: string) => { if (t === "editing_dna_videos" && !fired) { fired = true; void db.query(`update public.editing_dna_profiles set analysis_status = 'queued' where workspace_id = $1`, [W.W2]); } return svc.from(t); } };
    const r = await confirmProfile({ client: racing, ownerId: U.O, workspace: { id: W.W2 }, viewerId: U.O });
    expect(fired).toBe(true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe(STILL_STUDYING);
    const after = await getProfile(brand(U.O, W.W2));
    expect(after.ok && after.data?.confirmedAt).toBeNull();
    await updateProfile(brand(U.O, W.W2), { analysisStatus: "completed" });
  });

  it("confirming writes the confirmation and nothing else", async () => {
    await studied(U.O, W.W2);
    await updateProfile(brand(U.O, W.W2), { analysisStatus: "partial", analysisError: "TEST two videos could not be read" });
    const before = await getProfile(brand(U.O, W.W2));
    const done = await confirmProfile(brand(U.O, W.W2, U.AD), new Date(NOW));
    if (!before.ok || !before.data || !done.ok) throw new Error("setup");
    const { confirmedAt, confirmedBy, version, updatedAt, ...rest } = done.data;
    const { confirmedAt: _a, confirmedBy: _b, version: _v, updatedAt: _u, ...was } = before.data;
    expect(rest).toEqual(was);
    expect([confirmedAt, confirmedBy]).toEqual([NOW, U.AD]);
    expect(version).toBe(before.data.version + 1);
    expect(updatedAt).not.toBe("");
    await clearConfirmation(brand(U.O, W.W2));
  });

  it("a brand with no videos can confirm once it has a preference of its own", async () => {
    await updateProfile(brand(U.B, W.WB), { analysisStatus: "idle", analysisError: null });
    await db.query(`delete from public.editing_dna_videos where workspace_id = $1`, [W.WB]);
    const owner: BrandCtx = { client: pgClient(db, session(U.B)), ownerId: U.B, workspace: { id: W.WB } };
    const pref = await createPreference(owner, { category: "captions", name: "TEST captions at the bottom", value: { captions: { placement: { slot: "bottom" } } }, kind: "explicit", confidence: "confirmed", source: "TEST customer choice", isSynthetic: true }, "TEST");
    expect(pref.ok).toBe(true);
    const ok = await confirmProfile(brand(U.B, W.WB, U.B), new Date(NOW));
    expect(ok.ok && ok.data.confirmedBy).toBe(U.B);
    await clearConfirmation(brand(U.B, W.WB));
  });

  it("is confirmed by a named person, and the database refuses a confirmation by nobody", async () => {
    expect((await studied(U.A, W.WA)).ok).toBe(true);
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
    expect((await studied(U.O, W.W1)).ok).toBe(true);
    expect((await confirmProfile(brand(U.O, W.W1, U.O), new Date(NOW))).ok).toBe(true);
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
  it("the file creates, alters, indexes and writes only its own two tables, however a name is written", () => {
    const sql = SQL().replace(/--.*$/gm, "");
    const OWN = ["editing_dna_profiles", "editing_dna_videos"];
    // Every statement that names a table to create, change or write, with or without "public." or quotes.
    const targets = Array.from(sql.matchAll(/\b(create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table(?:\s+if\s+exists)?(?:\s+only)?|drop\s+table(?:\s+if\s+exists)?|truncate(?:\s+table)?|insert\s+into|delete\s+from|update|on|comment\s+on\s+table)\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi))
      .map((m) => ({ verb: m[1].toLowerCase().replace(/\s+/g, " "), table: m[2].toLowerCase() }))
      // "on" also appears in "on delete cascade", "on conflict" and "revoke ... on function"; those name no table.
      .filter((t) => !(t.verb === "on" && ["delete", "conflict", "function", "public"].includes(t.table)))
      // "before insert or update on <table>" is a trigger's timing; its table is the "on" match that follows.
      .filter((t) => !(t.verb === "update" && t.table === "on"));
    expect(targets.length).toBeGreaterThan(8);
    const foreign = targets.filter((t) => !OWN.includes(t.table));
    expect(foreign).toEqual([]);
    expect(sql).not.toMatch(/\bdrop\s+(table|schema|column|constraint|function|policy)\b|\btruncate\b|\bdelete\s+from\b/i);
    // Loops write to tables by name through format(): the only names they are given are the two new tables.
    const looped = Array.from(sql.matchAll(/foreach\s+t\s+in\s+array\s+array\[([^\]]+)\]/gi)).flatMap((m) => Array.from(m[1].matchAll(/'([^']+)'/g)).map((x) => x[1]));
    expect(looped.length).toBeGreaterThan(0);
    expect(looped.every((t) => OWN.includes(t))).toBe(true);
    // The functions it defines are its own.
    const fns = Array.from(sql.matchAll(/create\s+or\s+replace\s+function\s+public\.([a-z_]+)/gi)).map((m) => m[1]).sort();
    expect(fns).toEqual(["socia_dna_add_cost", "socia_dna_audio_ok", "socia_dna_cost_values_ok", "socia_dna_guard", "socia_dna_metrics_ok", "socia_dna_profile_cost_ok", "socia_dna_video_claims_ok"]);
  });

  it("the service role keeps full use of both tables", async () => {
    expect(await rowsAs(db, { role: "service_role" }, `select count(*)::int as n from public.editing_dna_profiles where workspace_id = $1`, [W.WA])).toEqual([{ n: 1 }]);
  });
});

describe("the customer's own marks on a video", () => {
  const ws = "99999999-2222-4000-8000-0000000000c1";
  const b = () => brand(U.B, ws, U.B);
  const fresh = async (ref: string, over: Partial<DnaVideoInput> = {}) => { const v = await saveVideo(b(), video(ref, over)); if (!v.ok) throw new Error(v.error); return v.data; };
  beforeAll(async () => { await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST marks', false)`, [ws, U.B]); });

  it("a kind the customer sets is theirs, replaces SOCIA's suggestion, and taking it back leaves no kind", async () => {
    const v = await fresh("TEST-kind", { format: "TEST talking", formatBasis: "observed" });
    const set = await setVideoKind(b(), v.id, "  TEST   offer of the week ");
    expect(set.ok && [set.data.format, set.data.formatBasis]).toEqual(["TEST offer of the week", "customer"]);
    const back = await setVideoKind(b(), v.id, null);
    expect(back.ok && [back.data.format, back.data.formatBasis]).toEqual([null, "unknown"]);
    // A name that is empty or too long is refused, and nothing changes.
    // A name that shows nothing is no name: white space, control characters, and characters that are drawn as nothing.
    const NOTHING = ["", "   ", "\u200B", " \u200B\uFEFF \u2060", "\u200E", "\u202E", "\u00AD", "\u3164", "\u2061", "\u034F", "\uFE0F", "\u2800", "\u0000\u0007", "\t\n"];
    for (const bad of [...NOTHING, "x".repeat(81)]) expect(await setVideoKind(b(), v.id, bad), JSON.stringify(bad)).toMatchObject({ ok: false, code: "invalid", error: KIND_NAME });
    // The limit is on the name as it is kept: spaces inside are made one first.
    const spaced = await setVideoKind(b(), v.id, `  ${"x".repeat(40)}     ${"y".repeat(39)}  `);
    expect(spaced.ok && spaced.data.format).toBe(`${"x".repeat(40)} ${"y".repeat(39)}`);
    // The customer's own word is kept as they wrote it: a joiner inside an emoji or inside a word is part of it.
    const COOK = "\u{1F469}\u200D\u{1F373} recipes", FAMILY = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467} vlogs", PERSIAN = "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645";
    for (const name of [COOK, FAMILY, PERSIAN, "Caf\u00E9 tours", "\u30EC\u30B7\u30D4"]) {
      const kept = await setVideoKind(b(), v.id, `  ${name} `);
      expect(kept.ok && kept.data.format, JSON.stringify(name)).toBe(name);
    }
    // One way of writing each accent (the form the patterns group by), and control characters are taken as spaces.
    const accent = await setVideoKind(b(), v.id, "Cafe\u0301\u0000tours\u0007");
    expect(accent.ok && accent.data.format).toBe("Caf\u00E9 tours");
    // 80 characters as the database counts them, not 80 units of storage: 41 emoji are 41 characters.
    const emoji = await setVideoKind(b(), v.id, "\u{1F355}".repeat(41));
    expect(emoji.ok && Array.from(emoji.ok ? emoji.data.format ?? "" : "").length).toBe(41);
    expect((await setVideoKind(b(), v.id, "\u{1F355}".repeat(80))).ok).toBe(true);
    expect(await setVideoKind(b(), v.id, "\u{1F355}".repeat(81))).toMatchObject({ ok: false, code: "invalid", error: KIND_NAME });
    expect((await setVideoKind(b(), v.id, "x".repeat(80))).ok).toBe(true);
    // It is a person's mark: a caller that names no one cannot make it.
    expect(await setVideoKind(brand(U.B, ws), v.id, "TEST nobody")).toMatchObject({ ok: false, code: "invalid", error: NO_PERSON });
    const now = await getVideo(b(), v.id);
    expect(now.ok && now.data.format).toBe("x".repeat(80));
  });

  it("a favourite is marked and unmarked without touching why the sample took the video, and twice is once", async () => {
    const v = await fresh("TEST-fav", { sampleReasons: ["recent", "typical"] });
    const on = await setVideoFavorite(b(), v.id, true);
    expect(on.ok && on.data.sampleReasons).toEqual(["recent", "typical", "customer_favorite"]);
    const again = await setVideoFavorite(b(), v.id, true);
    expect(again.ok && [again.data.sampleReasons, again.data.version]).toEqual([["recent", "typical", "customer_favorite"], on.ok && on.data.version]);
    const off = await setVideoFavorite(b(), v.id, false);
    expect(off.ok && off.data.sampleReasons).toEqual(["recent", "typical"]);
    expect(await setVideoFavorite(brand(U.B, ws), v.id, true)).toMatchObject({ ok: false, error: NO_PERSON });
  });

  it("a favourite marked while a listing changes why the sample took the video keeps both", async () => {
    const v = await fresh("TEST-fav-reasons", { sampleReasons: ["recent"] });
    // Between this mark's read and its write, another writer changes the row's reasons.
    let once = true;
    const other = async () => { if (!once) return; once = false; await db.query(`update public.editing_dna_videos set sample_reasons = array['recent','typical']::text[] where id = $1`, [v.id]); };
    const racing = { rpc: svc.rpc.bind(svc), from(table: string) {
      const q = svc.from(table);
      const update = q.update.bind(q);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      q.update = (...args: any[]) => {
        const w = update(...args);
        const select = w.select.bind(w);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        w.select = (...a: any[]) => { const r = select(...a); const m = r.maybeSingle.bind(r); r.maybeSingle = async () => { await other(); return m(); }; return r; };
        return w;
      };
      return q;
    } };
    const marked = await setVideoFavorite({ ...b(), client: racing }, v.id, true);
    expect(once).toBe(false);
    // Written on the version it read: the first try misses, the second sees "typical" and keeps it.
    expect(marked.ok && marked.data.sampleReasons).toEqual(["recent", "typical", "customer_favorite"]);
  });

  it("marking a favourite that is already one, or unmarking one that is not, writes nothing", async () => {
    const v = await fresh("TEST-fav-same");
    await setVideoFavorite(b(), v.id, true);
    const readOnly = { rpc: svc.rpc.bind(svc), from(table: string) { const q = svc.from(table); q.update = () => { throw new Error("TEST nothing should be written"); }; return q; } };
    const again = await setVideoFavorite({ ...b(), client: readOnly }, v.id, true);
    expect(again.ok && again.data.sampleReasons).toEqual(["customer_favorite"]);
    const plain = await fresh("TEST-fav-none");
    const off = await setVideoFavorite({ ...b(), client: readOnly }, plain.id, false);
    expect(off.ok && off.data.sampleReasons).toEqual([]);
  });

  it("a favourite marked while something else changes the row is not lost and undoes nothing", async () => {
    const v = await fresh("TEST-fav-race");
    // Between the read and the write, the customer takes the video out of the profile.
    let once = true;
    const racing = { rpc: svc.rpc.bind(svc), from(table: string) {
      const q = svc.from(table);
      const update = q.update.bind(q);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      q.update = (...args: any[]) => {
        const w = update(...args);
        const single = w.maybeSingle.bind(w);
        w.maybeSingle = async () => { if (once) { once = false; await setVideoExcluded(b(), v.id, true); } return single(); };
        const select = w.select.bind(w);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        w.select = (...a: any[]) => { const r = select(...a); const m = r.maybeSingle.bind(r); r.maybeSingle = async () => { if (once) { once = false; await setVideoExcluded(b(), v.id, true); } return m(); }; return r; };
        return w;
      };
      return q;
    } };
    const marked = await setVideoFavorite({ ...b(), client: racing }, v.id, true);
    expect(marked.ok && [marked.data.sampleReasons.includes("customer_favorite"), marked.data.excludedAt != null]).toEqual([true, true]);
  });

  it("a save of what SOCIA knows about a post keeps the customer's marks and cannot make them", async () => {
    const v = await fresh("TEST-keep", { format: "TEST talking", formatBasis: "observed", sampleReasons: ["recent"] });
    await setVideoKind(b(), v.id, "TEST theirs");
    await setVideoFavorite(b(), v.id, true);
    await setVideoExcluded(b(), v.id, true);
    // The same post saved again, with SOCIA's own idea of its kind and new reasons.
    const again = await saveVideo(b(), video("TEST-keep", { format: "TEST food", formatBasis: "observed", sampleReasons: ["typical"], label: "TEST relabelled" }));
    if (!again.ok) throw new Error(again.error);
    expect([again.data.id, again.data.label, again.data.format, again.data.formatBasis, again.data.sampleReasons.sort(), again.data.excludedAt != null])
      .toEqual([v.id, "TEST relabelled", "TEST theirs", "customer", ["customer_favorite", "typical"], true]);
    // A save cannot mark a kind as the customer's, on a new row or an old one, nor add a favourite.
    expect(await saveVideo(b(), video("TEST-claim", { format: "TEST claimed", formatBasis: "customer" }))).toMatchObject({ ok: false, code: "invalid", error: KIND_IS_THE_CUSTOMERS_TO_SET });
    expect((await db.query(`select 1 from public.editing_dna_videos where workspace_id = $1 and source_ref = 'TEST-claim'`, [ws])).rows).toEqual([]);
    const sneaky = await saveVideo(b(), video("TEST-sneak", { sampleReasons: ["customer_favorite", "customer_added", "recent"] }));
    expect(sneaky.ok && sneaky.data.sampleReasons).toEqual(["recent"]);
    // Once the customer takes their kind back, SOCIA's suggestion can be saved again.
    await setVideoKind(b(), v.id, null);
    const later = await saveVideo(b(), video("TEST-keep", { format: "TEST food", formatBasis: "observed" }));
    expect(later.ok && [later.data.format, later.data.formatBasis]).toEqual(["TEST food", "observed"]);
  });

  it("one brand's marks never reach another brand's video, nor the same owner's other brand", async () => {
    const v = await fresh("TEST-mine");
    for (const other of [brand(U.A, W.WA, U.A), brand(U.B, W.WB, U.B), brand(U.A, ws, U.A)]) {
      expect(await setVideoKind(other, v.id, "TEST theirs")).toMatchObject({ ok: false, code: "not_found" });
      expect(await setVideoFavorite(other, v.id, true)).toMatchObject({ ok: false, code: "not_found" });
    }
    const now = await getVideo(b(), v.id);
    expect(now.ok && [now.data.format, now.data.sampleReasons]).toEqual([null, []]);
  });
});
