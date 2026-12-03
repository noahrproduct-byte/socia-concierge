// What a person changed on a cut by hand, kept as evidence (lib/editingDna/feedbackStore.ts), on the real migrations
// (PGlite). The cut is saved through the editor's own save (lib/studioClips/server.ts saveBuildEdl) with real rows
// for the project, its clips and the cut, and the real account switch. Everything is synthetic ("TEST").
//   O    an owner on the account list, with brands W1 and W2; M is a Member of W1
//   A    an owner who is not on the list, with brand WA

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

vi.mock("@/lib/studioClips/storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));

import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { saveBuildEdl } from "@/lib/studioClips/server";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { listFeedback, noteEdit, type EditArgs } from "@/lib/editingDna/feedbackStore";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const id = (a: string, n: number) => `${a}-7777-4000-8000-${String(n).padStart(12, "0")}`;
const PROJ: Record<string, string> = { [W.W1]: id("aaaaaaaa", 1), [W.W2]: id("aaaaaaaa", 2), [W.WA]: id("aaaaaaaa", 3) };
const BUILD: Record<string, string> = { [W.W1]: id("bbbbbbbb", 1), [W.W2]: id("bbbbbbbb", 2), [W.WA]: id("bbbbbbbb", 3) };
const OWN_CUT = id("bbbbbbbb", 9);
const OWNER: Record<string, string> = { [W.W1]: U.O, [W.W2]: U.O, [W.WA]: U.A };
const clipIds = (ws: string) => [`${ws.slice(0, 8)}-${ws.slice(9, 13)}-4000-8000-0000000000c1`, `${ws.slice(0, 8)}-${ws.slice(9, 13)}-4000-8000-0000000000c2`];

/** The cut SOCIA made for a brand: two shots, captions, the default look. */
function firstCut(ws: string): Edl {
  const [a, b] = clipIds(ws);
  const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c, i) => ({
    id: [a, b][i], position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
    medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
  }));
  const { edl } = validateEdl({ segments: [{ clipId: a, in: 0.4, out: 4.6 }, { clipId: b, in: 1, out: 4.5 }], text: [], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  return edl;
}
/** The test database is slower than production under load: where a test needs the recorder to finish, it is given time. */
const PATIENT = { timeoutMs: 60_000 };
const stored = async (build: string): Promise<Edl> => (await db.query<{ edl: Edl }>(`select edl from public.studio_builds where id = $1`, [build])).rows[0].edl;
const rows = async (build?: string) => (await db.query<{ build_id: string; kind: string; path: string | null; from_value: { v: unknown }; to_value: { v: unknown }; changes: number; cut_round: number; cut_by: string; made_by: string; user_id: string; workspace_id: string }>(
  `select build_id, kind, path, from_value, to_value, changes, cut_round, cut_by, made_by, user_id, workspace_id from public.editing_dna_feedback ${build ? "where build_id = $1" : ""} order by cut_round, kind`, build ? [build] : [])).rows;
/** A hand save through the editor's own save, as the route makes it: the person changes the stored cut and saves. */
async function save(ws: string, change: (e: Edl) => void, viewer: string = OWNER[ws], build: string = BUILD[ws]) {
  const edited = await stored(build);
  change(edited);
  const noted: unknown[] = [];
  const saved = await saveBuildEdl(svc, OWNER[ws], ws, build, edited, async (s) => { noted.push(await noteEdit(svc, { ownerId: OWNER[ws], wsId: ws, viewerId: viewer, buildId: build, ...s }, PATIENT)); });
  return { saved, noted: noted[0] as Awaited<ReturnType<typeof noteEdit>> };
}

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
  for (const ws of Object.keys(PROJ)) {
    const owner = OWNER[ws];
    await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST project', 'ready', '{}'::jsonb)`, [PROJ[ws], owner, ws]);
    for (const [i, cid] of clipIds(ws).entries()) {
      const c = FIXTURE_CLIPS[i];
      await db.query(`insert into public.studio_clips (id, project_id, user_id, workspace_id, position, fingerprint, name, mime, bytes, duration_s, width, height, frames, transcript, card, status)
        values ($1, $2, $3, $4, $5, $6, $7, 'video/mp4', 1, $8, 1080, 1920, '[]'::jsonb, $9::jsonb, $10::jsonb, 'ready')`,
      [cid, PROJ[ws], owner, ws, c.position, `f-${cid}`, c.name, c.durationSec, c.transcript ? JSON.stringify(c.transcript) : null, JSON.stringify(c.card)]);
    }
    await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, 0, $5::jsonb, '[]'::jsonb)`, [BUILD[ws], PROJ[ws], owner, ws, JSON.stringify(firstCut(ws))]);
  }
  // The person's own edit of the same clips in W1 (the editor's own-cut index).
  await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide, model) values ($1, $2, $3, $4, -1, $5::jsonb, '[]'::jsonb, 'manual')`, [OWN_CUT, PROJ[W.W1], U.O, W.W1, JSON.stringify(firstCut(W.W1))]);
}, 180_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("recording is only for a brand Personal Editing DNA is switched on for", () => {
  const args = (over: Partial<EditArgs> = {}): EditArgs => {
    const before = firstCut(W.W1); const after = firstCut(W.W1); after.style!.font = "anton";
    return { ownerId: U.O, wsId: W.W1, viewerId: U.O, buildId: BUILD[W.W1], cutBy: "socia", before, after, ...over };
  };
  /** A client that may read only the account switch's two tables. */
  const switchOnly = () => ({ rpc: svc.rpc.bind(svc), from: (table: string) => { if (table === "editing_dna_feedback") throw new Error("TEST the feedback table must not be touched"); return svc.from(table); } });
  /** A client that must not be used at all. */
  const untouched = { rpc: () => { throw new Error("TEST nothing may be read"); }, from: () => { throw new Error("TEST nothing may be read"); } };

  it("with the server's setting off nothing at all is read or written, listed or not", async () => {
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("EDITING_KNOWLEDGE", value);
      expect(await noteEdit(untouched, args()), value).toEqual({ outcome: "off", inserted: 0, updated: 0, deleted: 0 });
    }
    // Not even the server's own access is made.
    const make = vi.fn(() => svc);
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    expect((await noteEdit(make, args())).outcome).toBe("off");
    expect(make).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it("a save is never kept waiting on the recorder: a database that does not answer is 'late' within the limit, for a listed or an unlisted account", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? () => new Promise(() => {}) : () => q) });
    const hung = { rpc: () => q, from: () => q };
    for (const who of [args(), args({ ownerId: U.A, wsId: W.WA, viewerId: U.A, buildId: BUILD[W.WA] })]) {
      const started = Date.now();
      expect(await noteEdit(hung, who, { timeoutMs: 60 })).toEqual({ outcome: "late", inserted: 0, updated: 0, deleted: 0 });
      expect(Date.now() - started).toBeLessThan(1000);
    }
    const make = vi.fn(() => hung);
    expect((await noteEdit(make, args(), { timeoutMs: 40 })).outcome).toBe("late");
    expect(make).toHaveBeenCalledTimes(1);
    expect(await rows()).toEqual([]);
  });

  it("an account that is not on the list, no brand, nobody named, no server access: nothing is recorded and the feedback table is not touched", async () => {
    const before = firstCut(W.WA); const after = firstCut(W.WA); after.style!.font = "anton";
    expect((await noteEdit(switchOnly(), { ownerId: U.A, wsId: W.WA, viewerId: U.A, buildId: BUILD[W.WA], cutBy: "socia", before, after })).outcome).toBe("off");
    // The listed owner named with someone else's brand, and the other way round.
    expect((await noteEdit(switchOnly(), args({ wsId: W.WA }))).outcome).toBe("off");
    expect((await noteEdit(switchOnly(), args({ ownerId: U.A }))).outcome).toBe("off");
    for (const over of [{ wsId: null }, { wsId: undefined }, { viewerId: null }, { viewerId: "" }, { ownerId: "" }, { buildId: "" }]) expect((await noteEdit(untouched, args(over))).outcome, JSON.stringify(over)).toBe("off");
    expect((await noteEdit(null, args())).outcome).toBe("off");
    // With the real access too: a save with nobody named is not tried and refused, it is not recorded at all.
    for (const viewerId of [null, undefined, ""]) expect(await noteEdit(svc, args({ viewerId })), String(viewerId)).toEqual({ outcome: "off", inserted: 0, updated: 0, deleted: 0 });
    expect(await rows()).toEqual([]);
    // And a real hand save in the unlisted brand saves the cut and records nothing.
    const r = await save(W.WA, (e) => { e.style!.font = "anton"; });
    expect([r.noted.outcome, (await stored(BUILD[W.WA])).style!.font, (await rows()).length]).toEqual(["off", "anton", 0]);
  });
});

