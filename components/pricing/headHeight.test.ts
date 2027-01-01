// The comparison table's stuck rows: the category row sits under the plan header at the height it really has, and on
// a phone nothing paints over the header. What a browser makes of it is checked by hand; this holds the rules.
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { followHeadHeight, followNoteRoom, followSideways, opensBelow } from "./headHeight";

afterEach(() => { vi.unstubAllGlobals(); });

function table(height: number) {
  const set = new Map<string, string>();
  const state = { height, resized: () => {}, watched: [] as unknown[], stopped: false };
  vi.stubGlobal("ResizeObserver", class {
    constructor(f: () => void) { state.resized = f; }
    observe(x: unknown) { state.watched.push(x); }
    disconnect() { state.stopped = true; }
  });
  const wrap = { style: { setProperty: (k: string, v: string) => set.set(k, v) } } as unknown as HTMLElement;
  const row = { cells: ["feature", "free", "pro"], getBoundingClientRect: () => ({ height: state.height }) } as unknown as HTMLTableRowElement;
  return { set, state, wrap, row };
}

it("keeps the header's real height, also after it grows, less the 1px line between the rows: no gap for a row to show through", () => {
  const t = table(69.5);
  const stop = followHeadHeight(t.wrap, t.row);
  expect(t.set.get("--pr-head-h")).toBe("68px");
  expect(t.state.watched).toEqual(["feature", "free", "pro"]);
  t.state.height = 89.5; t.state.resized();
  expect(t.set.get("--pr-head-h")).toBe("88px");
  // At any height the category row starts at least that line, and at most a pixel more, under the header's edge.
  for (let h = 60; h < 62; h += 0.05) {
    t.state.height = h; t.state.resized();
    const under = h - parseFloat(t.set.get("--pr-head-h")!);
    expect(under).toBeGreaterThanOrEqual(1);
    expect(under).toBeLessThan(2);
  }
  stop();
  expect(t.state.stopped).toBe(true);
});
it("keeps how far the table is scrolled sideways, never less than nothing", () => {
  const set = new Map<string, string>();
  let scrolled: (() => void) | null = null;
  const wrap = { scrollLeft: 0, style: { setProperty: (k: string, v: string) => set.set(k, v) }, addEventListener: (_: string, f: () => void) => { scrolled = f; }, removeEventListener: (_: string, f: () => void) => { if (scrolled === f) scrolled = null; } };
  const stop = followSideways(wrap as unknown as HTMLElement);
  expect(set.get("--pr-scroll-x")).toBe("0px");
  for (const [x, kept] of [[150, "150px"], [-30, "0px"]] as const) { wrap.scrollLeft = x; scrolled!(); expect(set.get("--pr-scroll-x")).toBe(kept); }
  stop();
  expect(scrolled).toBeNull();
});

