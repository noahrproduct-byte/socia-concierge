// What SOCIA decides for a reason survives the steps after it; what can't work never does; off, nothing changes.
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cleanIntent, directed } from "./director";
import { directorOn, directorSchema } from "./directorAsk";
import { revalidateEdl, type ClipForEdl, type RawEdl } from "./edl";
import { checkCut } from "./cutCheck";
import { applyOps } from "./instruct";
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
    // A move with no reason is not kept: the shot gets the Clean theme's own slow push-in (2026-12-23), not the pull-out.
    expect(e.segments[2].motion?.zoom).toMatchObject({ from: 1, to: 1.035 });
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

describe("what the review of cd1a6043 found", () => {
  const total = (e: { segments: { in: number; out: number; motion?: { speed?: { rate: number } } }[] }) => e.segments.reduce((n, s) => n + (s.out - s.in) / (s.motion?.speed?.rate ?? 1), 0);
  const purpose = (e: { notes: string[] }) => e.notes.find((n) => n.startsWith("SOCIA chose these on purpose")) ?? "";
  it("a held shot that is also sped up stays inside the length asked for", () => {
    const e = make(raw([{}, { out: 24, speed: 2, purpose: "development", intent: { hold: WHY.hold } }, {}], { targetSec: { min: 10, max: 20 } }));
    expect(total(e)).toBeLessThanOrEqual(21);
  });
  it("a save says no word twice where two parts of a take meet", () => {
    const words = Array.from({ length: 60 }, (_, i) => ({ text: `w${i}`, startMs: i * 333 + 167, endMs: i * 333 + 383, timestampMs: null, confidence: 1 }));
    for (let at = 5; at < 7; at += 0.01) {
      const clips = [clip("a", 0, words)], e = make(raw([{ out: at }, { clipId: "a", in: at, out: 12, move: "push_in", intent: { move: WHY.move } }]), clips, "talking");
      const s = revalidateEdl(e, clips).edl.segments;
      for (let i = 1; i < s.length; i++) expect(s[i].in, `parts meet at ${at.toFixed(2)}`).toBeGreaterThanOrEqual(s[i - 1].out);
    }
  });
  it("the note says only what is in the cut", () => {
    const spoken = [clip("a", 0, talk(0, 8)), clip("b", 1, talk(0, 8)), clip("c", 2)];
    expect(purpose(make(raw([{ out: 6 }, { out: 6, transition: "whip", intent: { join: WHY.join } }, {}]), spoken, "talking"))).toBe("");
    expect(purpose(make(raw([{ out: 6, speed: 1.8, intent: { speed: WHY.speed } }, {}, {}]), spoken, "talking"))).toBe("");
    expect(purpose(make(raw([{ out: 2, intent: { hold: WHY.hold, join: WHY.join } }, {}, {}])))).toBe("");
    // A silence claimed where someone talks throughout.
    expect(purpose(make(raw([{ out: 6, intent: { pause: "the quiet before she answers" } }, {}, {}]), spoken, "talking"))).toBe("");
  });
  it("a silence kept for a reason stays, at the end of a shot and inside speech; a held shot loses its pauses", () => {
    const door = { ...clip("a", 0), silences: [{ start: 3, end: 30 }] } as ClipForEdl;
    expect(make(raw([{ out: 12, intent: { hold: "the quiet after the door is the point", pause: "the quiet after the door is the point" } }, {}, {}]), [door, silent[1], silent[2]]).segments[0].out).toBe(12);
    const asks = [clip("a", 0, [...talk(0, 8), ...talk(13, 18)]), silent[1], silent[2]];
    const pieces = (pause: string) => make(raw([{ out: 18, intent: { hold: WHY.hold, pause } }, {}, {}]), asks, "talking").segments.filter((s) => s.clipId === "a").length;
    expect([pieces("the silence before she answers is the story"), pieces("") > 1]).toEqual([1, true]);
  });
  it("the usual length of a kind of video doesn't trim a held shot nobody asked to be shorter", () => {
    const r = raw([{}, { out: 16, intent: { hold: "the cheese pull only works in one go" } }, {}], { genre: "food_reel", targetSec: { min: 15, max: 30 } });
    const e = shaped(directed(r), silent, {} as never, null, "process", null, false);
    expect(e.segments[1].out - e.segments[1].in).toBeCloseTo(16, 1);
  });
  it("parts of one take with their own moves are not joined back into one, and the check doesn't call it a fault", () => {
    const one = [{ ...clip("a", 0), shotType: "moving" } as unknown as ClipForEdl];
    const e = make(raw([{ out: 3 }, { clipId: "a", in: 4.2, out: 8, move: "push_in", intent: { move: WHY.move } }]), one);
    expect(e.segments.at(-1)!.motion?.zoom).toBeTruthy();
    const met = make(raw([{ out: 4 }, { clipId: "a", in: 4, out: 8, move: "push_in", intent: { move: WHY.move } }]), one);
    expect(met.segments).toHaveLength(2);
    expect(checkCut(met, one).findings.filter((f) => f.id === "stutter")).toEqual([]);
    const skip = make(raw([{ out: 4 }, { clipId: "a", in: 4.5, out: 8, intent: { join: "the jump shows the hour passing" } }]), one);
    expect(skip.segments.map((s) => [s.in, s.out])).toEqual([[0, 4], [4.5, 8]]);
  });
  it("a payoff sped up for a reason is sped up; one with none isn't", () => {
    const rate = (speed: string) => make(raw([{}, {}, { speed: 1.8, purpose: "payoff", intent: { speed } }])).segments[2].motion?.speed?.rate;
    expect([rate(WHY.speed), rate("")]).toEqual([1.8, undefined]);
  });
  it("made again with a theme the person picked, the theme sets every shot and the note goes", () => {
    const e = make(raw([{}, { transition: "whip", intent: { join: WHY.join } }, { move: "none", intent: { move: "stillness is the point" } }]));
    const again = withDefaultTheme(e, silent, null, "clean-minimal"), picked = applyTheme(e, themeById("clean-minimal")!);
    expect(again.segments).toEqual(picked.segments);
    expect(purpose(again)).toBe("");
  });
});

