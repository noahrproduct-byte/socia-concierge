// The comparison table's category rows stick right under its plan header, whose height follows its text: a line
// more with the first-visit offer, names that wrap, another font size. It is measured and kept on the table's
// wrapper as --pr-head-h (app/pricing/pricing.css). Until then the category rows don't stick at all.

/** Keep --pr-head-h at the header row's height. Returns what stops it. */
export function followHeadHeight(wrap: HTMLElement, row: HTMLTableRowElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  // Rounded down: at most a hair of the category row is under the header, and no row shows through a gap between them.
  const measure = () => wrap.style.setProperty("--pr-head-h", `${Math.floor(row.getBoundingClientRect().height)}px`);
  const ro = new ResizeObserver(measure);
  for (const cell of Array.from(row.cells)) ro.observe(cell, { box: "border-box" });
  measure();
  return () => ro.disconnect();
}
