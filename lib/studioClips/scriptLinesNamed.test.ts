import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scriptLineStates, scriptLinesNamed } from "./scriptLinesNamed";
import { SCRIPT_GUIDE_MARK } from "@/lib/assistant/editorBrief";
import type { Edl, EdlText } from "./types";

const script = readFileSync(join(__dirname, "../assistant/fixtures/salvo-holiday-script.txt"), "utf8");
const guide = `${SCRIPT_GUIDE_MARK} Put every line on.`;
const line = (id: string, at: number, end: number, text: string, more: Partial<EdlText> = {}): EdlText => ({ id, at, end, text, role: "mid", presetId: "hook_pair", designed: true, ...more });
const r = (n: number) => Math.round(n * 100) / 100;
const cutOf = (cuts: number[], text: EdlText[]): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 8, max: 45 }, captions: null, enhance: [], audio: [], music: null, caption: "", notes: [], cta: null, segments: cuts.slice(0, -1).map((at, i) => ({ id: `s${i + 1}`, clipId: `c${i % 6}`, in: 0, out: r(cuts[i + 1] - at) })), text } as unknown as Edl);
// The cut the real remake came back with on 2026-12-23 (build b2eae52a): 9 shots, 37.1 s, 7 of the script's 9 lines.
const remake = (text: EdlText[]) => cutOf([0, 4, 5.6, 9.6, 14.1, 18.9, 22.1, 27.1, 32.1, 37.1], text);
const seven = [
  line("t1", 0, 4, "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.", { role: "opening" }),
  line("t2", 4, 8.38, "Christmas Eve\n+ Christmas Day"),
  line("t3", 8.8, 11.18, "Every guest gets a special holiday surprise 🎁"),
  line("t4", 11.6, 14.38, "Pizza. Pasta. Stromboli."),
  line("t5", 14.55, 17.28, "Made fresh in Hermitage"),
  line("t6", 17.28, 23.19, "Need catering? There's still time."),
  line("t7", 24.28, 26.33, "Salvo's Pizza & Pasta, Hermitage"),
];
const CALL = "Call today to place your holiday order 📞", MERRY = "Merry Christmas from our family to yours 🎄";
const q = (l: string) => `\u201c${l}\u201d`;
const NOT = (l: string, whose = "your") => `Not on screen from ${whose} script: ${l}.`;
const mine = { prompt: script, guide };
const two = (a: string, b: string) => `1. 0 to 5s\nFilm: A pizza.\nOn screen: "${a}"\n\n2. 5 to 10s\nFilm: A box.\nOn screen: "${b}"\n`;
const states = (edl: Edl, s: string) => scriptLineStates(edl, s).map((x) => x.state);

