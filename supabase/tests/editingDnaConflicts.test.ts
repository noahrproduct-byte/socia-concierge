// The three-way choice where what SOCIA found conflicts with a preference of the customer's own
// (lib/editingDna/decisions.ts keepMine, adoptDiscovered, customizeOver; part 13b) on the real migrations (PGlite),
// with the real preference store and the real retrieval a cut uses. Every video and preference is synthetic ("TEST").
//
// Noah, 2026-12-05: "When SOCIA discovers a preference that conflicts with an existing customer preference, allow
// the customer to resolve the conflict directly. Show the existing preference and the discovered preference.
// Provide three options: Keep my preference. Use discovered style. Customize. The customer should not need to
// manually delete an existing preference before accepting a new one. Require explicit approval before replacing a
// customer-confirmed preference. Preserve preference history and use the existing resolver."

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { createPreference, getPreference, listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { CONFLICT_NOTES, DECISION_NOTES, DECISION_SOURCE, REPLACED_BY_FOUND, REPLACED_BY_OWN, addRange, changeRange, customizeOver, decidePattern, keepMine, resetPreference, adoptDiscovered } from "@/lib/editingDna/decisions";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { profileView } from "@/lib/editingDna/profileView";
import { DECISION_BUSY, SET_ASIDE_GONE, clearConfirmation, confirmProfile, ensureProfile, getProfile, listKept, listSetAside, listVideos, recordKept, releaseDecisionLock, saveVideo, setVideoExcluded, takeDecisionLock } from "@/lib/editingDna/store";
import { awaitsAnswer, inConflict } from "@/lib/editingDna/words";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-05T18:00:00.000Z");
const O = U.B;
const W = { KEEP: "dddddddd-1111-4000-8000-0000000000a1", USE: "dddddddd-1111-4000-8000-0000000000a2", OWN: "dddddddd-1111-4000-8000-0000000000a3", ELSE: "dddddddd-1111-4000-8000-0000000000a4", BACK: "dddddddd-1111-4000-8000-0000000000b1", SHOWN: "dddddddd-1111-4000-8000-0000000000b2", VER: "dddddddd-1111-4000-8000-0000000000b3" };
const brand = (ws: string, owner: string = O, viewer: string | undefined = owner): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
let n = 0;
/** A video of the brand's own, read whole: `secs` long with a cut every `every` seconds. */
const read = async (b: BrandCtx, secs: number, every: number) => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => Math.round((i + 1) * every * 100) / 100);
  const v = await saveVideo(b, {
    origin: "connected", platform: "instagram", sourceRef: `TEST-c${++n}`, fingerprint: `c${String(n).padStart(63, "0")}`, label: `TEST c${n}`, isSynthetic: true,
    availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
    measurements: measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
  });
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const made = async <T,>(r: { ok: true; data: T } | { ok: false; error: string }): Promise<T> => { if (!r.ok) throw new Error(r.error); return r.data; };
const view = async (b: BrandCtx) => {
  const [p, v, f, m, k] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b), await listKept(b)];
  if (!p.ok || !v.ok || !f.ok || !m.ok || !k.ok) throw new Error("not loaded");
  return profileView(p.data, v.data, f.data, m.data, k.data);
};
const finding = async (b: BrandCtx, path = "pacing.durationSec") => (await view(b)).patterns.all.find((p) => p.path === path)!;
const stated = { kind: "explicit", confidence: "confirmed", isSynthetic: true } as const;
/** A preference the customer already had, from the editor: a cut reads it today. */
const fromEditor = (b: BrandCtx, name: string, value: object, over: object = {}) => createPreference(b, { ...stated, source: "TEST customer instruction in the editor", category: "pacing", name, value, ...over } as never);
const LENGTH = { pacing: { durationSec: { min: 15, max: 25 } } };
const cut = async (ws: string) => {
  const personal = await personalStyleFor(svc, { ownerId: O, wsId: ws });
  const k = await knowledgeForCut(
    { client: svc, ownerId: O, wsId: ws, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null, holdBack: holdBackFor(personal) },
    { ...storeDeps({ client: svc, ownerId: O, workspace: { id: ws } }, svc, { patternScope: null }), sequential: true },
    { svc, timeoutMs: 60_000 },
  );
  return { personal, k: k! };
};
const decided = (k: Awaited<ReturnType<typeof cut>>["k"]) => Object.fromEntries(k.pkg.decisions.map((d) => [d.path, [d.winner.value, d.losers.length]]));

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${O}', 'TEST account')`);
  for (const ws of Object.values(W)) {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST conflicts', false)`, [ws, O]);
    // Five videos of about 20 seconds, cut every 2: SOCIA finds a usual length of 15 to 25 seconds.
    for (const s of [20, 21, 19, 20, 22]) await read(brand(ws), s, 2);
    await ensureProfile(brand(ws));
  }
}, 240_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("a finding that conflicts with the customer's own preference is shown with both sides and is waiting for their choice", () => {
  it("says which preference stands in the way, what each says, and where a change to theirs would be staged", async () => {
    const b = brand(W.KEEP);
    const mine = await made(await fromEditor(b, "TEST videos of about a minute", { pacing: { durationSec: { min: 50, max: 70 } } }));
    const f = await finding(b);
    expect(f.value).toEqual(LENGTH);
    expect(f.own).toEqual({ id: mine.id, version: mine.version, name: "TEST videos of about a minute", blocksYes: true, blocksNo: false, standing: "stated", lines: ["Video length: 50 to 70 seconds"], rest: [], scope: "", agrees: false, also: null, outside: true, read: true, kind: null });
    expect([f.found, f.kept, inConflict(f), awaitsAnswer(f)]).toEqual([{ min: 15, max: 25 }, null, true, true]);
    // The plain answer is still refused, as before: nothing is replaced without the customer naming what is replaced.
    expect(await decidePattern(b, "pacing.durationSec", "confirm", NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.yoursBlocksYes("TEST videos of about a minute") });
    // A finding nothing of theirs stands in the way of is not in conflict.
    expect(inConflict(await finding(b, "pacing.cutsPerMin"))).toBe(false);
  });
});

