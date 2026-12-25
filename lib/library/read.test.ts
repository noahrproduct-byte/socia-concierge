import { describe, expect, it } from "vitest";
import { pickStudies, studiesBlock, studiesFor, studyLine, toReelStudy } from "./read";
import { studyKey, type StoredStudy } from "../nicheScan/studyCache";

const now = new Date("2026-12-24T12:00:00Z");
const URL_A = "https://www.instagram.com/reel/AbC123xyz/";
const ask = (url = URL_A) => ({ url, platform: "instagram", caption: "Send this to someone you'd eat this with" });
const stored = (over: Partial<StoredStudy> = {}): StoredStudy => ({
  format: "share_bait", onScreenText: "send this to someone you'd eat this with", textSeen: true, hook: "send this to someone you'd eat this with",
  cta: { kind: "send_to", text: "send this to someone" }, textStyle: "white bold", framing: "overhead", read: "frames", editing: null,
  at: "2026-12-20T12:00:00Z", ...over,
} as StoredStudy);
const SEEN = { v: 1 as const, frames: true, frameCount: 3, framesToSec: 6, cover: true, caption: true, numbers: true, measured: false, audio: false, transcript: false };

describe("the shared read of a Reel's study (E3)", () => {
  it("finds one study however the Reel was linked, and hands on what it rests on", () => {
    const m = new Map([[studyKey(ask())!, stored({ evidence: SEEN })]]);
    const got = pickStudies([ask("https://www.instagram.com/p/AbC123xyz/?igsh=abc")], m, now);
    const s = [...got.values()][0];
    expect(s.videoKey).toBe("ig:AbC123xyz");
    expect(s.level).toBe("frames");
    expect(s.sources.frameCount).toBe(3);
    expect(s.findings.onScreenText).toEqual({ basis: "frames", confidence: "high" });
  });

  it("leaves out a Reel with no study, an old study and a caption-only one, and never invents one", () => {
    const old = stored({ at: "2026-09-01T12:00:00Z" });
    expect(pickStudies([ask()], new Map(), now).size).toBe(0);
    expect(pickStudies([ask()], new Map([[studyKey(ask())!, old]]), now).size).toBe(0);
    expect(pickStudies([ask()], new Map([[studyKey(ask())!, stored({ read: "caption" })]]), now).size).toBe(0);
  });

  it("works a kept study's findings out when the row has none, and keeps the row's own when it has", () => {
    const cover = toReelStudy(ask(), stored({ read: "cover" }));
    expect(cover.level).toBe("cover");
    expect(cover.findings.format).toEqual({ basis: "cover", confidence: "low" });
    const kept = { ...cover.findings, format: { basis: "frames" as const, confidence: "medium" as const } };
    expect(toReelStudy(ask(), stored({ findings: kept })).findings.format.confidence).toBe("medium");
  });

  it("reads only the study cache, and reads as no studies when it can't", async () => {
    const calls: string[] = [];
    const svc = { from: (t: string) => { calls.push(t); return { select: () => ({ in: async () => ({ data: [{ niche: studyKey(ask()), data: stored() }], error: null }) }) }; } };
    expect((await studiesFor(svc, [ask()], now)).size).toBe(1);
    expect(calls).toEqual(["niche_trends"]);
    expect((await studiesFor(null, [ask()], now)).size).toBe(0);
    expect((await studiesFor({ from: () => { throw new Error("down"); } }, [ask()], now)).size).toBe(0);
    expect((await studiesFor(svc, [], now)).size).toBe(0);
  });
});

describe("a study in a prompt", () => {
  it("says what was found and what it rests on, and marks a cover-only format as a guess", () => {
    const seen = studyLine(toReelStudy(ask(), stored({ evidence: SEEN })));
    expect(seen).toContain("format: a line that asks viewers to send it to someone;");
    expect(seen).toContain('text on screen: "send this to someone you\'d eat this with"');
    expect(seen).toContain("Read from: 3 frames from the first 6 seconds of the video");
    expect(seen).not.toContain("a guess");
    const cover = studyLine(toReelStudy(ask(), stored({ read: "cover" })));
    expect(cover).toContain("(a guess)");
    expect(cover).toContain("The video itself was not seen.");
  });

  it("is empty when nothing was studied, so the prompt reads as before, and lists only studied Reels", () => {
    const reels = [{ id: "R1", url: URL_A }, { id: "R2", url: "https://www.instagram.com/reel/Other00001/" }];
    expect(studiesBlock(reels, new Map())).toBe("");
    const block = studiesBlock(reels, pickStudies([ask()], new Map([[studyKey(ask())!, stored()]]), now));
    expect(block).toContain("- [R1] ");
    expect(block).not.toContain("[R2]");
    expect(block).toContain("A Reel not listed here was not studied");
  });
});