describe("a script's lines that are not on the cut are named", () => {
  it("names the two lines the real remake lacked, and the one the live make lacked", () => {
    expect(scriptLinesNamed(remake(seven), mine)).toEqual([NOT(`${q(CALL)}, ${q(MERRY)}`)]);
    expect(scriptLinesNamed(remake([...seven, line("t8", 33.4, 37, MERRY)]), mine)).toEqual([NOT(q(CALL))]);
  });

  it("says nothing when every line is on, whatever its punctuation, case, line breaks or emoji", () => {
    const all = [...seven, line("t8", 30, 33, "Call today to place your holiday order"), line("t9", 33.2, 37, "MERRY CHRISTMAS from our family\nto yours")];
    expect(scriptLinesNamed(remake(all), mine)).toEqual([]);
  });

  it("says \u201cthe script\u201d when the script is SOCIA's fuller version of what the person typed", () => {
    expect(scriptLinesNamed(remake(seven), { prompt: "Make our holiday video.", expanded: script, guide })).toEqual([NOT(`${q(CALL)}, ${q(MERRY)}`, "the")]);
  });

  it("says nothing for a cut that does not follow a script, has no brief, or whose text is not a timed script", () => {
    expect(scriptLinesNamed(remake(seven), { prompt: script, guide: "Make it warm." })).toEqual([]);
    expect(scriptLinesNamed(remake(seven), null)).toEqual([]);
    expect(scriptLinesNamed(remake(seven), { prompt: "Make a 20 second video about our pizza.", guide })).toEqual([]);
    expect(scriptLineStates(remake(seven), "Make a 20 second video.")).toEqual([]);
  });

  it("never changes the cut: the same text, times and order go out as came in", () => {
    const edl = remake([...seven, line("p1", 27, 29, "Our own words", { byPerson: true })]);
    const before = JSON.stringify(edl);
    scriptLinesNamed(edl, mine);
    scriptLineStates(edl, script);
    expect(JSON.stringify(edl)).toBe(before);
  });

  it("says what the person can do truthfully when the video has no room, or room for fewer lines than are missing", () => {
    const filler = (n: number) => Array.from({ length: n }, (_, i) => line(`x${i}`, 26.4 + i * 0.5, 26.8 + i * 0.5, `Extra ${i}`));
    const lead = `Not on screen from your script: ${q(CALL)}, ${q(MERRY)}.`;
    expect(scriptLinesNamed(remake([...seven, ...filler(5)]), mine)).toEqual([`${lead} The video already has 12 lines of text, the most it holds, so one has to come off for each line you add in the editor, under Words.`]);
    expect(scriptLinesNamed(remake([...seven, ...filler(4)]), mine)).toEqual([`${lead} The video holds 12 lines of text and has 11, so there is room for only 1 more in the editor, under Words.`]);
    expect(scriptLinesNamed(remake([...seven, ...filler(3)]), mine)).toEqual([lead]);
  });

  it("only names a missing line, whatever its length or emoji: nothing is said about typing it in", () => {
    for (const l of ["Order today for the holidays and get a free tray of garlic knots with every large pizza you pick up", "Bring the whole family in this Christmas Eve for dinner, and dessert is on us all night", "Merry Christmas from all of us at the pizza shop in Hermitage, see you soon 🎄🎁🍕", "Open late"]) {
      expect(scriptLinesNamed(cutOf([0, 5, 10], [line("t2", 6, 9, "Bye now")]), { prompt: two(l, "Bye now"), guide })).toEqual([NOT(q(l))]);
    }
  });

  it("reads SOCIA's fuller version when the person's own text has timed beats but no on-screen lines", () => {
    const bare = "1. 0 to 5s\nFilm: A pizza.\n\n2. 5 to 10s\nFilm: A box.\n";
    expect(scriptLinesNamed(cutOf([0, 5, 10], []), { prompt: bare, expanded: two("Open late", "Bye now"), guide })).toEqual([NOT(`${q("Open late")}, ${q("Bye now")}`, "the")]);
    expect(scriptLinesNamed(cutOf([0, 5, 10], []), { prompt: bare, expanded: null, guide })).toEqual([]);
  });
});

