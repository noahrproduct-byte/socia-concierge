// Staging in My Editing Style (lib/editingDna/staging.ts, decisions.ts, supabase/editing-dna-staging.sql) on the
// real migrations (PGlite), with the real account switch, the real stores and the real retrieval a cut uses. No
// model is called. Every preference is synthetic ("TEST").
//
// Noah, 2026-12-05: "Changes made while preparing an unconfirmed Personal Editing DNA profile must remain staged
// until the customer confirms the profile. Do not allow profile preparation to silently change existing editing
// behavior." So the first thing held here is what a cut reads, word for word, before and after everything the
// screen can do.
//   O    an owner on the account list, with brands W1 and W2
//   A    another customer (WA)

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { createPreference, getPreference, listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { AUTHORITY_UNREADABLE, HELD_UNTIL_CONFIRMED, SET_ASIDE, holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { DECISION_NOTES, DECISION_SOURCE, STAGING_NOTES, addPreference, addRange, changePreference, changeRange, decidePattern, keepPreference, resetPreference } from "@/lib/editingDna/decisions";
import { profileView } from "@/lib/editingDna/profileView";
import { DECISION_BUSY, DECISION_LOCK_MS, NOTHING_TO_CONFIRM, SET_ASIDE_BUSY, clearConfirmation, confirmProfile, ensureProfile, getProfile, listSetAside, listVideos, markReplaced, putBackPreference, releaseDecisionLock, setAsidePreference, takeDecisionLock } from "@/lib/editingDna/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-05T12:00:00.000Z");
const brand = (owner: string, ws: string, viewer: string | undefined = owner): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer });
const w1 = () => brand(U.O, W.W1);
const w2 = () => brand(U.O, W.W2);
const O1 = { ownerId: U.O, wsId: W.W1 };

/** What a cut for the brand is given, by the one decision made for that cut (personalStyleFor, then holdBackFor). */
const cut = async (ws: string = W.W1) => {
  const personal = await personalStyleFor(svc, { ownerId: U.O, wsId: ws });
  const k = await knowledgeForCut(
    { client: svc, ownerId: U.O, wsId: ws, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null, holdBack: holdBackFor(personal) },
    { ...storeDeps({ client: svc, ownerId: U.O, workspace: { id: ws } }, svc, { patternScope: null }), sequential: true },
    { svc, timeoutMs: 60_000 },
  );
  return { personal, k: k! };
};
const count = (k: Awaited<ReturnType<typeof cut>>["k"], inventory: string) => k.pkg.filtered.counts.filter((c) => c.inventory === inventory).map((c) => c.count);
const decided = (k: Awaited<ReturnType<typeof cut>>["k"]) => Object.fromEntries(k.pkg.decisions.map((d) => [d.path, d.winner.value]));
const view = async (b: BrandCtx) => {
  const [p, v, f, m] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b)];
  if (!p.ok || !v.ok || !f.ok || !m.ok) throw new Error("not loaded");
  return profileView(p.data, v.data, f.data, m.data);
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const from = (b: BrandCtx) => (t: string) => (b.client as Any).from(t);
/** The brand's context with some operations on some tables failing outright, as a database that went away would. */
const failing = (b: BrandCtx, pairs: [string, "insert" | "update" | "delete"][]): BrandCtx => ({
  ...b,
  client: { rpc: svc.rpc.bind(svc), from: (t: string) => {
    const q = from(b)(t);
    const ops = pairs.filter(([table]) => table === t).map(([, op]) => op as string);
    return ops.length ? new Proxy(q, { get: (target, k) => (ops.includes(k as string) ? () => { throw new Error(`TEST ${t} ${String(k)} failed`); } : target[k]) }) : q;
  } } as Any,
});
/** ...with one operation on one table answered by the store's own kind of refusal, whatever is chained on it. */
const answering = (b: BrandCtx, table: string, op: "insert" | "update" | "delete", message: string): BrandCtx => ({
  ...b,
  client: { rpc: svc.rpc.bind(svc), from: (t: string) => {
    const q = from(b)(t);
    if (t !== table) return q;
    const no: Any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => ok({ data: null, error: { message } }) : () => no) });
    return new Proxy(q, { get: (target, k) => (k === op ? () => no : target[k]) });
  } } as Any,
});
/**
 * ...with the first use of one operation on one table held back until something else has been done: what a second
 * request arriving at exactly that moment would do. The held-back statement then runs as it would have.
 */
const during = (b: BrandCtx, table: string, op: "insert" | "update" | "delete", act: () => Promise<unknown>): BrandCtx => {
  let done = false;
  // Nothing of the statement is sent until the other thing is done: what is chained on it is noted and played back then
  // (a statement that ends in single() is sent the moment that is called, so it cannot be started and then held).
  const late = (start: () => Any): Any => {
    const chain: [string | symbol, unknown[]][] = [];
    const noted: Any = new Proxy({}, { get: (_t, k) => {
      if (k === "then") return (res: Any, rej: Any) => act().then(() => chain.reduce((q, [m, a]) => q[m](...a), start()).then(res, rej), rej);
      return (...a: unknown[]) => { chain.push([k, a]); return noted; };
    } });
    return noted;
  };
  return { ...b, client: { rpc: svc.rpc.bind(svc), from: (t: string) => {
    const q = from(b)(t);
    if (t !== table) return q;
    return new Proxy(q, { get: (target, k) => (k !== op || done ? target[k] : (...a: unknown[]) => { done = true; return late(() => target[op](...a)); }) });
  } } as Any };
};
/** ...with the brand's lock taken away, so that what the conditions on the mark's own writes hold can be seen by itself. */
const unlocked = (b: BrandCtx): BrandCtx => ({
  ...b,
  client: { rpc: svc.rpc.bind(svc), from: (t: string) => {
    if (t !== "editing_dna_decision_lock") return from(b)(t);
    const free: Any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => ok({ data: null, error: null }) : () => free) });
    return free;
  } } as Any,
});
const row = async (b: BrandCtx, id: string) => (await view(b)).preferences.find((p) => p.id === id);
const made = async <T,>(r: { ok: true; data: T } | { ok: false; error: string }): Promise<T> => { if (!r.ok) throw new Error(r.error); return r.data; };
const stated = { kind: "explicit", confidence: "confirmed", isSynthetic: true } as const;

