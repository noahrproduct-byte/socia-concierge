// Editing knowledge account by account (supabase/editing-knowledge-rollout.sql, lib/editingKnowledge/flag.ts) on the
// real migrations (PGlite), with the service-role client SOCIA's server uses and the sessions a browser has.
//   A    a customer with one brand (WA), not listed
//   B    another customer (WB)
//   O    an owner with two brands (W1, W2), listed
//   AD   an Admin of W1; M a Member of W1
// Every preference is synthetic ("TEST", is_synthetic true). No model is called.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, rowsAs, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { editingKnowledgeFor } from "@/lib/editingKnowledge/flag";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { loadEditingKnowledgeAdmin } from "@/lib/editingKnowledge/admin";
import { createPreference, type BrandCtx } from "@/lib/editingKnowledge/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const session = (uid: string) => ({ role: "authenticated" as const, uid });

beforeAll(async () => {
  // The file runs once with every migration and once more on top (re-runnable); the first test runs it a third time
  // with the list holding O.
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["editing-knowledge-rollout.sql"] }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
  const o = (ws: string): BrandCtx => ({ client: pgClient(db, session(U.O)), ownerId: U.O, workspace: { id: ws } });
  const stated = { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true } as const;
  expect((await createPreference(o(W.W1), { ...stated, category: "pacing", name: "TEST W1 slow pacing", value: { pacing: { rhythm: "slow" } } }, "TEST")).ok).toBe(true);
  expect((await createPreference(o(W.W2), { ...stated, category: "pacing", name: "TEST W2 fast pacing", value: { pacing: { rhythm: "fast" } } }, "TEST")).ok).toBe(true);
}, 180_000);

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the account list in the database", () => {
  it("re-running the file keeps the table and its rows", async () => {
    await db.exec(readFileSync(join(process.cwd(), "supabase", "editing-knowledge-rollout.sql"), "utf8"));
    expect((await db.query(`select user_id from public.editing_knowledge_accounts`)).rows).toEqual([{ user_id: U.O }]);
  });

  it("no customer session can read it, add itself, change or empty it; signed out neither", async () => {
    for (const who of [session(U.A), session(U.O), session(U.M), { role: "anon" as const }]) {
      expect((await refused(db, who, `select * from public.editing_knowledge_accounts`)).refused).toBe(true);
      expect((await refused(db, who, `insert into public.editing_knowledge_accounts (user_id) values ($1)`, [U.A])).refused).toBe(true);
      expect((await refused(db, who, `update public.editing_knowledge_accounts set note = 'x'`)).refused).toBe(true);
      expect((await refused(db, who, `delete from public.editing_knowledge_accounts`)).refused).toBe(true);
    }
    // Through the API client a browser has, the same.
    const a = pgClient(db, session(U.A));
    expect((await a.from("editing_knowledge_accounts").select("user_id").eq("user_id", U.O).maybeSingle()).error).not.toBeNull();
    expect((await a.from("editing_knowledge_accounts").insert({ user_id: U.A })).error).not.toBeNull();
    expect((await db.query(`select user_id from public.editing_knowledge_accounts`)).rows).toEqual([{ user_id: U.O }]);
  });

  it("row level security is on with no policy, so even a granted role sees nothing without the service role", async () => {
    const [t] = (await db.query<{ rls: boolean }>(`select relrowsecurity as rls from pg_class where oid = 'public.editing_knowledge_accounts'::regclass`)).rows;
    expect(t.rls).toBe(true);
    expect((await db.query(`select 1 from pg_policies where tablename = 'editing_knowledge_accounts'`)).rows).toEqual([]);
    expect(await rowsAs(db, { role: "service_role" }, `select user_id from public.editing_knowledge_accounts`)).toEqual([{ user_id: U.O }]);
  });

  it("the profile's grant-only overrides are not a way in: a customer cannot write them either", async () => {
    // Recorded because the overrides were considered and not used (README "Rollout").
    expect((await refused(db, session(U.A), `update public.profiles set entitlement_overrides = '{"features":{}}'::jsonb where user_id = $1`, [U.A])).refused).toBe(true);
  });
});

