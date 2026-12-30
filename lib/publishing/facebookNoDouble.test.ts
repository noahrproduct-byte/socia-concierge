// A Facebook post is never sent a second time when SOCIA can't tell whether the first one went out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTERRUPTED_MESSAGE, UNCONFIRMED_CODE, UNCONFIRMED_MESSAGE, facebookAdapter, fbPost, noAnswer } from "./adapters/facebook";
import { FACEBOOK_MIN_START_MS, planFailure, tooLateToStart } from "./runner";
import type { PublishContext } from "./adapter";

const timeout = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
const reset = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
const refused = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });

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
    expect(noAnswer(timeout(), false)).toMatchObject({ errorCode: "network", retryable: true });
  });

  it("says so in plain words, with no em dash", () => {
    for (const m of [UNCONFIRMED_MESSAGE, INTERRUPTED_MESSAGE]) {
      expect(m).toContain("Check your Page before posting it again.");
      expect(m).not.toMatch(/[\u2014\u2013]/);
    }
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
