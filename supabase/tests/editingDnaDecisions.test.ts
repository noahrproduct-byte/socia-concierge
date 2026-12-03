// What the customer decides about their brand's editing style (lib/editingDna/decisions.ts) on the real migrations
// (PGlite), through the real preference store of Phase 2. Every video and preference is synthetic ("TEST").
//   B    a customer with two brands made here (mine, sibling)
//   A    another customer (WA)

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, getPreference, listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { DECISION_NOTES, DECISION_SOURCE, addPreference, changePreference, decidePattern, resetPreference } from "@/lib/editingDna/decisions";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { profileView } from "@/lib/editingDna/profileView";
import { NOTHING_TO_CONFIRM, clearConfirmation, confirmProfile, ensureProfile, getProfile, listVideos, saveVideo, setVideoExcluded } from "@/lib/editingDna/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-03T10:00:00.000Z");
const MINE = "99999999-5555-4000-8000-000000000001", SIBLING = "99999999-5555-4000-8000-000000000002", EMPTY = "99999999-5555-4000-8000-000000000003";
const brand = (owner: string, ws: string, viewer: string | undefined = owner): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
const mine = () => brand(U.B, MINE);
let n = 0;
/** A video of the brand's own, read whole: `secs` long with a cut every `every` seconds. */
const read = async (b: BrandCtx, secs: number, every: number) => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => Math.round((i + 1) * every * 100) / 100);
  const v = await saveVideo(b, {
    origin: "connected", platform: "instagram", sourceRef: `TEST-d${++n}`, fingerprint: `d${String(n).padStart(63, "0")}`, label: `TEST d${n}`, isSynthetic: true,
    availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
    measurements: measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
  });
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const prefs = async (b: BrandCtx) => { const r = await listPreferences(b, { includeInactive: true }); if (!r.ok) throw new Error(r.error); return r.data; };
const view = async (b: BrandCtx) => {
  const [p, v, f] = [await getProfile(b), await listVideos(b), await listPreferences(b)];
  if (!p.ok || !v.ok || !f.ok) throw new Error("not loaded");
  return profileView(p.data, v.data, f.data);
};

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  for (const ws of [MINE, SIBLING, EMPTY]) await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST decisions', false)`, [ws, U.B]);
  // Mine: five videos of about 20 seconds, cut every 2 (a usual length and pace), and no usual first shot.
  for (const s of [20, 21, 19, 20, 22]) await read(mine(), s, 2);
  // The sibling brand: three of about a minute.
  for (const s of [60, 61, 59]) await read(brand(U.B, SIBLING), s, 6);
}, 180_000);

