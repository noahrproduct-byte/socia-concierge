// Deleting a brand or an account that has editing knowledge (supabase/editing-knowledge.sql
// socia_ek_history_write, supabase/editing-knowledge-delete-fix.sql), on the real migrations (PGlite).
// Found 2026-12-01: the history trigger wrote a row naming the brand while the brand was being deleted, and the
// database refused the whole deletion. Every row is synthetic ("TEST"). No model is called.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { createPreference, listHistory, removePreference, saveReference, updatePreference, type BrandCtx } from "@/lib/editingKnowledge/store";

let db: Db;
const owner = (uid: string, ws: string): BrandCtx => ({ client: pgClient(db, { role: "authenticated", uid }), ownerId: uid, workspace: { id: ws } });
const pref = { category: "pacing" as const, name: "TEST slow pacing", value: { pacing: { rhythm: "slow" as const } }, kind: "explicit" as const, confidence: "confirmed" as const, source: "TEST customer instruction", isSynthetic: true };
const reference = { platform: "instagram" as const, contentUrl: "https://www.instagram.com/reel/TEST-delete/", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, source: "test_fixture" as const, isSynthetic: true };
/** The function as it was before the fix, word for word, to prove the fix file repairs a database that has it. */
const BEFORE_FIX = `
create or replace function public.socia_ek_history_write(p_library text, p_row jsonb, p_change text, p_reason text, p_by text)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.editing_knowledge_history (library, entry_id, workspace_id, version, snapshot, change, reason, changed_by)
  values (p_library, p_row ->> 'id',
          coalesce(nullif(p_row ->> 'workspace_id', '')::uuid,
                   case when p_library = 'patterns' then public.socia_ek_pattern_workspace(p_row ->> 'scope') end),
          coalesce((p_row ->> 'version')::integer, 1),
          p_row - 'change_kind' - 'change_reason' - 'change_by', p_change, p_reason,
          coalesce(auth.uid()::text, nullif(p_by, ''), 'service'));
$$;`;
const FIX = () => readFileSync(join(process.cwd(), "supabase", "editing-knowledge-delete-fix.sql"), "utf8");

async function brandWithKnowledge(uid: string, ws: string) {
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST to delete', false)`, [ws, uid]);
  expect((await createPreference(owner(uid, ws), pref, "TEST")).ok).toBe(true);
  expect((await saveReference(owner(uid, ws), reference, "TEST")).ok).toBe(true);
}
const count = async (sql: string, params: unknown[]) => (await db.query<{ n: number }>(sql, params)).rows[0].n;

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
}, 180_000);

// Order matters: everything down to "the fix file" runs on the function exactly as the migrations installed it from
// supabase/editing-knowledge.sql. Only the last block swaps the function (the old one, then the fix file).
describe("deleting a brand that has editing knowledge", () => {
  it("the database under test holds the main file's definition, not the fix file's", async () => {
    const [f] = (await db.query<{ src: string }>(`select prosrc as src from pg_proc where oid = 'public.socia_ek_history_write(text,jsonb,text,text,text)'::regprocedure`)).rows;
    const main = readFileSync(join(process.cwd(), "supabase", "editing-knowledge.sql"), "utf8");
    const at = main.indexOf("create or replace function public.socia_ek_history_write");
    const body = main.slice(main.indexOf("$$", at) + 2, main.indexOf("$$;", at));
    expect(f.src.trim()).toBe(body.trim());
  });

  it("removes the brand, its preferences, its references and its history, and nothing of another brand", async () => {
    const ws = "99999999-1111-4000-8000-0000000000d2";
    expect((await createPreference(owner(U.A, W.WA), { ...pref, name: "TEST kept" }, "TEST")).ok).toBe(true);
    const kept = {
      prefs: await count(`select count(*)::int as n from public.editing_preferences where workspace_id <> $1`, [ws]),
      history: await count(`select count(*)::int as n from public.editing_knowledge_history where workspace_id is distinct from $1`, [ws]),
    };
    await brandWithKnowledge(U.B, ws);
    expect(await count(`select count(*)::int as n from public.editing_knowledge_history where workspace_id = $1`, [ws])).toBeGreaterThanOrEqual(2);
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
    for (const t of ["editing_preferences", "reference_videos", "editing_knowledge_history"]) {
      expect(await count(`select count(*)::int as n from public.${t} where workspace_id = $1`, [ws]), t).toBe(0);
    }
    expect(await count(`select count(*)::int as n from public.editing_preferences where workspace_id <> $1`, [ws])).toBe(kept.prefs);
    expect(await count(`select count(*)::int as n from public.editing_knowledge_history where workspace_id is distinct from $1`, [ws])).toBe(kept.history);
    // No history row is left pointing at a brand that is gone.
    expect(await count(`select count(*)::int as n from public.editing_knowledge_history h where h.workspace_id is not null and not exists (select 1 from public.workspaces w where w.id = h.workspace_id)`, [])).toBe(0);
  });

  it("deleting an account removes every brand it owned with their knowledge", async () => {
    const uid = "99999999-0000-4000-8000-0000000000d3", ws = "99999999-1111-4000-8000-0000000000d3";
    await db.query(`insert into auth.users (id, email) values ($1, 'TEST-delete-ek@example.test')`, [uid]);
    await brandWithKnowledge(uid, ws);
    await db.query(`delete from auth.users where id = $1`, [uid]);
    expect(await count(`select count(*)::int as n from public.workspaces where owner_id = $1`, [uid])).toBe(0);
    expect(await count(`select count(*)::int as n from public.editing_preferences where user_id = $1`, [uid])).toBe(0);
    expect(await count(`select count(*)::int as n from public.reference_videos where user_id = $1`, [uid])).toBe(0);
  });
});