describe("what a hand save records, through the editor's own save", () => {
  it("the first change to a thing is kept with the state it had, who made the cut, which making it is, and who changed it", async () => {
    const r = await save(W.W1, (e) => { e.style!.font = "anton"; }, U.M);
    expect(r.noted).toEqual({ outcome: "recorded", inserted: 1, updated: 0, deleted: 0 });
    expect((await stored(BUILD[W.W1])).style!.font).toBe("anton");
    expect(await rows(BUILD[W.W1])).toEqual([{ build_id: BUILD[W.W1], kind: "font", path: "typography.font", from_value: { v: DEFAULT_STYLE.font }, to_value: { v: "anton" }, changes: 1, cut_round: 0, cut_by: "socia", made_by: U.M, user_id: U.O, workspace_id: W.W1 }]);
  });

  it("changed again, only where it is now moves; several things in one save are one row each; a save that changes none of them records nothing", async () => {
    const again = await save(W.W1, (e) => { e.style!.font = "playfair"; e.style!.captions.position = "top"; e.segments[1].transition = "fade"; });
    expect(again.noted).toEqual({ outcome: "recorded", inserted: 2, updated: 1, deleted: 0 });
    expect((await rows(BUILD[W.W1])).map((r) => [r.kind, r.from_value.v, r.to_value.v, r.changes, r.made_by])).toEqual([
      ["caption_position", DEFAULT_STYLE.captions.position, "top", 1, U.O],
      ["font", DEFAULT_STYLE.font, "playfair", 2, U.O],
      ["transitions", { cut: 1 }, { fade: 1 }, 1, U.O],
    ]);
    const none = await save(W.W1, (e) => { e.caption = "TEST another caption"; });
    expect(none.noted).toEqual({ outcome: "nothing", inserted: 0, updated: 0, deleted: 0 });
    expect((await stored(BUILD[W.W1])).caption).toBe("TEST another caption");
    expect((await rows(BUILD[W.W1])).length).toBe(3);
  });

  it("put back where it started, the record goes: in the end the person did not change it", async () => {
    const back = await save(W.W1, (e) => { e.style!.font = DEFAULT_STYLE.font; });
    expect(back.noted).toEqual({ outcome: "recorded", inserted: 0, updated: 0, deleted: 1 });
    expect((await rows(BUILD[W.W1])).map((r) => r.kind)).toEqual(["caption_position", "transitions"]);
  });

  it("a change to a cut SOCIA has made again is a change to that making: earlier records stay as they were", async () => {
    await db.query(`update public.studio_builds set regenerations = 1, edl = $2::jsonb where id = $1`, [BUILD[W.W1], JSON.stringify(firstCut(W.W1))]);
    const r = await save(W.W1, (e) => { e.style!.captions.position = "middle"; });
    expect(r.noted).toEqual({ outcome: "recorded", inserted: 1, updated: 0, deleted: 0 });
    expect((await rows(BUILD[W.W1])).map((x) => [x.cut_round, x.kind, x.from_value.v, x.to_value.v])).toEqual([
      [0, "caption_position", DEFAULT_STYLE.captions.position, "top"], [0, "transitions", { cut: 1 }, { fade: 1 }],
      [1, "caption_position", DEFAULT_STYLE.captions.position, "middle"],
    ]);
  });

  it("a change to the person's own edit says the cut was theirs", async () => {
    const r = await save(W.W1, (e) => { e.style!.textBox = "dark"; }, U.O, OWN_CUT);
    expect(r.noted.outcome).toBe("recorded");
    expect((await rows(OWN_CUT)).map((x) => [x.kind, x.cut_by, x.to_value.v])).toEqual([["text_background", "person", "dark"]]);
  });
});

