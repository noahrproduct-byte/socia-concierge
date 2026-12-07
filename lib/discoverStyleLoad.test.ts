import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeCacheTable } from "./analysisCache.testkit";

const create = vi.fn();
const events: { name: string; props: Record<string, unknown> }[] = [];
const registry = { model: "claude-sonnet-5-5" };
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, modelFor: () => registry.model, effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("@/lib/events", () => ({ trackEvent: async (_c: unknown, _u: string, name: string, props: Record<string, unknown>) => { events.push({ name, props }); } }));
vi.mock("@/lib/nicheScan/study", () => ({ coverImage: async (u: string | null) => (u ? { media_type: "image/jpeg", data: "QUJD" } : null) }));
vi.mock("@/lib/intel/understandLoad", () => ({ currentDetail: async () => ({}), freshDetail: async () => ({}) }));
vi.mock("@/lib/workspaces", () => ({ updateWorkspace: async () => true }));
vi.mock("@/lib/context", () => ({ brandWorkspace: () => null }));

import { styleAccounts, coverStore, coverStyleVersion, COVER_STYLE_PREFIX } from "./discoverStyleLoad";

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-12-07T12:00:00Z");

/** The model labels every cover it is sent with the given style. */
function answerAll(style: string) {
  create.mockImplementation(async (req: { messages: { content: { type: string; text?: string }[] }[] }) => {
    const ids = req.messages[0].content.filter((b) => b.type === "text").map((b) => /^\[(.+)\]$/.exec(b.text ?? "")?.[1]).filter(Boolean);
    return { content: [{ type: "text", text: JSON.stringify({ covers: ids.map((id) => ({ id, style })) }) }], usage: {} };
  });
}
const account = (handle: string, codes: string[]) => ({ key: `instagram:${handle}`, thumbs: codes.map((c) => `https://cdn.example/${c}.jpg`), codes });