describe("what the review of 93ca68df found", () => {
  const sec = (e: { segments: { in: number; out: number; motion?: { speed?: { rate: number } } }[] }) => e.segments.reduce((n, s) => n + (s.out - s.in) / (s.motion?.speed?.rate ?? 1), 0);
  const purpose = (e: { notes: string[] }) => e.notes.find((n) => n.startsWith("SOCIA chose these on purpose")) ?? "";
  it("a held shot a little too long for the target is trimmed to fit, not cut to the usual length", () => {
    const e = make(raw([{}, { out: 16, intent: { hold: WHY.hold } }, {}], { targetSec: { min: 12, max: 20 } }));
    expect(sec(e)).toBeGreaterThan(17); expect(sec(e)).toBeLessThanOrEqual(21);
    expect(purpose(e)).not.toBe("");
  });
  it("made again with a picked theme that plays it at full speed, it is fitted to the length again", () => {
    const r = raw([{}, { out: 24, speed: 2, purpose: "development", intent: { hold: WHY.hold, speed: WHY.speed } }, {}], { targetSec: { min: 10, max: 20 } });
    expect(sec(withDefaultTheme(make(r), silent, null, "clean-minimal"))).toBeLessThanOrEqual(21);
  });
  it("words with no gap between them are not said twice, however often it is saved", () => {
    const words = Array.from({ length: 60 }, (_, i) => ({ text: `w${i}`, startMs: i * 317 + 103, endMs: (i + 1) * 317 + 103, timestampMs: null, confidence: 1 }));
    const clips = [clip("a", 0, words)];
    for (let at = 5; at < 7; at += 0.01) {
      let e = make(raw([{ out: at }, { clipId: "a", in: at, out: 12, move: "push_in", intent: { move: WHY.move } }]), clips, "talking");
      const first = e.segments.map((s) => [s.in, s.out]);
      expect(first.length).toBe(2);
      for (let n = 0; n < 3; n++) e = revalidateEdl(e, clips).edl;
      expect(e.segments[1].in, `at ${at.toFixed(2)}`).toBe(first[0][1]);
      expect(e.segments[0].out).toBe(first[0][1]);
    }
  });
  it("a choice changed afterwards loses its reason; the others keep theirs", () => {
    const e = make(raw([{}, { transition: "whip", intent: { join: WHY.join } }, { move: "push_in", intent: { move: WHY.move } }]));
    const ic = silent.map((c) => ({ id: c.id, position: c.position, durationSec: c.durationSec, words: c.words }));
    const cut = applyOps(e, [{ op: "transition", index: 2, kind: "cut" }], ic).edl;
    expect([purpose(cut).includes(WHY.join), purpose(cut).includes(WHY.move)]).toEqual([false, true]);
    const gone = applyOps(e, [{ op: "remove_cut", index: 3 }], ic).edl;
    expect([purpose(gone).includes(WHY.join), purpose(gone).includes(WHY.move)]).toEqual([true, false]);
  });
  it("a speed that is refused leaves the take whole, with no fault to report", () => {
    const one = [clip("a", 0, talk(0, 10))];
    const e = make(raw([{ out: 4 }, { clipId: "a", in: 4, out: 9, speed: 1.8, intent: { speed: WHY.speed } }]), one, "talking");
    expect(checkCut(e, one).findings.filter((f) => f.id === "stutter")).toEqual([]);
  });
});

