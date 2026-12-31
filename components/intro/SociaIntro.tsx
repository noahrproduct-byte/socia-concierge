"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Volume2 } from "lucide-react";
import { instrumentSans, instrumentSerif } from "@/components/fonts/instrumentSerif";
import { loadSound, type FilmSound } from "@/components/welcome/sound";
import "./intro.css";

// The first-run film, about nine and a half seconds, for someone opening SOCIA for the
// first time. It is drawn the way the welcome film after a first payment is
// (components/welcome), which Noah liked (2026-12-31), on the homepage's own
// paper and ink so its end is the page:
//
//   "Introducing" rises out of a slot; thin lines draw a frame round it
//   it leaves, the two inner lines glide apart to make room, and
//   "A new generation of social media." comes into focus
//   the sentence clears, the frame wipes away, and SOCIA appears
//   a circle opens from the middle onto the page under the film
//
// "Skip intro" is there from the first frame, and Escape. Reduced motion gets
// the sentence, faded, with no movement and no sound. The sound
// (public/intro/intro-sound.mp3, made by scripts/intro-sound.py) is scored
// to T and starts with the film when the browser allows it; otherwise "Sound
// on" picks it up at the film's current time.

/** Seconds. scripts/intro-sound.py is scored to these: change both. */
const T = {
  word: 0,
  lines: 0.1,
  room: 1.8,
  leave: 1.9,
  sentence: 2.6,
  clear: 5.6,
  name: 6.0,
  open: 7.3,
};
/** How long the circle takes to open. It is half way at one second. */
const CIRCLE = 2;
const STILL_END = 4.5;
/** Longest the first frame waits for the type and the sound. */
const READY_MS = 1400;

const NAME = Array.from("SOCIA");
const SENTENCE = "A new generation of social media.".split(" ");
/** In the order they are drawn. The first three run down or right, the others up or left. */
const LINES = ["top", "left", "col-a", "bottom", "col-b", "right"];

const wait = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));