// The brand's preferences before the customer opens My Editing Style: three a cut reads today.
let TOP: string, PACE: string, MUSIC: string, MADE: string, L0: string;

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["editing-dna-staging.sql"] }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
  TOP = (await made(await createPreference(w1(), { ...stated, source: "TEST customer instruction in the editor", category: "captions", name: "TEST captions at the top", value: { captions: { placement: { slot: "top" } } } }))).id;
  PACE = (await made(await createPreference(w1(), { ...stated, source: "TEST customer instruction in the editor", category: "pacing", name: "TEST cuts a minute, said in the editor", value: { pacing: { cutsPerMin: { min: 20, max: 30 } } } }))).id;
  MUSIC = (await made(await createPreference(w1(), { kind: "observed", confidence: "medium", source: "TEST scan", observations: 4, isSynthetic: true, category: "audio", name: "TEST music kept low", value: { audio: { musicVolume: 0.2 } } }))).id;
  await ensureProfile(w1());
}, 180_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("before the profile is confirmed, nothing done on the screen changes what a cut reads", () => {
  it("the cut as it was, before anything is done", async () => {
    const { personal, k } = await cut();
    expect(personal.governs).toBe("legacy");
    L0 = k.block;
    for (const name of ["TEST captions at the top", "TEST cuts a minute, said in the editor", "TEST music kept low"]) expect(L0, name).toContain(name);
    expect(decided(k)).toMatchObject({ "captions.placement": { slot: "top" }, "pacing.cutsPerMin": { min: 20, max: 30 }, "audio.musicVolume": 0.2 });
  });

  it("taking out a preference a cut reads marks it and leaves it as it is", async () => {
    const out = await made(await resetPreference(w1(), TOP));
    expect([out.setAside, out.preference.status]).toEqual([true, "active"]);
    const still = await made(await getPreference(w1(), TOP));
    expect([still.status, still.version]).toEqual(["active", 1]);
    expect(((await listHistory(svc, "preferences", TOP, w1())) as { ok: true; data: unknown[] }).data).toHaveLength(1);
    expect(await made(await listSetAside(w1()))).toMatchObject([{ preferenceId: TOP, reason: "removed", replacedBy: null, setBy: U.O }]);
    expect(await row(w1(), TOP)).toMatchObject({ stage: "leaving", setAside: { reason: "removed", by: null }, madeHere: false });
  });

  it("changing the numbers of one a cut reads makes a copy that waits, and leaves the original as it is", async () => {
    const copy = await made(await changeRange(w1(), PACE, { min: 25, max: 35 }, NOW));
    expect([copy.id !== PACE, copy.kind, copy.source, copy.value, copy.name, copy.formats, copy.platforms]).toEqual([true, "explicit", DECISION_SOURCE.changed, { pacing: { cutsPerMin: { min: 25, max: 35 } } }, "TEST cuts a minute, said in the editor", [], []]);
    const still = await made(await getPreference(w1(), PACE));
    expect([still.value, still.source, still.version]).toEqual([{ pacing: { cutsPerMin: { min: 20, max: 30 } } }, "TEST customer instruction in the editor", 1]);
    expect(await row(w1(), PACE)).toMatchObject({ stage: "leaving", setAside: { reason: "replaced", by: "TEST cuts a minute, said in the editor" }, range: null });
    expect(await row(w1(), copy.id)).toMatchObject({ stage: "held", replaces: "TEST cuts a minute, said in the editor", range: { path: "pacing.cutsPerMin", min: 25, max: 35 } });
    // The one that was replaced is changed through its replacement, and is not "kept" beside it.
    expect(await changeRange(w1(), PACE, { min: 1, max: 2 }, NOW)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.replaced("TEST cuts a minute, said in the editor") });
    expect(await keepPreference(w1(), PACE)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.removeReplacement("TEST cuts a minute, said in the editor") });
    // The copy is made on the screen, so its numbers are changed where it is.
    const again = await made(await changeRange(w1(), copy.id, { min: 26, max: 36 }, NOW));
    expect([again.id, again.value]).toEqual([copy.id, { pacing: { cutsPerMin: { min: 26, max: 36 } } }]);
  });

  it("giving something SOCIA noticed a value of the customer's own makes a copy too, and SOCIA's stays", async () => {
    const copy = await made(await changePreference(w1(), MUSIC, { value: { audio: { musicVolume: 0.4 } } }, NOW));
    expect([copy.id !== MUSIC, copy.kind, copy.confidence, copy.source]).toEqual([true, "explicit", "confirmed", DECISION_SOURCE.changed]);
    const still = await made(await getPreference(w1(), MUSIC));
    expect([still.kind, still.value, still.version]).toEqual(["observed", { audio: { musicVolume: 0.2 } }, 1]);
    MADE = (await made(await addPreference(w1(), { category: "transitions", name: "TEST cuts only", value: { transitions: { preferred: ["cut"] } } }, NOW))).id;
  });

  it("after all of that the cut is given exactly what it was given before, word for word", async () => {
    const { personal, k } = await cut();
    expect(personal).toEqual({ governs: "legacy", reason: "The customer has not confirmed this brand's editing profile." });
    expect(k.block).toBe(L0);
    expect(decided(k)).toMatchObject({ "captions.placement": { slot: "top" }, "pacing.cutsPerMin": { min: 20, max: 30 }, "audio.musicVolume": 0.2 });
    expect(decided(k)).not.toHaveProperty("transitions.preferred");
    // What was made on the screen is held back and counted; the marks are not read at all.
    expect(count(k, HELD_UNTIL_CONFIRMED.inventory)).toEqual([3]);
    expect(count(k, SET_ASIDE.inventory)).toEqual([]);
  });
});