describe("Keep my preference", () => {
  const b = () => brand(W.KEEP);
  it("changes no preference and nothing a cut reads; the finding stops waiting, and says the choice", async () => {
    const before = JSON.stringify(await made(await listPreferences(b(), { includeInactive: true })));
    const cutBefore = (await cut(W.KEEP)).k.block;
    const mine = (await finding(b())).own!;
    const kept = await made(await keepMine(b(), "pacing.durationSec", mine.id));
    expect(kept.id).toBe(mine.id);
    expect(JSON.stringify(await made(await listPreferences(b(), { includeInactive: true })))).toBe(before);
    expect((await cut(W.KEEP)).k.block).toBe(cutBefore);
    expect(await made(await listSetAside(b()))).toEqual([]);
    const f = await finding(b());
    expect([f.kept?.how, awaitsAnswer(f), inConflict(f)]).toEqual(["kept", false, true]);
    expect(await made(await listKept(b()))).toMatchObject([{ path: "pacing.durationSec", preferenceId: mine.id, found: LENGTH, how: "kept" }]);
    // The choice is this brand's: the owner's other brands, which found the same thing, are told nothing of it.
    for (const ws of [W.USE, W.OWN, W.ELSE]) expect([ws, await made(await listKept(brand(ws)))]).toEqual([ws, []]);
    // Confirmed or not, the cut is the same: the record is the screen's, and no cut reads it.
    await made(await confirmProfile(b(), NOW));
    expect(decided((await cut(W.KEEP)).k)["pacing.durationSec"]).toEqual([{ min: 50, max: 70 }, 0]);
    await clearConfirmation(b());
  });

  it("asks again when what SOCIA finds changes, and when the preference in the way is another one", async () => {
    // Three longer videos are read: the finding is counted again and its range moves.
    const more = [await read(b(), 26, 2), await read(b(), 26, 2), await read(b(), 26, 2)];
    const moved = await finding(b());
    expect(moved.usual).toBe(true);
    expect(moved.value).not.toEqual(LENGTH);
    expect([moved.own?.blocksYes, moved.kept, awaitsAnswer(moved)]).toEqual([true, null, true]);
    // They are taken out again: the finding is what it was, and so is the choice made about it.
    for (const v of more) await made(await setVideoExcluded(b(), v.id, true));
    expect((await finding(b())).value).toEqual(LENGTH);
    expect((await finding(b())).kept?.how).toBe("kept");
    // The customer removes theirs and adds another about the same thing: the old choice was about the old one.
    const mine = (await finding(b())).own!;
    await made(await resetPreference(b(), mine.id, { applyNow: true }));
    expect((await finding(b())).own).toBeNull();
    const other = await made(await addRange(b(), { path: "pacing.durationSec", min: 30, max: 40 }, NOW));
    const again = await finding(b());
    expect([again.own?.id, again.kept, awaitsAnswer(again)]).toEqual([other.id, null, true]);
    // The record went with the preference it named (it was removed for good), so nothing stale is left behind.
    expect(await made(await listKept(b()))).toEqual([]);
  });

  it("is a person's, for the preference they were shown, in their own brand", async () => {
    const mine = (await finding(b())).own!;
    expect(await keepMine({ ...b(), viewerId: undefined }, "pacing.durationSec", mine.id)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noPerson });
    // Another preference than the one in the way: the screen was out of date.
    const elsewhere = await made(await fromEditor(b(), "TEST fast", { pacing: { rhythm: "fast" } }));
    expect(await keepMine(b(), "pacing.durationSec", elsewhere.id)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.moved });
    // Nothing in the way of this one, and something SOCIA does not find at all.
    expect(await keepMine(b(), "pacing.cutsPerMin", mine.id)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.none });
    expect(await keepMine(b(), "typography.font", mine.id)).toMatchObject({ ok: false, code: "not_found" });
    // Another brand of the same owner, and another customer naming this brand.
    expect(await keepMine(brand(W.ELSE), "pacing.durationSec", mine.id)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.none });
    expect(await keepMine(brand(W.KEEP, U.A), "pacing.durationSec", mine.id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await made(await listKept(b()))).toEqual([]);
    // A choice on record that names another preference of the brand than the one in the way says nothing about this one.
    await made(await recordKept(b(), { path: "pacing.durationSec", preferenceId: elsewhere.id, found: LENGTH, how: "kept" }));
    const named = await finding(b());
    expect([named.own?.id, named.kept, awaitsAnswer(named)]).toEqual([mine.id, null, true]);
    await db.query(`delete from public.editing_dna_kept where workspace_id = $1`, [W.KEEP]);
    // The store itself, handed another brand's preference: the database refuses the row.
    expect(await recordKept(brand(W.ELSE), { path: "pacing.durationSec", preferenceId: mine.id, found: LENGTH, how: "kept" })).toMatchObject({ ok: false, code: "db" });
  });
});