describe("which lines count as on the cut", () => {
  it("keeps what the person typed out of it: a line they reworded is named as close, a line they dropped as not on screen, and nothing is put back", () => {
    const edl = remake([...seven, line("t8", 30, 33, "Call now to place your holiday order")]);
    const before = JSON.stringify(edl);
    expect(scriptLinesNamed(edl, mine)).toEqual([`Not word for word on screen from your script, but a line close to it is: ${q(CALL)}.`, NOT(q(MERRY))]);
    expect(JSON.stringify(edl)).toBe(before);
  });

  it("calls a line close only when a line on during its beat shares most of its words", () => {
    const s = two("Large pasta is $12 today", "Bye now");
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "Large salad is $9 today"), line("t2", 6, 9, "Bye now")]), s)).toEqual(["close", "on"]);
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "Fresh salad daily"), line("t2", 6, 9, "Bye now")]), s)).toEqual(["off", "on"]);
    // The close line is on in the other beat only: the script's line is not on screen.
    expect(states(cutOf([0, 5, 10], [line("t1", 6, 7.4, "Large salad is $9 today"), line("t2", 7.6, 9, "Bye now")]), s)).toEqual(["off", "on"]);
  });

  it("names a line that is cut short on screen, marked shortened or cut off at 60 letters or more", () => {
    const long = "Order today for the holidays and get a free tray of garlic knots with every large pizza you pick up";
    const s = two(long, "Every guest gets a special holiday surprise");
    const edl = cutOf([0, 5, 10], [line("t1", 1, 4, long.slice(0, 74)), line("t2", 6, 9, "Every guest", { shortened: true })]);
    expect(states(edl, s)).toEqual(["short", "short"]);
    expect(scriptLinesNamed(edl, { prompt: s, guide })).toEqual([`Cut short on screen: ${q(long)}, ${q("Every guest gets a special holiday surprise")}.`]);
    // Shown whole inside another layer as well: it is on, not cut short.
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "Every guest", { shortened: true }), line("t2", 6, 9, "Tonight every guest gets a special holiday surprise")]), s)).toEqual(["off", "on"]);
    // A short beginning that is not marked shortened is another line.
    expect(states(cutOf([0, 5, 10], [line("t2", 6, 9, "Every guest")]), s)).toEqual(["off", "off"]);
  });

  it("gives a line's own layer to that line, not to a longer line that starts the same way", () => {
    const a = "Fresh pizza daily from our oven", b = "Fresh pizza daily from our oven to your table tonight";
    expect(states(cutOf([0, 5, 10], [line("t1", 6, 9, a, { shortened: true })]), two(a, b))).toEqual(["on", "off"]);
  });

  it("matches whole words: a short line is not on because its letters sit inside another word or a longer script line", () => {
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "Wholesale pizza boxes"), line("t2", 6, 9, "Fresh pizza daily")]), two("Sale", "Fresh pizza daily"))).toEqual(["off", "on"]);
    expect(states(cutOf([0, 5, 10], [line("t2", 6, 9, "Christmas Eve + Christmas Day")]), two("Christmas Eve", "Christmas Eve + Christmas Day"))).toEqual(["off", "on"]);
  });

  it("takes lines merged into one layer as on, wherever in the video the layer is", () => {
    const merged = [...seven.slice(0, 3), ...seven.slice(5), line("t8", 28, 30, "Pizza. Pasta. Stromboli.\nMade fresh in Hermitage"), line("t9", 30.2, 33, CALL), line("t10", 33.2, 37, MERRY)];
    expect(scriptLinesNamed(remake(merged), mine)).toEqual([]);
  });

  it("looks for a line the script uses twice once per use, and says which time is missing", () => {
    const s = two("Open late", "Open late");
    expect(scriptLinesNamed(cutOf([0, 5, 10], [line("t1", 6, 9, "Open late")]), { prompt: s, guide })).toEqual([NOT(`${q("Open late")} (the 1st of 2 times)`)]);
    expect(scriptLinesNamed(cutOf([0, 5, 10], [line("t1", 1, 4, "Open late")]), { prompt: s, guide })).toEqual([NOT(`${q("Open late")} (the 2nd of 2 times)`)]);
    expect(scriptLinesNamed(cutOf([0, 5, 10], [line("t1", 1, 4, "Open late"), line("t2", 6, 9, "OPEN LATE!")]), { prompt: s, guide })).toEqual([]);
    // One longer layer that holds the words covers one use, not both.
    const m = two("Merry Christmas", "Merry Christmas");
    expect(states(cutOf([0, 5, 10], [line("t1", 4, 6, "Merry Christmas from all of us")]), m)).toEqual(["on", "off"]);
  });

  it("reads numbers, money and percent signs exactly, and an accent the same however it is stored", () => {
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "$150 slices"), line("t2", 6, 9, "$50 off")]), two("$1.50 slices", "50% off"))).toEqual(["off", "off"]);
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "Large pasta $1250"), line("t2", 6, 9, "1,000 pies sold")]), two("Large pasta $12.50", "1,000 pies sold!"))).toEqual(["close", "on"]);
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "$1.50 slices."), line("t2", 6, 9, "50% OFF")]), two("$1.50 slices", "50% off"))).toEqual(["on", "on"]);
    expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, "Cafe\u0301 open"), line("t2", 6, 9, "Bye now")]), two("Caf\u00e9 open", "Bye now"))).toEqual(["on", "on"]);
  });

  it("tells numbers joined by a sign apart, and takes spacing and listing commas as the same", () => {
    const off = (a: string, b: string) => expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, b), line("t2", 6, 9, "Bye now")]), two(a, "Bye now"))[0], `${a} / ${b}`).not.toBe("on");
    const on = (a: string, b: string) => expect(states(cutOf([0, 5, 10], [line("t1", 1, 4, b), line("t2", 6, 9, "Bye now")]), two(a, "Bye now"))[0], `${a} / ${b}`).toBe("on");
    for (const [a, b] of [["1/2 price pizza", "12 price pizza"], ["Slices $5-10", "Slices $510"], ["Open till 5:30", "Open till 530"], ["Save .50 today", "Save 50 today"], ["5+ years", "5 years"], ["Open 24/7", "Open 247"], ["Open 9-5", "Open 95"], ["Slices $.50", "Slices $50"], ["Buy 2+1", "Buy 21"], ["1,000 sold", "1000 sold"], ["Now here", "Nowhere"]]) off(a, b);
    for (const [a, b] of [["Pick 7,8,9", "Pick 7, 8, 9"], ["5% off", "5 % off"], ["Open till 5:30pm", "Open till 5:30 PM."], ["Open 9-5", "Open 9\u20135!"], ["Slices $ 5", "slices $5"], ["Since 1985.", "Since 1985"], ["Salvo\u2019s to-go", "Salvo's to go"], ["24/7", "24/7 🎄"]]) on(a, b);
  });

  it("says it of several lines in the plural when lines close to them are on", () => {
    const s = two("Large pasta is $12 today", "Fresh garlic knots every day");
    const edl = cutOf([0, 5, 10], [line("t1", 1, 4, "Large salad is $9 today"), line("t2", 6, 9, "Fresh garlic bread every day")]);
    expect(scriptLinesNamed(edl, { prompt: s, guide })).toEqual([`Not word for word on screen from your script, but lines close to them are: ${q("Large pasta is $12 today")}, ${q("Fresh garlic knots every day")}.`]);
  });

  it("looks for and names a line that is only emoji", () => {
    const s = two("🎄🎄🎄", "Bye now");
    expect(scriptLinesNamed(cutOf([0, 5, 10], [line("t2", 6, 9, "Bye now")]), { prompt: s, guide })).toEqual([NOT(q("🎄🎄🎄"))]);
    expect(scriptLinesNamed(cutOf([0, 5, 10], [line("t1", 1, 4, "🎄🎄🎄"), line("t2", 6, 9, "Bye now")]), { prompt: s, guide })).toEqual([]);
  });
});

