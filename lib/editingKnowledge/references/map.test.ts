// Library 3's reference videos from data SOCIA already holds (./map.ts): each source mapped only as far as it goes,
// keeping as little as the feature needs. Every record is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { metadataOnlyIssues, referenceInput } from "../types";
import { LIMITS, NO_SOUND, SAID, paceOf, referenceFromSource, referenceFromWatch, referenceFromWatched, shotObservations, wordsOnScreen } from "./map";

const NOW = new Date("2026-12-07T10:00:00.000Z");
const EDIT = { durationSec: 12.4, measuredSec: 12.4, cuts: [1.2, 4, 7.5], cutsPer10s: 2.4, medianShotSec: 3, firstCutSec: 1.2 };
// Marker strings in every free-text field: none may reach a saved reference.
const MARK = { name: "MARKERNAME", onScreen: "MARKERSCREEN wait for the cheese pull, send this to someone", style: "MARKERSTYLE bold", framing: "MARKERFRAMING close", caption: "MARKERCAPTION", basis: "MARKERBASIS" };
const MARKERS = ["MARKERNAME", "MARKERSCREEN", "MARKERSTYLE", "MARKERFRAMING", "MARKERCAPTION", "MARKERBASIS", "MARKERWATCH"];
const reel = (over: Partial<WatchedReel> = {}): WatchedReel => ({
  id: "R1", url: "https://www.instagram.com/reel/TESTabc123/", platform: "instagram", account: MARK.name, handle: "test_pizza", thumb: "https://scontent.cdninstagram.com/x.jpg",
  caption: MARK.caption, publishedAt: "2026-12-01T09:00:00+0000", views: 12000, likes: 800, comments: null, multiplier: 2.4, basis: MARK.basis, proven: true,
  format: "process", onScreenText: MARK.onScreen, textSeen: true, hook: "wait for the cheese pull", cta: { kind: "send_to", text: "send this to someone" },
  textStyle: MARK.style, framing: MARK.framing, read: "frames", editing: EDIT, ...over,
});
const valid = (r: unknown) => {
  const p = referenceInput.safeParse(r);
  expect(p.success, p.success ? "" : JSON.stringify(p.error.issues)).toBe(true);
  return p.success ? p.data : null;
};
const noMarkers = (r: unknown) => { const json = JSON.stringify(r); for (const m of MARKERS) expect(json, m).not.toContain(m); };

describe("measured pace in the style schema (5b)", () => {
  it("turns the ffmpeg measurement into the schema's numbers, nothing else", () => {
    expect(paceOf(EDIT)).toEqual({
      avgShotSec: { min: 3.1, max: 3.1 }, cutsPerMin: { min: 14.52, max: 14.52 }, durationSec: { min: 12.4, max: 12.4 },
      openingShotSec: { min: 1.2, max: 1.2 }, shotLengthCv: { min: 0.43, max: 0.43 },
    });
    expect(paceOf({ durationSec: 20, measuredSec: 20, cuts: [], cutsPer10s: 0, medianShotSec: 20, firstCutSec: null })).toEqual({ avgShotSec: { min: 20, max: 20 }, cutsPerMin: { min: 0, max: 0 }, durationSec: { min: 20, max: 20 } });
    expect(paceOf(null)).toBeNull();
    expect(shotObservations(EDIT).map((o) => [o.fromSec, o.toSec, o.kind, o.basis])).toEqual([[0, 1.2, "shot", "measured"], [1.2, 4, "shot", "measured"], [4, 7.5, "shot", "measured"], [7.5, 12.4, "shot", "measured"]]);
  });

  it("a bad number drops only that value", () => {
    const bad = { durationSec: Number.NaN, measuredSec: 12, cuts: [-1, 3, Number.POSITIVE_INFINITY, 6, 50], cutsPer10s: 0, medianShotSec: -4, firstCutSec: 40 };
    expect(paceOf(bad)).toEqual({ avgShotSec: { min: 4, max: 4 }, cutsPerMin: { min: 10, max: 10 }, shotLengthCv: { min: 0.35, max: 0.35 } });
    // No usable measured length: no pace, but the Reel and its numbers stay.
    const r = valid(referenceFromWatched(reel({ editing: { ...bad, measuredSec: -3 }, read: "caption" }), { niche: null, now: NOW }))!;
    expect([r.characteristics, r.metrics]).toEqual([{}, { views: 12000, likes: 800 }]);
    const huge = valid(referenceFromWatched(reel({ editing: { ...EDIT, durationSec: 1e9 }, views: -5 }), { niche: null, now: NOW }))!;
    expect(huge.characteristics.pacing?.durationSec).toBeUndefined();
    expect(huge.metrics).toEqual({ likes: 800 });
  });
});

