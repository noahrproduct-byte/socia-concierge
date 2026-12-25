import { describe, expect, it } from "vitest";
import { basisClause, basisCounts, findingsOf, levelOf, sawVideo, sourcesFor, sourcesFromRead, sourcesLine, sourcesOf, techniqueBasis, type StudiedLike } from "./evidence";
import { cleanWatched } from "../nicheScan/playbook";
import { initialState, type ScanReel } from "../nicheScan/plan";
import { openState, sealState } from "../nicheScan/state";

const reel = { caption: "Send this to someone you'd eat this with. Open till late.", views: 1200, likes: 90, comments: 4 };
const FRAMES = [{ at: "1.5 s" }, { at: "3.5 s" }, { at: "6 s" }];

describe("what a study had in front of it", () => {
  it("records frames, the cover, the caption, the numbers and the measurement, and never sound or a transcript", () => {
    const s = sourcesOf({ frames: FRAMES, cover: true, reel, measured: true });
    expect(s).toEqual({ v: 1, frames: true, frameCount: 3, framesToSec: 6, cover: true, caption: true, numbers: true, measured: true, audio: false, transcript: false });
    expect(levelOf(s)).toBe("frames");
  });

  it("is cover-only when no frame could be read, and caption-only when there was no picture either", () => {
    const cover = sourcesOf({ frames: [], cover: true, reel, measured: false });
    expect(cover.frames).toBe(false);
    expect(cover.frameCount).toBe(0);
    expect(levelOf(cover)).toBe("cover");
    const caption = sourcesOf({ frames: [], cover: false, reel: { caption: "x", views: null, likes: null, comments: null }, measured: false });
    expect(levelOf(caption)).toBe("caption");
    expect(caption.numbers).toBe(false);
  });

  it("keeps no time for stills that carry none", () => {
    expect(sourcesOf({ frames: [{ at: "halfway" }], cover: false, reel, measured: false }).framesToSec).toBeNull();
  });

  it("works a kept study's sources out from what it recorded, without guessing a frame count", () => {
    expect(sourcesFromRead({ read: "frames", caption: "c" })).toMatchObject({ frames: true, frameCount: null, cover: false });
    expect(sourcesFromRead({ read: "cover", caption: null })).toMatchObject({ frames: false, frameCount: 0, cover: true, caption: false });
    const kept = sourcesOf({ frames: FRAMES, cover: false, reel, measured: false });
    expect(sourcesFor({ read: "cover", evidence: kept })).toBe(kept);
  });

  it("only a study with frames saw the video", () => {
    expect(sawVideo({ read: "frames" })).toBe(true);
    expect(sawVideo({ read: "cover" })).toBe(false);
    expect(sawVideo({ read: "caption" })).toBe(false);
    // The recorded sources win over the older label.
    expect(sawVideo({ read: "frames", evidence: sourcesOf({ frames: [], cover: true, reel, measured: false }) })).toBe(false);
  });
});

