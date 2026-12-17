"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Volume2 } from "lucide-react";
import { loadSound, type FilmSound } from "./sound";

// The welcome film, seven and a half seconds, for a person who has just
// subscribed. Its structure and timing follow the opening Noah chose as the
// reference (palominoprod.com, 2026-12-16), in SOCIA's words and picture:
//
//   white; SOCIA, small, in the middle; thin lines draw a frame round it
//   the word and the lines wipe away and a circle opens onto one still picture
//   YOUR SOCIAL / MEDIA TEAM / IS READY. rises, line by line
//   the same circle opens again, onto the app
//
// Nothing else moves. Skip is there from the first frame, and Escape. Reduced
// motion gets the picture and the words, faded. The sound is scored to T.

/** Seconds. scripts/welcome-sound.py is scored to these: change both. */
const T = {
  lines: 0.1,
  wipe: 2.45,
  circle: 2.4,
  headline: 3.4,
  note: 3.9,
  open: 5.5,
  end: 7.5,
};
/** How long a circle takes to open. It is half way at one second. */
const CIRCLE = 2;
const STILL_END = 4;
/** Longest the white first frame waits for the picture, the type and the sound. */
const READY_MS = 1400;

const WORD = Array.from("SOCIA");
const HEADLINE = ["Your social", "media team", "is ready."];
const NOTE = ["Meet SOCIA,", "your AI social media manager."];
/** In the order they are drawn. The first three run down or right, the others up or left. */
const LINES = ["top", "left", "col-a", "bottom", "col-b", "right"];

const wait = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));

export default function WelcomeFilm({ onOpening, onDone }: { onOpening: () => void; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const film = useRef<{ leave: () => void; unmute: () => void } | null>(null);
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

    const build = () => {
      const t = gsap.timeline({ paused: true, onComplete: finish });
      const scene = q(".wf-scene")[0] as HTMLElement;
      if (still) {
        t.fromTo(scene, { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0.2)
          .call(opening, undefined, STILL_END - 0.5)
          .to(el, { opacity: 0, duration: 0.5 }, STILL_END - 0.5);
        return t;
      }

      // A circle from the middle of the screen to its corners, sized as it is drawn so a turned phone stays right.
      const first = { r: 0 };
      const second = { r: 0 };
      const reach = () => Math.hypot(window.innerWidth, window.innerHeight) / 2 + 2;
      const show = () => {
        scene.style.clipPath = `circle(${first.r * reach()}px at 50% 50%)`;
      };
      const cut = () => {
        const [w, h, r] = [window.innerWidth, window.innerHeight, second.r * reach()];
        el.style.clipPath = r ? `path(evenodd, "M0 0H${w}V${h}H0Z M${w / 2 - r} ${h / 2}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z")` : "none";
      };
      show();

      // ---- the word, each letter out of its own slot, from the middle outwards
      const letters = q(".wf-word i");
      const side = (i: number) => (i < WORD.length / 2 ? 1 : -1);
      t.fromTo(letters, { xPercent: (i) => 101 * side(i) }, { xPercent: 0, duration: 0.6, ease: "power3.out", stagger: { each: 0.06, from: "center" } }, 0)
        .to(letters, { xPercent: (i) => -101 * side(i), duration: 0.5, ease: "power2.inOut", stagger: { each: 0.05, from: "center" } }, T.wipe);

      // ---- the frame: drawn, held, then wiped on in the direction it was drawn
      LINES.forEach((name, i) => {
        const line = q(`.wf-${name}`);
        const axis = name === "top" || name === "bottom" ? "scaleX" : "scaleY";
        const back = i > 2;
        const start = axis === "scaleX" ? (back ? "100% 50%" : "0% 50%") : back ? "50% 100%" : "50% 0%";
        const finishAt = axis === "scaleX" ? (back ? "0% 50%" : "100% 50%") : back ? "50% 0%" : "50% 100%";
        t.fromTo(line, { [axis]: 0, transformOrigin: start }, { [axis]: 1, duration: 1.8, ease: "expo.out" }, T.lines + i * 0.04)
          .set(line, { transformOrigin: finishAt }, 2.2)
          .to(line, { [axis]: 0, duration: 1.5, ease: "power4.inOut" }, 2.25 + i * 0.02);
      });

      // ---- the circle, the picture, the words
      t.to(first, { r: 1, duration: CIRCLE, ease: "expo.inOut", onUpdate: show }, T.circle)
        .set(q(".wf-controls"), { color: "#fff" }, T.circle + CIRCLE * 0.64)
        .fromTo(q(".wf-headline i"), { yPercent: 102 }, { yPercent: 0, duration: 1.1, ease: "power3.out", stagger: 0.1 }, T.headline)
        .fromTo(q(".wf-note i"), { yPercent: 105 }, { yPercent: 0, duration: 0.8, ease: "power3.out", stagger: 0.06 }, T.note);

      // ---- and the same circle, onto the app
      t.call(opening, undefined, T.open - 0.1).to(second, { r: 1, duration: CIRCLE, ease: "expo.inOut", onUpdate: cut }, T.open);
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
        Promise.race([picture.current?.decode().catch(() => {}), wait(READY_MS)]),
        Promise.race([document.fonts.ready, wait(READY_MS)]),
      ]);
      if (gone || abort.signal.aborted) return void s?.end();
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
      onPointerDown={(e) => muted && !(e.target as HTMLElement).closest(".wf-skip") && film.current?.unmute()}
    >
      <p className="wf-sr">Your social media team is ready. Meet SOCIA, your AI social media manager.</p>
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
      <div className="wf-scene" aria-hidden>
        <picture>
          <source media="(max-aspect-ratio: 4/5)" srcSet="/welcome/tall.webp" />
          <img ref={picture} src="/welcome/wide.webp" alt="" onError={(e) => (e.currentTarget.hidden = true)} />
        </picture>
        <div className="wf-headline">
          {HEADLINE.map((l) => (
            <span key={l}><i>{l}</i></span>
          ))}
        </div>
        <div className="wf-note">
          {NOTE.map((l) => (
            <span key={l}><i>{l}</i></span>
          ))}
        </div>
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
