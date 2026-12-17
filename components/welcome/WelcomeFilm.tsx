"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Volume2 } from "lucide-react";
import { createLight, type Light } from "./light";
import { loadSound, type FilmSound } from "./sound";

// The welcome film, under eight seconds, for a person who has just subscribed.
//
//   a line of light is drawn across the dark, and the dark opens on it
//   YOUR SOCIAL MEDIA TEAM IS READY., each line lit as the light passes
//   a cut; the light that was moving behind the words is pulled into focus,
//   and it was SOCIA's mark all along. MEET SOCIA.
//   the dark parts along the same line, the words leaving with it, and the
//   mark flies to its place in the app's top bar
//
// One GSAP timeline holds the picture; the sound is scored to T and starts
// with it. Skip is there from the first frame, and Escape. Reduced motion gets
// the words and the still mark, faded, without movement or sound.

/** Seconds. scripts/welcome-sound.py is scored to these: change both. */
const T = {
  open: 1.0,
  lines: [1.1, 1.5, 1.9],
  cut: 3.7,
  meet: 3.95,
  focus: 4.75,
  part: 6.3,
  land: 7.35,
  end: 7.7,
};
const STILL = { second: 2.3, end: 4.8 };
/** Longest the dark first frame waits for the light, the type and the sound. */
const READY_MS = 1400;

const WIDE = ["Your social", "media team", "is ready."];
const TALL = ["Your", "social", "media", "team is", "ready."];

const wait = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));

function Letters({ text }: { text: string }) {
  return Array.from(text, (c, i) => <span key={i} className="wf-l">{c}</span>);
}

