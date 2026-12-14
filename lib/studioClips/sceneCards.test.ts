import { describe, expect, it } from "vitest";
import { findScenes, sanitizeScenes, sceneSpans, tokens, type EdlScene } from "./scenes";
import { revalidateEdl, type ClipForEdl } from "./edl";
import { cardsFrom, effectsFrom, figureSaid, picturesFrom } from "./visualsModel";
import type { Edl, TranscriptWord } from "./types";
import { timeline } from "./timeline";

// The motion cards (scenes.ts CardKind): fields checked and clamped on save, placed by the cut's one visuals
// call (visualsModel.ts cardsFrom) only from figures and items that were said, and no change to a cut without them.

function say(text: string, at: number): TranscriptWord[] {
  let t = at;
  return text.split(" ").map((word) => {
    const w = { text: word, startMs: Math.round(t * 1000), endMs: Math.round((t + 0.28) * 1000), confidence: 1 };
    t += 0.32;
    return w;
  });
}
const script = "So this is how we run the kitchen every single morning here. We sell 200 burgers a day from this one grill. Last year it was 80 and now 200 a day. We are 75% of the way to our goal. It takes 30 seconds to cook each one. You need the grill, the buns and the beef. That is the whole method right there for you to copy at home and come see us.";
const talk = say(script, 0.2);
const dur = Math.ceil(talk[talk.length - 1].endMs / 1000) + 3;
const words = { talk };
const clips: ClipForEdl[] = [{ id: "talk", position: 0, durationSec: dur, words: talk, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: true }];
const edl: Edl = {
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: dur + 1 },
  segments: [{ id: "s1", clipId: "talk", in: 0, out: dur, role: "opener", note: "" }],
  text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
};
const said = tokens(edl, words).map((t) => ({ text: t.text, key: t.key, sec: t.startMs / 1000 }));
const bareW = (w: string) => w.replace(/[.,]/g, "");
/** The number of a word as the visuals call gives it: its last time said. */
const n = (w: string) => said.map((s) => bareW(s.text)).lastIndexOf(bareW(w)) + 1;
const keyOf = (w: string) => said[n(w) - 1].key;
const card = (o: Record<string, unknown>) => ({ id: "x", key: keyOf("200"), dur: 3, text: "", ...o });
const clean = (scenes: unknown[]) => sanitizeScenes(scenes, new Set(["talk"])) ?? [];

describe("motion cards: fields validated and clamped by revalidateEdl", () => {
  it("keeps each card kind with its fields, clamped", () => {
    const scenes = [
      card({ kind: "counter", text: "200", label: "burgers a day", dur: 40 }),
      card({ kind: "timer", text: "30", unit: "weeks" }),
      card({ kind: "progress", text: "175%", label: "of the way" }),
      card({ kind: "chart", chart: "pie", points: [{ label: "Last year", value: "80" }, { label: "Now", value: "200" }, { label: "", value: "9" }, { label: "Bad", value: "lots" }] }),
      card({ kind: "logo", text: "Burger Co", dur: 30 }),
      card({ kind: "icon", icon: "food", text: "Cook each one" }),
    ] as EdlScene[];
    const kept = revalidateEdl({ ...edl, scenes }, clips).edl.scenes ?? [];
    expect(kept.map((s) => s.kind)).toEqual(["counter", "timer", "progress", "chart", "logo", "icon"]);
    expect(kept[0]).toMatchObject({ text: "200", label: "burgers a day", dur: 5 });
    expect(kept[1]).toMatchObject({ text: "30", unit: "sec" });
    expect(kept[2].text).toBe("100%");
    expect(kept[3]).toMatchObject({ chart: "bar", points: [{ label: "Last year", value: "80" }, { label: "Now", value: "200" }] });
    expect(kept[4]).toMatchObject({ text: "Burger Co", dur: 4 });
    expect(kept[5]).toMatchObject({ icon: "food", text: "Cook each one" });
  });

  it("drops a card that cannot be drawn from its fields", () => {
    expect(clean([
      card({ kind: "counter", text: "lots" }),
      card({ kind: "timer", text: "0" }),
      card({ kind: "timer", text: "30", unit: "hr" }),
      card({ kind: "progress", text: "" }),
      card({ kind: "chart", points: [{ label: "One", value: "1" }] }),
      card({ kind: "icon", icon: "rocket", text: "Go" }),
      card({ kind: "icon", text: "No icon" }),
      card({ kind: "sequence", items: [{ key: keyOf("grill,"), text: "grill" }] }),
    ])).toEqual([]);
  });

  it("keeps a sequence of two to four items on words in the cut", () => {
    const [seq] = clean([card({ kind: "sequence", items: ["grill,", "buns", "beef."].map((w) => ({ key: keyOf(w), text: w.replace(/[.,]/g, "") })).concat([{ key: "gone@1", text: "x" }]) })]);
    expect(seq.items?.map((i) => i.text)).toEqual(["grill", "buns", "beef"]);
  });

  it("draws a logo card only when the cut has the brand's logo", () => {
    const scenes = clean([card({ kind: "logo" })]);
    expect(sceneSpans({ ...edl, scenes }, words)).toHaveLength(0);
    expect(sceneSpans({ ...edl, scenes, logo: { src: "data:image/png;base64,AAAA", corner: true } }, words)).toHaveLength(1);
  });
});

