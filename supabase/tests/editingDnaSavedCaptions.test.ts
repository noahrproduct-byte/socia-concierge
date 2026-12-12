// lib/editingDna/savedStyleLoad.ts savedCaptionsFor on the real migrations (PGlite): whether a brand's saved video
// settings say something about captions, read where a cut reads them (retrieve.ts loadBrandDetail). A default brand's
// fields are on its owner's profile row, a second brand's on its workspace row; another owner's workspace and a
// database that refuses are not ok, and nothing throws. Every value is synthetic ("TEST").

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { savedCaptionsFor } from "@/lib/editingDna/savedStyleLoad";
import type { BrandCtx } from "@/lib/editingKnowledge/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const ctx = (owner: string, ws: string, client = svc): BrandCtx => ({ client, ownerId: owner, workspace: { id: ws }, viewerId: owner });
const style = (captions?: Record<string, unknown>) => JSON.stringify({ video: { brand: { style: { font: "montserrat", accent: "#5b4bd6", textBox: "none", ...(captions ? { captions } : {}) }, width: 1080, height: 1920 } } });

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 240_000);
afterEach(() => { vi.restoreAllMocks(); });

describe("savedCaptionsFor", () => {
  it("a default brand: read from the owner's profile row, whatever its workspace row holds", async () => {
    await db.query(`update public.profiles set brand_detail = $1::jsonb where user_id = $2`, [style({ position: "lower" }), U.O]);
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [style(), W.W1]);
    expect(await savedCaptionsFor(ctx(U.O, W.W1))).toEqual({ ok: true, data: true });
    await db.query(`update public.profiles set brand_detail = $1::jsonb where user_id = $2`, [style(), U.O]);
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [style({ highlight: "#ff0000" }), W.W1]);
    expect(await savedCaptionsFor(ctx(U.O, W.W1))).toEqual({ ok: true, data: false });
  });

  it("a second brand: read from its own workspace row, not the owner's profile", async () => {
    await db.query(`update public.profiles set brand_detail = $1::jsonb where user_id = $2`, [style({ box: true }), U.O]);
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [style(), W.W2]);
    expect(await savedCaptionsFor(ctx(U.O, W.W2))).toEqual({ ok: true, data: false });
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [style({ highlight: "#ff0000" }), W.W2]);
    expect(await savedCaptionsFor(ctx(U.O, W.W2))).toEqual({ ok: true, data: true });
  });

  it("nothing stored: false", async () => {
    await db.query(`update public.profiles set brand_detail = null where user_id = $1`, [U.A]);
    expect(await savedCaptionsFor(ctx(U.A, W.WA))).toEqual({ ok: true, data: false });
  });

  it("another owner's workspace: not ok, and that owner's settings are not read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.query(`update public.workspaces set brand_detail = $1::jsonb where id = $2`, [style({ position: "top" }), W.W2]);
    expect(await savedCaptionsFor(ctx(U.A, W.W2))).toMatchObject({ ok: false });
  });

  it("a database that refuses, or a context with no brand: not ok, and nothing throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "TEST refused" } }) }) }) }) }) };
    expect(await savedCaptionsFor(ctx(U.O, W.W2, refusing))).toMatchObject({ ok: false });
    const throwing = { from: () => { throw new Error("TEST down"); } };
    expect(await savedCaptionsFor(ctx(U.O, W.W2, throwing))).toMatchObject({ ok: false });
    expect(await savedCaptionsFor({ client: svc, ownerId: U.O, workspace: null, viewerId: U.O } as never)).toMatchObject({ ok: false });
    // A default brand whose profile read fails.
    const profileFails = { from: (t: string) => (t === "workspaces" ? svc.from(t) : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "TEST profile refused" } }) }) }) }) };
    expect(await savedCaptionsFor(ctx(U.O, W.W1, profileFails))).toMatchObject({ ok: false });
    // The function logs nothing itself (its caller does), and what it hands back holds no stored value.
    expect(err).not.toHaveBeenCalled();
    const said = await savedCaptionsFor(ctx(U.O, W.W1, profileFails));
    expect(JSON.stringify(said)).not.toMatch(/montserrat|#ff0000/);
  });
});
