// What was asked of SOCIA on a video, and "Go back to before this" (lib/studioClips/askHistory.ts), on the real
// migrations (PGlite) through the editor's own save (lib/studioClips/server.ts). Everything is synthetic ("TEST").
// O owns the brand W1 and the cut; A is another owner.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

vi.mock("@/lib/studioClips/storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));

import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl } from "@/lib/studioClips/edl";
import { goBackBefore, noteAsk, saveBuildEdl } from "@/lib/studioClips/server";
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
  await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST project', 'ready', '{}'::jsonb)`, [PROJ, U.O, W.W1]);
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
