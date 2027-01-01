import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateEdl } from "./edl";
import { sanitizeScenes, sceneSpans, type EdlScene } from "./scenes";

// What Tell SOCIA answers is true of the video. Noah, 2027-01-01: "i told it to add animation for a certain place and it
// said it is but it didnt". The model and the motion designer are stood in for; no call is made.
const s = vi.hoisted(() => ({ ops: [] as unknown[], reply: "", pictures: [] as unknown[][], asked: [] as string[], told: "", left: undefined as string[] | undefined, earlier: undefined as string | undefined }));
vi.mock("./instructModel", () => ({ opsFor: vi.fn(async (i: string, _d: string, _o: string, _u: unknown, earlier?: string) => { s.told = i; s.earlier = earlier; return { ops: s.ops, reply: s.reply, ...(s.left ? { left: s.left } : {}), rejected: 0 }; }) }));
vi.mock("./visualsModel", async (orig) => ({ ...(await orig<object>()), picturesFor: vi.fn(async (_w: unknown, ask: string) => { s.asked.push(ask); return s.pictures.shift() ?? []; }) }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: vi.fn(async () => null) }));
const { asksForGraphic, runInstruct, whyNot } = await import("./instructRun");
const { namedMoment, namedSecond } = await import("./namedMoment");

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
  it("a new cut and an animation in one request: the cut first, then the animation on the new one", async () => {
    s.ops = [{ op: "graphics", ask: "a dough icon" }, { op: "regenerate", directive: "shorter" }, { op: "speed", rate: 2, index: "all" }];
    const said1 = "make it shorter and add a dough icon at 5 seconds";
    const first = await run(said1);
    expect(first).toMatchObject({ regenerate: "shorter", rest: true, edl, skipped: [] });
    expect(first.done).toEqual([expect.stringMatching(/^SOCIA makes/)]);
    expect(s.asked).toEqual([]);
    // On the new cut: asked again with the same words, it never makes the cut again and does make the icon.
    s.pictures = [[line(keyOf("ten"))]];
    const then = await run(said1, { noRemake: "remade" });
    expect(s.told).toMatch(/never use regenerate/);
    expect(then).toMatchObject({ regenerate: null, changed: true });
    expect([...then.done, ...then.skipped].join()).not.toMatch(/SOCIA makes|making the cut again/);
    expect(then.sec).toBeCloseTo(5, 0);
  });
  it("a new cut the model answered without the animation beside it still gets the animation after", async () => {
    s.ops = [{ op: "regenerate", directive: "shorter" }];
    expect((await run("make it shorter and add an animation when I say oven")).rest).toBe(true);
    expect((await run("make it shorter")).rest).toBeUndefined();
  });
  it("goes at the time named, and says so when it can't", async () => {
    s.ops = [{ op: "graphics", ask: "dough" }];
    s.pictures = [[line(keyOf("ten"))]];
    const at2 = await run("add a dough animation at 2 seconds");
    expect([at2.sec, at2.skipped]).toEqual([2, []]);
    s.pictures = [[line(keyOf("ten"))]];
    const late = await run("add a dough animation at 0:45");
    expect(late.done).toHaveLength(1);
    expect(late.skipped[0]).toMatch(/you asked for it at 0:45, and it couldn't be shown there/);
  });
  it("what is there already being changed is not a new graphic", async () => {
    s.reply = "The speed of a graphic can't be changed here.";
    for (const ask of ["make the animations slower", "make the graphics bigger", "I want the visuals sharper", "add more speed to the animations"]) {
      const r = await run(ask);
      expect([ask, r.changed, s.asked.length]).toEqual([ask, false, 0]);
    }
  });
  it("nothing left after the new cut is the whole request done; a part that can't be done says why", async () => {
    s.ops = []; s.reply = "Nothing is left to do.";
    expect((await run("make it shorter and mute it", { noRemake: "remade" })).skipped).toEqual([]);
    s.reply = "There is no music on this video to turn down.";
    expect((await run("make it shorter and turn the music down", { noRemake: "remade" })).skipped).toEqual(["There is no music on this video to turn down."]);
    await run("make it shorter and don't add any graphics", { noRemake: "remade" });
    expect(s.asked).toEqual([]);
  });
  it("a part left out is said, with the rest done", async () => {
    s.ops = [{ op: "speed", rate: 2, index: "all" }]; s.reply = "Speeding the clips up.";
    s.left = ["The face blur: SOCIA can't blur a face"];
    for (const o of [{}, { noRemake: "remade" as const }]) expect(await run("speed the clips up and blur my face", o)).toMatchObject({ changed: true, skipped: ["The face blur: SOCIA can't blur a face"] });
    // Listed nothing, but its sentence says so.
    s.left = [];
    for (const reply of ["I can't blur a face here.", "Speeding the clips up. I can't blur a face here.", "Not done: the blur.", "There is no second song in your playlist.", "The blur couldn't be added.", "Sped up the clips but couldn't blur your face.", "Blurring isn't something SOCIA can do.", "The request about clip 2 could not be followed.", "The second song isn't in your playlist.", "Your playlist has no second song."]) { s.reply = reply; expect([reply, (await run("speed the clips up and blur my face")).skipped.length]).toEqual([reply, 1]); }
    for (const reply of ["Speeding every clip up.", "", "Speeding the clips up so nobody gets bored.", "Muted, so there is no sound now.", "Done. There's no sound on the video now.", "I muted it so it can't be heard.", "Every cut is muted, so it cannot be heard.", "Captions are off, so there are no captions on screen.", "Muting the clips so there's no background noise.", "Moving the text up so it can't cover your face.", "I made the title bigger so it cannot be missed.", "There are no other sounds to change.", "Muted every cut. The clips have no sound now.", "Done, your clips have no sound.", "Removed them. Your clips have no captions now.", "That sound isn't in your clips anymore.", "Muted. I can't hear anything now."]) { s.reply = reply; expect([reply, (await run("speed the clips up")).skipped]).toEqual([reply, []]); }
    // A new cut with a part left out is not the whole request either.
    s.ops = [{ op: "regenerate", directive: "shorter" }]; s.left = ["The face blur: SOCIA can't blur a face"];
    expect(await run("make it shorter and blur my face")).toMatchObject({ regenerate: "shorter", skipped: ["The face blur: SOCIA can't blur a face"] });
    // Nothing done at all, and the make screen's own brief.
    s.ops = [];
    expect(await run("blur my face")).toMatchObject({ changed: false, skipped: ["The face blur: SOCIA can't blur a face"] });
    s.ops = [{ op: "speed", rate: 2, index: "all" }];
    expect((await run("speed the clips up and blur my face", { noRemake: "first" })).skipped).toEqual([]);
    s.left = undefined;
  });
  it("a whole brief is not read as one request: no graphic nobody asked for now, no reason made up, nothing moved", async () => {
    const prompt = "Pizza ad. Add an animation of the dough. Blur my face.";
    s.ops = []; s.reply = "SOCIA can't blur a face."; s.left = ["The blur: SOCIA can't blur a face"];
    for (const typed of [prompt, ""]) expect(await run("blur my face", { noRemake: "first", typed })).toMatchObject({ changed: false, done: [], skipped: [], reply: "SOCIA can't blur a face." });
    expect(s.asked).toEqual([]);
    s.ops = [{ op: "music", on: false }]; s.reply = ""; s.left = undefined;
    const quiet = await run("no music", { noRemake: "first" });
    expect([quiet.done.length, quiet.skipped]).toEqual([1, []]);
    s.ops = [{ op: "graphics", ask: "dough" }]; s.pictures = [[line(keyOf("flour"))]];
    const brief = await run("Zoom in when I say oven. Add a graphic of dough.", { noRemake: "first" });
    expect(brief.edl.scenes?.at(-1)?.key).toBe(keyOf("flour"));
    expect(brief.done).toEqual(["1 graphic added: dough. Change or remove it under Words"]);
  });
  it("the storyboard: what it can do is done, and the part that needs a new cut is said to be left", async () => {
    s.ops = [{ op: "speed", rate: 2, index: "all" }, { op: "regenerate", directive: "asked", ask: "another clip" }]; s.reply = "";
    const r = await run("Speed it up. Shot 3: use a different clip here.", { noRemake: "later" });
    expect(r).toMatchObject({ changed: true, regenerate: null, skipped: ["the part that needs a new cut: ask for it in the editor, under Tell SOCIA"] });
    expect([r.rest, r.edl === edl]).toEqual([undefined, false]);
  });
  it("a graphic the designer made after all isn't left out, and a sound beside it is", async () => {
    s.ops = []; s.reply = ""; s.left = ["The map: nothing here draws a map"]; s.pictures = [[line(keyOf("ten"))]];
    expect((await run("add an animation of a map")).skipped).toEqual([]);
    s.left = ["The pop-up sound: there is no such sound"]; s.pictures = [[line(keyOf("ten"))]];
    expect((await run("add a graphic and a pop-up sound")).skipped).toEqual(s.left);
    s.left = undefined;
  });
  it("after a new cut, no operations and a reason is not done", async () => {
    s.ops = []; s.reply = "I can't add a map to this cut.";
    expect((await run("make it shorter and add a map", { noRemake: "remade" })).skipped).toEqual(["I can't add a map to this cut."]);
  });
  it("leaves a graphic where it was designed when the time is part of what it says", async () => {
    for (const ask of ["add a graphic saying we open at 9:00", "add a graphic that says order by 11:30", "add a graphic for happy hour from 4:00", "add a countdown graphic from 10 seconds", "add a title graphic with the words ten minutes at the start"]) {
      s.ops = [{ op: "graphics", ask: "dough" }]; s.pictures = [[line(keyOf("flour"))]];
      const plain = await run("add a dough graphic"); s.pictures = [[line(keyOf("flour"))]];
      const r = await run(ask);
      expect([ask, r.sec, r.skipped]).toEqual([ask, plain.sec, []]);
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
    for (const t of ["put it on the word oven", "at the part about the oven add an icon", "when the oven is mentioned, show an icon"]) expect([t, [keyOf("oven"), `c0@${said.findIndex((x, i) => x.text === "the" && said[i + 1]?.text === "oven") * 600}`]]).toEqual([t, expect.arrayContaining([namedMoment(t, list)?.key])]);
    expect(["at 5 seconds", "at 0:05", "3 seconds in", "around the 7 second mark", "at second 4", "make it 20 seconds long", "a 10 minute timer"].map(namedSecond)).toEqual([5, 5, 3, 7, 4, null, null]);
    expect(["saying we open at 9:00", "a graphic saying order by 11:30", "a countdown from 10 seconds", "happy hour from 5:00", "saying baked at 90 seconds"].map((t) => namedSecond(t, 12))).toEqual([null, null, null, null, null]);
    expect(["a graphic saying hot at 5 seconds", "a countdown at 4 seconds", "at 0:45", "a graphic that says fresh dough at 0:02"].map((t) => namedSecond(t, 12))).toEqual([5, 4, 45, 2]);
    expect(namedMoment("add a title with the words oven at the start", list)).toBeNull();
    for (const t of ["add a graphic saying hot when I say oven", "at the part that says oven add an icon", "when I'm saying oven add an icon"]) expect([t, namedMoment(t, list)?.key]).toEqual([t, keyOf("oven")]);
    expect(namedMoment("when I say pepperoni add a picture", list)).toBeNull();
    expect(namedMoment("when I say the pepperoni add a picture", list)).toBeNull();
    expect(namedMoment("add an animation at the end", list)).toBeNull();
  });
  it("knows a graphic being asked for from one being taken off", () => {
    expect(asksForGraphic("add an animation here")).toBe(true);
    for (const yes of ["add animation for the oven part", "put a cool motion graphic at the end", "can you make an animation when I say flour", "I want some icons", "show me a big icon here", "add the animation at 3 seconds"]) expect([yes, asksForGraphic(yes)]).toEqual([yes, true]);
    for (const yes of ["throw in a graphic", "animate the word dough", "can we get an animation here", "can we add an icon here", "I'd like a graphic when I say oven", "add a graphic and remove the music", "remove the music and add a graphic", "there is no animation, add an animation", "you didn't add the animation"]) expect([yes, asksForGraphic(yes)]).toEqual([yes, true]);
    for (const no of ["don't add any graphics", "do not add graphics", "never add animations", "no graphics please", "make it shorter, without any graphics", "I don't want animations", "don't animate it", "put the logo where the graphic is", "add music that matches the graphics", "add the sound of a pop-up", "add a pause before the graphic", "put a transition after the animation", "put a whoosh before each animation", "add text saying free icons", "I need more time on the graphic", "include the part where I show the icons on my phone", "cut the clip where I create graphics for a client", "create a cut that starts with the animation", "I want a video about an animation studio", "give it a warmer look like a graphic novel"]) expect([no, asksForGraphic(no)]).toEqual([no, false]);
    expect(asksForGraphic("remove the animation")).toBe(false);
    expect(asksForGraphic("give the captions an animation")).toBe(false);
  });
});
