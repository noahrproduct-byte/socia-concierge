// The scheduled publisher's own loop, with stand-ins for the database and the platforms: a Facebook post is not
// started late in a run, and a Facebook row abandoned in flight is never offered as a plain retry.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./adapters", () => ({}));
vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  listDue: vi.fn(), loadItem: vi.fn(), claimDestination: vi.fn(async () => true), updateDestination: vi.fn(async () => true), refreshParent: vi.fn(async () => undefined),
}));
vi.mock("../entitlements", async (orig) => ({ ...(await orig<typeof import("../entitlements")>()), getEntitlements: vi.fn(async () => ({})), checkFeature: () => ({ ok: true }) }));

import { registerAdapter, type PublishOutcome } from "./adapter";
import { listDue, loadItem, updateDestination, type DueDestination } from "./db";
import { FACEBOOK_MIN_START_MS, UPLOAD_STALE_HOURS, runDueDestinations } from "./runner";
import { INTERRUPTED_MESSAGE, UNCONFIRMED_CODE } from "./unconfirmed";
import { defaultSettings, type ContentItem, type Platform } from "./types";

const NOW = new Date("2026-12-30T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const due = (platform: Platform, over: Partial<DueDestination> = {}): DueDestination => ({
  id: `d-${platform}`, postId: "p1", userId: "u1", platform, accountId: "123", status: "scheduled",
  scheduledAt: ago(60_000), startedAt: null, publishedAt: null, externalPostId: null, externalContainerId: null,
  permalink: null, errorCode: null, errorMessage: null, retryCount: 0, nextRetryAt: null,
  settings: defaultSettings(platform), createdAt: ago(3600_000), updatedAt: ago(3600_000), ...over,
});

const sent: Platform[] = [];
beforeEach(() => {
  sent.length = 0;
  vi.mocked(updateDestination).mockClear();
  vi.mocked(loadItem).mockResolvedValue({ id: "p1", caption: "hi", media: [], destinations: [] } as unknown as ContentItem);
  for (const platform of ["facebook", "instagram"] as const) {
    registerAdapter({
      platform,
      async publish(): Promise<PublishOutcome> { sent.push(platform); return { status: "published", externalPostId: `${platform}-1`, permalink: null, errorCode: null, errorMessage: null }; },
      async poll(): Promise<PublishOutcome> { sent.push(platform); return { status: "published", externalPostId: `${platform}-1`, permalink: null, errorCode: null, errorMessage: null }; },
    });
  }
});

describe("the scheduled publisher and Facebook", () => {
  it("leaves a Facebook post for the next run when too little time is left, and still sends the others", async () => {
    vi.mocked(listDue).mockResolvedValue([due("facebook"), due("instagram")]);
    const report = await runDueDestinations({}, { now: NOW, budgetMs: FACEBOOK_MIN_START_MS - 2_000 });
    expect(sent).toEqual(["instagram"]);
    expect(report.results.find((r) => r.platform === "facebook")?.result).toBe("waiting: not enough time left in this run");
    // The Facebook row is untouched: no status change, no retry used.
    expect(vi.mocked(updateDestination).mock.calls.filter((c) => c[1] === "d-facebook")).toEqual([]);
  });

  it("sends the Facebook post when the run has time", async () => {
    vi.mocked(listDue).mockResolvedValue([due("facebook")]);
    await runDueDestinations({}, { now: NOW, budgetMs: 60_000 });
    expect(sent).toEqual(["facebook"]);
  });

  it("a Facebook row abandoned in flight says to check the Page; another platform's says to retry", async () => {
    const old = ago((UPLOAD_STALE_HOURS + 1) * 3600_000);
    vi.mocked(listDue).mockResolvedValue([due("facebook", { status: "uploading", startedAt: old, updatedAt: old }), due("instagram", { status: "uploading", startedAt: old, updatedAt: old })]);
    await runDueDestinations({}, { now: NOW, budgetMs: 60_000 });
    expect(sent).toEqual([]);
    const patch = (id: string) => vi.mocked(updateDestination).mock.calls.find((c) => c[1] === id)?.[2];
    expect(patch("d-facebook")).toMatchObject({ status: "failed", errorCode: UNCONFIRMED_CODE, errorMessage: INTERRUPTED_MESSAGE });
    expect(patch("d-instagram")).toMatchObject({ status: "failed", errorCode: "upload_stale" });
  });
});