describe("Use discovered style", () => {
  const b = () => brand(W.USE);
  let mineId = "";
  it("where a cut reads theirs today, it is staged: theirs is untouched and still read until the profile is confirmed, then what SOCIA found is read in its place", async () => {
    const mine = await made(await fromEditor(b(), "TEST videos of about a minute", { pacing: { durationSec: { min: 50, max: 70 } } }));
    mineId = mine.id;
    const before = (await cut(W.USE)).k.block;
    const used = await made(await adoptDiscovered(b(), "pacing.durationSec", mine.id, NOW));
    expect(used).toMatchObject({ kind: "explicit", source: DECISION_SOURCE.confirmed, value: LENGTH, observations: 5, name: "The length in seconds" });
    // Theirs: the same row, the same version, nothing in its history but its making.
    const theirs = await made(await getPreference(b(), mine.id));
    expect([theirs.status, theirs.version, theirs.value]).toEqual(["active", 1, { pacing: { durationSec: { min: 50, max: 70 } } }]);
    const h = await listHistory(svc, "preferences", mine.id, b());
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create"]);
    expect(await made(await listSetAside(b()))).toMatchObject([{ preferenceId: mine.id, reason: "replaced", replacedBy: used.id }]);
    // Before confirmation the cut is given word for word what it was.
    expect((await cut(W.USE)).k.block).toBe(before);
    // The finding is answered, by the customer, and nothing stands in its way.
    const f = await finding(b());
    expect([f.answer, f.own, awaitsAnswer(f)]).toEqual([{ preferenceId: used.id, standing: "stated", matches: true }, null, false]);
    // Once confirmed, one value for the length, and nothing the resolver had to choose against.
    await made(await confirmProfile(b(), NOW));
    expect(decided((await cut(W.USE)).k)["pacing.durationSec"]).toEqual([{ min: 15, max: 25 }, 0]);
    await clearConfirmation(b());
    expect((await cut(W.USE)).k.block).toBe(before);
  });

  it("removing what replaced it brings theirs back, and the conflict is there to choose again", async () => {
    const used = (await finding(b())).answer!;
    await made(await resetPreference(b(), used.preferenceId));
    const f = await finding(b());
    expect([f.own?.id, f.answer, inConflict(f), awaitsAnswer(f)]).toEqual([mineId, null, true, true]);
  });

  it("where theirs was made on this page, it is removed with its history kept, and the answer takes its place", async () => {
    const o = brand(W.OWN);
    const mine = await made(await addRange(o, { path: "pacing.durationSec", min: 50, max: 70 }, NOW));
    expect((await finding(o)).own).toMatchObject({ id: mine.id, outside: false });
    const used = await made(await adoptDiscovered(o, "pacing.durationSec", mine.id, NOW));
    const theirs = await made(await getPreference(o, mine.id));
    expect(theirs.status).not.toBe("active");
    const h = await listHistory(svc, "preferences", mine.id, o);
    expect(h.ok && h.data.map((e) => [e.change, e.reason])).toEqual([["create", DECISION_SOURCE.added], [expect.any(String), REPLACED_BY_FOUND]]);
    // No mark is left for a preference that is gone.
    expect(await made(await listSetAside(o))).toEqual([]);
    expect((await made(await listPreferences(o))).filter((p) => p.status === "active").map((p) => p.id)).toEqual([used.id]);
    expect((await finding(o)).answer).toEqual({ preferenceId: used.id, standing: "stated", matches: true });
  });

  it("the approval is for the preference the customer was shown: another one, or none, is refused and nothing changes", async () => {
    const before = JSON.stringify([await made(await listPreferences(b(), { includeInactive: true })), await made(await listSetAside(b()))]);
    const other = await made(await fromEditor(b(), "TEST fast", { pacing: { rhythm: "fast" } }));
    const after = () => Promise.all([listPreferences(b(), { includeInactive: true }), listSetAside(b())]).then(async ([p, m]) => JSON.stringify([(await made(p)).filter((x) => x.id !== other.id), await made(m)]));
    expect(await adoptDiscovered(b(), "pacing.durationSec", other.id, NOW)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.moved });
    expect(await adoptDiscovered(b(), "pacing.cutsPerMin", mineId, NOW)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.none });
    expect(await adoptDiscovered({ ...b(), viewerId: undefined }, "pacing.durationSec", mineId, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.noPerson });
    expect(await adoptDiscovered(brand(W.USE, U.A), "pacing.durationSec", mineId, NOW)).toMatchObject({ ok: false, code: "not_found" });
    expect(await after()).toBe(before);
    // While another decision for the brand is being made, it is refused like any other.
    const lock = await made(await takeDecisionLock(b()));
    expect(await adoptDiscovered(b(), "pacing.durationSec", mineId, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_BUSY });
    expect(await keepMine(b(), "pacing.durationSec", mineId)).toEqual({ ok: false, code: "invalid", error: DECISION_BUSY });
    expect(await customizeOver(b(), "pacing.durationSec", mineId, { min: 20, max: 30 }, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_BUSY });
    await made(await releaseDecisionLock(b(), lock.token));
    expect(await after()).toBe(before);
  });

  it("a choice to keep theirs, made before, is over once what SOCIA found is used; and where a second preference of theirs would still contradict it, nothing is replaced", async () => {
    const e = brand(W.ELSE);
    const mine = await made(await fromEditor(e, "TEST about a minute, kept first", { pacing: { durationSec: { min: 50, max: 70 } } }));
    await made(await keepMine(e, "pacing.durationSec", mine.id));
    expect(await made(await listKept(e))).toHaveLength(1);
    // A second preference of theirs says no to the very thing SOCIA found, for one kind of video. Two of theirs now
    // stand in the way. The screen shows one of them; replacing that one would still leave the answer contradicted
    // by the other, so it is refused, naming the other, and nothing changes.
    const no = await made(await fromEditor(e, "TEST never 15 to 25 seconds in a lesson", LENGTH, { kind: "rejected", formats: ["educational"] }));
    const shown = (await finding(e)).own!;
    const other = shown.id === mine.id ? no : mine;
    // The screen is told there are two, so it offers only to keep (the server would refuse the other two, below),
    // and the finding still waits for the customer.
    expect([shown.also, shown.agrees, inConflict(await finding(e)), awaitsAnswer(await finding(e))]).toEqual([{ name: other.name, standing: other.kind === "rejected" ? "rejected" : "stated" }, false, true, true]);
    expect([mine.id, no.id]).toContain(shown.id);
    const before = JSON.stringify([await made(await listPreferences(e, { includeInactive: true })), await made(await listSetAside(e)), await made(await listKept(e))]);
    expect(await adoptDiscovered(e, "pacing.durationSec", shown.id, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.alreadyYours(other.name) });
    expect(await customizeOver(e, "pacing.durationSec", shown.id, { min: 15, max: 25 }, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.alreadyYours(other.name) });
    // The other one is in the way too, so an approval may name it; it is refused the same way, naming the one shown.
    expect(await adoptDiscovered(e, "pacing.durationSec", other.id, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.alreadyYours(shown.name) });
    expect(JSON.stringify([await made(await listPreferences(e, { includeInactive: true })), await made(await listSetAside(e)), await made(await listKept(e))])).toBe(before);
    await made(await resetPreference(e, no.id, { applyNow: true }));
    // With that one gone, the first is the one in the way again and the choice to keep it still stands; then what
    // SOCIA found is used, and that earlier choice is no longer on record.
    expect((await finding(e)).kept?.how).toBe("kept");
    const used = await made(await adoptDiscovered(e, "pacing.durationSec", mine.id, NOW));
    expect(await made(await listKept(e))).toEqual([]);
    await made(await resetPreference(e, used.id));
    await made(await resetPreference(e, mine.id, { applyNow: true }));
  });

  it("a rejection of the very thing SOCIA found is replaced the same way: the customer has changed their mind, and says so by name", async () => {
    const e = brand(W.ELSE);
    const no = await made(await fromEditor(e, "TEST never 15 to 25 seconds", LENGTH, { kind: "rejected" }));
    const f = await finding(e);
    expect(f.own).toMatchObject({ id: no.id, standing: "rejected", blocksYes: true, blocksNo: true });
    const used = await made(await adoptDiscovered(e, "pacing.durationSec", no.id, NOW));
    await made(await confirmProfile(e, NOW));
    const k = (await cut(W.ELSE)).k;
    expect(decided(k)["pacing.durationSec"]).toEqual([{ min: 15, max: 25 }, 0]);
    expect(k.pkg.constraints.some((c) => c.text.includes("TEST never 15 to 25 seconds"))).toBe(false);
    await clearConfirmation(e);
    await made(await resetPreference(e, used.id));
    await made(await resetPreference(e, no.id, { applyNow: true }));
  });
});

