// The store reads a technique's `reach` (types.ts TECHNIQUE_REACHES) where the column exists, and a database without it
// (supabase/editing-knowledge-seed.sql not run yet) exactly as before: every technique `text`, nothing an editor rule.
// A stand-in client; no database.

import { describe, expect, it } from "vitest";
import { getTechnique, listTechniques, upsertTechnique } from "./store";
import { SEED_TECHNIQUES } from "./seed/techniques";

const T0 = "2026-12-07T00:00:00.000Z";
const row = (id: string, reach?: string) => ({
  id, name: `TEST ${id}`, category: "cutting", description: "d", purpose: "p", use_cases: [], avoid_cases: [], industries: [], formats: [], platforms: [],
  objectives: [], examples: [], mistakes: [], capabilities: [], related: [], conflicts: [], evaluation: [], hook: null, style: {}, evidence: [{ kind: "technical_fact", source: "s", note: "n" }],
  evidence_class: "technical_fact", confidence: "high", status: "active", version: 1, reviewed_at: null, created_at: T0, updated_at: T0, is_synthetic: false,
  ...(reach !== undefined ? { reach } : {}),
});

/** A stand-in for the service client. `hasReach`: whether the table has the column. Records every column list selected and every row written. */
function fakeSvc(hasReach: boolean, rows: ReturnType<typeof row>[]) {
  const selects: string[] = [];
  const writes: Record<string, unknown>[] = [];
  const from = () => {
    let cols = "";
    let written: Record<string, unknown> | null = null;
    const missing = () => !hasReach && (/\breach\b/.test(cols) || (written !== null && "reach" in written));
    const data = () => (written ? [{ ...row(String(written.id)), ...(hasReach ? { reach: written.reach ?? "text" } : {}) }] : rows.map((r) => { if (hasReach) return r; const out: Record<string, unknown> = { ...r }; delete out.reach; return out; }));
    const result = () => (missing() ? { data: null, error: { message: "column editing_techniques.reach does not exist" } } : { data: data(), error: null });
    const q: Record<string, unknown> = {
      select: (c: string) => { cols = c; selects.push(c); return q; },
      eq: () => q,
      insert: (r: Record<string, unknown>) => { written = r; writes.push(r); return q; },
      update: (r: Record<string, unknown>) => { written = r; writes.push(r); return q; },
      order: async () => result(),
      maybeSingle: async () => (cols === "id" ? { data: null, error: null } : { ...result(), data: result().data?.[0] ?? null }),
      single: async () => ({ ...result(), data: result().data?.[0] ?? null }),
    };
    return q;
  };
  return { svc: { from } as never, selects, writes };
}

describe("techniques and the reach column", () => {
  it("with the column: an editor rule reads as one, any other value as text (the field left out)", async () => {
    const { svc } = fakeSvc(true, [row("a-rule", "editor_rule"), row("b-text", "text"), row("c-odd", "something")]);
    const r = await listTechniques(svc, { includeDeprecated: true });
    expect(r.ok && r.data.map((t) => [t.id, t.reach])).toEqual([["a-rule", "editor_rule"], ["b-text", undefined], ["c-odd", undefined]]);
  });

  it("without the column: read as before, every technique text, after one failed read that named the column", async () => {
    const { svc, selects } = fakeSvc(false, [row("a-rule", "editor_rule"), row("b-text")]);
    const r = await listTechniques(svc, { includeDeprecated: true });
    expect(r.ok && r.data.map((t) => [t.id, t.reach])).toEqual([["a-rule", undefined], ["b-text", undefined]]);
    expect(selects.map((c) => /\breach\b/.test(c))).toEqual([true, false]);
    const one = await getTechnique(svc, "a-rule");
    expect(one.ok && one.data.reach).toBeUndefined();
  });

  it("a technique saved without a reach writes no reach column, so it saves on a database without one", async () => {
    const { svc, writes } = fakeSvc(false, []);
    const t = SEED_TECHNIQUES.find((s) => s.technique.reach === undefined)!.technique;
    const r = await upsertTechnique(svc, t, { reason: "TEST" });
    expect(r.ok).toBe(true);
    expect(writes.every((w) => !("reach" in w))).toBe(true);
  });

  it("an editor rule is saved with its reach, and refused where the column does not exist rather than stored as text", async () => {
    const rule = SEED_TECHNIQUES.find((s) => s.technique.reach === "editor_rule")!.technique;
    const withCol = fakeSvc(true, []);
    const ok = await upsertTechnique(withCol.svc, rule, { reason: "TEST" });
    expect(ok.ok && ok.data.reach).toBe("editor_rule");
    expect(withCol.writes[0]).toMatchObject({ reach: "editor_rule" });
    const without = fakeSvc(false, []);
    const no = await upsertTechnique(without.svc, rule, { reason: "TEST" });
    expect(no.ok).toBe(false);
  });
});