describe("a saved cut without the new cards is unchanged", () => {
  it("revalidates the rule-found scenes exactly as before", () => {
    const scenes = findScenes(edl, words);
    expect(scenes.length).toBeGreaterThan(0);
    expect(scenes.every((s) => ["stat", "change", "steps", "line"].includes(s.kind))).toBe(true);
    expect(revalidateEdl({ ...edl, scenes }, clips).edl.scenes).toEqual(scenes);
  });
});

describe("cards from the visuals call", () => {
  const answer = {
    cards: [
      { word: n("200"), kind: "counter", text: "200", label: "burgers a day" },
      { word: n("75%"), kind: "progress", text: "75%", label: "of the way" },
      { word: n("30"), kind: "timer", text: "30", unit: "sec" },
    ],
  };

  it("accepts the new kinds next to pictures and effects in one answer", () => {
    const got = cardsFrom(answer, said);
    expect(got.map((c) => c.kind)).toEqual(["counter", "progress", "timer"]);
    expect(got[0]).toMatchObject({ text: "200", label: "burgers a day" });
    expect(got[2].unit).toBe("sec");
    // Every card survives the save checks.
    expect(clean(got)).toHaveLength(3);
  });

  it("never draws a figure that was not said", () => {
    expect(figureSaid("$1,500", said)).toBe(false);
    expect(figureSaid("200", said)).toBe(true);
    const invented = { cards: [
      { word: n("200"), kind: "counter", text: "5,000" },
      { word: n("75%"), kind: "progress", text: "90%" },
      { word: n("30"), kind: "timer", text: "45" },
      { word: n("80"), kind: "chart", points: [{ label: "Last year", value: "80" }, { label: "Now", value: "999" }] },
      { word: n("grill,"), kind: "sequence", items: [{ word: n("grill,"), text: "the grill" }, { word: n("buns"), text: "fries" }] },
      { word: n("cook"), kind: "icon", icon: "food", text: "Tastes amazing" },
    ] };
    expect(cardsFrom(invented, said)).toEqual([]);
  });

  it("keeps a chart and a sequence made only of what was said", () => {
    const got = cardsFrom({ cards: [
      { word: n("80"), kind: "chart", chart: "line", points: [{ label: "Last year", value: "80" }, { label: "Now", value: "200" }] },
      { word: n("grill,"), kind: "sequence", items: [{ word: n("grill,"), text: "the grill" }, { word: n("buns"), text: "the buns" }, { word: n("beef."), text: "the beef" }] },
    ] }, said);
    expect(got.map((c) => c.kind)).toEqual(["chart", "sequence"]);
    expect(got[1].items?.map((i) => i.text)).toEqual(["the grill", "the buns", "the beef"]);
  });

  it("gives a logo card only when the brand has a logo", () => {
    const a = { cards: [{ word: n("come"), kind: "logo", text: "Burger Co" }] };
    expect(cardsFrom(a, said)).toEqual([]);
    expect(cardsFrom(a, said, true)).toHaveLength(1);
  });

  it("still reads an old answer with no cards", () => {
    const old = { scenes: [], effects: [{ word: n("200"), dur: 3, fx: "stamp", text: "sold" }] };
    expect(cardsFrom(old, said)).toEqual([]);
    expect(picturesFrom(old, said)).toEqual([]);
    expect(effectsFrom(old, said)).toHaveLength(1);
    expect(cardsFrom({ cards: [{ word: 1, kind: "hologram", text: "200" }] }, said)).toEqual([]);
  });
});