describe("Customize", () => {
  const b = () => brand(W.USE);
  it("the customer's own numbers take the place of their preference, staged like any change to one a cut reads, and the finding stops waiting", async () => {
    const mine = (await finding(b())).own!;
    const before = (await cut(W.USE)).k.block;
    const own = await made(await customizeOver(b(), "pacing.durationSec", mine.id, { min: 18, max: 28 }, NOW));
    expect(own).toMatchObject({ kind: "explicit", source: DECISION_SOURCE.changed, name: "Video length", value: { pacing: { durationSec: { min: 18, max: 28 } } } });
    expect((await made(await getPreference(b(), mine.id))).version).toBe(1);
    expect((await made(await listSetAside(b()))).filter((m) => m.preferenceId === mine.id)).toMatchObject([{ reason: "replaced", replacedBy: own.id }]);
    expect((await cut(W.USE)).k.block).toBe(before);
    // It is a preference they wrote by hand, not an answer to the finding; the finding is settled by it.
    const f = await finding(b());
    expect([f.answer, f.own?.id, f.own?.outside, f.kept?.how, awaitsAnswer(f)]).toEqual([null, own.id, false, "customized", false]);
    await made(await confirmProfile(b(), NOW));
    expect(decided((await cut(W.USE)).k)["pacing.durationSec"]).toEqual([{ min: 18, max: 28 }, 0]);
    await clearConfirmation(b());
  });

  it("the numbers are checked like any range, and the preference named must be the one in the way", async () => {
    const own = (await finding(b())).own!;
    expect(await customizeOver(b(), "pacing.durationSec", own.id, { min: 30, max: 20 }, NOW)).toMatchObject({ ok: false, code: "invalid", error: "The first number cannot be higher than the second." });
    expect(await customizeOver(b(), "pacing.durationSec", own.id, { min: 0, max: 0 }, NOW)).toMatchObject({ ok: false, code: "invalid" });
    expect(await customizeOver(b(), "pacing.durationSec", own.id, {}, NOW)).toMatchObject({ ok: false, code: "invalid", error: "Give both numbers." });
    expect(await customizeOver(b(), "typography.font", own.id, { min: 1, max: 2 }, NOW)).toMatchObject({ ok: false, code: "invalid" });
    expect(await customizeOver(b(), "pacing.durationSec", "00000000-0000-4000-8000-00000000dead", { min: 20, max: 30 }, NOW)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.moved });
    // Customizing again, over the range just made on this page: that one is removed with its history kept.
    const again = await made(await customizeOver(b(), "pacing.durationSec", own.id, { min: 20, max: 30 }, NOW));
    const h = await listHistory(svc, "preferences", own.id, b());
    expect(h.ok && h.data.at(-1)!.reason).toBe(REPLACED_BY_OWN);
    expect((await made(await getPreference(b(), own.id))).status).not.toBe("active");
    const f = await finding(b());
    expect([f.own?.id, f.kept?.how]).toEqual([again.id, "customized"]);
    // The range just replaced had itself taken the place of the customer's preference from the editor. That one
    // does not come back beside the new range: its mark names the new one now, and it is still untouched.
    const all = await made(await listPreferences(b()));
    const original = all.find((p) => p.name === "TEST videos of about a minute")!;
    expect([original.status, original.version]).toEqual(["active", 1]);
    expect((await made(await listSetAside(b()))).filter((m) => m.preferenceId === original.id)).toMatchObject([{ reason: "replaced", replacedBy: again.id }]);
    await made(await confirmProfile(b(), NOW));
    expect(decided((await cut(W.USE)).k)["pacing.durationSec"]).toEqual([{ min: 20, max: 30 }, 0]);
    await clearConfirmation(b());
    // Removing the new range brings the original back, as removing any replacement does.
    await made(await resetPreference(b(), again.id));
    expect((await finding(b())).own?.id).toBe(original.id);
  });

  it("a preference of the customer's own that already says what SOCIA found is agreement, not a conflict: nothing is asked", async () => {
    const e = brand(W.ELSE);
    const same = await made(await fromEditor(e, "TEST 15 to 25 seconds, as SOCIA found", LENGTH));
    const f = await finding(e);
    expect(f.own).toMatchObject({ id: same.id, standing: "stated", blocksYes: true, blocksNo: true, agrees: true });
    expect([inConflict(f), awaitsAnswer(f)]).toEqual([false, false]);
    await made(await resetPreference(e, same.id, { applyNow: true }));
  });
});

