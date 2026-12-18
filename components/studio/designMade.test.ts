// The make screen's own design step: the editor's two steps, in the same order, before the video is checked and shown.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./renderBuild", () => ({ prepareRender: vi.fn(async (d: { build: { edl: unknown } }) => ({ edl: d.build.edl, withTracks: {} })) }));
const sample = vi.fn();
vi.mock("./sampleComposition", () => ({ sampleComposition: (...a: unknown[]) => sample(...a) }));
import type { BuildPlayerData, Edl } from "@/lib/studioClips/types";
import { correctionsSaid, designMade, designNotes, designWarnings, uncheckedIn } from "./designMade";

const scene = (id: string, reviewed = false) => ({ id, kind: "line", text: id, atSec: 2, dur: 2, motion: { v: 1, why: id, ...(reviewed ? { reviewed: true } : {}) } });
const cut = (...scenes: object[]) => ({ version: 1, fps: 30, segments: [], text: [], scenes });
const data = { build: { id: "b1", edl: cut() } } as unknown as BuildPlayerData;
const calls: Record<string, unknown>[] = [];
let answers: (object | null)[] = [];
beforeEach(() => {
  calls.length = 0; sample.mockReset(); sample.mockResolvedValue([{ t: 2, why: "x", data: "/9j/" }]);
  vi.stubGlobal("fetch", vi.fn(async (_u: string, o: { body: string }) => { calls.push(JSON.parse(o.body)); const a = answers.shift(); return a ? { ok: true, json: async () => a } : { ok: false, json: async () => ({}) }; }));
});
afterEach(() => vi.unstubAllGlobals());

