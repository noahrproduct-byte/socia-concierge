import { describe, expect, it } from "vitest";
import { isLiveSubscription, readAllPages, summarizeUsers, type AuthUserFact } from "./adminUsers";

const now = new Date("2026-12-21T12:00:00Z");
const u = (id: string, createdAt: string, extra: Partial<AuthUserFact> = {}): AuthUserFact => ({ id, email: `${id}@example.com`, createdAt, lastSignInAt: null, ...extra });

describe("summarizeUsers", () => {
  it("sorts newest first and counts the last 7 and 30 days", () => {
    const s = summarizeUsers(
      [u("old", "2026-10-01T00:00:00Z"), u("new", "2026-12-20T00:00:00Z"), u("mid", "2026-12-01T00:00:00Z")],
      [],
      now,
    );
    expect(s.rows.map((r) => r.id)).toEqual(["new", "mid", "old"]);
    expect(s).toMatchObject({ total: 3, last7: 1, last30: 2 });
  });

  it("counts a sign-up exactly 7 days ago in the 30 days only", () => {
    const s = summarizeUsers([u("a", "2026-12-14T12:00:00Z")], [], now);
    expect(s).toMatchObject({ last7: 0, last30: 1 });
  });

  it("joins plans and counts only live paid subscriptions", () => {
    const s = summarizeUsers(
      [u("pro", "2026-12-01T00:00:00Z"), u("cancelled", "2026-12-02T00:00:00Z"), u("free", "2026-12-03T00:00:00Z"), u("noprofile", "2026-12-04T00:00:00Z")],
      [
        { userId: "pro", plan: "pro", subscriptionStatus: "active" },
        { userId: "cancelled", plan: "growth", subscriptionStatus: "canceled" },
        { userId: "free", plan: "free", subscriptionStatus: "active" },
      ],
      now,
    );
    const by = new Map(s.rows.map((r) => [r.id, r]));
    expect(by.get("pro")).toMatchObject({ plan: "pro", planName: "Pro", paidLive: true });
    expect(by.get("cancelled")).toMatchObject({ plan: "growth", paidLive: false, subscriptionStatus: "canceled" });
    expect(by.get("free")).toMatchObject({ plan: "free", paidLive: false });
    expect(by.get("noprofile")).toMatchObject({ plan: null, planName: null, paidLive: false });
    expect(s.paidLive).toBe(1);
  });

  it("reads a stored plan the way the app does, trimmed and lowercased", () => {
    const s = summarizeUsers([u("x", "2026-12-01T00:00:00Z")], [{ userId: "x", plan: " Pro ", subscriptionStatus: "active" }], now);
    expect(s.rows[0]).toMatchObject({ plan: "pro", paidLive: true });
  });

  it("treats an unknown stored plan as Free", () => {
    const s = summarizeUsers([u("x", "2026-12-01T00:00:00Z")], [{ userId: "x", plan: "legacy", subscriptionStatus: null }], now);
    expect(s.rows[0]).toMatchObject({ plan: "free", planName: "Free" });
  });
});

describe("isLiveSubscription", () => {
  it("accepts active, trialing and past due only", () => {
    expect(["active", "trialing", "past_due"].every(isLiveSubscription)).toBe(true);
    expect(["canceled", "incomplete", "unpaid", null, undefined, ""].some(isLiveSubscription)).toBe(false);
  });
});

describe("readAllPages", () => {
  const id = (n: number) => String(n);
  const pagesOf = (pages: number[][], total?: number) => async (n: number) => ({ items: pages[n - 1] ?? [], total });

  it("reads until an empty page when no total is given", async () => {
    const asked: number[] = [];
    const all = await readAllPages(async (n) => (asked.push(n), { items: [[1, 2], [3, 4], [5]][n - 1] ?? [] }), id);
    expect(all).toEqual([1, 2, 3, 4, 5]);
    expect(asked).toEqual([1, 2, 3, 4]);
  });

  it("does not stop at a short page caused by a server row cap", async () => {
    // Page size asked 1000, server caps at 2: every page is short.
    expect(await readAllPages(pagesOf([[1, 2], [3, 4], [5]], 5), id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("stops once the server's total is reached", async () => {
    const asked: number[] = [];
    const all = await readAllPages(async (n) => (asked.push(n), { items: [[1, 2], [3]][n - 1] ?? [], total: 3 }), id);
    expect(all).toEqual([1, 2, 3]);
    expect(asked).toEqual([1, 2]);
  });

  it("returns null when fewer items arrive than the server's total", async () => {
    expect(await readAllPages(pagesOf([[1, 2]], 5), id)).toBeNull();
  });

  it("keeps an item shifted onto the next page once", async () => {
    expect(await readAllPages(pagesOf([[1, 2], [2, 3]], 3), id)).toEqual([1, 2, 3]);
  });

  it("returns null when any page fails, never a partial list", async () => {
    expect(await readAllPages(async (n) => (n === 2 ? null : { items: [n] }), id)).toBeNull();
  });

  it("stops at maxPages with null", async () => {
    expect(await readAllPages(async (n) => ({ items: [n] }), id, 3)).toBeNull();
  });
});
