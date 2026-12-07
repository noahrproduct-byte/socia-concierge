// Deleting an account leaves only anonymous cost records (supabase/cost-ledger.sql):
// the foreign key's ON DELETE SET NULL is run by Postgres as a row update, so the
// row trigger fires and clears the workspace, the job id and the key with the
// owner. Nothing in any row then names the account, its brand or its jobs; what
// each call cost survives. SOCIA's own system work is told apart from deleted
// customers' rows. A late second record from a webhook or poller for the deleted
// owner's job writes nothing; an in-flight usage row is kept once, anonymous.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { asRequest, freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";

vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request"); } }));

import { recordCost, resetLedgerState } from "@/lib/costLedger/store";
import { generationEntry, vizardEntry } from "@/lib/costLedger/core";

const SQL = readFileSync(join(__dirname, "..", "cost-ledger.sql"), "utf8");
const OWNER = "00000000-0000-4000-8000-0000000d0001";
const OTHER = "00000000-0000-4000-8000-0000000d0002";
const WS = "00000000-0000-4000-8000-0000000d00a5";
const GEN_JOB = "00000000-0000-4000-8000-0000000d0b01";
const CLIP_JOB = "00000000-0000-4000-8000-0000000d0c01";
const PROJECT = "vz-project-9917";
const svc = { role: "service_role" } as const;
let db: Db;
const q = <T>(sql: string, params: unknown[] = []) => asRequest(db, svc, async (tx) => (await tx.query<T>(sql, params)).rows, true);
const client = () => pgClient(db, svc);

type Row = Record<string, unknown> & { micro_usd: string | null; owner_deleted: boolean; user_id: string | null; feature: string };

