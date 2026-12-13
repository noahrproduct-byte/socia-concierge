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
  it("the brand's name is its wordmark, spelled the brand's way", () => {
    expect(beats.some((b) => b.kind === "line" && b.text === "SOCIA")).toBe(true);
  });
  it("a new beat at least every 3 seconds over the covered stretches, every one marked a beat, every word on it said", () => {
    const said = new Set(heard.map((w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "")));
    for (const g of SPANS) {
      // A list's rows each come on with their own words: each is a new beat on screen, as his ticking checklist is.
      const starts = beats.flatMap((b) => [startOf(b), ...(b.items ?? []).map((x) => heard.find((w) => w.key === x.key)!.at)]).filter((t) => t >= g.at - 0.3 && t < g.end).sort((a, b) => a - b);
      [g.at, ...starts].forEach((t, i, all) => { if (i) expect(t - all[i - 1], `gap before ${t}`).toBeLessThanOrEqual(3.2); });
    }
    for (const b of beats) {
      expect(b.beat).toBe(true);
      for (const w of [b.text, b.label ?? "", ...(b.items ?? []).map((x) => x.text)].join(" ").split(/\s+/).map((x) => x.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "")).filter(Boolean)) {
        expect(said.has(w) || w === "socia", `"${w}" was said`).toBe(true);
      }
    }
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
  it("still a beat at least every 3 seconds", () => {
    const starts = out.flatMap((b) => [b.atSec ?? words.find((w) => w.key === b.key)!.at, ...(b.items ?? []).map((x) => words.find((w) => w.key === x.key)!.at)]).sort((a, b) => a - b);
    starts.forEach((t, i) => { if (i) expect(t - starts[i - 1]).toBeLessThanOrEqual(3.2); });
  });
});
