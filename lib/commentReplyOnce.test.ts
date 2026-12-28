// A comment is answered once through SOCIA, even when the same Instagram account is connected under two SOCIA
// accounts (one with automatic replies on, one answering by hand): the 2026-11-08 double replies.
import { describe, it, expect, vi, beforeEach } from "vitest";

const replyToComment = vi.fn(async () => ({ ok: true as const, replyId: "reply-1" }));
vi.mock("./anthropic", () => ({ anthropic: { messages: { create: vi.fn() } }, MODEL: "m", modelFor: () => "m", effortFor: () => ({}) }));
vi.mock("./aiUsage", () => ({ recordAiUsage: () => {} }));
vi.mock("./facebookSync", () => ({ getFbSnapshot: async () => null }));
vi.mock("./instagramSync", () => ({ getIgSnapshot: async () => null, getActiveConnection: async () => null }));
vi.mock("./comments", () => ({ fetchFacebookComments: async () => ({ comments: [] }), fetchInstagramComments: async () => ({ comments: [] }), replyToComment: (...a: unknown[]) => replyToComment(...(a as [])) }));

import { ANSWERED_ELSEWHERE, answeredElsewhere, sendCommentDraft } from "./commentDrafts";

type Row = { id: string; user_id: string; workspace_id: string | null; platform: "instagram" | "facebook"; comment_id: string; status: string; draft: string | null; sent_reply_id?: string | null; error?: string | null };

/** A small stand-in for the comment_drafts table: `as` limits reads and writes to one owner, as the signed-in client does. */
function table(rows: Row[], as?: string, opts: { failReads?: boolean } = {}) {
  const from = () => {
    const filters: ((r: Row) => boolean)[] = as ? [(r) => r.user_id === as] : [];
    let patch: Partial<Row> | null = null;
    let cap = Infinity;
    const run = () => {
      if (opts.failReads && !patch) return { data: null, error: { message: "down" } };
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (patch) { hit.forEach((r) => Object.assign(r, patch)); return { data: null, error: null }; }
      return { data: hit.slice(0, cap), error: null };
    };
    const q = {
      select: () => q,
      update: (p: Partial<Row>) => { patch = p; return q; },
      eq: (k: keyof Row, v: unknown) => { filters.push((r) => r[k] === v); return q; },
      neq: (k: keyof Row, v: unknown) => { filters.push((r) => r[k] !== v); return q; },
      limit: (n: number) => { cap = n; return q; },
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    };
    return q;
  };
  return { from } as never;
}

const row = (o: Partial<Row>): Row => ({ id: "d1", user_id: "owner-a", workspace_id: "ws-a", platform: "instagram", comment_id: "c1", status: "drafted", draft: "Thank you!", ...o });

beforeEach(() => replyToComment.mockClear());

describe("answeredElsewhere: has SOCIA already replied to this comment from any account", () => {
  it("is true when another account's reply to the same comment was sent", async () => {
    const rows = [row({}), row({ id: "d2", user_id: "owner-b", workspace_id: "ws-b", status: "sent" })];
    expect(await answeredElsewhere(table(rows), rows[0])).toBe(true);
  });
  it("is false when the other reply is only drafted, skipped or failed, or is for another comment or platform", async () => {
    const others: Partial<Row>[] = [{ status: "drafted" }, { status: "skipped" }, { status: "failed" }, { status: "sent", comment_id: "c2" }, { status: "sent", platform: "facebook" }];
    for (const other of others) {
      const rows = [row({}), row({ id: "d2", user_id: "owner-b", ...other })];
      expect(await answeredElsewhere(table(rows), rows[0])).toBe(false);
    }
  });
  it("never counts the draft itself, and a failed read never blocks a reply", async () => {
    const rows = [row({ status: "sent" })];
    expect(await answeredElsewhere(table(rows), rows[0])).toBe(false);
    expect(await answeredElsewhere(table([row({}), row({ id: "d2", user_id: "owner-b", status: "sent" })], undefined, { failReads: true }), rows[0])).toBe(false);
  });
});

describe("sendCommentDraft: a comment is answered once", () => {
  it("sets the draft aside and sends nothing when another account already replied (the automatic job after a hand reply)", async () => {
    const rows = [row({}), row({ id: "d2", user_id: "owner-b", workspace_id: "ws-b", status: "sent" })];
    const r = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows));
    expect(r).toMatchObject({ ok: false, answered: true, error: ANSWERED_ELSEWHERE });
    expect(replyToComment).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: "skipped", error: ANSWERED_ELSEWHERE });
    expect(rows[1].status).toBe("sent");
  });
  it("sends as before when nobody has replied", async () => {
    const rows = [row({}), row({ id: "d2", user_id: "owner-b", workspace_id: "ws-b", status: "drafted" })];
    const r = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows));
    expect(r.ok).toBe(true);
    expect(replyToComment).toHaveBeenCalledTimes(1);
    expect(rows[0]).toMatchObject({ status: "sent", sent_reply_id: "reply-1" });
    expect(rows[1].status).toBe("drafted");
  });
  it("sends as before when no service client is given (the check is skipped, not failed)", async () => {
    const rows = [row({}), row({ id: "d2", user_id: "owner-b", status: "sent" })];
    const r = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", null);
    expect(r.ok).toBe(true);
    expect(replyToComment).toHaveBeenCalledTimes(1);
  });
});
