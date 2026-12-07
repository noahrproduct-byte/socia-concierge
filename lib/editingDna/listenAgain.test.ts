// The settings of the pass that hears videos already read (./listenAgain.ts), and its two thin pieces over the
// database and the bucket. What the pass does is tested on the database (supabase/tests/editingDnaListenAgain.test.ts).

import { describe, expect, it, vi } from "vitest";
import { heldTranscript, soundBucket, storyMaxUsd, storyOn, transcriptMaxUsd, transcriptMode } from "./listenAgain";

describe("the settings", () => {
  it("are off unless exactly what turns them on: the transcript's 'reuse' or '1', the reading's '1'", () => {
    expect([undefined, "", "0", "true", "yes", "REUSE", "2", " reuse ", " 1 "].map((v) => transcriptMode(v))).toEqual(["off", "off", "off", "off", "off", "off", "off", "reuse", "pay"]);
    expect([undefined, "", "0", "true", "reuse", " 1 "].map((v) => storyOn(v))).toEqual([false, false, false, false, false, true]);
  });

  it("are read at the moment of use, from the server's environment", () => {
    const before = [process.env.EDITING_DNA_TRANSCRIPT, process.env.EDITING_DNA_STORY];
    try {
      delete process.env.EDITING_DNA_TRANSCRIPT; delete process.env.EDITING_DNA_STORY;
      expect([transcriptMode(), storyOn()]).toEqual(["off", false]);
      process.env.EDITING_DNA_TRANSCRIPT = "reuse"; process.env.EDITING_DNA_STORY = "1";
      expect([transcriptMode(), storyOn()]).toEqual(["reuse", true]);
      process.env.EDITING_DNA_TRANSCRIPT = "1";
      expect(transcriptMode()).toBe("pay");
    } finally {
      if (before[0] === undefined) delete process.env.EDITING_DNA_TRANSCRIPT; else process.env.EDITING_DNA_TRANSCRIPT = before[0];
      if (before[1] === undefined) delete process.env.EDITING_DNA_STORY; else process.env.EDITING_DNA_STORY = before[1];
    }
  });

  it("a server's ceiling can only lower two cents a video", () => {
    for (const f of [transcriptMaxUsd, storyMaxUsd]) {
      expect([undefined, "", "abc", "0", "-1", "0.02", "0.5", "100"].map((v) => f(v))).toEqual([0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02]);
      expect([f("0.01"), f("0.005")]).toEqual([0.01, 0.005]);
    }
  });
});

describe("an editor clip's transcript", () => {
  it("is looked for among this customer's own clips, by the file's fingerprint, newest first", async () => {
    const asked: [string, ...unknown[]][] = [];
    const chain: Record<string, unknown> = {};
    for (const k of ["select", "eq", "not", "order"]) chain[k] = (...a: unknown[]) => { asked.push([k, ...a]); return chain; };
    chain.limit = async (n: number) => { asked.push(["limit", n]); return { data: [{ transcript: { provider: "TEST" } }], error: null }; };
    const svc = { from: (t: string) => { asked.push(["from", t]); return chain; } };
    expect(await heldTranscript(svc, "owner-TEST", "f".repeat(64))).toEqual({ provider: "TEST" });
    expect(asked).toEqual([["from", "studio_clips"], ["select", "transcript"], ["eq", "user_id", "owner-TEST"], ["eq", "fingerprint", "f".repeat(64)], ["not", "transcript", "is", null], ["order", "created_at", { ascending: false }], ["limit", 1]]);
  });

  it("is none when nothing is found or the table cannot be read", async () => {
    const chain = (r: unknown): unknown => new Proxy({}, { get: (_t, k) => (k === "limit" ? async () => r : () => chain(r)) });
    expect(await heldTranscript({ from: () => chain({ data: [], error: null }) }, "o", "f")).toBeNull();
    expect(await heldTranscript({ from: () => chain({ data: null, error: { message: "TEST" } }) }, "o", "f")).toBeNull();
    expect(await heldTranscript({ from: () => { throw new Error("TEST"); } }, "o", "f")).toBeNull();
  });
});

describe("the bucket", () => {
  it("puts the sound in the private studio-sources bucket as a WAV, signs it for the time asked, and removes it; a failed removal logs no address", async () => {
    const calls: unknown[][] = [];
    const st = {
      upload: async (...a: unknown[]) => { calls.push(["upload", ...a]); return { error: null }; },
      createSignedUrl: async (...a: unknown[]) => { calls.push(["sign", ...a]); return { data: { signedUrl: "https://storage.test/TEST" }, error: null }; },
      remove: async (...a: unknown[]) => { calls.push(["remove", ...a]); return { error: { message: "TEST https://storage.test/TEST" } }; },
    };
    const svc = { storage: { from: (b: string) => { calls.push(["bucket", b]); return st; } } };
    const b = soundBucket(svc);
    const wav = new Uint8Array(44);
    await b.put("o/dna/f.wav", wav);
    expect(await b.sign("o/dna/f.wav", 600)).toBe("https://storage.test/TEST");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await b.remove("o/dna/f.wav");
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/storage\.test|o\/dna/);
    } finally { spy.mockRestore(); }
    expect(calls).toEqual([
      ["bucket", "studio-sources"], ["upload", "o/dna/f.wav", wav, { contentType: "audio/wav", upsert: true }],
      ["bucket", "studio-sources"], ["sign", "o/dna/f.wav", 600],
      ["bucket", "studio-sources"], ["remove", ["o/dna/f.wav"]],
    ]);
  });

  it("a put that fails throws, and a signature that fails is none", async () => {
    const svc = { storage: { from: () => ({ upload: async () => ({ error: { message: "TEST" } }), createSignedUrl: async () => ({ data: null, error: { message: "TEST" } }) }) } };
    await expect(soundBucket(svc).put("p", new Uint8Array(1))).rejects.toThrow();
    expect(await soundBucket(svc).sign("p", 600)).toBeNull();
  });
});