beforeAll(async () => {
  ({ db } = await freshDatabase());
  await db.exec(`insert into auth.users (id) values ('${OWNER}'), ('${OTHER}')`);
  await db.exec(SQL);
  resetLedgerState();
  // The deleted-to-be account's rows: a Claude call, a Higgsfield generation and a Vizard project, each with its
  // workspace, and the jobs with their ids and keys; plus a pending reservation. And SOCIA's own system work.
  await recordCost({ ownerId: OWNER, workspaceId: WS, provider: "anthropic", feature: "caption", model: "claude-sonnet-5-5", source: "user", micros: 4200, units: { tokens_in: 100, tokens_out: 50 } }, client());
  await recordCost(generationEntry({ id: GEN_JOB, user_id: OWNER, workspace_id: WS, kind: "text_to_video", model: "kling-3", input: { durationSec: 5, quotedUsd: 0.357 }, credits_reserved: 54 }), client());
  await recordCost(vizardEntry({ id: CLIP_JOB, user_id: OWNER, workspace_id: WS, source_minutes: 12, options: { clipModel: "clip_v1" }, credits_reserved: 90 }, PROJECT, { usdPerMinute: 0.05, factor: { clip_v1: 1 } }), client());
  await q(`select * from public.socia_cost_reserve($1, $2, 'higgsfield', 'ai_studio', null, 'user', null, 300000, '{}'::jsonb, 'generation_job', $3, $4, null)`, [OWNER, WS, GEN_JOB, `reserve:generation_job:${GEN_JOB}`]);
  await recordCost({ ownerId: null, provider: "anthropic", feature: "niche_scan", source: "background", job: "niche-scan", micros: 900 }, client());
  await recordCost({ ownerId: OTHER, provider: "anthropic", feature: "ask", source: "user", micros: 70 }, client());
  expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where user_id = $1`, [OWNER]))[0].n).toBe(4);

  // An ordinary account deletion.
  // (As Supabase Auth deletes a user: by its own role, not the API's.)
  await db.query(`delete from auth.users where id = $1`, [OWNER]);
}, 180_000);

describe("deleting an account", () => {
  it("leaves no id of the account, its brand or its jobs anywhere in any row", async () => {
    const all = await q<Row>(`select * from public.cost_ledger`);
    const text = JSON.stringify(all);
    for (const id of [OWNER, WS, GEN_JOB, CLIP_JOB, PROJECT]) expect(text, id).not.toContain(id);
    const gone = all.filter((r) => r.owner_deleted);
    expect(gone).toHaveLength(4);
    for (const r of gone) expect(r).toMatchObject({ user_id: null, workspace_id: null, ref_id: null, idempotency_key: null });
  });

  it("keeps what each call cost and what it was", async () => {
    const gone = await q<Row>(`select feature, provider, model, status, micro_usd, reserved_micro_usd, units from public.cost_ledger where owner_deleted order by feature, status`);
    expect(gone.map((r) => [r.feature, r.provider, r.status, r.micro_usd === null ? null : Number(r.micro_usd)])).toEqual([
      ["ai_studio", "higgsfield", "reserved", null],
      ["ai_studio", "higgsfield", "settled", 357000],
      ["caption", "anthropic", "settled", 4200],
      ["clipper", "vizard", "settled", 600000],
    ]);
    expect(Number(gone.find((r) => r.status === "reserved")?.reserved_micro_usd)).toBe(300000);
    expect(gone.find((r) => r.feature === "caption")?.units).toMatchObject({ tokens_in: 100, tokens_out: 50 });
  });

  it("leaves other accounts' rows and SOCIA's own work as they were, and keeps deleted rows out of the system-work sum", async () => {
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger where user_id = $1`, [OTHER]))[0].n).toBe(1);
    // SOCIA's own work (no owner, not deleted): only the niche scan's 900, not the deleted account's rows or pending 300,000.
    const [t] = await q<{ t: string }>(`select public.socia_cost_period_total(null, false, '2000-01-01') t`);
    expect(Number(t.t)).toBe(900);
    // The system total still counts everything that was spent, the deleted account's pending reservation included.
    const [all] = await q<{ t: string }>(`select public.socia_cost_period_total(null, true, '2000-01-01') t`);
    expect(Number(all.t)).toBe(900 + 70 + 4200 + 357000 + 600000 + 300000);
  });

  it("writes nothing for a generation's late second record, and one anonymous row for a Vizard project or an in-flight call", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const before = (await q<{ n: number }>(`select count(*)::int n from public.cost_ledger`))[0].n;
    // A webhook's second finish of the deleted account's generation: skipped.
    expect(await recordCost(generationEntry({ id: GEN_JOB, user_id: OWNER, workspace_id: WS, kind: "text_to_video", model: "kling-3", input: { durationSec: 5, quotedUsd: 0.357 } }), client())).toBeNull();
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger`))[0].n).toBe(before);
    // A Vizard project accepted just before the account went is recorded once, at acceptance, and nowhere else:
    // skipping it would hide a bill SOCIA has paid. Kept, anonymous.
    await recordCost(vizardEntry({ id: CLIP_JOB, user_id: OWNER, workspace_id: WS, source_minutes: 12 }, "late-project-1", { usdPerMinute: 0.05, factor: {} }), client());
    const viz = await q<Row>(`select * from public.cost_ledger order by created_at desc limit 1`);
    expect(viz[0]).toMatchObject({ provider: "vizard", user_id: null, workspace_id: null, ref_id: null, idempotency_key: null, owner_deleted: true });
    expect(Number(viz[0].micro_usd)).toBe(600000);
    for (const id of [OWNER, WS, CLIP_JOB, "late-project-1"]) expect(JSON.stringify(viz[0])).not.toContain(id);
    await q(`delete from public.cost_ledger where id = $1`, [viz[0].id]);
    // A Claude call that was in flight when the account went: kept once, anonymous.
    await recordCost({ ownerId: OWNER, workspaceId: WS, provider: "anthropic", feature: "ask", source: "user", micros: 35, units: { tokens_in: 9 } }, client());
    const added = await q<Row>(`select * from public.cost_ledger order by created_at desc limit 1`);
    expect((await q<{ n: number }>(`select count(*)::int n from public.cost_ledger`))[0].n).toBe(before + 1);
    expect(added[0]).toMatchObject({ feature: "ask", user_id: null, workspace_id: null, owner_deleted: true });
    expect(Number(added[0].micro_usd)).toBe(35);
    expect(JSON.stringify(added[0])).not.toContain(OWNER);
    expect(JSON.stringify(added[0])).not.toContain(WS);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses an owner_deleted row that still names anything", async () => {
    await expect(q(`insert into public.cost_ledger (provider, feature, source, status, micro_usd, owner_deleted, workspace_id) values ('anthropic', 'x', 'user', 'settled', 1, true, $1)`, [WS])).rejects.toThrow(/cost_ledger_owner_deleted_anonymous/);
  });
});
