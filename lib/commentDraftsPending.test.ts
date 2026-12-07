// Comment reading and storing never waits for the active-brand rule: with drafting paused (draft: false) new
// comments are stored as DRAFT_PENDING with no model call, and the next sync that drafts fills them in.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, filterOf, type Q } from "./backgroundAi/fakeDb.test-util";
import { DRAFT_PENDING } from "./commentDraftFlags";

const modelCalls: string[] = [];
vi.mock("./anthropic", () => ({
  modelFor: () => "model",
  effortFor: () => ({}),
  anthropic: { messages: { create: async (p: { messages: { content: string }[] }) => { modelCalls.push(p.messages[0].content); return { content: [{ type: "text", text: "Thank you!" }] }; } } },
}));
vi.mock("./aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("./facebookSync", () => ({ getFbSnapshot: async () => null }));
vi.mock("./instagramSync", () => ({ getIgSnapshot: async () => ({ followers_count: 10, media: [{ id: "m1", timestamp: "2026-12-05T00:00:00Z", comments_count: 2 }] }) }));
let comments: { commentId: string; text: string }[] = [];
vi.mock("./comments", () => ({
  fetchFacebookComments: async () => ({ comments: [], postsChecked: 0, postsFailed: 0, problem: null, returned: 0 }),
  fetchInstagramComments: async () => ({
    comments: comments.map((c) => ({ platform: "instagram", accountId: "a", postId: "m1", postCaption: null, commentId: c.commentId, author: "@mia", text: c.text, createdAt: "2026-12-05T10:00:00Z", likeCount: null })),
    postsChecked: 1, postsFailed: 0, problem: null, returned: comments.length,
  }),
  replyToComment: async () => ({ ok: true, replyId: "r" }),
}));

const { syncCommentDrafts } = await import("./commentDrafts");

type Stored = Record<string, unknown>;
let stored: Stored[];
let db: ReturnType<typeof fakeDb>;
const brand = { name: "Cafe", niche: null, location: null, notes: null } as never;

beforeEach(() => {
  modelCalls.length = 0;
  stored = [];
  comments = [{ commentId: "c1", text: "Love this" }, { commentId: "c2", text: "So good" }];
  db = fakeDb((q: Q) => {
    if (q.table !== "comment_drafts") return undefined;
    if (q.op === "upsert") { stored.push({ id: `id-${stored.length}`, ...(q.payload as Stored) }); return { data: null, error: null }; }
    if (q.op === "update") {
      const r = stored.find((x) => x.id === filterOf(q, "id") && x.error === filterOf(q, "error"));
      if (r) Object.assign(r, q.payload as Stored);
      return { data: null, error: null };
    }
    // The seen check, then the pending ones.
    if (filterOf(q, "comment_id", "in")) return { data: stored.map((r) => ({ platform: r.platform, comment_id: r.comment_id })), error: null };
    return { data: stored.filter((r) => r.status === "drafted" && r.error === filterOf(q, "error")), error: null };
  });
});

describe("comments while drafting is paused", () => {
  it("are read and stored with no model call, marked as waiting for a draft", async () => {
    const r = await syncCommentDrafts(db, "u1", "w1", brand, { classify: true, draft: false });
    expect(modelCalls).toEqual([]);
    expect(stored.map((s) => [s.comment_id, s.draft, s.status, s.error, s.workspace_id])).toEqual([
      ["c1", null, "drafted", DRAFT_PENDING, "w1"],
      ["c2", null, "drafted", DRAFT_PENDING, "w1"],
    ]);
    expect(r).toMatchObject({ newComments: 2, drafted: 0 });
  });

  it("get their drafts from the next sync that drafts", async () => {
    await syncCommentDrafts(db, "u1", "w1", brand, { draft: false });
    comments = [];
    const r = await syncCommentDrafts(db, "u1", "w1", brand, {});
    expect(modelCalls).toHaveLength(2);
    expect(stored.map((s) => [s.comment_id, s.draft, s.error])).toEqual([["c1", "Thank you!", null], ["c2", "Thank you!", null]]);
    expect(r.drafted).toBe(2);
  });

  it("are drafted as before when drafting runs", async () => {
    const r = await syncCommentDrafts(db, "u1", "w1", brand, {});
    expect(modelCalls).toHaveLength(2);
    expect(stored.every((s) => s.draft === "Thank you!" && s.error == null)).toBe(true);
    expect(r.drafted).toBe(2);
  });
});
