// The real things a run reaches for (lib/editingDna/runDeps.ts) on the real migrations (PGlite): the account
// switch as the product reads it, a paused brand, and whether Instagram is connected. Only the load of the media
// from Instagram is a stand-in: it would reach the network.
//   A    a customer with one brand (WA), not listed
//   O    an owner with two brands (W1, W2), listed; Instagram is connected in W1 only

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";

const snapshot = vi.fn();
vi.mock("@/lib/instagramSync", async (orig) => ({ ...(await orig<typeof import("@/lib/instagramSync")>()), getIgSnapshot: (...a: unknown[]) => snapshot(...a) }));
const { runDeps } = await import("@/lib/editingDna/runDeps");
const { pickUpRuns, startBrandRun, OFF_NOTE } = await import("@/lib/editingDna/runJob");
const { getProfile } = await import("@/lib/editingDna/store");

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const O1 = { ownerId: U.O, wsId: W.W1 };
const MEDIA = [{ id: "TEST-d00", media_type: "VIDEO", media_product_type: "REELS", timestamp: "2026-11-01T00:00:00.000Z", media_url: "https://scontent.cdninstagram.com/v/TEST-d00.mp4", like_count: 5, comments_count: 1, insights: { views: 100 } }];

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
}, 180_000);
const SNAP = { ig_user_id: "ig-o1", media: MEDIA, media_count: 1, last_synced_at: "2026-12-02T14:00:00.000Z" };
beforeEach(() => { snapshot.mockReset(); snapshot.mockResolvedValue(SNAP); vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("whether Personal Editing DNA is switched on for a brand, as the product reads it", () => {
  it("off for everyone while the server's master setting is off, listed or not", async () => {
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("EDITING_KNOWLEDGE", value);
      for (const b of [O1, { ownerId: U.O, wsId: W.W2 }, { ownerId: U.A, wsId: W.WA }]) expect(await runDeps(svc).enabled(b), `${value} ${b.wsId}`).toBe(false);
    }
  });

  it("on only for a brand whose owner is on the account list, asked as that owner", async () => {
    const deps = runDeps(svc);
    expect(await deps.enabled(O1)).toBe(true);
    expect(await deps.enabled({ ownerId: U.O, wsId: W.W2 })).toBe(true);
    expect(await deps.enabled({ ownerId: U.A, wsId: W.WA })).toBe(false);
    expect(await deps.enabled({ ownerId: U.B, wsId: W.WB })).toBe(false);
    // The listed owner named with someone else's brand, and someone else named with the listed owner's brand.
    expect(await deps.enabled({ ownerId: U.O, wsId: W.WA })).toBe(false);
    expect(await deps.enabled({ ownerId: U.A, wsId: W.W1 })).toBe(false);
  });

  it("taking the account off the list switches it off at the next ask", async () => {
    const deps = runDeps(svc);
    await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${U.O}'`);
    try { expect(await deps.enabled(O1)).toBe(false); }
    finally { await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`); }
    expect(await deps.enabled(O1)).toBe(true);
  });

  it("a brand paused by a plan change is off, while the owner's other brand stays on", async () => {
    const deps = runDeps(svc);
    await db.query(`update public.workspaces set plan_suspended_at = now() where id = $1`, [W.W2]);
    try {
      expect(await deps.enabled({ ownerId: U.O, wsId: W.W2 })).toBe(false);
      expect(await deps.enabled(O1)).toBe(true);
    } finally { await db.query(`update public.workspaces set plan_suspended_at = null where id = $1`, [W.W2]); }
  });

  it("a database that cannot be read is off", async () => {
    const broken = { from: () => { throw new Error("TEST no database"); } };
    expect(await runDeps(broken).enabled(O1)).toBe(false);
  });
});

describe("the brand's Instagram media", () => {
  it("connected: what SOCIA holds, with when it was read, asked for that owner and that brand", async () => {
    expect(await runDeps(svc).instagram(O1)).toEqual({ media: MEDIA, collectedAt: "2026-12-02T14:00:00.000Z" });
    expect(snapshot).toHaveBeenCalledWith(svc, U.O, W.W1);
  });

  it("not connected in this brand: null, and nothing is loaded, though the same owner has it connected in another", async () => {
    expect(await runDeps(svc).instagram({ ownerId: U.O, wsId: W.W2 })).toBeNull();
    // Another owner's connection is not this brand's either.
    expect(await runDeps(svc).instagram({ ownerId: U.O, wsId: W.WA })).toBeNull();
    expect(snapshot).not.toHaveBeenCalled();
  });

  it("a connection paused by a plan change counts as not connected", async () => {
    await db.query(`update public.instagram_connections set plan_suspended_at = now() where workspace_id = $1`, [W.W1]);
    try { expect(await runDeps(svc).instagram(O1)).toBeNull(); }
    finally { await db.query(`update public.instagram_connections set plan_suspended_at = null where workspace_id = $1`, [W.W1]); }
    expect(snapshot).not.toHaveBeenCalled();
  });

  it("could not be loaded is never null and never an empty list: it throws, whether the connection or the media failed", async () => {
    snapshot.mockResolvedValue(null);
    await expect(runDeps(svc).instagram(O1)).rejects.toThrow("Instagram is connected, but the account's media could not be loaded.");
    snapshot.mockRejectedValue(new Error("TEST Instagram did not answer"));
    await expect(runDeps(svc).instagram(O1)).rejects.toThrow("TEST Instagram did not answer");
    const refusing = { from: (table: string) => {
      if (table !== "instagram_connections") return svc.from(table);
      const refused = { data: null, error: { message: "TEST permission denied" } };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(refused).then(ok) : () => q) });
      return q;
    } };
    await expect(runDeps(refusing).instagram(O1)).rejects.toThrow(/could not be read: TEST permission denied/);
  });
});

describe("what the loader hands back is used only when it is this brand's, and whole", () => {
  it("another account's media is never taken as this brand's: the loader can fall back to the owner's other brand", async () => {
    // O's brand W2 gets a connection of its own; the loader, asked for W2, hands back W1's account.
    await db.query(`insert into public.instagram_connections (user_id, ig_user_id, username, access_token, workspace_id, is_active) values ($1, 'ig-o2', 'client_two', 'TEST-token-o2', $2, false)`, [U.O, W.W2]);
    try {
      await expect(runDeps(svc).instagram({ ownerId: U.O, wsId: W.W2 })).rejects.toThrow("The media that was loaded is not from this brand's Instagram account, so it is not used.");
      // A start does nothing with it, and a pick-up reads no file from it.
      const started = await startBrandRun(runDeps(svc), { ownerId: U.O, wsId: W.W2 }, U.O);
      expect(started).toMatchObject({ ok: false, code: "no_media" });
      const p = await getProfile({ client: svc, ownerId: U.O, workspace: { id: W.W2 } });
      expect(p.ok && p.data).toBeNull();
      // Its own account's media is taken.
      snapshot.mockResolvedValue({ ...SNAP, ig_user_id: "ig-o2" });
      expect(await runDeps(svc).instagram({ ownerId: U.O, wsId: W.W2 })).toMatchObject({ media: MEDIA });
      // A snapshot that names no account is not taken on trust.
      snapshot.mockResolvedValue({ ...SNAP, ig_user_id: null });
      await expect(runDeps(svc).instagram({ ownerId: U.O, wsId: W.W2 })).rejects.toThrow(/not from this brand's Instagram account/);
    } finally { await db.query(`delete from public.instagram_connections where workspace_id = $1`, [W.W2]); }
  });

  it("no posts loaded for an account that has posts is a failed load, not a brand with nothing to study", async () => {
    snapshot.mockResolvedValue({ ...SNAP, media: [], media_count: 37 });
    await expect(runDeps(svc).instagram(O1)).rejects.toThrow("The account has posts, but none could be loaded.");
    const started = await startBrandRun(runDeps(svc), O1, U.O);
    expect(started).toMatchObject({ ok: false, code: "no_media" });
    // An account with no posts at all really has nothing to study.
    for (const media_count of [0, null]) {
      snapshot.mockResolvedValue({ ...SNAP, media: [], media_count });
      expect(await runDeps(svc).instagram(O1)).toEqual({ media: [], collectedAt: SNAP.last_synced_at });
    }
  });
});

describe("the job and a start, with the real switch", () => {
  it("a start for an account that is not listed does nothing; for the listed one it lists the brand's videos", async () => {
    const off = await startBrandRun(runDeps(svc), { ownerId: U.A, wsId: W.WA }, U.A);
    expect(off).toMatchObject({ ok: false, code: "off" });
    expect(snapshot).not.toHaveBeenCalled();
    const p = await getProfile({ client: svc, ownerId: U.A, workspace: { id: W.WA } });
    expect(p.ok && p.data).toBeNull();
    const on = await startBrandRun(runDeps(svc), O1, U.O);
    expect(on.ok && on.data.started && [on.data.listed, on.data.toRead]).toEqual([1, 1]);
  });

  it("the account taken off the list while its run waits: the job stops the run and reads nothing of it", async () => {
    await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${U.O}'`);
    try {
      const read = vi.fn();
      const picked = await pickUpRuns({ ...runDeps(svc), read, now: () => new Date("2026-12-02T16:00:00.000Z") });
      expect(picked.map((x) => [x.brand.wsId, x.outcome])).toEqual([[W.W1, "stopped_off"]]);
      expect(read).not.toHaveBeenCalled();
      expect(snapshot).toHaveBeenCalledTimes(0);
      const p = await getProfile({ client: svc, ownerId: U.O, workspace: { id: W.W1 } });
      expect(p.ok && p.data && [p.data.analysisStatus, p.data.analysisError]).toEqual(["failed", OFF_NOTE]);
    } finally { await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`); }
  });
});
