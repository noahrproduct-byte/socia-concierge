// A Facebook post is never sent a second time when SOCIA can't tell whether the first one went out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTERRUPTED_MESSAGE, MIN_CREATE_MS, OUT_OF_TIME_CODE, OUT_OF_TIME_MESSAGE, UNCONFIRMED_CODE, UNCONFIRMED_MESSAGE, facebookAdapter, fbPost, noAnswer } from "./adapters/facebook";
import { FACEBOOK_MIN_START_MS, planFailure, tooLateToStart } from "./runner";
import type { PublishContext } from "./adapter";

const timeout = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
const reset = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
const refused = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
const neverConnected = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } });

describe("a call to Facebook that got no answer", () => {
  it("is not retried when the call creates the post: Facebook may have taken it", () => {
    for (const err of [timeout(), reset(), new TypeError("fetch failed"), null]) {
      expect(noAnswer(err, true)).toEqual({ status: "failed", errorCode: UNCONFIRMED_CODE, errorMessage: UNCONFIRMED_MESSAGE, retryable: false });
    }
    // The publisher's own rule then marks it failed for good, with no retry time.
    expect(planFailure({ retryCount: 0 }, noAnswer(timeout(), true).retryable !== false, new Date()).status).toBe("failed");
  });

  it("is retried when the request never reached Facebook, or the call only prepares an unpublished photo", () => {
    expect(noAnswer(refused(), true)).toMatchObject({ errorCode: "network", retryable: true });
    expect(noAnswer(neverConnected(), true)).toMatchObject({ errorCode: "network", retryable: true });
    expect(noAnswer(timeout(), false)).toMatchObject({ errorCode: "network", retryable: true });
  });

  it("says so in plain words, with no em dash", () => {
    for (const m of [UNCONFIRMED_MESSAGE, INTERRUPTED_MESSAGE]) expect(m).toContain("Check your Page before posting it again.");
    for (const m of [UNCONFIRMED_MESSAGE, INTERRUPTED_MESSAGE, OUT_OF_TIME_MESSAGE]) expect(m).not.toMatch(/[\u2014\u2013]/);
    // True for a dropped connection too: it does not claim a timeout.
    expect(UNCONFIRMED_MESSAGE).not.toMatch(/in time/);
  });
});