const css = readFileSync(new URL("../../app/pricing/pricing.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Every body of the rules with exactly this selector, joined. */
const rule = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === selector).map((m) => m[2]).join(";");
const layer = (selector: string) => Number(/z-index:\s*(\d+)/.exec(rule(selector))?.[1]);

it("the category row's place is that height in every state, with no number of its own", () => {
  expect(rule(".pr-table .pr-cat th")).toMatch(/top:\s*var\(--pr-head-h\)/);
  expect(css.match(/\.pr-cat th\s*\{/g)).toHaveLength(1);
});
it("labels don't cover the category row or the plan header; the header covers the category row, its corner the header", () => {
  const order = ['.pr-table tbody th[scope="row"]', ".pr-table .pr-cat th", ".pr-table thead th", ".pr-table thead th.pr-th-feature"].map(layer);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(order).size).toBe(4);
  // The old phone rule matched the header and the category row too, and put them level with the labels.
  expect(css).not.toMatch(/th:first-child/);
});
it("an open note is above all of them, and its label isn't: the label makes no layer while the note is open", () => {
  const open = '.pr-table tbody th[scope="row"]:has(.pr-tip:hover, .pr-tip:focus)';
  expect(rule(open)).toMatch(/z-index:\s*auto/);
  // Sticky would be a layer whatever its z-index, and hold the note in it. The label keeps its place by the offset.
  expect(rule(open)).toMatch(/position:\s*relative;\s*left:\s*var\(--pr-scroll-x, 0px\)/);
  expect(rule(open)).not.toMatch(/transform|opacity|filter|isolation|contain|will-change/);
  // Nothing between the label and the note is a layer either.
  for (const between of [".pr-row-label", ".pr-tip"]) expect(rule(between)).not.toMatch(/z-index|transform|opacity|filter|isolation/);
  expect(layer(".pr-tip-bubble")).toBeGreaterThan(layer(".pr-table thead th.pr-th-feature"));
});

it("opens a note below its label only where above would cut it and below shows more of it", () => {
  // Room above for the note and its gap: above, whatever is below.
  expect(opensBelow(106, 500, 98)).toBe(false);
  expect(opensBelow(300, 0, 114)).toBe(false);
  // Too little above, all of it fits below: below.
  expect(opensBelow(105.9, 400, 98)).toBe(true);
  expect(opensBelow(0, 60, 40)).toBe(true);
  // A short table (a phone held sideways): fits neither way, so the side that loses less. Above loses 17px here, below 80.
  expect(opensBelow(106, 43, 115)).toBe(false);
  expect(opensBelow(40, 90, 115)).toBe(true);
  // Never worse than opening above: below is chosen only with more room than above.
  for (let above = 0; above < 130; above += 7) for (let below = 0; below < 130; below += 7) {
    if (opensBelow(above, below, 115)) expect(below).toBeGreaterThan(above);
  }
});
it("decides where a note opens each time it is pointed at or focused, and stops when told", () => {
  const heard = new Map<string, (e: Event) => void>();
  const wrap = {
    clientHeight: 500,
    getBoundingClientRect: () => ({ top: 200 }),
    addEventListener: (k: string, f: (e: Event) => void) => heard.set(k, f),
    removeEventListener: (k: string) => heard.delete(k),
  } as unknown as HTMLElement;
  const stop = followNoteRoom(wrap);
  expect([...heard.keys()].sort()).toEqual(["focusin", "pointerover"]);
  const attrs = new Set<string>();
  const row = (labelTop: number, noteHeight: number) => {
    const label = { getBoundingClientRect: () => ({ top: labelTop, bottom: labelTop + 20 }) };
    const tip = {
      querySelector: () => ({ offsetHeight: noteHeight }),
      closest: (q: string) => (q === ".pr-row-label" ? label : null),
      setAttribute: (k: string) => attrs.add(k),
      removeAttribute: (k: string) => attrs.delete(k),
    };
    return { target: { closest: (q: string) => (q === ".pr-tip" ? tip : null) } } as unknown as Event;
  };
  // 106px of header and category row above the label: a 98px note fits, a 114px one does not.
  heard.get("pointerover")!(row(306, 114));
  expect(attrs.has("data-below")).toBe(true);
  heard.get("focusin")!(row(306, 98));
  expect(attrs.has("data-below")).toBe(false);
  // A short table with less room below the label than above it: the note stays above.
  Object.assign(wrap, { clientHeight: 170 });
  heard.get("pointerover")!(row(306, 114));
  expect(attrs.has("data-below")).toBe(false);
  // Anything that is not a note is left alone.
  heard.get("pointerover")!({ target: { closest: () => null } } as unknown as Event);
  expect(attrs.size).toBe(0);
  stop();
  expect(heard.size).toBe(0);
});
it("has the rule for a note that opens below before the rule that shows it, so an open note is never left shifted", () => {
  const css = readFileSync("app/pricing/pricing.css", "utf8");
  const below = css.indexOf(".pr-tip[data-below] .pr-tip-bubble { bottom: auto; top: calc(100% + 8px);");
  const open = css.indexOf(".pr-tip:hover .pr-tip-bubble, .pr-tip:focus-visible .pr-tip-bubble");
  expect(below).toBeGreaterThan(-1);
  expect(open).toBeGreaterThan(below);
});