describe("the table of choices is the server's alone and holds one choice for one finding of one brand", () => {
  it("nothing a session can reach; a preference of the same brand; one row a finding", async () => {
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: O }, { role: "authenticated" as const, uid: U.A }]) {
      expect((await refused(db, who, `select * from public.editing_dna_kept`)).refused).toBe(true);
      expect((await refused(db, who, `delete from public.editing_dna_kept`)).refused).toBe(true);
    }
    const granted = (await db.query(`select grantee from information_schema.role_table_grants where table_schema = 'public' and table_name = 'editing_dna_kept' and grantee in ('anon', 'authenticated', 'PUBLIC')`)).rows;
    expect(granted).toEqual([]);
    const facts = (await db.query<{ rls: boolean; anon: boolean }>(`select (select c.relrowsecurity from pg_class c where c.oid = 'public.editing_dna_kept'::regclass) as rls, has_function_privilege('anon', 'public.socia_dna_kept_own()', 'execute') as anon`)).rows[0];
    expect(facts).toEqual({ rls: true, anon: false });
    const own = (await finding(brand(W.USE))).own!;
    const insert = (ws: string, how: string, found: string) => db.query(`insert into public.editing_dna_kept (workspace_id, user_id, path, preference_id, found, how, set_by) values ($1, $2, 'pacing.avgShotSec', $3, $4::jsonb, $5, $2)`, [ws, O, own.id, found, how]);
    await expect(insert(W.ELSE, "kept", "{}")).rejects.toThrow(/one of its own brand/);
    await expect(insert(W.USE, "liked", "{}")).rejects.toThrow();
    await expect(insert(W.USE, "kept", "[]")).rejects.toThrow();
    await insert(W.USE, "kept", "{}");
    await expect(insert(W.USE, "kept", "{}")).rejects.toThrow(/editing_dna_kept_pkey/);
    await db.query(`delete from public.editing_dna_kept where path = 'pacing.avgShotSec'`);
  });
});