describe("recording never gets in the way of the save", () => {
  it("when the record cannot be written the cut is saved all the same, and the reason goes to the server log only", async () => {
    const failing = { rpc: svc.rpc.bind(svc), from: (table: string) => {
      if (table !== "editing_dna_feedback") return svc.from(table);
      const gone = { data: null, error: { message: "TEST relation editing_dna_feedback does not exist" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) });
      return q;
    } };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const edited = await stored(BUILD[W.W2]); edited.style!.font = "anton";
      let noted: unknown = null;
      const saved = await saveBuildEdl(svc, U.O, W.W2, BUILD[W.W2], edited, async (s) => { noted = await noteEdit(failing, { ownerId: U.O, wsId: W.W2, viewerId: U.O, buildId: BUILD[W.W2], ...s }, PATIENT); });
      expect(noted).toEqual({ outcome: "failed", inserted: 0, updated: 0, deleted: 0 });
      expect([saved.edl.style!.font, (await stored(BUILD[W.W2])).style!.font]).toEqual(["anton", "anton"]);
      expect(String(spy.mock.calls[0])).toContain("TEST relation editing_dna_feedback does not exist");
      // A follow-up that throws outright does not undo or fail the save either.
      const next = await stored(BUILD[W.W2]); next.style!.font = "playfair";
      const again = await saveBuildEdl(svc, U.O, W.W2, BUILD[W.W2], next, () => { throw new Error("TEST the follow-up blew up"); });
      expect([again.edl.style!.font, (await stored(BUILD[W.W2])).style!.font]).toEqual(["playfair", "playfair"]);
    } finally { spy.mockRestore(); }
    expect(await rows(BUILD[W.W2])).toEqual([]);
  });

  it("when what is already kept cannot be read, nothing is written on a guess", async () => {
    // Reading the table fails; writing to it would work.
    const blind = { rpc: svc.rpc.bind(svc), from: (table: string) => {
      const real = svc.from(table);
      if (table !== "editing_dna_feedback") return real;
      const gone = { data: null, error: { message: "TEST the read failed" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) });
      return new Proxy(real, { get: (t, k) => (k === "select" ? () => q : Reflect.get(t, k).bind(t)) });
    } };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const before = firstCut(W.W2); const after = firstCut(W.W2); after.style!.captions.position = "top";
      expect(await noteEdit(blind, { ownerId: U.O, wsId: W.W2, viewerId: U.O, buildId: BUILD[W.W2], cutBy: "socia", before, after }, PATIENT)).toEqual({ outcome: "failed", inserted: 0, updated: 0, deleted: 0 });
    } finally { spy.mockRestore(); }
    expect(await rows(BUILD[W.W2])).toEqual([]);
  });

  it("a save the database refuses is a failed save: it is not followed up and nothing is recorded", async () => {
    const refusing = { rpc: svc.rpc.bind(svc), storage: svc.storage, from: (table: string) => {
      const real = svc.from(table);
      if (table !== "studio_builds") return real;
      const refusedWrite = { data: null, error: { message: "TEST the cut could not be written" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(refusedWrite).then(ok) : () => q) });
      return new Proxy(real, { get: (t, k) => (k === "update" ? () => q : Reflect.get(t, k).bind(t)) });
    } };
    const was = (await stored(BUILD[W.W2])).style!.font;
    const edited = await stored(BUILD[W.W2]); edited.style!.font = was === "anton" ? "playfair" : "anton";
    const called = vi.fn();
    await expect(saveBuildEdl(refusing as never, U.O, W.W2, BUILD[W.W2], edited, called)).rejects.toMatchObject({ message: "TEST the cut could not be written" });
    expect(called).not.toHaveBeenCalled();
    expect((await stored(BUILD[W.W2])).style!.font).toBe(was);
    expect(await rows(BUILD[W.W2])).toEqual([]);
  });

  it("a save that fails records nothing: the follow-up is told only of a save that happened", async () => {
    const called = vi.fn();
    await expect(saveBuildEdl(svc, U.O, W.W2, id("bbbbbbbb", 404), firstCut(W.W2), called)).rejects.toThrow("does not exist");
    // Another brand's cut asked for from W2 is not found either.
    await expect(saveBuildEdl(svc, U.O, W.W2, BUILD[W.W1], firstCut(W.W1), called)).rejects.toThrow("does not exist");
    expect(called).not.toHaveBeenCalled();
  });
});

