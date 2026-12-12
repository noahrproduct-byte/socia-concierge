"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { FEATURES_PATH, MENU_GROUPS, featureBySlug, featureHref, type MarketingFeature } from "@/lib/marketing/features";
import FeatureIcon from "./FeatureIcon";
import "./mk.css";

// The Features item in the public top bar. On desktop a panel with the three
// groups opens on hover, click or the keyboard (Enter, Space or Down), and
// closes on Escape (focus back to the button), on a click outside, when focus
// leaves it, or when a link is followed. MobileFeatures is the same list
// inside the phone menu, as a disclosure.

const groups = MENU_GROUPS.map((g) => ({ title: g.title, items: g.slugs.map((s) => featureBySlug(s)).filter((f): f is MarketingFeature => !!f) }));

function Tag({ f }: { f: MarketingFeature }) {
  if (f.status === "coming_soon") return <i className="mk-tag is-soon">Coming soon</i>;
  if (f.status === "beta") return <i className="mk-tag">Beta</i>;
  return null;
}

export default function FeaturesMenu({ current }: { current?: string }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set when a mouse hover opened the panel, so the click that follows keeps it open instead of toggling it shut.
  const byHover = useRef(false);
  const id = useId();
  const onFeatures = current?.startsWith(FEATURES_PATH);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const links = () => Array.from(panel.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);

  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => links()[0]?.focus());
    }
  };

  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = links();
    const at = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    e.preventDefault();
    all[(at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
  };

  // Hover opens and closes only for a real mouse; touch taps use the click.
  const enter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    if (!open) byHover.current = true;
    setOpen(true);
  };
  const leave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    hoverTimer.current = setTimeout(() => {
      byHover.current = false;
      setOpen(false);
    }, 140);
  };

  return (
    <div
      ref={wrap}
      className="mk-menu"
      onPointerEnter={enter}
      onPointerLeave={leave}
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={`mk-menu-button${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-controls={id}
        aria-current={onFeatures ? "page" : undefined}
        onClick={() => {
          if (byHover.current) {
            byHover.current = false;
            setOpen(true);
          } else setOpen((o) => !o);
        }}
        onKeyDown={onButtonKey}
      >
        Features <ChevronDown aria-hidden width={14} height={14} strokeWidth={1.75} />
      </button>
      <div ref={panel} id={id} className="mk-panel" hidden={!open} onKeyDown={onPanelKey}>
        <div className="mk-panel-cols">
          {groups.map((g) => (
            <section key={g.title} aria-label={g.title}>
              <h2 className="mk-panel-title">{g.title}</h2>
              <ul>
                {g.items.map((f) => (
                  <li key={f.slug}>
                    <Link href={featureHref(f.slug)} className="mk-panel-link" onClick={() => setOpen(false)}>
                      <FeatureIcon name={f.icon} />
                      <span>
                        <b>
                          {f.name}
                          <Tag f={f} />
                        </b>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="mk-panel-foot">
          <p className="hm-small">Planning, research, video, publishing and analytics, in one SOCIA account.</p>
          <Link href={FEATURES_PATH} className="hm-btn hm-btn--outline hm-btn--sm" onClick={() => setOpen(false)}>
            Explore all features
          </Link>
        </div>
      </div>
    </div>
  );
}

/** The phone menu's Features section: a disclosure with the same three groups. */
export function MobileFeatures({ onNavigate }: { onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mk-mobile">
      <button type="button" className="mk-mobile-button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        Features <ChevronDown aria-hidden width={16} height={16} strokeWidth={1.75} />
      </button>
      <div id={id} hidden={!open} className="mk-mobile-list">
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h2 className="mk-panel-title">{g.title}</h2>
            <ul>
              {g.items.map((f) => (
                <li key={f.slug}>
                  <Link href={featureHref(f.slug)} onClick={onNavigate}>
                    <FeatureIcon name={f.icon} size={16} />
                    {f.name}
                    <Tag f={f} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Link href={FEATURES_PATH} className="mk-mobile-all" onClick={onNavigate}>
          Explore all features
        </Link>
      </div>
    </div>
  );
}
