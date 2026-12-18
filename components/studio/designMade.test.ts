// The make screen's own design step: the editor's two steps, in the same order, before the video is checked and shown.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./renderBuild", () => ({ prepareRender: vi.fn(async (d: { build: { edl: unknown } }) => ({ edl: d.build.edl, withTracks: {} })) }));
const sample = vi.fn();
vi.mock("./sampleComposition", () => ({ sampleComposition: (...a: unknown[]) => sample(...a) }));
import type { BuildPlayerData } from "@/lib/studioClips/types";
import { designMade } from "./designMade";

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
  expect(r).toMatchObject({ designed: 1, failed: false, lost: 0 });
});
it("tells nothing to design from a design that failed, and never loses the video", async () => {
  answers = [{ done: true }];
  expect(await designMade(data)).toMatchObject({ designed: 0, failed: false });
  // Refused, or tried (here or in another tab) with nothing to show for it.
  answers = [null];
  expect(await designMade(data)).toEqual({ edl: data.build.edl, designed: 0, failed: true, lost: 0 });
  answers = [{ done: true, failed: true }];
  expect(await designMade(data)).toMatchObject({ designed: 0, failed: true });
});
it("asks again when the connection drops, so the video has the animations the stored cut has", async () => {
  answers = [{ edl: cut(scene("a", true)) }];
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError("network"));
  expect(await designMade(data)).toMatchObject({ designed: 1, failed: false });
  expect(calls.map((c) => c.step)).toEqual(["design"]);
});
it("counts the designs that came with a remade cut, and says how many had no place in it", async () => {
  answers = [{ done: true }];
  const edl = { ...cut(scene("a", true)), motionRun: { state: "done", at: "x", lost: 2 } };
  expect(await designMade({ build: { id: "b1", edl } } as unknown as BuildPlayerData)).toMatchObject({ designed: 1, failed: false, lost: 2 });
});
it("keeps the designs when the frames or the review fail", async () => {
  answers = [{ edl: cut(scene("a")) }];
  sample.mockRejectedValueOnce(new Error("no canvas"));
  expect(await designMade(data)).toMatchObject({ designed: 1 });
  expect(calls).toHaveLength(1);
  answers = [{ edl: cut(scene("a")) }, null];
  expect(await designMade(data)).toMatchObject({ designed: 1 });
});
it("stops when the person stops", async () => {
  const stop = new AbortController(); stop.abort();
  await expect(designMade(data, { signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
});
