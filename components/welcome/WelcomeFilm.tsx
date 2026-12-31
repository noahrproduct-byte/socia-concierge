"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Volume2 } from "lucide-react";
import { loadSound, type FilmSound } from "./sound";

// The welcome film, under seven seconds, for a person who has just subscribed.
// One white screen from beginning to end (Noah, 2026-12-16: keep it simple):
//
//   SOCIA, small, in the middle; thin lines draw a frame round it
//   the word leaves, the two inner lines glide apart to make room, and
//   "Your social media team is ready." comes into focus
//   a circle opens from the middle onto the app
//
// Skip is there from the first frame, and Escape. Reduced motion gets the
// sentence, faded. The sound is scored to T.

/** Seconds. scripts/welcome-sound.py is scored to these: change both. */
const T = {
  lines: 0.1,
  leave: 1.7,
  room: 1.6,
  sentence: 2.5,
  clear: 4.8,
  open: 4.95,
};
/** How long the circle takes to open. It is half way at one second. */
const CIRCLE = 2;
const STILL_END = 4;
/** Longest the white first frame waits for the type and the sound. */
const READY_MS = 1400;

const WORD = Array.from("SOCIA");
const SENTENCE = "Your social media team is ready.".split(" ");
/** In the order they are drawn. The first three run down or right, the others up or left. */
const LINES = ["top", "left", "col-a", "bottom", "col-b", "right"];

const wait = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));

