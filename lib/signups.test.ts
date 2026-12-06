import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));

import { SIGNUPS_CLOSED_AT, SIGNUPS_OPEN, START_HREF, START_LABEL, closedOut, isInvitePath, madeAfterClose } from "./signups";

/** A stand-in client whose workspace_members read returns `rows` (or an error). */
function db(rows: unknown[] | null, error: unknown = null) {
  const q = { select: () => q, eq: () => q, limit: async () => ({ data: rows, error }) };
  return { from: vi.fn(() => q) } as never;
}

const before = "2026-11-01T10:00:00Z";
const after = new Date(Date.parse(SIGNUPS_CLOSED_AT) + 60_000).toISOString();

describe("closed sign-ups", () => {
  it("sends start buttons to the waitlist while closed", () => {
    expect(SIGNUPS_OPEN).toBe(false);
    expect(START_HREF).toBe("/waitlist");
    expect(START_LABEL).toBe("Join the waitlist");
  });

  it("recognises only an invite-shaped path", () => {
    expect(isInvitePath("/invite/abc-123")).toBe(true);
    expect(isInvitePath("/invite/")).toBe(false);
    expect(isInvitePath("/invite/abc/../dashboard")).toBe(false);
    expect(isInvitePath("/dashboard")).toBe(false);
    expect(isInvitePath(null)).toBe(false);
  });

  it("tells accounts from before and after the close apart", () => {
    expect(madeAfterClose(before)).toBe(false);
    expect(madeAfterClose(SIGNUPS_CLOSED_AT)).toBe(true);
    expect(madeAfterClose(after)).toBe(true);
    expect(madeAfterClose(null)).toBe(false);
    expect(madeAfterClose("not a date")).toBe(false);
  });

  it("never turns away an account from before the close, without even reading the database", async () => {
    const client = db(null, { message: "down" });
    expect(await closedOut({ id: "u1", created_at: before }, client)).toBe(false);
    expect((client as unknown as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
  });

  it("turns away a new account with no team, however old its first sign-in is", async () => {
    expect(await closedOut({ id: "u2", created_at: after }, db([]))).toBe(true);
  });

  it("lets in a new account that a team invited (it is a workspace member)", async () => {
    expect(await closedOut({ id: "u3", created_at: after }, db([{ workspace_id: "w1" }]))).toBe(false);
  });

  it("turns a new account away when membership can't be read", async () => {
    expect(await closedOut({ id: "u4", created_at: after }, db(null, { message: "down" }))).toBe(true);
    expect(await closedOut({ id: "u4", created_at: after })).toBe(true); // no service client
  });
});
