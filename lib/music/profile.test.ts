import { describe, expect, it } from "vitest";
import { beatsBetween, bestStart, profileFrom, readProfile, PROFILE_VERSION } from "./profile";
import { pickByMood } from "./mood";

// Levels every 10 ms: `secs` of each level (linear RMS).
const levels = (parts: [number, number][]) => parts.flatMap(([sec, v]) => Array.from({ length: Math.round(sec * 100) }, () => v));

describe("what a song sounds like, from its levels", () => {
  // 10 s quiet, 8 s rising, 20 s loud, 6 s fading: a song with a build and a drop.
  const rms = [...levels([[10, 0.01]]), ...Array.from({ length: 800 }, (_, i) => 0.01 + (i / 800) * 0.05), ...levels([[20, 0.3], [6, 0.02]])];
  const p = profileFrom({ rms, durationSec: rms.length / 100, beat: { bpm: 124, offsetSec: 0.2, confidence: 0.8 } });

  it("finds the sections, the drop and where a cut can land on the beat", () => {
    expect(p.v).toBe(PROFILE_VERSION);
    expect(p.bpm).toBe(124);
    expect(p.sections.map((s) => s.kind)).toContain("quiet");
    expect(p.sections.map((s) => s.kind)).toContain("full");
    expect(p.drops.some((t) => t >= 17 && t <= 19)).toBe(true);
    // Transition points sit on beats.
    const step = 60 / 124;
    for (const t of p.transitionPoints) expect(Math.abs(((t - 0.2) / step) - Math.round((t - 0.2) / step))).toBeLessThan(0.05);
    expect(p.envelope.length).toBeLessThanOrEqual(360);
    expect(p.fit.cinematic).toBeGreaterThan(p.fit.dialogue);
  });

  it("starts a song for a 15 s video on its way into the loud part", () => {
    const s = bestStart(p, 15);
    expect(s).toBeGreaterThanOrEqual(14);
    expect(s).toBeLessThanOrEqual(23);
  });

  it("lists beats from the tempo", () => {
    expect(beatsBetween(p, 0, 2)).toEqual([0.2, 0.68, 1.17, 1.65]);
    expect(beatsBetween({ bpm: null, beatOffsetSec: null }, 0, 2)).toEqual([]);
  });

  it("says nothing about mood or tempo when the levels don't show them", () => {
    const flat = profileFrom({ rms: levels([[30, 0.1]]), durationSec: 30, beat: null });
    expect(flat.bpm).toBeNull();
    expect(flat.mood === null || flat.mood === "calm").toBe(true);
    const fast = profileFrom({ rms: levels([[30, 0.3]]), durationSec: 30, beat: { bpm: 128, offsetSec: 0, confidence: 0.9 } });
    expect(fast.mood).toBe("upbeat");
    expect(fast.fit.montage).toBeGreaterThan(fast.fit.dialogue);
  });

  it("reads back only a bounded profile of this version", () => {
    expect(readProfile({ ...p, v: 0 })).toBeNull();
    expect(readProfile(null)).toBeNull();
    const back = readProfile(JSON.parse(JSON.stringify({ ...p, bpm: 9999, envelope: Array(5000).fill(0.5), mood: "made-up" })))!;
    expect(back.bpm).toBe(240);
    expect(back.envelope.length).toBe(360);
    expect(back.mood).toBeNull();
  });

  it("a measured song is picked for its mood by its sound, a named one first", () => {
    const fast = profileFrom({ rms: levels([[30, 0.3]]), durationSec: 30, beat: { bpm: 128, offsetSec: 0, confidence: 0.9 } });
    expect(pickByMood([{ id: "a", name: "Track 01", profile: fast }], "something upbeat")).toMatchObject({ track: { id: "a" }, by: "sound" });
    expect(pickByMood([{ id: "a", name: "Track 01", profile: fast }, { id: "b", name: "Happy days" }], "upbeat")?.track.id).toBe("b");
    expect(pickByMood([{ id: "a", name: "Track 01" }], "upbeat")).toBeNull();
  });
});
