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

/** `existing`: the technique written is already stored (an update), so the write is an update rather than an insert. */
function fakeSvc(hasDetail: boolean, rows: Record<string, unknown>[], existing = false) {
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
      in: async () => result(),
      insert: (r: Record<string, unknown>) => { written = r; writes.push(r); return q; },
      update: (r: Record<string, unknown>) => { written = r; writes.push(r); return q; },
      order: async () => result(),
      maybeSingle: async () => (cols === "id" ? { data: existing ? { id: "x" } : null, error: null } : { ...result(), data: result().data?.[0] ?? null }),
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
    // Its members are stored (a combination is checked against the library on write).
    const b = fakeSvc(true, combo.combination!.members.map((m) => row(m.id)));
    const ok = await upsertTechnique(b.svc, combo, { reason: "TEST" });
    expect(ok.ok && ok.data.combination?.members.map((m) => m.id)).toEqual(combo.combination!.members.map((m) => m.id));
    expect(b.writes[0].detail).toEqual(detailRow({ combination: { ...combo.combination!, memberConflicts: combo.combination!.memberConflicts ?? [], adapt: combo.combination!.adapt ?? [] } }));
  });
});

describe("an update clears detail fields the new version does not have (review finding, 2026-12-07)", () => {
  const plain = SEED_TECHNIQUES.find((s) => !s.technique.combination && !s.technique.kind && !s.technique.support)!.technique;

  it("with the column: the update writes detail null", async () => {
    const f = fakeSvc(true, [], true);
    expect((await upsertTechnique(f.svc, plain, { reason: "TEST" })).ok).toBe(true);
    expect(f.writes.map((w) => ("detail" in w ? w.detail : "absent"))).toEqual([null]);
  });

  it("without the column: the clearing write fails on the missing column and is made again without it", async () => {
    const f = fakeSvc(false, [], true);
    const r = await upsertTechnique(f.svc, plain, { reason: "TEST" });
    expect(r.ok).toBe(true);
    // Each write is tried again once by the store's column fallback for reads (readTechniques), then made without it.
    expect(f.writes.map((w) => "detail" in w)).toEqual([true, true, false, false]);
  });

  it("an insert (a new technique) writes no detail column, as before", async () => {
    const f = fakeSvc(true, []);
    expect((await upsertTechnique(f.svc, plain, { reason: "TEST" })).ok).toBe(true);
    expect(f.writes.every((w) => !("detail" in w))).toBe(true);
  });
});

describe("a combination is checked against the library on write (review finding, 2026-12-07)", () => {
  const combo = SEED_TECHNIQUES.find((s) => s.technique.id === "hero-shot-with-action-sound")!.technique;
  const members = combo.combination!.members.map((m) => m.id);

  it("refuses a member that is not stored", async () => {
    const f = fakeSvc(true, [row(members[0])]);
    const r = await upsertTechnique(f.svc, combo, { reason: "TEST" });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(new RegExp(`member ${members[1]} is not in the library`));
    expect(f.writes).toEqual([]);
  });

  it("refuses a member that is itself a combination", async () => {
    const f = fakeSvc(true, [row(members[0]), row(members[1], { detail: { combination: { members: [{ id: "a-one", role: "r", order: 1 }, { id: "b-two", role: "r", order: 1 }], effectiveWhen: ["w"], memberConflicts: [], adapt: [] } } })]);
    const r = await upsertTechnique(f.svc, combo, { reason: "TEST" });
    expect(!r.ok && r.error).toMatch(new RegExp(`member ${members[1]} is itself a combination`));
  });

  it("refuses two members that conflict unless the combination says why; with the reason it is stored", async () => {
    const rows = [row(members[0], { conflicts: [members[1]] }), row(members[1], { conflicts: [members[0]] })];
    const refused = await upsertTechnique(fakeSvc(true, rows).svc, combo, { reason: "TEST" });
    expect(!refused.ok && refused.error).toMatch(/conflict, and the combination does not say why/);
    const said = { ...combo, combination: { ...combo.combination!, memberConflicts: [{ a: members[0], b: members[1], why: "TEST the reason they still work together" }] } };
    expect((await upsertTechnique(fakeSvc(true, rows).svc, said, { reason: "TEST" })).ok).toBe(true);
  });
});
