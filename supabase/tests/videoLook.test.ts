// One look at one video's on-screen text (lib/videoObservations/look.ts) on the real migrations (PGlite), with the
// real store. The frames and the model's answers are made up ("TEST"): nothing is fetched and nothing is paid for.
//
// Noah, 2026-12-05: "Use synthetic fixtures and mocked model responses where appropriate. Estimate the cost of
// model-based analysis before paid execution."

import { beforeAll, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed } from "./seed";
import { claudeMicros } from "@/lib/aiSpend";
import { igKey } from "@/lib/videoObservations/keys";
import { LOOK, LOOK_NOTES, LOOK_VERSION, lookAtTypography, lookAtVideo, lookBudget, lookPrompt, type LookDeps, type TakenFrame } from "@/lib/videoObservations/look";
import { OBSERVATION_KINDS, OBSERVATION_LIMITS, type ObservationKind } from "@/lib/videoObservations/keys";
import { VISUAL_NOTES } from "@/lib/videoObservations/visual";
import { estimateLook, estimateStudy } from "@/lib/videoObservations/cost";
import { OBSERVATION_GONE, claimObservation, readObservation } from "@/lib/videoObservations/store";
import { TYPOGRAPHY_NOTES, typographyPrompt } from "@/lib/videoObservations/typography";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-05T12:00:00.000Z");
const VIDEO = { durationSec: 10, cutTimes: [2.5, 6] };
const MODEL = "claude-sonnet-5-5";
const still = (atSec: number): TakenFrame => ({ atSec, media_type: "image/jpeg", data: "VEVTVA==" });
const caption = { role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "thick", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell", highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "high" };
const USAGE = { input_tokens: 7000, output_tokens: 400 };
const deps = (over: Partial<LookDeps> = {}) => {
  const frames = vi.fn(async (times: number[]) => times.map(still));
  const ask = vi.fn(async (_prompt: string, _frames: TakenFrame[]) => ({ answer: { hasText: true, elements: [caption], hierarchy: ["caption"] } as unknown, model: MODEL, usage: USAGE }));
  return { d: { svc, frames, ask, model: MODEL, now: () => T0, ...over } as LookDeps, frames, ask };
};
const look = (d: LookDeps, key: string, over: object = {}) => lookAtTypography(d, { key, measurements: VIDEO, textChanges: [], maxUsd: 0.2, ...over });

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("a video is looked at once", () => {
  const key = igKey("TESTlook0001")!;
  it("the frames come from the video's own measurements, the model is asked once, and what was seen is kept with the frames it rests on and what it really cost", async () => {
    const { d, frames, ask } = deps();
    const r = await look(d, key);
    expect(r.status).toBe("seen");
    if (r.status !== "seen") return;
    expect(frames.mock.calls).toEqual([[[0.2, 2, 2.8, 6.3, 9.8]]]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0]).toContain("You are shown 5 still frames from one short video, in order (frame 0: 0.2 s; frame 1: 2.0 s; frame 2: 2.8 s; frame 3: 6.3 s; frame 4: 9.8 s).");
    expect(r.typography.elements.map((e) => [e.role, e.frames, e.seen])).toEqual([["caption", [1, 2], { firstSec: 2, lastSec: 2.8, frames: 2 }]]);
    expect(r.costMicros).toBe(claudeMicros(MODEL, USAGE));
    // The estimate was made first, for five frames, and is an upper one for the answer.
    expect(r.estimate).toMatchObject({ frames: 5, tokensPerFrame: 1196 });
    expect(r.estimate.micros).toBeGreaterThan(r.costMicros);
    const row = await readObservation(svc, key, "typography", 1);
    expect(row.ok && row.data).toMatchObject({ status: "ok", attempts: 1, model: MODEL, costMicros: claudeMicros(MODEL, USAGE), observations: { version: 1, hasText: true }, frames: [{ atSec: 0.2, why: ["opening"] }, { atSec: 2 }, { atSec: 2.8 }, { atSec: 6.3 }, { atSec: 9.8 }] });
  });

  it("asked again, by anyone: what was seen is given back, no frame is taken and the model is not asked", async () => {
    const { d, frames, ask } = deps();
    const r = await look(d, key);
    expect(r).toMatchObject({ status: "already", typography: { version: 1, hasText: true } });
    expect([frames.mock.calls.length, ask.mock.calls.length]).toEqual([0, 0]);
  });

  it("two requests at the same moment: one looks, the other does not pay", async () => {
    const k = igKey("TESTlook0002")!;
    const [a, b] = [deps(), deps()];
    const both = await Promise.all([look(a.d, k), look(b.d, k)]);
    expect(both.map((r) => r.status).sort()).toEqual(["not_now", "seen"]);
    expect(a.ask.mock.calls.length + b.ask.mock.calls.length).toBe(1);
  });
});