describe("a niche scan's studied Reel as a reference (5a)", () => {
  it("frames read and pace measured: measured pace, enumerated readings marked described, no words kept", () => {
    const r = valid(referenceFromWatched(reel(), { niche: "TEST pizza restaurant", now: NOW }))!;
    expect(r.availability).toEqual({ metadata: true, thumbnail: true, footage: true, audio: false, transcript: false });
    expect(r.characteristics.pacing?.cutsPerMin).toEqual({ min: 14.52, max: 14.52 });
    expect(r.characteristics.hooks).toEqual({ kinds: ["text"] });
    expect(r.characteristics.cta).toEqual({ kind: "share" });
    expect(r.observations.filter((o) => o.basis === "described")).toEqual([{ fromSec: 0, toSec: 12.4, kind: "text", text: SAID.textOnScreen, basis: "described" }]);
    expect(r.limitations).toEqual(expect.arrayContaining([LIMITS.pace(12.4), LIMITS.seen, NO_SOUND, LIMITS.noFormat, LIMITS.multiple(2.4)]));
    // No handle and no display name: the link is rebuilt from the Reel's code alone.
    expect([r.accountName, r.accountHandle, r.contentUrl, r.sourceRef, r.format, r.performance, r.source]).toEqual([null, null, "https://www.instagram.com/reel/TESTabc123/", "instagram TESTabc123", null, "unknown", "competitor"]);
    expect(JSON.stringify(r)).not.toContain("test_pizza");
    expect(r.metrics).toEqual({ views: 12000, likes: 800 });
    expect(r.publishedAt).toBe("2026-12-01T09:00:00.000Z");
    expect(metadataOnlyIssues(r)).toEqual([]);
    noMarkers(r);
  });

  it("a caption-only read with no video: numbers only, no visual value at all", () => {
    const r = valid(referenceFromWatched(reel({ read: "caption", editing: null, onScreenText: null }), { niche: null, now: NOW }))!;
    expect(r.availability).toEqual({ metadata: true, thumbnail: false, footage: false, audio: false, transcript: false });
    expect([r.characteristics, r.observations, r.analysisStatus]).toEqual([{}, [], "unavailable"]);
    noMarkers(r);
  });

  it("a cover-only read keeps nothing a model saw on the cover; a measured pace is still kept", () => {
    const cover = valid(referenceFromWatched(reel({ read: "cover", editing: null }), { niche: null, now: NOW }))!;
    expect([cover.availability.thumbnail, cover.availability.footage, cover.characteristics, cover.observations]).toEqual([true, false, {}, []]);
    const measured = valid(referenceFromWatched(reel({ read: "cover" }), { niche: null, now: NOW }))!;
    expect(Object.keys(measured.characteristics)).toEqual(["pacing"]);
    expect(measured.observations.every((o) => o.basis === "measured")).toBe(true);
  });

  it("a hook or an ask from the caption, of emoji or punctuation alone, or of one letter is not the video's", () => {
    const at = (hook: string, ask: string | null, onScreen: string) => valid(referenceFromWatched(reel({ hook, cta: { kind: "follow", text: ask }, onScreenText: onScreen }), { niche: null, now: NOW }))!.characteristics;
    expect(at("caption opener", "follow for more", "TEST different words")).not.toHaveProperty("hooks");
    expect(at("🔥🔥🔥", "!!!", "🔥🔥🔥 !!! TEST")).toEqual(expect.not.objectContaining({ hooks: expect.anything(), cta: expect.anything() }));
    expect(at("a", "a", "a b c")).toEqual(expect.not.objectContaining({ hooks: expect.anything(), cta: expect.anything() }));
    expect(wordsOnScreen("cheese", "cheesecake time")).toBe(false);
    expect(wordsOnScreen("Cheese pull!", "THE cheese pull 🔥")).toBe(true);
  });

  it("only Instagram Reels: a YouTube Short or a link that is not a Reel gives none", () => {
    expect(referenceFromWatched(reel({ platform: "youtube", url: "https://www.youtube.com/shorts/TESTyt0001" }), { niche: null, now: NOW })).toBeNull();
    expect(referenceFromWatched(reel({ url: "not a link" }), { niche: null, now: NOW })).toBeNull();
  });
});