describe("once the profile is confirmed, the staged changes apply together to the next cut", () => {
  it("the cut reads what was made on the screen and leaves unread what was set aside", async () => {
    await made(await confirmProfile(w1(), NOW));
    const { personal, k } = await cut();
    expect(personal.governs).toBe("dna");
    expect([...(personal.setAside ?? [])].map((m) => m.preferenceId).sort()).toEqual([TOP, PACE, MUSIC].sort());
    expect(k.block).not.toContain("TEST captions at the top");
    expect(k.block).toContain("TEST cuts only");
    expect(decided(k)).toMatchObject({ "pacing.cutsPerMin": { min: 26, max: 36 }, "audio.musicVolume": 0.4, "transitions.preferred": ["cut"] });
    expect(decided(k)).not.toHaveProperty("captions.placement");
    expect(count(k, SET_ASIDE.inventory)).toEqual([3]);
    expect(count(k, HELD_UNTIL_CONFIRMED.inventory)).toEqual([]);
    // Nothing was done to the three originals to get there.
    for (const id of [TOP, PACE, MUSIC]) expect([(await made(await getPreference(w1(), id))).status, (await made(await getPreference(w1(), id))).version]).toEqual(["active", 1]);
    expect(await row(w1(), TOP)).toMatchObject({ stage: "set_aside", setAside: { reason: "removed" } });
    expect(await row(w1(), MADE)).toMatchObject({ stage: "used", setAside: null, replaces: null });
  });

  it("taking the confirmation back returns the cut to exactly what it was", async () => {
    await clearConfirmation(w1());
    const { personal, k } = await cut();
    expect(personal.governs).toBe("legacy");
    expect(k.block).toBe(L0);
    await made(await confirmProfile(w1(), NOW));
  });

  it("a change saved after confirmation applies to the next cut without confirming again", async () => {
    // Keep the captions preference after all: the mark is gone and the cut reads it again.
    await made(await keepPreference(w1(), TOP));
    expect(decided((await cut()).k)).toMatchObject({ "captions.placement": { slot: "top" } });
    expect(await row(w1(), TOP)).toMatchObject({ stage: "used", setAside: null });
    // Take it out again, now under a confirmed profile: marked, and unread from the next cut.
    const out = await made(await resetPreference(w1(), TOP));
    expect(out.setAside).toBe(true);
    expect(decided((await cut()).k)).not.toHaveProperty("captions.placement");
    // Remove the copy that replaced the customer's pace: the original is read again by itself.
    const copy = (await made(await listPreferences(w1()))).find((p) => p.source === DECISION_SOURCE.changed && p.category === "pacing")!;
    const gone = await made(await resetPreference(w1(), copy.id));
    expect([gone.setAside, gone.preference.status]).toEqual([false, "removed"]);
    const { personal, k } = await cut();
    expect(decided(k)).toMatchObject({ "pacing.cutsPerMin": { min: 20, max: 30 } });
    expect([...(personal.setAside ?? [])].filter((m) => m.preferenceId === PACE)).toHaveLength(1);
    expect(await row(w1(), PACE)).toMatchObject({ stage: "used", setAside: null, range: { path: "pacing.cutsPerMin", min: 20, max: 30 } });
  });

  it("if the marks cannot be read, the cut is not made with half a profile: it is made as before", async () => {
    const noMarks = { rpc: svc.rpc.bind(svc), from: (table: string) => { if (table === "editing_dna_set_aside") throw new Error("TEST the marks cannot be read"); return svc.from(table); } };
    expect(await personalStyleFor(noMarks, O1)).toEqual({ governs: "legacy", reason: AUTHORITY_UNREADABLE });
    // The same when the database answers with an error instead of throwing (the table is not there yet, say).
    const gone = { data: null, error: { message: "TEST relation editing_dna_set_aside does not exist" } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const refused = { rpc: svc.rpc.bind(svc), from: (table: string) => { if (table !== "editing_dna_set_aside") return svc.from(table); const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) }); return q; } };
    expect(await personalStyleFor(refused, O1)).toEqual({ governs: "legacy", reason: AUTHORITY_UNREADABLE });
    expect(holdBackFor({ governs: "legacy", reason: "TEST" })).toBe(HELD_UNTIL_CONFIRMED);
    // Marks are never read under the existing behaviour, even if a decision were handed some.
    expect(holdBackFor({ governs: "legacy", reason: "TEST", setAside: [{ preferenceId: TOP, replacedBy: null }] })).toBe(HELD_UNTIL_CONFIRMED);
    expect(holdBackFor({ governs: "dna", reason: "TEST" })).toBeNull();
    expect(holdBackFor({ governs: "dna", reason: "TEST", setAside: [] })).toBeNull();
    expect(holdBackFor({ governs: "dna", reason: "TEST", setAside: [{ preferenceId: TOP, replacedBy: null }] })).toEqual({ sources: [], marks: [{ preferenceId: TOP, replacedBy: null }], ...SET_ASIDE });
  });
});

describe("doing it now, on purpose", () => {
  it("removes or changes the customer's own preference where it is, whether or not the profile is confirmed", async () => {
    const a = (await made(await createPreference(w2(), { ...stated, source: "TEST customer instruction in the editor", category: "captions", name: "TEST W2 captions at the top", value: { captions: { placement: { slot: "top" } } } }))).id;
    const b = (await made(await createPreference(w2(), { ...stated, source: "TEST customer instruction in the editor", category: "pacing", name: "TEST W2 pace", value: { pacing: { cutsPerMin: { min: 20, max: 30 } } } }))).id;
    const before = (await cut(W.W2)).k;
    expect(decided(before)).toMatchObject({ "captions.placement": { slot: "top" }, "pacing.cutsPerMin": { min: 20, max: 30 } });
    // Set to be taken out first, then removed now: the mark goes with it.
    expect((await made(await resetPreference(w2(), a))).setAside).toBe(true);
    expect((await made(await resetPreference(w2(), a))).setAside).toBe(true);
    expect(await made(await listSetAside(w2()))).toHaveLength(1);
    const gone = await made(await resetPreference(w2(), a, { applyNow: true }));
    expect([gone.setAside, gone.preference.status]).toEqual([false, "removed"]);
    expect(await made(await listSetAside(w2()))).toEqual([]);
    const h = await listHistory(svc, "preferences", a, w2());
    expect(h.ok && h.data.at(-1)).toMatchObject({ reason: "Removed now in My Editing Style", changedBy: U.O });
    const changed = await made(await changeRange(w2(), b, { min: 40, max: 50 }, NOW, { applyNow: true }));
    expect([changed.id, changed.value, changed.source]).toEqual([b, { pacing: { cutsPerMin: { min: 40, max: 50 } } }, "TEST customer instruction in the editor"]);
    // No profile is confirmed for this brand, and the next cut reads the change: that is what "now" means.
    const { personal, k } = await cut(W.W2);
    expect(personal.governs).toBe("legacy");
    expect(decided(k)).toMatchObject({ "pacing.cutsPerMin": { min: 40, max: 50 } });
    expect(decided(k)).not.toHaveProperty("captions.placement");
    expect(await made(await listSetAside(w2()))).toEqual([]);
  });

  it("is never how something SOCIA noticed is changed", async () => {
    const seen = (await made(await createPreference(w2(), { kind: "observed", confidence: "low", source: "TEST scan", observations: 2, isSynthetic: true, category: "pacing", name: "TEST W2 first shot noticed", value: { pacing: { openingShotSec: { min: 1, max: 2 } } } }))).id;
    expect(await changeRange(w2(), seen, { min: 2, max: 3 }, NOW, { applyNow: true })).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.notInPlace });
    // Nor is it removed now, marked or not: it is only ever set aside.
    expect(await resetPreference(w2(), seen, { applyNow: true })).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.sociaNotNow });
    expect((await made(await resetPreference(w2(), seen))).setAside).toBe(true);
    expect(await resetPreference(w2(), seen, { applyNow: true })).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.sociaNotNow });
    expect((await made(await getPreference(w2(), seen))).status).toBe("active");
    await made(await keepPreference(w2(), seen));
    const copy = await made(await changeRange(w2(), seen, { min: 2, max: 3 }, NOW));
    expect([copy.id !== seen, copy.kind, copy.source]).toEqual([true, "explicit", DECISION_SOURCE.changed]);
    expect((await made(await getPreference(w2(), seen))).value).toEqual({ pacing: { openingShotSec: { min: 1, max: 2 } } });
  });
});