describe("the figures given to Noah before any paid run are the look's own estimate", () => {
  it("with the look's own settings: at most about 6 cents a video at 12 frames and about $4.25 for 60 videos at 16 on the faster model, double on the larger", () => {
    const per = { promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens };
    expect([LOOK.promptTokens, LOOK.maxOutputTokens]).toEqual([1200, 3000]);
    const one = (model: string) => estimateLook({ ...per, model, frames: 12 }).usd;
    const study = (model: string) => estimateStudy(Array.from({ length: 60 }, () => ({ frames: 16 })), { ...per, model }).usd;
    expect([one("claude-sonnet-5-5"), one("claude-opus-5-5")].map((x) => Math.round(x * 1000) / 1000)).toEqual([0.061, 0.122]);
    expect([study("claude-sonnet-5-5"), study("claude-opus-5-5")].map((x) => Math.round(x * 100) / 100)).toEqual([4.24, 8.48]);
    // The words really sent are fewer than the estimate allows for (about four characters a token).
    const words = typographyPrompt(Array.from({ length: 16 }, (_, i) => ({ atSec: i })));
    expect(words.length / 3).toBeLessThan(LOOK.promptTokens);
  });
});

describe("the limit is checked against the model that will be asked", () => {
  it("a look that fits the limit on the faster model and not on the larger one is not started when the larger one is the one asked", async () => {
    const k = igKey("TESTlook0012")!;
    const cheap = estimateLook({ frames: 5, model: "claude-sonnet-5-5", promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens }).usd;
    const dear = estimateLook({ frames: 5, model: "claude-opus-5-5", promptTokens: LOOK.promptTokens, outputTokens: LOOK.maxOutputTokens }).usd;
    const limit = (cheap + dear) / 2;
    const big = deps({ model: "claude-opus-5-5" });
    expect(await look(big.d, k, { maxUsd: limit })).toMatchObject({ status: "over_budget", estimate: { usd: dear } });
    expect(big.ask).not.toHaveBeenCalled();
    expect((await look(deps().d, k, { maxUsd: limit })).status).toBe("seen");
  });

  it("the real call and its model are handed to a look together, so they cannot differ", async () => {
    vi.resetModules();
    vi.doMock("@/lib/anthropic", () => ({ anthropic: { messages: { create: async () => { throw new Error("TEST the model is never called in a test"); } } }, FAST_MODEL: "claude-sonnet-5-5", effortFor: () => ({}) }));
    const real = await import("@/lib/videoObservations/askModel");
    expect(real.REAL_LOOK.model).toBe(real.LOOK_MODEL);
    expect(Object.keys(real.REAL_LOOK).sort()).toEqual(["ask", "model"]);
    vi.doUnmock("@/lib/anthropic");
  });
});

