import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));

import { SIGNUPS_CLOSED_AT, SIGNUPS_OPEN, START_HREF, START_LABEL, isInvitePath, madeAfterClose } from "./signups";
import { closedOut } from "./signupsServer";

/** A stand-in client: workspace_members returns `rows`, profiles returns `profile` (either may fail with `error`). */
function db(rows: unknown[] | null, error: unknown = null, profile: Record<string, unknown> | null = null) {
  const members = { select: () => members, eq: () => members, limit: async () => ({ data: rows, error }) };
  const profiles = { select: () => profiles, eq: () => profiles, maybeSingle: async () => ({ data: profile, error }) };
  return { from: vi.fn((t: string) => (t === "workspace_members" ? members : profiles)) } as never;
}

const before = "2026-11-01T10:00:00Z";
const after = new Date(Date.parse(SIGNUPS_CLOSED_AT) + 60_000).toISOString();

describe("closed sign-ups", () => {
  it("sends start buttons to sign-up now that sign-ups are open", () => {
    expect(SIGNUPS_OPEN).toBe(true);
    expect(START_HREF).toBe("/signup");
    expect(START_LABEL).toBe("Get started free");
  });

  it("lets in a new account with no team while sign-ups are open, without reading the database", async () => {
    const client = db(null, { message: "down" });
    expect(await closedOut({ id: "u8", created_at: after }, client)).toBe(false);
    expect((client as unknown as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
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
    expect(await closedOut({ id: "u1", created_at: before }, client, false)).toBe(false);
    expect((client as unknown as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
  });

  it("turns away a new account with no team, however old its first sign-in is", async () => {
    expect(await closedOut({ id: "u2", created_at: after }, db([]), false)).toBe(true);
  });

  it("lets in a new account that a team invited (it is a workspace member)", async () => {
    expect(await closedOut({ id: "u3", created_at: after }, db([{ workspace_id: "w1" }]), false)).toBe(false);
  });

  it("lets in a new account that pays, but not one that only set its own niche", async () => {
    expect(await closedOut({ id: "u5", created_at: after }, db([], null, { niche: "Cafe" }), false)).toBe(true);
    expect(await closedOut({ id: "u6", created_at: after }, db([], null, { niche: null, subscription_status: "active" }), false)).toBe(false);
    expect(await closedOut({ id: "u7", created_at: after }, db([], null, { niche: null, subscription_status: "canceled" }), false)).toBe(true);
  });

  it("turns a new account away when membership can't be read", async () => {
    expect(await closedOut({ id: "u4", created_at: after }, db(null, { message: "down" }), false)).toBe(true);
    expect(await closedOut({ id: "u4", created_at: after }, null, false)).toBe(true); // no service client
  });
});
