import { describe, expect, it } from "vitest";
import { addTake, canBuild, chooseTake, chosenClips, cleanTakes, nextToFinish, progressOf, removeTake, skipShot, TAKES_MAX } from "./guidedCreation";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

describe("Guided Creation: shot takes", () => {
  it("keeps only real clip ids, a chosen take that is one of them, and a skip with no footage", () => {
    expect(cleanTakes({ clips: [A, "nope", A, B], chosen: C })).toEqual({ clips: [A, B], chosen: null, skipped: false });
    expect(cleanTakes({ clips: [A, B], chosen: B })).toEqual({ clips: [A, B], chosen: B, skipped: false });
    expect(cleanTakes({ clips: [], skipped: true })).toEqual({ clips: [], chosen: null, skipped: true });
    expect(cleanTakes({ clips: [] })).toBeNull();
    expect(cleanTakes("x")).toBeNull();
  });
  it("adds a take as the chosen one, keeps at most the newest TAKES_MAX, and a repeat moves", () => {
    let t = addTake(null, A);
    t = addTake(t, B);
    expect(t).toEqual({ clips: [A, B], chosen: B, skipped: false });
    expect(addTake(t, A).clips).toEqual([B, A]);
    let many = null as ReturnType<typeof addTake> | null;
    for (let i = 0; i < TAKES_MAX + 3; i++) many = addTake(many, `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`);
    expect(many!.clips.length).toBe(TAKES_MAX);
  });
  it("chooses only among a shot's own takes, and removing the chosen take picks the newest left", () => {
    const t = addTake(addTake(null, A), B);
    expect(chooseTake(t, A).chosen).toBe(A);
    expect(chooseTake(t, C).chosen).toBe(B);
    expect(removeTake(t, B)).toEqual({ clips: [A], chosen: A, skipped: false });
    expect(removeTake(addTake(null, A), A)).toBeNull();
  });
  it("counts a skipped shot as ready and keeps its takes", () => {
    const skipped = skipShot(addTake(null, A));
    expect(skipped.skipped).toBe(true);
    expect(skipped.clips).toEqual([A]);
    expect(progressOf([{ takes: skipped }, { takes: null }])).toEqual({ done: 1, total: 2 });
  });
  it("allows Build My Video only when every shot is ready and something is chosen", () => {
    const shots = [{ takes: addTake(null, A) }, { takes: skipShot(null) }];
    expect(canBuild(shots)).toBe(true);
    expect(chosenClips(shots)).toEqual([A]);
    expect(canBuild([{ takes: addTake(null, A) }, { takes: null }])).toBe(false);
    expect(canBuild([{ takes: skipShot(null) }, { takes: skipShot(null) }])).toBe(false);
  });
  it("opens the next shot that isn't ready, wrapping to the first", () => {
    const shots = [{ takes: addTake(null, A) }, { takes: null }, { takes: addTake(null, B) }];
    expect(nextToFinish(shots, 0)).toBe(1);
    expect(nextToFinish(shots, 1)).toBe(1);
    expect(nextToFinish([{ takes: addTake(null, A) }, { takes: skipShot(null) }], 1)).toBe(1);
  });
});

import { sanitizePlanItems } from "./planItems";
import { cleanTakes as ct } from "./guidedCreation";

describe("Guided Creation: what is saved with the plan", () => {
  it("keeps a shot's takes and the post's footage through a save, and drops what is not a clip id", () => {
    const [item] = sanitizePlanItems([{
      day: "Tuesday", concept: "Two pies", hook: "Double or regular?", format: "Reel", footage: A,
      beats: [
        { label: "Question", from: 0, to: 3, show: "Pie on the counter", takes: { clips: [A, "bad"], chosen: A, skipped: false } },
        { label: "Answer", from: 3, to: 8, show: "Slice lifted", takes: { clips: [] } },
      ],
    }]);
    expect(item.footage).toBe(A);
    expect(item.beats?.[0].takes).toEqual({ clips: [A], chosen: A, skipped: false });
    expect(item.beats?.[1].takes).toBeUndefined();
    expect(ct({ clips: [A], chosen: B })).toEqual({ clips: [A], chosen: null, skipped: false });
  });
});