// Graphics the person asked for (Noah, 2026-12-10: "it shouldn't just ignore the request"): placed by a second
// of the finished video when no word marks the moment, and drawn from the words the person typed, never invented.
import { typedWords } from "./visualsModel";
describe("graphics asked for: placed by time, drawn from typed words", () => {
  const cut = { cutSec: 20, typed: typedWords("Add a timer counting to 90 seconds at 4 seconds and a counter for 250 pizzas") };
  it("places a card on a second when the answer names one, and only with the cut's length known", () => {
    const answer = { cards: [{ sec: 4, kind: "timer", dur: 3, text: "90", unit: "sec" }] };
    const got = cardsFrom(answer, said, false, cut);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: "timer", text: "90", key: "", atSec: 4 });
    expect(cardsFrom(answer, said)).toEqual([]);
  });
  it("takes a figure from the typed request, and refuses one in neither the words nor the request", () => {
    const ok = cardsFrom({ cards: [{ sec: 8, kind: "counter", dur: 3, text: "250", label: "pizzas" }] }, said, false, cut);
    expect(ok.map((c) => c.text)).toEqual(["250"]);
    expect(cardsFrom({ cards: [{ sec: 8, kind: "counter", dur: 3, text: "999", label: "pizzas" }] }, said, false, cut)).toEqual([]);
  });
  it("works with no speech at all", () => {
    const got = cardsFrom({ cards: [{ sec: 2, kind: "timer", dur: 3, text: "90", unit: "sec" }] }, [], false, cut);
    expect(got).toHaveLength(1);
  });
  it("never places a card past the end of the video", () => {
    expect(cardsFrom({ cards: [{ sec: 19.8, kind: "timer", dur: 3, text: "90", unit: "sec" }] }, said, false, cut)).toEqual([]);
  });
  it("keeps a timed scene through saving and shows it at its second", () => {
    const kept = clean([{ id: "a1", kind: "timer", key: "", atSec: 4, dur: 3, text: "90", unit: "sec" }]);
    expect(kept[0]).toMatchObject({ key: "", atSec: 4 });
    const span = sceneSpans({ ...edl, scenes: kept }, words);
    expect(span[0].from).toBe(120);
    // A word key that is not in the cut, or a time with a word, stays as before: on its word only.
    expect(clean([{ id: "b", kind: "timer", key: "", dur: 3, text: "90" }])).toEqual([]);
    expect(clean([{ id: "c", kind: "sequence", key: "", atSec: 3, dur: 3, text: "" }])).toEqual([]);
  });
});

