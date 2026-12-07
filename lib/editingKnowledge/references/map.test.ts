// Library 3's reference videos from data SOCIA already holds (./map.ts): each source mapped only as far as it goes.
// Every record is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { metadataOnlyIssues, referenceInput } from "../types";
import { LIMITS, NO_SOUND, paceOf, referenceFromSource, referenceFromWatch, referenceFromWatched, shotObservations } from "./map";

const NOW = new Date("2026-12-07T10:00:00.000Z");
const EDIT = { durationSec: 12.4, measuredSec: 12.4, cuts: [1.2, 4, 7.5], cutsPer10s: 2.4, medianShotSec: 3, firstCutSec: 1.2 };
const reel = (over: Partial<WatchedReel> = {}): WatchedReel => ({
  id: "R1", url: "https://www.instagram.com/reel/TESTabc123/", platform: "instagram", account: "TEST Pizza", handle: "test_pizza", thumb: "https://scontent.cdninstagram.com/x.jpg",
  caption: "TEST caption", publishedAt: "2026-12-01T09:00:00+0000", views: 12000, likes: 800, comments: null, multiplier: 2.4, basis: "views vs this account's median", proven: true,
  format: "process", onScreenText: "Wait for the cheese pull. Send this to someone", textSeen: true, hook: "wait for the cheese pull", cta: { kind: "send_to", text: "send this to someone" },
  textStyle: "bold white sans, black outline", framing: "close, top down", read: "frames", editing: EDIT, ...over,
});
const valid = (r: unknown) => {
  const p = referenceInput.safeParse(r);
  expect(p.success, p.success ? "" : JSON.stringify(p.error.issues)).toBe(true);
  return p.success ? p.data : null;
};

describe("measured pace in the style schema (5b)", () => {
  it("turns the ffmpeg measurement into the schema's numbers, nothing else", () => {
    expect(paceOf(EDIT)).toEqual({
      avgShotSec: { min: 3.1, max: 3.1 }, cutsPerMin: { min: 14.52, max: 14.52 }, durationSec: { min: 12.4, max: 12.4 },
      openingShotSec: { min: 1.2, max: 1.2 }, shotLengthCv: { min: 0.43, max: 0.43 },
    });
    // One continuous take: no first cut, no spread.
    expect(paceOf({ durationSec: 20, measuredSec: 20, cuts: [], cutsPer10s: 0, medianShotSec: 20, firstCutSec: null })).toEqual({ avgShotSec: { min: 20, max: 20 }, cutsPerMin: { min: 0, max: 0 }, durationSec: { min: 20, max: 20 } });
    expect(paceOf(null)).toBeNull();
    expect(shotObservations(EDIT).map((o) => [o.fromSec, o.toSec, o.kind, o.basis])).toEqual([[0, 1.2, "shot", "measured"], [1.2, 4, "shot", "measured"], [4, 7.5, "shot", "measured"], [7.5, 12.4, "shot", "measured"]]);
  });
});

