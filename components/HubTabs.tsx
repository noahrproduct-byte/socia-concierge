"use client";

// The pages inside the destination that is open (Home: Overview, Analytics,
// Weekly roundup, Reports). One row, the same place on every page, kept by
// the shell so it stays put while the page under it changes. Links, so each
// page keeps its address and Back works. Nothing on Settings or admin pages.

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HUBS, activeHub, activeNavKey, hubPages } from "@/lib/nav";

export default function HubTabs() {
  const pathname = usePathname();
  const hub = activeHub(pathname);
  const active = activeNavKey(pathname);
  const row = useRef<HTMLElement>(null);

  // On a phone the row can be wider than the screen: keep the open tab in view.
  useEffect(() => {
    const el = row.current;
    const tab = el?.querySelector<HTMLElement>("[data-current]");
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
  }, [active]);

  if (!hub) return null;
  return (
    <nav ref={row} className="s-hubtabs" aria-label={HUBS.find((h) => h.key === hub)?.label}>
      {hubPages(hub).map((p) => (
        <Link
          key={p.key}
          href={p.href}
          className="s-hubtab"
          aria-current={active === p.key ? (pathname === p.path ? "page" : "true") : undefined}
          data-current={active === p.key || undefined}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