describe("graphics asked for: the review's honesty cases", () => {
  const cut = (typed: string) => ({ cutSec: 20, typed: typedWords(typed) });
  it("a placement time is never a figure, but a length to count to is", () => {
    expect(cardsFrom({ cards: [{ sec: 4, kind: "counter", dur: 3, text: "4" }] }, [], false, cut("add a counter at 4 seconds"))).toEqual([]);
    expect(cardsFrom({ cards: [{ sec: 4, kind: "timer", dur: 3, text: "90", unit: "sec" }] }, [], false, cut("a timer counting to 90 seconds at 4 seconds"))).toHaveLength(1);
  });
  it("an effect or picture asked for shows no figure nobody said or typed", () => {
    const silent: never[] = [];
    expect(effectsFrom({ effects: [{ sec: 2, fx: "notify", dur: 3, text: "12 new orders" }] }, silent, cut("add notifications"))).toEqual([]);
    // Words nobody said or typed are not shown either: no invented order, chat message or headline.
    expect(effectsFrom({ effects: [{ sec: 2, fx: "notify", dur: 3, text: "New order from Sarah" }] }, silent, cut("add notifications"))).toEqual([]);
    expect(effectsFrom({ effects: [{ sec: 2, fx: "chat", dur: 3, text: "Best coffee in town!" }] }, silent, cut("add chat bubbles"))).toEqual([]);
    expect(effectsFrom({ effects: [{ sec: 2, fx: "notify", dur: 3, text: "New order" }] }, silent, cut("a notification that says new order"))).toHaveLength(1);
    expect(effectsFrom({ effects: [{ sec: 2, fx: "dolly", dur: 3, text: "" }] }, silent, cut("push in at the start"))).toHaveLength(1);
    expect(effectsFrom({ effects: [{ sec: 2, fx: "notify", dur: 3, text: "12 new orders" }] }, silent, cut("notifications saying 12 new orders"))).toHaveLength(1);
    expect(picturesFrom({ scenes: [{ sec: 2, dur: 3, headline: "500 pizzas", art: [{ kind: "map", country: "Italy" }] }] }, silent, {}, {}, cut("a map of Italy"))).toEqual([]);
    // A headline nobody said gives way to the name of what is drawn.
    const pic = picturesFrom({ scenes: [{ sec: 2, dur: 3, headline: "Authentic Italian taste", art: [{ kind: "map", country: "Italy" }] }] }, silent, {}, {}, cut("a map of Italy"));
    expect(pic[0].text).toBe("Italy");
  });
  it("a timed card only uses figures said around its second", () => {
    const at = said.find((w) => bareW(w.text) === "200")!;
    const far = at.sec + 15;
    expect(cardsFrom({ cards: [{ sec: far, kind: "counter", dur: 3, text: "200" }] }, said, false, { cutSec: far + 10, typed: [] })).toEqual([]);
    expect(cardsFrom({ cards: [{ sec: at.sec, kind: "counter", dur: 3, text: "200" }] }, said, false, { cutSec: far + 10, typed: [] })).toHaveLength(1);
  });
});

describe("cards the person asks for (2026-12-11: \"a number from 1 to 6 on each clip\" got three, missing 1, 4 and 5)", () => {
  const ask = "add a small clean number from 1 to 6 on each clip, in order";
  const answer = { cards: [1, 2, 3, 4, 5, 6].map((n) => ({ sec: (n - 1) * 3, dur: 2.5, kind: "counter", text: String(n) })) };
  it("a typed run counts every number in it, and an ask may have up to six cards", async () => {
    const { typedWords } = await import("./visualsModel");
    const got = cardsFrom(answer, [], false, { cutSec: 18, typed: typedWords(ask) });
    expect(got.map((c) => c.text)).toEqual(["1", "2", "3", "4", "5", "6"]);
  });
  it("SOCIA's own cards stay at three, and a number outside the typed run is still not made", async () => {
    const { typedWords } = await import("./visualsModel");
    expect(cardsFrom(answer, [{ text: "1", key: "c@0", sec: 0 }, { text: "2", key: "c@1", sec: 1 }]).length).toBeLessThanOrEqual(3);
    const seven = { cards: [{ sec: 0, dur: 2.5, kind: "counter", text: "7" }] };
    expect(cardsFrom(seven, [], false, { cutSec: 18, typed: typedWords(ask) })).toEqual([]);
    expect(typedWords("1 to 100").map((w) => w.text)).not.toContain("50");
  });
});