describe("a mark belongs to one brand and is a person's", () => {
  it("is not made without a person, for another brand's preference, or by another customer", async () => {
    const before = JSON.stringify(await made(await listSetAside(w1())));
    expect(await setAsidePreference({ ...w1(), viewerId: undefined }, MUSIC)).toMatchObject({ ok: false, code: "invalid" });
    expect(await resetPreference({ ...w1(), viewerId: undefined }, MUSIC)).toMatchObject({ ok: false, code: "invalid" });
    expect(await keepPreference({ ...w1(), viewerId: undefined }, MUSIC)).toMatchObject({ ok: false, code: "invalid" });
    // W1's preference named from the owner's other brand, and from another customer: not found, and no mark.
    expect(await resetPreference(w2(), TOP)).toMatchObject({ ok: false, code: "not_found" });
    expect(await resetPreference(brand(U.A, W.WA), TOP)).toMatchObject({ ok: false, code: "not_found" });
    expect(await keepPreference(w2(), TOP)).toMatchObject({ ok: false, code: "not_found" });
    // The store itself, handed another brand's preference: the database refuses the row.
    expect(await setAsidePreference(w2(), TOP)).toMatchObject({ ok: false, code: "db" });
    expect(await setAsidePreference(brand(U.A, W.WA), TOP)).toMatchObject({ ok: false, code: "db" });
    // A mark of W2's own cannot be told that W1's preference took its place; nor can a mark be made by saying what replaced something.
    const mine = await made(await createPreference(w2(), { ...stated, source: "TEST customer instruction in the editor", category: "captions", name: "TEST W2 for a mark", value: { captions: { placement: { slot: "middle" } } } }));
    await made(await setAsidePreference(w2(), mine.id));
    expect(await markReplaced(w2(), mine.id, TOP)).toMatchObject({ ok: false, code: "db" });
    expect((await made(await listSetAside(w2()))).filter((m) => m.preferenceId === mine.id)).toMatchObject([{ reason: "removed", replacedBy: null }]);
    await made(await putBackPreference(w2(), mine.id));
    expect(await markReplaced(w2(), mine.id, mine.id)).toMatchObject({ ok: false, code: "db" });
    // A mark that already names what took its preference's place is not taken over by another.
    const music = (await made(await listSetAside(w1()))).find((m) => m.preferenceId === MUSIC)!;
    expect(music.reason).toBe("replaced");
    expect(await markReplaced(w1(), MUSIC, MADE)).toMatchObject({ ok: false, code: "db" });
    expect((await made(await listSetAside(w1()))).find((m) => m.preferenceId === MUSIC)).toEqual(music);
    // The same preference set aside twice: the second is told, and the first stands.
    await made(await setAsidePreference(w2(), mine.id));
    expect(await setAsidePreference(w2(), mine.id)).toEqual({ ok: false, code: "invalid", error: SET_ASIDE_BUSY });
    await made(await putBackPreference(w2(), mine.id));
    expect(JSON.stringify(await made(await listSetAside(w1())))).toBe(before);
    expect(await made(await listSetAside(brand(U.A, W.WA)))).toEqual([]);
    // Taking back a mark that is not there says so and changes nothing; another brand's request does not reach this brand's mark.
    expect(await made(await putBackPreference(w2(), TOP))).toEqual({ id: TOP, was: false });
    expect(JSON.stringify(await made(await listSetAside(w1())))).toBe(before);
  });

  it("the table holds one mark for one preference, a replacement only for 'replaced', and nothing a session can reach", async () => {
    const insert = (over: Record<string, unknown>) => {
      const r = { preference_id: MUSIC, workspace_id: W.W1, user_id: U.O, reason: "removed", replaced_by: null, set_by: U.O, ...over };
      return db.query(`insert into public.editing_dna_set_aside (preference_id, workspace_id, user_id, reason, replaced_by, set_by) values ($1, $2, $3, $4, $5, $6)`, [r.preference_id, r.workspace_id, r.user_id, r.reason, r.replaced_by, r.set_by]);
    };
    await expect(insert({ preference_id: TOP })).rejects.toThrow(/editing_dna_set_aside_pkey/);
    await db.query(`delete from public.editing_dna_set_aside where preference_id = $1`, [MADE]);
    await expect(insert({ preference_id: MADE, reason: "replaced" })).rejects.toThrow(/editing_dna_set_aside_replacement/);
    await expect(insert({ preference_id: MADE, reason: "removed", replaced_by: TOP })).rejects.toThrow(/editing_dna_set_aside_replacement/);
    await expect(insert({ preference_id: MADE, reason: "replaced", replaced_by: MADE })).rejects.toThrow(/editing_dna_set_aside_not_itself/);
    await expect(insert({ preference_id: MADE, reason: "mood" })).rejects.toThrow();
    await expect(insert({ preference_id: MADE, workspace_id: W.W2 })).rejects.toThrow(/names a preference of its own brand/);
    await expect(insert({ preference_id: MADE, user_id: U.A })).rejects.toThrow(/names a preference of its own brand|names a brand and the owner of that brand/);
    await expect(db.query(`update public.editing_dna_set_aside set preference_id = $2 where preference_id = $1`, [TOP, MADE])).rejects.toThrow(/stays with its preference/);
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }, { role: "authenticated" as const, uid: U.A }]) {
      expect([JSON.stringify(who), (await refused(db, who, `select * from public.editing_dna_set_aside`)).refused]).toEqual([JSON.stringify(who), true]);
      expect((await refused(db, who, `insert into public.editing_dna_set_aside (preference_id, workspace_id, user_id, reason, set_by) values ($1, $2, $3, 'removed', $3)`, [MADE, W.W1, U.O])).refused).toBe(true);
      expect((await refused(db, who, `delete from public.editing_dna_set_aside`)).refused).toBe(true);
    }
    const granted = (await db.query(`select grantee from information_schema.role_table_grants where table_schema = 'public' and table_name = 'editing_dna_set_aside' and grantee in ('anon', 'authenticated', 'PUBLIC')`)).rows;
    expect(granted).toEqual([]);
    const rls = (await db.query<{ on: boolean }>(`select c.relrowsecurity as on from pg_class c where c.oid = 'public.editing_dna_set_aside'::regclass`)).rows[0];
    expect(rls.on).toBe(true);
    const may = (await db.query<{ anon: boolean; authed: boolean }>(`select has_function_privilege('anon', 'public.socia_dna_set_aside_own()', 'execute') as anon, has_function_privilege('authenticated', 'public.socia_dna_set_aside_own()', 'execute') as authed`)).rows[0];
    expect(may).toEqual({ anon: false, authed: false });
  });

  it("the file can be run again and nothing changes; a preference that is deleted takes its mark with it", async () => {
    const before = JSON.stringify((await db.query(`select * from public.editing_dna_set_aside order by preference_id`)).rows);
    await db.exec(readFileSync(join(process.cwd(), "supabase", "editing-dna-staging.sql"), "utf8"));
    expect(JSON.stringify((await db.query(`select * from public.editing_dna_set_aside order by preference_id`)).rows)).toBe(before);
    const temp = (await made(await createPreference(w2(), { ...stated, source: "TEST customer instruction in the editor", category: "captions", name: "TEST W2 temp", value: { captions: { placement: { slot: "bottom" } } } }))).id;
    await made(await resetPreference(w2(), temp));
    expect((await made(await listSetAside(w2()))).map((m) => m.preferenceId)).toContain(temp);
    await db.query(`delete from public.editing_preferences where id = $1`, [temp]);
    expect((await made(await listSetAside(w2()))).map((m) => m.preferenceId)).not.toContain(temp);
  });
});

