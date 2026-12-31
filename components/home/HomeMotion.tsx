"use client";

import { useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// The homepage's motion, in one place: reveals that happen once as a block
// enters, rise 24px or less, finish within half a second and never loop. The
// opening is never hidden first, so the promise and its buttons are readable
// before any script has run, on a slow phone too. Reduced motion turns all of
// it off: everything is already in its final state in the markup.

gsap.registerPlugin(ScrollTrigger);

const EASE = "power3.out";

export default function HomeMotion() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.querySelector<HTMLElement>(".hm");
    if (!root) return;
    root.dataset.motion = "on";

    const ctx = gsap.context(() => {
      // Anything marked data-reveal, once, as it enters
      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
        const children = el.dataset.reveal === "children" ? Array.from(el.children) : [el];
        gsap.set(children, { opacity: 0, y: 20 });
        ScrollTrigger.create({
          trigger: el,
          start: "top 82%",
          once: true,
          onEnter: () => gsap.to(children, { opacity: 1, y: 0, duration: 0.5, ease: EASE, stagger: children.length > 1 ? 0.06 : 0 }),
        });
      });
    }, root);

    return () => {
      ctx.revert();
      delete root.dataset.motion;
    };
  }, []);

  return null;
}
