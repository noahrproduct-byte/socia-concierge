// A cut whose stored music wasn't served is never exported without it: every render path refuses first, with one
// plain message, and the server's export and draft routes check the stored music themselves.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { linksAfterLoad, MUSIC_EXPORT_BLOCK, musicAfterReload, musicExportBlock, musicLinkBlock, storedMusicBlock } from "./musicExport";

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

describe("musicLinkBlock: the one rule", () => {
  const st = { soundtrack: { trackId: "t" } };
  it("a stored soundtrack with no link is refused, whatever the load said; not_available only when the load said so", () => {
    expect(musicLinkBlock(st, {}, null)).toBe(CANNOT);
    expect(musicLinkBlock(st, undefined, { trackId: "t", reason: "cannot_verify" })).toBe(CANNOT);
    expect(musicLinkBlock(st, {}, { trackId: "t", reason: "not_available" })).toBe(NOT);
    expect(musicLinkBlock(st, {}, { trackId: "other", reason: "not_available" })).toBe(CANNOT);
  });
  it("as on main: a cut with no soundtrack, music just removed, or replaced by a pick that has its link", () => {
    expect(musicLinkBlock({}, {}, { trackId: "t", reason: "not_available" })).toBeNull();
    expect(musicLinkBlock({ soundtrack: { trackId: "new" } }, { new: "https://signed/new" }, { trackId: "t", reason: "not_available" })).toBeNull();
    expect(musicLinkBlock(st, { t: "https://signed/t" }, null)).toBeNull();
  });
  it("signing failed on open: not playing, the first press reloads and is refused; once signing recovers, export goes on with the music", () => {
    const open = { music: {}, musicUnserved: { trackId: "t", reason: "cannot_verify" as const } };
    expect(musicLinkBlock(st, open.music, open.musicUnserved)).toBe(CANNOT);
    expect(musicAfterReload(st, open)).toEqual({ block: CANNOT, url: null });
    expect(musicAfterReload(st, { music: { t: "https://signed/t" } })).toEqual({ block: null, url: "https://signed/t" });
  });
  it("signing fails only on the reload after a cannot_verify: still refused", () => {
    expect(musicAfterReload(st, { music: {}, musicUnserved: { trackId: "t", reason: "cannot_verify" } })).toEqual({ block: CANNOT, url: null });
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

  it("the editor's Export: a stored soundtrack with no link is reloaded once (10 s at most, Cancel stops it), refused if still no link, before saving, asking for an export, or rendering", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    const at = s.indexOf("if (edl.soundtrack && !musicUrl) {");
    expect(at).toBeGreaterThan(-1);
    const reload = s.indexOf("refreshSources({ retryMusic: true })", at);
    const decide = s.indexOf("musicAfterReload(edl, fixture ? data : lastLoad.current)", at);
    expect(reload).toBeGreaterThan(at);
    expect(decide).toBeGreaterThan(reload);
    for (const later of ["const saved = await save();", "/export`, { method: \"POST\" }", "renderMediaOnWeb({"]) expect(s.indexOf(later, decide)).toBeGreaterThan(decide);
    expect(s).toContain("const MUSIC_RELOAD_MS = 10_000;");
    expect(s).toContain('resolve("timeout"), MUSIC_RELOAD_MS');
    expect(s).toContain('if (outcome === "cancelled" || ctrl.signal.aborted) { cancelled(); return; }');
    expect(s).toContain(': { block: MUSIC_EXPORT_BLOCK.cannot_verify, url: null }');
    expect(s).toContain("Loading this video&apos;s music");
    // The render uses the link and beat that load gave, not the stale ones.
    expect(s).toContain("exportProps({ edl: toRender, sources, musicUrl: renderMusicUrl, voiceUrls, cleanAudio: cleaned, watermarkUrl, beat: renderBeat })");
  });

  it("the card and Export read one predicate: soundtrack stored and no link is not playing", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    expect(s).toContain("const musicNotPlaying = Boolean(edl?.soundtrack && !musicUrl);");
    expect(s).toContain("unserved={musicNotPlaying ? musicReason : null}");
  });

  it("the first load sets the soundtrack's link in the same update as the cut (no frame shows loaded music as not loaded)", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    const first = s.indexOf("      lastLoad.current = j;\n      setData(j);");
    expect(first).toBeGreaterThan(-1);
    const links = s.indexOf("setTrackUrls((u) => linksAfterLoad(u, j));", first);
    expect(links).toBeGreaterThan(first);
    // Before the cut itself is set (same synchronous block, one render).
    expect(links).toBeLessThan(s.indexOf("else setEdl(loaded);", first));
  });

  it("Cancel pressed before or during the music reload returns to idle with nothing saved or asked for", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    const gate = s.indexOf('setExp({ phase: "music"');
    const early = s.indexOf("if (ctrl.signal.aborted) { cancelled(); return; }", gate);
    expect(early).toBeGreaterThan(gate);
    expect(early).toBeLessThan(s.indexOf("refreshSources({ retryMusic: true })", gate));
    expect(s.indexOf('if (outcome === "cancelled" || ctrl.signal.aborted) { cancelled(); return; }', gate)).toBeGreaterThan(gate);
    expect(s.match(/if \(ctrl\.signal\.aborted\) \{ cancelled\(\); return; \}/g)).toHaveLength(2);
    expect(s.indexOf("const saved = await save();", gate)).toBeGreaterThan(s.lastIndexOf("cancelled(); return; }"));
  });

  it("removing a sound says what it now means for a video using it", () => {
    const s = src("components/studio/MusicBox.tsx");
    expect(s).toContain("A video using it will need another sound before it can be exported.");
    expect(s).not.toContain("keeps playing it until you pick another sound");
  });

  it("a reload during an export never re-snaps the cut to the beat (no edit, nothing dirtied)", () => {
    const s = src("components/studio/ClipBuilder.tsx");
    expect(s).toContain("if (exportBusy || !beat || !key || !data?.canEdit || snappedFor.current === key) return;");
    expect(s).toContain("if (edl.soundtrack) snappedFor.current = `${edl.soundtrack.trackId}@${musicStart}`;");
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
    expect(r.indexOf("musicLinkBlock(edl, data.music, data.musicUnserved)")).toBeGreaterThan(-1);
    expect(r.indexOf("musicLinkBlock(edl, data.music, data.musicUnserved)")).toBeLessThan(r.indexOf('await import("@remotion/web-renderer")', r.indexOf("export async function renderBuild")));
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
  it("refuses a stored soundtrack with no link even when the load gave no reason", async () => {
    const { renderBuild } = await import("@/components/studio/renderBuild");
    const data = { build: { edl: { soundtrack: { trackId: "t", name: "x", path: "p" }, segments: [] } }, sources: [], canEdit: true, manual: false, music: {} } as never;
    await expect(renderBuild(data)).rejects.toThrow(CANNOT);
  });
});
