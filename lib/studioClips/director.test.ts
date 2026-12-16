// What SOCIA decides for a reason survives the steps after it; what can't work never does; off, nothing changes.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cleanIntent, directed } from "./director";
import { directorOn, directorSchema } from "./directorAsk";
import { revalidateEdl, type ClipForEdl, type RawEdl } from "./edl";
import { applyTheme } from "./themes/apply";
import { themeById } from "./themes";
import { shaped, withDefaultTheme } from "./server";

const WHY = { hold: "the story only lands in one take", join: "we arrive somewhere new here", move: "the price is the point", speed: "the whole job in one look" };
const talk = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / 0.4) }, (_, i) => ({ text: `w${from}x${i}`, startMs: (from + i * 0.4) * 1000, endMs: (from + i * 0.4) * 1000 + 350, timestampMs: null, confidence: 1 }));
const clip = (id: string, position: number, words: unknown = null) => ({ id, position, durationSec: 30, hasSpeech: Boolean(words), words, pauses: [], silences: [], facts: null }) as unknown as ClipForEdl;
const silent = [clip("a", 0), clip("b", 1), clip("c", 2)];
type Seg = RawEdl["segments"][number];
const raw = (segs: Partial<Seg>[], over: object = {}) => ({ targetSec: { min: 5, max: 60 }, text: [], segments: segs.map((s, i) => ({ clipId: "abc"[i], in: 0, out: 4, role: i ? "body" : "opener", note: "", ...s })), ...over }) as unknown as RawEdl;
const make = (r: RawEdl, clips = silent, style: "process" | "talking" = "process") => withDefaultTheme(shaped(directed(r), clips, {} as never, null, style, null, true), clips);

afterEach(() => vi.unstubAllEnvs());

describe("the switch", () => {
  it("is off unless it is set, and can be on for named accounts only", () => {
    expect(directorOn("u1")).toBe(false);
    vi.stubEnv("STUDIO_DIRECTOR", "accounts"); vi.stubEnv("STUDIO_DIRECTOR_ACCOUNTS", "u2, u1");
    expect([directorOn("u1"), directorOn("u3"), directorOn(null)]).toEqual([true, false, false]);
    vi.stubEnv("STUDIO_DIRECTOR", "1"); expect(directorOn()).toBe(true);
  });
  it("every field it adds is asked for, and the schema it starts from stays as it was", () => {
    const base = { properties: { segments: { items: { properties: { in: {} }, required: ["in"] } }, text: { items: { properties: { at: {} }, required: ["at"] } } } };
    const was = JSON.stringify(base), p = directorSchema(base).properties;
    expect([p.segments.items.required, p.text.items.required]).toEqual([["in", "move", "intent"], ["at", "said"]]);
    expect(JSON.stringify(base)).toBe(was);
  });
});

describe("a reason", () => {
  it("is words about the video, bounded; an empty or a bare one protects nothing", () => {
    expect(cleanIntent({ hold: "", join: "yes", move: "because", speed: 4 })).toBeUndefined();
    expect(cleanIntent({ join: ` ${WHY.join}\n`, other: "not a field here" })).toEqual({ join: WHY.join });
    expect(cleanIntent({ hold: "very long reason ".repeat(40) })!.hold!.length).toBeLessThanOrEqual(160);
  });
  it("stays through a save", () => {
    const e = make(raw([{}, { transition: "whip", intent: { join: WHY.join } }, {}]));
    expect(revalidateEdl(e, silent).edl.segments[1]).toMatchObject({ transition: "whip", intent: { join: WHY.join } });
  });
});