describe("every other change is still recorded exactly as before", () => {
  it("a create, an update and a removal of a preference each leave their history row, with who made it", async () => {
    const made = await createPreference(owner(U.O, W.W1), { ...pref, name: "TEST recorded" }, "TEST created");
    if (!made.ok) throw new Error("setup");
    expect((await updatePreference(owner(U.O, W.W1), made.data.id, { name: "TEST recorded, renamed" }, { change: "correct", reason: "TEST corrected" })).ok).toBe(true);
    expect((await removePreference(owner(U.O, W.W1), made.data.id, "TEST removed")).ok).toBe(true);
    const h = await listHistory(pgClient(db, { role: "service_role" }), "preferences", made.data.id, { ownerId: U.O, workspace: { id: W.W1 } });
    if (!h.ok) throw new Error(h.error);
    expect(h.data.map((x) => x.change)).toEqual(expect.arrayContaining(["create", "correct", "remove"]));
    expect(h.data.every((x) => x.changedBy === U.O)).toBe(true);
  });

  it("deleting one row directly, with its brand still there, is recorded", async () => {
    const made = await saveReference(owner(U.O, W.W2), { ...reference, contentUrl: "https://www.instagram.com/reel/TEST-direct/" }, "TEST");
    if (!made.ok) throw new Error("setup");
    await db.query(`delete from public.reference_videos where id = $1`, [made.data.id]);
    expect(await count(`select count(*)::int as n from public.editing_knowledge_history where library = 'references' and entry_id = $1 and change = 'remove'`, [made.data.id])).toBe(1);
  });

  it("a shared technique, which belongs to no brand, is still recorded", async () => {
    const before = await count(`select count(*)::int as n from public.editing_knowledge_history where library = 'techniques'`, []);
    await db.query(`update public.editing_techniques set description = description || ' TEST' where id = (select id from public.editing_techniques order by id limit 1)`);
    expect(await count(`select count(*)::int as n from public.editing_knowledge_history where library = 'techniques'`, [])).toBe(before + 1);
  });
});

describe("the fix file", () => {
  it("replaces one function and touches nothing else, and reads back fixed = true", async () => {
    const sql = FIX().replace(/--.*$/gm, "");
    expect(Array.from(sql.matchAll(/create\s+or\s+replace\s+function\s+public\.([a-z_]+)/gi)).map((m) => m[1])).toEqual(["socia_ek_history_write"]);
    expect(sql).not.toMatch(/\b(create|alter|drop)\s+(table|policy|trigger|index)\b|\btruncate\b|\bdelete\s+from\b|\bupdate\s+(public\.)?[a-z_]+\s+set\b/i);
    expect((sql.match(/\binsert\s+into\b/gi) ?? [])).toHaveLength(1);
    const read = await db.query<{ function: string; fixed: boolean }>(FIX().slice(FIX().lastIndexOf("select 'socia_ek_history_write'")));
    expect(read.rows).toEqual([{ function: "socia_ek_history_write", fixed: true }]);
    // No browser role may call it, before or after.
    const acl = await db.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.socia_ek_history_write(text,jsonb,text,text,text)', 'execute') or has_function_privilege('anon', 'public.socia_ek_history_write(text,jsonb,text,text,text)', 'execute') as ok`);
    expect(acl.rows[0].ok).toBe(false);
  });

  it("is the same definition the main file holds", () => {
    const body = (s: string) => s.slice(s.indexOf("create or replace function public.socia_ek_history_write"), s.indexOf("revoke execute on function public.socia_ek_history_write")).replace(/\s+/g, " ").trim();
    expect(body(FIX())).toBe(body(readFileSync(join(process.cwd(), "supabase", "editing-knowledge.sql"), "utf8")));
  });
});

describe("a database that still has the function as it was", () => {
  it("failed before the fix, and the fix file alone repairs a database that has the old function", async () => {
    const ws = "99999999-1111-4000-8000-0000000000d1";
    await db.exec(BEFORE_FIX);
    await brandWithKnowledge(U.B, ws);
    await expect(db.query(`delete from public.workspaces where id = $1`, [ws])).rejects.toThrow(/editing_knowledge_history_workspace_id_fkey/);
    expect(await count(`select count(*)::int as n from public.workspaces where id = $1`, [ws])).toBe(1);
    await db.exec(FIX());
    await db.query(`delete from public.workspaces where id = $1`, [ws]);
    expect(await count(`select count(*)::int as n from public.workspaces where id = $1`, [ws])).toBe(0);
  });
});
