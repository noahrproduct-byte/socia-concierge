// What was asked of SOCIA on a video, and "Go back to before this" (lib/studioClips/askHistory.ts), on the real
// migrations (PGlite) through the editor's own save (lib/studioClips/server.ts). Everything is synthetic ("TEST").
// O owns the brand W1 and the cut; A is another owner.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

vi.mock("@/lib/studioClips/storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));

const model = vi.hoisted(() => ({ during: null as null | (() => Promise<unknown>), fail: false, out: {} as object }));
vi.mock("@/lib/studioClips/analysis", async (orig) => ({ ...(await orig<object>()), opportunityEdl: vi.fn(async () => { await model.during?.(); if (model.fail) throw new Error("TEST the model failed"); return { raw: structuredClone(model.out), model: "TEST" }; }) }));

import { FIXTURE_CLIPS, FIXTURE_OPP } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl } from "@/lib/studioClips/edl";
import { goBackBefore, markMotionRun, markQc, noteAsk, regenerateBuild, saveBuildEdl, storedBuild } from "@/lib/studioClips/server";
import type { AskEntry } from "@/lib/studioClips/askHistory";
import type { Edl } from "@/lib/studioClips/types";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const PROJ = "aaaaaaaa-8888-4000-8000-000000000001", BUILD = "bbbbbbbb-8888-4000-8000-000000000001", CLIP = "cccccccc-8888-4000-8000-000000000001";
const read = async (): Promise<{ edl: Edl; edl_history: Edl[] }> => (await db.query<{ edl: Edl; edl_history: Edl[] }>(`select edl, edl_history from public.studio_builds where id = $1`, [BUILD])).rows[0];
const entry = (id: string, over: Partial<AskEntry> = {}): AskEntry => ({ id, at: "2027-01-01T00:00:00.000Z", said: `TEST ${id}`, state: "done", done: ["did it"], left: [], ...over });
const ask = async (id: string, change: (e: Edl) => void) => { const e = (await read()).edl; change(e); return saveBuildEdl(svc, U.O, W.W1, BUILD, e, undefined, undefined, undefined, { ask: entry(id) }); };

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  const c = FIXTURE_CLIPS[0];
  const { edl } = validateEdl({ segments: [{ clipId: CLIP, in: 0.4, out: 6 }], caption: "first" } as never, [{ id: CLIP, position: 0, durationSec: c.durationSec, words: c.transcript?.words ?? null }] as never);
  await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST project', 'ready', $4::jsonb)`, [PROJ, U.O, W.W1, JSON.stringify({ opportunities: [{ ...FIXTURE_OPP, idx: 0, clipIds: [CLIP] }] })]);
  await db.query(`insert into public.studio_clips (id, project_id, user_id, workspace_id, position, fingerprint, name, mime, bytes, duration_s, width, height, frames, transcript, card, status)
    values ($1, $2, $3, $4, 0, 'f-ask', $5, 'video/mp4', 1, $6, 1080, 1920, '[]'::jsonb, $7::jsonb, $8::jsonb, 'ready')`, [CLIP, PROJ, U.O, W.W1, c.name, c.durationSec, c.transcript ? JSON.stringify(c.transcript) : null, JSON.stringify(c.card)]);
  await db.query(`insert into public.studio_builds (id, project_id, user_id, workspace_id, opportunity_idx, edl, guide) values ($1, $2, $3, $4, 0, $5::jsonb, '[]'::jsonb)`, [BUILD, PROJ, U.O, W.W1, JSON.stringify(edl)]);
}, 180_000);