describe("confirming what SOCIA found", () => {
  it("makes it the customer's stated preference, with the value and the count worked out at that moment", async () => {
    const done = await decidePattern(mine(), "pacing.durationSec", "confirm", NOW);
    if (!done.ok) throw new Error(done.error);
    expect(done.data).toMatchObject({
      category: "pacing", name: "The length in seconds", kind: "explicit", confidence: "confirmed", status: "active", source: DECISION_SOURCE.confirmed,
      value: { pacing: { durationSec: { min: 15, max: 25 } } }, formats: [], platforms: [], projectId: null, observations: 5, confirmedAt: NOW.toISOString(), userId: U.B, workspaceId: MINE,
    });
    expect(done.data.evidence).toEqual([{ kind: "measured", source: "Personal Editing DNA: the brand's own videos", note: "Videos run 15 to 25 seconds in 5 of 5 videos. That was the count when this was confirmed.", observedAt: NOW.toISOString() }]);
    // The profile shows the pattern as answered, and the preference as stated.
    const v = await view(mine());
    expect(v.patterns.all.find((p) => p.path === "pacing.durationSec")!.answer).toEqual({ preferenceId: done.data.id, standing: "stated" });
    expect(v.patterns.all.find((p) => p.path === "pacing.cutsPerMin")!.answer).toBeNull();
    expect(v.preferences.map((p) => [p.name, p.standing])).toEqual([["The length in seconds", "stated"]]);
    // Who decided is in the history.
    const h = await listHistory(svc, "preferences", done.data.id, mine());
    expect(h.ok && h.data.map((e) => [e.change, e.reason, e.changedBy])).toEqual([["create", DECISION_SOURCE.confirmed, U.B]]);
  });

  it("answering again changes the first answer: the brand never holds two of its own about one thing", async () => {
    const before = (await prefs(mine())).filter((p) => p.name === "The length in seconds");
    expect(before).toHaveLength(1);
    // One video is taken out, so the count has changed by the time the customer says no.
    const rows = await listVideos(mine());
    if (!rows.ok) throw new Error(rows.error);
    await setVideoExcluded(mine(), rows.data[0].id, true);
    const no = await decidePattern(mine(), "pacing.durationSec", "reject", new Date("2026-12-03T11:00:00.000Z"));
    if (!no.ok) throw new Error(no.error);
    expect([no.data.id, no.data.kind, no.data.source, no.data.observations, no.data.version]).toEqual([before[0].id, "rejected", DECISION_SOURCE.rejected, 4, 2]);
    expect(no.data.evidence[0].note).toMatch(/in 4 of 4 videos\. That was the count when this was rejected\.$/);
    expect((await prefs(mine())).filter((p) => p.name === "The length in seconds")).toHaveLength(1);
    expect((await view(mine())).patterns.all.find((p) => p.path === "pacing.durationSec")!.answer).toEqual({ preferenceId: before[0].id, standing: "rejected" });
    // And back again.
    const yes = await decidePattern(mine(), "pacing.durationSec", "confirm", NOW);
    expect(yes.ok && [yes.data.id, yes.data.kind, yes.data.version]).toEqual([before[0].id, "explicit", 3]);
    await setVideoExcluded(mine(), rows.data[0].id, false);
    const h = await listHistory(svc, "preferences", before[0].id, mine());
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create", "update", "update"]);
  });

  it("only what the videos agree on can be answered, and only something SOCIA found", async () => {
    // Three more videos with first shots all over the place: no usual first shot.
    const odd = brand(U.B, EMPTY);
    for (const [s, e] of [[30, 1], [30, 7], [30, 20]] as const) await read(odd, s, e);
    expect(await decidePattern(odd, "pacing.openingShotSec", "confirm")).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noUsual });
    expect(await decidePattern(odd, "pacing.openingShotSec", "reject")).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noUsual });
    for (const path of ["typography.font", "pacing.rhythm", "captions.style", "pacing", "x.y", "constructor"]) {
      expect(await decidePattern(mine(), path, "confirm"), path).toEqual({ ok: false, code: "not_found", error: DECISION_NOTES.noPattern });
    }
    expect((await prefs(odd))).toEqual([]);
  });

  it("is a person's decision, made in their own brand: nobody unnamed, and nothing of another brand", async () => {
    expect(await decidePattern(brand(U.B, MINE, ""), "pacing.cutsPerMin", "confirm")).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noPerson });
    // Another owner naming this brand has no videos in it, so no pattern; and nothing is written.
    expect(await decidePattern(brand(U.A, MINE), "pacing.cutsPerMin", "confirm")).toMatchObject({ ok: false, code: "not_found" });
    // The sibling brand's answer is its own: its own value, and mine is untouched.
    const theirs = await decidePattern(brand(U.B, SIBLING), "pacing.durationSec", "confirm", NOW);
    expect(theirs.ok && [theirs.data.workspaceId, theirs.data.value]).toEqual([SIBLING, { pacing: { durationSec: { min: 45, max: 75 } } }]);
    const mineNow = (await prefs(mine())).filter((p) => p.status === "active");
    expect(mineNow.map((p) => [p.workspaceId, p.value])).toEqual([[MINE, { pacing: { durationSec: { min: 15, max: 25 } } }]]);
    expect((await db.query(`select count(*)::int as n from public.editing_preferences where workspace_id = $1 and user_id <> $2`, [MINE, U.B])).rows).toEqual([{ n: 0 }]);
  });
});

