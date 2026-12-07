// The AssemblyAI module's delete of a transcript (./assemblyai.ts remove). fetch is a stand-in: nothing is sent.

import { afterEach, describe, expect, it, vi } from "vitest";
import { REMOVE_MS, assemblyAI } from "./assemblyai";

const before = process.env.ASSEMBLYAI_API_KEY;
afterEach(() => { vi.unstubAllGlobals(); if (before === undefined) delete process.env.ASSEMBLYAI_API_KEY; else process.env.ASSEMBLYAI_API_KEY = before; });

describe("deleting the provider's copy of a transcript", () => {
  it("is one DELETE of /v2/transcript/{id}, with the module's own key header and a time limit", async () => {
    process.env.ASSEMBLYAI_API_KEY = "TEST-key";
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { calls.push([url, init]); return new Response(JSON.stringify({ id: "TEST-job", status: "completed" }), { status: 200 }); }));
    expect(await assemblyAI.remove!({ provider: "assemblyai", id: "TEST-job/1" })).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("https://api.assemblyai.com/v2/transcript/TEST-job%2F1");
    expect(calls[0][1]).toMatchObject({ method: "DELETE", headers: { authorization: "TEST-key" } });
    expect(calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(REMOVE_MS).toBe(15_000);
  });

  it("a 404 is a copy that is not there; any other failure, or a fetch that throws, is not done; it never throws and is not sent again", async () => {
    for (const [status, ok] of [[404, true], [400, false], [401, false], [429, false], [500, false], [503, false], [504, false]] as const) {
      const f = vi.fn(async () => new Response("TEST", { status }));
      vi.stubGlobal("fetch", f);
      expect(await assemblyAI.remove!({ provider: "assemblyai", id: "TEST" }), String(status)).toEqual({ ok });
      expect(f).toHaveBeenCalledTimes(1);
    }
    const boom = vi.fn(async () => { throw new Error("TEST network"); });
    vi.stubGlobal("fetch", boom);
    expect(await assemblyAI.remove!({ provider: "assemblyai", id: "TEST" })).toEqual({ ok: false });
    expect(boom).toHaveBeenCalledTimes(1);
  });
});

describe("a time limit on sending and asking", () => {
  it("is given to the request only when the caller asks for one, so the editor's own calls are as they were", async () => {
    process.env.ASSEMBLYAI_API_KEY = "TEST-key";
    const inits: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => { inits.push(init); return new Response(JSON.stringify({ id: "TEST-job", status: "processing" }), { status: 200 }); }));
    await assemblyAI.submit("https://storage.test/TEST", { timeoutMs: 20_000 });
    await assemblyAI.poll({ provider: "assemblyai", id: "TEST-job" }, { timeoutMs: 15_000 });
    await assemblyAI.submit("https://storage.test/TEST");
    await assemblyAI.poll({ provider: "assemblyai", id: "TEST-job" });
    expect(inits.map((i) => i.signal instanceof AbortSignal)).toEqual([true, true, false, false]);
  });
});
