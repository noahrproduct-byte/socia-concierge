// The stage over covered footage, checked on Noah's own founder ad: his words (the case's raw transcript), the part
// his edit covers, and the beats his own edit puts there (docs/video-editing/patterns/noah-founder-edit.md).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { stageBeats, type HeardWord } from "./coverStage";

const SRT = readFileSync(new URL("./__fixtures__/founder-transcript.srt", import.meta.url), "utf8");
const sec = (t: string) => { const [h, m, s] = t.replace(",", ".").split(":").map(Number); return h * 3600 + m * 60 + s; };
/** His words, each cue's words spread evenly over it (the case keeps no word timings). */
const heard: HeardWord[] = SRT.trim().split(/\n\s*\n/).flatMap((cue) => {
  const [, times, ...text] = cue.split("\n");
  const [a, b] = times.split(" --> ").map(sec);
  const ws = text.join(" ").split(/\s+/).filter(Boolean);
  return ws.map((w, i) => ({ text: w, at: Math.round((a + ((b - a) * i) / ws.length) * 100) / 100, key: `c1@${Math.round((a + ((b - a) * i) / ws.length) * 1000)}` }));
});
// His edit covers the notebook from 20 s, apart from "all in one place" back on camera at about 33 s.
const SPANS = [{ at: 20.5, end: 32.9 }, { at: 37.2, end: 67 }];
const beats = stageBeats(heard, SPANS, ["SOCIA"]);
const startOf = (b: (typeof beats)[number]) => b.atSec ?? heard.find((w) => w.key === b.key)!.at;

describe("the stage over covered footage, on Noah's founder ad", () => {
  it("\"what to post, what to say, how to film it\" comes on as his ticking list", () => {
    const list = beats.find((b) => b.kind === "sequence" && b.items?.[0].text.startsWith("What to post"));
    expect(list?.items?.map((x) => x.text)).toEqual(["What to post", "What to say", "How to film it"]);
  });
  it("\"no expensive agencies, no complicated editing software\" comes on as his NO rows", () => {
    const rows = beats.find((b) => b.kind === "sequence" && b.items?.[0].text.startsWith("No "));
    expect(rows?.items?.slice(0, 2).map((x) => x.text)).toEqual(["No expensive agencies", "No complicated editing software"]);
  });
  it("\"simpler, faster, and more affordable\" stacks", () => {
    const q = beats.find((b) => b.kind === "sequence" && b.items?.[0].text === "Simpler.");
    expect(q?.items?.map((x) => x.text)).toEqual(["Simpler.", "Faster.", "More affordable."]);
  });
  it("25% is the big figure on its own, with what it is", () => {
    const c = beats.find((b) => b.kind === "counter");
    expect(c).toMatchObject({ text: "25%", plain: true, label: "off their first month" });
  });
  it("no beat starts before the cover, and none overlaps the next once placed on frames (scenes.ts sceneSpans rounds each)", () => {
    const placed = beats.map((b) => ({ from: Math.round(startOf(b) * 30), frames: Math.max(1, Math.round(b.dur * 30)) })).sort((a, b) => a.from - b.from);
    for (const b of beats) expect(SPANS.some((g) => startOf(b) >= g.at && startOf(b) < g.end)).toBe(true);
    placed.forEach((x, i) => { if (i) expect(x.from).toBeGreaterThanOrEqual(placed[i - 1].from + placed[i - 1].frames); });
  });
  it("the brand's name is its wordmark, spelled the brand's way", () => {
    expect(beats.some((b) => b.kind === "line" && b.text === "SOCIA")).toBe(true);
  });
  it("every beat is whole and every word on it was said: a headline is a whole short clause, a row ends where it ends", () => {
    const said = new Set(heard.map((w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "")));
    for (const b of beats) {
      expect(b.beat).toBe(true);
      for (const w of [b.text, b.label ?? "", ...(b.items ?? []).map((x) => x.text)].join(" ").split(/\s+/).map((x) => x.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "")).filter(Boolean)) {
        expect(said.has(w) || w === "socia", `"${w}" was said`).toBe(true);
      }
    }
    // The fragments the 2026-12-13 run showed are gone: no piece of a sentence ("Right now we're", "Figuring market").
    const lines = beats.filter((b) => b.kind === "line").map((b) => b.text);
    expect(lines.every((t) => t === "SOCIA" || /^[A-Z]/.test(t))).toBe(true);
    expect(lines.some((t) => /^(and|but|so|because)\b/i.test(t))).toBe(false);
    expect(beats.flatMap((b) => b.items ?? []).some((x) => x.text === "No spending app was trying")).toBe(false);
    // And none runs past its cover onto the picture.
    for (const b of beats.filter((x) => x.atSec != null)) expect(SPANS.some((c) => b.atSec! >= c.at && b.atSec! + b.dur <= c.end + 0.01), b.text).toBe(true);
  });

});