describe("what the first review found, each held by a test", () => {
  const W3 = "cccccccc-3333-4000-8000-0000000000f3";
  const w3 = () => brand(U.O, W3);
  const pace = (min: number, max: number) => ({ pacing: { cutsPerMin: { min, max } } });
  const editor = (name: string, value: object, over: object = {}) => createPreference(w3(), { ...stated, source: "TEST customer instruction in the editor", category: "pacing", name, value, ...over } as Parameters<typeof createPreference>[1]);

  it("one project's instruction is not removed or changed from the brand's editing style, now or otherwise", async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST staging 3', false)`, [W3, U.O]);
    const project = await made(await createPreference(w3(), { kind: "temporary", confidence: "confirmed", source: "TEST instruction for one video", category: "pacing", name: "TEST this video fast", value: { pacing: { rhythm: "fast" } }, projectId: "99999999-5555-4000-8000-00000000bbbb", isSynthetic: true }));
    for (const opts of [{}, { applyNow: true }]) expect(await resetPreference(w3(), project.id, opts)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.oneProject });
    expect(await changePreference(w3(), project.id, { name: "TEST x" }, NOW, { applyNow: true })).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.oneProject });
    expect(await keepPreference(w3(), project.id)).toMatchObject({ ok: true });
    const still = await made(await getPreference(w3(), project.id));
    expect([still.status, still.version]).toEqual(["active", 1]);
    expect(await made(await listSetAside(w3()))).toEqual([]);
  });

  it("a preference set aside is not kept beside one made since about the same thing", async () => {
    const a = await made(await editor("TEST pace from the editor", pace(20, 30)));
    expect((await made(await resetPreference(w3(), a.id))).setAside).toBe(true);
    // With the first set aside, another about the same thing is accepted: it is checked against what stands.
    const b = await made(await addRange(w3(), { path: "pacing.cutsPerMin", min: 40, max: 50 }, NOW));
    expect(await keepPreference(w3(), a.id)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.keepCollides("Cuts a minute") });
    expect((await made(await listSetAside(w3()))).map((m) => m.preferenceId)).toEqual([a.id]);
    // With that one removed it can be kept.
    await made(await resetPreference(w3(), b.id));
    expect(await keepPreference(w3(), a.id)).toMatchObject({ ok: true });
    expect(await made(await listSetAside(w3()))).toEqual([]);
  });

  it("a copy that took a preference's place stays about the same thing, and is not removed while that would bring the original back beside something that contradicts it", async () => {
    const a = (await made(await listPreferences(w3()))).find((p) => p.name === "TEST pace from the editor")!;
    const copy = await made(await changeRange(w3(), a.id, { min: 25, max: 35 }, NOW));
    expect(await changePreference(w3(), copy.id, { value: { pacing: { rhythm: "fast" } } }, NOW)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.sameThing });
    expect(await changePreference(w3(), copy.id, { value: pace(26, 36) }, NOW)).toMatchObject({ ok: true });
    // The customer now says no to the very range the original holds: beside the copy that is no contradiction.
    const no = await made(await createPreference(w3(), { kind: "rejected", confidence: "confirmed", source: "TEST customer instruction in the editor", category: "pacing", name: "TEST not 20 to 30", value: pace(20, 30), isSynthetic: true }));
    expect(await resetPreference(w3(), copy.id)).toEqual({ ok: false, code: "invalid", error: STAGING_NOTES.bringsBack("TEST pace from the editor", "TEST not 20 to 30") });
    expect((await made(await getPreference(w3(), copy.id))).status).toBe("active");
    await made(await resetPreference(w3(), no.id, { applyNow: true }));
    expect((await made(await resetPreference(w3(), copy.id))).setAside).toBe(false);
  });

  it("two changes to one preference at the same moment: one is made, the other is told, and only one copy exists", async () => {
    const x = await made(await editor("TEST first shot from the editor", { pacing: { openingShotSec: { min: 1, max: 2 } } }));
    const both = await Promise.all([changeRange(w3(), x.id, { min: 2, max: 3 }, NOW), changeRange(w3(), x.id, { min: 3, max: 4 }, NOW)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    // The second is refused before it reads anything: the brand's one lock is held (the second review's fix).
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, code: "invalid", error: DECISION_BUSY });
    const copies = (await made(await listPreferences(w3()))).filter((p) => p.name === "TEST first shot from the editor" && p.source === DECISION_SOURCE.changed);
    expect(copies).toHaveLength(1);
    expect((await made(await listSetAside(w3()))).filter((m) => m.preferenceId === x.id)).toMatchObject([{ reason: "replaced", replacedBy: copies[0].id }]);
    // And a removal racing a change: whichever lost, there is one mark and at most one copy.
    const y = await made(await editor("TEST shot length from the editor", { pacing: { avgShotSec: { min: 1, max: 2 } } }));
    const race = await Promise.all([resetPreference(w3(), y.id), changeRange(w3(), y.id, { min: 2, max: 3 }, NOW)]);
    expect(race.some((r) => r.ok)).toBe(true);
    const yCopies = (await made(await listPreferences(w3()))).filter((p) => p.name === "TEST shot length from the editor" && p.source === DECISION_SOURCE.changed);
    const yMarks = (await made(await listSetAside(w3()))).filter((m) => m.preferenceId === y.id);
    expect(yMarks).toHaveLength(1);
    expect(yCopies.length).toBe(yMarks[0].reason === "replaced" ? 1 : 0);
  });

  it("a step that fails part way never leaves two values for one thing in use", async () => {
    const z = await made(await editor("TEST last third from the editor", { pacing: { ending: { cutsPerMin: { min: 10, max: 20 } } } }));
    const marks = async () => (await made(await listSetAside(w3()))).filter((m) => m.preferenceId === z.id);
    const copies = async () => (await made(await listPreferences(w3()))).filter((p) => p.name === z.name && p.id !== z.id);
    const locks = async () => (await db.query<{ n: number }>(`select count(*)::int as n from public.editing_dna_decision_lock`)).rows[0].n;
    const tried = (b: BrandCtx) => changeRange(b, z.id, { min: 12, max: 22 }, NOW).catch((e: Error) => ({ ok: false as const, code: "thrown", error: e.message }));
    // The copy cannot be made, the call itself failing: the mark is taken back and nothing changed.
    expect((await tried(failing(w3(), [["editing_preferences", "insert"]]))).ok).toBe(false);
    expect([await marks(), await copies(), await locks()]).toEqual([[], [], 0]);
    // The copy cannot be made, the store saying so: the same, and the answer is the store's own.
    expect(await tried(answering(w3(), "editing_preferences", "insert", "TEST no room"))).toMatchObject({ ok: false, code: "db", error: expect.stringMatching(/TEST no room$/) });
    expect([await marks(), await copies(), await locks()]).toEqual([[], [], 0]);
    // ...and the mark cannot be taken back either: the original is left set aside, which nobody asked for, and the answer says so.
    const stuck = await tried(failing(answering(w3(), "editing_preferences", "insert", "TEST no room"), [["editing_dna_set_aside", "delete"]]));
    expect(stuck).toMatchObject({ ok: false, error: expect.stringContaining(STAGING_NOTES.leftAside) });
    expect([await marks(), await copies(), await locks()]).toMatchObject([[{ reason: "removed" }], [], 0]);
    await made(await keepPreference(w3(), z.id));
    // The copy is made and the mark cannot be told what replaced it: the copy is removed, then the mark taken back,
    // and nothing changed.
    expect(await tried(failing(w3(), [["editing_dna_set_aside", "update"]]))).toEqual({ ok: false, code: "db", error: STAGING_NOTES.notLinked });
    expect([await marks(), (await copies()).filter((p) => p.status === "active"), await locks()]).toEqual([[], [], 0]);
    // ...and the copy cannot be removed either: the original stays set aside and the copy in use, so a cut under a
    // confirmed profile reads the copy and not the original. Never both. The answer says only part was saved.
    expect(await tried(failing(w3(), [["editing_dna_set_aside", "update"], ["editing_preferences", "update"]]))).toEqual({ ok: false, code: "db", error: STAGING_NOTES.halfDone });
    expect(await marks()).toMatchObject([{ reason: "removed" }]);
    expect((await copies()).filter((p) => p.status === "active")).toHaveLength(1);
    await ensureProfile(w3());
    await made(await confirmProfile(w3(), NOW));
    const { personal, k } = await cut(W3);
    expect(personal.governs).toBe("dna");
    expect(decided(k)["pacing.ending"]).toEqual({ cutsPerMin: { min: 12, max: 22 } });
    expect(k.pkg.decisions.find((d) => d.path === "pacing.ending")!.losers).toEqual([]);
    await clearConfirmation(w3());
    // A decision that failed, however it failed, gave the brand's lock back.
    expect(await locks()).toBe(0);
  });

  it("a profile is not confirmed on a preference that is set aside", async () => {
    const W4 = "cccccccc-4444-4000-8000-0000000000f4";
    const w4 = () => brand(U.O, W4);
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST staging 4', false)`, [W4, U.O]);
    await ensureProfile(w4());
    const only = await made(await createPreference(w4(), { ...stated, source: "TEST customer instruction in the editor", category: "pacing", name: "TEST only one", value: { pacing: { rhythm: "fast" } } }));
    await made(await resetPreference(w4(), only.id));
    expect(await confirmProfile(w4(), NOW)).toMatchObject({ ok: false, code: "invalid", error: NOTHING_TO_CONFIRM });
    await made(await keepPreference(w4(), only.id));
    expect((await confirmProfile(w4(), NOW)).ok).toBe(true);
  });
});

