import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[] | null> = {};
const asked: string[] = [];

function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  const q = {
    select: (cols: string) => { asked.push(cols); return q; },
    eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
    not: (k: string) => { filters.push((r) => r[k] != null); return q; },
    order: () => q,
    range: async (a: number, b: number) => {
      const all = tables[table];
      if (all === null) return { data: null, error: { message: "down" }, count: null };
      const hit = (all ?? []).filter((r) => filters.every((f) => f(r)));
      return { data: hit.slice(a, b + 1), error: null, count: hit.length };
    },
  };
  return q;
}
vi.mock("./supabase/service", () => ({ createServiceClient: () => ({ from }) }));
vi.mock("./adminUsersLoad", () => ({ loadUsersFacts: async () => ({ users: [], profiles: [{ userId: "a", plan: "free", subscriptionStatus: null }] }) }));
import { loadSignupFacts } from "./signupStepsLoad";

beforeEach(() => { tables = {}; asked.length = 0; });

describe("loadSignupFacts", () => {
  it("counts Facebook only once a Page is connected, and plan checkouts without top-ups", async () => {
    tables = {
      facebook_connections: [{ user_id: "a", connection_status: "connected" }, { user_id: "b", connection_status: "pending" }],
      product_events: [
        { user_id: "a", name: "checkout_started", "props->>plan": "pro" },
        { user_id: "b", name: "checkout_started", "props->>plan": null },
        { user_id: "c", name: "initial_plan" },
      ],
    };
    const f = await loadSignupFacts();
    expect([...f.connected!]).toEqual(["a"]);
    expect([...f.checkout!]).toEqual(["a"]);
    expect([...f.planned!]).toEqual(["c"]);
  });

  it("gives null, not an empty list, when one of the reads behind it failed", async () => {
    tables = { tiktok_connections: null, workspace_members: null };
    const f = await loadSignupFacts();
    expect(f.connected).toBeNull();
    expect(f.members).toBeNull();
    expect(f.planned).toEqual(new Set());
  });

  it("never asks for a token", async () => {
    await loadSignupFacts();
    expect(asked.join()).not.toMatch(/token|\*/);
  });
});