describe("asked cards, review fixes", () => {
  it("1-6 and 1–6 count their ends; dates and lengths of time are not runs", async () => {
    const { typedWords } = await import("./visualsModel");
    const t = (x: string) => typedWords(x).map((w) => w.text);
    for (const x of ["numbers 1-6 on each clip", "numbers 1–6 on each clip", "1 through 6", "numbers 1 to 6.", "number them 1-6.", "1-6. thanks", "on each clip 1 to 6", "shot 1 to 6"]) {
      const said = typedWords(x);
      for (const n of ["1", "2", "5", "6"]) expect(figureSaid(n, said), `${x}: ${n}`).toBe(true);
    }
    expect(t("made on 2026-12-31")).not.toContain("20");
    expect(t("cook it 10-15 seconds")).not.toContain("12");
    expect(t("12-15 s")).not.toContain("13");
    expect(t("1.5-3.5")).not.toContain("2");
    expect(t("put it on clip 3")).not.toContain("3");
  });
  it("a scene after a dropped one is still placed (checked against the last one kept)", () => {
    const scenes: EdlScene[] = [0, 2, 4, 6].map((at, i) => ({ id: `g${i}`, kind: "counter", key: "", atSec: at, dur: 3, text: String(i + 1) }));
    // 0-3 kept; 2 overlaps it (dropped); 4 starts after 3, so it is kept even though 2 was dropped.
    expect(sceneSpans({ ...edl, scenes }, {}).map((s) => s.scene.text)).toEqual(["1", "3"]);
    expect(timeline(edl).durationSec).toBeGreaterThan(7);
  });
});

describe("a discount is a figure, never a bar filling up (2026-12-13 founder run)", () => {
  const offer = say("So right now we're offering 25% off their first month for early users.", 1);
  const e: Edl = { ...edl, segments: [{ id: "s1", clipId: "o", in: 0, out: 8, role: "opener", note: "" }] };
  const heard = tokens(e, { o: offer }).map((t) => ({ text: t.text, key: t.key, sec: t.startMs / 1000 }));
  const at = heard.findIndex((w) => w.text === "25%") + 1;
  it("a percentage said with \"off\" after it becomes a plain counter with what it is", () => {
    const [c] = cardsFrom({ cards: [{ word: at, kind: "progress", text: "25%", label: "off first month" }] }, heard);
    expect(c.kind).toBe("counter");
    expect(c.plain).toBe(true);
    expect(c.text).toBe("25%");
    expect(c.label).toBe("off their first month");
  });
  it("the same when the number is written out (\"twenty five percent off\")", () => {
    const spoken = say("So right now we're offering twenty five percent off their first month.", 1);
    const h = tokens(e, { o: spoken }).map((t) => ({ text: t.text, key: t.key, sec: t.startMs / 1000 }));
    const [c] = cardsFrom({ cards: [{ word: h.findIndex((w) => w.text === "percent") + 1, kind: "progress", text: "25%", label: "off" }] }, h);
    expect(c?.kind).toBe("counter"); expect(c?.label).toBe("off their first month");
  });
  it("another percentage nearby never makes a figure a discount, nor hides one (sentinel, 2026-12-13)", () => {
    const a = say("Get 20 percent off today. And 90% of our users finish setup.", 1);
    const ha = tokens(e, { o: a }).map((t) => ({ text: t.text, key: t.key, sec: t.startMs / 1000 }));
    const [pa] = cardsFrom({ cards: [{ word: ha.findIndex((w) => w.text.startsWith("90")) + 1, kind: "progress", text: "90%" }] }, ha);
    expect(pa?.kind).toBe("progress");
    const b = say("We grew 90 percent this year. Now 25% off for you.", 1);
    const hb = tokens(e, { o: b }).map((t) => ({ text: t.text, key: t.key, sec: t.startMs / 1000 }));
    const [pb] = cardsFrom({ cards: [{ word: hb.findIndex((w) => w.text.startsWith("25")) + 1, kind: "progress", text: "25%" }] }, hb);
    expect(pb?.kind).toBe("counter");
  });
  it("a share of the way to a goal stays a progress bar", () => {
    const [c] = cardsFrom({ cards: [{ word: said.findIndex((w) => w.text === "75%") + 1, kind: "progress", text: "75%", label: "of the way" }] }, said);
    expect(c.kind).toBe("progress");
  });
});
