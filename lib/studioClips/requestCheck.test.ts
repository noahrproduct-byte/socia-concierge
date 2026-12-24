import { describe, expect, it, vi } from "vitest";
import { checkMessage, checkNotes, fixInstruction, parseCheck, FIX_CHARS, type CheckItem } from "./requestCheck";
import { keepable } from "./lessons";
import { validateEdl } from "./edl";

// Noah, 2026-12-11: "SOCIA should automatically know how to do this. I shouldn't have to fix every small detail."
// The pasta and pizza cut went out with the numbers grouped by dish and no ask to comment; the check that existed
// watched only the footage. Now the finished cut is checked against each thing asked, and what is missing is done.

vi.mock("./lessons", async (orig) => ({ ...(await orig<typeof import("./lessons")>()), lessonsFor: vi.fn(async () => ["just the number, no card"]) }));
vi.mock("./requestCheck", async (orig) => ({
  ...(await orig<typeof import("./requestCheck")>()),
  checkCut: vi.fn(async (): Promise<CheckItem[]> => [
    { ask: "hook: which one is your favorite", met: true, fix: "", why: "", from: "request" },
    { ask: "an animation number for each clip", met: false, fix: "put a number on each clip, 1 to 6, in order", why: "", from: "request" },
    { ask: "show the menu board", met: false, fix: "", why: "no clip shows a menu board", from: "request" },
    { ask: "just the number, no card", met: false, fix: "show the numbers on their own, no card", why: "", from: "lesson" },
  ]),
}));
vi.mock("./instructModel", () => ({ opsFor: vi.fn(async () => ({ ops: [{ op: "graphics", ask: "a number on each clip, 1 to 6, in order" }], reply: "", rejected: 0 })) }));

const clips = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, durationSec: 6, position: i, words: null }));
const cut = validateEdl({ segments: clips.map((c) => ({ clipId: c.id, in: 0, out: 3 })) } as never, clips as never).edl;

describe("the request check", () => {
  it("bounds what the model says and builds one instruction from the fixes", () => {
    const items = parseCheck({ items: [{ ask: "a", met: true, fix: "ignored" }, { ask: "b", met: false, fix: "do b." }, { met: false }, { ask: "c", met: "no" }] });
    expect(items).toEqual([{ ask: "a", met: true, fix: "", why: "", from: "request" }, { ask: "b", met: false, fix: "do b.", why: "", from: "request" }]);
    expect(fixInstruction(items)).toBe("do b");
    expect(checkMessage("make it", ["no card"], "Length 18s")).toContain('- "no card"');
  });

  it("on the pasta cut: the missing numbers are made, what can't be done is said with why, the earlier correction is named", async () => {
    const { requestChecked } = await import("./requestCheckRun");
    const got = await requestChecked({ ownerId: "u", wsId: null, edl: cut, clips: clips as never, asked: "an animation number for each clip so they can comment" });
    expect(got.changed).toBe(true);
    expect(got.edl.scenes?.map((g) => g.text)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(got.notes[0]).toMatch(/3 things you asked for\) and found 2 not done/);
    expect(got.notes.join(" ")).toMatch(/Changed before showing you: numbered every clip/);
    expect(got.notes.join(" ")).toMatch(/Not done: show the menu board \(no clip shows a menu board\)/);
    // Named as checked, never as followed: nothing shows which change served it.
    expect(got.notes.join(" ")).toMatch(/Also checked against what you told SOCIA on earlier videos: “just the number, no card”\.$/m);
    expect(got.notes.join(" ")).not.toMatch(/Used what you told/);
  });

  it("off with the switch, and claims nothing", async () => {
    process.env.STUDIO_REQUEST_CHECK = "0";
    const { requestChecked } = await import("./requestCheckRun");
    expect(await requestChecked({ ownerId: "u", wsId: null, edl: cut, clips: clips as never, asked: "x" })).toEqual({ edl: cut, changed: false, items: [], notes: [] });
    delete process.env.STUDIO_REQUEST_CHECK;
  });

  it("a fix that changed nothing is named as not done", () => {
    const notes = checkNotes([{ ask: "end on the logo", met: false, fix: "add the logo at the end", why: "", from: "request" }], { done: [], skipped: [] });
    expect(notes.join(" ")).toMatch(/Not done: end on the logo \(SOCIA couldn't make that change here/);
  });

  it("model text in the notes carries no em dashes", () => {
    expect(parseCheck({ items: [{ ask: "hook \u2014 bold", met: true }] })[0].ask).toBe("hook, bold");
  });

  it("notes when everything was already done", () => {
    expect(checkNotes([{ ask: "a", met: true, fix: "", why: "", from: "request" }], null)).toEqual(["SOCIA checked the cut against your request: all 1 thing you asked for is in it."]);
  });
});

describe("what is kept as a correction for the brand's next videos", () => {
  it("changes in words, not thanks, questions, undo or a change to one numbered shot", () => {
    expect(keepable("don't make it counter just the number itself")).toBe(true);
    expect(keepable("always put the logo at the end")).toBe(true);
    for (const x of ["thanks", "undo that", "can you make it faster?", "remove cut 3", "ok"]) expect(keepable(x), x).toBe(false);
  });
});

describe("fixInstruction with many fixes", () => {
  it("keeps whole fixes and never cuts one in the middle", () => {
    const fix = (n: number) => `add the line "Line number ${n} of the script, word for word as it was written" over shot ${n}`;
    const items: CheckItem[] = Array.from({ length: 14 }, (_, i) => ({ ask: `line ${i + 1}`, met: false, fix: fix(i + 1), why: "", from: "plan" as const }));
    const out = fixInstruction(items);
    expect(out.length).toBeLessThanOrEqual(FIX_CHARS);
    const parts = out.split("; ");
    expect(parts.length).toBeGreaterThan(8);
    parts.forEach((p, i) => expect(p).toBe(fix(i + 1)));
  });
});
