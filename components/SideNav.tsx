"use client";

// The section links. HeadNav is the floating dock's navigation: the five
// destinations (lib/nav.ts) linked directly, no menus, with one selection
// surface that glides to the current one and takes its width. TabBar is the
// same five on phones, pinned to the bottom of the screen. The pages inside a
// destination are components/HubTabs.tsx. SheetNav is the phone sheet's short
// list: search, Settings and Help. The shell lives in a layout that stays
// mounted across navigations, so what is current is derived from the URL here.

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clapperboard, House, Inbox, LifeBuoy, Search, Settings, TrendingUp, type LucideIcon } from "lucide-react";
import { HELP, HUBS, activeHub, hubHref, type HubKey } from "@/lib/nav";

/** Every destination has its icon by type, so a new one can't reach the tab bar without one. */
export const HUB_ICONS: Record<HubKey, LucideIcon> = {
  home: House,
  create: Clapperboard,
  plan: CalendarDays,
  inbox: Inbox,
  grow: TrendingUp,
};

/** The window event that opens the search palette (components/TopBar.tsx listens). */
export const OPEN_SEARCH = "socia:search";
export const openSearch = () => window.dispatchEvent(new CustomEvent(OPEN_SEARCH));

/** The dock's navigation: five direct links and one gliding selection surface. */
export function HeadNav() {
  const pathname = usePathname();
  const hub = activeHub(pathname);
  const root = useRef<HTMLElement>(null);
  const items = useRef<Record<string, HTMLElement | null>>({});
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  // Transitions switch on after the first placement, so the surface lands in
  // place on load and only glides when the person moves between sections.
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const place = () => {
      const el = hub ? items.current[hub] : null;
      setBox(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    };
    place();
    const frame = requestAnimationFrame(() => setReady(true));
    // Web fonts and zoom change the links' widths after the first measure.
    const ro = new ResizeObserver(place);
    if (root.current) ro.observe(root.current);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [hub]);

  return (
    <nav ref={root} className="s-hnav" aria-label="Main" data-ready={ready || undefined}>
      <span
        className="s-hnav-indicator"
        aria-hidden
        data-hidden={box ? undefined : ""}
        style={box ? { transform: `translateX(${box.x}px)`, width: box.w } : undefined}
      />
      <ul className="s-hnav-list">
        {HUBS.map((h) => (
          <li key={h.key}>
            <Link
              href={hubHref(h.key)}
              className="s-hnav-link"
              ref={(el) => {
                items.current[h.key] = el;
              }}
              // The current section; the tab row under it names the current page.
              aria-current={hub === h.key ? "true" : undefined}
              data-current={hub === h.key || undefined}
            >
              {h.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The five destinations on phones: a tab bar pinned to the bottom of the screen. */
export function TabBar() {
  const hub = activeHub(usePathname());
  return (
    <nav className="s-tabbar" aria-label="Main">
      {HUBS.map((h) => {
        const Icon = HUB_ICONS[h.key];
        return (
          <Link key={h.key} href={hubHref(h.key)} className="s-tab" aria-current={hub === h.key ? "true" : undefined} data-current={hub === h.key || undefined}>
            <Icon aria-hidden />
            <span>{h.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** What the phone sheet holds besides the brand and the account: search, Settings and Help. */
export function SheetNav() {
  const pathname = usePathname();
  return (
    <nav className="s-nav" aria-label="Account">
      <div className="s-nav-group">
        <button type="button" className="s-nav-item" onClick={openSearch}>
          <Search aria-hidden />
          <span>Search</span>
        </button>
        <Link href="/settings" className="s-nav-item" aria-current={pathname?.startsWith("/settings") ? "page" : undefined}>
          <Settings aria-hidden />
          <span>Settings</span>
        </Link>
        <Link href={HELP.href} className="s-nav-item">
          <LifeBuoy aria-hidden />
          <span>{HELP.label}</span>
        </Link>
      </div>
    </nav>
  );
}