describe("over many cuts", () => {
  let seed = 20261225;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const lines = [seven[0].text, "Christmas Eve + Christmas Day", seven[2].text, seven[3].text, seven[4].text, seven[5].text, seven[6].text, CALL, MERRY];
  const norm = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");

  it("every line of the script has one standing, a line called on has its words on a layer, a line called off has them on none, and each is named once", () => {
    for (let run = 0; run < 3000; run++) {
      const total = r(12 + rnd() * 30);
      const text: EdlText[] = [];
      lines.forEach((t, i) => {
        const p = rnd();
        if (p < 0.35) return;
        const at = r(rnd() * (total - 2));
        const shown = p < 0.45 ? t.split(" ").slice(0, 3).join(" ") + " and more" : p < 0.55 ? `${t} tonight` : t;
        text.push(line(`t${i}`, at, r(at + 1 + rnd() * 3), shown, rnd() < 0.2 ? { byPerson: true } : {}));
      });
      const edl = cutOf([0, r(total / 2), total], text);
      const before = JSON.stringify(edl);
      const got = scriptLineStates(edl, script);
      expect(got.map((s) => s.line), `run ${run}`).toEqual(lines.map((l, i) => (i === 1 ? "Christmas Eve + Christmas Day" : l)));
      for (const s of got) {
        const has = text.some((t) => ` ${norm(t.text)} `.includes(` ${norm(s.line)} `));
        if (s.state === "on") expect(has, `run ${run}: ${s.line} called on`).toBe(true);
        if (s.state === "off" || s.state === "close") expect(has, `run ${run}: ${s.line} called ${s.state}`).toBe(false);
      }
      const notes = scriptLinesNamed(edl, mine).join("\n");
      for (const s of got) expect(notes.split(q(s.line)).length - 1, `run ${run}: ${s.line} named`).toBe(s.state === "on" ? 0 : 1);
      expect(JSON.stringify(edl)).toBe(before);
    }
  }, 60_000);
});

describe("the make screen", () => {
  it("names the lines from the video as rendered, after SOCIA's own review of it, and shows them outside the closed section; the request check names nothing", () => {
    const strip = (f: string) => readFileSync(join(__dirname, f), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    const src = strip("../../components/studio/QuickEdit.tsx");
    const at = (s: string) => { const i = src.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    // `kept` is the cut the review hands back and the one that is rendered.
    expect(at("await renderReviewed(")).toBeLessThan(at("kept = r.edl;"));
    expect(at("kept = r.edl;")).toBeLessThan(at("missing: scriptLinesNamed(kept, kept.brief)"));
    expect(at("result.missing.map(")).toBeLessThan(at("<summary>What SOCIA did</summary>"));
    expect(strip("../../app/api/studio/builds/[id]/check/route.ts")).not.toContain("scriptLinesNamed");
  });
});
