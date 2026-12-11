// What the customer decides about their brand's editing style (lib/editingDna/decisions.ts) on the real migrations
// (PGlite), through the real preference store of Phase 2. Every video and preference is synthetic ("TEST").
//   B    a customer with two brands made here (mine, sibling)
//   A    another customer (WA)

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, getPreference, listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { DECISION_NOTES, DECISION_SOURCE, SETTLED, STAGING_NOTES, addPreference, addRange, changePreference, changeRange, decidePattern, resetPreference } from "@/lib/editingDna/decisions";
import { RANGE_NOTES, rangeEffect } from "@/lib/editingDna/ownRange";
import { HELD_UNTIL_CONFIRMED } from "@/lib/editingDna/cutAuthority";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { profileView } from "@/lib/editingDna/profileView";
import { NOTHING_TO_CONFIRM, clearConfirmation, confirmProfile, ensureProfile, getProfile, listSetAside, listVideos, saveVideo, setVideoExcluded } from "@/lib/editingDna/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-03T10:00:00.000Z");
const MINE = "99999999-5555-4000-8000-000000000001", SIBLING = "99999999-5555-4000-8000-000000000002", EMPTY = "99999999-5555-4000-8000-000000000003", LOOKS = "99999999-5555-4000-8000-0000000000f1", RANGES = "99999999-5555-4000-8000-0000000000f2";
const brand = (owner: string, ws: string, viewer: string | undefined = owner): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
const mine = () => brand(U.B, MINE);
let n = 0;
/** A video of the brand's own, read whole: `secs` long with a cut every `every` seconds. */
const read = async (b: BrandCtx, secs: number, every: number, look?: { brightness: number; warmth: number; lufs: number }) => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => Math.round((i + 1) * every * 100) / 100);
  const seen = look ? { look: { frames: secs * 2, brightness: look.brightness, contrast: 0.6, saturation: 0.2, warmth: look.warmth }, loudness: { lufs: look.lufs, peakDb: -1 } } : {};
  const v = await saveVideo(b, {
    origin: "connected", platform: "instagram", sourceRef: `TEST-d${++n}`, fingerprint: `d${String(n).padStart(63, "0")}`, label: `TEST d${n}`, isSynthetic: true,
    availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
    measurements: measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1, ...seen }).measurements,
  });
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const prefs = async (b: BrandCtx) => { const r = await listPreferences(b, { includeInactive: true }); if (!r.ok) throw new Error(r.error); return r.data; };
const view = async (b: BrandCtx) => {
  const [p, v, f, m] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b)];
  if (!p.ok || !v.ok || !f.ok || !m.ok) throw new Error("not loaded");
  return profileView(p.data, v.data, f.data, m.data);
};

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  for (const ws of [MINE, SIBLING, EMPTY, LOOKS, RANGES]) await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST decisions', false)`, [ws, U.B]);
  // Mine: five videos of about 20 seconds, cut every 2 (a usual length and pace), and no usual first shot.
  for (const s of [20, 21, 19, 20, 22]) await read(mine(), s, 2);
  // A brand whose videos had their picture and sound measured too: bright, a little cool, and loud.
  for (const b of [0.7, 0.72, 0.68, 0.7, 0.71]) await read(brand(U.B, LOOKS), 20, 2, { brightness: b, warmth: -0.06, lufs: -11 });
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
    expect(v.patterns.all.find((p) => p.path === "pacing.durationSec")!.answer).toEqual({ preferenceId: done.data.id, standing: "stated", matches: true });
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
    expect((await view(mine())).patterns.all.find((p) => p.path === "pacing.durationSec")!.answer).toEqual({ preferenceId: before[0].id, standing: "rejected", matches: true });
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
    expect(added.data).toMatchObject({ kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.added, evidence: [], observations: 0, formats: [], platforms: [], workspaceId: MINE, confirmedAt: NOW.toISOString() });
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

  it("changed by the customer it is theirs, by a copy that takes its place: what a cut already reads is not touched; a rejection stays a rejection; one for a single project is changed there", async () => {
    const observed = await createPreference(mine(), { kind: "observed", confidence: "low", category: "audio", name: "TEST music low", value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 1, isSynthetic: true });
    if (!observed.ok) throw new Error(observed.error);
    const changed = await changePreference(mine(), observed.data.id, { value: { audio: { musicVolume: 0.4 } } }, NOW);
    expect(changed.ok && [changed.data.id !== observed.data.id, changed.data.kind, changed.data.confidence, changed.data.value, changed.data.source, changed.data.confirmedAt, changed.data.name]).toEqual([true, "explicit", "confirmed", { audio: { musicVolume: 0.4 } }, DECISION_SOURCE.changed, NOW.toISOString(), "TEST music low"]);
    // What SOCIA noticed is as it was: not a field of it moved, and its history holds no change.
    const seen = await getPreference(mine(), observed.data.id);
    expect(seen.ok && [seen.data.kind, seen.data.value, seen.data.source, seen.data.status, seen.data.version]).toEqual(["observed", { audio: { musicVolume: 0.2 } }, "TEST scan", "active", 1]);
    const h = await listHistory(svc, "preferences", observed.data.id, mine());
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create"]);
    // The screen is told which takes the place of which.
    const rows = (await view(mine())).preferences;
    expect(rows.find((x) => x.id === observed.data.id)).toMatchObject({ stage: "leaving", setAside: { reason: "replaced", by: "TEST music low" }, range: null });
    expect(changed.ok && rows.find((x) => x.id === changed.data.id)).toMatchObject({ stage: "held", replaces: "TEST music low", setAside: null });
    const no = await createPreference(mine(), { kind: "rejected", confidence: "confirmed", category: "animation", name: "TEST no glitch", value: { animation: { avoidEffects: ["glitch"] } }, source: "TEST customer", isSynthetic: true });
    if (!no.ok) throw new Error(no.error);
    const LATER = new Date("2026-12-05T09:00:00.000Z");
    const renamed = await changePreference(mine(), no.data.id, { name: "TEST no glitch or shake" }, LATER);
    // It was already the customer's and a cut reads it today: the new name is on a copy, still a rejection, and theirs is untouched.
    expect(renamed.ok && [renamed.data.id !== no.data.id, renamed.data.kind, renamed.data.name, renamed.data.value, renamed.data.source, renamed.data.confirmedAt]).toEqual([true, "rejected", "TEST no glitch or shake", { animation: { avoidEffects: ["glitch"] } }, DECISION_SOURCE.changed, LATER.toISOString()]);
    const kept = await getPreference(mine(), no.data.id);
    expect(kept.ok && [kept.data.name, kept.data.source, kept.data.version]).toEqual(["TEST no glitch", "TEST customer", 1]);
    // Said to do it now, it is changed where it is: it keeps where it came from, and their change is when they last confirmed it.
    const other = await createPreference(mine(), { kind: "rejected", confidence: "confirmed", category: "animation", name: "TEST no shake", value: { animation: { avoidEffects: ["shake"] } }, source: "TEST customer", isSynthetic: true });
    if (!other.ok) throw new Error(other.error);
    const direct = await changePreference(mine(), other.data.id, { name: "TEST no shaking" }, LATER, { applyNow: true });
    expect(direct.ok && [direct.data.id, direct.data.kind, direct.data.name, direct.data.source, direct.data.confirmedAt]).toEqual([other.data.id, "rejected", "TEST no shaking", "TEST customer", LATER.toISOString()]);
    // One that has been replaced is changed through its replacement.
    expect(await changePreference(mine(), no.data.id, { name: "TEST again" }, LATER)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.replaced("TEST no glitch or shake") });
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
    expect(gone.ok && [gone.data.setAside, gone.data.preference.status]).toEqual([false, "removed"]);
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

describe("an answer never touches what the customer wrote themselves, and a brand holds one answer to one question", () => {
  const CLASH = "99999999-5555-4000-8000-000000000005";
  const clash = () => brand(U.B, CLASH);
  const active = async () => (await prefs(clash())).filter((p) => p.status === "active");
  const pattern = async (path: string) => (await view(clash())).patterns.all.find((p) => p.path === path)!;
  const WANT = { pacing: { durationSec: { min: 40, max: 60 } } };
  beforeAll(async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST clash', false)`, [CLASH, U.B]);
    // Five videos of about 20 seconds and two of a minute: a usual length that 5 of 7 agree on.
    for (const secs of [20, 21, 19, 20, 22]) await read(clash(), secs, 2);
    for (const secs of [60, 62]) await read(clash(), secs, 6);
  });

  it("a preference the customer added about the same thing is not the pattern's answer, and rejecting the pattern leaves it exactly as it was", async () => {
    const added = await addPreference(clash(), { category: "pacing", name: "TEST I want 40 to 60 seconds", value: WANT }, NOW);
    if (!added.ok) throw new Error(added.error);
    const length = await pattern("pacing.durationSec");
    // SOCIA found another value, and the customer has said nothing about it.
    expect([length.usual, length.seen, length.of, length.answer]).toEqual([true, 5, 7, null]);
    expect(length.value).not.toEqual(WANT);
    const no = await decidePattern(clash(), "pacing.durationSec", "reject", NOW);
    if (!no.ok) throw new Error(no.error);
    expect(no.data.id).not.toBe(added.data.id);
    expect([no.data.kind, no.data.value, no.data.source]).toEqual(["rejected", length.value, DECISION_SOURCE.rejected]);
    // What was kept as the count is how many videos had the measure, not how many agreed.
    expect([no.data.observations, /in 5 of 7 videos\. That was the count when this was rejected\.$/.test(no.data.evidence[0].note)]).toEqual([7, true]);
    const mine = await getPreference(clash(), added.data.id);
    expect(mine.ok && [mine.data.status, mine.data.kind, mine.data.name, mine.data.value, mine.data.source, mine.data.version]).toEqual(["active", "explicit", "TEST I want 40 to 60 seconds", WANT, DECISION_SOURCE.added, 1]);
    const h = await listHistory(svc, "preferences", added.data.id, clash());
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create"]);
    expect((await pattern("pacing.durationSec")).answer).toEqual({ preferenceId: no.data.id, standing: "rejected", matches: true });
    expect((await active()).length).toBe(2);
  });

  it("confirming the pattern while the customer holds their own stated value for it is refused, naming theirs, and nothing is written", async () => {
    const before = JSON.stringify(await prefs(clash()));
    const yes = await decidePattern(clash(), "pacing.durationSec", "confirm", NOW);
    expect(yes).toEqual({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("TEST I want 40 to 60 seconds"). Remove that one first if you want to answer this instead.' });
    expect(JSON.stringify(await prefs(clash()))).toBe(before);
  });

  it("the customer cannot add a second stated value for one thing, or want what they have rejected; they change the one they have", async () => {
    const before = JSON.stringify(await prefs(clash()));
    const length = await pattern("pacing.durationSec");
    for (const value of [{ pacing: { durationSec: { min: 10, max: 12 } } }, WANT, length.value!, { pacing: { rhythm: "fast" as const, durationSec: { min: 1, max: 2 } } }]) {
      expect(await addPreference(clash(), { category: "pacing", name: "TEST another", value }, NOW), JSON.stringify(value)).toMatchObject({ ok: false, code: "invalid", error: expect.stringMatching(/^You already have a preference of your own about this \("/) });
    }
    expect(JSON.stringify(await prefs(clash()))).toBe(before);
    // Something they have said nothing about is added, once.
    const shots = await addPreference(clash(), { category: "pacing", name: "TEST shots of 2 to 3 seconds", value: { pacing: { avgShotSec: { min: 2, max: 3 } } } }, NOW);
    if (!shots.ok) throw new Error(shots.error);
    expect(await addPreference(clash(), { category: "pacing", name: "TEST shots of 4 to 5", value: { pacing: { avgShotSec: { min: 4, max: 5 } } } }, NOW)).toMatchObject({ ok: false, code: "invalid" });
    // Changing one of theirs onto a thing another of theirs already speaks to is refused the same way; changing its own value is not.
    expect(await changePreference(clash(), shots.data.id, { value: WANT }, NOW)).toMatchObject({ ok: false, code: "invalid", error: expect.stringContaining("TEST I want 40 to 60 seconds") });
    const moved = await changePreference(clash(), shots.data.id, { value: { pacing: { avgShotSec: { min: 3, max: 4 } } } }, NOW);
    expect(moved.ok && [moved.data.value, moved.data.source]).toEqual([{ pacing: { avgShotSec: { min: 3, max: 4 } } }, DECISION_SOURCE.added]);
  });

  it("an answer whose value the customer then sets by hand becomes a preference they wrote: no longer the pattern's answer, and a later answer does not replace it", async () => {
    const yes = await decidePattern(clash(), "pacing.cutsPerMin", "confirm", NOW);
    if (!yes.ok) throw new Error(yes.error);
    expect((await pattern("pacing.cutsPerMin")).answer).toEqual({ preferenceId: yes.data.id, standing: "stated", matches: true });
    const OWN = { pacing: { cutsPerMin: { min: 50, max: 60 } } };
    const byHand = await changePreference(clash(), yes.data.id, { value: OWN }, NOW);
    expect(byHand.ok && [byHand.data.id, byHand.data.kind, byHand.data.value, byHand.data.source]).toEqual([yes.data.id, "explicit", OWN, DECISION_SOURCE.changed]);
    expect((await pattern("pacing.cutsPerMin")).answer).toBeNull();
    // Saying no to what SOCIA found is a new answer beside it; saying yes would be a second stated value, and is refused.
    expect(await decidePattern(clash(), "pacing.cutsPerMin", "confirm", NOW)).toMatchObject({ ok: false, code: "invalid" });
    const no = await decidePattern(clash(), "pacing.cutsPerMin", "reject", NOW);
    expect(no.ok && no.data.id).not.toBe(yes.data.id);
    const kept = await getPreference(clash(), yes.data.id);
    expect(kept.ok && [kept.data.status, kept.data.value, kept.data.source]).toEqual(["active", OWN, DECISION_SOURCE.changed]);
    // A new name alone does not change where an answer came from.
    const renamed = await changePreference(clash(), no.ok ? no.data.id : "", { name: "TEST not that many cuts" }, NOW);
    expect(renamed.ok && [renamed.data.source, renamed.data.kind]).toEqual([DECISION_SOURCE.rejected, "rejected"]);
    expect((await pattern("pacing.cutsPerMin")).answer).toMatchObject({ standing: "rejected", matches: true });
  });

  it("two answers to one pattern at the same moment end as one, and until then the profile shows the one a cut obeys", async () => {
    const path = "pacing.openingShotSec";
    const at = async () => (await active()).filter((p) => Object.keys(p.value.pacing ?? {}).join() === "openingShotSec");
    const p0 = await pattern(path);
    expect([p0.usual, p0.answer]).toEqual([true, null]);
    await Promise.all([decidePattern(clash(), path, "confirm", NOW), decidePattern(clash(), path, "reject", NOW)]);
    expect((await at()).length).toBe(1);
    const one = (await at())[0];
    expect((await pattern(path)).answer).toEqual({ preferenceId: one.id, standing: one.kind === "rejected" ? "rejected" : "stated", matches: true });
    // Two rows that got past (written here directly, as two servers could): the profile shows the rejection, and the next answer leaves one.
    const twin = await createPreference(clash(), { kind: one.kind === "rejected" ? "explicit" : "rejected", confidence: "confirmed", category: "pacing", name: "TEST twin", value: one.value, source: one.kind === "rejected" ? DECISION_SOURCE.confirmed : DECISION_SOURCE.rejected, isSynthetic: true });
    if (!twin.ok) throw new Error(twin.error);
    expect((await at()).length).toBe(2);
    const rejected = [one, twin.data].find((p) => p.kind === "rejected")!;
    expect((await pattern(path)).answer).toEqual({ preferenceId: rejected.id, standing: "rejected", matches: true });
    const settled = await decidePattern(clash(), path, "confirm", new Date("2026-12-04T00:00:00.000Z"));
    if (!settled.ok) throw new Error(settled.error);
    const left = await at();
    // The answer is written to the row changed last (the twin, made after the first), and that is the one kept.
    expect(settled.data.id).toBe(twin.data.id);
    expect(left.map((p) => [p.id, p.kind])).toEqual([[twin.data.id, "explicit"]]);
    expect((await pattern(path)).answer).toEqual({ preferenceId: settled.data.id, standing: "stated", matches: true });
    const gone = [one, twin.data].find((p) => p.id !== settled.data.id)!;
    const h = await listHistory(svc, "preferences", gone.id, clash());
    expect(h.ok && h.data[h.data.length - 1].reason).toBe(SETTLED);
  });

  it("when the brand's videos change, an old answer is shown as given about another value, and answering again moves that same answer", async () => {
    const first = await decidePattern(clash(), "pacing.avgShotSec", "reject", NOW);
    if (!first.ok) throw new Error(first.error);
    expect((await pattern("pacing.avgShotSec")).answer).toEqual({ preferenceId: first.data.id, standing: "rejected", matches: true });
    // Fourteen more videos cut twice as fast: what the videos usually do is now something else.
    for (let i = 0; i < 14; i++) await read(clash(), 20, 1);
    const now = await pattern("pacing.avgShotSec");
    expect(now.usual).toBe(true);
    expect(now.value).not.toEqual(first.data.value);
    expect(now.answer).toEqual({ preferenceId: first.data.id, standing: "rejected", matches: false });
    const again = await decidePattern(clash(), "pacing.avgShotSec", "reject", NOW);
    expect(again.ok && [again.data.id, again.data.value]).toEqual([first.data.id, now.value]);
    expect((await pattern("pacing.avgShotSec")).answer).toEqual({ preferenceId: first.data.id, standing: "rejected", matches: true });
  });

  it("changing or resetting is a person's too: a caller that names no one is refused and nothing changes", async () => {
    const target = (await active())[0];
    const nobody = brand(U.B, CLASH, "");
    expect(await changePreference(nobody, target.id, { name: "TEST nobody" })).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noPerson });
    expect(await resetPreference(nobody, target.id)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noPerson });
    const still = await getPreference(clash(), target.id);
    expect(still.ok && [still.data.status, still.data.name, still.data.version]).toEqual(["active", target.name, target.version]);
    // A reset says where it was made.
    const gone = await resetPreference(clash(), target.id);
    expect(gone.ok && [gone.data.setAside, gone.data.preference.status]).toEqual([false, "removed"]);
    const h = await listHistory(svc, "preferences", target.id, clash());
    expect(h.ok && h.data[h.data.length - 1].reason).toBe("Reset in My Editing Style");
  });

  it("a new name alone does not make something SOCIA noticed the customer's: setting its value does", async () => {
    const seen = await createPreference(clash(), { kind: "observed", confidence: "low", category: "audio", name: "TEST music low", value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 3, isSynthetic: true });
    if (!seen.ok) throw new Error(seen.error);
    expect(await changePreference(clash(), seen.data.id, { name: "TEST quiet music" }, NOW)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.sociaName });
    // Nor is it changed where it is, even when asked to do it now: a cut would then lose what SOCIA noticed before anything of the customer's replaced it.
    expect(await changePreference(clash(), seen.data.id, { value: { audio: { musicVolume: 0.3 } } }, NOW, { applyNow: true })).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.notInPlace });
    const set = await changePreference(clash(), seen.data.id, { value: { audio: { musicVolume: 0.3 } } }, NOW);
    expect(set.ok && [set.data.id !== seen.data.id, set.data.kind, set.data.confidence, set.data.source]).toEqual([true, "explicit", "confirmed", DECISION_SOURCE.changed]);
    const still = await getPreference(clash(), seen.data.id);
    expect(still.ok && [still.data.name, still.data.kind, still.data.confidence, still.data.source, still.data.value, still.data.version]).toEqual(["TEST music low", "observed", "low", "TEST scan", { audio: { musicVolume: 0.2 } }, 1]);
  });
});