it("designs, looks at the drawn frames, and hands on the reviewed cut", async () => {
  answers = [{ edl: cut(scene("a"), scene("b")) }, { edl: cut(scene("a", true)) }];
  const r = await designMade(data);
  expect(calls.map((c) => c.step)).toEqual(["design", "review"]);
  expect(r).toMatchObject({ why: null, lost: 0, unchecked: false, made: 2 });
  expect(r.edl.scenes).toHaveLength(1);
  expect(designWarnings(r, 1)).toEqual([]);
  expect(designNotes(r, 1)).toEqual(["1 animation was left out: it didn't work on your footage, or the part it was drawn for was cut."]);
});
it("says so when its own look took every one off, and when it found nothing that needed one", async () => {
  answers = [{ edl: cut(scene("a"), scene("b")) }, { edl: cut() }];
  expect(designWarnings(await designMade(data), 0)).toEqual(["The 2 animations for this video aren't in it: they didn't work on your footage, or the part they were drawn for was cut. This video has none."]);
  answers = [{ done: true, made: 0, moments: [{ at: 1 }] }];
  const r = await designMade(data);
  expect([designWarnings(r, 0), designNotes(r, 0)]).toEqual([[], ["SOCIA looked for a moment that needed an animation and found none in this video."]]);
});
const refuse = (body: object, status = 429) => vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status, json: async () => body } as never);
const drop = (n: number) => { for (let i = 0; i < n; i++) vi.mocked(fetch).mockRejectedValueOnce(new TypeError("network")); };
it("says which it was: nothing worth designing, a failure now, one from before, or never started", async () => {
  answers = [{ done: true }];
  expect(designWarnings(await designMade(data), 0)).toEqual([]);
  answers = [{ done: true, failed: true }];
  expect(designWarnings(await designMade(data), 0)).toEqual(["The animations couldn't be designed, so this video has none."]);
  answers = [{ done: true, failed: "before" }];
  expect(designWarnings(await designMade(data), 0)[0]).toContain("when this video was first made");
  refuse({ error: "You can design 6 an hour." });
  const r = await designMade(data);
  expect([r.why, designWarnings(r, 0)]).toEqual(["refused", ["SOCIA didn't design animations for this video. You can design 6 an hour."]]);
  refuse({ error: "x", failed: true }, 500);
  expect(await designMade(data)).toMatchObject({ why: "failed" });
});
it("asks again when the connection drops, and waits for the design under way", async () => {
  answers = [{ edl: cut(scene("a", true)) }];
  drop(2);
  expect((await designMade(data, { again: [0, 0] })).edl.scenes).toHaveLength(1);
  answers = [{ done: true, failed: "before" }];
  drop(1);
  expect(await designMade(data, { again: [0] })).toMatchObject({ why: "failed" });
});
it("never calls a lost connection a failure: the server may still finish", async () => {
  drop(3);
  const r = await designMade(data, { again: [0, 0] });
  expect(r.why).toBe("dropped");
  expect(designWarnings(r, 0)[0]).toContain("If SOCIA finishes them");
});
it("says so when the connection is lost while they are being checked", async () => {
  answers = [{ edl: cut(scene("a")) }];
  vi.mocked(sample).mockImplementationOnce(async () => { drop(2); return [{ t: 2, why: "x", data: "/9j/" }]; });
  const r = await designMade(data, { again: [0] });
  expect(r.unchecked).toBe(true);
  expect(designWarnings(r, 1)[0]).toContain("before you post");
});
it("says an animation SOCIA took off once, and knows one that landed late was never looked at", () => {
  const on = (...x: object[]) => cut(...x) as unknown as Edl, card = { id: "t", kind: "line", atSec: 1, dur: 1, text: "25%" } as never, fixed = ["removed graphic 1", "turned the music down"];
  expect(correctionsSaid(fixed, on(scene("a")), on())).toEqual(["turned the music down"]);
  expect([correctionsSaid(fixed, on(scene("a"), card), on(scene("a"))), correctionsSaid(fixed, on(scene("a")), on(scene("a")))]).toEqual([fixed, fixed]);
  expect([uncheckedIn(on(scene("a"))), uncheckedIn(on(scene("a", true))), uncheckedIn(on())]).toEqual([true, false, false]);
});
it("counts those already on the cut when the step never answered, or was refused", async () => {
  const on = (lost: number, ...s: ReturnType<typeof scene>[]) => ({ build: { id: "b1", edl: { ...cut(...s), motionRun: { state: "done", at: "x", lost } } } }) as unknown as BuildPlayerData;
  drop(3);
  const r = await designMade(on(2, scene("a", true)), { again: [0, 0] });
  expect([r.why, designNotes(r, 1)]).toEqual(["dropped", ["2 animations were left out: they didn't work on your footage, or the part they were drawn for was cut."]]);
  refuse({ error: "You can design 6 an hour." });
  const no = await designMade(on(0, scene("a")), { again: [] });
  expect([no.why, designNotes(no, 1), designWarnings(no, 1)]).toEqual(["refused", [], ["SOCIA couldn't check every animation up close. Look at them before you post."]]);
});
it("counts the designs that came with a remade cut, and says how many had no place in it", async () => {
  answers = [{ done: true }];
  const edl = { ...cut(scene("a", true)), motionRun: { state: "done", at: "x", lost: 2 } };
  const r = await designMade({ build: { id: "b1", edl } } as unknown as BuildPlayerData);
  expect(designNotes(r, 1)).toEqual(["2 animations were left out: they didn't work on your footage, or the part they were drawn for was cut."]);
});
it("says so beside the video when SOCIA's last check took off what its first look kept, or when nothing from the last version fits", async () => {
  answers = [{ edl: cut(scene("a"), scene("b"), scene("c")) }, { edl: cut(scene("a", true), scene("b", true)) }];
  const r = await designMade(data);
  expect(designWarnings(r, 0)).toEqual(["The 3 animations for this video aren't in it: they didn't work on your footage, or the part they were drawn for was cut. This video has none."]);
  expect(designNotes(r, 0)).toEqual([]);
  expect(designNotes(r, 1)).toEqual(["2 animations were left out: they didn't work on your footage, or the part they were drawn for was cut."]);
  answers = [{ done: true, lost: 2 }];
  const none = await designMade(data);
  expect(designWarnings(none, 0)).toEqual(["The 2 animations for this video aren't in it: they didn't work on your footage, or the part they were drawn for was cut. This video has none."]);
});
it("says so when one was never looked at, whatever stopped it: a failed review, frames that can't be drawn, or an earlier make", async () => {
  const said = async () => designWarnings(await designMade(data, { again: [] }), 1);
  answers = [{ edl: cut(scene("a")) }];
  sample.mockImplementationOnce(async () => { refuse({ error: "x" }, 500); return [{ t: 2, why: "x", data: "/9j/" }]; });
  expect(await said()).toEqual(["SOCIA couldn't check every animation up close. Look at them before you post."]);
  answers = [{ edl: cut(scene("a")) }]; sample.mockRejectedValueOnce(new Error("no canvas"));
  expect(await said()).toHaveLength(1);
  answers = [{ edl: cut(scene("a")) }, { edl: cut(scene("a", true)) }];
  expect(await said()).toEqual([]);
});
it("says when SOCIA stopped waiting for a design still being made", async () => {
  answers = [{ done: true, late: true }];
  expect(designWarnings(await designMade(data), 0)[0]).toContain("still designing");
});
it("keeps the designs when the frames can't be drawn", async () => {
  answers = [{ edl: cut(scene("a")) }];
  sample.mockRejectedValueOnce(new Error("no canvas"));
  expect((await designMade(data)).edl.scenes).toHaveLength(1);
  expect(calls).toHaveLength(1);
});
it("stops when the person stops", async () => {
  const stop = new AbortController(); stop.abort();
  await expect(designMade(data, { signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
});