/** `motion` plays the moving film even when the device asks for reduced motion: only when the person chose to watch it (/intro). */
export default function SociaIntro({ onDone, motion = false }: { onDone: () => void; motion?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const film = useRef<{ leave: () => void; unmute: () => void } | null>(null);
  const skip = useRef<HTMLButtonElement>(null);
  // When a pointer press on Sound on started the sound: the click that follows it (if the button is still there) is left alone.
  const pressedAt = useRef(-Infinity);
  const [still, setStill] = useState(false);
  // Both in state, not set on the element by hand: a re-render would otherwise drop them.
  const [on, setOn] = useState(false);
  // True once the film's code is running. Until then the server's first frame lifts by itself (intro.css), so a page whose scripts never arrive is never left covered.
  const [live, setLive] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // The scripts came late and the first frame has already lifted: the person has the page, so the film doesn't come back over it.
    if (getComputedStyle(el).visibility === "hidden") return void onDone();
    setLive(true);
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    // The page under the film isn't drawn while it plays (intro.css).
    html.dataset.introPlaying = "";
    el.focus({ preventScroll: true });

    const calm = !motion && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStill(calm);
    const abort = new AbortController();
    const q = gsap.utils.selector(el);
    let sound: FilmSound | null = null;
    let tl: gsap.core.Timeline | null = null;
    let gone = false;
    // Set the moment Skip or Escape is pressed, before the fade ends: nothing may start after it.
    let left = false;
    const opening = () => {
      delete html.dataset.introPlaying;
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
      // Frames can stop (a hidden tab): the page is never left covered.
      setTimeout(finish, 900);
    };
    const play = async () => {
      if (!sound || !tl || gone || left) return;
      const ok = await sound.play(tl.time());
      if (!gone && !left) setMuted(!ok);
    };
    const controls = (live: boolean) => {
      const box = q(".intro-controls")[0] as HTMLElement | undefined;
      if (!box) return;
      box.inert = !live;
      if (!live && box.contains(document.activeElement)) el.focus({ preventScroll: true });
    };
    film.current = { leave, unmute: () => void play() };

    const build = () => {
      const t = gsap.timeline({ paused: true, onComplete: finish });
      const words = q(".intro-sentence span");
      if (calm) {
        t.fromTo(q(".intro-sentence"), { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0.2)
          .call(opening, undefined, STILL_END - 0.5)
          .call(() => controls(false), undefined, STILL_END - 0.5)
          .to(el, { opacity: 0, duration: 0.5 }, STILL_END - 0.5);
        return t;
      }

      // The circle: a hole in the film, edged by a line like the others. Sized as it is drawn, so a turned phone stays right.
      const hole = { r: 0 };
      const ring = q(".intro-ring")[0] as HTMLElement;
      const cut = () => {
        const [w, h] = [window.innerWidth, window.innerHeight];
        const r = hole.r * (Math.hypot(w, h) / 2 + 2);
        el.style.clipPath = r ? `path(evenodd, "M0 0H${w}V${h}H0Z M${w / 2 - r} ${h / 2}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z")` : "none";
        ring.style.width = ring.style.height = `${2 * r + 2}px`;
        ring.style.opacity = r > 1 ? "1" : "0";
      };

      // ---- "Introducing", up out of its slot and on up out of it
      const word = q(".intro-word i");
      t.fromTo(word, { yPercent: 105 }, { yPercent: 0, duration: 0.9, ease: "expo.out" }, T.word).to(word, { yPercent: -105, duration: 0.55, ease: "power2.inOut" }, T.leave);

      // ---- the frame: drawn, held, then wiped on in the direction it was drawn
      LINES.forEach((name, i) => {
        const line = q(`.intro-${name}`);
        const axis = name === "top" || name === "bottom" ? "scaleX" : "scaleY";
        const back = i > 2;
        const start = axis === "scaleX" ? (back ? "100% 50%" : "0% 50%") : back ? "50% 100%" : "50% 0%";
        const finishAt = axis === "scaleX" ? (back ? "0% 50%" : "100% 50%") : back ? "50% 0%" : "50% 100%";
        t.fromTo(line, { [axis]: 0, transformOrigin: start }, { [axis]: 1, duration: 1.8, ease: "expo.out" }, T.lines + i * 0.04)
          .set(line, { transformOrigin: finishAt }, T.clear - 0.2)
          .to(line, { [axis]: 0, duration: 1.3, ease: "power4.inOut" }, T.clear - 0.15 + i * 0.02);
      });

      // ---- the inner lines make room, and the sentence comes into focus
      const gap = () => (q(".intro-col-a")[0] as HTMLElement).offsetLeft - (q(".intro-left")[0] as HTMLElement).offsetLeft;
      t.to(q(".intro-col-a"), { x: () => -gap(), duration: 1.3, ease: "expo.inOut" }, T.room)
        .to(q(".intro-col-b"), { x: gap, duration: 1.3, ease: "expo.inOut" }, T.room)
        .fromTo(words, { opacity: 0, filter: "blur(14px)" }, { opacity: 1, filter: "blur(0px)", duration: 1, ease: "power2.out", stagger: 0.1 }, T.sentence)
        .to(q(".intro-sentence"), { opacity: 0, filter: "blur(10px)", duration: 0.45, ease: "power2.in" }, T.clear);

      // ---- SOCIA, each letter out of its own slot from the middle outwards, and out again as the circle opens
      const letters = q(".intro-name i");
      const side = (i: number) => (i < NAME.length / 2 ? 1 : -1);
      t.fromTo(letters, { xPercent: (i) => 101 * side(i) }, { xPercent: 0, duration: 0.6, ease: "power3.out", stagger: { each: 0.06, from: "center" } }, T.name)
        .to(letters, { xPercent: (i) => -101 * side(i), duration: 0.5, ease: "power2.inOut", stagger: { each: 0.05, from: "center" } }, T.open - 0.15)
        .to(q(".intro-controls"), { opacity: 0, duration: 0.3 }, T.open - 0.2)
        // Faded controls can't be clicked or tabbed to; Escape still skips, and focus stays on the film.
        .call(() => controls(false), undefined, T.open - 0.2);

      // ---- and the page opens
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
        calm ? null : Promise.race([loadSound(abort.signal, "/intro/intro-sound.mp3"), wait(READY_MS)]),
        Promise.race([document.fonts.ready, wait(READY_MS)]),
      ]);
      if (gone || left || abort.signal.aborted) return void s?.end();
      sound = s;
      tl = build();
      setOn(true);
      // Lets the lab page stop on a frame (app/dev/intro-lab).
      if (process.env.NODE_ENV === "development") (window as unknown as { __intro?: unknown }).__intro = tl;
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
      // At the film's own end the last note rings on over the page.
      sound?.end(finished ? undefined : 0.3);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
      html.style.overflow = overflow;
      delete html.dataset.introPlaying;
    };
  }, [onDone, motion]);

  const leave = useCallback(() => (film.current ? film.current.leave() : onDone()), [onDone]);

  return (
    <div
      ref={root}
      className={`intro ${instrumentSerif.variable} ${instrumentSans.variable}${live ? " is-live" : ""}${on ? " is-on" : ""}${still ? " is-still" : ""}`}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label="Introducing SOCIA"
      // A browser that held the sound back lets it start on any tap.
      onPointerDown={(e) => {
        const hit = e.target as HTMLElement;
        if (!muted || hit.closest(".intro-skip")) return;
        // Pressing Sound on starts the sound before the click lands, and the button goes with it: focus moves to Skip intro first, and the press doesn't focus the button.
        if (hit.closest(".intro-btn")) {
          e.preventDefault();
          pressedAt.current = performance.now();
          skip.current?.focus();
        }
        film.current?.unmute();
      }}
    >
      <p className="intro-sr">Introducing SOCIA, a new generation of social media.</p>
      <div className="intro-paper" aria-hidden>
        {LINES.map((name) => (
          <span key={name} className={`intro-line intro-${name}`} />
        ))}
        <div className="intro-word">
          <span>
            <i>Introducing</i>
          </span>
        </div>
        <div className="intro-name">
          {NAME.map((c, i) => (
            <span key={i}>
              <i>{c}</i>
            </span>
          ))}
        </div>
      </div>
      <div className="intro-sentence" aria-hidden>
        <p>
          {SENTENCE.map((w) => (
            <span key={w}>{w} </span>
          ))}
        </p>
      </div>
      <div className="intro-ring" aria-hidden />
      <div className="intro-controls">
        {muted && (
          <button
            type="button"
            className="intro-btn"
            onClick={() => {
              // A pointer press already started the sound (onPointerDown above). Any other way in (Enter, Space, assistive tech) starts it here.
              if (performance.now() - pressedAt.current < 1000) return;
              // This button goes once the sound starts: focus moves to Skip intro first, so it stays in the film.
              skip.current?.focus();
              film.current?.unmute();
            }}
          >
            <Volume2 aria-hidden />
            Sound on
          </button>
        )}
        <button ref={skip} type="button" className="intro-btn intro-skip" onClick={leave}>
          Skip intro
        </button>
      </div>
    </div>
  );
}
