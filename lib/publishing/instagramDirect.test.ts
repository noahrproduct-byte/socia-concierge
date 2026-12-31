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
import { directCandidates, publishOne } from "./instagramDirect";
import { IG_NOT_CONFIRMED_YET, IG_STILL_PROCESSING, IG_UNCONFIRMED_MESSAGE } from "./unconfirmed";
import { MAX_ATTEMPTS, keepsContainer, publishFateUnknown, type ScheduledPost } from "../scheduling";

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
    expect(row).toMatchObject({ status: "published", error: null });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  it("gives up when the tries run out, saying SOCIA can't tell, and keeps the container", async () => {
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

  it("a failed post that kept its container goes back in flight, so the job reads it again", async () => {
    const row = base({ status: "failed", error: "Error validating access token" });
    status.mockResolvedValueOnce(unreadable);
    await run(row);
    expect(row).toMatchObject({ status: "publishing", attempts: 2, container_id: "c1" });
  });

  it("right after the container is made: the count and the state stay in step with the row", async () => {
    const row = base({ status: "scheduled", container_id: null, attempts: 0 });
    create.mockResolvedValueOnce({ ok: true, value: { id: "c9" } });
    status.mockResolvedValueOnce(unreadable);
    const r = await run(row);
    expect(r.result).toContain("will read again");
    expect(row).toMatchObject({ status: "publishing", container_id: "c9", attempts: 2 });
  });

  it("a container made in this call was never sent a publish call: when the tries are gone the real reason stands, not \"can't tell\"", async () => {
    const row = base({ status: "scheduled", container_id: null, attempts: MAX_ATTEMPTS - 1 });
    create.mockResolvedValueOnce({ ok: true, value: { id: "c9" } });
    status.mockResolvedValueOnce(unreadable);
    const r = await run(row);
    expect(r.result).toContain("gave up");
    expect(row).toMatchObject({ status: "failed", error: "fetch failed", container_id: "c9" });
    expect(publish).not.toHaveBeenCalled();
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
    for (const code of [1, 2]) {
      const unknown = base({ attempts: MAX_ATTEMPTS });
      status.mockResolvedValueOnce(says("FINISHED"));
      publish.mockResolvedValueOnce({ ok: false, error: "An unknown error has occurred", code });
      await run(unknown);
      expect(unknown).toMatchObject({ status: "failed", error: IG_UNCONFIRMED_MESSAGE });
    }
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
    for (const m of [IG_UNCONFIRMED_MESSAGE, IG_NOT_CONFIRMED_YET]) expect(m).not.toMatch(/—|failed|is live|will /);
    expect(IG_NOT_CONFIRMED_YET).toContain("hasn't confirmed");
  });
});

describe("what a publish failure says about the post", () => {
  it("no answer, an unknown error and a service fault leave it unknown; a refusal does not", () => {
    expect([undefined, 1, 2].map(publishFateUnknown)).toEqual([true, true, true]);
    expect([4, 17, 100, 190, 341, 9007, 36003].map(publishFateUnknown)).toEqual(Array(7).fill(false));
  });
});

describe("saving a failed post again", () => {
  const cur = { status: "failed" as const, error: IG_UNCONFIRMED_MESSAGE, container_id: "c1", caption: "Hello", media_path: "u1/v.mp4", media_type: "REELS" as const };
  it("keeps the container of a post SOCIA could not confirm, while what it holds is unchanged", () => {
    expect(keepsContainer(cur, {}, IG_UNCONFIRMED_MESSAGE)).toBe(true);
    expect(keepsContainer(cur, { caption: "Hello", media_path: "u1/v.mp4", media_type: "REELS", scheduled_at: "2026-12-01T00:00:00Z" } as never, IG_UNCONFIRMED_MESSAGE)).toBe(true);
  });
  it("drops it when the caption, the media or the format changes, and for every other failure, as before", () => {
    expect(keepsContainer(cur, { caption: "Hello!" }, IG_UNCONFIRMED_MESSAGE)).toBe(false);
    expect(keepsContainer(cur, { media_path: "u1/other.mp4" }, IG_UNCONFIRMED_MESSAGE)).toBe(false);
    expect(keepsContainer(cur, { media_type: "IMAGE" }, IG_UNCONFIRMED_MESSAGE)).toBe(false);
    expect(keepsContainer({ ...cur, error: "Video too long" }, {}, IG_UNCONFIRMED_MESSAGE)).toBe(false);
    expect(keepsContainer({ ...cur, error: null }, {}, IG_UNCONFIRMED_MESSAGE)).toBe(false);
    expect(keepsContainer({ ...cur, status: "draft" as never }, {}, IG_UNCONFIRMED_MESSAGE)).toBe(false);
    expect(keepsContainer({ ...cur, container_id: null }, {}, IG_UNCONFIRMED_MESSAGE)).toBe(false);
  });
});