describe("the history of requests on a stored cut", () => {
  it("a request is stored with the change it made, and an ordinary save keeps the list whatever the browser sends", async () => {
    const built = await ask("ask-test-1", (e) => { e.caption = "second"; });
    expect(built.edl.asks?.map((a) => [a.id, a.state])).toEqual([["ask-test-1", "done"]]);
    expect(built.askBack).toEqual(["ask-test-1"]);
    const mine = (await read()).edl;
    await saveBuildEdl(svc, U.O, W.W1, BUILD, { ...mine, caption: "by hand", asks: [entry("ask-forged")] });
    expect((await read()).edl.asks?.map((a) => a.id)).toEqual(["ask-test-1"]);
  });
  it("a request whose change isn't on the stored video is not kept as done", async () => {
    const built = await ask("ask-test-2", () => {});
    expect(built.edl.asks?.at(-1)).toMatchObject({ id: "ask-test-2", state: "nothing", done: [] });
  });
  it("one that changed nothing is noted without touching the cut or its earlier versions", async () => {
    const was = await read();
    await noteAsk(svc, U.O, W.W1, BUILD, entry("ask-test-3", { state: "nothing", done: [], left: ["no second song"] }));
    const now = await read();
    expect(now.edl_history).toHaveLength(was.edl_history.length);
    expect({ ...now.edl, asks: null }).toEqual({ ...was.edl, asks: null });
    expect(now.edl.asks?.at(-1)?.left).toEqual(["no second song"]);
  });
  it("another owner can neither note, nor go back, nor read it", async () => {
    await expect(noteAsk(svc, U.A, W.WA, BUILD, entry("ask-test-9", { state: "nothing" }))).rejects.toThrow("does not exist");
    await expect(goBackBefore(svc, U.A, W.WA, BUILD, "ask-test-1", "ask-back-9")).rejects.toThrow("does not exist");
  });
  it("goes back to just before a request, says so, and can be brought back", async () => {
    const back = await goBackBefore(svc, U.O, W.W1, BUILD, "ask-test-1", "ask-back-1");
    expect(back?.edl.caption).toBe("first");
    expect(back?.edl.asks?.at(-1)).toMatchObject({ id: "ask-back-1", state: "back", said: "TEST ask-test-1" });
    expect(back?.edl.asks).toHaveLength(4);
    const again = await goBackBefore(svc, U.O, W.W1, BUILD, "ask-back-1", "ask-back-2");
    expect(again?.edl.caption).toBe("by hand");
    const held = (await read()).edl;
    expect(await goBackBefore(svc, U.O, W.W1, BUILD, "ask-never", "ask-back-3")).toBeNull();
    expect((await read()).edl).toEqual(held);
  });
});

describe("a save whose reply was lost", () => {
  it("sent again, the request stays done and can still be gone back from", async () => {
    const e = { ...(await read()).edl, caption: "third" };
    await saveBuildEdl(svc, U.O, W.W1, BUILD, e, undefined, undefined, undefined, { ask: entry("ask-twice") });
    const again = await saveBuildEdl(svc, U.O, W.W1, BUILD, e, undefined, undefined, undefined, { ask: entry("ask-twice") });
    expect(again.edl.asks?.filter((a) => a.id === "ask-twice").map((a) => a.state)).toEqual(["done"]);
    expect(again.askBack).toContain("ask-twice");
  });
  it("nothing sent later rewrites a request on the list", async () => {
    await noteAsk(svc, U.O, W.W1, BUILD, entry("ask-twice", { said: "TEST other words", state: "nothing", done: [] }));
    await saveBuildEdl(svc, U.O, W.W1, BUILD, (await read()).edl, undefined, undefined, undefined, { ask: entry("ask-test-1", { said: "TEST other words" }) });
    await saveBuildEdl(svc, U.O, W.W1, BUILD, (await read()).edl, undefined, undefined, undefined, { ask: entry("ask-forged", { state: "back" }) });
    const asks = (await read()).edl.asks!;
    expect(asks.some((a) => a.said === "TEST other words" || a.id === "ask-forged")).toBe(false);
    expect(asks.find((a) => a.id === "ask-twice")?.state).toBe("done");
  });
  it("going back asked twice goes back once", async () => {
    const one = await goBackBefore(svc, U.O, W.W1, BUILD, "ask-twice", "ask-back-7"), held = (await read()).edl_history.length;
    const two = await goBackBefore(svc, U.O, W.W1, BUILD, "ask-twice", "ask-back-7");
    expect(two?.edl).toEqual(one?.edl);
    expect((await read()).edl_history).toHaveLength(held);
  });
});

/** The client, with something else written just before its first change of the cut. */
const interrupted = (meanwhile: () => Promise<unknown>) => {
  let todo: (() => Promise<unknown>) | null = meanwhile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const late = (q: any): any => new Proxy(q, { get: (t, k) => k === "then" ? (ok: never, no: never) => { const f = todo; todo = null; return (f ? f() : Promise.resolve()).then(() => t).then(ok, no); } : typeof t[k] === "function" ? (...a: unknown[]) => { const r = t[k](...a); return r === t ? late(t) : r; } : t[k] });
  return { rpc: svc.rpc, from: (table: string) => { const q = svc.from(table); return new Proxy(q, { get: (t, k) => k === "update" ? (v: unknown) => late(t.update(v)) : typeof t[k] === "function" ? t[k].bind(t) : t[k] }); } };
};

