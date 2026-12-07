// Where each kind of analysis stands for one video (lib/editingDna/capabilities.ts). Pure; every row here is made up.
//
// Noah, 2026-12-05: "Track analysis capabilities independently ... A video that has completed one analysis should
// remain eligible for another analysis capability when needed. ... Only execute missing, outdated or explicitly
// requested analysis."

import { describe, expect, it } from "vitest";
import { ANALYSIS_CAPABILITIES, AUDIO_READER_VERSION, CAPABILITY_STATES, CAPABILITY_WORDS, HEARD_CAPABILITIES, HEARD_VERSION, LOOKED_CAPABILITIES, capabilitiesOf, heardNeeded, looksNeeded } from "./capabilities";
import { READER_VERSION } from "./readFile";
import { HEARD_KINDS, LOOK_KINDS, OBSERVATION_LIMITS, type HeardKind, type LookKind } from "@/lib/videoObservations/keys";
import { STORY_VERSION } from "@/lib/videoObservations/story";
import { TRANSCRIPT_VERSION } from "@/lib/videoObservations/transcript";
import { LOOK_VERSION } from "@/lib/videoObservations/look";
import type { ObservationState } from "@/lib/videoObservations/store";

/** A reading that holds both of the detectors' judgements of the sound. */
const HEARD = { hasAudio: true, silenceShare: 0.1, speechLikely: true, speechGlideShare: 0.3, musicLikely: false, musicScore: 0.2 };
const NOW = new Date("2026-12-06T12:00:00.000Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const video = (over: Record<string, unknown> = {}) => ({ analysisStatus: "completed" as const, analysisVersion: READER_VERSION, analyzedAt: ago(600), fingerprint: "a".repeat(64), availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, measurements: HEARD, ...over });
const row = (kind: LookKind, over: Partial<ObservationState> = {}): ObservationState => ({ videoKey: "file:TEST", kind, version: LOOK_VERSION[kind], status: "ok", attempts: 1, claimedAt: ago(60), observedAt: ago(59), ...over });
const states = (v: ReturnType<typeof video>, rows: ObservationState[]) => Object.fromEntries(Object.entries(capabilitiesOf(v as never, rows, NOW)).map(([k, s]) => [k, s.state]));

describe("each capability stands on its own", () => {
  it("names the seven Noah listed and the transcript, and the four a look gives are the look kinds of observation", () => {
    // (Until the heard slice this list held the seven alone; the transcript is the eighth, which storytelling rests on.)
    expect([...ANALYSIS_CAPABILITIES]).toEqual(["technical", "typography", "composition", "techniques", "color", "audio", "transcript", "storytelling"]);
    expect([...LOOKED_CAPABILITIES]).toEqual([...LOOK_KINDS]);
    expect(Object.keys(CAPABILITY_WORDS).sort()).toEqual([...ANALYSIS_CAPABILITIES].sort());
    expect(CAPABILITY_WORDS).toMatchObject({ typography: "Typography and captions", color: "Colour and aesthetics" });
  });

  it("a video that was read and never looked at: its measurements are current and every look is missing, so each can still be run", () => {
    const v = video();
    // (The reading here keeps no length, so nothing says its sound covered the video: the heard kinds are not possible.)
    expect(states(v, [])).toEqual({ technical: "current", typography: "missing", composition: "missing", techniques: "missing", color: "missing", audio: "current", transcript: "not_possible", storytelling: "not_possible" });
    expect(looksNeeded(v as never, [], NOW)).toEqual([...LOOK_KINDS]);
    // One kind on record: the others are still open, and that one is not run again.
    const rows = [row("typography")];
    expect(states(v, rows)).toMatchObject({ typography: "current", composition: "missing", techniques: "missing", color: "missing" });
    expect(capabilitiesOf(v as never, rows, NOW).typography).toEqual({ state: "current", version: LOOK_VERSION.typography, at: ago(59) });
    expect(looksNeeded(v as never, rows, NOW)).toEqual(["composition", "techniques", "color"]);
    expect(looksNeeded(v as never, LOOK_KINDS.map((k) => row(k)), NOW)).toEqual([]);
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

  it("storytelling is never done because the looks are: a video with every look on record has no storytelling on record", () => {
    // (Until the heard slice storytelling had no analyser and this test held it to "not built"; it now stands on its
    // own rows, below. Until reader version 4 the test held audio to "not built" too.)
    const caps = capabilitiesOf(video({ measurements: { ...HEARD, durationSec: 30 } }) as never, LOOK_KINDS.map((k) => row(k)), NOW);
    expect(caps.storytelling).toEqual({ state: "missing", version: null, at: null });
    expect(caps.transcript).toEqual({ state: "missing", version: null, at: null });
    expect(CAPABILITY_STATES).toContain("not_built");
    expect(Object.values(caps).map((c) => c.state)).not.toContain("not_built");
  });

  it("audio stands on the video's own reading: whether speech and music are likely, from the reader that keeps them on", () => {
    expect(capabilitiesOf(video() as never, [], NOW).audio).toEqual({ state: "current", version: READER_VERSION, at: ago(600) });
    // Read by the reader that first kept them, before a later one changed something else (where text likely changes):
    // the technical measurements are outdated, the judgements are not.
    const first = video({ analysisVersion: AUDIO_READER_VERSION });
    expect([AUDIO_READER_VERSION < READER_VERSION, states(first, []).technical, capabilitiesOf(first as never, [], NOW).audio]).toEqual([true, "outdated", { state: "current", version: AUDIO_READER_VERSION, at: ago(600) }]);
    const cases: [string, Record<string, unknown>, string][] = [
      ["read by an older reader", { analysisVersion: AUDIO_READER_VERSION - 1, measurements: { hasAudio: true, silenceShare: 0.1 } }, "outdated"],
      ["no sound track, today's reader", { measurements: { hasAudio: false } }, "not_possible"],
      ["no sound track, an older reader", { analysisVersion: AUDIO_READER_VERSION - 1, measurements: { hasAudio: false } }, "not_possible"],
      ["never read", { analysisStatus: "pending", measurements: {} }, "not_possible"],
      ["being read", { analysisStatus: "processing", measurements: {} }, "not_possible"],
      ["read failed", { analysisStatus: "failed", measurements: {} }, "not_possible"],
      ["a partial reading that holds both", { analysisStatus: "partial" }, "current"],
      ["sound not read over the whole video", { measurements: { hasAudio: true } }, "missing"],
      ["the speech detector ran out of time", { measurements: { hasAudio: true, silenceShare: 0.1, musicLikely: true, musicScore: 0.6 } }, "missing"],
      ["no measurements at all on the row", { measurements: undefined }, "missing"],
      ["no fingerprint: the judgements are on the row all the same", { fingerprint: null }, "current"],
    ];
    for (const [what, over, state] of cases) expect([what, states(video(over), []).audio]).toEqual([what, state]);
    expect(capabilitiesOf(video({ analysisVersion: AUDIO_READER_VERSION - 1 }) as never, [], NOW).audio).toEqual({ state: "outdated", version: AUDIO_READER_VERSION - 1, at: ago(600) });
  });

  it("audio never asks for a look: what a look is asked for is only ever the four looked kinds, whatever audio's state", () => {
    for (const measurements of [HEARD, {}, { hasAudio: false }, { hasAudio: true }]) {
      for (const analysisVersion of [READER_VERSION, AUDIO_READER_VERSION, AUDIO_READER_VERSION - 1]) {
        const needed = looksNeeded(video({ measurements, analysisVersion }) as never, [], NOW);
        expect(needed).toEqual([...LOOK_KINDS]);
        expect(needed as string[]).not.toContain("audio");
      }
    }
  });
});

describe("what is heard in a video: the transcript, then the reading of how it is told", () => {
  /** A reading whose sound covered a 30 s video. */
  const SOUND = { ...HEARD, durationSec: 30 };
  const heard = (over: Record<string, unknown> = {}) => video({ measurements: SOUND, ...over });
  const hrow = (kind: HeardKind, over: Partial<ObservationState> = {}): ObservationState => ({ videoKey: "file:TEST", kind, version: HEARD_VERSION[kind], status: "ok", attempts: 1, claimedAt: ago(60), observedAt: ago(59), ...over });
  const SAID = { words: 40, speechLikely: true };

  it("the heard kinds are the store's heard kinds, at the versions their shapes are written at, and none of them is a look", () => {
    expect([...HEARD_CAPABILITIES]).toEqual([...HEARD_KINDS]);
    expect(HEARD_VERSION).toEqual({ transcript: TRANSCRIPT_VERSION, storytelling: STORY_VERSION });
    expect((LOOKED_CAPABILITIES as string[]).some((k) => (HEARD_KINDS as readonly string[]).includes(k))).toBe(false);
    expect(CAPABILITY_WORDS).toMatchObject({ transcript: "Transcript", storytelling: "Storytelling" });
  });

  it("the transcript is not possible without the file SOCIA read, a sound track heard over the whole video, or for a video over 300 s; unknown is never possible", () => {
    const cases: [string, Record<string, unknown>, string][] = [
      ["a reading whose sound covered the video", {}, "missing"],
      ["exactly 300 s", { measurements: { ...SOUND, durationSec: 300 } }, "missing"],
      ["over 300 s", { measurements: { ...SOUND, durationSec: 300.01 } }, "not_possible"],
      ["no length", { measurements: { ...HEARD } }, "not_possible"],
      ["a length of 0", { measurements: { ...SOUND, durationSec: 0 } }, "not_possible"],
      ["no sound track", { measurements: { hasAudio: false, durationSec: 30 } }, "not_possible"],
      ["sound track not known", { measurements: { durationSec: 30 } }, "not_possible"],
      ["sound that did not cover the video (the reader kept neither its silence nor its music)", { measurements: { hasAudio: true, durationSec: 30 } }, "not_possible"],
      ["only the silence kept", { measurements: { hasAudio: true, durationSec: 30, silenceShare: 0.2 } }, "missing"],
      ["never read", { analysisStatus: "pending" }, "not_possible"],
      ["being read", { analysisStatus: "processing" }, "not_possible"],
      ["read failed", { analysisStatus: "failed" }, "not_possible"],
      ["no fingerprint", { fingerprint: null }, "not_possible"],
      ["no footage", { availability: { metadata: true, thumbnail: true, footage: false, audio: true, transcript: false } }, "not_possible"],
      ["no measurements on the row", { measurements: undefined }, "not_possible"],
    ];
    for (const [what, over, state] of cases) {
      const v = heard(over);
      expect([what, states(v, []).transcript]).toEqual([what, state]);
      // Whatever the transcript's state, the storytelling is not possible when it is.
      if (state === "not_possible") {
        expect([what, capabilitiesOf(v as never, [hrow("transcript"), hrow("storytelling")], NOW, SAID).storytelling.state]).toEqual([what, "not_possible"]);
        expect([what, heardNeeded(v as never, [], NOW, SAID)]).toEqual([what, []]);
      }
    }
  });

  it("each heard kind stands on its own rows exactly as a look does: current, outdated, in progress, failed, given up", () => {
    const v = heard();
    for (const kind of HEARD_KINDS) {
      const at = (r: ObservationState[]) => capabilitiesOf(v as never, r, NOW, SAID)[kind];
      expect(at([hrow(kind)])).toEqual({ state: "current", version: HEARD_VERSION[kind], at: ago(59) });
      expect(at([hrow(kind, { version: HEARD_VERSION[kind] + 1 })]).state).toBe("missing");
      expect(at([hrow(kind, { version: 0 })])).toEqual({ state: "outdated", version: 0, at: ago(59) });
      expect(at([hrow(kind, { status: "pending", observedAt: null, claimedAt: ago(OBSERVATION_LIMITS.staleClaimMinutes - 1) })]).state).toBe("in_progress");
      expect(at([hrow(kind, { status: "pending", observedAt: null, claimedAt: ago(OBSERVATION_LIMITS.staleClaimMinutes + 1) })]).state).toBe("failed");
      expect(at([hrow(kind, { status: "failed", observedAt: null, claimedAt: ago(5) })]).state).toBe("failed");
      expect(at([hrow(kind, { status: "failed", observedAt: null, attempts: OBSERVATION_LIMITS.maxAttempts, claimedAt: ago(100_000) })]).state).toBe("gave_up");
      // The other heard kind's row, and a look's row, say nothing about this one.
      const other = HEARD_KINDS.find((k) => k !== kind)!;
      expect(at([hrow(other), ...LOOK_KINDS.map((k) => row(k))]).state).toBe("missing");
    }
  });

  it("the storytelling is not possible when the transcript's words are not taken as said: fewer than 10, or speech not judged likely (a song's words)", () => {
    const v = heard();
    const rows = [hrow("transcript")];
    const story = (told?: { words: number; speechLikely: boolean | null | undefined }) => capabilitiesOf(v as never, rows, NOW, told).storytelling.state;
    expect(story()).toBe("missing");
    expect(story({ words: 10, speechLikely: true })).toBe("missing");
    for (const told of [{ words: 9, speechLikely: true }, { words: 0, speechLikely: true }, { words: 500, speechLikely: false }, { words: 500, speechLikely: null }, { words: 500, speechLikely: undefined }]) {
      expect([told, story(told)]).toEqual([told, "not_possible"]);
      expect([told, heardNeeded(v as never, rows, NOW, told)]).toEqual([told, []]);
    }
  });

  it("what is needed: the transcript first; the storytelling only once the transcript is current and its words are taken as said", () => {
    const v = heard();
    const need = (rows: ObservationState[], told?: { words: number; speechLikely: boolean | null }) => heardNeeded(v as never, rows, NOW, told);
    expect(need([])).toEqual(["transcript"]);
    // Asked with what the words rest on before there are any words: still only the transcript.
    expect(need([], SAID)).toEqual(["transcript"]);
    expect(need([hrow("transcript")])).toEqual([]);
    expect(need([hrow("transcript")], SAID)).toEqual(["storytelling"]);
    expect(need([hrow("transcript"), hrow("storytelling")], SAID)).toEqual([]);
    // An outdated transcript is made again first; the reading waits for it.
    expect(need([hrow("transcript", { version: 0 })], SAID)).toEqual(["transcript"]);
    expect(need([hrow("transcript"), hrow("storytelling", { version: 0 })], SAID)).toEqual(["storytelling"]);
    // Being made, failed a short while ago, or given up on: not now. Failed a while ago: again.
    const busy = { status: "pending" as const, observedAt: null, claimedAt: ago(1) };
    const failedNow = { status: "failed" as const, observedAt: null, claimedAt: ago(5) };
    const failedLongAgo = { status: "failed" as const, observedAt: null, claimedAt: ago(OBSERVATION_LIMITS.retryAfterHours * 60 + 1) };
    const spent = { status: "failed" as const, observedAt: null, attempts: OBSERVATION_LIMITS.maxAttempts, claimedAt: ago(100_000) };
    expect([need([hrow("transcript", busy)], SAID), need([hrow("transcript", failedNow)], SAID), need([hrow("transcript", spent)], SAID)]).toEqual([[], [], []]);
    expect(need([hrow("transcript", failedLongAgo)], SAID)).toEqual(["transcript"]);
    expect([need([hrow("transcript"), hrow("storytelling", busy)], SAID), need([hrow("transcript"), hrow("storytelling", failedNow)], SAID), need([hrow("transcript"), hrow("storytelling", spent)], SAID)]).toEqual([[], [], []]);
    expect(need([hrow("transcript"), hrow("storytelling", failedLongAgo)], SAID)).toEqual(["storytelling"]);
  });

  it("the four looks stand and are asked for exactly as before, whatever is heard; nothing heard is ever asked of a look", () => {
    const v = heard();
    const lookRows = [row("typography"), row("color", { version: LOOK_VERSION.color - 1 }), row("composition", { status: "failed", observedAt: null, claimedAt: ago(5) })];
    const looks = (rows: ObservationState[]) => Object.fromEntries(LOOK_KINDS.map((k) => [k, capabilitiesOf(v as never, rows, NOW)[k]]));
    const before = looks(lookRows);
    const neededBefore = looksNeeded(v as never, lookRows, NOW);
    expect(neededBefore).toEqual(["techniques", "color"]);
    const heardStates: Partial<ObservationState>[] = [{}, { status: "pending", observedAt: null, claimedAt: ago(1) }, { status: "failed", observedAt: null, claimedAt: ago(5) }, { version: 0 }];
    for (const h of heardStates) {
      const rows = [...lookRows, hrow("transcript", h), hrow("storytelling", h)];
      expect(looks(rows)).toEqual(before);
      expect(looksNeeded(v as never, rows, NOW)).toEqual(neededBefore);
    }
    // A video with no sound is looked at all the same.
    expect(looksNeeded(heard({ measurements: { hasAudio: false } }) as never, [], NOW)).toEqual([...LOOK_KINDS]);
  });
});