describe("what the first review found, each held by a test", () => {
  const W6 = "dddddddd-1111-4000-8000-0000000000a6";
  const b = () => brand(W6);
  beforeAll(async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST conflicts 6', false)`, [W6, O]);
    for (const s of [20, 21, 19, 20, 22]) await read(b(), s, 2);
    await ensureProfile(b());
  });

  it("a preference that says more than the one thing: the customer is shown what else it says, and replacing it takes that out of use with it, as the question said", async () => {
    const wide = await made(await fromEditor(b(), "TEST long and slow", { pacing: { durationSec: { min: 50, max: 70 }, cutsPerMin: { min: 5, max: 8 } } }));
    const f = await finding(b());
    expect(f.own).toMatchObject({ id: wide.id, rest: ["Cuts a minute: 5 to 8 cuts a minute"] });
    // Both things it says are shown (in the order the database keeps them).
    expect([...f.own!.lines].sort()).toEqual(["Cuts a minute: 5 to 8 cuts a minute", "Video length: 50 to 70 seconds"]);
    // The same preference stands in the way of what SOCIA found about cuts a minute, where the other part is "the rest".
    expect((await finding(b(), "pacing.cutsPerMin")).own).toMatchObject({ id: wide.id, rest: ["Video length: 50 to 70 seconds"] });
    const used = await made(await adoptDiscovered(b(), "pacing.durationSec", wide.id, NOW));
    await made(await confirmProfile(b(), NOW));
    const k = (await cut(W6)).k;
    expect(decided(k)["pacing.durationSec"]).toEqual([{ min: 15, max: 25 }, 0]);
    // Its 5 to 8 cuts a minute is no longer read either: the whole preference was replaced, which is what was asked.
    expect(decided(k)["pacing.cutsPerMin"]).toBeUndefined();
    await clearConfirmation(b());
    // Nothing of it was written to, and it all comes back when the replacement is removed.
    expect((await made(await getPreference(b(), wide.id))).version).toBe(1);
    await made(await resetPreference(b(), used.id));
    expect((await finding(b())).own?.id).toBe(wide.id);
    await made(await resetPreference(b(), wide.id, { applyNow: true }));
  });

  it("two preferences in the way, one of which says what SOCIA found: the one shown is the one that says something else, whichever was made first, and nothing is called settled", async () => {
    for (const order of ["agreeing first", "agreeing last"] as const) {
      const make = { c: () => fromEditor(b(), "TEST 15 to 25, like SOCIA found", LENGTH), a: () => fromEditor(b(), "TEST about a minute", { pacing: { durationSec: { min: 50, max: 70 } } }) };
      const [first, second] = order === "agreeing first" ? [await made(await make.c()), await made(await make.a())] : [await made(await make.a()), await made(await make.c())];
      const [a, c] = order === "agreeing first" ? [second, first] : [first, second];
      const f = await finding(b());
      expect([order, f.own?.id, f.own?.agrees, f.own?.also]).toEqual([order, a.id, false, { name: c.name, standing: "stated" }]);
      // Not "already says this, nothing to answer": the finding waits, and only keeping is offered (two stated values).
      expect([order, inConflict(f), awaitsAnswer(f)]).toEqual([order, true, true]);
      for (const p of [a, c]) await made(await resetPreference(b(), p.id, { applyNow: true }));
    }
  });

  it("another of theirs that says no to what SOCIA found: that cannot be used, and numbers of their own still can, as the screen says", async () => {
    const no = await made(await fromEditor(b(), "TEST never 15 to 25", LENGTH, { kind: "rejected" }));
    const a = await made(await fromEditor(b(), "TEST about a minute", { pacing: { durationSec: { min: 50, max: 70 } } }));
    const f = await finding(b());
    const shown = f.own!;
    const other = shown.id === a.id ? no : a;
    expect(shown.also).toEqual({ name: other.name, standing: other.kind === "rejected" ? "rejected" : "stated" });
    // What SOCIA found is refused for either, naming the other.
    expect(await adoptDiscovered(b(), "pacing.durationSec", shown.id, NOW)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.alreadyYours(other.name) });
    // Numbers of their own in the place of the stated one are taken: the rejection is of another value, and stays.
    const own = await made(await customizeOver(b(), "pacing.durationSec", a.id, { min: 30, max: 40 }, NOW));
    const active = (await made(await listPreferences(b()))).filter((p) => p.status === "active" && JSON.stringify(p.value).includes("durationSec"));
    expect(active.map((p) => p.id).sort()).toEqual([a.id, no.id, own.id].sort());
    expect((await made(await listSetAside(b()))).filter((m) => m.preferenceId === a.id)).toMatchObject([{ reason: "replaced", replacedBy: own.id }]);
    await made(await resetPreference(b(), own.id));
    for (const p of [a, no]) await made(await resetPreference(b(), p.id, { applyNow: true }));
  });

  it("a preference about one thing inside a third's pace, where SOCIA found another thing there: the question lists what goes with it", async () => {
    const W7 = "dddddddd-1111-4000-8000-0000000000a7";
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST conflicts 7', false)`, [W7, O]);
    // Five videos of 30 seconds cut every second: SOCIA finds a pace for each third.
    for (let i = 0; i < 5; i++) await read(brand(W7), 30, 1);
    await ensureProfile(brand(W7));
    const third = (await view(brand(W7))).patterns.all.find((p) => p.path === "pacing.opening");
    expect(third?.usual).toBe(true);
    const slow = await made(await fromEditor(brand(W7), "TEST a slow opening", { pacing: { opening: { rhythm: "slow", avgShotSec: { min: 4, max: 6 } } } }));
    const f = (await view(brand(W7))).patterns.all.find((p) => p.path === "pacing.opening")!;
    expect(f.own).toMatchObject({ id: slow.id, blocksYes: true });
    // Theirs says a rhythm and a shot length for the opening third; SOCIA found its cuts a minute. Both of theirs go with it.
    expect([...f.own!.rest].sort()).toEqual(["Pace of the opening third: average shot length 4 to 6 seconds", "Pace of the opening third: rhythm slow"]);
    // A preference about the very thing found has nothing else inside it to list.
    const same = await made(await fromEditor(brand(W7), "TEST middle cuts", { pacing: { middle: { cutsPerMin: { min: 1, max: 2 } } } }));
    expect((await view(brand(W7))).patterns.all.find((p) => p.path === "pacing.middle")!.own).toMatchObject({ id: same.id, rest: [] });
  });

  it("a preference limited to one platform says so beside its value, and in the question before it is replaced", async () => {
    const no = await made(await fromEditor(b(), "TEST never 15 to 25 on TikTok", LENGTH, { kind: "rejected", platforms: ["tiktok"] }));
    expect((await finding(b())).own).toMatchObject({ id: no.id, standing: "rejected", scope: "only on TikTok" });
    await made(await resetPreference(b(), no.id, { applyNow: true }));
  });

  it("with the lock taken away, two replacements of one preference made on the page leave one in its place: the database makes no mark for a preference that has been removed", async () => {
    const mine = await made(await addRange(b(), { path: "pacing.durationSec", min: 50, max: 70 }, NOW));
    const lockless = (c: BrandCtx): BrandCtx => ({ ...c, client: { rpc: svc.rpc.bind(svc), from: (t: string) => {
      if (t !== "editing_dna_decision_lock") return (c.client as never as { from: (t: string) => unknown }).from(t);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const free: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => ok({ data: null, error: null }) : () => free) });
      return free;
    } } as never });
    // The second request has read the brand (the page-made range is in the way) and is about to set it aside; the first runs from start to end; then the second goes on.
    let first: Awaited<ReturnType<typeof adoptDiscovered>> | undefined;
    let held = false;
    const second: BrandCtx = { ...lockless(b()), client: { rpc: svc.rpc.bind(svc), from: (t: string) => {
      const q = svc.from(t);
      if (t !== "editing_dna_set_aside" || held) return q;
      return new Proxy(q, { get: (target, k) => (k !== "insert" ? target[k] : (...a: unknown[]) => {
        held = true;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const late: any = { then: (res: any, rej: any) => adoptDiscovered(lockless(b()), "pacing.durationSec", mine.id, NOW).then((r) => { first = r; return target.insert(...a).then(res, rej); }, rej) };
        return late;
      }) });
    } } as never };
    const other = await customizeOver(second, "pacing.durationSec", mine.id, { min: 30, max: 40 }, NOW);
    expect(first?.ok).toBe(true);
    expect(other).toEqual({ ok: false, code: "invalid", error: SET_ASIDE_GONE });
    const active = (await made(await listPreferences(b()))).filter((p) => p.status === "active" && JSON.stringify(p.value).includes("durationSec"));
    expect(active.map((p) => p.value)).toEqual([LENGTH]);
    await made(await confirmProfile(b(), NOW));
    expect(decided((await cut(W6)).k)["pacing.durationSec"]).toEqual([{ min: 15, max: 25 }, 0]);
    await clearConfirmation(b());
  });
});

