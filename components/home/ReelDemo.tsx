"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

// The example Reel in the Content Studio section. Muted and looping; it starts
// on its own only when motion is allowed and the person has not asked to save
// data, and the button always lets them stop or start it.

export default function ReelDemo({ src, poster, label = "Example Reel: a latte being poured, shot on a phone", name = "example Reel" }: { src: string; poster: string; label?: string; name?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Paused by the person: scrolling away and back doesn't start it again. */
  const stopped = useRef(false);
  const message = useRef<HTMLParagraphElement>(null);
  const control = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // It can have failed before this code ran.
    if (v.error) setFailed(true);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    // Nothing starts or repeats unasked with either setting; it still pauses off screen.
    const still = Boolean(reduced || saveData);
    if (still) v.loop = false;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !still && !stopped.current) void v.play().catch(() => {});
        else if (!e.isIntersecting) v.pause();
      },
      { threshold: 0.4 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    stopped.current = !v.paused;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };

  return (
    <div className="hm-reel">
      <video
        ref={ref}
        src={src}
        poster={poster}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => {
          // The button goes, so focus moves to the message instead of being lost.
          if (document.activeElement === control.current) message.current?.focus();
          setFailed(true);
          setPlaying(false);
        }}
      />
      <p className="hf-failed" role="status" ref={message} tabIndex={-1}>{failed ? "This video didn't load." : ""}</p>
      {!failed && (
        <button ref={control} type="button" className="hm-reel-ctl" onClick={toggle} aria-label={`${playing ? "Pause" : "Play"} the ${name}`}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
      )}
    </div>
  );
}
