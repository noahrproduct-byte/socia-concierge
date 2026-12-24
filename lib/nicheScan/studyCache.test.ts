import { describe, expect, it } from "vitest";
import { fieldsOf, legacyStudyKey, reusable, saveStudies, splitBatch, studyKey, STUDY_REUSE_MS, type StoredStudy } from "./studyCache";
import type { WatchedReel } from "./playbook";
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
  it("is one study however the Reel was linked, with the short code's case kept (R0.4)", () => {
    const k = studyKey(reel("R1", "https://www.instagram.com/reel/DfoXo1psPkH/"));
    expect(k).toBe("reelstudy:v2:ig:DfoXo1psPkH");
    for (const u of ["https://instagram.com/p/DfoXo1psPkH/?igsh=abc", "https://www.instagram.com/reels/DfoXo1psPkH", "https://www.instagram.com/someone/reel/DfoXo1psPkH/"])
      expect(studyKey(reel("R2", u)), u).toBe(k);
    expect(studyKey(reel("R1", "https://www.instagram.com/reel/dfoxo1pspkh/"))).not.toBe(k);
    expect(studyKey({ url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", platform: "youtube" })).toBe("reelstudy:v2:yt:dQw4w9WgXcQ");
  });
  it("still finds a study kept under the old lower-cased key, and prefers the new one", () => {
    const r = reel("R3", "https://www.instagram.com/reel/AbC123xyz/");
    expect(legacyStudyKey(r)).toBe("reelstudy:v1:instagram:https://www.instagram.com/reel/abc123xyz");
    const old = new Map([[legacyStudyKey(r)!, { ...study(now), hook: "old" }]]);
    expect(splitBatch([r], old, now).reused[0].hook).toBe("old");
    const both = new Map([[legacyStudyKey(r)!, { ...study(now), hook: "old" }], [studyKey(r)!, { ...study(now), hook: "new" }]]);
    expect(splitBatch([r], both, now).reused[0].hook).toBe("new");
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

describe("a kept study carries what it rests on", () => {
  it("a reused study comes back with its sources, and an older one has them worked out, without the findings in the scan state", () => {
    const r = reel("R1", "https://www.instagram.com/reel/ABC/");
    const old = splitBatch([r], new Map([[studyKey(r)!, study(now, "cover")]]), now).reused[0];
    expect(old.evidence).toMatchObject({ frames: false, cover: true, frameCount: 0 });
    expect("findings" in old).toBe(false);
    const kept = { ...study(now, "frames"), evidence: { v: 1 as const, frames: true, frameCount: 3, framesToSec: 6, cover: true, caption: false, numbers: false, measured: false, audio: false, transcript: false }, findings: {} as never };
    const back = splitBatch([r], new Map([[studyKey(r)!, kept]]), now).reused[0];
    expect(back.evidence?.frameCount).toBe(3);
    expect("findings" in back).toBe(false);
  });

  it("keeps the sources and each finding's basis and confidence with the study", async () => {
    const rows: { niche: string; data: StoredStudy }[] = [];
    const svc = { from: () => ({ upsert: async (r: typeof rows) => { rows.push(...r); return { error: null }; } }) };
    const w = { ...reel("R1", "https://www.instagram.com/reel/ABC/"), ...study(now, "cover") } as unknown as WatchedReel;
    await saveStudies(svc, [w], now);
    expect(rows[0].data.evidence).toMatchObject({ frames: false, cover: true });
    expect(rows[0].data.findings?.format).toEqual({ basis: "cover", confidence: "low" });
    expect(rows[0].data.findings?.onScreenText).toEqual({ basis: "cover", confidence: "high" });
    expect(fieldsOf(w).evidence?.audio).toBe(false);
  });
});