export default function WelcomeFilm({ onOpening, onDone }: { onOpening: () => void; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const film = useRef<{ leave: () => void; unmute: () => void } | null>(null);
  const [tall] = useState(() => window.innerWidth < window.innerHeight * 0.8);
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [muted, setMuted] = useState(false);
  const lines = tall ? TALL : WIDE;

  useEffect(() => {
    const el = root.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    html.dataset.welcome = "playing";
    el.focus({ preventScroll: true });

    const abort = new AbortController();
    const q = gsap.utils.selector(el);
    let sound: FilmSound | null = null;
    let light: Awaited<ReturnType<typeof createLight>> = null;
    let tl: gsap.core.Timeline | null = null;
    let gone = false;
    let opened = false;
    const opening = () => {
      if (opened) return;
      opened = true;
      // The page under the film is drawn again from here, and the choice is saved.
      html.dataset.welcome = "opening";
      onOpening();
    };
    const finish = () => {
      if (gone) return;
      gone = true;
      opening();
      onDone();
    };
    const leave = () => {
      if (gone) return;
      opening();
      tl?.pause();
      sound?.end(0.4);
      gsap.to(el, { autoAlpha: 0, duration: 0.45, ease: "power2.out", onComplete: finish });
      // Frames can stop (a hidden tab): the app is never left covered.
      setTimeout(finish, 900);
    };
    const play = async () => {
      if (!sound || !tl || gone) return;
      const ok = await sound.play(tl.time());
      if (!gone) setMuted(!ok);
    };
    film.current = { leave, unmute: () => void play() };

    const state: Light = { smear: 1.5, blur: 3, gain: 0, open: 0, angle: -0.5, scale: 1.5, x: 0.1, y: 0 };
    const spin = { slow: 0 };
    const draw = () => light?.draw({ ...state, angle: state.angle + spin.slow }, tl?.time() ?? 0);

    /** Where the mark belongs when the film is over: the top bar's own. */
    const home = () => {
      const b = document.querySelector(".s-headbar .s-brand .brandmark")?.getBoundingClientRect();
      const h = window.innerHeight;
      if (!b || !b.width) return { x: 0, y: 0.45, scale: 0.05 };
      return { x: (b.left + b.width / 2 - window.innerWidth / 2) / h, y: (h / 2 - b.top - b.height / 2) / h, scale: b.height / h };
    };

    const build = () => {
      const t = gsap.timeline({ paused: true, onComplete: finish });
      const portrait = window.innerWidth < window.innerHeight * 0.8;
      /** Where the mark comes into focus: the open corner beside MEET, or on a tall screen between the two words. */
      const rest = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const meet = el.querySelector(".wf-meet")!.getBoundingClientRect();
        const name = el.querySelector(".wf-name")!.getBoundingClientRect();
        if (portrait) {
          const gap = name.top - meet.bottom;
          return { x: 0, y: (h / 2 - meet.bottom - gap / 2) / h, scale: Math.min(gap * 1.45, w * 1.5) / h };
        }
        const room = w - meet.right;
        // The mark fills a little over half of its 512 px picture.
        const size = Math.min(room * 1.5, meet.height * 1.5, (name.top - 72) / 0.66);
        // Centred on the word, and always clear of the Skip button above it.
        const mid = Math.max(meet.top + meet.height * 0.56, 64 + size * 0.34);
        return { x: (meet.right + room * 0.5 - w / 2) / h, y: (h / 2 - mid) / h, scale: size / h };
      };
      const at = rest();
      gsap.set(q(".wf-still"), { left: `calc(50% + ${at.x * 100}vh)`, top: `${(0.5 - at.y) * 100}vh`, height: `${at.scale * 100}vh` });
      if (still) {
        t.fromTo(q(".wf-one"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, 0.2)
          .to(q(".wf-one"), { opacity: 0, duration: 0.35 }, STILL.second - 0.35)
          .fromTo(q(".wf-type, .wf-still"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, STILL.second)
          .call(opening, undefined, STILL.end - 0.5)
          .to(el, { opacity: 0, duration: 0.5 }, STILL.end - 0.5);
        return t;
      }
      /** Lights a line letter by letter, left to right. */
      const lightUp = (line: Element, start: number, over: number) =>
        t.fromTo(line.querySelectorAll(".wf-l"), { opacity: 0 }, { opacity: 1, duration: over * 0.5, ease: "power1.out", stagger: { amount: over * 0.5 } }, start);

      // ---- the line of light, and the dark opening on it
      t.fromTo(q(".wf-seam"), { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.95, ease: "power3.inOut" }, 0.05)
        .to(q(".wf-seam"), { opacity: 0, duration: 0.3 }, T.open)
        .to(state, { open: 1, duration: 1.1, ease: "expo.out" }, T.open)
        .fromTo(state, { gain: 5.5 }, { gain: 2.6, duration: 1.5, ease: "power2.out" }, T.open)
        // one slow camera move through the whole message
        .to(spin, { slow: 0.75, duration: T.cut - T.open + 0.6, ease: "none" }, T.open)
        .fromTo(state, { x: portrait ? 0.12 : 0.34 }, { x: portrait ? -0.08 : -0.26, duration: T.cut - T.open, ease: "sine.inOut" }, T.open)
        .fromTo(state, { scale: portrait ? 0.95 : 1.35 }, { scale: portrait ? 1.1 : 1.6, duration: T.cut - T.open, ease: "none" }, T.open);

      // ---- the message: each line is lit as the light goes by, and drifts against its neighbour
      const rows = q(".wf-one > span");
      rows.forEach((row, i) => {
        const start = rows.length === T.lines.length ? T.lines[i] : T.lines[0] + (i * (T.lines[2] - T.lines[0])) / (rows.length - 1);
        lightUp(row, start + 0.1, 0.8);
        t.fromTo(row, { xPercent: i % 2 ? 2.4 : -2.4 }, { xPercent: i % 2 ? -0.8 : 0.8, duration: T.cut - start, ease: "power1.out" }, start);
      });

      // ---- the cut, and the pull into focus
      t.set(q(".wf-one"), { autoAlpha: 0 }, T.cut)
        .set(state, { gain: 1.7, smear: 2.1, blur: 3, x: portrait ? -0.1 : -0.45, y: portrait ? 0 : -0.12, scale: portrait ? 0.7 : 1.1 }, T.cut)
        .to(state, { smear: 0, blur: 0, x: at.x, y: at.y, scale: at.scale, duration: T.focus - T.cut + 0.12, ease: "expo.inOut" }, T.cut)
        .to(state, { angle: 0, duration: T.focus - T.cut + 0.12, ease: "power3.inOut" }, T.cut)
        .to(spin, { slow: 0, duration: T.focus - T.cut + 0.12, ease: "power3.inOut" }, T.cut)
        .to(state, { gain: 1.9, duration: 0.14, ease: "power2.in" }, T.focus - 0.06)
        .to(state, { gain: 1.05, duration: 0.9, ease: "power2.out" }, T.focus + 0.08)
        .to(state, { scale: at.scale * 1.05, duration: T.part - T.focus, ease: "none" }, T.focus + 0.12)
        .fromTo(q(".wf-role"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, T.focus + 0.4);

      lightUp(q(".wf-meet")[0], T.meet, 0.7);
      lightUp(q(".wf-name")[0], T.focus - 0.05, 0.6);

      // Without WebGL the picture of the mark stands in for the light.
      if (!light)
        t.fromTo(q(".wf-still"), { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power2.out" }, T.focus - 0.2)
          .to(q(".wf-still"), { opacity: 0, duration: 0.3 }, T.part - 0.1);

      // ---- the dark parts along the same line, onto the app
      t.call(opening, undefined, T.part - 0.25)
        .fromTo(q(".wf-seam"), { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.3, ease: "power3.in", immediateRender: false }, T.part - 0.28)
        .to(q(".wf-seam"), { opacity: 0, duration: 0.25 }, T.part + 0.05)
        .to(q(".wf-up"), { yPercent: -101, duration: 1.15, ease: "expo.inOut" }, T.part - 0.15)
        .to(q(".wf-down"), { yPercent: 101, duration: 1.15, ease: "expo.inOut" }, T.part - 0.15)
        .to(q(".wf-controls"), { autoAlpha: 0, duration: 0.2 }, T.part)
        .to(state, { x: () => home().x, y: () => home().y, scale: () => home().scale, duration: T.land - T.part, ease: "power4.inOut" }, T.part)
        .to(state, { smear: 0.16, duration: 0.5, ease: "power2.in" }, T.part)
        .to(state, { smear: 0, duration: 0.5, ease: "power2.out" }, T.part + 0.52)
        .call(() => void (html.dataset.welcome = "landed"), undefined, T.land)
        .to(cv, { opacity: 0, duration: 0.3 }, T.land + 0.03);
      if (t.duration() < T.end) t.to({}, { duration: T.end - t.duration() });
      return t;
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return leave();
      // The film is the whole screen: Tab stays on its own buttons.
      if (e.key === "Tab") {
        const b = Array.from(el.querySelectorAll<HTMLButtonElement>("button"));
        const at = b.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        b[(at + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus();
      }
    };
    const onHide = () => {
      if (gone || !tl) return;
      if (document.hidden) {
        tl.pause();
        sound?.pause();
      } else {
        tl.play();
        void play();
      }
    };
    const onSize = () => light?.resize();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onSize);
    document.addEventListener("visibilitychange", onHide);

    // A device that can't keep up draws the light with fewer pixels.
    let slow = 0;
    let last = 0;
    const tick = () => {
      const now = performance.now();
      if (last && light && tl?.isActive() && tl.time() > T.open) {
        slow = now - last > 30 ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 6) {
          light.coarser();
          slow = 0;
        }
      }
      last = now;
      draw();
    };

    void (async () => {
      const [l, s] = await Promise.all([
        still ? null : Promise.race([createLight(cv).catch(() => null), wait(READY_MS)]),
        still ? null : Promise.race([loadSound(abort.signal), wait(READY_MS)]),
        Promise.race([document.fonts.ready, wait(READY_MS)]),
      ]);
      if (gone || abort.signal.aborted) {
        s?.end();
        return;
      }
      light = l;
      sound = s;
      if (!light && !still) el.classList.add("is-flat");
      el.classList.add("is-on");
      tl = build();
      gsap.ticker.add(tick);
      // Lets the lab page stop on a frame (app/dev/welcome-lab).
      if (process.env.NODE_ENV === "development") (window as unknown as { __welcome?: unknown }).__welcome = tl;
      if (!document.hidden) {
        tl.play(0);
        void play();
      }
    })();

    return () => {
      const finished = gone;
      gone = true;
      abort.abort();
      tl?.kill();
      gsap.ticker.remove(tick);
      // At the film's own end the last note rings on over the app.
      sound?.end(finished ? undefined : 0.3);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onSize);
      document.removeEventListener("visibilitychange", onHide);
      html.style.overflow = overflow;
      delete html.dataset.welcome;
    };
  }, [onOpening, onDone, still]);

  const leave = useCallback(() => (film.current ? film.current.leave() : onDone()), [onDone]);

  return (
    <div
      ref={root}
      className={`wf${tall ? " is-tall" : ""}${still ? " is-still" : ""}`}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label="Welcome to SOCIA"
      // A browser that held the sound back lets it start on any tap.
      onPointerDown={(e) => muted && !(e.target as HTMLElement).closest(".wf-skip") && film.current?.unmute()}
    >
      <p className="wf-sr">Your social media team is ready. Meet SOCIA, your AI social media manager.</p>
      <div className="wf-dark wf-up" aria-hidden />
      <div className="wf-dark wf-down" aria-hidden />
      <canvas ref={canvas} className="wf-light" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element -- a still for devices without WebGL or with reduced motion */}
      <img className="wf-still" src="/brand/socia-mark.png" alt="" aria-hidden />
      <div className="wf-seam" aria-hidden />
      <div className="wf-one" aria-hidden>
        {lines.map((l) => (
          <span key={l}><Letters text={l} /></span>
        ))}
      </div>
      <div className="wf-type wf-up" aria-hidden>
        <span className="wf-meet"><Letters text="Meet" /></span>
      </div>
      <div className="wf-type wf-down" aria-hidden>
        <span className="wf-role">Your AI social media manager.</span>
        <span className="wf-name"><Letters text="SOCIA." /></span>
      </div>
      <div className="wf-controls">
        {muted && (
          <button type="button" className="wf-btn" onClick={() => film.current?.unmute()}>
            <Volume2 aria-hidden />
            Sound on
          </button>
        )}
        <button type="button" className="wf-btn wf-skip" onClick={leave}>
          Skip
        </button>
      </div>
    </div>
  );
}