// A second business, so the patterns don't fit only the founder ad: a taco shop owner, with "no" as an answer and
// ordinary -er words (burger, summer, better, longer, dinner) that are no list.
describe("the stage on a restaurant's words", () => {
  const text = "Hey, I'm Maria and this is my family's taco shop. People always ask, do you do delivery? No, we don't, but we're two minutes from the station. Every morning at six we press the tortillas by hand. Our burger special is back for the summer, and honestly it's better than last year. We have no freezers, no microwaves, nothing frozen. Come in before dinner, the line gets longer after seven. Everything is fresher, cheaper, and more filling than the chains. On Tuesdays it's 2 for 1 tacos and kids eat free. Follow us for the weekly menu.";
  const ws = text.split(/\s+/);
  const words: HeardWord[] = ws.map((w, i) => ({ text: w, at: Math.round(i * 38) / 100, key: `c1@${i * 380}` }));
  const out = stageBeats(words, [{ at: 0, end: ws.length * 0.38 }]);
  const lists = out.filter((b) => b.kind === "sequence").map((b) => b.items!.map((x) => x.text));
  it("finds its own lists and nothing else", () => {
    expect(lists).toEqual([["No freezers", "No microwaves"], ["Fresher.", "Cheaper.", "More filling."]]);
  });
  it("\"No, we don't\" is an answer, not a NO row, and no figure is made up", () => {
    expect(out.some((b) => b.kind === "counter")).toBe(false);
    expect(lists.flat().some((t) => /don't/.test(t))).toBe(false);
  });
  it("no headline is a piece of a sentence", () => {
    const whole = text.split(/(?<=[.,?!])\s+/).map((c) => c.replace(/[^\p{L}\p{N}' ]/gu, "").trim().toLowerCase());
    for (const b of out.filter((x) => x.kind === "line")) expect(whole, b.text).toContain(b.text.replace(/[^\p{L}\p{N}' ]/gu, "").toLowerCase());
  });

});

describe("ordinary speech is not a pattern", () => {
  const run = (text: string) => { const ws = text.split(/\s+/); return stageBeats(ws.map((w, i) => ({ text: w, at: i * 0.4, key: `c1@${i * 400}` })), [{ at: 0, end: ws.length * 0.4 }]); };
  const rows = (text: string) => run(text).filter((b) => b.kind === "sequence").map((b) => b.items!.map((x) => x.text));
  it("\"without\" is never written as a \"No\" that was not said", () => {
    expect(rows("Do it without stress, without the cost of an agency.").flat().some((t) => t.startsWith("No"))).toBe(false);
  });
  it("\"No,\" as an answer starts no row", () => {
    expect(rows("No, I mean no way you could do it alone.")).toEqual([]);
  });
  it("-er words side by side are no list", () => {
    expect(rows("We serve a better burger and fresher fries to every business owner or manager.")).toEqual([]);
  });
  it("\"100%\" is emphasis, not a figure", () => {
    expect(run("I'm 100% sure this will help your shop grow this year.").some((b) => b.kind === "counter")).toBe(false);
  });
  it("the brand's name right before a list: the list stays, and nothing is left bare", () => {
    const ws = "It's Socia. No agencies, no editing software, no hours lost every week trying to figure it out.".split(/\s+/);
    const words = ws.map((w, i) => ({ text: w, at: i * 0.4, key: `c1@${i * 400}` }));
    const out = stageBeats(words, [{ at: 0, end: ws.length * 0.4 }], ["SOCIA"]);
    expect(out.some((b) => b.kind === "sequence" && b.items![0].text === "No agencies")).toBe(true);

  });
  it("a figure's own words are not used again by another beat", () => {
    const out = run("Right now it's 25% off with Socia today for everyone.");
    expect(out.filter((b) => b.kind === "line").some((b) => /off/i.test(b.text))).toBe(false);
  });
});

describe("covered footage is never left empty between beats (founder ad, 2026-12-13: 10 s of one word on black)", () => {
  const keyed = heard.map((w, i) => ({ ...w, key: `k${i}` }));
  const span = { at: 37.2, end: 67 };
  const bs = stageBeats(keyed, [span], ["SOCIA"]);
  const startOf = (b: (typeof bs)[number]) => b.atSec ?? keyed.find((w) => w.key === (b.key || b.items?.[0]?.key))!.at;
  it("each beat stays up until the next one comes on, up to 5 s", () => {
    const sorted = [...bs].sort((a, b) => startOf(a) - startOf(b));
    sorted.forEach((b, k) => {
      const next = sorted[k + 1] ? startOf(sorted[k + 1]) : span.end;
      expect(startOf(b) + b.dur >= Math.min(next - 0.08, startOf(b) + 5 - 0.01) - 0.01, b.text).toBe(true);
    });
  });
  it("the stage holds at least three quarters of the covered time (it held 12.5 of 29.8 s)", () => {
    expect(bs.reduce((n, b) => n + b.dur, 0)).toBeGreaterThan(0.75 * (span.end - span.at));
  });
});