describe("what a cut would quietly not use is refused, by the resolver's own test", () => {
  const CONT = "99999999-5555-4000-8000-000000000006";
  const cont = () => brand(U.B, CONT);
  const all = async () => JSON.stringify((await prefs(cont())).map((p) => [p.id, p.status, p.kind, p.value, p.version]));
  const opening = async () => (await view(cont())).patterns.all.find((p) => p.path === "pacing.opening")!;
  const YOURS = /^You already have a preference of your own about this \("/;
  beforeAll(async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST contains', false)`, [CONT, U.B]);
    for (const secs of [20, 21, 19, 20, 22]) await read(cont(), secs, 2);
  });

  it("a stated value that has what SOCIA found cannot sit beside a rejection of it: rejecting is refused while the customer holds it, and so is stating it after rejecting", async () => {
    const found = await opening();
    expect(found.usual).toBe(true);
    const range = (found.value as { pacing: { opening: object } }).pacing.opening;
    const FAST = { pacing: { opening: { ...range, rhythm: "fast" as const } } };
    const mine = await addPreference(cont(), { category: "pacing", name: "TEST my fast opening", value: FAST }, NOW);
    if (!mine.ok) throw new Error(mine.error);
    const before = await all();
    // The resolver would strike "TEST my fast opening" on every cut: the rejection is refused and names it.
    expect(await decidePattern(cont(), "pacing.opening", "reject", NOW)).toEqual({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("TEST my fast opening"). Change or remove that one first.' });
    expect(await all()).toBe(before);
    // The other way round: the pattern is rejected first, then the customer tries to state a value that has it.
    expect((await resetPreference(cont(), mine.data.id)).ok).toBe(true);
    const no = await decidePattern(cont(), "pacing.opening", "reject", NOW);
    if (!no.ok) throw new Error(no.error);
    const held = await all();
    expect(await addPreference(cont(), { category: "pacing", name: "TEST my fast opening again", value: FAST }, NOW)).toMatchObject({ ok: false, code: "invalid", error: expect.stringMatching(YOURS) });
    expect(await all()).toBe(held);
    // A stated value that does not have what was rejected is theirs to add.
    const calm = await addPreference(cont(), { category: "pacing", name: "TEST a calm opening", value: { pacing: { opening: { rhythm: "slow" } } } }, NOW);
    if (!calm.ok) throw new Error(calm.error);
    // Changing the rejection onto something that stated value has is refused; onto something it does not have is not.
    const kept = await all();
    expect(await changePreference(cont(), no.data.id, { value: { pacing: { opening: { rhythm: "slow" } } } }, NOW)).toMatchObject({ ok: false, code: "invalid", error: expect.stringContaining("TEST a calm opening") });
    expect(await all()).toBe(kept);
    const moved = await changePreference(cont(), no.data.id, { value: { pacing: { opening: { rhythm: "fast" } } } }, NOW);
    expect(moved.ok && [moved.data.kind, moved.data.value, moved.data.source]).toEqual(["rejected", { pacing: { opening: { rhythm: "fast" } } }, DECISION_SOURCE.changed]);
  });

  it("the customer's own value for one kind of video counts too: a rejection for the whole brand would strike it there", async () => {
    const length = (await view(cont())).patterns.all.find((p) => p.path === "pacing.durationSec")!;
    const scoped = await createPreference(cont(), { kind: "explicit", confidence: "confirmed", category: "pacing", name: "TEST talking videos run that long", value: length.value!, formats: ["talking_head"], source: "TEST customer instruction", isSynthetic: true });
    if (!scoped.ok) throw new Error(scoped.error);
    const before = await all();
    expect(await decidePattern(cont(), "pacing.durationSec", "reject", NOW)).toMatchObject({ ok: false, code: "invalid", error: expect.stringContaining("TEST talking videos run that long") });
    expect(await all()).toBe(before);
    // Confirming it for the whole brand beside their value for one kind is not a contradiction: the kind's own value comes first there.
    const yes = await decidePattern(cont(), "pacing.durationSec", "confirm", NOW);
    expect(yes.ok && [yes.data.kind, yes.data.formats]).toEqual(["explicit", []]);
    const still = await getPreference(cont(), scoped.data.id);
    expect(still.ok && [still.data.status, still.data.version]).toEqual(["active", 1]);
    // And their value for that kind can be changed beside the brand's: it is checked as what it is for, not as a second value for the whole brand.
    const LONGER = { pacing: { durationSec: { min: 30, max: 40 } } };
    const changed = await changePreference(cont(), scoped.data.id, { value: LONGER }, NOW);
    // A cut reads theirs today, so the new value is on a copy for the same kind of video, and theirs is as it was.
    expect(changed.ok && [changed.data.id !== scoped.data.id, changed.data.value, changed.data.formats, changed.data.source]).toEqual([true, LONGER, ["talking_head"], DECISION_SOURCE.changed]);
    const theirs = await getPreference(cont(), scoped.data.id);
    expect(theirs.ok && [theirs.data.value, theirs.data.version]).toEqual([length.value, 1]);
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

describe("a range the customer sets or changes by hand", () => {
  const ranges = () => brand(U.B, RANGES);
  const made = async (r: Awaited<ReturnType<typeof addRange>>) => { if (!r.ok) throw new Error(r.error); return r.data; };
  /** Every preference of the brand as stored, in one fixed order (two written in the same millisecond can be listed either way round). */
  const stored = async (except?: string) => JSON.stringify((await prefs(ranges())).filter((p) => p.id !== except).sort((a, b) => (a.id < b.id ? -1 : 1)));

  it("adding one makes it their stated preference, built from what it is about and the two numbers, and held until the profile is confirmed", async () => {
    // Five videos of about 20 seconds, cut every 2, so the brand has findings to answer beside what is added by hand.
    for (const s of [20, 21, 19, 20, 22]) await read(ranges(), s, 2);
    const p = await made(await addRange(ranges(), { path: "pacing.avgShotSec", min: 1.4, max: 2.604 }, NOW));
    expect(p).toMatchObject({
      category: "pacing", name: "Average shot length", value: { pacing: { avgShotSec: { min: 1.4, max: 2.6 } } }, kind: "explicit", confidence: "confirmed", status: "active",
      source: DECISION_SOURCE.added, formats: [], platforms: [], projectId: null, workspaceId: RANGES, observations: 0, evidence: [], confirmedAt: NOW.toISOString(),
    });
    // Made on the page, so a cut does not read it until the profile is confirmed.
    expect(HELD_UNTIL_CONFIRMED.sources).toContain(p.source);
    const shown = (await view(ranges())).preferences.find((x) => x.id === p.id)!;
    expect([shown.standing, shown.madeHere, shown.range]).toEqual(["stated", true, { path: "pacing.avgShotSec", min: 1.4, max: 2.6 }]);
    // Nobody is named, nothing is written.
    const count = (await prefs(ranges())).length;
    expect(await addRange({ ...ranges(), viewerId: undefined }, { path: "pacing.cutsPerMin", min: 20, max: 30 })).toMatchObject({ ok: false, code: "invalid", error: DECISION_NOTES.noPerson });
    // What is wrong with the numbers is said, and nothing is written.
    for (const [input, error] of [
      [{ path: "pacing.cutsPerMin", min: 30, max: 20 }, RANGE_NOTES.order], [{ path: "pacing.cutsPerMin", min: 20, max: 601 }, "Cuts a minute can be from 0 to 600 cuts a minute."],
      [{ path: "pacing.cutsPerMin", min: "20", max: 30 }, RANGE_NOTES.numbers], [{ path: "pacing.rhythm", min: 1, max: 2 }, RANGE_NOTES.unknown], [{ path: "captions.style", min: 1, max: 2 }, RANGE_NOTES.unknown],
    ] as const) expect(await addRange(ranges(), input, NOW)).toEqual({ ok: false, code: "invalid", error });
    expect((await prefs(ranges())).length).toBe(count);
    // Another brand of the same customer has none of it.
    expect((await prefs(brand(U.B, SIBLING))).some((x) => x.name === "Average shot length")).toBe(false);
  });

  it("a second one about the same thing is refused, and the sentence says what will work: change the numbers of theirs", async () => {
    const again = await addRange(ranges(), { path: "pacing.avgShotSec", min: 3, max: 4 }, NOW);
    expect(again).toEqual({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("Average shot length"). Change that one\'s numbers instead.' });
    // An answer first, then a range by hand about the same thing: the answer's numbers can be changed on the page too.
    const yes = await made(await decidePattern(ranges(), "pacing.durationSec", "confirm", NOW));
    expect(await addRange(ranges(), { path: "pacing.durationSec", min: 30, max: 40 }, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.changeYoursInstead(yes.name) });
    // Theirs from somewhere else can have its numbers changed here too (by a copy that takes its place), so the sentence sends them there.
    const elsewhere = await createPreference(ranges(), { kind: "explicit", confidence: "confirmed", category: "pacing", name: "TEST middle third, said in the editor", value: { pacing: { middle: { cutsPerMin: { min: 10, max: 20 } } } }, source: "TEST customer instruction", isSynthetic: true });
    if (!elsewhere.ok) throw new Error(elsewhere.error);
    expect(await addRange(ranges(), { path: "pacing.middle", min: 12, max: 22 }, NOW)).toEqual({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("TEST middle third, said in the editor"). Change that one\'s numbers instead.' });
    await resetPreference(ranges(), elsewhere.data.id, { applyNow: true });
    // Theirs is a "no" to that very range: changing its numbers would leave a "no", never the range they asked to add. So: remove.
    const said = await made(await decidePattern(ranges(), "pacing.opening", "reject", NOW));
    const held = (said.value as { pacing: { opening: { cutsPerMin: { min: number; max: number } } } }).pacing.opening.cutsPerMin;
    expect(await addRange(ranges(), { path: "pacing.opening", min: held.min, max: held.max }, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.removeYoursFirst(said.name) });
    // Another range about the same thing is not what they said no to, and is added beside it.
    const beside = await made(await addRange(ranges(), { path: "pacing.opening", min: held.max + 5, max: held.max + 15 }, NOW));
    await resetPreference(ranges(), beside.id);
    await resetPreference(ranges(), said.id);
  });

  it("a finding about a thing they set by hand cannot be said yes to: the refusal names the one thing that clears it, and the screen is told not to offer it", async () => {
    // Changing theirs would never help: two stated values for one thing are refused whatever their numbers. So nothing says "change".
    const no = await decidePattern(ranges(), "pacing.avgShotSec", "confirm", NOW);
    expect(no).toEqual({ ok: false, code: "invalid", error: 'You already have a preference of your own about this ("Average shot length"). Remove that one first if you want to answer this instead.' });
    const found = (path: string, v: Awaited<ReturnType<typeof view>>) => v.patterns.all.find((x) => x.path === path)!;
    const v = await view(ranges());
    // Theirs is 1.4 to 2.6 and the finding is 1.5 to 2.5: saying yes is refused; saying no to the finding's own range is not.
    expect(found("pacing.avgShotSec", v)).toMatchObject({ usual: true, range: { min: 1.5, max: 2.5 }, answer: null, own: { name: "Average shot length", blocksYes: true, blocksNo: false } });
    // An answered finding is not in its own way, and a finding nothing of theirs speaks to has nothing in the way.
    expect([found("pacing.durationSec", v).own, found("pacing.cutsPerMin", v).own]).toEqual([null, null]);
    // What the view says is what the rule does, for both answers.
    for (const p of v.patterns.all.filter((x) => x.usual && !x.answer)) {
      const before = await stored();
      if (p.own?.blocksYes) { expect((await decidePattern(ranges(), p.path, "confirm", NOW)).ok, p.path).toBe(false); expect(await stored(), p.path).toBe(before); }
      if (p.own?.blocksNo) { expect((await decidePattern(ranges(), p.path, "reject", NOW)).ok, p.path).toBe(false); expect(await stored(), p.path).toBe(before); }
    }
    // Once theirs is removed the finding can be answered again.
    const theirs = (await prefs(ranges())).find((x) => x.name === "Average shot length" && x.status === "active")!;
    await resetPreference(ranges(), theirs.id);
    expect(found("pacing.avgShotSec", await view(ranges())).own).toBeNull();
    const back = await made(await addRange(ranges(), { path: "pacing.avgShotSec", min: 1.4, max: 2.6 }, NOW));
    expect(back.name).toBe("Average shot length");
  });

  it("changing the numbers of an answer makes it a preference written by hand, with the same name and place and the change in the history", async () => {
    const before = (await prefs(ranges())).find((p) => p.source === DECISION_SOURCE.confirmed)!;
    expect(before.value).toEqual({ pacing: { durationSec: { min: 15, max: 25 } } });
    const later = new Date(NOW.getTime() + 60_000);
    const p = await made(await changeRange(ranges(), before.id, { min: 18, max: 30.004 }, later));
    expect(p).toMatchObject({ id: before.id, name: before.name, category: "pacing", value: { pacing: { durationSec: { min: 18, max: 30 } } }, kind: "explicit", source: DECISION_SOURCE.changed, confirmedAt: later.toISOString(), version: before.version + 1 });
    // It is no longer an answer to the finding: the finding shows as unanswered, and saying yes to it now is refused for theirs.
    const v = await view(ranges());
    expect(v.patterns.all.find((x) => x.path === "pacing.durationSec")!.answer).toBeNull();
    expect(v.preferences.find((x) => x.id === before.id)!.range).toEqual({ path: "pacing.durationSec", min: 18, max: 30 });
    expect(await decidePattern(ranges(), "pacing.durationSec", "confirm", NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.yoursBlocksYes(before.name) });
    expect(v.patterns.all.find((x) => x.path === "pacing.durationSec")!.own).toMatchObject({ id: before.id, name: before.name, blocksYes: true, blocksNo: false, standing: "stated", outside: false });
    // Under such a finding nothing is said about what saying yes would do: the sentence about the editor is about a range for this thing.
    // The video's length is the one measure the editor holds a cut to (lib/editingKnowledge/lengthAim.ts): its sentence says it is used.
    expect(v.patterns.all.find((x) => x.path === "pacing.durationSec")!.effect).toMatch(/^A range for this is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it\. /);
    expect(v.patterns.all.find((x) => x.path === "pacing.durationSec")!.effect).toBe(rangeEffect("pacing.durationSec", "blocked"));
    expect(v.patterns.all.filter((x) => !x.own?.blocksYes && !(x.answer?.matches && x.answer.standing === "stated")).every((x) => x.effect.startsWith("If you say this is your style, it "))).toBe(true);
    const h = await listHistory(svc, "preferences", before.id, ranges());
    expect(h.ok && h.data.at(-1)).toMatchObject({ change: "update", reason: DECISION_SOURCE.changed, changedBy: U.B });
    // The same numbers again are not a change; numbers the schema has no room for are refused with its limits.
    expect(await changeRange(ranges(), before.id, { min: 18, max: 30 }, later)).toEqual({ ok: false, code: "invalid", error: RANGE_NOTES.unchanged });
    expect(await changeRange(ranges(), before.id, { min: 18, max: 4000 }, later)).toEqual({ ok: false, code: "invalid", error: "Video length can be from 0 to 3600 seconds." });
    expect(await changeRange(ranges(), before.id, { min: 18 }, later)).toEqual({ ok: false, code: "invalid", error: RANGE_NOTES.numbers });
    const still = await getPreference(ranges(), before.id);
    expect(still.ok && [still.data.value, still.data.version]).toEqual([{ pacing: { durationSec: { min: 18, max: 30 } } }, before.version + 1]);
  });

  it("a rejection stays a rejection when its numbers change", async () => {
    const no = await made(await decidePattern(ranges(), "pacing.cutsPerMin", "reject", NOW));
    const held = (no.value as { pacing: { cutsPerMin: { min: number; max: number } } }).pacing.cutsPerMin;
    const p = await made(await changeRange(ranges(), no.id, { min: held.min, max: held.max + 10 }, NOW));
    expect([p.kind, p.source, p.value]).toEqual(["rejected", DECISION_SOURCE.changed, { pacing: { cutsPerMin: { min: held.min, max: held.max + 10 } } }]);
    expect((await view(ranges())).preferences.find((x) => x.id === no.id)).toMatchObject({ standing: "rejected", range: { path: "pacing.cutsPerMin", min: held.min, max: held.max + 10 } });
  });

  it("only one range is changed this way: not a value of another shape, not one project's, not another brand's, not one that was removed", async () => {
    const words = await addPreference(ranges(), { category: "pacing", name: "TEST fast", value: { pacing: { rhythm: "fast" } } }, NOW);
    const two = await addPreference(ranges(), { category: "pacing", name: "TEST two things", value: { pacing: { opening: { cutsPerMin: { min: 30, max: 40 }, avgShotSec: { min: 1, max: 2 } } } } }, NOW);
    const project = await createPreference(ranges(), { kind: "temporary", confidence: "confirmed", category: "pacing", name: "TEST this project", value: { pacing: { middle: { cutsPerMin: { min: 10, max: 20 } } } }, source: "TEST instruction", projectId: "99999999-5555-4000-8000-00000000aaaa", isSynthetic: true });
    if (!words.ok || !two.ok || !project.ok) throw new Error("not made");
    const all = await stored(words.data.id);
    expect(await changeRange(ranges(), words.data.id, { min: 2, max: 3 }, NOW)).toEqual({ ok: false, code: "invalid", error: RANGE_NOTES.notRange });
    expect(await changeRange(ranges(), two.data.id, { min: 2, max: 3 }, NOW)).toEqual({ ok: false, code: "invalid", error: RANGE_NOTES.notRange });
    expect(await changeRange(ranges(), project.data.id, { min: 2, max: 3 }, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.oneProject });
    expect(await changeRange({ ...ranges(), viewerId: undefined }, words.data.id, { min: 2, max: 3 })).toMatchObject({ ok: false, error: DECISION_NOTES.noPerson });
    // One of this brand's ranges, asked for from the customer's other brand and from another customer, is not found.
    const mineHere = (await prefs(ranges())).find((p) => p.source === DECISION_SOURCE.added)!;
    expect(await changeRange(brand(U.B, SIBLING), mineHere.id, { min: 2, max: 3 }, NOW)).toMatchObject({ ok: false, code: "not_found" });
    expect(await changeRange(brand(U.A, W.WA), mineHere.id, { min: 2, max: 3 }, NOW)).toMatchObject({ ok: false, code: "not_found" });
    // One that was removed is not part of the brand any more.
    await resetPreference(ranges(), words.data.id);
    expect(await changeRange(ranges(), words.data.id, { min: 2, max: 3 }, NOW)).toMatchObject({ ok: false, code: "not_found" });
    expect(await stored(words.data.id)).toBe(all);
    // The view offers a change of numbers for exactly the preferences that hold one range, and for no other.
    const v = await view(ranges());
    expect(v.preferences.filter((p) => p.range).map((p) => p.source).sort()).toEqual([DECISION_SOURCE.added, DECISION_SOURCE.changed, DECISION_SOURCE.changed].sort());
    expect(v.preferences.find((p) => p.id === two.data.id)!.range).toBeNull();
  });
});

describe("what SOCIA found in the picture and the sound is answered like anything else it found", () => {
  const looks = () => brand(U.B, LOOKS);

  it("confirming makes it the customer's preference under colour or sound, as a measured range and nothing more", async () => {
    const v = await view(looks());
    expect(v.patterns.all.filter((p) => !p.path.startsWith("pacing.")).map((p) => [p.path, p.usual, p.says])).toEqual([
      ["color.pictureBrightness", true, "The picture's brightness is 60 to 80, where 0 is black and 100 is white, in 5 of 5 videos."],
      ["color.pictureContrast", true, "The picture's contrast is 50 to 70, where 0 is flat and 100 is the widest there is, in 5 of 5 videos."],
      ["color.pictureSaturation", true, "The strength of colour in the picture is 15 to 25, where 0 is grey and a pure red is about 72, in 5 of 5 videos."],
      ["color.pictureWarmth", true, "The picture's colour balance is -9 to -3, where below 0 is cooler (towards blue) and above 0 is warmer (towards red and orange), in 5 of 5 videos."],
      ["audio.loudnessLufs", true, "The sound's loudness is -13 to -9 LUFS, the standard measure of loudness (nearer 0 is louder), in 5 of 5 videos."],
    ]);
    // What the editor does with each today: no setting aims at a measured value, and the view says so.
    for (const p of v.patterns.all.filter((x) => !x.path.startsWith("pacing."))) expect([p.path, p.support.level]).toEqual([p.path, "not_recorded"]);

    const bright = await decidePattern(looks(), "color.pictureBrightness", "confirm", NOW);
    if (!bright.ok) throw new Error(bright.error);
    expect(bright.data).toMatchObject({ category: "color", kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.confirmed, value: { color: { pictureBrightness: { min: 60, max: 80 } } }, observations: 5, workspaceId: LOOKS });
    const cool = await decidePattern(looks(), "color.pictureWarmth", "confirm", NOW);
    expect(cool.ok && cool.data.value).toEqual({ color: { pictureWarmth: { min: -9, max: -3 } } });
    const loud = await decidePattern(looks(), "audio.loudnessLufs", "reject", NOW);
    if (!loud.ok) throw new Error(loud.error);
    expect(loud.data).toMatchObject({ category: "audio", kind: "rejected", value: { audio: { loudnessLufs: { min: -13, max: -9 } } } });

    const after = await view(looks());
    const answer = (path: string) => { const p = after.patterns.all.find((x) => x.path === path)!; return p.answer && [p.answer.standing, p.answer.matches]; };
    expect([answer("color.pictureBrightness"), answer("color.pictureWarmth"), answer("audio.loudnessLufs"), answer("color.pictureContrast")]).toEqual([["stated", true], ["stated", true], ["rejected", true], null]);
    // Each is a preference of this brand only, and shows what it holds on its own scale.
    expect((await prefs(looks())).map((p) => p.category).sort()).toEqual(["audio", "color", "color"]);
    expect((await prefs(mine())).some((p) => /pictureBrightness|pictureWarmth|loudnessLufs/.test(JSON.stringify(p.value)))).toBe(false);
  });

  it("a brand that also holds a colour preference in other words is told so under the finding, and both are kept: SOCIA does not compare them", async () => {
    const grade = await addPreference(looks(), { category: "color", name: "TEST bright, punchy colour", value: { color: { grade: "TEST bright, punchy colour" } } }, NOW);
    if (!grade.ok) throw new Error(grade.error);
    const v = await view(looks());
    const beside = (path: string, of = v) => of.patterns.all.find((p) => p.path === path)!.beside;
    expect([beside("color.pictureContrast"), beside("color.pictureSaturation"), beside("audio.loudnessLufs"), beside("pacing.durationSec")]).toEqual([["TEST bright, punchy colour"], ["TEST bright, punchy colour"], [], []]);
    // Another brand's preference is never named here.
    expect((await view(mine())).patterns.all.every((p) => p.beside.length === 0)).toBe(true);
    // Saying yes is not refused, and neither preference is changed by the other.
    const yes = await decidePattern(looks(), "color.pictureSaturation", "confirm", NOW);
    expect(yes.ok && yes.data.value).toEqual({ color: { pictureSaturation: { min: 15, max: 25 } } });
    const kept = await getPreference(looks(), grade.data.id);
    expect(kept.ok && [kept.data.status, kept.data.version, kept.data.value]).toEqual(["active", 1, { color: { grade: "TEST bright, punchy colour" } }]);
    expect(beside("color.pictureSaturation", await view(looks()))).toEqual(["TEST bright, punchy colour"]);
    // The form that adds a range by hand is told the same, for each measured thing, before anything is added; and a range on its row afterwards.
    const after = await view(looks());
    expect(after.beside).toEqual({ "color.pictureBrightness": ["TEST bright, punchy colour"], "color.pictureContrast": ["TEST bright, punchy colour"], "color.pictureSaturation": ["TEST bright, punchy colour"], "color.pictureWarmth": ["TEST bright, punchy colour"] });
    // Another brand of the same customer is told nothing about this brand's preference.
    expect(JSON.stringify((await view(mine())).beside)).not.toContain("TEST bright, punchy colour");
    const mineNow = after.preferences.find((p) => p.source === DECISION_SOURCE.confirmed && JSON.stringify(p.value).includes("pictureSaturation"))!;
    expect([mineNow.beside, mineNow.effect]).toEqual([["TEST bright, punchy colour"], "It is guidance for the editing model when SOCIA makes a new cut. Nothing in SOCIA's editor can aim at a number for it, and no cut is checked against it."]);
    // The worded preference itself is not a range: it has no such line, and nothing beside it.
    expect(after.preferences.find((p) => p.id === grade.data.id)).toMatchObject({ effect: null, beside: [] });
    // Every finding carries what the editor does with it.
    // ...as an "if" while it is not the customer's style, and as a fact once they have said it is.
    for (const p of after.patterns.all) {
      const theirs = p.answer?.matches && p.answer.standing === "stated";
      // The one exception, by name: a confirmed length is held on a cut (lib/editingKnowledge/lengthAim.ts).
      if (p.path === "pacing.durationSec") {
        expect(p.effect, p.path).toMatch(theirs ? /^It is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it\. / : /^If you say this is your style, it is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style, and on a post SOCIA suggests the editor also trims the cut toward it\. /);
        expect(p.effect, p.path).toBe(rangeEffect(p.path, theirs ? "answered" : "finding"));
        continue;
      }
      expect(p.effect, p.path).toMatch(/no cut is checked against it\./);
      expect(p.effect, p.path).toMatch(theirs ? /^It is guidance for the editing model when SOCIA makes a new cut under your confirmed editing style\./ : /^If you say this is your style, it is guidance/);
    }
    expect(after.patterns.all.map((p) => p.path)).toContain("pacing.durationSec");
    expect(after.patterns.all.filter((p) => p.answer?.matches && p.answer.standing === "stated").map((p) => p.path)).toContain("color.pictureSaturation");
    expect(after.patterns.all.some((p) => !p.answer)).toBe(true);
  });

  it("a brand whose videos have no measured picture or sound has nothing found about them, and the page says so once for each", async () => {
    const v = await view(mine());
    expect(v.patterns.all.some((p) => !p.path.startsWith("pacing."))).toBe(false);
    expect(v.patterns.notes.filter((n) => n.startsWith("No video has") && /picture|colour|loudness/.test(n))).toEqual([
      "No video has a measured value for the picture (its brightness, contrast and colour), so no pattern is stated for it.",
      "No video has a measured value for the sound's loudness in LUFS (nearer 0 is louder), so no pattern is stated for it.",
    ]);
    expect(await decidePattern(mine(), "color.pictureBrightness", "confirm", NOW)).toEqual({ ok: false, code: "not_found", error: DECISION_NOTES.noPattern });
  });
});