describe("a preference of the customer's own", () => {
  it("is added as stated for the whole brand, checked by the style schema, and marked with what the editor does with it", async () => {
    const added = await addPreference(mine(), { category: "captions", name: "TEST captions at the top", value: { captions: { placement: { slot: "top" } } } }, NOW);
    if (!added.ok) throw new Error(added.error);
    expect(added.data).toMatchObject({ kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.added, evidence: [], observations: 0, formats: [], platforms: [], workspaceId: MINE });
    const shown = (await view(mine())).preferences.find((p) => p.id === added.data.id)!;
    expect([shown.standing, shown.support.map((m) => [m.path, m.level])]).toEqual(["stated", [["captions.placement", "set_by_rule"]]]);
    // A value that is not one the schema has, or that speaks to another category, is refused and nothing is kept.
    const count = (await prefs(mine())).length;
    expect((await addPreference(mine(), { category: "captions", name: "TEST wrong", value: { pacing: { rhythm: "fast" } } })).ok).toBe(false);
    expect((await addPreference(mine(), { category: "captions", name: "TEST two", value: { captions: { style: "subtitle" }, pacing: { rhythm: "fast" } } })).ok).toBe(false);
    expect((await addPreference(mine(), { category: "captions", name: "TEST odd", value: { captions: { vibe: "clean" } } as never })).ok).toBe(false);
    expect((await addPreference(brand(U.B, MINE, ""), { category: "captions", name: "TEST nobody", value: { captions: { style: "subtitle" } } }))).toMatchObject({ ok: false, error: DECISION_NOTES.noPerson });
    expect((await prefs(mine())).length).toBe(count);
  });

  it("changed by the customer it is theirs, whatever it was; a rejection stays a rejection; one for a single project is changed there", async () => {
    const observed = await createPreference(mine(), { kind: "observed", confidence: "low", category: "audio", name: "TEST music low", value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 1, isSynthetic: true });
    if (!observed.ok) throw new Error(observed.error);
    const changed = await changePreference(mine(), observed.data.id, { value: { audio: { musicVolume: 0.4 } } }, NOW);
    expect(changed.ok && [changed.data.kind, changed.data.confidence, changed.data.value, changed.data.source, changed.data.confirmedAt, changed.data.name]).toEqual(["explicit", "confirmed", { audio: { musicVolume: 0.4 } }, DECISION_SOURCE.changed, NOW.toISOString(), "TEST music low"]);
    const h = await listHistory(svc, "preferences", observed.data.id, mine());
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create", "override"]);
    const no = await createPreference(mine(), { kind: "rejected", confidence: "confirmed", category: "animation", name: "TEST no glitch", value: { animation: { avoidEffects: ["glitch"] } }, source: "TEST customer", isSynthetic: true });
    if (!no.ok) throw new Error(no.error);
    const renamed = await changePreference(mine(), no.data.id, { name: "TEST no glitch or shake" });
    // It was already the customer's: it keeps where it came from.
    expect(renamed.ok && [renamed.data.kind, renamed.data.name, renamed.data.value, renamed.data.source]).toEqual(["rejected", "TEST no glitch or shake", { animation: { avoidEffects: ["glitch"] } }, "TEST customer"]);
    // The value must still be of the preference's own category, and something must be changed.
    expect((await changePreference(mine(), no.data.id, { value: { pacing: { rhythm: "fast" } } })).ok).toBe(false);
    expect(await changePreference(mine(), no.data.id, {})).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.nothingToChange });
    const project = await createPreference(mine(), { kind: "temporary", confidence: "confirmed", category: "pacing", name: "TEST this cut fast", value: { pacing: { rhythm: "fast" } }, source: "TEST customer", projectId: "11111111-5555-4000-8000-000000000001", isSynthetic: true });
    if (!project.ok) throw new Error(project.error);
    expect(await changePreference(mine(), project.data.id, { name: "TEST x" })).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.oneProject });
  });

  it("reset, it is no longer used or shown; its history stays; and it cannot be reset or changed again", async () => {
    const added = await addPreference(mine(), { category: "transitions", name: "TEST cuts only", value: { transitions: { preferred: ["cut"] } } }, NOW);
    if (!added.ok) throw new Error(added.error);
    const gone = await resetPreference(mine(), added.data.id);
    expect(gone.ok && gone.data.status).toBe("removed");
    expect((await view(mine())).preferences.some((p) => p.id === added.data.id)).toBe(false);
    const h = await listHistory(svc, "preferences", added.data.id, mine());
    expect(h.ok && h.data.length).toBeGreaterThanOrEqual(2);
    expect(await resetPreference(mine(), added.data.id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await changePreference(mine(), added.data.id, { name: "TEST back" })).toMatchObject({ ok: false, code: "not_found" });
    const still = await getPreference(mine(), added.data.id);
    expect(still.ok && [still.data.status, still.data.name]).toEqual(["removed", "TEST cuts only"]);
  });

  it("one brand's decisions never reach another brand's preference, nor the same owner's other brand", async () => {
    const added = await addPreference(mine(), { category: "color", name: "TEST warm", value: { color: { grade: "TEST warm" } } }, NOW);
    if (!added.ok) throw new Error(added.error);
    for (const other of [brand(U.A, W.WA), brand(U.B, SIBLING), brand(U.A, MINE)]) {
      expect(await changePreference(other, added.data.id, { name: "TEST theirs" })).toMatchObject({ ok: false, code: "not_found" });
      expect(await resetPreference(other, added.data.id)).toMatchObject({ ok: false, code: "not_found" });
    }
    const now = await getPreference(mine(), added.data.id);
    expect(now.ok && [now.data.name, now.data.status]).toEqual(["TEST warm", "active"]);
  });
});

describe("confirming the profile", () => {
  it("needs something to confirm, is a person's, and can be taken back without touching a preference", async () => {
    const empty = brand(U.B, "99999999-5555-4000-8000-000000000004");
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST nothing', false)`, [empty.workspace!.id, U.B]);
    await ensureProfile(empty);
    expect(await confirmProfile(empty, NOW)).toMatchObject({ ok: false, code: "invalid", error: NOTHING_TO_CONFIRM });
    await ensureProfile(mine());
    const count = (await prefs(mine())).length;
    const yes = await confirmProfile(mine(), NOW);
    expect(yes.ok && [yes.data.confirmedAt, yes.data.confirmedBy]).toEqual([NOW.toISOString(), U.B]);
    expect((await view(mine())).confirmedAt).toBe(NOW.toISOString());
    const back = await clearConfirmation(mine());
    expect(back.ok && back.data?.confirmedAt).toBeNull();
    expect((await prefs(mine())).length).toBe(count);
  });
});
