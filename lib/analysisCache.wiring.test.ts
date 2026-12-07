// The callers of the kept analyses, tied at the source (reads files; runs nothing). The behaviour of each store is
// tested beside it (lib/discoverStyleLoad.test.ts, lib/studioClips/referenceStore.test.ts); this proves the paths
// that pay reach it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("who reads a kept analysis before paying", () => {
  it.each(["app/api/studio/projects/[id]/brief/route.ts", "app/api/studio/style/learn/route.ts", "app/api/animated/script/route.ts"])(
    "%s breaks a reference down through breakDownOnce, for the brand it acts for, and never directly",
    (f) => {
      const src = read(f);
      expect(src).toMatch(/import \{ breakDownOnce \} from "@\/lib\/studioClips\/referenceStore";/);
      expect(src).toMatch(/breakDownOnce\(reference, acct, \{ workspaceId: ctx\.workspace\?\.id \?\? null \}\)/);
      expect(src).not.toMatch(/breakDownReference\(/);
    },
  );

  it("Discover passes each competitor cover's short code, from the post's own link, at both places it styles accounts", () => {
    const src = read("lib/discoverRead.ts");
    expect(src.match(/codes: media\.map\(\(m\) => reelKey\(m\.permalink\)\)/g)).toHaveLength(2);
    expect(src.match(/styleAccounts\(/g)?.length).toBe(2);
    // The brand's own covers carry no code: they are not kept.
    expect(src).toMatch(/jobs\.push\(\{ key: "own", thumbs \}\)/);
  });
});
