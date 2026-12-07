// Personal Editing DNA, slice "kinds", step 1B, on the real migrations (PGlite): supabase/editing-dna-kinds.sql lets a
// preference's formats hold exactly one entry "kind:<key>" for one of the brand's own kinds of video. Before the file,
// the database refuses every kind entry; after it, exactly one well-formed entry is accepted and everything else
// that is not the ten fixed formats is refused. Through the store (lib/editingKnowledge/store.ts), with an owner's own
// session, the history keeps the scope. Every row is synthetic ("TEST"). No SQL here runs anywhere but PGlite.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { KINDS_NOT_ON } from "@/lib/editingKnowledge/kindsFlag";
import { createPreference, listHistory, listPreferences, updatePreference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { FORMATS } from "@/lib/editingKnowledge/style";

// A kind entry can be written only while this is on (kindScope.ts kindsOn); it is set nowhere outside tests.
beforeEach(() => { vi.stubEnv("EDITING_DNA_KINDS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

const KINDS = "editing-dna-kinds.sql";
const insert = (formats: string[]) => [
  `insert into public.editing_preferences (user_id, workspace_id, category, name, value, formats, kind, source, confidence)
   values ($1, $2, 'pacing', 'TEST kind scope', '{"pacing": {"rhythm": "slow"}}'::jsonb, $3::text[], 'explicit', 'TEST', 'confirmed')`,
  [U.A, W.WA, formats],
] as const;
const asOwner = { role: "authenticated" as const, uid: U.A };
const asService = { role: "service_role" as const };

describe("editing-dna-kinds.sql: before it runs", () => {
  let before: Db;
  beforeAll(async () => {
    ({ db: before } = await freshDatabase({ before: { "security-hardening.sql": seed }, stopBefore: KINDS }));
  }, 180_000);

  it("the existing check refuses every kind entry and accepts the fixed formats", async () => {
    const [sql] = insert([]);
    expect((await refused(before, asService, sql, [U.A, W.WA, ["kind:recipes"]])).error).toMatch(/editing_preferences_formats_check/);
    expect((await refused(before, asOwner, sql, [U.A, W.WA, ["kind:recipes"]])).error).toMatch(/editing_preferences_formats_check/);
    expect((await refused(before, asOwner, sql, [U.A, W.WA, ["restaurant", "pov"]])).refused).toBe(false);
  });

  it("the store's write of a kind-scoped preference is refused by the database with the constraint named", async () => {
    const ctx: BrandCtx = { client: pgClient(before, asService), ownerId: U.A, workspace: { id: W.WA }, viewerId: U.A };
    const r = await createPreference(ctx, { category: "pacing", name: "TEST recipes pacing", value: { pacing: { rhythm: "slow" } }, formats: ["kind:recipes"], kind: "explicit", confidence: "confirmed", source: "TEST", isSynthetic: true });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("db");
      expect(r.error).toMatch(/editing_preferences_formats_check/);
    }
  });
});

describe("editing-dna-kinds.sql: after it runs", () => {
  let db: Db;
  beforeAll(async () => {
    // Every migration, then the kinds file and editing-knowledge.sql once more: neither run undoes the other.
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: [KINDS, "editing-knowledge.sql"] }));
  }, 180_000);

  it("the file names the ten fixed formats of the code, in the code's order, and keeps the constraint's name", async () => {
    const sql = readFileSync(join(process.cwd(), "supabase", KINDS), "utf8");
    const listed = sql.match(/array\[([^\]]+)\]::text\[\]/)![1].split(",").map((s) => s.trim().replace(/^'|'$/g, ""));
    expect(listed).toEqual([...FORMATS]);
    const ek = readFileSync(join(process.cwd(), "supabase", "editing-knowledge.sql"), "utf8");
    const old = ek.match(/editing_preferences_formats_check check \(formats <@ array\s*\[([^\]]+)\]/)![1].split(",").map((s) => s.trim().replace(/^'|'$/g, ""));
    expect(listed).toEqual(old);
    const cons = await db.query<{ n: number }>(`select count(*)::int as n from pg_constraint where conname = 'editing_preferences_formats_check'`);
    expect(cons.rows[0].n).toBe(1);
  });

  it("re-running editing-knowledge.sql after it leaves the new check in place", async () => {
    const [sql] = insert([]);
    expect((await refused(db, asOwner, sql, [U.A, W.WA, ["kind:recipes"]])).refused).toBe(false);
  });

  it("accepts exactly one kind entry, with an owner's own session and with the service role", async () => {
    const [sql] = insert([]);
    for (const who of [asOwner, asService]) {
      expect((await refused(db, who, sql, [U.A, W.WA, ["kind:recipes"]])).refused).toBe(false);
      expect((await refused(db, who, sql, [U.A, W.WA, ["kind:x"]])).refused).toBe(false);
      expect((await refused(db, who, sql, [U.A, W.WA, [`kind:${"é".repeat(160)}`]])).refused).toBe(false);
    }
  });

  it("still accepts everything the old check did", async () => {
    const [sql] = insert([]);
    for (const formats of [[], ["restaurant"], [...FORMATS]]) expect((await refused(db, asOwner, sql, [U.A, W.WA, formats])).refused).toBe(false);
  });

  it("refuses kind: alone, two kinds, a kind beside a fixed format, an over-long key and anything else", async () => {
    const [sql] = insert([]);
    const bad: string[][] = [
      ["kind:"], ["kind:recipes", "kind:vlogs"], ["kind:recipes", "kind:recipes"], ["kind:recipes", "restaurant"], ["restaurant", "kind:recipes"],
      [`kind:${"a".repeat(161)}`], [`kind:${"é".repeat(161)}`], ["KIND:recipes"], ["recipes"], ["kind"],
    ];
    for (const formats of bad) {
      const r = await refused(db, asOwner, sql, [U.A, W.WA, formats]);
      expect(r.refused, JSON.stringify(formats)).toBe(true);
      expect(r.error).toMatch(/editing_preferences_formats_check/);
    }
  });

  it("another owner's session cannot write a kind-scoped preference into this brand", async () => {
    const [sql] = insert([]);
    expect((await refused(db, { role: "authenticated", uid: U.B }, sql, [U.A, W.WA, ["kind:recipes"]])).refused).toBe(true);
  });

  it("through the store with the owner's own session: written, read back, changed, and the history keeps the scope", async () => {
    const owner = pgClient(db, asOwner);
    const ctx: BrandCtx = { client: owner, ownerId: U.A, workspace: { id: W.WA } };
    const made = await createPreference(ctx, { category: "pacing", name: "TEST recipes pacing", value: { pacing: { rhythm: "slow" } }, formats: ["kind:recipes"], kind: "explicit", confidence: "confirmed", source: "TEST", isSynthetic: true }, "TEST create");
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.data.formats).toEqual(["kind:recipes"]);
    const listed = await listPreferences(ctx);
    expect(listed.ok && listed.data.find((p) => p.id === made.data.id)?.formats).toEqual(["kind:recipes"]);
    const changed = await updatePreference(ctx, made.data.id, { value: { pacing: { rhythm: "fast" } } }, { reason: "TEST change" });
    expect(changed.ok && changed.data.formats).toEqual(["kind:recipes"]);
    const svc = pgClient(db, asService);
    const hist = await listHistory(svc, "preferences", made.data.id, ctx);
    expect(hist.ok).toBe(true);
    if (!hist.ok) return;
    expect(hist.data.length).toBeGreaterThanOrEqual(1);
    for (const h of hist.data) expect(h.snapshot.formats).toEqual(["kind:recipes"]);
    // The code refuses what the database would: a second kind, a kind beside a format, a key that is not normalised.
    for (const formats of [["kind:recipes", "kind:vlogs"], ["kind:recipes", "pov"], ["kind:Recipes"], ["kind: recipes"], ["kind:"]]) {
      const r = await updatePreference(ctx, made.data.id, { formats: formats as never }, { reason: "TEST bad scope" });
      expect(r.ok, JSON.stringify(formats)).toBe(false);
      if (!r.ok) expect(r.code).toBe("invalid");
    }
  });

  it("with writing switched off (the setting unset, empty, or anything but exactly 1) the store writes no kind entry, even on a database that could hold one; one that exists can still be read, changed and removed", async () => {
    const owner = pgClient(db, asOwner);
    const ctx: BrandCtx = { client: owner, ownerId: U.A, workspace: { id: W.WA } };
    const input: Parameters<typeof createPreference>[1] = { category: "captions", name: "TEST switched off", value: { captions: { placement: { slot: "top" } } }, formats: ["kind:vlogs"], kind: "explicit", confidence: "confirmed", source: "TEST", isSynthetic: true };
    // One made while it was on.
    const made = await createPreference(ctx, { ...input, name: "TEST made while on" }, "TEST create");
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const plain = await createPreference(ctx, { ...input, name: "TEST for every video", formats: [] }, "TEST create");
    expect(plain.ok).toBe(true);
    if (!plain.ok) return;
    const before = (await db.query(`select count(*)::int as n from public.editing_preferences where workspace_id = $1`, [W.WA])).rows[0] as { n: number };
    for (const raw of [undefined, "", "0", "true", "1 ", "on"]) {
      vi.unstubAllEnvs();
      if (raw !== undefined) vi.stubEnv("EDITING_DNA_KINDS", raw);
      const r = await createPreference(ctx, input, "TEST create");
      expect([raw, r.ok, r.ok ? null : [r.code, r.error]]).toEqual([raw, false, ["invalid", KINDS_NOT_ON]]);
      const scoped = await updatePreference(ctx, plain.data.id, { formats: ["kind:vlogs"] as never }, { reason: "TEST give it a kind" });
      expect([raw, scoped.ok, scoped.ok ? null : [scoped.code, scoped.error]]).toEqual([raw, false, ["invalid", KINDS_NOT_ON]]);
      // Everything else is as it was: a preference for every video, and one for a fixed format.
      const usual = await createPreference(ctx, { ...input, name: `TEST usual ${String(raw)}`, formats: ["pov"] }, "TEST create");
      expect([raw, usual.ok]).toEqual([raw, true]);
    }
    const after = (await db.query(`select count(*)::int as n from public.editing_preferences where workspace_id = $1 and formats && array['kind:vlogs']`, [W.WA])).rows[0] as { n: number };
    expect([before.n > 0, after.n]).toEqual([true, 1]);
    // The row made while it was on is still there to read and change, and keeps its scope.
    vi.unstubAllEnvs();
    const listed = await listPreferences(ctx);
    expect(listed.ok && listed.data.find((p) => p.id === made.data.id)?.formats).toEqual(["kind:vlogs"]);
    const renamed = await updatePreference(ctx, made.data.id, { name: "TEST renamed while off" }, { reason: "TEST rename" });
    expect(renamed.ok && renamed.data.formats).toEqual(["kind:vlogs"]);
  });
});
