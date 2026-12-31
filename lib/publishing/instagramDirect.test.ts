import { describe, it, expect, vi, beforeEach } from "vitest";

// Nothing reaches Instagram: the three calls are stand-ins. igRetryable is the real rule.
vi.mock("@/lib/igPublish", async (orig) => ({
  ...(await orig<typeof import("@/lib/igPublish")>()),
  createContainer: vi.fn(),
  containerStatus: vi.fn(),
  publishContainer: vi.fn(),
  mediaPermalink: vi.fn(async () => "https://www.instagram.com/reel/abc/"),
}));

import { containerStatus, createContainer, publishContainer } from "@/lib/igPublish";
import { publishOne } from "./instagramDirect";
import { IG_UNCONFIRMED_MESSAGE } from "./unconfirmed";
import { MAX_ATTEMPTS, type ScheduledPost } from "../scheduling";

type Row = Record<string, unknown>;
const status = containerStatus as unknown as ReturnType<typeof vi.fn>;
const publish = publishContainer as unknown as ReturnType<typeof vi.fn>;
const create = createContainer as unknown as ReturnType<typeof vi.fn>;

/** One scheduled_posts row and one Instagram connection. Updates apply their filters to the row, one write at a time. */
function db(row: Row) {
  return {
    from(t: string) {
      if (t === "instagram_connections") {
        const q: Record<string, unknown> = {};
        for (const k of ["select", "eq"]) q[k] = () => q;
        q.limit = async () => ({ data: [{ access_token: "tok", scopes: null, ig_user_id: "ig1", plan_suspended_at: null }] });
        return q;
      }
      return {
        update(patch: Row) {
          const tests: ((r: Row) => boolean)[] = [];
          let returning = false;
          const q = {
            eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
            is: (c: string, v: unknown) => { tests.push((r) => (r[c] ?? null) === v); return q; },
            select: () => { returning = true; return q; },
            then: (res: (v: unknown) => void) => {
              const hit = tests.every((f) => f(row));
              if (hit) Object.assign(row, patch);
              res({ data: returning ? (hit ? [{ id: row.id }] : []) : null, error: null });
            },
          };
          return q;
        },
      };
    },
  };
}

const OLD = "2026-11-17T11:00:00.000Z";
const base = (over: Row = {}): Row => ({
  id: "p1", user_id: "u1", ig_user_id: "ig1", scheduled_at: OLD, caption: "Hello", media_type: "REELS", media_url: "https://x/v.mp4",
  status: "publishing", container_id: "c1", published_media_id: null, permalink: null, error: null, attempts: 1, updated_at: OLD, ...over,
});
/** One publisher run on the row as it stands, long after the last run let go of it. */
const run = (row: Row) => publishOne(db(row), { ...row, updated_at: OLD } as unknown as ScheduledPost, 30_000);
const unreadable = { ok: false, error: "fetch failed" };
const says = (code: string) => ({ ok: true, value: { status_code: code } });

beforeEach(() => { status.mockReset(); publish.mockReset(); create.mockReset(); });

describe("a status check that could not be read", () => {
  it("does not mark the post failed: it stays in flight with its container, and the try is counted", async () => {
    const row = base();
    status.mockResolvedValueOnce(unreadable);
    const r = await run(row);
    expect(r.result).toContain("will read again");
    expect(row).toMatchObject({ status: "publishing", container_id: "c1", attempts: 2, error: "fetch failed" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("a publish whose answer never arrived, then an unreadable check, then PUBLISHED: one publish call, shown as published", async () => {
    const row = base();
    status.mockResolvedValueOnce(says("FINISHED"));
    publish.mockResolvedValueOnce(unreadable);
    await run(row);
    expect(row.status).toBe("publishing");
    status.mockResolvedValueOnce(unreadable);
    await run(row);
    expect(row.status).toBe("publishing");
    status.mockResolvedValueOnce(says("PUBLISHED"));
    const r = await run(row);
    expect(r.result).toBe("already published");
    expect(row.status).toBe("published");
    expect(publish).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  it("gives up when the tries run out, saying SOCIA can't tell, and keeps the container so Publish now can still check it", async () => {
    const row = base();
    status.mockResolvedValue(unreadable);
    let last = "";
    for (let i = 0; i < 6 && row.status === "publishing"; i++) last = (await run(row)).result;
    expect(last).toContain("gave up");
    expect(row).toMatchObject({ status: "failed", error: IG_UNCONFIRMED_MESSAGE, container_id: "c1", attempts: MAX_ATTEMPTS + 1 });
    expect(status).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(publish).not.toHaveBeenCalled();
  });

  it("a rate limit is read again too; a refusal that will not change (an expired sign-in) fails at once with Instagram's words", async () => {
    const limited = base();
    status.mockResolvedValueOnce({ ok: false, error: "Application request limit reached", code: 4 });
    await run(limited);
    expect(limited.status).toBe("publishing");
    const refused = base();
    status.mockResolvedValueOnce({ ok: false, error: "Error validating access token", code: 190 });
    await run(refused);
    expect(refused).toMatchObject({ status: "failed", error: "Error validating access token", attempts: 1 });
  });

  it("is left alone when another run moved the post first", async () => {
    const row = base();
    status.mockImplementationOnce(async () => { row.attempts = 2; return unreadable; });
    const r = await run(row);
    expect(r.result).toContain("another run holds it");
    expect(row).toMatchObject({ status: "publishing", attempts: 2, error: null });
  });
});

describe("the publish call on its last try", () => {
  it("an answer that never arrived says SOCIA can't tell; a refusal keeps Instagram's own reason", async () => {
    const lost = base({ attempts: MAX_ATTEMPTS });
    status.mockResolvedValueOnce(says("FINISHED"));
    publish.mockResolvedValueOnce(unreadable);
    await run(lost);
    expect(lost).toMatchObject({ status: "failed", error: IG_UNCONFIRMED_MESSAGE, container_id: "c1" });
    const refused = base({ attempts: MAX_ATTEMPTS });
    status.mockResolvedValueOnce(says("FINISHED"));
    publish.mockResolvedValueOnce({ ok: false, error: "The media is not ready", code: 9007 });
    await run(refused);
    expect(refused).toMatchObject({ status: "failed", error: "The media is not ready" });
  });

  it("before the last try, a failed publish stays in flight with the reason, as before", async () => {
    const row = base();
    status.mockResolvedValueOnce(says("FINISHED"));
    publish.mockResolvedValueOnce(unreadable);
    await run(row);
    expect(row).toMatchObject({ status: "publishing", error: "fetch failed", attempts: 2 });
  });
});

describe("unchanged", () => {
  it("FINISHED publishes and records the media id; ERROR fails and drops the container", async () => {
    const ok = base();
    status.mockResolvedValueOnce(says("FINISHED"));
    publish.mockResolvedValueOnce({ ok: true, value: { id: "m1" } });
    expect((await run(ok)).result).toBe("published");
    expect(ok).toMatchObject({ status: "published", published_media_id: "m1", error: null });
    const bad = base();
    status.mockResolvedValueOnce({ ok: true, value: { status_code: "ERROR", status: "Video too long" } });
    await run(bad);
    expect(bad).toMatchObject({ status: "failed", error: "Video too long", container_id: null });
  });
});

describe("the words", () => {
  it("say what is known, send the person to check, and promise nothing", () => {
    expect(IG_UNCONFIRMED_MESSAGE).toContain("can't tell whether it went out");
    expect(IG_UNCONFIRMED_MESSAGE).toContain("before posting it again");
    expect(IG_UNCONFIRMED_MESSAGE).not.toMatch(/—|failed|will /);
  });
});