describe("Discover cover styles are read once per cover", () => {
  beforeEach(() => { create.mockReset(); events.length = 0; registry.model = "claude-sonnet-5-5"; vi.spyOn(console, "error").mockImplementation(() => undefined); });

  it("the same customer meeting the same covers again (any brand, a week later) pays nothing and gets the same style", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    answerAll("animated");
    const first = await styleAccounts(OWNER_A, [account("rival", ["AAAAA1", "AAAAA2", "AAAAA3"])], now);
    expect(create).toHaveBeenCalledTimes(1);
    expect(t.rows.size).toBe(3);
    expect([...t.rows.keys()][0]).toBe(`${COVER_STYLE_PREFIX}:${coverStyleVersion()}:${OWNER_A}:ig:AAAAA1`);
    // Only the label is kept: nothing about the brand or the account.
    expect([...t.rows.values()][0].data).toEqual({ style: "animated" });

    create.mockReset();
    const second = await styleAccounts(OWNER_A, [account("rival", ["AAAAA1", "AAAAA2", "AAAAA3"])], new Date(now.getTime() + 8 * 86_400_000));
    expect(create).not.toHaveBeenCalled();
    expect(second["instagram:rival"].style).toBe(first["instagram:rival"].style);
    expect(events).toEqual([{ name: "analysis_reused", props: expect.objectContaining({ reused: true, feature: "discover_styles", items: 3 }) }]);
  });

  it("another customer meeting the same covers pays for its own read: nothing one customer's covers said reaches another", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    answerAll("animated");
    await styleAccounts(OWNER_A, [account("rival", ["AAAAA1"])], now);
    create.mockReset();
    answerAll("talking");
    const b = await styleAccounts(OWNER_B, [account("rival", ["AAAAA1"])], now);
    expect(create).toHaveBeenCalledTimes(1);
    expect(b["instagram:rival"].style).toBe("talking");
    expect(t.rows.size).toBe(2);
  });

  it("a code that is not a short code is never used in a key", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    answerAll("animated");
    await styleAccounts(OWNER_A, [account("rival", ["bad:code/x"])], now);
    expect(t.rows.size).toBe(0);
  });

  it("reads only the covers it has not seen before", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    answerAll("talking");
    await styleAccounts(OWNER_A, [account("rival", ["BBBBB1", "BBBBB2"])], now);
    create.mockReset();
    answerAll("talking");
    await styleAccounts(OWNER_A, [account("rival", ["BBBBB1", "BBBBB2", "BBBBB9"])], now);
    expect(create).toHaveBeenCalledTimes(1);
    const sent = (create.mock.calls[0][0] as { messages: { content: { type: string; text?: string }[] }[] }).messages[0].content.filter((b) => b.type === "image");
    expect(sent).toHaveLength(1);
  });

  it("a changed classifier version pays again", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    // A row kept under an older version of the instructions is not this version's.
    t.rows.set(`${COVER_STYLE_PREFIX}:v0-old:${OWNER_A}:ig:CCCCC1`, { niche: `${COVER_STYLE_PREFIX}:v0-old:${OWNER_A}:ig:CCCCC1`, data: { style: "slides" }, updated_at: now.toISOString() });
    answerAll("filmed");
    const r = await styleAccounts(OWNER_A, [account("rival", ["CCCCC1"])], now);
    expect(create).toHaveBeenCalledTimes(1);
    expect(r["instagram:rival"].style).toBe("filmed");
  });

  it("a change of model in the task registry reads the covers again", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    answerAll("animated");
    await styleAccounts(OWNER_A, [account("rival", ["GGGGG1"])], now);
    registry.model = "claude-haiku-5-5";
    await styleAccounts(OWNER_A, [account("rival", ["GGGGG1"])], now);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("a kept label older than the retention is read again", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    const key = `${COVER_STYLE_PREFIX}:${coverStyleVersion()}:${OWNER_A}:ig:DDDDD1`;
    t.rows.set(key, { niche: key, data: { style: "slides" }, updated_at: new Date(now.getTime() - 31 * 86_400_000).toISOString() });
    answerAll("skit");
    const r = await styleAccounts(OWNER_A, [account("rival", ["DDDDD1"])], now);
    expect(create).toHaveBeenCalledTimes(1);
    expect(r["instagram:rival"].style).toBe("skit");
  });

  it("a failed first read keeps nothing, so the next read pays and works", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    create.mockRejectedValueOnce(new Error("overloaded"));
    await expect(styleAccounts(OWNER_A, [account("rival", ["EEEEE1"])], now)).rejects.toThrow(/overloaded/);
    expect(t.rows.size).toBe(0);
    // An answer with nothing usable is not kept either.
    create.mockResolvedValueOnce({ content: [{ type: "text", text: "not json" }], usage: {} });
    expect(await styleAccounts(OWNER_A, [account("rival", ["EEEEE1"])], now)).toEqual({});
    expect(t.rows.size).toBe(0);
    answerAll("screen");
    const r = await styleAccounts(OWNER_A, [account("rival", ["EEEEE1"])], now);
    expect(r["instagram:rival"].style).toBe("screen");
    expect(t.rows.size).toBe(1);
  });

  it("covers with no short code (the brand's own) are read as before and never kept", async () => {
    const t = fakeCacheTable();
    coverStore.svc = () => t.svc as never;
    answerAll("talking");
    await styleAccounts(OWNER_A, [{ key: "own", thumbs: ["https://cdn.example/own.jpg"] }], now);
    await styleAccounts(OWNER_A, [{ key: "own", thumbs: ["https://cdn.example/own.jpg"] }], now);
    expect(create).toHaveBeenCalledTimes(2);
    expect(t.rows.size).toBe(0);
  });

  it("with the store unreadable it pays as it did before", async () => {
    const t = fakeCacheTable({ failReads: true, failWrites: true });
    coverStore.svc = () => t.svc as never;
    answerAll("animated");
    const r = await styleAccounts(OWNER_A, [account("rival", ["FFFFF1"])], now);
    expect(r["instagram:rival"].style).toBe("animated");
    expect(create).toHaveBeenCalledTimes(1);
  });
});
