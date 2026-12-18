// What an experiment may keep as a post's number: one the platform reported in full, dated when it was read.
import { describe, expect, it, vi } from "vitest";
import { buildPlanOutcome } from "../planOutcomes";
import { EMPTY_SOURCES, destinationLine, type MeasureSources } from "../postResults";
import { storedTikTok, syncTikTok } from "../tiktokData";

const { profile, videos } = vi.hoisted(() => ({ profile: vi.fn(), videos: vi.fn() }));
vi.mock("../tiktokAuth", async (real) => ({ ...(await real<object>()), fetchMyProfile: profile, fetchMyVideos: videos }));

const line = (s: Partial<MeasureSources>, platform: "instagram" | "facebook") => destinationLine({ platform, externalPostId: "p", publishedAt: "2026-12-01T00:00:00Z" }, { ...EMPTY_SOURCES, ...s });

describe("whole numbers only", () => {
  it("has no value when Instagram left out saves or shares, while the result line still shows", () => {
    const ig = (insights?: object) => line({ instagram: [{ id: "p", like_count: 40, comments_count: 9, insights }] as never }, "instagram");
    expect(ig({ saved: 3, shares: 2 }).value).toBe(54);
    expect(ig({ saved: 3 }).value).toBeUndefined();
    expect(ig().value).toBeUndefined();
    expect(ig().measured).toBe(true);
  });
  it("takes Facebook's missing shares as none, and missing reactions as unknown", () => {
    expect(line({ facebook: [{ id: "p", reactions: 5, comments: 1 }] as never }, "facebook").value).toBe(6);
    expect(line({ facebook: [{ id: "p", comments: 1 }] as never }, "facebook").value).toBeUndefined();
  });
});

describe("the time a number was read", () => {
  it("doesn't move for TikTok when only the profile was read", async () => {
    let row: Record<string, unknown> = { open_id: "o", access_token: "t", token_expires_at: "2999-01-01T00:00:00Z", scopes: [] };
    const db = { from: () => ({
      select: () => { const q = { eq: () => q, limit: async () => ({ data: [row], error: null }), maybeSingle: async () => ({ data: row, error: null }), then: (r: (v: unknown) => void) => r({ data: [row], error: null }) }; return q; },
      update: (patch: object) => { row = { ...row, ...patch }; const q = { eq: () => q, then: (r: (v: unknown) => void) => Promise.resolve({ error: null }).then(r) }; return q; },
    }) } as never;
    profile.mockResolvedValue({ openId: "o" });
    videos.mockResolvedValueOnce([{ id: "v", views: 10, createdAt: "2026-12-01T00:00:00Z" }]);
    await syncTikTok(db, "u", null);
    const first = (await storedTikTok(db, "u", null)).at;
    expect(first).toBe(row.last_synced_at);
    videos.mockResolvedValueOnce(null);
    await new Promise((r) => setTimeout(r, 5));
    await syncTikTok(db, "u", null);
    expect(row.last_synced_at).not.toBe(first);
    expect((await storedTikTok(db, "u", null)).at).toBe(first);
  });

  it("is unknown for a YouTube video that isn't known to be this account's", () => {
    const at = "2026-12-08T00:00:00Z", views = { views: 5, likes: 0, comments: 0 };
    const sources = { ...EMPTY_SOURCES, from: { youtube: { account: null, at } }, youtube: { mine: views, other: views }, youtubeRecent: [{ videoId: "mine", views: 5 }] } as never;
    const read = (mediaId: string) => buildPlanOutcome({ id: "p", created_at: at, data: { weeklyPlan: [{ day: "Friday", concept: "c", posted: { source: "platform", platform: "youtube", mediaId, at } }] } as never }, [], [], sources, new Date(at)).items[0].results[0];
    expect(read("mine")).toMatchObject({ account: null, readAt: at });
    expect(read("other")).toMatchObject({ account: null, readAt: null });
  });
});
