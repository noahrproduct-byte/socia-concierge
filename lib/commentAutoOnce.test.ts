// The automatic-replies job never answers a comment SOCIA already answered from another account, and such a
// comment does not use one of the hour's sends (the 2026-11-08 double replies).
import { describe, it, expect, vi, beforeEach } from "vitest";

const replyToComment = vi.fn(async () => ({ ok: true as const, replyId: "reply-1" }));
const rateHit = vi.fn(async () => "ok" as const);
vi.mock("./anthropic", () => ({ anthropic: { messages: { create: vi.fn() } }, MODEL: "m", modelFor: () => "m", effortFor: () => ({}) }));
vi.mock("./aiUsage", () => ({ recordAiUsage: () => {} }));
vi.mock("./facebookSync", () => ({ getFbSnapshot: async () => null }));
vi.mock("./instagramSync", () => ({ getIgSnapshot: async () => null, getActiveConnection: async () => null }));
vi.mock("./comments", () => ({ fetchFacebookComments: async () => ({ comments: [] }), fetchInstagramComments: async () => ({ comments: [] }), replyToComment: (...a: unknown[]) => replyToComment(...(a as [])) }));
vi.mock("./profile", () => ({ getProfile: async () => ({}) }));
vi.mock("./commentBrand", () => ({ brandVoiceFrom: () => ({}) }));
vi.mock("./workspaces", () => ({ workspacesByIds: async () => new Map(), isMissingColumnError: () => false, activeWorkspaceId: async () => null, workspacesEnabled: () => true }));
vi.mock("./oauth/runtime", () => ({ rateHit: (...a: unknown[]) => rateHit(...(a as [])) }));
vi.mock("./commentDrafts", async (orig) => ({ ...(await orig<typeof import("./commentDrafts")>()), syncCommentDrafts: async () => ({}) }));

import { autoReplyBrand } from "./commentAuto";
import { ANSWERED_ELSEWHERE } from "./commentDraftFlags";

type Row = Record<string, unknown> & { id: string; user_id: string; status: string };

/** A small stand-in for comment_drafts, read and written as the service client does (every account's rows). */
function table(rows: Row[]) {
  const from = () => {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Record<string, unknown> | null = null;
    let returning = false;
    let cap = Infinity;
    const run = () => {
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      // As the database does: the rows are matched as they stand, then changed; `select` after `update` hands them back.
      if (patch) { hit.forEach((r) => Object.assign(r, patch)); return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
      return { data: hit.slice(0, cap), error: null };
    };
    const q = {
      select: () => { if (patch) returning = true; return q; },
      update: (p: Record<string, unknown>) => { patch = p; return q; },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
      neq: (k: string, v: unknown) => { filters.push((r) => r[k] !== v); return q; },
      is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return q; },
      order: () => q,
      limit: (n: number) => { cap = n; return q; },
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    };
    return q;
  };
  return { from } as never;
}

const now = new Date("2026-11-09T00:30:00Z");
const on = "2026-11-04T04:56:00Z";
const row = (o: Partial<Row>): Row => ({
  id: "d1", user_id: "owner-b", workspace_id: "ws-b", platform: "instagram", account_id: "ig1", post_id: "m1", comment_id: "c1", author: "@mia",
  comment_text: "Love this!", comment_created_at: "2026-11-08T23:25:00Z", post_caption: null, draft: "Thank you, Mia!", status: "drafted",
  sent_reply_id: null, error: null, auto_ok: true, sent_automatically: false, ...o,
});

beforeEach(() => { replyToComment.mockClear(); rateHit.mockClear(); });

describe("autoReplyBrand: a comment already answered from another SOCIA account", () => {
  it("is set aside with the reason, sends nothing and uses none of the hour's sends", async () => {
    const rows = [row({}), row({ id: "hand", user_id: "owner-a", workspace_id: "ws-a", status: "sent", auto_ok: null, sent_reply_id: "r0" })];
    const out = await autoReplyBrand(table(rows), "owner-b", "ws-b", on, now);
    expect(out).toMatchObject({ sent: 0, failed: 0 });
    expect(replyToComment).not.toHaveBeenCalled();
    expect(rateHit).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: "skipped", error: ANSWERED_ELSEWHERE, sent_automatically: false });
  });
  it("still answers a comment nobody has answered, and marks it sent automatically", async () => {
    const rows = [row({}), row({ id: "other", user_id: "owner-a", workspace_id: "ws-a", status: "drafted" })];
    const out = await autoReplyBrand(table(rows), "owner-b", "ws-b", on, now);
    expect(out).toMatchObject({ sent: 1, failed: 0 });
    expect(replyToComment).toHaveBeenCalledTimes(1);
    expect(rows[0]).toMatchObject({ status: "sent", sent_automatically: true });
    expect(rows[1].status).toBe("drafted");
  });
});

describe("autoReplyBrand: two runs at the same moment", () => {
  it("answer each comment once, and the run that lost the comment does not count it as a failure", async () => {
    const rows = [row({ updated_at: "2026-11-08T23:30:00.000Z" })];
    const db = table(rows);
    const [a, b] = await Promise.all([autoReplyBrand(db, "owner-b", "ws-b", on, now), autoReplyBrand(db, "owner-b", "ws-b", on, now)]);
    expect(replyToComment).toHaveBeenCalledTimes(1);
    expect(a.sent + b.sent).toBe(1);
    expect(a.failed + b.failed).toBe(0);
    expect(rows[0]).toMatchObject({ status: "sent", sent_automatically: true });
  });
});