describe("a trend watch and a 'make a video like this' Reel", () => {
  it("a trend watch: words on screen or not and people, described; none of the model's words", () => {
    const r = valid(referenceFromWatch({ reelKey: "TESTwatch01", handle: "@test_cafe", watchedAt: "2026-12-03T08:00:00.000Z", watch: { format: "MARKERWATCH format", opening: "MARKERWATCH opening", editing: "MARKERWATCH quick cuts", onScreen: ["MARKERWATCH 3 eggs"], people: "hands only" } }, { niche: "TEST cafe", now: NOW }))!;
    expect(r.availability).toEqual({ metadata: false, thumbnail: false, footage: true, audio: false, transcript: false });
    expect(r.characteristics).toEqual({});
    expect(r.observations.map((o) => [o.kind, o.text, o.basis])).toEqual([["text", SAID.textOnScreen, "described"], ["framing", SAID.people("hands only"), "described"]]);
    expect([r.contentUrl, r.accountHandle, r.source]).toEqual(["https://www.instagram.com/reel/TESTwatch01/", null, "discover"]);
    expect(JSON.stringify(r)).not.toContain("test_cafe");
    noMarkers(r);
    expect(referenceFromWatch({ reelKey: "../x", handle: null, watchedAt: null, watch: { format: "x", opening: "y", editing: "", onScreen: [], people: "unclear" } }, { niche: null, now: NOW })).toBeNull();
  });

  it("a chosen Reel: metadata only, pending, nothing seen, no name", () => {
    const r = valid(referenceFromSource({ link: "https://www.instagram.com/reel/TESTsrc001/", code: "TESTsrc001", handle: "test_bar", account: "MARKERNAME", thumb: null, caption: "MARKERCAPTION", format: "Reel", views: 40000, multiplier: 3.1 }, { now: NOW }))!;
    expect([r.analysisStatus, r.source, r.characteristics, r.observations, r.metrics, r.accountName, r.accountHandle]).toEqual(["pending", "user_selected", {}, [], { views: 40000 }, null, null]);
    expect(r.availability.metadata).toBe(true);
    noMarkers(r);
    expect(JSON.stringify(r)).not.toContain("test_bar");
    // A link that names its account keeps the Reel's code only.
    expect(referenceFromSource({ link: "https://www.instagram.com/reel/TESTsrc002/?igsh=MARKERNAME", views: null, multiplier: null }, { now: NOW })?.contentUrl).toBe("https://www.instagram.com/reel/TESTsrc002/");
  });

  it("a chosen Reel known by its code alone (the brief route): the link only, and it says so", () => {
    const r = valid(referenceFromSource({ link: "https://www.instagram.com/reel/TESTsrc003/", views: null, multiplier: null }, { now: NOW }))!;
    expect(r.availability).toEqual({ metadata: false, thumbnail: false, footage: false, audio: false, transcript: false });
    expect([r.metrics, r.metricsAt, r.analysisStatus]).toEqual([{}, null, "pending"]);
    expect(r.limitations).toEqual([LIMITS.chosen, LIMITS.linkOnly, NO_SOUND, LIMITS.noFormat]);
    expect(metadataOnlyIssues(r)).toEqual([]);
    // Instagram only.
    expect(referenceFromSource({ link: "https://evil.example/instagram.com/reel/TESTsrc004/", views: 1, multiplier: null }, { now: NOW })).toBeNull();
    expect(referenceFromSource({ link: "https://example.com/x", code: null, handle: null, account: null, thumb: null, caption: null, format: null, views: null, multiplier: null }, { now: NOW })).toBeNull();
  });
});