describe("a choice with a reason", () => {
  const spoken = [clip("a", 0, talk(0, 18)), clip("b", 1, talk(0, 5)), clip("c", 2, talk(0, 5))];
  const longTake = (intent?: object) => make(raw([{ out: 18, intent }, {}, {}]), spoken, "talking").segments.filter((s) => s.clipId === "a").reduce((n, s) => n + s.out - s.in, 0);
  it("holds a spoken shot past ten seconds; without one it stops there", () => {
    expect(longTake()).toBeLessThan(11);
    expect(longTake({ hold: WHY.hold })).toBeGreaterThan(17);
  });
  it("keeps its join through the pacing, the joins and the theme, a blend or a hard cut; without one the usual join is set", () => {
    const joins = (intent?: object) => make(raw([{}, { transition: "whip", intent }, { transition: "cut", intent }])).segments.map((s) => s.transition);
    expect(joins({ join: WHY.join })).toEqual([undefined, "whip", undefined]);
    expect(joins()).not.toContain("whip");
  });
  it("keeps its camera move and its speed through the theme", () => {
    const e = make(raw([{}, { move: "push_in", speed: 1.8, purpose: "development", intent: { move: WHY.move, speed: WHY.speed } }, { move: "pull_out" }]));
    expect(e.segments[1].motion).toMatchObject({ zoom: { from: 1, to: 1.12 }, speed: { rate: 1.8 } });
    expect(e.segments[2].motion?.zoom).toBeUndefined();
  });
  it("keeps a frame still where stillness is the point, on a theme that moves every shot", () => {
    const e = shaped(directed(raw([{}, { move: "none", intent: { move: "stillness is the point here" } }, {}])), silent, {} as never, null, "process", null, true);
    const id = ["kinetic", "bold", "energy", "cinematic", "documentary", "vlog", "sports", "hype", "luxury"].find((t) => themeById(t)?.motion.zoom.kind !== "none" && themeById(t));
    const moving = { ...themeById(id ?? e.theme?.id ?? "clean")!, motion: { ...themeById("clean")!.motion, zoom: { kind: "in", from: 1, to: 1.1, ease: "inOut" } } } as never;
    const moves = (keepIntent: boolean) => applyTheme(e, moving, { keepIntent }).segments.map((s) => Boolean(s.motion?.zoom));
    expect(moves(true)).toEqual([true, false, true]);
    // The person picking a theme themselves sets every shot.
    expect(moves(false)).toEqual([true, true, true]);
  });
  it("is said in the cut's notes", () => {
    const e = make(raw([{}, { transition: "whip", intent: { join: WHY.join } }, {}]));
    expect(e.notes.join(" ")).toContain(`SOCIA chose these on purpose: ${WHY.join}.`);
  });
});

describe("one talking take in parts", () => {
  const gap = [...talk(0, 8), ...talk(10, 13), ...talk(14.5, 20), ...talk(20, 28)];
  const parts = (move?: object) => make(raw([{ out: 10 }, { clipId: "a", in: 10, out: 20, ...move }, { clipId: "a", in: 20, out: 28 }]), [clip("a", 0, gap)], "talking").segments;
  it("a move on the middle part stays there, and runs on across its pieces once the pauses are out", () => {
    const moved = parts({ move: "push_in", intent: { move: WHY.move } }).filter((s) => s.motion?.zoom);
    expect(moved.length).toBeGreaterThan(1);
    expect([moved[0].motion!.zoom!.from, moved.at(-1)!.motion!.zoom!.to]).toEqual([1, 1.12]);
    for (let i = 1; i < moved.length; i++) expect(moved[i].motion!.zoom!.from).toBe(moved[i - 1].motion!.zoom!.to);
    expect(Math.min(...moved.map((s) => s.in))).toBeGreaterThanOrEqual(9.9);
    expect(Math.max(...moved.map((s) => s.out))).toBeLessThanOrEqual(20.1);
  });
  it("nothing skipped and nothing said twice where the parts meet", () => {
    const s = parts({ move: "push_in", intent: { move: WHY.move } });
    for (let i = 1; i < s.length; i++) expect(s[i].in).toBeGreaterThanOrEqual(s[i - 1].out - 0.01);
  });
});

describe("what no reason changes", () => {
  it("two voices never play at once", () => {
    const clips = [clip("a", 0, talk(0, 8)), clip("b", 1, talk(0, 8)), clip("c", 2, talk(0, 8))];
    const e = make(raw([{ out: 6 }, { out: 6, transition: "whip", intent: { join: WHY.join } }, { out: 6, transition: "flash", intent: { join: WHY.join } }]), clips, "talking");
    const first = (id: string) => e.segments.find((s) => s.clipId === id)!;
    expect(first("b").transition).toBeUndefined();
    expect(first("c").transition).toBe("flash");
  });
  it("the length asked for holds", () => {
    const e = make(raw([{ out: 28, intent: { hold: WHY.hold } }, { out: 28, intent: { hold: WHY.hold } }, {}], { targetSec: { min: 10, max: 20 } }));
    expect(e.segments.reduce((n, s) => n + s.out - s.in, 0)).toBeLessThanOrEqual(21);
  });
});

it("a line comes on with the words it names", () => {
  const clips = [clip("a", 0, talk(0, 20))];
  const r = raw([{ out: 20, intent: { hold: WHY.hold } }], { text: [{ at: 3, end: 5, text: "The price", role: "mid", said: "w0x30 w0x31 w0x32 w0x33" }] });
  expect(make(r, clips, "talking").text[0].at).toBeCloseTo(12, 0);
});
