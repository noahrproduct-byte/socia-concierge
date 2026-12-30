// A comment is answered once through SOCIA, even when the same Instagram account is connected under two SOCIA
// accounts (one with automatic replies on, one answering by hand): the 2026-11-08 double replies.
import { describe, it, expect, vi, beforeEach } from "vitest";

const replyToComment = vi.fn(async () => ({ ok: true as const, replyId: "reply-1" }));
vi.mock("./anthropic", () => ({ anthropic: { messages: { create: vi.fn() } }, MODEL: "m", modelFor: () => "m", effortFor: () => ({}) }));
vi.mock("./aiUsage", () => ({ recordAiUsage: () => {} }));
vi.mock("./facebookSync", () => ({ getFbSnapshot: async () => null }));
vi.mock("./instagramSync", () => ({ getIgSnapshot: async () => null, getActiveConnection: async () => null }));
vi.mock("./comments", () => ({ fetchFacebookComments: async () => ({ comments: [] }), fetchInstagramComments: async () => ({ comments: [] }), replyToComment: (...a: unknown[]) => replyToComment(...(a as [])) }));

import { ANSWERED_ELSEWHERE, BEING_SENT, CHANGED, NOT_SAVED, SEND_LEASE_MS, answeredElsewhere, redraftComment, sendCommentDraft } from "./commentDrafts";

type Row = { id: string; user_id: string; workspace_id: string | null; platform: "instagram" | "facebook"; comment_id: string; status: string; draft: string | null; sent_reply_id?: string | null; error?: string | null };

/** A small stand-in for the comment_drafts table: `as` limits reads and writes to one owner, as the signed-in client does. */
function table(rows: Row[], as?: string, opts: { failReads?: boolean; failWrites?: boolean } = {}) {
  const from = () => {
    const filters: ((r: Row) => boolean)[] = as ? [(r) => r.user_id === as] : [];
    let patch: Partial<Row> | null = null;
    let returning = false;
    let cap = Infinity;
    const run = () => {
      if (opts.failReads && !patch) return { data: null, error: { message: "down" } };
      if (opts.failWrites && patch) return { data: null, error: { message: "down" } };
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      // As the database does: the rows are matched as they stand, then changed; `select` after `update` hands them back.
      if (patch) { hit.forEach((r) => Object.assign(r, patch)); return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
      // Copies, as a real read gives: what a caller read does not change when the row is written later.
      return { data: hit.slice(0, cap).map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => { if (patch) returning = true; return q; },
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

const row = (o: Partial<Row> & { updated_at?: string }): Row => ({ id: "d1", user_id: "owner-a", workspace_id: "ws-a", platform: "instagram", comment_id: "c1", status: "drafted", draft: "Thank you!", updated_at: "2026-11-01T00:00:00.000Z", ...o } as Row);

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

describe("sendCommentDraft: one send per comment, however many start at once", () => {
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  it("two sends of one draft at the same moment reply once; the other is told it is being sent", async () => {
    const rows = [row({})];
    const both = await Promise.all([
      sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows)),
      sendCommentDraft(table(rows), "owner-a", "d1", "Thank you!", "ws-a", table(rows)),
    ]);
    expect(replyToComment).toHaveBeenCalledTimes(1);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ ok: false, sending: true, error: CHANGED });
    expect(rows[0]).toMatchObject({ status: "sent", sent_reply_id: "reply-1" });
  });

  it("a draft another send holds is left alone: nothing is sent and the row is not touched", async () => {
    const held = ago(5_000);
    const rows = [row({ status: "approved", updated_at: held })];
    const r = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows));
    expect(r).toMatchObject({ ok: false, sending: true, error: BEING_SENT });
    expect(replyToComment).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: "approved", updated_at: held });
  });

  it("a draft left held by a send that died can be sent once the hold has run out, by one sender only", async () => {
    const rows = [row({ status: "approved", updated_at: ago(SEND_LEASE_MS + 1_000) })];
    const both = await Promise.all([
      sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows)),
      sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows)),
    ]);
    expect(replyToComment).toHaveBeenCalledTimes(1);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ sending: true });
  });

  it("a failed reply can be sent again", async () => {
    const rows = [row({ status: "failed", error: "The platform rejected the reply." })];
    const r = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", table(rows));
    expect(r.ok).toBe(true);
    expect(replyToComment).toHaveBeenCalledTimes(1);
  });

  it("when the hold cannot be saved, nothing is sent", async () => {
    const rows = [row({})];
    const r = await sendCommentDraft(table(rows, "owner-a", { failWrites: true }), "owner-a", "d1", "Thank you!", "ws-a", null);
    expect(r).toEqual({ ok: false, error: NOT_SAVED });
    expect(replyToComment).not.toHaveBeenCalled();
    expect(rows[0].status).toBe("drafted");
  });
});

