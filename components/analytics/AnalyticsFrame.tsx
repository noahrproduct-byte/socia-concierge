"use client";

// The parts of Analytics that are the same on every platform: the controls row
// (account, date range, Export, Ask SOCIA), the section tabs, and the section
// state they share. AnalyticsShell renders them once, above whichever
// platform's panel is open, so switching platform changes the data and never
// the interface. Panels read the open section with useAnalyticsSection().

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Download, Info } from "lucide-react";
import { askSocia } from "@/lib/ask";
import { SECTIONS, sectionFromHash, type Capability, type SectionId } from "@/lib/analyticsSections";
import AccountSwitcher from "../AccountSwitcher";
import DateRangeSelector from "../DateRangeSelector";
import Mounted from "../ov/Mounted";

/** What a number shows when the platform didn't report it (standard: a dash with the reason, never a zero). */
export const NOT_REPORTED = "\u2014";

type Ctx = { section: SectionId; setSection: (s: SectionId) => void };
const SectionCtx = createContext<Ctx | null>(null);

/** Holds the open section, kept in the URL hash (#content, #times…). */
export function AnalyticsSectionProvider({ children }: { children: ReactNode }) {
  const [section, setState] = useState<SectionId>("overview");
  useEffect(() => {
    const s = sectionFromHash(window.location.hash);
    if (s) setState(s);
    if (window.location.hash === "#posts") setTimeout(() => document.getElementById("posts")?.scrollIntoView({ behavior: "smooth" }), 50);
  }, []);
  const setSection = useCallback((s: SectionId) => {
    setState(s);
    try {
      history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${s}`);
    } catch {
      /* no history (sandbox): state still switches */
    }
  }, []);
  return <SectionCtx.Provider value={{ section, setSection }}>{children}</SectionCtx.Provider>;
}

/** The open section. Outside the provider (a panel rendered on its own) it falls back to local state. */
export function useAnalyticsSection(): Ctx {
  const ctx = useContext(SectionCtx);
  const [local, setLocal] = useState<SectionId>("overview");
  return ctx ?? { section: local, setSection: setLocal };
}

/** The controls row, identical on every platform. */
export function AnalyticsControls({ maxDays, rangeDays }: { maxDays?: number; rangeDays: number }) {
  return (
    <header className="dv-head av-controls">
      <div className="dv-head-actions">
        <Mounted fallback={<span className="ov-ctl-ph" aria-hidden />}>
          <AccountSwitcher />
          <DateRangeSelector maxDays={maxDays} />
        </Mounted>
        <a href="/api/export" download className="ov-btn ghost" title="Download your account data as a file"><Download size={14} /> Export</a>
        <button type="button" className="ov-btn primary" onClick={() => askSocia({ context: { page: "analytics", range: String(rangeDays) } })}>Ask SOCIA</button>
      </div>
    </header>
  );
}

/** The section tabs, identical on every platform. */
export function SectionTabs() {
  const { section, setSection } = useAnalyticsSection();
  return (
    <nav className="av-tabs" aria-label="Analytics sections">
      {SECTIONS.map((s) => (
        <button key={s.id} type="button" className={section === s.id ? "on" : ""} aria-current={section === s.id ? "true" : undefined} onClick={() => setSection(s.id)}>{s.label}</button>
      ))}
    </nav>
  );
}

/** A section, or part of one, the platform can't fill: what's missing and why. Never zeros. */
export function PlatformLimit({ title, cap, platformName }: { title: string; cap: Capability; platformName: string }) {
  return (
    <section className="ov-card pa-limit" aria-label={`${title}: not available from ${platformName}`}>
      <div className="ov-card-head"><h2><Info size={15} /> {title}</h2></div>
      <div className="ov-empty"><b>Not available from {platformName}</b><p>{cap.note}</p></div>
    </section>
  );
}