describe("a niche scan's studied Reel as a reference (5a)", () => {
  it("frames read and pace measured: footage, measured pace, and the model's readings marked described", () => {
    const r = valid(referenceFromWatched(reel(), { niche: "TEST pizza restaurant", now: NOW }))!;
    expect(r.availability).toEqual({ metadata: true, thumbnail: true, footage: true, audio: false, transcript: false });
    expect(r.characteristics.pacing?.cutsPerMin).toEqual({ min: 14.52, max: 14.52 });
    expect(r.characteristics.hooks).toEqual({ kinds: ["text"] });
    expect(r.characteristics.cta).toEqual({ kind: "share" });
    expect(r.observations.filter((o) => o.basis === "measured").every((o) => o.kind === "shot")).toBe(true);
    expect(r.observations.filter((o) => o.basis === "described").map((o) => o.kind)).toEqual(["text", "text", "framing"]);
    expect(r.limitations).toEqual(expect.arrayContaining([LIMITS.pace(12.4), LIMITS.seen, NO_SOUND, LIMITS.noFormat]));
    expect(r.limitations.join(" ")).toContain("2.4 times its account's usual");
    // Numbers that were published, with their date; a missing one is absent, never zero.
    expect(r.metrics).toEqual({ views: 12000, likes: 800 });
    expect(r.metricsAt).toBe(NOW.toISOString());
    expect(r.publishedAt).toBe("2026-12-01T09:00:00.000Z");
    expect([r.format, r.performance, r.baseline, r.source, r.analysisStatus, r.industry]).toEqual([null, "unknown", null, "competitor", "partial", "TEST pizza restaurant"]);
    expect(metadataOnlyIssues(r)).toEqual([]);
  });

  it("a caption-only read with no video: numbers only, no visual value at all", () => {
    const r = valid(referenceFromWatched(reel({ read: "caption", editing: null, onScreenText: null }), { niche: null, now: NOW }))!;
    expect(r.availability).toEqual({ metadata: true, thumbnail: false, footage: false, audio: false, transcript: false });
    expect(r.characteristics).toEqual({});
    expect(r.observations).toEqual([]);
    expect(r.analysisStatus).toBe("unavailable");
    expect(r.limitations).toEqual(expect.arrayContaining([LIMITS.noPace, LIMITS.captionOnly]));
  });

  it("a cover-only read keeps nothing a model saw on the cover; a measured pace is still kept", () => {
    const cover = valid(referenceFromWatched(reel({ read: "cover", editing: null }), { niche: null, now: NOW }))!;
    expect(cover.availability).toMatchObject({ thumbnail: true, footage: false });
    expect(cover.characteristics).toEqual({});
    expect(cover.observations).toEqual([]);
    const measured = valid(referenceFromWatched(reel({ read: "cover" }), { niche: null, now: NOW }))!;
    expect(Object.keys(measured.characteristics)).toEqual(["pacing"]);
    expect(measured.observations.every((o) => o.basis === "measured")).toBe(true);
  });

  it("a hook or an ask that came from the caption is not the video's", () => {
    const r = valid(referenceFromWatched(reel({ onScreenText: "TEST different words", hook: "caption opener", cta: { kind: "follow", text: "follow for more" } }), { niche: null, now: NOW }))!;
    expect(r.characteristics.hooks).toBeUndefined();
    expect(r.characteristics.cta).toBeUndefined();
  });

  it("a platform or link that cannot be a reference gives none", () => {
    expect(referenceFromWatched(reel({ platform: "tiktok" }), { niche: null, now: NOW })).toBeNull();
    expect(referenceFromWatched(reel({ url: "not a link" }), { niche: null, now: NOW })).toBeNull();
  });
});

describe("a trend watch and a 'make a video like this' Reel", () => {
  it("a trend watch: frames seen, words described, the opening in shots.opening, no numbers", () => {
    const r = valid(referenceFromWatch({ reelKey: "TESTwatch01", handle: "@test_cafe", watchedAt: "2026-12-03T08:00:00.000Z", watch: { format: "Top-down cooking process", opening: "a hand cracks an egg", editing: "quick cuts", onScreen: ["TEST 3 eggs"], people: "hands only" } }, { niche: "TEST cafe", now: NOW }))!;
    expect(r.availability).toEqual({ metadata: false, thumbnail: false, footage: true, audio: false, transcript: false });
    expect(r.characteristics).toEqual({ shots: { opening: "a hand cracks an egg" } });
    expect(r.observations.every((o) => o.basis === "described")).toBe(true);
    expect(r.metrics).toEqual({});
    expect([r.contentUrl, r.accountHandle, r.source]).toEqual(["https://www.instagram.com/reel/TESTwatch01/", "test_cafe", "discover"]);
    expect(referenceFromWatch({ reelKey: "../x", handle: null, watchedAt: null, watch: { format: "x", opening: "y", editing: "", onScreen: [], people: "unclear" } }, { niche: null, now: NOW })).toBeNull();
  });

  it("a chosen Reel: metadata only, pending, nothing seen", () => {
    const r = valid(referenceFromSource({ link: "https://www.instagram.com/reel/TESTsrc001/", code: "TESTsrc001", handle: "test_bar", account: "TEST Bar", thumb: null, caption: "TEST", format: "Reel", views: 40000, multiplier: 3.1 }, { now: NOW }))!;
    expect(r.availability).toEqual({ metadata: true, thumbnail: false, footage: false, audio: false, transcript: false });
    expect([r.analysisStatus, r.source, r.characteristics, r.observations, r.metrics]).toEqual(["pending", "user_selected", {}, [], { views: 40000 }]);
    expect(referenceFromSource({ link: "https://example.com/x", code: null, handle: null, account: null, thumb: null, caption: null, format: null, views: null, multiplier: null }, { now: NOW })).toBeNull();
  });
});