describe("what the second review found: two decisions for one brand never run at the same moment", () => {
  const W5 = "cccccccc-5555-4000-8000-0000000000f5";
  const w5 = () => brand(U.O, W5);
  const editor = (name: string, value: object) => createPreference(w5(), { ...stated, source: "TEST customer instruction in the editor", category: "pacing", name, value });
  const marksOf = async (id: string) => (await made(await listSetAside(w5()))).filter((m) => m.preferenceId === id);
  const activeCopies = async (name: string) => (await made(await listPreferences(w5()))).filter((p) => p.name === name && p.source === DECISION_SOURCE.changed && p.status === "active");
  const locks = async () => (await db.query<{ n: number }>(`select count(*)::int as n from public.editing_dna_decision_lock`)).rows[0].n;
  const BUSY = { ok: false, code: "invalid", error: DECISION_BUSY };
  beforeAll(async () => {
    await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST staging 5', false)`, [W5, U.O]);
    await ensureProfile(w5());
  });

  it("while one decision is being made every other decision for that brand is refused and changes nothing; another brand is not held up", async () => {
    const z = await made(await editor("TEST shot length, held", { pacing: { avgShotSec: { min: 1, max: 2 } } }));
    const other = await made(await editor("TEST length, held", { pacing: { durationSec: { min: 10, max: 20 } } }));
    const met: unknown[] = [];
    let elsewhere: unknown;
    // The change is stopped just before it makes its copy, and everything the screen can send arrives at that moment.
    const changed = await changeRange(during(w5(), "editing_preferences", "insert", async () => {
      met.push(
        await keepPreference(w5(), z.id), await changeRange(w5(), z.id, { min: 5, max: 6 }, NOW), await resetPreference(w5(), z.id), await resetPreference(w5(), z.id, { applyNow: true }),
        await changePreference(w5(), other.id, { name: "TEST renamed" }, NOW), await addRange(w5(), { path: "pacing.openingShotSec", min: 1, max: 2 }, NOW),
        await addPreference(w5(), { category: "color", name: "TEST warm", value: { color: { grade: "TEST warm" } } }, NOW), await decidePattern(w5(), "pacing.cutsPerMin", "confirm", NOW),
      );
      elsewhere = await keepPreference(w2(), TOP);
    }), z.id, { min: 2, max: 3 }, NOW);
    expect(met).toHaveLength(8);
    for (const r of met) expect(r).toEqual(BUSY);
    // The owner's other brand was answered on its own terms (the preference is not that brand's), not told to wait.
    expect(elsewhere).toMatchObject({ ok: false, code: "not_found" });
    // The change itself finished as if nothing else had been sent: one copy, one mark that names it, and nothing else made.
    const copy = await made(changed);
    expect((await activeCopies(z.name)).map((p) => p.id)).toEqual([copy.id]);
    expect(await marksOf(z.id)).toMatchObject([{ reason: "replaced", replacedBy: copy.id }]);
    expect((await made(await listPreferences(w5()))).filter((p) => p.status === "active").map((p) => p.name).sort()).toEqual([other.name, z.name, z.name].sort());
    // And the lock was given back: the next decision is made.
    expect(await locks()).toBe(0);
    expect((await resetPreference(w5(), copy.id)).ok).toBe(true);
    expect(await locks()).toBe(0);
  });

  it("the lock is the brand's, is given back only by who took it, and one left by a request that died is taken over after a while", async () => {
    const first = await made(await takeDecisionLock(w5()));
    expect(await takeDecisionLock(w5())).toEqual(BUSY);
    expect(await takeDecisionLock(w5(), Date.now() + DECISION_LOCK_MS - 5_000)).toEqual(BUSY);
    // The owner's other brand has its own.
    const theirs = await made(await takeDecisionLock(w2()));
    await made(await releaseDecisionLock(w2(), theirs.token));
    // Left for longer than a decision can take: the next request takes it over.
    const second = await made(await takeDecisionLock(w5(), Date.now() + DECISION_LOCK_MS + 5_000));
    expect(second.token).not.toBe(first.token);
    // The first holder, coming back late, does not give away the lock its successor now holds.
    await made(await releaseDecisionLock(w5(), first.token));
    expect(await takeDecisionLock(w5())).toEqual(BUSY);
    await made(await releaseDecisionLock(w5(), second.token));
    expect(await locks()).toBe(0);
    // Nobody takes a lock for a brand that is not theirs, or for no brand.
    expect(await takeDecisionLock(brand(U.A, W5))).toMatchObject({ ok: false, code: "not_found" });
    expect(await takeDecisionLock({ ...w5(), workspace: null } as BrandCtx)).toMatchObject({ ok: false, code: "no_brand" });
    expect(await locks()).toBe(0);
  });

  it("a preference whose copy was removed can be changed again: the mark its copy left holds nothing and is cleared", async () => {
    const x = await made(await editor("TEST first third, changed twice", { pacing: { opening: { cutsPerMin: { min: 20, max: 30 } } } }));
    const c1 = await made(await changeRange(w5(), x.id, { min: 30, max: 40 }, NOW));
    await made(await resetPreference(w5(), c1.id));
    // The mark is still there and names a copy that is gone; the preference stands again.
    expect(await marksOf(x.id)).toMatchObject([{ reason: "replaced", replacedBy: c1.id }]);
    expect((await row(w5(), x.id))!.setAside).toBeNull();
    const c2 = await made(await changeRange(w5(), x.id, { min: 40, max: 50 }, NOW));
    expect(await marksOf(x.id)).toMatchObject([{ reason: "replaced", replacedBy: c2.id }]);
    expect((await activeCopies(x.name)).map((p) => p.id)).toEqual([c2.id]);
    // The same for taking it out after its copy was removed.
    await made(await resetPreference(w5(), c2.id));
    expect((await made(await resetPreference(w5(), x.id))).setAside).toBe(true);
    expect(await marksOf(x.id)).toMatchObject([{ reason: "removed", replacedBy: null }]);
    await made(await keepPreference(w5(), x.id));
  });

  it("a take-back names the mark it was decided on and takes no other", async () => {
    const x = await made(await editor("TEST middle third, for marks", { pacing: { middle: { cutsPerMin: { min: 20, max: 30 } } } }));
    const copy = await made(await changeRange(w5(), x.id, { min: 30, max: 40 }, NOW));
    const before = await marksOf(x.id);
    expect(before).toMatchObject([{ reason: "replaced", replacedBy: copy.id }]);
    // Decided on a plain mark, or on a mark that named another replacement: this one is not taken.
    expect(await made(await putBackPreference(w5(), x.id, { reason: "removed" }))).toEqual({ id: x.id, was: false });
    expect(await made(await putBackPreference(w5(), x.id, { reason: "replaced", replacedBy: x.id }))).toEqual({ id: x.id, was: false });
    expect(await marksOf(x.id)).toEqual(before);
    // "Keep it" takes back only a plain mark: it refuses this one, and would not have taken it anyway.
    expect(await keepPreference(w5(), x.id)).toMatchObject({ ok: false, error: STAGING_NOTES.removeReplacement(copy.name) });
    expect(await made(await putBackPreference(w5(), x.id, { reason: "replaced", replacedBy: copy.id }))).toEqual({ id: x.id, was: true });
    expect(await marksOf(x.id)).toEqual([]);
    await made(await resetPreference(w5(), copy.id));
  });

  it("even with the lock taken away, two changes that meet over a mark left by a removed copy leave one copy (the reviewer's first case)", async () => {
    const x = await made(await editor("TEST cuts a minute, met twice", { pacing: { cutsPerMin: { min: 20, max: 30 } } }));
    const c1 = await made(await changeRange(w5(), x.id, { min: 30, max: 40 }, NOW));
    await made(await resetPreference(w5(), c1.id));
    const free = unlocked(w5());
    // B has read how things stand (the old mark) and is about to clear it; A runs from start to end; then B goes on.
    let a: Awaited<ReturnType<typeof changeRange>> | undefined;
    const b = await changeRange(during(free, "editing_dna_set_aside", "delete", async () => { a = await changeRange(free, x.id, { min: 40, max: 50 }, NOW); }), x.id, { min: 60, max: 70 }, NOW);
    const first = await made(a!);
    // B's clearing named the old mark, so it did not take A's finished one; B was then refused at the mark itself.
    expect(b).toEqual({ ok: false, code: "invalid", error: SET_ASIDE_BUSY });
    expect((await activeCopies(x.name)).map((p) => [p.id, p.value])).toEqual([[first.id, { pacing: { cutsPerMin: { min: 40, max: 50 } } }]]);
    expect(await marksOf(x.id)).toMatchObject([{ reason: "replaced", replacedBy: first.id }]);
    // Under a confirmed profile the cut has one value for it and nothing it had to choose against.
    await made(await confirmProfile(w5(), NOW));
    const { personal, k } = await cut(W5);
    expect(personal.governs).toBe("dna");
    expect(decided(k)["pacing.cutsPerMin"]).toEqual({ min: 40, max: 50 });
    expect(k.pkg.decisions.find((d) => d.path === "pacing.cutsPerMin")!.losers).toEqual([]);
    await clearConfirmation(w5());
  });

  it("even with the lock taken away, a preference kept while its replacement was being made leaves one of the two, not both (the reviewer's second case)", async () => {
    const y = await made(await editor("TEST first shot, kept meanwhile", { pacing: { openingShotSec: { min: 1, max: 2 } } }));
    const free = unlocked(w5());
    let kept: Awaited<ReturnType<typeof keepPreference>> | undefined;
    // The change has set the original aside and is about to make its copy; "Keep it" arrives and takes the mark back.
    const changed = await changeRange(during(free, "editing_preferences", "insert", async () => { kept = await keepPreference(free, y.id); }), y.id, { min: 3, max: 4 }, NOW);
    expect(kept).toMatchObject({ ok: true });
    // The copy had nothing left to take the place of: it was removed again, and the answer says nothing was changed.
    expect(changed).toEqual({ ok: false, code: "db", error: STAGING_NOTES.notLinked });
    expect([await marksOf(y.id), await activeCopies(y.name)]).toEqual([[], []]);
    await made(await confirmProfile(w5(), NOW));
    const { k } = await cut(W5);
    expect(decided(k)["pacing.openingShotSec"]).toEqual({ min: 1, max: 2 });
    expect(k.pkg.decisions.find((d) => d.path === "pacing.openingShotSec")!.losers).toEqual([]);
    await clearConfirmation(w5());
  });

  it("the lock's table is the server's alone and names a brand and its owner", async () => {
    const insert = (ws: string, owner: string) => db.query(`insert into public.editing_dna_decision_lock (workspace_id, user_id, token) values ($1, $2, gen_random_uuid())`, [ws, owner]);
    await expect(insert(W5, U.A)).rejects.toThrow(/names a brand and the owner of that brand/);
    await insert(W5, U.O);
    await expect(insert(W5, U.O)).rejects.toThrow(/editing_dna_decision_lock_pkey/);
    await db.query(`delete from public.editing_dna_decision_lock where workspace_id = $1`, [W5]);
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }, { role: "authenticated" as const, uid: U.A }]) {
      expect((await refused(db, who, `select * from public.editing_dna_decision_lock`)).refused).toBe(true);
      expect((await refused(db, who, `insert into public.editing_dna_decision_lock (workspace_id, user_id, token) values ($1, $2, gen_random_uuid())`, [W5, U.O])).refused).toBe(true);
      expect((await refused(db, who, `delete from public.editing_dna_decision_lock`)).refused).toBe(true);
    }
    const granted = (await db.query(`select grantee from information_schema.role_table_grants where table_schema = 'public' and table_name = 'editing_dna_decision_lock' and grantee in ('anon', 'authenticated', 'PUBLIC')`)).rows;
    expect(granted).toEqual([]);
    const facts = (await db.query<{ rls: boolean; anon: boolean; authed: boolean }>(`select (select c.relrowsecurity from pg_class c where c.oid = 'public.editing_dna_decision_lock'::regclass) as rls, has_function_privilege('anon', 'public.socia_dna_lock_own()', 'execute') as anon, has_function_privilege('authenticated', 'public.socia_dna_lock_own()', 'execute') as authed`)).rows[0];
    expect(facts).toEqual({ rls: true, anon: false, authed: false });
    // The file can be run again with a lock held, and the lock is as it was.
    await insert(W5, U.O);
    await db.exec(readFileSync(join(process.cwd(), "supabase", "editing-dna-staging.sql"), "utf8"));
    expect(await locks()).toBe(1);
    await db.query(`delete from public.editing_dna_decision_lock where workspace_id = $1`, [W5]);
    expect(await locks()).toBe(0);
  });
});
