// The eight kinds (kinds.cases.ts) with one answer each to the real request, written on 2026-12-18 by a stand-in model
// that saw nothing but the request (kinds.answers.json; first try, not edited). Not a measure of taste: they hold the
// steps after the model to what it asked for. That day two of the eight were right as answered and wrong as cut.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
import { seenIn } from "@/lib/editingCraft/silence";
import { settingsOf } from "../briefParts";
import { directed } from "../director";
import type { ClipForEdl, RawEdl } from "../edl";
import { shaped } from "../server";
import { timeline } from "../timeline";
import { styleForFootage } from "../profiles";
import answers from "./kinds.answers.json";
import { acctOf, clipsOf, KIND_CASES } from "./kinds.cases";

const forEdlOf = (id: string): ClipForEdl[] => clipsOf(KIND_CASES.find((c) => c.id === id)!).map((x) => ({
  id: x.id, position: x.position, durationSec: x.durationSec, words: x.transcript?.words ?? null, silences: null, hasSpeech: Boolean(x.transcript), medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", seen: seenIn(x.card, x.transcript?.words),
}));
const cutOf = (id: string, change: (raw: RawEdl) => RawEdl = (r) => r) => {
  const c = KIND_CASES.find((x) => x.id === id)!, clips = forEdlOf(id);
  const pick = styleForFootage({ typed: c.asked, videoSec: null, niche: c.niche, clips: clips.map((x) => ({ id: x.id, position: x.position, durationSec: x.durationSec, words: x.words, unread: false })) });
  return shaped(change(directed(structuredClone((answers as Record<string, unknown>)[id]) as RawEdl)), clips, acctOf(c), settingsOf({ prompt: c.asked } as never), pick.id, pick, true, c.asked);
};
/** Seconds of a clip's stretch the cut shows, main picture only. */
const shows = (edl: ReturnType<typeof cutOf>, clipId: string, from: number, to: number) => edl.segments.filter((s) => s.clipId === clipId).reduce((n, s) => n + Math.max(0, Math.min(s.out, to) - Math.max(s.in, from)), 0);

beforeEach(() => { vi.stubEnv("STUDIO_CRAFT", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("each kind is cut its own way, and stays as it was asked for", () => {
  it("every one is read as what it is", () => {
    for (const c of KIND_CASES) expect([c.id, c.expect.includes(cutOf(c.id).read!.kind)]).toEqual([c.id, true]);
  });
  it("screen: the whole drag is seen though nobody talks over it, and the loading is not", () => {
    const e = cutOf("demo");
    expect(shows(e, "demo-1", 12, 19)).toBeGreaterThan(6.5);
    expect(shows(e, "demo-1", 24, 30)).toBeGreaterThan(5.5);
    expect(shows(e, "demo-1", 7, 12)).toBeLessThan(0.5);
    // Asked to run straight through the loading, the dead wait is still taken out.
    const through = cutOf("demo", (r) => ({ ...r, segments: [{ clipId: "demo-1", in: 1, out: 30 }] }));
    expect(shows(through, "demo-1", 7, 12)).toBeLessThan(2);
    expect(shows(through, "demo-1", 12, 19)).toBeGreaterThan(6.5);
  });
  it("a day: the arch is built whole, at double speed", () => {
    const e = cutOf("day");
    expect(shows(e, "day-4", 1, 11)).toBeGreaterThan(9.5);
    expect(e.segments.map((s) => s.clipId)).toEqual(["day-1", "day-2", "day-3", "day-4", "day-5"]);
  });
  it("a joke: one take, nothing after the laugh, its stare kept", () => {
    const e = cutOf("skit");
    expect(new Set(e.segments.map((s) => s.clipId))).toEqual(new Set(["skit-1"]));
    expect(shows(e, "skit-1", 7, 11.5)).toBeGreaterThan(4);
  });
  it("before and after: both are named, and the change is the last thing seen", () => {
    const e = cutOf("change");
    expect(e.text.map((t) => t.text)).toEqual(["Before", "After"]);
    expect(e.segments.at(-1)!.clipId).toBe("change-3");
  });
  it("advice and a review: the voice runs on, the picture goes to what is said, and a pause of somebody only talking is still taken out", () => {
    for (const id of ["advice", "review"]) {
      const e = cutOf(id);
      expect([id, new Set(e.segments.map((s) => s.clipId)).size, (e.broll ?? []).length > 0]).toEqual([id, 1, true]);
    }
    const lines = ["your back hurts because the hips stay folded all day long.", "stand up and push them forward for thirty slow seconds tonight."];
    const words = (line: string, at: number) => line.split(" ").map((text, i) => ({ text, startMs: (at + i * 0.31) * 1000, endMs: (at + i * 0.31 + 0.27) * 1000, confidence: 1 }));
    const clips = forEdlOf("advice").slice(0, 1).map((c) => ({ ...c, words: [...words(lines[0], 5), ...words(lines[1], 14)], seen: [{ start: 1, end: 30 }] }));
    const raw = { ...(answers.advice as unknown as RawEdl), segments: [{ clipId: "advice-1", in: 5, out: 18 }], over: [], text: [] } as RawEdl;
    expect(shows(shaped(directed(raw), clips, acctOf(KIND_CASES[0]), null, "talking", null, true, null), "advice-1", 9, 13.5)).toBeLessThan(2);
  });
  it("what somebody says is never cut off at ten seconds, reason given or not", () => {
    const e = cutOf("advice", (r) => ({ ...r, segments: r.segments!.map((s) => ({ ...s, intent: undefined })) }) as RawEdl);
    expect(e.segments.at(-1)!.out).toBeGreaterThan(32);
  });
  it("food and a mood: what was chosen is what is cut, the clip where nothing happens left out", () => {
    expect(cutOf("food").segments.map((s) => s.clipId)).not.toContain("food-5");
    const mood = cutOf("mood"), len = timeline(mood).durationSec;
    expect(len / mood.segments.length).toBeGreaterThan(4);
    expect(mood.text).toEqual([]);
  });
  it("with the switch off, none of this applies", () => {
    vi.stubEnv("STUDIO_CRAFT", "");
    const bare = (r: RawEdl) => { const { read: _r, ...rest } = r as RawEdl & { read?: unknown }; void _r; return rest as RawEdl; };
    expect(shows(cutOf("demo", bare), "demo-1", 12, 19)).toBeLessThan(6);
    expect(shows(cutOf("day", bare), "day-4", 1, 11)).toBeLessThan(6);
  });
});