describe("nothing is paid for that should not be", () => {
  it("a look that would cost more than allowed is not started: no claim, no frame, no model", async () => {
    const k = igKey("TESTlook0003")!;
    const { d, frames, ask } = deps();
    const r = await look(d, k, { maxUsd: 0.01 });
    expect(r).toMatchObject({ status: "over_budget", maxUsd: 0.01, estimate: { frames: 5 } });
    expect([frames.mock.calls.length, ask.mock.calls.length]).toEqual([0, 0]);
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && row.data).toBeNull();
    // A limit that is not a number allows nothing.
    expect((await look(d, k, { maxUsd: Number.NaN })).status).toBe("over_budget");
  });

  it("a video with no length has nothing to look at, and nothing is claimed", async () => {
    const k = igKey("TESTlook0004")!;
    const { d, ask } = deps();
    expect(await lookAtTypography(d, { key: k, measurements: {}, maxUsd: 1 })).toMatchObject({ status: "nothing_to_look_at" });
    expect(ask).not.toHaveBeenCalled();
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && row.data).toBeNull();
  });

  it("no frame could be taken: the model is not asked, and the try is written as failed at no cost", async () => {
    const k = igKey("TESTlook0005")!;
    const { d, ask } = deps({ frames: async () => [] });
    expect(await look(d, k)).toEqual({ status: "failed", error: LOOK_NOTES.noFrames, costMicros: 0 });
    expect(ask).not.toHaveBeenCalled();
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && [row.data!.status, row.data!.costMicros, row.data!.error]).toEqual(["failed", 0, LOOK_NOTES.noFrames]);
    // Taking the frames throwing is the same.
    const k2 = igKey("TESTlook0006")!;
    const thrown = await look(deps({ frames: async () => { throw new Error("TEST ffmpeg not found"); } }).d, k2);
    expect(thrown).toMatchObject({ status: "failed", costMicros: 0, error: "The frames could not be taken: TEST ffmpeg not found" });
  });
});

