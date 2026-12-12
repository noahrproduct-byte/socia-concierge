"use client";

import { useState } from "react";
import { START_HREF, START_LABEL } from "@/lib/signups";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import FeaturesMenu, { MobileFeatures } from "@/components/marketing/FeaturesMenu";

// The homepage's top bar: brand, the Features menu, section links, log in and
// the one primary action. On phones the links fold into a menu under the bar.
// Other public pages (pricing, features) use it too, with the section links
// pointing home.

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#platforms", label: "Platforms" },
  { href: "/pricing", label: "Pricing" },
];

export default function HomeNav({ signedIn, current = "/" }: { signedIn: boolean; current?: string }) {
  const [open, setOpen] = useState(false);
  const links = LINKS.map((l) => ({ ...l, href: current !== "/" && l.href.startsWith("#") ? `/${l.href}` : l.href }));
  return (
    <header className="hm-nav">
      <div className="hm-wrap">
        <div className="hm-nav-in">
          <Link href="/" className="hm-brand" aria-label="SOCIA home">
            <BrandMark size={32} /> SOCIA
          </Link>
          <nav className="hm-nav-links" aria-label="Sections">
            <FeaturesMenu current={current} />
            {links.map((l) => (
              <Link key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="hm-nav-actions">
            {signedIn ? (
              <Link href="/dashboard" className="hm-btn hm-btn--primary hm-btn--sm">
                Open your dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className="hm-btn hm-btn--ghost hm-btn--sm">
                  Log in
                </Link>
                <Link href={START_HREF} className="hm-btn hm-btn--primary hm-btn--sm">
                  {START_LABEL}
                </Link>
              </>
            )}
            <button
              type="button"
              className="hm-nav-toggle"
              aria-expanded={open}
              aria-controls="hm-nav-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? <X aria-hidden /> : <Menu aria-hidden />}
            </button>
          </div>
        </div>
        <nav id="hm-nav-menu" className={`hm-nav-menu${open ? " is-open" : ""}`} aria-label="Sections" hidden={!open}>
          <MobileFeatures onNavigate={() => setOpen(false)} />
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined} onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          {!signedIn && (
            <Link href="/login" onClick={() => setOpen(false)}>
              Log in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
