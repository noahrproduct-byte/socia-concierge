// The scheduled job's door (app/api/jobs/editing-dna): who may call it, and that with the master switch off it
// does nothing at all. What it does once inside is tested on the database (supabase/tests/editingDnaJob.test.ts).

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { svc: {} as object | null };
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => state.svc }));
const work: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<unknown>) => { work.push(fn()); } }));
const pickUpRuns = vi.fn(async (..._a: unknown[]) => [] as unknown[]);
const pickUpLooks = vi.fn(async (..._a: unknown[]) => [] as unknown[]);
const pickUpListens = vi.fn(async (..._a: unknown[]) => [] as unknown[]);
vi.mock("@/lib/editingDna/runJob", () => ({ pickUpRuns: (...a: unknown[]) => pickUpRuns(...a), pickUpLooks: (...a: unknown[]) => pickUpLooks(...a), pickUpListens: (...a: unknown[]) => pickUpListens(...a) }));
const runDeps = vi.fn((svc: unknown) => ({ svc }));
vi.mock("@/lib/editingDna/runDeps", () => ({ runDeps: (svc: unknown) => runDeps(svc) }));

const { GET, POST } = await import("./route");
const call = (auth?: string, method: "GET" | "POST" = "POST") => (method === "GET" ? GET : POST)(new Request("https://sociaos.com/api/jobs/editing-dna", { method, headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  state.svc = {};
  work.length = 0;
  pickUpRuns.mockClear();
  pickUpLooks.mockClear();
  pickUpListens.mockClear();
  runDeps.mockClear();
  process.env.CRON_SECRET = "test-cron-secret";
  process.env.EDITING_KNOWLEDGE = "1";
});

describe("the time the job plans against", () => {
  it("is the limit the server gives this route", async () => {
    const route = await import("./route");
    const { JOB } = await vi.importActual<typeof import("@/lib/editingDna/runJob")>("@/lib/editingDna/runJob");
    expect(route.maxDuration * 1000).toBe(JOB.limitMs);
  });
});

describe("the job's door", () => {
  it("opens only to the scheduler's secret", async () => {
    for (const auth of [undefined, "Bearer wrong", "test-cron-secret", "Bearer ", "Basic test-cron-secret"]) {
      for (const method of ["GET", "POST"] as const) expect((await call(auth, method)).status, `${method} ${auth}`).toBe(401);
    }
    delete process.env.CRON_SECRET;
    expect((await call("Bearer test-cron-secret")).status).toBe(401);
    expect(pickUpRuns).not.toHaveBeenCalled();
    expect(runDeps).not.toHaveBeenCalled();
  });

  it("with the master switch off it does nothing at all: no table is read and no run is picked up", async () => {
    for (const value of [undefined, "0", "true", " "]) {
      if (value === undefined) delete process.env.EDITING_KNOWLEDGE; else process.env.EDITING_KNOWLEDGE = value;
      const res = await call("Bearer test-cron-secret");
      expect([res.status, await res.json()], String(value)).toEqual([200, { off: true }]);
    }
    expect(work).toEqual([]);
    expect(pickUpRuns).not.toHaveBeenCalled();
    expect(pickUpListens).not.toHaveBeenCalled();
    expect(runDeps).not.toHaveBeenCalled();
  });

  it("with it on, answers at once and picks the waiting runs up afterwards, with the server's own access", async () => {
    for (const method of ["GET", "POST"] as const) {
      const res = await call("Bearer test-cron-secret", method);
      expect([res.status, await res.json()]).toEqual([202, { started: true }]);
    }
    await Promise.all(work);
    expect(pickUpRuns).toHaveBeenCalledTimes(2);
    expect(runDeps).toHaveBeenCalledWith(state.svc);
  });

  it("what went wrong for a brand goes to the server's log, and nowhere else", async () => {
    const logged: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logged.push(a); });
    try {
      pickUpRuns.mockResolvedValueOnce([
        { brand: { ownerId: "o", wsId: "ws-media" }, outcome: "no_media", error: "TEST media not loaded", slice: { ran: true, read: 0, unread: 0, left: 3, ended: false, status: "queued" } },
        { brand: { ownerId: "o", wsId: "ws-error" }, outcome: "error", error: "TEST down" },
        { brand: { ownerId: "o", wsId: "ws-trouble" }, outcome: "slice", slice: { ran: true, read: 1, unread: 1, left: 0, ended: true, status: "partial", trouble: ["TEST reading not kept"] } },
        { brand: { ownerId: "o", wsId: "ws-fine" }, outcome: "slice", slice: { ran: true, read: 3, unread: 0, left: 0, ended: true, status: "completed" } },
      ]);
      const res = await call("Bearer test-cron-secret");
      expect(await res.json()).toEqual({ started: true });
      await Promise.all(work);
      expect(logged.map((l) => l.slice(1))).toEqual([["ws-media", "no_media", "TEST media not loaded"], ["ws-error", "error", "TEST down"], ["ws-trouble", "TEST reading not kept"]]);
    } finally { spy.mockRestore(); }
  });

  it("after the runs, in the same call, videos already read are looked at, with the same dependencies and the call's own start; only what went wrong is logged", async () => {
    const logged: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logged.push(a); });
    try {
      const order: string[] = [];
      pickUpRuns.mockImplementationOnce(async () => { order.push("runs"); return []; });
      pickUpLooks.mockImplementationOnce(async () => {
        order.push("looks");
        return [
          { brand: { ownerId: "o", wsId: "ws-looked" }, outcome: "looked", needed: 3, looked: [{ video: "v1", status: "seen", costUsd: 0.05 }, { video: "v2", status: "failed", note: "TEST the model did not answer" }, { video: "v3", status: "already" }, { video: "v4", status: "no_file", note: "TEST no file" }] },
          { brand: { ownerId: "o", wsId: "ws-off" }, outcome: "off" },
          { brand: { ownerId: "o", wsId: "ws-nomedia" }, outcome: "no_media", error: "TEST media not loaded" },
        ];
      });
      const before = Date.now();
      await call("Bearer test-cron-secret");
      await Promise.all(work);
      expect(order).toEqual(["runs", "looks"]);
      const [deps, opts] = pickUpLooks.mock.calls[0] as [unknown, { began: number }];
      expect(deps).toBe(pickUpRuns.mock.calls[0][0]);
      expect(opts.began).toBeGreaterThanOrEqual(before);
      expect(opts.began).toBeLessThanOrEqual(Date.now());
      expect(logged.map((l) => l.slice(1))).toEqual([["ws-looked", "v2", "failed", "TEST the model did not answer"], ["ws-looked", "v4", "no_file", "TEST no file"], ["ws-nomedia", "no_media", "TEST media not loaded"]]);
    } finally { spy.mockRestore(); }
  });

  it("after the looks, in the same call, videos already read are heard, with the same dependencies and the call's own start; only SOCIA's own notes of what went wrong are logged", async () => {
    const logged: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { logged.push(a); });
    try {
      const order: string[] = [];
      pickUpRuns.mockImplementationOnce(async () => { order.push("runs"); return []; });
      pickUpLooks.mockImplementationOnce(async () => { order.push("looks"); return []; });
      pickUpListens.mockImplementationOnce(async () => {
        order.push("listens");
        return [
          { brand: { ownerId: "o", wsId: "ws-heard" }, outcome: "heard", needed: 3, heard: [{ video: "v1", kind: "transcript", status: "transcribed", costUsd: 0.0007 }, { video: "v1", kind: "storytelling", status: "told" }, { video: "v2", kind: "transcript", status: "copied" }, { video: "v3", kind: "transcript", status: "failed", note: "TEST the recogniser could not transcribe the sound." }, { video: "v4", kind: "storytelling", status: "not_possible" }] },
          { brand: { ownerId: "o", wsId: "ws-off" }, outcome: "off" },
          { brand: { ownerId: "o", wsId: "ws-nomedia" }, outcome: "no_media", error: "TEST media not loaded" },
          { brand: { ownerId: "o", wsId: "ws-server" }, outcome: "heard", stopped: "server", heard: [{ video: "v5", kind: "transcript", status: "server", note: "TEST no tool" }] },
        ];
      });
      const before = Date.now();
      await call("Bearer test-cron-secret");
      await Promise.all(work);
      expect(order).toEqual(["runs", "looks", "listens"]);
      const [deps, opts] = pickUpListens.mock.calls[0] as [unknown, { began: number }];
      expect(deps).toBe(pickUpRuns.mock.calls[0][0]);
      expect(opts.began).toBeGreaterThanOrEqual(before);
      expect(opts.began).toBeLessThanOrEqual(Date.now());
      expect(logged.map((l) => l.slice(1))).toEqual([
        ["ws-heard", "v3", "transcript", "failed", "TEST the recogniser could not transcribe the sound."],
        ["ws-nomedia", "no_media", "TEST media not loaded"],
        ["ws-server", "TEST no tool"],
        ["ws-server", "v5", "transcript", "server", "TEST no tool"],
      ]);
    } finally { spy.mockRestore(); }
  });

  it("without server access it says so and does nothing", async () => {
    state.svc = null;
    expect((await call("Bearer test-cron-secret")).status).toBe(503);
    expect(pickUpRuns).not.toHaveBeenCalled();
  });

  it("a pick-up that throws is caught: the scheduler is not answered with a crash", async () => {
    pickUpRuns.mockRejectedValueOnce(new Error("TEST the database went away"));
    const res = await call("Bearer test-cron-secret");
    expect(res.status).toBe(202);
    await expect(Promise.all(work)).resolves.toBeDefined();
  });
});
