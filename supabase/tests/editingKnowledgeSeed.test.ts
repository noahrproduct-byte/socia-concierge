// Library 2 on the real migrations: the seed (supabase/editing-knowledge-seed.sql)
// loads every technique, re-running it changes nothing, and test H: a technique
// updated through the store gets a new version, the history keeps the old one,
// the read returns the new one, a later re-run of the seed does not undo the
// correction, a higher seed version does (and is recorded), a deprecated
// technique is no longer returned as active, and a later seed revision does
// not bring it back.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { getTechnique, listHistory, listTechniques, upsertTechnique } from "@/lib/editingKnowledge/store";
import { techniqueInput } from "@/lib/editingKnowledge/types";
import { SEED_TECHNIQUES } from "@/lib/editingKnowledge/seed/techniques";
import { seedSql } from "@/lib/editingKnowledge/seed/sql";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const seedFile = () => readFileSync(join(process.cwd(), "supabase", "editing-knowledge-seed.sql"), "utf8");
const row = async (id: string) =>
  (await db.query<{ version: number; seed_version: number | null; purpose: string; status: string }>(
    "select version, seed_version, purpose, status from public.editing_techniques where id = $1", [id])).rows[0];

beforeAll(async () => {
  // editing-knowledge-seed.sql is in MIGRATIONS, so it has run once already; run it again to prove re-running is safe.
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, rerun: ["editing-knowledge.sql", "editing-knowledge-seed.sql"] }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("the seed migration", () => {
  it("loads every seed technique once, at version 1, and reads back exactly as the schema parses it", async () => {
    const list = await listTechniques(svc);
    if (!list.ok) throw new Error(list.error);
    expect(list.data.map((t) => t.id).sort()).toEqual(SEED_TECHNIQUES.map((s) => s.technique.id).sort());
    for (const s of SEED_TECHNIQUES) {
      const got = list.data.find((t) => t.id === s.technique.id)!;
      const { version, createdAt: _c, updatedAt: _u, ...stored } = got;
      expect(version, got.id).toBe(1);
      expect(stored, got.id).toEqual(techniqueInput.parse(s.technique));
    }
    const hist = await db.query<{ n: number }>("select count(*)::int as n from public.editing_knowledge_history where library = 'techniques'");
    expect(hist.rows[0].n).toBe(SEED_TECHNIQUES.length);
  });

  it("is still out of reach of signed-out and signed-in sessions", async () => {
    expect((await refused(db, { role: "anon" }, "select 1 from public.editing_techniques")).refused).toBe(true);
    expect((await refused(db, { role: "authenticated", uid: U.A }, "select 1 from public.editing_techniques")).refused).toBe(true);
  });
});

describe("Test H: updating a professional technique", () => {
  const id = "product-reveal";
  const base = SEED_TECHNIQUES.find((s) => s.technique.id === id)!;
  const corrected = "Build anticipation, then reveal the finished product as a clear payoff.";

  it("an update through the store bumps the version, keeps the old one in history, and the read returns the new one", async () => {
    const before = await getTechnique(svc, id);
    expect(before).toMatchObject({ ok: true, data: { version: 1, purpose: base.technique.purpose } });

    const up = await upsertTechnique(svc, { ...base.technique, purpose: corrected }, { reason: "Admin correction: clearer purpose", change: "correct" });
    expect(up).toMatchObject({ ok: true, data: { version: 2, created: false, purpose: corrected } });

    const read = await getTechnique(svc, id);
    expect(read).toMatchObject({ ok: true, data: { version: 2, purpose: corrected } });

    const h = await listHistory(svc, "techniques", id);
    if (!h.ok) throw new Error(h.error);
    expect(h.data.map((e) => [e.change, e.version, e.snapshot.purpose, e.reason])).toEqual([
      // The seed's own version of the entry (product-reveal is at 2 since the Phase 4 integration step gave it a conflict).
      ["create", 1, base.technique.purpose, `SOCIA seed, version ${base.seedVersion}`],
      ["correct", 1, base.technique.purpose, "Admin correction: clearer purpose"],
    ]);
  });

  it("re-running the same seed does not overwrite the correction", async () => {
    await db.exec(seedFile());
    expect(await row(id)).toMatchObject({ version: 2, seed_version: base.seedVersion, purpose: corrected });
    const h = await listHistory(svc, "techniques", id);
    expect(h.ok && h.data.length).toBe(2);
  });

  it("a higher seed version replaces it, and the history keeps the correction", async () => {
    const next = SEED_TECHNIQUES.map((s) => (s.technique.id === id ? { ...s, seedVersion: base.seedVersion + 1 } : s));
    await db.exec(seedSql(next));
    expect(await row(id)).toMatchObject({ version: 3, seed_version: base.seedVersion + 1, purpose: base.technique.purpose });
    // Every other technique stayed at version 1.
    const others = await db.query<{ n: number }>("select count(*)::int as n from public.editing_techniques where id <> $1 and version <> 1", [id]);
    expect(others.rows[0].n).toBe(0);
    const h = await listHistory(svc, "techniques", id);
    if (!h.ok) throw new Error(h.error);
    expect(h.data.at(-1)).toMatchObject({ change: "update", version: 2, reason: `SOCIA seed, version ${base.seedVersion + 1}`, snapshot: { purpose: corrected } });
  });

  it("a deprecated technique is kept but not returned as active", async () => {
    const dep = await upsertTechnique(svc, { ...base.technique, status: "deprecated" }, { reason: "TEST: superseded by a newer chapter" });
    expect(dep).toMatchObject({ ok: true, data: { status: "deprecated", version: 4 } });
    const active = await listTechniques(svc);
    expect(active.ok && active.data.map((t) => t.id)).not.toContain(id);
    const everything = await listTechniques(svc, { includeDeprecated: true });
    expect(everything.ok && everything.data.find((t) => t.id === id)?.status).toBe("deprecated");
    const h = await listHistory(svc, "techniques", id);
    expect(h.ok && h.data.at(-1)?.change).toBe("deprecate");
  });

  it("a higher seed version updates a deprecated technique's content but does not make it active again", async () => {
    const before = await row(id);
    expect(before.status).toBe("deprecated");
    const next = SEED_TECHNIQUES.map((s) => (s.technique.id === id ? { ...s, seedVersion: base.seedVersion + 2, technique: { ...s.technique, purpose: corrected } } : s));
    await db.exec(seedSql(next));
    expect(await row(id)).toMatchObject({ version: before.version + 1, seed_version: base.seedVersion + 2, purpose: corrected, status: "deprecated" });
    const active = await listTechniques(svc);
    expect(active.ok && active.data.map((t) => t.id)).not.toContain(id);
  });

  it("a technique an admin made without the seed is never overwritten by it", async () => {
    await db.exec("update public.editing_techniques set seed_version = null where id = 'hard-cuts-by-default'");
    const v = (await row("hard-cuts-by-default")).version;
    await db.exec(seedSql(SEED_TECHNIQUES.map((s) => ({ ...s, seedVersion: 9 }))));
    expect((await row("hard-cuts-by-default")).version).toBe(v);
  });
});
