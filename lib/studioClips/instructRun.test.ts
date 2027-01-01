import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateEdl } from "./edl";
import { sanitizeScenes, sceneSpans, type EdlScene } from "./scenes";

// What Tell SOCIA answers is true of the video. Noah, 2027-01-01: "i told it to add animation for a certain place and it
// said it is but it didnt". The model and the motion designer are stood in for; no call is made.
const s = vi.hoisted(() => ({ ops: [] as unknown[], reply: "", pictures: [] as unknown[][], asked: [] as string[], earlier: undefined as string | undefined }));
vi.mock("./instructModel", () => ({ opsFor: vi.fn(async (_i: string, _d: string, _o: string, _u: unknown, earlier?: string) => { s.earlier = earlier; return { ops: s.ops, reply: s.reply, rejected: 0 }; }) }));
vi.mock("./visualsModel", async (orig) => ({ ...(await orig<object>()), picturesFor: vi.fn(async (_w: unknown, ask: string) => { s.asked.push(ask); return s.pictures.shift() ?? []; }) }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: vi.fn(async () => null) }));
const { asksForGraphic, runInstruct, whyNot } = await import("./instructRun");
const { namedMoment } = await import("./namedMoment");

const said = "we start with flour and water then the fresh dough goes in the oven for ten minutes".split(" ").map((text, i) => ({ text, startMs: i * 600, endMs: i * 600 + 500, confidence: 1 }));
const clips = [{ id: "c0", durationSec: 14, position: 0, words: said }];
const edl = validateEdl({ segments: [{ clipId: "c0", in: 0, out: 12 }] } as never, clips as never).edl;
const words = { c0: said };
const keyOf = (w: string) => `c0@${said.find((x) => x.text === w)!.startMs}`;
const line = (key: string, over: Partial<EdlScene> = {}): EdlScene => ({ id: "n", kind: "line", key, dur: 2.5, text: "Fresh dough", ...over }) as EdlScene;
const run = (instruction: string, over = {}) => runInstruct({ ownerId: "o", edl, clips: clips as never, instruction, person: true, ...over });
beforeEach(() => { s.ops = []; s.reply = ""; s.pictures = []; s.asked = []; });

