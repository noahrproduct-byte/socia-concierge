// The comparison table's category rows stick right under its plan header, whose height follows its text: a line
// more with the first-visit offer, names that wrap, another font size. It is measured and kept on the table's
// wrapper as --pr-head-h (app/pricing/pricing.css). Until then the category rows don't stick at all.

/** Keep --pr-head-h at the header row's height. Returns what stops it. */
export function followHeadHeight(wrap: HTMLElement, row: HTMLTableRowElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  // Rounded down, and a pixel less: the table's collapsed 1px line between the two rows is painted by neither once
  // they stick, so without it a scrolling row shows through there. The category row's edge is under the header instead.
  const measure = () => wrap.style.setProperty("--pr-head-h", `${Math.floor(row.getBoundingClientRect().height) - 1}px`);
  const ro = new ResizeObserver(measure);
  for (const cell of Array.from(row.cells)) ro.observe(cell, { box: "border-box" });
  measure();
  return () => ro.disconnect();
}

/** Keep --pr-scroll-x at how far the table is scrolled sideways: a pinned label whose note is open is held there by it. Returns what stops it. */
export function followSideways(wrap: HTMLElement): () => void {
  // A phone's bounce past the edge goes below zero; the label doesn't.
  const keep = () => wrap.style.setProperty("--pr-scroll-x", `${Math.max(0, wrap.scrollLeft)}px`);
  wrap.addEventListener("scroll", keep, { passive: true });
  keep();
  return () => wrap.removeEventListener("scroll", keep);
}
