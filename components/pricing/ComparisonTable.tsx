"use client";

// The plan comparison table, generated from lib/pricingTable.ts. Interactive
// but restrained: the plan header row sticks while you scroll, categories
// collapse, rows highlight on hover, and a note becomes a small tooltip rather
// than clutter. Below 760px the wrapper scrolls sideways with the feature
// column pinned, so four columns stay readable on a phone. The prices and the
// monthly credits come from the same source as the cards above (visitOfferClock.ts),
// never from the device's date or from when the module was loaded.

import { YEARLY_ON_SALE, YEARLY_PER_MONTH, money } from "@/lib/yearly";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Info } from "lucide-react";
import { PLANS, SALE_ORDER, formatPrice, type PlanId } from "@/lib/plans";
import { COMPARISON, type Cell } from "@/lib/pricingTable";
import { OFFER_MONTHS, centsText } from "@/lib/visitOffer";
import { usdText, STANDARD_PRICE } from "@/lib/launch";
import { followHeadHeight, followNoteRoom, followSideways } from "./headHeight";
import { useShownCredits } from "./Launch";
import { useShownPrice } from "./visitOfferClock";

function CellView({ cell }: { cell: Cell }) {
  switch (cell.kind) {
    case "yes":
      return <span className="pr-yes"><Check size={15} aria-hidden /><span className="pr-sr">Included</span></span>;
    case "no":
      return <span className="pr-no" aria-label="Not included">–</span>;
    case "soon":
      return <span className="pr-soon">Soon</span>;
    case "text":
      return <span className="pr-cell-text">{cell.text}</span>;
  }
}

/** A plan's price, as its card shows it now. */
function HeadPrice({ plan }: { plan: PlanId }) {
  const price = useShownPrice();
  if (plan === "free") return <span className="pr-th-price">{formatPrice(PLANS.free)}/mo</span>;
  const { cents, kind } = price(plan);
  return (
    <>
      <span className="pr-th-price">{centsText(cents)}/mo{kind === "offer" && ` for ${OFFER_MONTHS} months`}{YEARLY_ON_SALE && <> or {money(YEARLY_PER_MONTH[plan])}/mo yearly</>}</span>
      {kind === "offer" && <span className="pr-th-price pr-th-then">then {usdText(STANDARD_PRICE[plan])}/mo</span>}
    </>
  );
}

/** A plan's monthly credits for that price, and what follows the first-visit offer's months. */
function MonthlyCredits({ plan }: { plan: PlanId }) {
  const { now, later } = useShownCredits()(plan);
  const n = (x: number) => x.toLocaleString("en-US");
  return <CellView cell={{ kind: "text", text: later === now ? n(now) : `${n(now)} for ${OFFER_MONTHS} months, then ${n(later)}` }} />;
}

export default function ComparisonTable() {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (cat: string) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  const wrap = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLTableRowElement>(null);
  useEffect(() => (wrap.current && head.current ? followHeadHeight(wrap.current, head.current) : undefined), []);
  useEffect(() => (wrap.current ? followSideways(wrap.current) : undefined), []);
  useEffect(() => (wrap.current ? followNoteRoom(wrap.current) : undefined), []);

  return (
    <>
      <p className="pr-scroll-hint">Swipe sideways to compare every plan.</p>
    <div className="pr-table-wrap" ref={wrap}>
      <table className="pr-table">
        <thead>
          <tr ref={head}>
            <th scope="col" className="pr-th-feature">Feature</th>
            {SALE_ORDER.map((id) => (
              <th key={id} scope="col" className={PLANS[id].popular ? "popular" : undefined}>
                <span className="pr-th-name">{PLANS[id].name}</span>
                <HeadPrice plan={id} />
              </th>
            ))}
          </tr>
        </thead>
        {COMPARISON.map((cat) => {
          const isCollapsed = collapsed.has(cat.category);
          return (
            <tbody key={cat.category} className={isCollapsed ? "collapsed" : undefined}>
              <tr className="pr-cat">
                <th scope="colgroup" colSpan={SALE_ORDER.length + 1}>
                  <button type="button" className="pr-cat-btn" aria-expanded={!isCollapsed} onClick={() => toggle(cat.category)}>
                    <ChevronDown size={15} className="pr-cat-chev" aria-hidden />
                    {cat.category}
                    <span className="pr-cat-count">{cat.rows.length}</span>
                  </button>
                </th>
              </tr>
              {!isCollapsed && cat.rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">
                    <span className="pr-row-label">
                      {row.label}
                      {row.note && (
                        <span className="pr-tip" tabIndex={0} role="note" aria-label={row.note}>
                          <Info size={13} aria-hidden />
                          <span className="pr-tip-bubble">{row.note}</span>
                        </span>
                      )}
                    </span>
                  </th>
                  {SALE_ORDER.map((id) => (
                    <td key={id} className={PLANS[id].popular ? "popular" : undefined}>
                      {row.monthlyCredits ? <MonthlyCredits plan={id} /> : <CellView cell={row.cells[id]} />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
    </>
  );
}
