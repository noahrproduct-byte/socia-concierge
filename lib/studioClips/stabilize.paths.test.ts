// stabilizeClip downloads the clip's source and writes the copy next to it with the service role: a source path
// outside the clip's own folder is refused before anything is signed, downloaded or uploaded.
import { describe, expect, it, vi } from "vitest";

const signed: string[] = [];
vi.mock("./storage", async (orig) => ({
  ...(await orig<typeof import("./storage")>()),
  signUrls: async (_c: unknown, paths: string[]) => { signed.push(...paths); return {}; },
  storageClient: () => { throw new Error("storage must not be reached"); },
}));

const { stabilizeClip } = await import("./stabilize");

describe("stabilizeClip", () => {
  it("refuses a source path that isn't inside the clip's own folder", async () => {
    for (const source_path of ["bbbbbbbb-0000-4000-8000-000000000002/proj-v/clip-v/source.mp4", "x/proj-1/clip-1/../../proj-v/clip-v/source.mp4", "x/proj-1/other/source.mp4"]) {
      await expect(stabilizeClip({ client: {} as never, clip: { id: "clip-1", project_id: "proj-1", user_id: "u", source_path, duration_s: 5 }, strength: "low" })).rejects.toThrow("couldn't be read");
    }
    expect(signed).toEqual([]);
  });
});