describe("fbPost", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("a timeout on the post itself is unconfirmed and final; the same on a preparing call is retried", async () => {
    fetchMock.mockRejectedValueOnce(timeout());
    expect(await fbPost("123/feed", { message: "hi" }, 30_000, true)).toEqual({ ok: false, out: { status: "failed", errorCode: UNCONFIRMED_CODE, errorMessage: UNCONFIRMED_MESSAGE, retryable: false } });
    fetchMock.mockRejectedValueOnce(timeout());
    expect(await fbPost("123/photos", { published: "false" }, 30_000, false)).toMatchObject({ ok: false, out: { errorCode: "network", retryable: true } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("an error Facebook answered with is handled as before", async () => {
    fetchMock.mockResolvedValueOnce(json(500, { error: { code: 2, message: "Service temporarily unavailable" } }));
    expect(await fbPost("123/feed", { message: "hi" }, 30_000, true)).toMatchObject({ ok: false, out: { errorCode: "2", retryable: true } });
    fetchMock.mockResolvedValueOnce(json(400, { error: { code: 190, message: "expired" } }));
    expect(await fbPost("123/feed", { message: "hi" }, 30_000, true)).toMatchObject({ ok: false, out: { errorCode: "190", retryable: false } });
    fetchMock.mockResolvedValueOnce(json(200, { id: "123_456" }));
    expect(await fbPost("123/feed", { message: "hi" }, 30_000, true)).toEqual({ ok: true, data: { id: "123_456" } });
  });

  it("a gateway error with no reason from Facebook is unconfirmed on the post itself, retried on a preparing call", async () => {
    const gateway = () => new Response("<html>502 Bad Gateway</html>", { status: 502 });
    fetchMock.mockResolvedValueOnce(gateway());
    expect(await fbPost("123/feed", { message: "hi" }, 30_000, true)).toMatchObject({ ok: false, out: { errorCode: UNCONFIRMED_CODE, retryable: false } });
    fetchMock.mockResolvedValueOnce(gateway());
    expect(await fbPost("123/photos", { published: "false" }, 30_000, false)).toMatchObject({ ok: false, out: { errorCode: "502", retryable: true } });
  });
});

// The adapter's own publish, one post shape at a time: each shape's creating call is final when it gets no answer.
describe("facebookAdapter.publish", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const supabase = { from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: { page_id: "123", access_token: "page-token", plan_suspended_at: null }, error: null }); return q; } };
  const video = { kind: "video", url: "https://cdn.test/v.mp4" };
  const photo = (n: number) => ({ kind: "image", url: `https://cdn.test/${n}.jpg` });
  const ctx = (media: unknown[], budgetMs = 40_000) => ({
    supabase, userId: "u1", budgetMs, now: new Date(), interactive: false,
    item: { id: "p1", caption: "Fresh today", media },
    destination: { id: "d1", postId: "p1", platform: "facebook", accountId: "123", status: "uploading", externalPostId: null, permalink: null, settings: {} },
  }) as unknown as PublishContext;
  const paths = () => fetchMock.mock.calls.map((c) => String(c[0]).split("/").slice(-2).join("/"));
  const unconfirmed = { status: "failed", errorCode: UNCONFIRMED_CODE, errorMessage: UNCONFIRMED_MESSAGE, retryable: false };

  it.each([
    ["a text post", [], "123/feed"],
    ["one photo", [photo(1)], "123/photos"],
    ["one video", [video], "123/videos"],
  ])("%s that gets no answer is final and is sent once", async (_name, media, path) => {
    fetchMock.mockRejectedValueOnce(timeout());
    expect(await facebookAdapter.publish(ctx(media))).toEqual(unconfirmed);
    expect(paths()).toEqual([path]);
  });

  it("several photos: a lost photo upload is retried, a lost post is final", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: "ph1" })).mockRejectedValueOnce(timeout());
    expect(await facebookAdapter.publish(ctx([photo(1), photo(2)]))).toMatchObject({ status: "failed", errorCode: "network", retryable: true });
    expect(paths()).toEqual(["123/photos", "123/photos"]);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(json(200, { id: "ph1" })).mockResolvedValueOnce(json(200, { id: "ph2" })).mockRejectedValueOnce(timeout());
    expect(await facebookAdapter.publish(ctx([photo(1), photo(2)]))).toEqual(unconfirmed);
    expect(paths()).toEqual(["123/photos", "123/photos", "123/feed"]);
  });

  it("is not started with too little time left: nothing is sent and it can be tried again", async () => {
    expect(await facebookAdapter.publish(ctx([], MIN_CREATE_MS - 1))).toEqual({ status: "failed", errorCode: OUT_OF_TIME_CODE, errorMessage: OUT_OF_TIME_MESSAGE, retryable: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("several photos share one clock: slow uploads leave no time, so the post is not started", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fetchMock.mockImplementation(async () => { vi.setSystemTime(Date.now() + 18_000); return json(200, { id: "ph" }); });
    expect(await facebookAdapter.publish(ctx([photo(1), photo(2)], 40_000))).toMatchObject({ errorCode: OUT_OF_TIME_CODE, retryable: true });
    expect(paths()).toEqual(["123/photos", "123/photos"]);
  });

  it("publishes when Facebook answers", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: "123_456" }));
    expect(await facebookAdapter.publish(ctx([]))).toMatchObject({ status: "published", externalPostId: "123_456" });
  });
});

describe("a Facebook post left in flight by a run that stopped", () => {
  const ctx = (externalPostId: string | null) => ({ destination: { platform: "facebook", status: "uploading", externalPostId, permalink: null } }) as unknown as PublishContext;
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("is not sent again: it fails for good and nothing is sent to Facebook", async () => {
    expect(await facebookAdapter.poll(ctx(null))).toEqual({ status: "failed", errorCode: UNCONFIRMED_CODE, errorMessage: INTERRUPTED_MESSAGE, retryable: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is published when its post id was saved", async () => {
    expect(await facebookAdapter.poll(ctx("123_456"))).toMatchObject({ status: "published", externalPostId: "123_456" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("starting a Facebook post late in a run", () => {
  const d = (over: object = {}) => ({ platform: "facebook" as const, status: "scheduled" as const, externalPostId: null, ...over });
  it("waits for the next run when too little time is left", () => {
    expect(tooLateToStart(d(), FACEBOOK_MIN_START_MS - 1)).toBe(true);
    expect(tooLateToStart(d(), FACEBOOK_MIN_START_MS)).toBe(false);
  });
  it("leaves other platforms, rows in flight and rows already posted alone", () => {
    expect(tooLateToStart(d({ platform: "instagram" }), 1_000)).toBe(false);
    expect(tooLateToStart(d({ status: "uploading" }), 1_000)).toBe(false);
    expect(tooLateToStart(d({ externalPostId: "123_456" }), 1_000)).toBe(false);
  });
});