describe("what comes back from the model is held to what was sent", () => {
  it("only some frames could be taken: the model is asked about those, what it saw rests on those, and the observation says so", async () => {
    const k = igKey("TESTlook0007")!;
    const { d, ask } = deps({ frames: async (times) => times.filter((t) => t < 3).map(still) });
    const r = await look(d, k);
    expect(r.status).toBe("seen");
    if (r.status !== "seen") return;
    expect(ask.mock.calls[0][1]).toHaveLength(3);
    expect(r.frames.map((f) => f.atSec)).toEqual([0.2, 2, 2.8]);
    expect(r.typography.notes).toContain(LOOK_NOTES.tooFew(3, 5));
    // A still at a moment that was not asked for is not used.
    const odd = await look(deps({ frames: async (times) => [still(4.44), ...times.slice(0, 2).map(still)] }).d, igKey("TESTlook0008")!);
    expect(odd.status === "seen" && odd.frames.map((f) => f.atSec)).toEqual([0.2, 2]);
  });

  it("an answer that is not in the shape asked for is a failed try, paid for all the same, and can be tried again later", async () => {
    const k = igKey("TESTlook0009")!;
    const { d } = deps({ ask: async () => ({ answer: "The captions are bold and white.", model: MODEL, usage: USAGE }) });
    expect(await look(d, k)).toEqual({ status: "failed", error: TYPOGRAPHY_NOTES.unreadable, costMicros: claudeMicros(MODEL, USAGE) });
    const row = await readObservation(svc, k, "typography", 1);
    expect(row.ok && [row.data!.status, row.data!.costMicros, row.data!.observations]).toEqual(["failed", claudeMicros(MODEL, USAGE), null]);
    // Straight away it is not tried again; after the wait it is, and what both tries cost is kept on the row.
    expect(await look(deps().d, k)).toEqual({ status: "not_now", why: "failed_recently" });
    const later = deps({ now: () => new Date(T0.getTime() + 7 * 3_600_000) });
    const again = await look(later.d, k);
    expect(again.status === "seen" && again.costMicros).toBe(claudeMicros(MODEL, USAGE));
    const both = await readObservation(svc, k, "typography", 1);
    expect(both.ok && [both.data!.status, both.data!.attempts, both.data!.costMicros]).toEqual(["ok", 2, 2 * claudeMicros(MODEL, USAGE)]);
  });

  it("the model not answering at all is a failed try at no known cost", async () => {
    const k = igKey("TESTlook0010")!;
    const r = await look(deps({ ask: async () => { throw new Error("TEST overloaded"); } }).d, k);
    expect(r).toEqual({ status: "failed", error: "The model could not be asked: TEST overloaded", costMicros: 0 });
  });

  it("a claim about movement is not kept, though the model made it: not from frames seconds apart, and not from the closest two a plan can give", async () => {
    const k = igKey("TESTlook0011")!;
    const { d } = deps({ ask: async () => ({ answer: { hasText: true, elements: [{ ...caption, frames: [0, 4], animation: "pop" }] }, model: MODEL, usage: USAGE }) });
    const r = await look(d, k);
    expect(r.status === "seen" && [r.typography.elements[0].animation, r.typography.notes]).toEqual(["cannot_tell", [TYPOGRAPHY_NOTES.animation(1)]]);
    // The second review's case: a cut every half second puts frames exactly half a second apart, and "typewriter"
    // was kept from two of them.
    const busy = { durationSec: 6, cutTimes: Array.from({ length: 11 }, (_, i) => (i + 1) * 0.5) };
    const asked: number[][] = [];
    const close = deps({ ask: async (_p, frames) => { asked.push(frames.map((f) => f.atSec)); return { answer: { hasText: true, elements: [{ ...caption, frames: frames.map((_, i) => i), animation: "typewriter", confidence: "low" }] }, model: MODEL, usage: USAGE }; } });
    const seen = await look(close.d, igKey("TESTlook0031")!, { measurements: busy });
    if (seen.status !== "seen") throw new Error(seen.status);
    const gaps = asked[0].slice(1).map((t, i) => Math.round((t - asked[0][i]) * 100) / 100);
    expect(Math.min(...gaps)).toBeLessThanOrEqual(0.5);
    expect([seen.typography.elements[0].animation, JSON.stringify(seen.typography.elements).includes("typewriter")]).toEqual(["cannot_tell", false]);
    const row = await readObservation(svc, igKey("TESTlook0031")!, "typography", 1);
    expect(row.ok && JSON.stringify(row.data!.observations).includes("typewriter")).toBe(false);
  });

  it("words on screen offered as a typeface's name are not kept on the row", async () => {
    const k = igKey("TESTlook0032")!;
    const { d } = deps({ ask: async () => ({ answer: { hasText: true, elements: [{ ...caption, font: { category: "sans", width: "normal", name: "Joe's Pizza Grand Opening" } }] }, model: MODEL, usage: USAGE }) });
    const r = await look(d, k);
    expect(r.status === "seen" && [r.typography.elements[0].font.name, r.typography.notes]).toEqual([null, [TYPOGRAPHY_NOTES.nameNotEditors(1)]]);
    const row = (await db.query<{ observations: unknown }>(`select observations from public.video_observations where video_key = $1`, [k])).rows[0];
    expect(JSON.stringify(row.observations)).not.toMatch(/Joe|Pizza|Opening/);
  });

  it("a video whose row went while it was being looked at: said as that, with what the look cost, and not as another request taking it over", async () => {
    const k = igKey("TESTlook0033")!;
    const { d } = deps({ ask: async () => { await db.query(`delete from public.video_observations where video_key = $1`, [k]); return { answer: { hasText: true, elements: [caption] }, model: MODEL, usage: USAGE }; } });
    const r = await look(d, k);
    expect(r).toEqual({ status: "failed", error: OBSERVATION_GONE, costMicros: claudeMicros(MODEL, USAGE) });
    expect(JSON.stringify(r)).not.toMatch(/took this video over/);
  });
});