describe("directCandidates: what the publisher job works on", () => {
  const NOW = new Date("2026-11-17T12:00:00Z");
  const rows: Row[] = [
    { id: "due", status: "scheduled", scheduled_at: "2026-11-17T11:59:00Z", updated_at: "2026-11-17T09:00:00Z" },
    { id: "flight-past", status: "publishing", scheduled_at: "2026-11-17T11:00:00Z", updated_at: "2026-11-17T11:58:00Z" },
    { id: "later", status: "scheduled", scheduled_at: "2026-11-24T12:00:00Z", updated_at: "2026-11-17T09:00:00Z" },
    { id: "flight-next-week", status: "publishing", scheduled_at: "2026-11-24T12:00:00Z", updated_at: "2026-11-17T11:50:00Z" },
    { id: "flight-next-month", status: "publishing", scheduled_at: "2026-12-24T12:00:00Z", updated_at: "2026-11-17T11:40:00Z" },
    { id: "draft", status: "draft", scheduled_at: "2026-11-17T11:00:00Z", updated_at: "2026-11-17T09:00:00Z" },
    { id: "done", status: "published", scheduled_at: "2026-11-17T10:00:00Z", updated_at: "2026-11-17T10:01:00Z" },
  ];
  /** A read-only stand-in that applies in / eq / lte / gt, the order and the limit to the rows. `failOn` fails the n-th read. */
  function reader(failOn = 0) {
    let n = 0;
    return {
      from() {
        const tests: ((r: Row) => boolean)[] = [];
        let by = "", max = Infinity;
        const q = {
          select: () => q,
          in: (c: string, v: unknown[]) => { tests.push((r) => v.includes(r[c])); return q; },
          eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
          lte: (c: string, v: string) => { tests.push((r) => String(r[c]) <= v); return q; },
          gt: (c: string, v: string) => { tests.push((r) => String(r[c]) > v); return q; },
          order: (c: string) => { by = c; return q; },
          limit: (k: number) => { max = k; return q; },
          then: (res: (v: unknown) => void) => {
            if (++n === failOn) return res({ data: null, error: { message: "read failed" } });
            res({ data: rows.filter((r) => tests.every((f) => f(r))).sort((a, b) => String(a[by]).localeCompare(String(b[by]))).slice(0, max), error: null });
          },
        };
        return q;
      },
    };
  }
  it("posts whose time has come, then every post in flight whatever its date, oldest touch first", async () => {
    const out = await directCandidates(reader(), NOW);
    expect(out.error).toBeNull();
    expect(out.rows.map((r) => r.id)).toEqual(["flight-past", "due", "flight-next-month", "flight-next-week"]);
  });
  it("a scheduled post ahead of its time, a draft and a published post are never in it", async () => {
    const ids = (await directCandidates(reader(), NOW)).rows.map((r) => r.id);
    for (const id of ["later", "draft", "done"]) expect(ids).not.toContain(id);
  });
  it("if the second read fails the due posts still run; if the first fails the job is told", async () => {
    expect((await directCandidates(reader(2), NOW)).rows.map((r) => r.id)).toEqual(["flight-past", "due"]);
    const bad = await directCandidates(reader(1), NOW);
    expect(bad.rows).toEqual([]);
    expect(bad.error).toBeTruthy();
  });
});

describe("the answer Publish now reads", () => {
  it("still processing is named apart from every other in-flight answer", async () => {
    vi.useFakeTimers();
    const row = base();
    status.mockResolvedValue(says("IN_PROGRESS"));
    const p = publishOne(db(row), { ...row, updated_at: OLD } as unknown as ScheduledPost, 9_000);
    await vi.advanceTimersByTimeAsync(12_000);
    expect((await p).result).toBe(IG_STILL_PROCESSING);
    vi.useRealTimers();
    status.mockReset();
    status.mockResolvedValueOnce(unreadable);
    expect((await run(base())).result).not.toBe(IG_STILL_PROCESSING);
  });
});
