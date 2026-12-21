import { describe, expect, it, vi } from "vitest";
vi.mock("../supabase/service", () => ({ createServiceClient: () => null }));
vi.mock("../autopilot/server", () => ({ isMissing: () => false }));
import { addExperimentCredits } from "./store";

const E = { id: "e1abc", hypothesis: "h", test: "t", measure: "m" }, ctx = { ownerId: "owner", workspace: null } as Parameters<typeof addExperimentCredits>[0];
type Row = { id: string; credits_used: number; [k: string]: unknown };

/** One table, filtered as the database would; `before` runs once just ahead of the first write, as another request would. */
function db(rows: Row[], before?: (rows: Row[]) => void) {
  let first = true;
  const other = () => { if (first) { first = false; before?.(rows); } };
  const from = () => {
    const is: [string, unknown][] = []; let set: Partial<Row> | null = null;
    const hit = () => rows.filter((r) => is.every(([k, v]) => (r[k] ?? null) === v));
    const q = {
      select: () => (set ? Promise.resolve((other(), { data: hit().map((r) => Object.assign(r, set)), error: null })) : q),
      eq: (k: string, v: unknown) => { is.push([k, v]); return q; }, is: (k: string, v: unknown) => { is.push([k, v]); return q; },
      maybeSingle: async () => ({ data: hit()[0] ? { ...hit()[0] } : null, error: null }),
      update: (v: Partial<Row>) => { set = v; return q; },
      insert: async (v: Row) => { other(); if (rows.length) return { error: { code: "23505" } }; rows.push({ ...v, id: "new" }); return { error: null }; },
    };
    return q;
  };
  return { from };
}
const row = (o: Partial<Row> = {}): Row => ({ id: "r1", user_id: "owner", workspace_id: null, experiment_id: "e1abc", credits_used: 8, ...o });

describe("the credits an experiment's versions used", () => {
  it("adds to its record, and makes the record when there is none", async () => {
    const had = [row()], none: Row[] = [];
    expect(await addExperimentCredits(ctx, E, 8, db(had))).toBe(true);
    expect(await addExperimentCredits(ctx, E, 8, db(none))).toBe(true);
    expect([had[0].credits_used, none[0].credits_used, none[0].user_id]).toEqual([16, 8, "owner"]);
  });
  it("counts both of two requests at once, whether the record was there or not", async () => {
    const had = [row()], none: Row[] = [];
    await addExperimentCredits(ctx, E, 8, db(had, (r) => { r[0].credits_used += 8; }));
    await addExperimentCredits(ctx, E, 8, db(none, (r) => { r.push(row()); }));
    expect([had[0].credits_used, none[0].credits_used]).toEqual([24, 16]);
  });
  it("never touches another account's or brand's record, and writes nothing when nothing was charged", async () => {
    const theirs = [row({ user_id: "someone" }), row({ workspace_id: "w2" })];
    await addExperimentCredits(ctx, E, 8, db(theirs));
    expect(theirs.map((r) => r.credits_used)).toEqual([8, 8]);
    expect(await addExperimentCredits(ctx, E, 0, db([row()]))).toBe(false);
  });
});
