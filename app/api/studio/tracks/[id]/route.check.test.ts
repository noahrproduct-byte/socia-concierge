// Confirming an upload that can't be checked right now answers 503 with a true message and `retry`, so the browser
// asks again for the SAME record (lib/music/soundFile.ts saveSoundPart): no second record, no second upload. The
// confirm is the viewer's own: it is passed their id.
import { describe, expect, it, vi } from "vitest";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "member-1", workspace: null, role: "member", isOwner: false };
const calls: unknown[][] = [];
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx, viewerId: "member-1" }), requireMutate: () => null, isMissingTable: () => false }));
vi.mock("@/lib/music/tracks", async (orig) => {
  const real = await orig<typeof import("@/lib/music/tracks")>();
  return { ...real, confirmTrack: async (...a: unknown[]) => { calls.push(a); throw new real.TrackCheckUnavailable(); } };
});

const { PUT } = await import("./route");

describe("PUT { uploaded: true } when the sound can't be checked", () => {
  it("answers 503 with the plain message and retry, for the viewer's own confirm", async () => {
    const res = await PUT(new Request("https://sociaos.com/api/studio/tracks/t-1", { method: "PUT", body: JSON.stringify({ uploaded: true }) }), { params: Promise.resolve({ id: "t-1" }) });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "This sound couldn't be checked just now. Try again.", retry: true });
    expect(calls[0].slice(1)).toEqual(["owner-1", null, "t-1", { viewerId: "member-1" }]);
  });

  it("the browser's save asks again for the same record on that answer", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(`${process.cwd()}/lib/music/soundFile.ts`, "utf8");
    expect(src).toMatch(/ok\?\.status === 503 && oj\?\.retry/);
    expect(src.match(/fetch\("\/api\/studio\/tracks", \{ method: "POST"/g)).toHaveLength(1);
  });
});
