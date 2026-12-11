// The model's cut shaped with the brand's confirmed length (lib/studioClips/server.ts shaped, its `aim`;
// lib/editingKnowledge/lengthAim.ts): the cut's target is the range, a longer cut is trimmed to its top from the end
// (never the opening shot), the usual length for the kind of video neither trims it further nor stretches it, and the
// validator's "under the recommended" line is not on it. With no aim the cut is the one made before. Pure; no model call.
import { describe, expect, it } from "vitest";
import { shaped } from "./server";
import { edlDurationSec, type ClipForEdl, type RawEdl } from "./edl";
import { HOUSE_PACING } from "./houseStyle";
import type { AccountContext } from "./analysis";
import type { LengthAim } from "@/lib/editingKnowledge/lengthAim";

/** Silent clips of 8 s: no word to snap to, so every length here is the shaping's own. */
const clip = (id: string, position: number): ClipForEdl => ({ id, position, durationSec: 8, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false });
const clips = Array.from({ length: 12 }, (_, i) => clip(`c${i}`, i));
const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };
/** The model's cut: `n` shots of 4.5 s (under the pacing pass's limit for a silent shot), each from its own clip. */
const raw = (n: number, genre?: string): RawEdl => ({ targetSec: { min: 15, max: 60 }, ...(genre ? { genre } : {}), segments: clips.slice(0, n).map((c) => ({ clipId: c.id, in: 0, out: 4.5 })), text: [], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] });
const prov = { library: "preferences", source: "TEST customer instruction", evidence: "confirmed_preference", confidence: "confirmed" } as LengthAim["provenance"];
const aim = (min: number, max: number): LengthAim => ({ min, max, provenance: prov });
const make = (r: RawEdl, a: LengthAim | null = null) => shaped(r, clips, acct, null, "process", null, false, null, a);
const UNDER = /under the recommended/;

describe("shaped with the brand's confirmed length", () => {
  it("a model cut longer than the range: the target is the range, the cut is trimmed to its top, and the opening shot is never shortened", () => {
    const before = make(raw(12));
    const held = make(raw(12), aim(20, 30));
    expect(edlDurationSec(before)).toBeGreaterThan(30);
    expect(held.targetSec).toEqual({ min: 20, max: 30 });
    expect(edlDurationSec(held)).toBeLessThanOrEqual(30);
    expect(edlDurationSec(held)).toBeGreaterThan(28);
    expect([held.segments[0].clipId, held.segments[0].in, held.segments[0].out]).toEqual(["c0", 0, 4.5]);
    // A range far shorter than the cut: every shot but the opening one gives up time, the opening one keeps all of it.
    const tight = make(raw(12), aim(5, 10));
    expect([tight.segments[0].in, tight.segments[0].out]).toEqual([0, 4.5]);
    expect(tight.segments.slice(1).every((s) => s.out - s.in < 4.5)).toBe(true);
  });

  it("the usual length for the kind of video does not trim it further when it is shorter than the range, and does not stretch it when it is longer", () => {
    // A food reel usually runs 7 to 14 s: without a range a long cut is trimmed to that; held to 20 to 30 s it is not.
    expect(HOUSE_PACING.food_reel.lengthSec[1]).toBeLessThan(20);
    const food = make(raw(12, "food_reel"));
    expect(edlDurationSec(food)).toBeLessThan(16);
    const foodHeld = make(raw(12, "food_reel"), aim(20, 30));
    expect(foodHeld.targetSec).toEqual({ min: 20, max: 30 });
    expect(edlDurationSec(foodHeld)).toBeGreaterThan(28);
    expect(foodHeld.segments).toEqual(make(raw(12), aim(20, 30)).segments);
    // A talking head usually runs 40 to 45 s: a short cut held to 20 to 30 s is not stretched toward it, nor trimmed.
    expect(HOUSE_PACING.talking_head_reel.lengthSec[0]).toBeGreaterThan(30);
    const talk = make(raw(3, "talking_head_reel"), aim(20, 30));
    expect(talk.targetSec).toEqual({ min: 20, max: 30 });
    expect(talk.segments).toEqual(make(raw(3), aim(20, 30)).segments);
    expect(edlDurationSec(talk)).toBeLessThan(20);
  });

  it("the validator's line about a cut under the recommended length is not on a cut held to the customer's range", () => {
    // Three shots, 13.5 s, under the model's own 15 s: the line is there without a range, and not with one.
    expect(make(raw(3)).notes.some((n) => UNDER.test(n))).toBe(true);
    expect(make(raw(3), aim(20, 30)).notes.some((n) => UNDER.test(n))).toBe(false);
  });

  it("with no aim, the cut is exactly the one made without the argument, for every kind of video and both ways a cut is made", () => {
    for (const genre of [undefined, "food_reel", "talking_head_reel", "one_take_skit", "saas_demo"]) {
      for (const n of [3, 12]) {
        for (const briefed of [false, true]) {
          const plain = shaped(raw(n, genre), clips, acct, null, "process", null, briefed, null);
          expect(shaped(raw(n, genre), clips, acct, null, "process", null, briefed, null, null), `${genre} ${n} ${briefed}`).toEqual(plain);
        }
      }
    }
    // And the target is the model's own, not a range.
    expect(make(raw(12)).targetSec).toEqual({ min: 15, max: 60 });
  });
});
