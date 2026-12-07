// The store and the `detail` column (types.ts DETAIL_FIELDS, added 2026-12-07): read where the column exists, a
// database without it read as before (no technique has those fields), and written only for a technique that has one.
// A stand-in client; no database.

import { describe, expect, it } from "vitest";
import { detailRow, listTechniques, upsertTechnique } from "./store";
import { SEED_TECHNIQUES } from "./seed/techniques";

const T0 = "2026-12-07T00:00:00.000Z";
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: `TEST ${id}`, category: "cutting", description: "d", purpose: "p", use_cases: [], avoid_cases: [], industries: [], formats: [], platforms: [],
  objectives: [], examples: [], mistakes: [], capabilities: [], related: [], conflicts: [], evaluation: [], hook: null, style: {}, evidence: [{ kind: "technical_fact", source: "s", note: "n" }],
  evidence_class: "technical_fact", confidence: "high", status: "active", version: 1, reviewed_at: null, created_at: T0, updated_at: T0, is_synthetic: false, reach: "text", ...extra,
});

function fakeSvc(hasDetail: boolean, rows: Record<string, unknown>[]) {
  const selects: string[] = [];
  const writes: Record<string, unknown>[] = [];
  const from = () => {
    let cols = "";
    let written: Record<string, unknown> | null = null;
    const missing = () => !hasDetail && (/\bdetail\b/.test(cols) || (written !== null && "detail" in written));
    const strip = (r: Record<string, unknown>) => { if (hasDetail) return r; const o = { ...r }; delete o.detail; return o; };
    const data = () => (written ? [strip({ ...row(String(written.id)), detail: written.detail ?? null })] : rows.map(strip));
    const result = () => (missing() ? { data: null, error: { message: "column editing_techniques.detail does not exist" } } : { data: data(), error: null });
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

describe("techniques and the detail column", () => {
  it("with the column: its fields are read; anything else in it is ignored", async () => {
    const { svc } = fakeSvc(true, [row("a-one", { detail: { kind: "established_principle", rationale: "why", unknown: 1 } }), row("b-two", { detail: null })]);
    const r = await listTechniques(svc, { includeDeprecated: true });
    expect(r.ok && r.data.map((t) => [t.id, t.kind, t.rationale, "unknown" in t])).toEqual([["a-one", "established_principle", "why", false], ["b-two", undefined, undefined, false]]);
  });

  it("without the column: read as before after one failed read that named it, keeping reach", async () => {
    const { svc, selects } = fakeSvc(false, [row("a-one", { reach: "editor_rule" })]);
    const r = await listTechniques(svc, { includeDeprecated: true });
    expect(r.ok && r.data.map((t) => [t.id, t.reach, t.kind])).toEqual([["a-one", "editor_rule", undefined]]);
    expect(selects.map((c) => [/\bdetail\b/.test(c), /\breach\b/.test(c)])).toEqual([[true, true], [false, true]]);
  });

  it("a technique with none of the fields writes no detail column; a combination writes it and reads it back", async () => {
    const plain = SEED_TECHNIQUES.find((s) => !s.technique.combination)!.technique;
    const a = fakeSvc(false, []);
    expect((await upsertTechnique(a.svc, plain, { reason: "TEST" })).ok).toBe(true);
    expect(a.writes.every((w) => !("detail" in w))).toBe(true);
    const combo = SEED_TECHNIQUES.find((s) => s.technique.combination)!.technique;
    const b = fakeSvc(true, []);
    const ok = await upsertTechnique(b.svc, combo, { reason: "TEST" });
    expect(ok.ok && ok.data.combination?.members.map((m) => m.id)).toEqual(combo.combination!.members.map((m) => m.id));
    expect(b.writes[0].detail).toEqual(detailRow({ combination: { ...combo.combination!, memberConflicts: combo.combination!.memberConflicts ?? [], adapt: combo.combination!.adapt ?? [] } }));
  });
});