describe("where each finding came from", () => {
  const base: StudiedLike = {
    ...reel, format: "share_bait", onScreenText: "send this to someone you'd eat this with", hook: "Send this to someone you'd eat this with",
    cta: { kind: "send_to", text: "send this to someone" }, textStyle: "white bold, top", framing: "overhead", editing: { cuts: [] },
  };

  it("from frames: text read off the picture is high, the format is a medium judgement, the measurement is high", () => {
    const f = findingsOf({ ...base, evidence: sourcesOf({ frames: FRAMES, cover: true, reel, measured: true }) });
    expect(f.onScreenText).toEqual({ basis: "frames", confidence: "high" });
    expect(f.hook).toEqual({ basis: "frames", confidence: "high" });
    expect(f.cta).toEqual({ basis: "frames", confidence: "high" });
    expect(f.format).toEqual({ basis: "frames", confidence: "medium" });
    expect(f.framing).toEqual({ basis: "frames", confidence: "medium" });
    expect(f.editing).toEqual({ basis: "measured", confidence: "high" });
  });

  it("from the cover alone: the format and framing are low, and the cover's line is only a medium hook", () => {
    const f = findingsOf({ ...base, editing: null, evidence: sourcesOf({ frames: [], cover: true, reel, measured: false }) });
    expect(f.format).toEqual({ basis: "cover", confidence: "low" });
    expect(f.framing).toEqual({ basis: "cover", confidence: "low" });
    expect(f.hook).toEqual({ basis: "cover", confidence: "medium" });
    expect(f.onScreenText).toEqual({ basis: "cover", confidence: "high" });
    expect(f.editing).toEqual({ basis: "none", confidence: null });
  });

  it("a hook or an ask found only in the caption says so, and one found nowhere is inferred", () => {
    const src = sourcesOf({ frames: FRAMES, cover: true, reel, measured: false });
    const f = findingsOf({ ...base, onScreenText: null, hook: "Open till late", cta: { kind: "visit", text: "open till late" }, evidence: src });
    expect(f.hook).toEqual({ basis: "caption", confidence: "low" });
    expect(f.cta).toEqual({ basis: "caption", confidence: "high" });
    const g = findingsOf({ ...base, onScreenText: null, hook: "The best slice in town", cta: { kind: "follow", text: "follow for more" }, evidence: src });
    expect(g.hook).toEqual({ basis: "inferred", confidence: "low" });
    expect(g.cta).toEqual({ basis: "inferred", confidence: "low" });
  });

  it("no ask found is recorded as nothing found, never as a confident 'none'", () => {
    const f = findingsOf({ ...base, cta: { kind: "none", text: null }, format: "other", evidence: sourcesOf({ frames: FRAMES, cover: true, reel, measured: false }) });
    expect(f.cta).toEqual({ basis: "none", confidence: null });
    expect(f.format).toEqual({ basis: "none", confidence: null });
  });

  it("the pattern rules count only frames and measurements as grounded", () => {
    expect(techniqueBasis({ basis: "frames", confidence: "medium" })).toBe("seen");
    expect(techniqueBasis({ basis: "measured", confidence: "high" })).toBe("measured");
    expect(techniqueBasis({ basis: "cover", confidence: "low" })).toBe("inferred");
    expect(techniqueBasis({ basis: "caption", confidence: "high" })).toBe("inferred");
  });
});

describe("how a study is described", () => {
  it("never calls a cover-only read a video analysis", () => {
    const line = sourcesLine(sourcesOf({ frames: [], cover: true, reel, measured: false }));
    expect(line).toBe("The cover picture and the caption only. The video itself was not seen. No sound or speech was read.");
  });

  it("says how far into the video the frames go", () => {
    expect(sourcesLine(sourcesOf({ frames: FRAMES, cover: true, reel, measured: true })))
      .toBe("3 frames from the first 6 seconds of the video and the cover and the caption. The rest of the video was not seen. No sound or speech was read.");
    expect(sourcesLine(sourcesFromRead({ read: "frames" }))).toContain("Frames of the video");
  });

  it("counts studies by what they reached", () => {
    const c = basisCounts([{ read: "frames" }, { read: "frames" }, { read: "cover" }, { read: "caption" }]);
    expect(c).toEqual({ frames: 2, cover: 1, caption: 1 });
    expect(basisClause(c)).toBe("2 from frames inside the video, 1 from the cover and caption only, 1 from the caption only");
    expect(basisClause({ frames: 3, cover: 0, caption: 0 })).toBe("3 from frames inside the video");
  });
});

describe("the scan's saved state", () => {
  it("keeps a study's sources and opens again", () => {
    const b = { id: "j1", user_id: "11111111-1111-4111-8111-111111111111", workspace_id: null, kind: "niche_scan" };
    const now = new Date("2026-12-24T10:00:00Z");
    const scan = { id: "R1", url: "https://www.instagram.com/reel/ABC123/", platform: "instagram", account: "a", handle: "a", thumb: null, caption: "caption", publishedAt: "2026-12-01T10:00:00Z", views: 100, likes: 10, comments: 1, multiplier: 2, basis: "views", proven: true } as unknown as ScanReel;
    const w = { ...cleanWatched(scan, { format: "process" }, "frames"), evidence: sourcesOf({ frames: FRAMES, cover: true, reel: scan, measured: false }) };
    const state = { ...initialState("lite", "Food", now), phase: "watch" as const, picked: [scan], watched: { R1: w } };
    const sealed = sealState(b, state);
    expect(sealed).not.toBeNull();
    const opened = openState(b, sealed, now, 3_600_000);
    expect(opened.ok).toBe(true);
    if (opened.ok) expect((opened.state.watched.R1 as { evidence?: unknown }).evidence).toEqual(w.evidence);
    // A forged source the schema doesn't know is refused whole.
    expect(sealState(b, { ...state, watched: { R1: { ...w, evidence: { ...w.evidence, watchedWhole: true } as never } } })).toBeNull();
  });
});