describe("one look for every kind a video still needs", () => {
  const ALL = [...OBSERVATION_KINDS];
  const later = (min: number) => new Date(T0.getTime() + min * 60_000);
  /** A made-up answer with a part for each kind asked for, describing each frame that was sent. */
  const parts = (frames: TakenFrame[], kinds: readonly ObservationKind[], over: Partial<Record<ObservationKind, unknown>> = {}) => {
    const each = frames.map((_, i) => i);
    const whole: Record<ObservationKind, unknown> = {
      typography: { hasText: true, elements: [{ ...caption, frames: [0] }] },
      composition: { frames: each.map((frame) => ({ frame, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) },
      techniques: { frames: each.map((frame) => ({ frame, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) },
      color: { palette: ["#c8a064"], temperature: "warm", saturation: "natural", contrast: "medium", brightness: "medium", grade: "none_apparent", consistent: "yes", confidence: "medium" },
    };
    return Object.fromEntries(kinds.map((k) => [k, k in over ? over[k] : whole[k]]));
  };
  /** A model that answers about whichever kinds the words ask for, and remembers what it was asked. */
  const model = (over: Partial<Record<ObservationKind, unknown>> = {}, usage: typeof USAGE = USAGE) => {
    const calls: { kinds: ObservationKind[]; maxOutputTokens: number | undefined; frames: number }[] = [];
    const ask: LookDeps["ask"] = async (prompt, frames, opts) => {
      const kinds = ALL.filter((k) => prompt.includes(`"${k}":`));
      calls.push({ kinds, maxOutputTokens: opts?.maxOutputTokens, frames: frames.length });
      return { answer: parts(frames, kinds, over), model: MODEL, usage };
    };
    return { ask, calls };
  };
  const rows = async (key: string) => (await db.query<{ kind: string; version: number; status: string; cost_micros: string; attempts: number }>(`select kind, version, status, cost_micros, attempts from public.video_observations where video_key = $1 order by kind`, [key])).rows.map((r) => ({ ...r, cost_micros: Number(r.cost_micros) }));
  const every = (d: LookDeps, key: string, over: object = {}) => lookAtVideo(d, { key, measurements: VIDEO, textChanges: [], maxUsd: 0.2, kinds: ALL, ...over });

  it("an answer that describes none of the frames sent is a failed try for that kind, to be asked again, and the others are kept", async () => {
    const k = igKey("TESTmany0101")!;
    // Composition in the right shape with nothing in it; techniques numbering frames that were never sent.
    const m = model({ composition: { frames: [] }, techniques: { frames: [50, 51].map((frame) => ({ frame, layout: "full_frame", graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) } });
    const r = await every({ ...deps().d, ask: m.ask }, k);
    if (r.status !== "looked") throw new Error(r.status);
    expect(Object.fromEntries(Object.entries(r.kinds).map(([kind, v]) => [kind, v.status === "failed" ? v.error : v.status]))).toEqual({ typography: "seen", composition: VISUAL_NOTES.none, techniques: VISUAL_NOTES.none, color: "seen" });
    expect((await rows(k)).map((x) => [x.kind, x.status, x.attempts])).toEqual([["color", "ok", 1], ["composition", "failed", 1], ["techniques", "failed", 1], ["typography", "ok", 1]]);
    expect((await rows(k)).reduce((n, x) => n + x.cost_micros, 0)).toBe(claudeMicros(MODEL, USAGE));
    // After the wait, only those two are asked again.
    const again = model();
    const r2 = await every({ ...deps().d, ask: again.ask, now: () => later(OBSERVATION_LIMITS.retryAfterHours * 60 + 1) }, k);
    expect([r2.status === "looked" && r2.asked, again.calls.map((c) => c.kinds)]).toEqual([["composition", "techniques"], [["composition", "techniques"]]]);
  });

  it("each planned moment is sent once, whatever the stills hand back: no more frames than the estimate counted", async () => {
    const k = igKey("TESTmany0102")!;
    const m = model();
    const twice = async (times: number[]) => [...times, ...times].map(still);
    const r = await every({ ...deps().d, frames: twice, ask: m.ask }, k);
    if (r.status !== "looked") throw new Error(r.status);
    expect([m.calls[0].frames, r.frames.length, r.estimate?.frames]).toEqual([r.frames.length, r.frames.length, r.frames.length]);
  });

  it("another request takes one kind over while the model answers: that kind says so, the others are kept, and the rows' costs still add up", async () => {
    const k = igKey("TESTmany0103")!;
    const ODD = { input_tokens: 7001, output_tokens: 401 };
    const inner = model({}, ODD);
    const ask: LookDeps["ask"] = async (prompt, frames, opts) => {
      // Long enough after the claim for it to count as abandoned: another request claims composition.
      const other = await claimObservation(svc, k, "composition", LOOK_VERSION.composition, later(OBSERVATION_LIMITS.staleClaimMinutes + 1));
      expect(other.claimed).toBe(true);
      return inner.ask(prompt, frames, opts);
    };
    const r = await every({ ...deps().d, ask }, k);
    if (r.status !== "looked") throw new Error(r.status);
    expect(Object.fromEntries(Object.entries(r.kinds).map(([kind, v]) => [kind, v.status === "failed" ? v.error : v.status]))).toEqual({ typography: "seen", composition: LOOK_NOTES.takenOver, techniques: "seen", color: "seen" });
    const kept = await rows(k);
    expect(kept.map((x) => [x.kind, x.status])).toEqual([["color", "ok"], ["composition", "pending"], ["techniques", "ok"], ["typography", "ok"]]);
    // What the first try cost is on the rows to the millionth, the taken-over kind's share included.
    expect([kept.reduce((n, x) => n + x.cost_micros, 0), r.costMicros]).toEqual([claudeMicros(MODEL, ODD), claudeMicros(MODEL, ODD)]);
  });

  it("a failed try that could not be written says so, and is not reported as if it were on the row", async () => {
    const k = igKey("TESTmany0104")!;
    // The rows go while the model answers, and the answer is one that keeps nothing: the failed try has nowhere to be written.
    const ask: LookDeps["ask"] = async () => { await db.query(`delete from public.video_observations where video_key = $1`, [k]); return { answer: "TEST not an answer", model: MODEL, usage: USAGE }; };
    const r = await every({ ...deps().d, ask }, k, { kinds: ["composition", "color"] });
    if (r.status !== "looked") throw new Error(r.status);
    for (const kind of ["composition", "color"] as const) expect(r.kinds[kind]).toMatchObject({ status: "failed", error: `${VISUAL_NOTES.unreadable} ${LOOK_NOTES.notWritten}` });
    expect(await rows(k)).toEqual([]);
  });

  it("asks once about all four, keeps each as its own row at its own version, and the rows' costs add up to what the call cost", async () => {
    const k = igKey("TESTmany0001")!;
    // A cost that does not divide by four, so the split has something left over to place.
    const ODD = { input_tokens: 7001, output_tokens: 400 };
    const m = model({}, ODD);
    const r = await every({ ...deps().d, ask: m.ask }, k);
    if (r.status !== "looked") throw new Error(r.status);
    expect(m.calls).toEqual([{ kinds: ALL, maxOutputTokens: lookBudget(ALL).outputTokens, frames: r.frames.length }]);
    expect(Object.fromEntries(Object.entries(r.kinds).map(([kind, v]) => [kind, v.status]))).toEqual({ typography: "seen", composition: "seen", techniques: "seen", color: "seen" });
    const total = claudeMicros(MODEL, ODD);
    expect([r.asked, r.costMicros, total % 4 !== 0]).toEqual([ALL, total, true]);
    const kept = await rows(k);
    expect(kept.map((x) => [x.kind, x.version, x.status, x.attempts])).toEqual([...ALL].sort().map((kind) => [kind, LOOK_VERSION[kind], "ok", 1]));
    // To the millionth: nothing lost and nothing counted twice in the split.
    expect(kept.reduce((n, x) => n + x.cost_micros, 0)).toBe(total);
    expect(Object.values(r.kinds).reduce((n, v) => n + (v.status === "seen" ? v.costMicros : 0), 0)).toBe(total);
    // Asked again by anyone: everything is on record, nothing is taken or asked.
    const again = deps();
    const second = await every(again.d, k);
    expect(second.status === "looked" && [Object.values(second.kinds).map((v) => v.status), second.asked, second.costMicros]).toEqual([["already", "already", "already", "already"], [], 0]);
    expect([again.frames.mock.calls.length, again.ask.mock.calls.length]).toEqual([0, 0]);
  });

  it("asks only about what is missing: a video whose text was already read is asked about the other three, and the text is not paid for again", async () => {
    const k = igKey("TESTmany0002")!;
    const first = await look(deps().d, k);
    expect(first.status).toBe("seen");
    const m = model();
    const r = await every({ ...deps().d, ask: m.ask }, k);
    if (r.status !== "looked") throw new Error(r.status);
    const three = ALL.filter((x) => x !== "typography");
    expect([m.calls.map((c) => [c.kinds, c.maxOutputTokens]), r.kinds.typography?.status, r.asked]).toEqual([[[three, lookBudget(three).outputTokens]], "already", three]);
    expect((await rows(k)).map((x) => [x.kind, x.status, x.attempts])).toEqual([...ALL].sort().map((kind) => [kind, "ok", 1]));
    // One kind asked for by name: only that one is looked at.
    const one = model();
    const only = await lookAtVideo({ ...deps().d, ask: one.ask }, { key: igKey("TESTmany0003")!, measurements: VIDEO, maxUsd: 0.2, kinds: ["color"] });
    expect([one.calls.map((c) => c.kinds), only.status === "looked" && Object.keys(only.kinds)]).toEqual([[["color"]], ["color"]]);
    expect((await rows(igKey("TESTmany0003")!)).map((x) => x.kind)).toEqual(["color"]);
  });

  it("a part of the answer that cannot be read, or is not there, is that kind's failed try with its share of the cost; the others are kept; later only that kind is asked again", async () => {
    const k = igKey("TESTmany0004")!;
    const bad = model({ composition: { frames: [{ frame: 0, framing: "TEST very tight" }] }, color: undefined });
    const r = await every({ ...deps().d, ask: bad.ask }, k);
    if (r.status !== "looked") throw new Error(r.status);
    expect(Object.fromEntries(Object.entries(r.kinds).map(([kind, v]) => [kind, v.status === "failed" ? `failed: ${v.error}` : v.status]))).toEqual({
      typography: "seen", composition: `failed: ${VISUAL_NOTES.unreadable}`, techniques: "seen", color: `failed: ${VISUAL_NOTES.unreadable}`,
    });
    const total = claudeMicros(MODEL, USAGE);
    const kept = await rows(k);
    expect(kept.map((x) => [x.kind, x.status])).toEqual([["color", "failed"], ["composition", "failed"], ["techniques", "ok"], ["typography", "ok"]]);
    expect(kept.reduce((n, x) => n + x.cost_micros, 0)).toBe(total);
    // Too soon: nothing is asked. After the wait: the two that failed, and only those.
    const soon = model();
    const waiting = await every({ ...deps().d, ask: soon.ask }, k);
    expect([soon.calls, waiting.status === "looked" && [waiting.kinds.composition, waiting.kinds.color]]).toEqual([[], [{ status: "not_now", why: "failed_recently" }, { status: "not_now", why: "failed_recently" }]]);
    const good = model();
    const retry = await every({ ...deps().d, ask: good.ask, now: () => later(OBSERVATION_LIMITS.retryAfterHours * 60 + 1) }, k);
    expect([good.calls.map((c) => c.kinds), retry.status === "looked" && Object.values(retry.kinds).map((v) => v.status).sort()]).toEqual([[["composition", "color"]], ["already", "already", "seen", "seen"]]);
    expect((await rows(k)).map((x) => [x.kind, x.status, x.attempts])).toEqual([["color", "ok", 2], ["composition", "ok", 2], ["techniques", "ok", 1], ["typography", "ok", 1]]);
  });

  it("the estimate is for what is still to be asked, priced at the model asked, and a look over the limit starts nothing", async () => {
    // All four at the ceiling of 16 frames on the faster model fit under 10 cents; on the larger model they do not.
    const b = lookBudget(ALL);
    expect(b).toEqual({ promptTokens: 2100, outputTokens: 5400 });
    const at16 = (m: string, kinds: readonly ObservationKind[]) => estimateLook({ frames: 16, model: m, ...lookBudget(kinds) }).usd;
    expect([at16(MODEL, ALL) <= 0.1, at16("claude-opus-5-5", ALL) <= 0.1, at16("claude-opus-5-5", ["color"]) <= 0.1]).toEqual([true, false, true]);
    expect(Math.round(at16(MODEL, ALL) * 10_000) / 10_000).toBe(0.0965);
    expect(lookBudget(["typography"]).outputTokens).toBe(LOOK.maxOutputTokens);
    const busy = { durationSec: 60, cutTimes: Array.from({ length: 59 }, (_, i) => i + 1) };
    const k = igKey("TESTmany0005")!;
    const dear = model();
    const over = await lookAtVideo({ ...deps().d, ask: dear.ask, model: "claude-opus-5-5" }, { key: k, measurements: busy, maxUsd: 0.1, kinds: ALL });
    expect([over.status, dear.calls, await rows(k)]).toEqual(["over_budget", [], []]);
    // The same video with one kind left to look at fits, and is asked about that one.
    const cheap = model();
    const fits = await lookAtVideo({ ...deps().d, ask: cheap.ask, model: "claude-opus-5-5" }, { key: k, measurements: busy, maxUsd: 0.1, kinds: ["color"] });
    expect([fits.status, cheap.calls.map((c) => c.kinds)]).toEqual(["looked", [["color"]]]);
  });

  it("two requests at the same moment ask once; a model that does not answer fails every kind it was asked about at no known cost", async () => {
    const k = igKey("TESTmany0006")!;
    const m = model();
    const d = { ...deps().d, ask: m.ask };
    const [a, b] = await Promise.all([every(d, k), every(d, k)]);
    expect(m.calls).toHaveLength(1);
    const statuses = [a, b].map((r) => (r.status === "looked" ? Object.values(r.kinds).map((v) => v.status) : [r.status]));
    expect(statuses.filter((s) => s.every((x) => x === "seen"))).toHaveLength(1);
    expect(statuses.filter((s) => s.every((x) => x === "not_now"))).toHaveLength(1);
    const down = igKey("TESTmany0007")!;
    const r = await every({ ...deps().d, ask: async () => { throw new Error("TEST overloaded"); } }, down);
    expect(r.status === "looked" && [Object.values(r.kinds), r.costMicros]).toEqual([ALL.map(() => ({ status: "failed", error: "The model could not be asked: TEST overloaded", costMicros: 0 })), 0]);
    expect((await rows(down)).map((x) => [x.status, x.cost_micros])).toEqual(ALL.map(() => ["failed", 0]));
  });

  it("the words ask only for the kinds wanted, each under its own key, and never for a judgement", () => {
    const frames = [{ atSec: 0.2 }, { atSec: 4 }];
    const p = lookPrompt(frames, ALL);
    for (const kind of ALL) expect(p, kind).toContain(`"${kind}":`);
    expect(p).toContain('with exactly these keys: "typography", "composition", "techniques", "color"');
    const two = lookPrompt(frames, ["color", "composition"]);
    expect([two.includes('"typography":'), two.includes('"techniques":'), two.includes('with exactly these keys: "composition", "color"')]).toEqual([false, false, true]);
    expect(lookPrompt(frames, ["color"])).toContain('with exactly this key: "color"');
    expect(p).toContain('answer "cannot_tell" instead of guessing');
    expect(p).not.toMatch(/recommend|should|best practice|viral|—|–/i);
    // The words fit inside what the estimate counts for them, at the ceiling of frames.
    expect(lookPrompt(Array.from({ length: 16 }, (_, i) => ({ atSec: i })), ALL).length / 3).toBeLessThan(lookBudget(ALL).promptTokens);
  });
});
