"use client";

import { useEffect, useState } from "react";
import { LAUNCH_GOAL, SUPPORTER_PERCENT_OFF, progressOf, spotsLeftText } from "@/lib/waitlist/launch";

// The road to 100: the real number of people on the waitlist, counted from the
// database (/api/waitlist/count), checked again every 20 seconds while the page
// is open and at once when someone joins here. When the number can't be read
// the counter is left out, never shown as zero.

export const COUNT_EVENT = "socia-waitlist-count";

/** The live total, starting from the server's number. */
export function useWaitlistTotal(initial: number | null): number | null {
  const [total, setTotal] = useState<number | null>(initial);
  useEffect(() => {
    let stop = false;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/waitlist/count", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as { total?: unknown } | null;
        // Never go backwards on a stale cached answer.
        if (!stop && res.ok && typeof data?.total === "number") setTotal((t) => Math.max(t ?? 0, data.total as number));
      } catch { /* keep the last number */ }
    };
    const timer = window.setInterval(read, 20_000);
    const onVisible = () => { if (document.visibilityState === "visible") void read(); };
    const onJoin = (e: Event) => { const n = (e as CustomEvent<number>).detail; if (typeof n === "number") setTotal((t) => Math.max(t ?? 0, n)); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(COUNT_EVENT, onJoin);
    // Always check once on arrival: the starting number may be from the page cache or an earlier visit.
    void read();
    return () => { stop = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener(COUNT_EVENT, onJoin); };
  }, [initial]);
  return total;
}

/** The bar on its own, for the hero and the confirmation. */
export function ProgressBar({ total, label }: { total: number; label: string }) {
  const p = progressOf(total);
  return (
    <div
      className="wl-bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={LAUNCH_GOAL}
      aria-valuenow={p.claimed}
      aria-valuetext={`${p.claimed} of ${LAUNCH_GOAL}`}
    >
      <span className="wl-bar-fill" style={{ width: `${p.percent}%` }} />
    </div>
  );
}

export default function WaitlistProgress({ initial }: { initial: number | null }) {
  const total = useWaitlistTotal(initial);
  if (total == null) return null;
  const p = progressOf(total);
  return (
    <section className={`wl-road${p.reached ? " is-reached" : ""}`} aria-labelledby="wl-road-title">
      {p.reached ? (
        <>
          <p className="wl-badge">Launch goal reached</p>
          <h2 id="wl-road-title" className="wl-road-title">We did it. {LAUNCH_GOAL}/{LAUNCH_GOAL}!</h2>
          <p className="wl-road-sub">SOCIA is ready for launch.</p>
          <ProgressBar total={total} label="Launch progress" />
          <p className="wl-road-note">All {LAUNCH_GOAL} launch discount spots have been claimed. You can still join the waitlist, and we&apos;ll email you when SOCIA opens.</p>
        </>
      ) : (
        <>
          <p className="wl-badge">First {LAUNCH_GOAL} members get {SUPPORTER_PERCENT_OFF}% off</p>
          <h2 id="wl-road-title" className="wl-road-title">The road to {LAUNCH_GOAL} starts here.</h2>
          <p className="wl-count" aria-live="polite">
            <span className="wl-count-n">{p.claimed}</span>
            <span className="wl-count-of"> / {LAUNCH_GOAL}</span>
            <span className="wl-count-label">spots claimed</span>
          </p>
          <ProgressBar total={total} label="Spots claimed toward launch" />
          <p className="wl-road-note"><b>{spotsLeftText(p.left)}</b> We launch SOCIA when {LAUNCH_GOAL} people have joined. Join today to secure your exclusive launch discount and be among the first to experience SOCIA.</p>
        </>
      )}
    </section>
  );
}