describe("an automatic step that lands between the read and the write", () => {
  const qc = (at: string) => ({ v: 1, at, looked: { frames: 1, sound: false }, fixes: [], left: [] }) as never;
  it("is kept by a request that changed nothing, and by going back", async () => {
    await noteAsk(interrupted(() => markMotionRun(svc, U.O, W.W1, BUILD, { state: "designed", at: "2027-01-01T01:00:00.000Z" })) as never, U.O, W.W1, BUILD, entry("ask-race-1", { state: "nothing", done: [] }));
    let e = (await read()).edl as Edl & { motionRun?: { at: string } };
    expect([e.motionRun?.at, e.asks?.at(-1)?.id]).toEqual(["2027-01-01T01:00:00.000Z", "ask-race-1"]);
    await goBackBefore(interrupted(() => markQc(svc, U.O, W.W1, BUILD, qc("2027-01-01T02:00:00.000Z"))) as never, U.O, W.W1, BUILD, "ask-back-7", "ask-back-8");
    e = (await read()).edl;
    expect([e.qc?.at, e.asks?.at(-1)?.id]).toEqual(["2027-01-01T02:00:00.000Z", "ask-back-8"]);
  });
});

describe("a save that started before a new cut landed", () => {
  it("is saved over the new cut, which stays in the history", async () => {
    const e = (await read()).edl, was = (await read()).edl_history.length;
    const late = interrupted(() => saveBuildEdl(svc, U.O, W.W1, BUILD, { ...e, caption: "the new cut" }, undefined, undefined, undefined, { ask: entry("ask-landed") }));
    await saveBuildEdl(late as never, U.O, W.W1, BUILD, { ...e, caption: "late save" });
    const row = await read();
    expect([row.edl.caption, row.edl_history.at(-1)?.caption, row.edl.asks?.at(-1)?.id, row.edl_history.length]).toEqual(["late save", "the new cut", "ask-landed", was + 2]);
  });
});

describe("the video cut again", () => {
  const acct = { ownerId: U.O, niche: null, brandName: null } as never;
  const remake = (id: string) => regenerateBuild(svc, { ownerId: U.O, wsId: W.W1, buildId: BUILD, directive: "asked", ask: "TEST shorter", acct, entry: entry(id) });
  it("says it is being made, keeps what was saved meanwhile, and has the request on it", async () => {
    model.out = { targetSec: { min: 1, max: 20 }, segments: [{ clipId: CLIP, in: 0.4, out: 3, role: "opener", note: "" }], text: [], enhance: [], cta: null, music: null, caption: "remade", notes: [] };
    let seen: Awaited<ReturnType<typeof storedBuild>> = null;
    model.during = async () => {
      seen = await storedBuild(svc, U.O, W.W1, BUILD);
      await expect(remake("ask-second")).rejects.toThrow("already making a new version");
      await saveBuildEdl(svc, U.O, W.W1, BUILD, { ...seen!.edl, caption: "saved meanwhile" });
    };
    const built = await remake("ask-cut-1");
    model.during = null;
    expect(seen!.remaking).toEqual({ said: "TEST ask-cut-1" });
    expect("remaking" in seen!.edl).toBe(false);
    expect([built.edl.asks?.at(-1)?.id, built.remaking]).toEqual(["ask-cut-1", undefined]);
    const row = await read();
    expect([row.edl.remaking, row.edl_history.at(-1)?.caption, row.edl_history.some((e) => e.remaking)]).toEqual([undefined, "saved meanwhile", false]);
    expect((await goBackBefore(svc, U.O, W.W1, BUILD, "ask-cut-1", "ask-back-5"))?.edl.caption).toBe("saved meanwhile");
  });
  it("two asked for at the same moment make one", async () => {
    let made = 0;
    model.during = async () => { made++; await new Promise((r) => setTimeout(r, 50)); };
    const both = await Promise.allSettled([remake("ask-pair-1"), remake("ask-pair-2")]);
    model.during = null;
    expect([made, both.filter((r) => r.status === "fulfilled").length]).toEqual([1, 1]);
  });
  it("one that fails leaves the video as it was and no longer being made", async () => {
    const was = await read();
    model.fail = true;
    await expect(remake("ask-cut-2")).rejects.toThrow("TEST the model failed");
    model.fail = false;
    expect(await read()).toEqual(was);
  });
  it("what was left of the request is added to the same entry", async () => {
    await regenerateBuild(svc, { ownerId: U.O, wsId: W.W1, buildId: BUILD, directive: "asked", ask: "TEST", acct, entry: entry("ask-cut-3", { state: "partly", done: ["cut"], left: ["the rest"] }) });
    const e = { ...(await read()).edl, caption: "and the rest" };
    const built = await saveBuildEdl(svc, U.O, W.W1, BUILD, e, undefined, undefined, undefined, { ask: entry("ask-cut-3", { done: ["cut", "graphic"] }) });
    expect(built.edl.asks?.filter((a) => a.id === "ask-cut-3")).toEqual([expect.objectContaining({ state: "done", done: ["cut", "graphic"], left: [] })]);
  });
});
