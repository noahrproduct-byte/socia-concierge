import { describe, expect, it } from "vitest";
import { organiseProjects, projectLibraryPatch } from "./projectLibrary";

const P = (title: string, o: Partial<{ folder: string | null; archivedAt: string | null }> = {}) => ({ title, folder: null, archivedAt: null, updatedAt: "2026-12-01", ...o });

describe("project library", () => {
  it("reads a rename, an archive and a folder, and nothing else", () => {
    expect(projectLibraryPatch({ title: "  Spring menu  " })).toEqual({ title: "Spring menu" });
    expect(projectLibraryPatch({ archived: true }, new Date("2026-12-12T00:00:00Z"))).toEqual({ archived_at: "2026-12-12T00:00:00.000Z" });
    expect(projectLibraryPatch({ archived: false })).toEqual({ archived_at: null });
    expect(projectLibraryPatch({ folder: "  Reels   2026 " })).toEqual({ folder: "Reels 2026" });
    expect(projectLibraryPatch({ folder: null })).toEqual({ folder: null });
    expect(projectLibraryPatch({ folder: "x".repeat(90) })?.folder).toHaveLength(40);
    expect(projectLibraryPatch({ status: "ready" } as never)).toBeNull();
    expect(projectLibraryPatch(null)).toBeNull();
  });

  it("keeps archived projects apart, groups by folder with unfiled first, and searches name and folder", () => {
    const list = [P("Menu"), P("Opening", { folder: "Launch" }), P("Old promo", { archivedAt: "2026-11-01" }), P("Teaser", { folder: "Launch" }), P("Zed", { folder: "Archive-me" })];
    const o = organiseProjects(list, "");
    expect(o.active.map((g) => g.folder)).toEqual([null, "Archive-me", "Launch"]);
    expect(o.archived.map((p) => p.title)).toEqual(["Old promo"]);
    expect(organiseProjects(list, "launch").active.flatMap((g) => g.items.map((p) => p.title))).toEqual(["Opening", "Teaser"]);
    expect(organiseProjects(list, "promo").archived).toHaveLength(1);
  });
});