describe("what is kept is the brand's own, and the server's only", () => {
  it("a brand reads its own records and no other's, newest first, within the limit", async () => {
    const w1 = await listFeedback(svc, { ownerId: U.O, wsId: W.W1 });
    expect(w1.ok && w1.data.map((r) => r.buildId).every((b) => b === BUILD[W.W1] || b === OWN_CUT)).toBe(true);
    expect(w1.ok && w1.data.length).toBe(4);
    expect(w1.ok && w1.data[0]).toMatchObject({ kind: "text_background", cutBy: "person", from: DEFAULT_STYLE.textBox, to: "dark", changes: 1, madeBy: U.O, path: "typography.background" });
    for (const other of [{ ownerId: U.O, wsId: W.W2 }, { ownerId: U.A, wsId: W.WA }, { ownerId: U.A, wsId: W.W1 }, { ownerId: U.O, wsId: W.WA }]) {
      const r = await listFeedback(svc, other);
      expect(r.ok && r.data, JSON.stringify(other)).toEqual([]);
    }
    const two = await listFeedback(svc, { ownerId: U.O, wsId: W.W1 }, 2);
    expect(two.ok && two.data.length).toBe(2);
  });

  it("no signed-in or signed-out session can read or write the table, whoever they are", async () => {
    for (const who of [{ role: "anon" as const }, { role: "authenticated" as const, uid: U.O }, { role: "authenticated" as const, uid: U.M }, { role: "authenticated" as const, uid: U.A }]) {
      const read = await refused(db, who, `select * from public.editing_dna_feedback`);
      expect([JSON.stringify(who), read.refused || read.rows === 0]).toEqual([JSON.stringify(who), true]);
      const write = await refused(db, who, `insert into public.editing_dna_feedback (workspace_id, user_id, build_id, cut_by, kind, from_value, to_value, made_by) values ($1, $2, $3, 'socia', 'font', '{"v":"a"}', '{"v":"b"}', $2)`, [W.W1, U.O, BUILD[W.W1]]);
      expect([JSON.stringify(who), write.refused]).toEqual([JSON.stringify(who), true]);
      expect((await refused(db, who, `delete from public.editing_dna_feedback`)).rows).toBe(0);
    }
    expect((await rows()).length).toBe(4);
  });

  it("the database refuses a row for the wrong owner, an unknown kind, a change that is none, and a second row for the same thing on the same cut", async () => {
    const insert = (cols: Record<string, unknown>) => {
      const row = { workspace_id: W.W1, user_id: U.O, build_id: BUILD[W.W1], cut_round: 5, cut_by: "socia", kind: "font", from_value: '{"v":"a"}', to_value: '{"v":"b"}', made_by: U.O, ...cols };
      const keys = Object.keys(row);
      return db.query(`insert into public.editing_dna_feedback (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row));
    };
    await expect(insert({ user_id: U.A })).rejects.toThrow(/names a brand and the owner of that brand/);
    await expect(insert({ kind: "mood" })).rejects.toThrow();
    await expect(insert({ cut_by: "robot" })).rejects.toThrow();
    await expect(insert({ to_value: '{"v":"a"}' })).rejects.toThrow();
    await expect(insert({ from_value: '"a"' })).rejects.toThrow();
    await expect(insert({ cut_round: -1 })).rejects.toThrow();
    await insert({});
    await expect(insert({})).rejects.toThrow(/editing_dna_feedback_one_per_thing/);
    await db.query(`delete from public.editing_dna_feedback where cut_round = 5`);
  });

  it("deleting a cut takes its records with it, and no other cut's", async () => {
    expect((await rows(OWN_CUT)).length).toBe(1);
    await db.query(`delete from public.studio_builds where id = $1`, [OWN_CUT]);
    expect(await rows(OWN_CUT)).toEqual([]);
    expect((await rows(BUILD[W.W1])).length).toBe(3);
  });
});