describe("the consolidated review's two findings", () => {
  it("a preference the customer replaced stays replaced when the answer that took its place gives way to a later answer", async () => {
    const b = brand(W.BACK);
    // Theirs, from the editor: a cut reads it today.
    const theirs = await made(await fromEditor(b, "TEST videos of about a minute", { pacing: { durationSec: { min: 50, max: 70 } } }));
    // "Use discovered style": what SOCIA found takes its place, and theirs is marked as replaced by that answer.
    const first = await made(await adoptDiscovered(b, "pacing.durationSec", theirs.id, NOW));
    expect((await made(await listSetAside(b))).filter((m) => m.preferenceId === theirs.id)).toMatchObject([{ reason: "replaced", replacedBy: first.id }]);
    // They then say it is not their style after all (the answer is changed in place), set numbers of their own on
    // the page, and choose "Use discovered style" over those. The earlier answer gives way to the new one.
    await made(await decidePattern(b, "pacing.durationSec", "reject", NOW));
    const own = await made(await addRange(b, { path: "pacing.durationSec", min: 30, max: 40 }, NOW));
    const second = await made(await adoptDiscovered(b, "pacing.durationSec", own.id, NOW));
    expect(second.id).not.toBe(first.id);
    // The review found the original's mark left naming the removed answer, so it held nothing and the original
    // came back into use beside the new one. It names the answer that stands now.
    expect((await made(await listSetAside(b))).filter((m) => m.preferenceId === theirs.id)).toMatchObject([{ reason: "replaced", replacedBy: second.id }]);
    const kept = (await made(await listPreferences(b))).filter((p) => p.category === "pacing" && p.status === "active").map((p) => p.id).sort();
    expect(kept).toEqual([theirs.id, second.id].sort());
    await made(await confirmProfile(b, NOW));
    // One value for the length on a cut, and nothing it had to beat: the replaced original is not read.
    expect(decided((await cut(W.BACK)).k)["pacing.durationSec"]).toEqual([{ min: 15, max: 25 }, 0]);
  });

  it("if the mark cannot be moved, the earlier answer is not removed: the original stays set aside either way", async () => {
    const W9 = "dddddddd-1111-4000-8000-0000000000b9";
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST conflicts 9', false)`, [W9, O]);
    const b = brand(W9);
    for (const secs of [20, 21, 19, 20, 22]) await read(b, secs, 2);
    await ensureProfile(b);
    const theirs = await made(await fromEditor(b, "TEST videos of about a minute", { pacing: { durationSec: { min: 50, max: 70 } } }));
    const first = await made(await adoptDiscovered(b, "pacing.durationSec", theirs.id, NOW));
    await made(await decidePattern(b, "pacing.durationSec", "reject", NOW));
    const own = await made(await addRange(b, { path: "pacing.durationSec", min: 30, max: 40 }, NOW));
    // The database refuses the second change to a mark from here on. (The first is the step that puts the new
    // answer in the place of the customer's numbers; the second is the move of the original's mark to it.)
    let updates = 0;
    const answersWithError: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (res: (v: unknown) => void) => res({ data: null, error: { message: "TEST the database is down" } }) : answersWithError), apply: () => answersWithError });
    const broken: BrandCtx = { ...b, client: { rpc: svc.rpc.bind(svc), from: (t: string) => { const q = svc.from(t); return t === "editing_dna_set_aside" ? new Proxy(q, { get: (o, k) => (k === "update" ? (patch: unknown) => (++updates === 2 ? answersWithError : (o as { update: (p: unknown) => unknown }).update(patch)) : (o as never)[k]) }) : q; } } as never };
    const second = await made(await adoptDiscovered(broken, "pacing.durationSec", own.id, NOW));
    expect(updates).toBe(2);
    // The earlier answer is still there, so the mark that names it still holds and the original is not read by a cut.
    const active = (await made(await listPreferences(b))).filter((p) => p.category === "pacing" && p.status === "active").map((p) => p.id);
    expect(active.sort()).toEqual([theirs.id, first.id, second.id].sort());
    expect((await made(await listSetAside(b))).filter((m) => m.preferenceId === theirs.id)).toMatchObject([{ reason: "replaced", replacedBy: first.id }]);
    await made(await confirmProfile(b, NOW));
    const read1 = decided((await cut(W9)).k)["pacing.durationSec"];
    expect(JSON.stringify(read1)).not.toContain("50");
  });

  it("a choice is for what was on screen: it is refused when what SOCIA found, or the preference in the way, has changed since", async () => {
    const b = brand(W.SHOWN);
    const mine = await made(await addRange(b, { path: "pacing.durationSec", min: 50, max: 70 }, NOW));
    const f = await finding(b);
    const shown = { found: f.found, version: f.own!.version };
    expect(shown).toEqual({ found: { min: 15, max: 25 }, version: mine.version });
    const state = async () => JSON.stringify([(await made(await listPreferences(b))).map((p) => [p.id, p.status, p.version, p.value]), await made(await listSetAside(b)), await made(await listKept(b))]);
    const before = await state();
    // Another number for the preference than the one shown: all three are refused, and nothing changes.
    const stale = { ...shown, version: shown.version + 1 };
    for (const r of [await keepMine(b, "pacing.durationSec", mine.id, stale), await adoptDiscovered(b, "pacing.durationSec", mine.id, NOW, stale), await customizeOver(b, "pacing.durationSec", mine.id, { min: 18, max: 28 }, NOW, stale)])
      expect(r).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.moved });
    // Other numbers found than the ones shown (the review: more videos were read, and "Use discovered style"
    // saved 30 to 50, which the customer had never seen).
    for (const found of [{ min: 30, max: 50 }, { min: 15, max: 25.01 }, null]) {
      const other = { ...shown, found };
      for (const r of [await keepMine(b, "pacing.durationSec", mine.id, other), await adoptDiscovered(b, "pacing.durationSec", mine.id, NOW, other), await customizeOver(b, "pacing.durationSec", mine.id, { min: 18, max: 28 }, NOW, other)])
        expect(r, JSON.stringify(found)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.foundMoved });
    }
    expect(await state()).toBe(before);
    // The finding really changes: longer videos are read, and what is found is no longer what was shown.
    const added = [];
    for (let i = 0; i < 20; i++) added.push(await read(b, 44 + (i % 3), 2));
    const now = await finding(b);
    // Twenty of twenty-five videos now run about 45 seconds: a usual length is still found, and it is another one.
    expect([now.usual, now.found?.min !== shown.found!.min, inConflict(now)]).toEqual([true, true, true]);
    for (const r of [await keepMine(b, "pacing.durationSec", mine.id, shown), await adoptDiscovered(b, "pacing.durationSec", mine.id, NOW, shown), await customizeOver(b, "pacing.durationSec", mine.id, { min: 18, max: 28 }, NOW, shown)])
      expect(r).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.foundMoved });
    expect(await state()).toBe(before);
    for (const v of added) await made(await setVideoExcluded(b, v.id, true));
    // Back to what was shown: the same choice, with what was shown, goes through.
    expect((await finding(b)).found).toEqual(shown.found);
    const used = await made(await adoptDiscovered(b, "pacing.durationSec", mine.id, NOW, shown));
    expect(used.value).toEqual(LENGTH);
  });

  it("the version the screen is given is the preference's own, so a preference changed after the screen was drawn is not replaced on an old approval", async () => {
    const b = brand(W.VER);
    const mine = await made(await addRange(b, { path: "pacing.durationSec", min: 50, max: 70 }, NOW));
    const drawn = await finding(b);
    const shown = { found: drawn.found, version: drawn.own!.version };
    // Someone changes the preference's numbers on the page (the same row, a new version) before the click arrives.
    const changed = await made(await changeRange(b, mine.id, { min: 55, max: 75 }, NOW));
    const after = await finding(b);
    expect([changed.id, changed.version > mine.version, after.own!.id, after.own!.version]).toEqual([mine.id, true, mine.id, changed.version]);
    expect(await adoptDiscovered(b, "pacing.durationSec", mine.id, NOW, shown)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.moved });
    // With what is on screen now, it goes through.
    await made(await adoptDiscovered(b, "pacing.durationSec", mine.id, NOW, { found: after.found, version: after.own!.version }));
  });
});
