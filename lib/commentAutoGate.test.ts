// Background comment drafting for brands without automatic replies asks the active-brand rule (lib/backgroundAi)
// before any model call. Automatic replies never do: the customer turned them on to work while they are away.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Q } from "./backgroundAi/fakeDb.test-util";
import type { Decision } from "./backgroundAi/rule";
import type { CheckOpts, Gate, JobBrand } from "./backgroundAi/load";

const drafted: string[] = [];
const storedOnly: string[] = [];
vi.mock("./commentDrafts", () => ({
  AUTO_REPLY_MAX: 120,
  autoSafe: () => true,
  // The paid path: one model call per new comment.
  // Comments are read and stored on every call; `draft: false` means no model call (only drafting is gated).
  syncCommentDrafts: async (_svc: unknown, owner: string, ws: string | null, _b: unknown, opts: { draft?: boolean }) => {
    (opts.draft === false ? storedOnly : drafted).push(`${owner}:${ws}`);
    return {};
  },
  sendCommentDraft: async () => ({ ok: true }),
}));
vi.mock("./entitlements", () => ({ getEntitlements: async () => ({ plan: "growth" }), canUseFeature: () => true }));
vi.mock("./aiSpend", () => ({ aiBudgetDenied: async () => false }));
vi.mock("./profile", () => ({ getProfile: async () => null }));
vi.mock("./commentBrand", () => ({ brandVoiceFrom: () => ({}) }));
vi.mock("./oauth/runtime", () => ({ rateHit: async () => "ok" }));

const { runAutoReplies } = await import("./commentAuto");

const NOW = new Date("2026-12-06T12:00:00Z");

function fakeGate(decide: (b: JobBrand) => Decision) {
  const asked: { b: JobBrand; opts?: CheckOpts }[] = [];
  const gate: Gate = {
    counts: { considered: 0, ran: 0, skippedInactive: 0, skippedUnchanged: 0, skippedSwitchedOff: 0, skippedPaused: 0, skippedUnreadable: 0 },
    prime: async () => undefined,
    check: async (b, opts) => { asked.push({ b, opts }); return decide(b); },
    finish: async () => gate.counts,
  };
  return { gate, asked };
}

const auto = [{ user_id: "u1", workspace_id: "w1", enabled_at: "2026-12-01T00:00:00Z" }, { user_id: "u2", workspace_id: "w2", enabled_at: "2026-12-01T00:00:00Z" }];
const connected = [{ user_id: "u1", workspace_id: "w1" }, { user_id: "u2", workspace_id: "w2" }, { user_id: "u3", workspace_id: "w3" }, { user_id: "u4", workspace_id: "w4" }];
let db: ReturnType<typeof fakeDb>;

beforeEach(() => {
  drafted.length = 0;
  storedOnly.length = 0;
  db = fakeDb((q: Q) => {
    if (q.table === "comment_auto_settings") return { data: auto, error: null };
    if (q.table === "instagram_connections") return { data: connected, error: null };
    if (q.table === "workspaces") return { data: [], error: null };
    return undefined;
  });
});

describe("automatic replies and comment drafting", () => {
  it("answer for every brand with automatic replies on, even when nobody has opened it lately", async () => {
    const inbox = fakeGate(() => ({ run: false, reason: "inactive" }));
    const out = await runAutoReplies(db, NOW, 60_000, { inboxDrafts: inbox.gate });
    // The rule is never asked about them: the customer turned them on to work while they are away.
    expect(inbox.asked.map((a) => a.b.ownerId)).not.toContain("u1");
    expect(inbox.asked.map((a) => a.b.ownerId)).not.toContain("u2");
    expect(drafted).toEqual(["u1:w1", "u2:w2"]);
    expect(out.ran).toBe(2);
  });

  it("still stop automatic replies for a paused brand", async () => {
    db = fakeDb((q: Q) => {
      if (q.table === "comment_auto_settings") return { data: auto, error: null };
      if (q.table === "instagram_connections") return { data: connected, error: null };
      if (q.table === "workspaces") return { data: [{ id: "w2", owner_id: "u2", name: "w2", is_default: false, plan_suspended_at: "2026-11-01", created_at: "2026-01-01" }], error: null };
      return undefined;
    });
    await runAutoReplies(db, NOW, 60_000, { inboxDrafts: fakeGate(() => ({ run: false, reason: "inactive" })).gate });
    expect(drafted).toEqual(["u1:w1"]);
  });

  it("read and store every other brand's comments, and draft only where the rule lets them through", async () => {
    const inbox = fakeGate((b) => (b.ownerId === "u3" ? { run: true, why: "in_use" } : { run: false, reason: "switched_off" }));
    const out = await runAutoReplies(db, NOW, 60_000, { inboxDrafts: inbox.gate });
    // u1 and u2 have automatic replies: the inbox pass leaves them to that switch.
    expect(inbox.asked.map((a) => a.b.ownerId)).toEqual(["u3", "u4"]);
    expect(inbox.asked.every((a) => !a.opts?.promised)).toBe(true);
    expect(drafted).toEqual(["u1:w1", "u2:w2", "u3:w3"]);
    expect(storedOnly).toEqual(["u4:w4"]);
    expect(out.inboxesSynced).toBe(2);
  });

  it("still read and store comments, with no drafting, when nothing is in use or use can't be read", async () => {
    for (const reason of ["inactive", "unreadable"] as const) {
      drafted.length = 0; storedOnly.length = 0;
      await runAutoReplies(db, NOW, 60_000, { inboxDrafts: fakeGate(() => ({ run: false, reason })).gate });
      expect(drafted).toEqual(["u1:w1", "u2:w2"]);
      expect(storedOnly).toEqual(["u3:w3", "u4:w4"]);
    }
  });
});