describe("the answer is true of the video", () => {
  it("never repeats the model's sentence over a video that stayed as it was", async () => {
    s.reply = "I'm making it pop more for you.";
    const r = await run("make it pop");
    expect(r).toMatchObject({ changed: false, reply: "Nothing changed.", done: [] });
    expect(r.skipped.join()).not.toMatch(/I'm making/);
    expect(r.skipped[0]).toMatch(/couldn't tell what to change/);
  });
  it("gives the model's reason when it has one", async () => {
    s.reply = "There is no second song in your playlist.";
    expect((await run("add the second song")).skipped).toEqual(["There is no second song in your playlist."]);
    expect(whyNot("Adding the animation now.")).toMatch(/couldn't tell/);
  });
  it("an animation the model answered without doing is made from the person's words", async () => {
    s.reply = "I'm adding the animation.";
    s.pictures = [[line(keyOf("fresh"))]];
    const r = await run("add an animation when I say fresh dough");
    expect(r.changed).toBe(true);
    expect(r.done[0]).toMatch(/^graphic added at 0:0\d: "Fresh dough"/);
    expect(r.edl.scenes?.some((x) => x.text === "Fresh dough")).toBe(true);
  });
  it("puts it on the words named, not where the designer put it", async () => {
    s.ops = [{ op: "graphics", ask: "an animation of dough" }];
    s.pictures = [[line(keyOf("ten"))]];
    const r = await run("add an animation when I say fresh dough");
    const [sp] = sceneSpans(r.edl, words);
    expect(sp.scene.key).toBe(keyOf("fresh"));
    expect(r.sec).toBeCloseTo(sp.from / 30, 1);
  });
  it("says it couldn't, when nothing could be drawn", async () => {
    s.ops = [{ op: "graphics", ask: "an animation" }]; s.reply = "Added the animation.";
    const r = await run("add an animation at the end");
    expect(r).toMatchObject({ changed: false, done: [], reply: "Nothing changed." });
    expect(r.skipped[0]).toMatch(/the graphic you asked for/);
  });
  it("an effect the video would leave out is not counted: it is asked for once more", async () => {
    const graded = { ...edl, finish: { look: "natural", grades: { c0: { params: {} } } } } as never;
    s.ops = [{ op: "graphics", ask: "a big word behind me" }];
    const { PERSON_FX } = await import("./drawn");
    s.pictures = [[line(keyOf("fresh"), { kind: "effect", fx: PERSON_FX[0], text: "DOUGH" } as never)], [line(keyOf("fresh"))]];
    const r = await run("add a big word behind me", { edl: graded });
    expect(s.asked).toHaveLength(2);
    expect(r.edl.scenes?.map((x) => x.kind)).toEqual(["line"]);
  });
  it("one asked for near the end is stored where it can be seen", async () => {
    const short = validateEdl({ segments: [{ clipId: "c0", in: 0, out: 9.4 }] } as never, clips as never).edl;
    const last = said.filter((w) => w.endMs < 9400).at(-1)!;
    s.ops = [{ op: "graphics", ask: "minutes" }]; s.pictures = [[line(`c0@${last.startMs}`, { text: "Ten minutes" })]];
    const r = await run("add ten minutes at the end", { edl: short });
    expect(r.done[0]).toMatch(/Ten minutes/);
    const stored = { ...r.edl, scenes: sanitizeScenes(r.edl.scenes, new Set(["c0"])) ?? [] };
    expect(sceneSpans(stored, words)).toHaveLength(1);
  });
  it("says which of several didn't make it", async () => {
    s.ops = [{ op: "graphics", ask: "Flour" }, { op: "graphics", ask: "Water" }];
    s.pictures = [[line(keyOf("flour"), { text: "Flour" }), line(keyOf("and"), { text: "Water", dur: 0.9 })]];
    const two = await run("add flour and water");
    expect(two.done.filter((d) => d.startsWith("graphic added")).length + (/^(\d|one)/.test(two.skipped[0] ?? "") ? 1 : 0)).toBe(2);
    s.pictures = [[line(keyOf("flour"), { text: "Flour" })]];
    const one = await run("add flour and water");
    expect(one.done).toEqual([expect.stringMatching(/"Flour"/)]);
    expect(one.skipped[0]).toMatch(/one graphic didn't make it/);
  });
  it("what was already so is not a change, and is not called undone work", async () => {
    for (const op of [{ op: "zoom", kind: "none", index: "all" }, { op: "speed", rate: 1, index: "all" }]) {
      s.ops = [op];
      const r = await run("x");
      expect([op.op, r.changed]).toEqual([op.op, false]);
      expect(r.skipped[0]).toMatch(/^already that way: /);
    }
  });
  it("hands the earlier requests to the model", async () => {
    await run("move it later", { earlier: "Asked before" });
    expect(s.earlier).toBe("Asked before");
  });
});

describe("reading the request", () => {
  const list = said.map((w) => ({ text: w.text, key: `c0@${w.startMs}`, sec: w.startMs / 1000 })) as never;
  it("finds the moment named by its words", () => {
    expect(namedMoment("add an animation when I say fresh dough", list)?.key).toBe(keyOf("fresh"));
    expect(namedMoment("when i’m talking about the oven, show an icon", list)?.key).toBe(`c0@${said.find((x, i) => x.text === "the" && said[i + 1]?.text === "oven")!.startMs}`);
    expect(namedMoment("when I say \"ten minutes\" add a timer", list)?.key).toBe(keyOf("ten"));
    for (const q of ["‘fresh dough’", "'fresh dough'", "“fresh dough”", "«fresh dough»"]) expect(namedMoment(`when I say ${q} show it`, list)?.key).toBe(keyOf("fresh"));
    const other = [{ text: "पिज़्ज़ा", key: "h", sec: 1 }, { text: "cre\u0300me", key: "n", sec: 2 }, { text: "ten-minute", key: "m", sec: 3 }] as never;
    expect(["पिज़्ज़ा", "crème", "ten minute"].map((w) => namedMoment(`when I say ${w}`, other)?.key)).toEqual(["h", "n", "m"]);
    expect(namedMoment("when I say pepperoni add a picture", list)).toBeNull();
    expect(namedMoment("when I say the pepperoni add a picture", list)).toBeNull();
    expect(namedMoment("add an animation at the end", list)).toBeNull();
  });
  it("knows a graphic being asked for from one being taken off", () => {
    expect(asksForGraphic("add an animation here")).toBe(true);
    expect(asksForGraphic("remove the animation")).toBe(false);
    expect(asksForGraphic("give the captions an animation")).toBe(false);
  });
});
