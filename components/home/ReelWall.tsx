"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

// The example Reels at the top of the homepage: one large, four small, each
// named by the kind of person it is for. All muted and looping. They start on
// their own only when motion is allowed and the person has not asked to save
// data, stop when off screen, and one button stops or starts them all.

export type WallReel = { who: string; src: string; poster: string; label: string };

export default function ReelWall({ reels }: { reels: WallReel[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);

  const run = (on: boolean) => {
    ref.current?.querySelectorAll("video").forEach((v) => {
      if (on) void v.play().catch(() => {});
      else v.pause();
    });
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (reduced || saveData) stopped.current = true;
    const io = new IntersectionObserver(([e]) => run(e.isIntersecting && !stopped.current), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="hf-wall" ref={ref}>
      {reels.map((r, i) => (
        <div key={r.who} className="hf-tile">
          <video
            src={r.src}
            poster={r.poster}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={r.label}
            onPlay={i === 0 ? () => setPlaying(true) : undefined}
            onPause={i === 0 ? () => setPlaying(false) : undefined}
          />
          <span>{r.who}</span>
        </div>
      ))}
      <button
        type="button"
        className="hm-reel-ctl"
        aria-label={playing ? "Pause the example Reels" : "Play the example Reels"}
        onClick={() => {
          stopped.current = playing;
          run(!playing);
        }}
      >
        {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
      </button>
    </div>
  );
}
