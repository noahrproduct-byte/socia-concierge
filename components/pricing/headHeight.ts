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

/** The gap between a label and its note, as in app/pricing/pricing.css. */
const NOTE_GAP = 8;

/** Whether a note this tall opens under its label. Above is the rule. Below only where above would be cut by the
 *  table's top edge and below cuts less: all of it fits there, or (a short table) less of it is lost. */
export function opensBelow(roomAbove: number, roomBelow: number, noteHeight: number): boolean {
  const need = noteHeight + NOTE_GAP;
  if (roomAbove >= need) return false;
  return roomBelow > roomAbove;
}

/** A note opens above its label. Right under the stuck rows a long one would be cut by the table's top edge, so there
 *  it opens below (data-below, app/pricing/pricing.css) when that shows more of it. Decided each time a note is pointed at or focused. Returns what stops it. */
export function followNoteRoom(wrap: HTMLElement): () => void {
  const place = (e: Event) => {
    const tip = (e.target as Element | null)?.closest?.(".pr-tip") as HTMLElement | null;
    const note = tip?.querySelector<HTMLElement>(".pr-tip-bubble");
    const label = tip?.closest<HTMLElement>(".pr-row-label");
    if (!tip || !note || !label) return;
    // The table's own box is what cuts a note: from its top edge to the bottom of what it shows (less a scrollbar).
    const top = wrap.getBoundingClientRect().top;
    const at = label.getBoundingClientRect();
    const below = opensBelow(at.top - top, top + wrap.clientHeight - at.bottom, note.offsetHeight);
    if (below) tip.setAttribute("data-below", ""); else tip.removeAttribute("data-below");
  };
  wrap.addEventListener("pointerover", place, { passive: true });
  wrap.addEventListener("focusin", place);
  return () => { wrap.removeEventListener("pointerover", place); wrap.removeEventListener("focusin", place); };
}