/** A service client whose "already answered?" read waits until `open()` is called: holds one send between its read and its claim. */
function gated() {
  let open = () => {};
  const gate = new Promise<void>((r) => { open = r; });
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "neq", "limit"]) q[k] = () => q;
  q.then = (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => gate.then(() => ({ data: [], error: null })).then(ok, no);
  return { svc: { from: () => q } as never, open };
}

describe("sendCommentDraft: a row touched since it was read is not sent", () => {
  it("two retries of a failed reply: the slow one does not send after the fast one tried and failed again", async () => {
    const rows = [row({ status: "failed", error: "Timed out." })];
    const slow = gated();
    const a = sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", slow.svc);
    replyToComment.mockResolvedValueOnce({ ok: false, error: "Timed out." } as never);
    const b = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", null);
    expect(b).toMatchObject({ ok: false, error: "Timed out." });
    expect(rows[0].status).toBe("failed");
    slow.open();
    expect(await a).toMatchObject({ ok: false, sending: true, error: CHANGED });
    expect(replyToComment).toHaveBeenCalledTimes(1);
  });

  it("a reply skipped while a send was starting is not sent", async () => {
    const rows = [row({})];
    const slow = gated();
    const a = sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", slow.svc);
    Object.assign(rows[0], { status: "skipped", updated_at: new Date().toISOString() });
    slow.open();
    expect(await a).toMatchObject({ ok: false, sending: true });
    expect(replyToComment).not.toHaveBeenCalled();
    expect(rows[0].status).toBe("skipped");
  });

  it("the timer's send (onlyDrafted) leaves a row that has since failed, been skipped or been held", async () => {
    for (const status of ["failed", "skipped", "approved"]) {
      const rows = [row({ status })];
      const r = await sendCommentDraft(table(rows), "owner-a", "d1", "Thank you!", "ws-a", table(rows), { onlyDrafted: true });
      expect([status, r.ok, r.sending]).toEqual([status, false, true]);
      expect(rows[0].status).toBe(status);
    }
    expect(replyToComment).not.toHaveBeenCalled();
  });

  it("a reply that already went out is named as sent, with the row, so the inbox can show it as sent", async () => {
    const rows = [row({ status: "sent", sent_reply_id: "r9" })];
    const r = await sendCommentDraft(table(rows, "owner-a"), "owner-a", "d1", "Thank you!", "ws-a", null);
    expect(r).toMatchObject({ ok: false, alreadySent: true, draft: { status: "sent", sent_reply_id: "r9" } });
    expect(replyToComment).not.toHaveBeenCalled();
  });
});

describe("redraftComment: a new suggestion never reopens a reply that went out meanwhile", () => {
  it("leaves the row as sent when the reply was sent while the suggestion was being written", async () => {
    const { anthropic } = await import("./anthropic");
    const rows = [{ ...row({}), comment_text: "Love this!", author: "@mia", account_id: "ig1", post_id: "m1", post_caption: null, comment_created_at: "2026-11-01T00:00:00Z" } as Row];
    (anthropic.messages.create as unknown as { mockImplementationOnce: (f: () => unknown) => void }).mockImplementationOnce(async () => {
      Object.assign(rows[0], { status: "sent", sent_reply_id: "r1", updated_at: new Date().toISOString() });
      return { content: [{ type: "text", text: "Thanks so much, Mia!" }], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn" };
    });
    await redraftComment(table(rows, "owner-a"), "owner-a", "d1", {} as never, "ws-a");
    expect(rows[0]).toMatchObject({ status: "sent", sent_reply_id: "r1", draft: "Thank you!" });
  });
});
