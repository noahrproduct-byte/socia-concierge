// A cut whose stored music wasn't served is never exported without it: every render path refuses first, with one
// plain message, and the server's export and draft routes check the stored music themselves.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { linksAfterLoad, MUSIC_EXPORT_BLOCK, musicAfterReload, musicExportBlock, storedMusicBlock } from "./musicExport";

const CANNOT = "This video's music couldn't be loaded just now, so it can't be exported yet. Try again in a moment.";
const NOT = "This video's music isn't available to this account any more. Pick another sound or take the music out, then export.";

describe("musicExportBlock", () => {
  it("refuses a cut whose stored music wasn't served, with the reason's message", () => {
    expect(MUSIC_EXPORT_BLOCK).toEqual({ cannot_verify: CANNOT, not_available: NOT });
    expect(musicExportBlock({ soundtrack: { trackId: "t" } }, { trackId: "t", reason: "cannot_verify" })).toBe(CANNOT);
    expect(musicExportBlock({ soundtrack: { trackId: "t" } }, { trackId: "t", reason: "not_available" })).toBe(NOT);
  });
  it("lets through a cut with no music, served music, or a new pick that replaced the unserved one", () => {
    expect(musicExportBlock({}, { trackId: "t", reason: "not_available" })).toBeNull();
    expect(musicExportBlock({ soundtrack: { trackId: "t" } }, null)).toBeNull();
    expect(musicExportBlock({ soundtrack: { trackId: "new" } }, { trackId: "t", reason: "not_available" })).toBeNull();
  });
  it("the server's own check maps to the same messages", () => {
    expect([storedMusicBlock("yes"), storedMusicBlock(null), storedMusicBlock("unknown"), storedMusicBlock("no")]).toEqual([null, null, CANNOT, NOT]);
  });
});

describe("the editor's music state across loads", () => {
  const st = { soundtrack: { trackId: "t" } };
  it("A: opened during a short failure: refused while the reload still can't serve it; served on a later press, export goes on with the fresh link", () => {
    expect(musicAfterReload(st, { music: {}, musicUnserved: { trackId: "t", reason: "cannot_verify" } })).toEqual({ block: CANNOT, url: null });
    expect(musicAfterReload(st, { music: { t: "https://signed/new" }, musicUnserved: null })).toEqual({ block: null, url: "https://signed/new" });
  });

  it("B: a link refresh that hits a failure drops the stale link, so the card shows the reason and Try again; a later good refresh brings it back", () => {
    const playing = { t: "https://signed/old", other: "https://signed/x" };
    const failed = linksAfterLoad(playing, { music: {}, musicUnserved: { trackId: "t", reason: "cannot_verify" } });
    expect(failed).toEqual({ other: "https://signed/x" });
    expect(linksAfterLoad(failed, { music: { t: "https://signed/new" }, musicUnserved: null })).toEqual({ other: "https://signed/x", t: "https://signed/new" });
  });

  it("a reload that serves no link and gives no reason is still not exported without the music", () => {
    expect(musicAfterReload(st, { music: {} })).toEqual({ block: CANNOT, url: null });
    expect(musicAfterReload({}, null)).toEqual({ block: null, url: null });
  });
});

describe("the client render paths check before rendering or saving", () => {
  const src = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

  it("the editor's Export loads the cut's links again first and refuses only if that load still doesn't serve the music, before saving, asking for an export, or rendering", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    const at = s.indexOf("musicExportBlock(edl, musicNotPlaying ? data?.musicUnserved : null)");
    expect(at).toBeGreaterThan(-1);
    const reload = s.indexOf("await refreshSources({ retryMusic: true })", at);
    const decide = s.indexOf("musicAfterReload(edl, fixture ? data : lastLoad.current)", at);
    expect(reload).toBeGreaterThan(at);
    expect(decide).toBeGreaterThan(reload);
    for (const later of ["const saved = await save();", "/export`, { method: \"POST\" }", "renderMediaOnWeb({"]) expect(s.indexOf(later, decide)).toBeGreaterThan(decide);
    // The render uses the link and beat that load gave, not the stale ones.
    expect(s).toContain("exportProps({ edl: toRender, sources, musicUrl: renderMusicUrl, voiceUrls, cleanAudio: cleaned, watermarkUrl, beat: renderBeat })");
  });

  it("every load of the cut's links goes through linksAfterLoad, and both loads are what Export reads after reloading", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    expect(s).toContain("setTrackUrls((u) => linksAfterLoad(u, j));");
    expect(s.match(/lastLoad\.current = j;/g)).toHaveLength(2);
  });

  it("Make and schedule (BatchPanel) and QuickEdit render through renderBuild with the cut's musicUnserved", () => {
    expect(src("components/studio/BatchPanel.tsx")).toMatch(/renderBuild\(player,/);
    expect(src("components/studio/QuickEdit.tsx")).toMatch(/renderBuild\(\{ \.\.\.data, build, music, voice \}/);
    const r = src("components/studio/renderBuild.ts");
    expect(r.indexOf("musicExportBlock(edl, data.musicUnserved)")).toBeGreaterThan(-1);
    expect(r.indexOf("musicExportBlock(edl, data.musicUnserved)")).toBeLessThan(r.indexOf('await import("@remotion/web-renderer")', r.indexOf("export async function renderBuild")));
  });
});

// renderBuild itself: refused before the renderer is even loaded.
vi.mock("@remotion/web-renderer", () => { throw new Error("the renderer must not be loaded"); });
vi.mock("@/components/studio/remotion/ClipComposition", () => ({ ClipComposition: () => null }));

describe("renderBuild", () => {
  beforeEach(() => vi.clearAllMocks());
  it("throws the music message before loading the renderer", async () => {
    const { renderBuild } = await import("@/components/studio/renderBuild");
    const data = { build: { edl: { soundtrack: { trackId: "t", name: "x", path: "p" }, segments: [] } }, sources: [], canEdit: true, manual: false, musicUnserved: { trackId: "t", reason: "cannot_verify" } } as never;
    await expect(renderBuild(data)).rejects.toThrow(CANNOT);
  });
});