it("random cuts with mixed reasons never break what always holds", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const bad: string[] = [];
  for (let n = 0; n < 1500; n++) {
    const clips = ["a", "b", "c"].map((id, i) => {
      if (rnd() < 0.5) return clip(id, i);
      const words = []; let t = rnd() * 600;
      while (t < 29000) { const len = 120 + rnd() * 400; words.push({ text: `${id}${words.length}`, startMs: Math.round(t), endMs: Math.round(t + len), timestampMs: null, confidence: 1 }); t += len + (rnd() < 0.1 ? 900 + rnd() * 2500 : rnd() * 120); }
      return clip(id, i, words);
    });
    const max = 12 + Math.floor(rnd() * 40);
    const segs = Array.from({ length: 2 + Math.floor(rnd() * 4) }, () => {
      const at = rnd() * 22, why = () => (rnd() < 0.3 ? "a reason about this video" : "");
      return { clipId: pick(["a", "b", "c"]), in: at, out: Math.min(30, at + 1 + rnd() * 16), transition: pick(["cut", "fade", "whip", "flash"]), move: pick(["none", "push_in", "pull_out"]), speed: pick([1, 1, 1.8]), purpose: pick(["hook", "development", "payoff"]), intent: { hold: why(), pause: why(), join: why(), move: why(), speed: why() } };
    });
    const e = make(raw(segs, { targetSec: { min: 5, max } }), clips, pick(["process", "talking"]));
    const plain = make(raw(segs.map((s) => ({ ...s, intent: {}, move: "none" })), { targetSec: { min: 5, max } }), clips, "process");
    const sec = (x: typeof e) => x.segments.reduce((a, s) => a + (s.out - s.in) / (s.motion?.speed?.rate ?? 1), 0);
    // 3 s: the check's own repair plays a skipped second or two through (cutCheck.ts), in cuts with no reasons too.
    if (sec(e) > Math.max(max + 3, sec(plain) + 0.5)) bad.push(`${n}: ${sec(e).toFixed(1)} s of ${max}, ${sec(plain).toFixed(1)} without reasons`);
    e.segments.forEach((s, i) => {
      if (s.in < 0 || s.out > 30 || s.out - s.in < 0.3) bad.push(`${n}: shot ${i} ${s.in}-${s.out}`);
      if (s.intent?.speed && !s.motion?.speed) bad.push(`${n}: says it is sped up`);
      if (s.intent?.join && !i) bad.push(`${n}: a join into the first shot`);
    });
    const voices = checkCut(e, clips).findings.filter((f) => f.id === "voice"); if (voices.length) bad.push(`${n}: ${voices[0].detail}`);
    const saved = revalidateEdl(e, clips).edl.segments;
    for (let i = 1; i < saved.length; i++) {
      const p = saved[i - 1], s = saved[i];
      if (s.intent && p.clipId === s.clipId && s.in > p.in && Math.abs(e.segments[i].in - e.segments[i - 1].out) < 0.03 && s.in < p.out) bad.push(`${n}: said twice ${s.in} < ${p.out}`);
    }
  }
  expect(bad).toEqual([]);
}, 120_000);
