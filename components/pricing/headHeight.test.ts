// The comparison table's stuck rows: the category row sits under the plan header at the height it really has, and on
// a phone nothing paints over the header. What a browser makes of it is checked by hand; this holds the rules.
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { followHeadHeight } from "./headHeight";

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

it("keeps the header's real height, also after it grows, and never more than it: no gap for a row to show through", () => {
  const t = table(69.5);
  const stop = followHeadHeight(t.wrap, t.row);
  expect(t.set.get("--pr-head-h")).toBe("69px");
  expect(t.state.watched).toEqual(["feature", "free", "pro"]);
  t.state.height = 89.5; t.state.resized();
  expect(t.set.get("--pr-head-h")).toBe("89px");
  stop();
  expect(t.state.stopped).toBe(true);
});

const css = readFileSync(new URL("../../app/pricing/pricing.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Every body of the rules with exactly this selector, joined. */
const rule = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === selector).map((m) => m[2]).join(";");
const layer = (selector: string) => Number(/z-index:\s*(\d+)/.exec(rule(selector))?.[1]);

it("the category row's place is that height in every state, with no number of its own", () => {
  expect(rule(".pr-table .pr-cat th")).toMatch(/top:\s*var\(--pr-head-h\)/);
  expect(css.match(/\.pr-cat th\s*\{/g)).toHaveLength(1);
});
it("the layers, from the back: pinned labels, category row, plan header, its corner", () => {
  const order = ['.pr-table tbody th[scope="row"]', ".pr-table .pr-cat th", ".pr-table thead th", ".pr-table thead th.pr-th-feature"].map(layer);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(order).size).toBe(4);
  // The old phone rule matched the header and the category row too, and put them level with the labels.
  expect(css).not.toMatch(/th:first-child/);
});
