"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import Still from "./Still";

// The example Reels at the top of the homepage. One plays large, where its
// words can be read; the others wait beside it as plain pictures of the
// people, and tapping one swaps it in. When a Reel ends the next person's
// starts. Only the large Reel is a video, so only one file loads at a time.
// It starts on its own only when motion is allowed and the person has not
// asked to save data, stops when off screen, and one button stops or starts it.

export type WallReel = { who: string; src: string; poster: string; still: string; label: string };

export default function ReelWall({ reels }: { reels: WallReel[] }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const wants = useRef(false);
  const seen = useRef(false);
  /** Positions of the Reels: the first is the large one. */
  const [order, setOrder] = useState(() => reels.map((_, i) => i));
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const now = reels[order[0]];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    wants.current = !reduced && !saveData;
    const io = new IntersectionObserver(([e]) => {
      seen.current = e.isIntersecting;
      const v = video.current;
      if (!v) return;
      if (e.isIntersecting && wants.current) void v.play().catch(() => {});
      else v.pause();
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // A new Reel in the large place: play it if the last one was playing. It can also have failed before this code ran.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    setFailed(v.error != null);
    if (seen.current && wants.current) void v.play().catch(() => {});
  }, [now.src]);

  const show = (place: number) => setOrder((o) => o.map((r, i) => (i === 0 ? o[place] : i === place ? o[0] : r)));
  /** The next person in the page's own order, whatever was tapped before. */
  const next = () => show(order.indexOf((order[0] + 1) % reels.length));

  return (
    <div className="hf-wall" ref={box}>
      <div className="hf-big">
        <video
          key={now.src}
          ref={video}
          src={now.src}
          poster={now.poster}
          muted
          playsInline
          preload="metadata"
          aria-label={now.label}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={next}
          onError={() => { setFailed(true); setPlaying(false); }}
        />
        <span className="hf-who">{now.who}</span>
        {failed ? (
          <p className="hf-failed" role="status">This video didn&apos;t load.</p>
        ) : (
          <button
            type="button"
            className="hm-reel-ctl"
            aria-label={`${playing ? "Pause" : "Play"} the ${now.who.toLowerCase()} example Reel`}
            onClick={() => {
              wants.current = !playing;
              if (playing) video.current?.pause();
              else void video.current?.play().catch(() => {});
            }}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </button>
        )}
      </div>
      {order.slice(1).map((r, i) => (
        <button
          key={i}
          type="button"
          className="hf-pick"
          aria-label={`Show the ${reels[r].who.toLowerCase()} example Reel`}
          onClick={() => { wants.current = true; show(i + 1); }}
        >
          <Still src={reels[r].still} />
          <span>{reels[r].who}</span>
        </button>
      ))}
    </div>
  );
}