export default function WelcomeFilm({ onOpening, onDone }: { onOpening: () => void; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const film = useRef<{ leave: () => void; unmute: () => void } | null>(null);
  const skip = useRef<HTMLButtonElement>(null);
  // When a pointer press on Sound on started the sound: the click that follows it (if the button is still there) is left alone.
  const pressedAt = useRef(-Infinity);
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    html.dataset.welcome = "playing";
    el.focus({ preventScroll: true });

    const abort = new AbortController();
    const q = gsap.utils.selector(el);
    let sound: FilmSound | null = null;
    let tl: gsap.core.Timeline | null = null;
    let gone = false;
    // Set the moment Skip or Escape is pressed, before the fade ends: nothing may start after it.
    let left = false;
    let opened = false;
    const opening = () => {
      if (opened) return;
      opened = true;
      // The page under the film is drawn again from here, and the choice is saved.
      delete html.dataset.welcome;
      onOpening();
    };
    const finish = () => {
      if (gone) return;
      gone = true;
      opening();
      onDone();
    };
    const leave = () => {
      if (gone || left) return;
      left = true;
      opening();
      tl?.pause();
      sound?.end(0.4);
      gsap.to(el, { autoAlpha: 0, duration: 0.45, ease: "power2.out", onComplete: finish });
      // Frames can stop (a hidden tab): the app is never left covered.
      setTimeout(finish, 900);
    };
    const play = async () => {
      if (!sound || !tl || gone || left) return;
      const ok = await sound.play(tl.time());
      if (!gone && !left) setMuted(!ok);
    };
    const controls = (live: boolean) => {
      const box = q(".wf-controls")[0] as HTMLElement | undefined;
      if (!box) return;
      box.inert = !live;
      if (!live && box.contains(document.activeElement)) el.focus({ preventScroll: true });
    };
    film.current = { leave, unmute: () => void play() };

    const build = () => {
      const t = gsap.timeline({ paused: true, onComplete: finish });
      const words = q(".wf-sentence span");
      if (still) {
        t.fromTo(q(".wf-sentence"), { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0.2)
          .call(opening, undefined, STILL_END - 0.5)
          .call(() => controls(false), undefined, STILL_END - 0.5)
          .to(el, { opacity: 0, duration: 0.5 }, STILL_END - 0.5);
        return t;
      }

      // The circle: a hole in the film, edged by a line like the others. Sized as it is drawn, so a turned phone stays right.
      const hole = { r: 0 };
      const ring = q(".wf-ring")[0] as HTMLElement;
      const cut = () => {
        const [w, h] = [window.innerWidth, window.innerHeight];
        const r = hole.r * (Math.hypot(w, h) / 2 + 2);
        el.style.clipPath = r ? `path(evenodd, "M0 0H${w}V${h}H0Z M${w / 2 - r} ${h / 2}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z")` : "none";
        ring.style.width = ring.style.height = `${2 * r + 2}px`;
        ring.style.opacity = r > 1 ? "1" : "0";
      };

      // ---- the word, each letter out of its own slot, from the middle outwards
      const letters = q(".wf-word i");
      const side = (i: number) => (i < WORD.length / 2 ? 1 : -1);
      t.fromTo(letters, { xPercent: (i) => 101 * side(i) }, { xPercent: 0, duration: 0.6, ease: "power3.out", stagger: { each: 0.06, from: "center" } }, 0)
        .to(letters, { xPercent: (i) => -101 * side(i), duration: 0.5, ease: "power2.inOut", stagger: { each: 0.05, from: "center" } }, T.leave);

      // ---- the frame: drawn, held, then wiped on in the direction it was drawn
      LINES.forEach((name, i) => {
        const line = q(`.wf-${name}`);
        const axis = name === "top" || name === "bottom" ? "scaleX" : "scaleY";
        const back = i > 2;
        const start = axis === "scaleX" ? (back ? "100% 50%" : "0% 50%") : back ? "50% 100%" : "50% 0%";
        const finishAt = axis === "scaleX" ? (back ? "0% 50%" : "100% 50%") : back ? "50% 0%" : "50% 100%";
        t.fromTo(line, { [axis]: 0, transformOrigin: start }, { [axis]: 1, duration: 1.8, ease: "expo.out" }, T.lines + i * 0.04)
          .set(line, { transformOrigin: finishAt }, T.clear - 0.2)
          .to(line, { [axis]: 0, duration: 1.3, ease: "power4.inOut" }, T.clear - 0.15 + i * 0.02);
      });

      // ---- the inner lines make room, and the sentence comes into focus
      const gap = () => (q(".wf-col-a")[0] as HTMLElement).offsetLeft - (q(".wf-left")[0] as HTMLElement).offsetLeft;
      t.to(q(".wf-col-a"), { x: () => -gap(), duration: 1.3, ease: "expo.inOut" }, T.room)
        .to(q(".wf-col-b"), { x: gap, duration: 1.3, ease: "expo.inOut" }, T.room)
        .fromTo(words, { opacity: 0, filter: "blur(14px)" }, { opacity: 1, filter: "blur(0px)", duration: 1, ease: "power2.out", stagger: 0.1 }, T.sentence)
        .to(q(".wf-sentence, .wf-controls"), { opacity: 0, filter: "blur(10px)", duration: 0.45, ease: "power2.in" }, T.clear)
        // Faded controls can't be clicked or tabbed to; Escape still skips, and focus stays on the film.
        .call(() => controls(false), undefined, T.clear);

      // ---- and SOCIA opens
      t.call(opening, undefined, T.open - 0.1).to(hole, { r: 1, duration: CIRCLE, ease: "expo.inOut", onUpdate: cut }, T.open);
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
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);

    void (async () => {
      const [s] = await Promise.all([
        still ? null : Promise.race([loadSound(abort.signal), wait(READY_MS)]),
        Promise.race([document.fonts.ready, wait(READY_MS)]),
      ]);
      if (gone || left || abort.signal.aborted) return void s?.end();
      sound = s;
      tl = build();
      el.classList.add("is-on");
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
      // At the film's own end the last note rings on over the app.
      sound?.end(finished ? undefined : 0.3);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
      html.style.overflow = overflow;
      delete html.dataset.welcome;
    };
  }, [onOpening, onDone, still]);

  const leave = useCallback(() => (film.current ? film.current.leave() : onDone()), [onDone]);

  return (
    <div
      ref={root}
      className={`wf${still ? " is-still" : ""}`}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label="Welcome to SOCIA"
      // A browser that held the sound back lets it start on any tap.
      onPointerDown={(e) => {
        const hit = e.target as HTMLElement;
        if (!muted || hit.closest(".wf-skip")) return;
        // Pressing Sound on starts the sound before the click lands, and the button goes with it: focus moves to Skip first, and the press doesn't focus the button.
        if (hit.closest(".wf-btn")) {
          e.preventDefault();
          pressedAt.current = performance.now();
          skip.current?.focus();
        }
        film.current?.unmute();
      }}
    >
      <p className="wf-sr">SOCIA. Your social media team is ready.</p>
      <div className="wf-paper" aria-hidden>
        {LINES.map((name) => (
          <span key={name} className={`wf-line wf-${name}`} />
        ))}
        <div className="wf-word">
          {WORD.map((c, i) => (
            <span key={i}><i>{c}</i></span>
          ))}
        </div>
      </div>
      <div className="wf-sentence" aria-hidden>
        <p>
          {SENTENCE.map((w) => (
            <span key={w}>{w} </span>
          ))}
        </p>
      </div>
      <div className="wf-ring" aria-hidden />
      <div className="wf-controls">
        {muted && (
          <button
            type="button"
            className="wf-btn"
            onClick={() => {
              // A pointer press already started the sound (onPointerDown above). Any other way in (Enter, Space, assistive tech) starts it here.
              if (performance.now() - pressedAt.current < 1000) return;
              // This button goes once the sound starts: focus moves to Skip first, so it stays in the film.
              skip.current?.focus();
              film.current?.unmute();
            }}
          >
            <Volume2 aria-hidden />
            Sound on
          </button>
        )}
        <button ref={skip} type="button" className="wf-btn wf-skip" onClick={leave}>
          Skip
        </button>
      </div>
    </div>
  );
}
