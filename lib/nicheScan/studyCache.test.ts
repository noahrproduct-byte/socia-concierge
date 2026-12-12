import { describe, expect, it } from "vitest";
import { reusable, splitBatch, studyKey, STUDY_REUSE_MS, type StoredStudy } from "./studyCache";
import { freeRefreshDue, FREE_REFRESH_MS } from "./run";
import type { ScanReel } from "./plan";

const now = new Date("2026-12-10T12:00:00Z");
const reel = (id: string, url: string): ScanReel => ({ id, url, platform: "instagram", account: "a", handle: "a", thumb: null, caption: null, publishedAt: null } as unknown as ScanReel);
const study = (at: Date, read: StoredStudy["read"] = "frames"): StoredStudy => ({
  format: "talking_head" as StoredStudy["format"], onScreenText: "x", textSeen: true, hook: "h", cta: { kind: "none" as StoredStudy["cta"]["kind"], text: null },
  textStyle: null, framing: null, read, editing: null, at: at.toISOString(),
});

describe("niche scan study cache", () => {
  it("keys by the Reel's address, not the per-scan id or query string", () => {
    expect(studyKey(reel("R1", "https://www.instagram.com/reel/ABC/?igsh=1"))).toBe(studyKey(reel("R9", "https://www.instagram.com/reel/ABC")));
    expect(studyKey(reel("R1", ""))).toBeNull();
  });
  it("reuses a recent study with this scan's numbers and id", () => {
    const r = reel("R3", "https://www.instagram.com/reel/ABC/");
    const stored = new Map([[studyKey(r)!, study(new Date(now.getTime() - 86_400_000))]]);
    const { reused, toStudy } = splitBatch([r, reel("R4", "https://www.instagram.com/reel/NEW/")], stored, now);
    expect(reused.map((w) => w.id)).toEqual(["R3"]);
    expect(reused[0].hook).toBe("h");
    expect(toStudy.map((x) => x.id)).toEqual(["R4"]);
  });
  it("studies again when the study is old, caption-only or malformed", () => {
    expect(reusable(study(new Date(now.getTime() - STUDY_REUSE_MS - 1)), now)).toBe(false);
    expect(reusable(study(now, "caption"), now)).toBe(false);
    expect(reusable({ ...study(now), at: "nope" }, now)).toBe(false);
    expect(reusable(null, now)).toBe(false);
  });
});

describe("free brands' automatic refresh", () => {
  it("stays weekly for paid brands and becomes monthly for free ones", () => {
    const week = new Date(now.getTime() - 8 * 86_400_000).toISOString();
    expect(freeRefreshDue("full", week, now)).toBe(true);
    expect(freeRefreshDue("lite", week, now)).toBe(false);
    expect(freeRefreshDue("lite", new Date(now.getTime() - FREE_REFRESH_MS).toISOString(), now)).toBe(true);
    expect(freeRefreshDue("lite", null, now)).toBe(true);
  });
});