describe("editingKnowledgeFor on the real tables", () => {
  it("off by default: EDITING_KNOWLEDGE unset, the listed owner is off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    expect(await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W1 })).toMatchObject({ on: false, reason: "master_off" });
  });

  it("the listed owner: on in both brands; a customer not listed while O is: off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect((await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W1 })).on).toBe(true);
    expect((await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W2 })).on).toBe(true);
    expect(await editingKnowledgeFor(svc, { ownerId: U.A, wsId: W.WA })).toMatchObject({ on: false, reason: "not_listed" });
    expect(await editingKnowledgeFor(svc, { ownerId: U.B, wsId: W.WB })).toMatchObject({ on: false, reason: "not_listed" });
  });

  it("a team member: on in the listed owner's brand (the context's owner is O), refused when the member is named as owner", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect((await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W1 })).on).toBe(true);
    expect(await editingKnowledgeFor(svc, { ownerId: U.M, wsId: W.W1 })).toMatchObject({ on: false, reason: "owner_mismatch" });
    // O listed, then O's id with A's brand: off, so O's listing reaches no other account's brand.
    expect(await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.WA })).toMatchObject({ on: false, reason: "owner_mismatch" });
  });

  it("a team member listed as an account of their own gets nothing in an unlisted owner's brand", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    await db.exec(`insert into public.workspace_members (workspace_id, user_id, role) values ('${W.WA}', '${U.M}', 'member') on conflict do nothing;
      insert into public.editing_knowledge_accounts (user_id) values ('${U.M}')`);
    try {
      // M working in A's brand: the context's owner is A (not listed).
      expect(await editingKnowledgeFor(svc, { ownerId: U.A, wsId: W.WA })).toMatchObject({ on: false, reason: "not_listed" });
    } finally {
      await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${U.M}'; delete from public.workspace_members where workspace_id = '${W.WA}' and user_id = '${U.M}'`);
    }
  });

  it("the kill switches take effect on the next check: remove one account, empty the list", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    try {
      await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${U.O}'`);
      expect(await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W1 })).toMatchObject({ on: false, reason: "not_listed" });
      await db.exec(`insert into public.editing_knowledge_accounts (user_id) values ('${U.O}'); delete from public.editing_knowledge_accounts`);
      expect((await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W1 })).on).toBe(false);
    } finally {
      await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account') on conflict do nothing`);
    }
    expect((await editingKnowledgeFor(svc, { ownerId: U.O, wsId: W.W1 })).on).toBe(true);
  });
});

describe("a cut's knowledge through the store", () => {
  const cut = (ownerId: string, wsId: string, client = pgClient(db, { role: "service_role" })) =>
    knowledgeForCut(
      { client, ownerId, wsId, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null },
      { ...storeDeps({ client, ownerId, workspace: { id: wsId } }, svc, { patternScope: null }), sequential: true },
      { svc, timeoutMs: 60_000 },
    );

  it("two brands of the listed owner each get only their own preferences, for the owner and for an Admin of W1", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const w1 = (await cut(U.O, W.W1, pgClient(db, session(U.O))))!;
    const w2 = (await cut(U.O, W.W2, pgClient(db, session(U.O))))!;
    expect(w1.block).toContain("TEST W1 slow pacing");
    expect(w1.block).not.toContain("TEST W2");
    expect(w2.block).toContain("TEST W2 fast pacing");
    expect(w2.block).not.toContain("TEST W1");
    // An Admin of W1 acts through the service role as the owner (lib/context.ts): the same.
    const ad = (await cut(U.O, W.W1))!;
    expect(ad.block).toContain("TEST W1 slow pacing");
    expect(ad.block).not.toContain("TEST W2");
  });

  it("an account that is not listed gets no knowledge", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    expect(await cut(U.A, W.WA, pgClient(db, session(U.A)))).toBeNull();
  });
});

describe("the admin page says, for the brand inspected, whether it is on and why", () => {
  const inputs = (workspace: string) => ({ workspace, format: null, platform: null, objective: null, prompt: null });

  it("on for O's brand, off for A's with the reason, and the list state even with the master switch off", async () => {
    vi.stubEnv("EDITING_KNOWLEDGE", "1");
    const o = await loadEditingKnowledgeAdmin(svc, inputs(W.W2), { sequential: true });
    if (!o.brand?.ok) throw new Error("no brand");
    expect(o.brand.data.access).toMatchObject({ on: true, reason: "listed" });
    expect(o.brand.data.listed).toEqual({ ok: true, data: true });
    const a = await loadEditingKnowledgeAdmin(svc, inputs(W.WA), { sequential: true });
    if (!a.brand?.ok) throw new Error("no brand");
    expect(a.brand.data.access).toMatchObject({ on: false, reason: "not_listed", why: expect.stringContaining("not on the editing knowledge account list") });
    expect(a.brand.data.listed).toEqual({ ok: true, data: false });
    vi.stubEnv("EDITING_KNOWLEDGE", "");
    const off = await loadEditingKnowledgeAdmin(svc, inputs(W.W1), { sequential: true });
    if (!off.brand?.ok) throw new Error("no brand");
    expect(off.brand.data.access).toMatchObject({ on: false, reason: "master_off" });
    expect(off.brand.data.listed).toEqual({ ok: true, data: true });
  });
});
