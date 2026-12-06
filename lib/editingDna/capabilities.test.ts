// Where each kind of analysis stands for one video (lib/editingDna/capabilities.ts). Pure; every row here is made up.
//
// Noah, 2026-12-05: "Track analysis capabilities independently ... A video that has completed one analysis should
// remain eligible for another analysis capability when needed. ... Only execute missing, outdated or explicitly
// requested analysis."

import { describe, expect, it } from "vitest";
import { ANALYSIS_CAPABILITIES, CAPABILITY_STATES, CAPABILITY_WORDS, LOOKED_CAPABILITIES, capabilitiesOf, looksNeeded } from "./capabilities";
import { READER_VERSION } from "./readFile";
import { OBSERVATION_KINDS, OBSERVATION_LIMITS, type ObservationKind } from "@/lib/videoObservations/keys";
import { LOOK_VERSION } from "@/lib/videoObservations/look";
import type { ObservationState } from "@/lib/videoObservations/store";

const NOW = new Date("2026-12-06T12:00:00.000Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const video = (over: Record<string, unknown> = {}) => ({ analysisStatus: "completed" as const, analysisVersion: READER_VERSION, analyzedAt: ago(600), fingerprint: "a".repeat(64), availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, ...over });
const row = (kind: ObservationKind, over: Partial<ObservationState> = {}): ObservationState => ({ videoKey: "file:TEST", kind, version: LOOK_VERSION[kind], status: "ok", attempts: 1, claimedAt: ago(60), observedAt: ago(59), ...over });
const states = (v: ReturnType<typeof video>, rows: ObservationState[]) => Object.fromEntries(Object.entries(capabilitiesOf(v as never, rows, NOW)).map(([k, s]) => [k, s.state]));

describe("each capability stands on its own", () => {
  it("names the seven Noah listed, and the four a look gives are the kinds of observation", () => {
    expect([...ANALYSIS_CAPABILITIES]).toEqual(["technical", "typography", "composition", "techniques", "color", "audio", "storytelling"]);
    expect([...LOOKED_CAPABILITIES]).toEqual([...OBSERVATION_KINDS]);
    expect(Object.keys(CAPABILITY_WORDS).sort()).toEqual([...ANALYSIS_CAPABILITIES].sort());
    expect(CAPABILITY_WORDS).toMatchObject({ typography: "Typography and captions", color: "Colour and aesthetics" });
  });

  it("a video that was read and never looked at: its measurements are current and every look is missing, so each can still be run", () => {
    const v = video();
    expect(states(v, [])).toEqual({ technical: "current", typography: "missing", composition: "missing", techniques: "missing", color: "missing", audio: "not_built", storytelling: "not_built" });
    expect(looksNeeded(v as never, [], NOW)).toEqual([...OBSERVATION_KINDS]);
    // One kind on record: the others are still open, and that one is not run again.
    const rows = [row("typography")];
    expect(states(v, rows)).toMatchObject({ typography: "current", composition: "missing", techniques: "missing", color: "missing" });
    expect(capabilitiesOf(v as never, rows, NOW).typography).toEqual({ state: "current", version: LOOK_VERSION.typography, at: ago(59) });
    expect(looksNeeded(v as never, rows, NOW)).toEqual(["composition", "techniques", "color"]);
    expect(looksNeeded(v as never, OBSERVATION_KINDS.map((k) => row(k)), NOW)).toEqual([]);
  });

  it("looked at when a kind's shape was another: outdated, and run again; a row of another video's kind says nothing here", () => {
    const v = video();
    const old = [row("color", { version: LOOK_VERSION.color - 1 }), row("typography")];
    // (Version 0 does not exist for a real row; it stands here for "an older version".)
    expect(capabilitiesOf(v as never, old, NOW).color).toEqual({ state: "outdated", version: LOOK_VERSION.color - 1, at: ago(59) });
    expect(looksNeeded(v as never, old, NOW)).toEqual(["composition", "techniques", "color"]);
    // A newer version on record beside an older one: current.
    expect(states(v, [...old, row("color")]).color).toBe("current");
  });

  it("a look under way is left alone; a failed one waits and is then tried again; one out of tries is given up on", () => {
    const v = video();
    const busy = [row("typography", { status: "pending", observedAt: null, claimedAt: ago(OBSERVATION_LIMITS.staleClaimMinutes - 1) })];
    expect([states(v, busy).typography, looksNeeded(v as never, busy, NOW).includes("typography")]).toEqual(["in_progress", false]);
    const abandoned = [row("typography", { status: "pending", observedAt: null, claimedAt: ago(OBSERVATION_LIMITS.staleClaimMinutes + 1) })];
    expect([states(v, abandoned).typography, looksNeeded(v as never, abandoned, NOW).includes("typography")]).toEqual(["failed", true]);
    const failedNow = [row("typography", { status: "failed", observedAt: null, claimedAt: ago(5) })];
    expect([states(v, failedNow).typography, looksNeeded(v as never, failedNow, NOW).includes("typography")]).toEqual(["failed", false]);
    const failedLongAgo = [row("typography", { status: "failed", observedAt: null, claimedAt: ago(OBSERVATION_LIMITS.retryAfterHours * 60 + 1) })];
    expect([states(v, failedLongAgo).typography, looksNeeded(v as never, failedLongAgo, NOW).includes("typography")]).toEqual(["failed", true]);
    const spent = [row("typography", { status: "failed", observedAt: null, attempts: OBSERVATION_LIMITS.maxAttempts, claimedAt: ago(100_000) })];
    expect([states(v, spent).typography, looksNeeded(v as never, spent, NOW).includes("typography")]).toEqual(["gave_up", false]);
  });

  it("a video SOCIA did not read, or has no file of, cannot be looked at, and its measurements say what they are", () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [{ analysisStatus: "pending" }, "missing", "not_possible"],
      [{ analysisStatus: "processing" }, "in_progress", "not_possible"],
      [{ analysisStatus: "failed" }, "failed", "not_possible"],
      [{ analysisStatus: "unavailable" }, "not_possible", "not_possible"],
      [{ analysisStatus: "partial" }, "current", "missing"],
      [{ fingerprint: null }, "current", "not_possible"],
      [{ availability: { metadata: true, thumbnail: true, footage: false, audio: false, transcript: false } }, "current", "not_possible"],
      [{ analysisVersion: READER_VERSION - 1 }, "outdated", "missing"],
    ];
    for (const [over, technical, look] of cases) {
      const v = video(over);
      expect([JSON.stringify(over), states(v, []).technical, states(v, []).typography]).toEqual([JSON.stringify(over), technical, look]);
      if (look === "not_possible") expect(looksNeeded(v as never, [], NOW)).toEqual([]);
    }
  });

  it("audio and storytelling have no analyser yet and say so: never done, never needed, whatever is on record", () => {
    const v = video();
    const caps = capabilitiesOf(v as never, OBSERVATION_KINDS.map((k) => row(k)), NOW);
    expect([caps.audio, caps.storytelling]).toEqual([{ state: "not_built", version: null, at: null }, { state: "not_built", version: null, at: null }]);
    expect(CAPABILITY_STATES).toContain("not_built");
  });
});
