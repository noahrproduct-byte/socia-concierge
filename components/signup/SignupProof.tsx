"use client";

// The proof card on /signup: one client's real average before and with SOCIA,
// drawn as 200 dots of 500 views each. It opens on "Before SOCIA" and, one
// second after it is on screen, switches to "With SOCIA" by itself, once.
// Either button replays the change in its direction. With reduced motion the
// state simply changes. Figures: lib/clientProof.ts, never typed here.

import { useEffect, useRef, useState } from "react";
import { CLIENT_PROOF as P, times } from "@/lib/clientProof";
import { COUNT_MS, DOTS, PER_ROW, countAt, dotDelay } from "@/lib/signupProof";

type Side = "before" | "with";
const VALUE: Record<Side, number> = { before: P.viewsBefore, with: P.viewsAfter };
const LABEL: Record<Side, string> = { before: "Before SOCIA", with: "With SOCIA" };
const n = (v: number) => v.toLocaleString("en-US");

export default function SignupProof() {
  const root = useRef<HTMLElement>(null);
  const figure = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);
  const started = useRef(false);
  // `run` counts the plays: 0 is the still opening state, and a new number redraws the dots so their wave plays again.
  const [{ side, run }, setView] = useState<{ side: Side; run: number }>({ side: "before", run: 0 });

  function play(to: Side) {
    started.current = true;
    cancelAnimationFrame(frame.current);
    setView((v) => ({ side: to, run: v.run + 1 }));
    const el = figure.current;
    if (!el) return;
    const end = VALUE[to];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = n(end);
      return;
    }
    const from = VALUE[to === "with" ? "before" : "with"];
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / COUNT_MS));
      el.textContent = n(countAt(from, end, t));
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    el.textContent = n(from);
    frame.current = requestAnimationFrame(step);
  }

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // On a phone the card sits under the form, so the second starts when it can be seen.
    const seen = new IntersectionObserver((entries) => {
      const on = entries.some((e) => e.isIntersecting);
      clearTimeout(timer);
      if (started.current) seen.disconnect();
      else if (on) timer = setTimeout(() => { if (!started.current) play("with"); }, 1000);
    }, { threshold: 0.35 });
    seen.observe(el);
    return () => { clearTimeout(timer); seen.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);

  return (
    <section className="sup-proof" ref={root} aria-label="One client's result" data-side={side} data-played={run > 0 || undefined}>
      <div className="sup-toggle" role="group" aria-label="Compare one client's average views">
        {(["before", "with"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={side === s} onClick={() => play(s)}>{LABEL[s]}</button>
        ))}
      </div>
      <p className="sup-figure">
        <span className="sr-only">{LABEL[side]}: {n(VALUE[side])} average views per post</span>
        {/* written by play() while it counts, so React never fights the animation */}
        <span className="sup-num" aria-hidden ref={figure}>{n(P.viewsBefore)}</span>
        <span className="sup-unit" aria-hidden>average views per post</span>
        <span className="sup-badge" key={`badge-${run}`}>{times(P.viewsBefore, P.viewsAfter)} the views</span>
      </p>
      <div className="sup-dots" key={run} aria-hidden style={{ ["--per-row" as string]: PER_ROW }}>
        {Array.from({ length: DOTS }, (_, i) => <i key={i} style={{ ["--d" as string]: `${dotDelay(i, side === "before")}ms` }} />)}
      </div>
      <p className="sup-fine">
        Each dot is {n(P.viewsBefore)} views. {P.who} went from averaging {n(P.viewsBefore)} views to {n(P.viewsAfter)}. Results vary.
      </p>
    </section>
  );
}
