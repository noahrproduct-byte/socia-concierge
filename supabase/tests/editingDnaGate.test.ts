// Who may see a brand's editing profile, with nothing of the decision stood in for: the real route
// (app/api/editing-dna/profile), the real gate (lib/editingDna/routeGate.ts), the real resolving of the person's
// brand and role (lib/context.ts), the real switch (lib/editingKnowledge/flag.ts through runDeps.enabled) and the
// real stores, on the real migrations (PGlite).
//
// Stubbed, and only these:
//   - the session cookie: @/lib/supabase/server createClient returns the signed-in person's database session,
//     wrapped by the real withPrivateTables; auth.getUser answers the id the test signs in as;
//   - @/lib/supabase/service createServiceClient returns the service role on the same database;
//   - the hourly limit (lib/rateLimit.ts), which has its own tests.
//
// The people (supabase/tests/seed.ts):
//   O    an owner on the account list, with brands W1 (default) and W2; AD is an Admin of W1, M a Member of W1
//   A    an owner who is not on the list, with brand WA

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { seed, U, W } from "./seed";

const h = vi.hoisted(() => ({ db: null as unknown as import("./harness").Db, uid: null as string | null, sql: [] as string[] }));

vi.mock("@/lib/supabase/server", async () => {
  const { pgClient } = await import("./pgClient");
  const { withPrivateTables } = await import("@/lib/supabase/privateTables");
  const client = async () => {
    const uid = h.uid;
    const session = uid ? pgClient(h.db, { role: "authenticated", uid }) : pgClient(h.db, { role: "anon" });
    const withAuth = Object.assign(session, { auth: { getUser: async () => ({ data: { user: uid ? { id: uid } : null }, error: null }) } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return withPrivateTables(withAuth as any, () => pgClient(h.db, { role: "service_role" }) as any);
  };
  return { createClient: client, getViewer: async () => { const supabase = await client(); return { supabase, user: h.uid ? { id: h.uid } : null }; } };
});
vi.mock("@/lib/supabase/service", async () => {
  const { pgClient } = await import("./pgClient");
  return { createServiceClient: () => pgClient(h.db, { role: "service_role" }), serviceConfigured: () => true };
});
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));

import { pgClient } from "./pgClient";
import { createPreference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { GET } from "@/app/api/editing-dna/profile/route";

let db: Db;
const svcCtx = (ownerId: string, wsId: string): BrandCtx => ({ client: pgClient(db, { role: "service_role" }) as never, ownerId, workspace: { id: wsId }, viewerId: ownerId });
const NAMES = { W1: "TEST W1 observed serif", WA: "TEST WA captions at the top", W2: "TEST W2 music low" };
/** Every statement the route's work sent to the database that names a Personal Editing DNA or editing knowledge table. */
const editingReads = () => h.sql.filter((s) => /editing_(dna|preferences|knowledge)/.test(s));

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
  const made = await Promise.all([
    createPreference(svcCtx(U.O, W.W1), { kind: "observed", confidence: "low", category: "typography", name: NAMES.W1, value: { typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } }, source: "TEST scan", observations: 1, isSynthetic: true }),
    createPreference(svcCtx(U.O, W.W2), { kind: "observed", confidence: "low", category: "audio", name: NAMES.W2, value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 1, isSynthetic: true }),
    createPreference(svcCtx(U.A, W.WA), { kind: "explicit", confidence: "confirmed", category: "captions", name: NAMES.WA, value: { captions: { placement: { slot: "top" } } }, source: "TEST customer instruction", isSynthetic: true }),
  ]);
  expect(made.map((m) => m.ok)).toEqual([true, true, true]);
  // Every statement from here on is kept, so a test can say what was and was not read.
  h.db = new Proxy(db, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (key !== "query" && key !== "exec") return typeof value === "function" ? value.bind(target) : value;
      return (sql: string, ...rest: unknown[]) => { h.sql.push(String(sql)); return (value as (...a: unknown[]) => unknown).call(target, sql, ...rest); };
    },
  });
}, 180_000);
beforeEach(() => { h.uid = null; h.sql.length = 0; vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

const ask = async (uid: string | null) => { h.uid = uid; h.sql.length = 0; const res = await GET(); return { status: res.status, body: await res.json() as { error?: string; profile?: { preferences: { name: string; standing: string; support: { path: string; level: string; says: string }[] }[] } } }; };

describe("who may see a brand's editing profile, on the real gate and the real switch", () => {
  it("a signed-out visitor is refused, and no editing table is read", async () => {
    const r = await ask(null);
    expect([r.status, r.body]).toEqual([401, { error: "Not signed in." }]);
    expect(editingReads()).toEqual([]);
  });

  it("with the server's master setting off, everyone signed in is answered 404 and no editing table is read, listed or not", async () => {
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("EDITING_KNOWLEDGE", value);
      for (const uid of [U.O, U.AD, U.M, U.A]) {
        const r = await ask(uid);
        expect([value, uid, r.status, r.body]).toEqual([value, uid, 404, { error: "Not found." }]);
        expect(editingReads(), `${value} ${uid}`).toEqual([]);
      }
    }
  });

  it("an owner who is not on the account list is answered 404, and nothing of their brand's profile is read", async () => {
    const r = await ask(U.A);
    expect([r.status, r.body]).toEqual([404, { error: "Not found." }]);
    expect(editingReads().filter((s) => /editing_dna|editing_preferences/.test(s))).toEqual([]);
  });

  it("on a listed account: the owner and an Admin see the brand's profile, a Member is refused before anything of it is read", async () => {
    for (const uid of [U.O, U.AD]) {
      const r = await ask(uid);
      expect([uid, r.status]).toEqual([uid, 200]);
      expect(r.body.profile!.preferences.map((p) => p.name)).toEqual([NAMES.W1]);
      // The statements are being kept: this is what a read of the profile looks like.
      for (const table of ["editing_knowledge_accounts", "editing_dna_profiles", "editing_dna_videos", "editing_preferences"]) expect(editingReads().some((s) => s.includes(table)), table).toBe(true);
    }
    const m = await ask(U.M);
    expect([m.status, m.body]).toEqual([403, { error: "Only the workspace owner or an admin can see this brand's editing style." }]);
    expect(editingReads().filter((s) => /editing_dna|editing_preferences/.test(s))).toEqual([]);
  });

  it("what comes back is the one brand's: nothing of the owner's other brand or of another account", async () => {
    const r = await ask(U.O);
    const shown = JSON.stringify(r.body);
    expect(shown).toContain(NAMES.W1);
    for (const other of [NAMES.W2, NAMES.WA, U.O, U.A, W.W1, W.W2, W.WA]) expect(shown).not.toContain(other);
  });

  it("through the route, what SOCIA only observed is not marked as set on a cut, even at a path a rule sets", async () => {
    const r = await ask(U.O);
    const p = r.body.profile!.preferences[0];
    expect([p.standing, p.support.map((s) => [s.path, s.level])]).toEqual(["observed", [["typography.font", "editor_only"]]]);
    expect(p.support[0].says).toBe("A rule sets this on a cut only from a preference the customer stated or confirmed. This one is what SOCIA observed and the customer has not confirmed, so no rule sets it. It can reach the editing model as knowledge, which is not the same as setting it.");
  });

  it("taking the account off the list answers 404 at the next ask", async () => {
    await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${U.O}'`);
    try { expect((await ask(U.O)).status).toBe(404); }
    finally { await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`); }
    expect((await ask(U.O)).status).toBe(200);
  });
});
