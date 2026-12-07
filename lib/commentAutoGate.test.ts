// Automatic replies and background comment drafting ask the active-brand rule (lib/backgroundAi) before any
// model call: automatic replies as a promise the customer made (kept while the brand is in use), drafting for
// the other brands as SOCIA's own work.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Q } from "./backgroundAi/fakeDb.test-util";
import type { Decision } from "./backgroundAi/rule";
import type { CheckOpts, Gate, JobBrand } from "./backgroundAi/load";

const drafted: string[] = [];
vi.mock("./commentDrafts", () => ({
  AUTO_REPLY_MAX: 120,
  autoSafe: () => true,
  // The paid path: one model call per new comment.
  syncCommentDrafts: async (_svc: unknown, owner: string, ws: string | null) => { drafted.push(`${owner}:${ws}`); return {}; },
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
  db = fakeDb((q: Q) => {
    if (q.table === "comment_auto_settings") return { data: auto, error: null };
    if (q.table === "instagram_connections") return { data: connected, error: null };
    if (q.table === "workspaces") return { data: [], error: null };
    return undefined;
  });
});

describe("automatic replies and comment drafting", () => {
  it("keep automatic replies for a brand in use and pause them for one nobody opens", async () => {
    const autoGate = fakeGate((b) => (b.ownerId === "u1" ? { run: true, why: "in_use" } : { run: false, reason: "inactive" }));
    const inbox = fakeGate(() => ({ run: false, reason: "inactive" }));
    await runAutoReplies(db, NOW, 60_000, { autoReplies: autoGate.gate, inboxDrafts: inbox.gate });
    expect(autoGate.asked.map((a) => [a.b.ownerId, a.opts?.promised])).toEqual([["u1", true], ["u2", true]]);
    expect(drafted).toEqual(["u1:w1"]);
  });

  it("draft for the other brands only when the rule lets them through, and never twice for an automatic brand", async () => {
    const autoGate = fakeGate(() => ({ run: false, reason: "inactive" }));
    const inbox = fakeGate((b) => (b.ownerId === "u3" ? { run: true, why: "in_use" } : { run: false, reason: "switched_off" }));
    await runAutoReplies(db, NOW, 60_000, { autoReplies: autoGate.gate, inboxDrafts: inbox.gate });
    // u1 and u2 have automatic replies: the inbox pass leaves them to that switch.
    expect(inbox.asked.map((a) => a.b.ownerId)).toEqual(["u3", "u4"]);
    expect(inbox.asked.every((a) => !a.opts?.promised)).toBe(true);
    expect(drafted).toEqual(["u3:w3"]);
  });

  it("make no model call at all when nothing is in use", async () => {
    const no = (): Decision => ({ run: false, reason: "inactive" });
    const out = await runAutoReplies(db, NOW, 60_000, { autoReplies: fakeGate(no).gate, inboxDrafts: fakeGate(no).gate });
    expect(drafted).toEqual([]);
    expect(out.ran).toBe(0);
    expect(out.inboxesSynced).toBe(0);
  });
});
