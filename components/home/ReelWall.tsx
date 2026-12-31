"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import Still from "./Still";

// The example Reels at the top of the homepage. One plays large, where its
// words can be read; the others wait beside it as plain pictures of the
// people, and tapping one swaps it in. Only the large Reel is a video. Until the
// visitor taps a person the first Reel repeats, so nobody downloads the others
// unasked; after a tap, each Reel is followed by the next person's. With
// reduced motion or data saving a Reel plays only when asked, and stops at its
// end. It pauses off screen, and one button stops or starts it.

export type WallReel = { who: string; src: string; poster: string; still: string; label: string };

export default function ReelWall({ reels }: { reels: WallReel[] }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const wants = useRef(false);
  const seen = useRef(false);
  /** Reduced motion or data saving: nothing starts unasked. */
  const still = useRef(false);
  /** The visitor picked a person. */
  const picked = useRef(false);
  const message = useRef<HTMLParagraphElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  /** Positions of the Reels: the first is the large one. */
  const [order, setOrder] = useState(() => reels.map((_, i) => i));
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState("");
  const now = reels[order[0]];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    still.current = Boolean(reduced || saveData);
    wants.current = !still.current;
    const io = new IntersectionObserver(([e]) => {
      seen.current = e.isIntersecting;
      const v = video.current;
      if (!v) return;
      if (e.isIntersecting && wants.current) void v.play().catch(() => {});
      else {
        v.pause();
        if (still.current) wants.current = false;
      }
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
  const ended = () => {
    if (still.current) wants.current = false;
    else if (picked.current) {
      setSaid(""); // It named the Reel that just ended; a second tap on that person is then announced again.
      show(order.indexOf((order[0] + 1) % reels.length));
    }
    else void video.current?.play().catch(() => {});
  };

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
          onEnded={ended}
          onError={() => {
            // The button goes, so focus moves to the message instead of being lost.
            if (document.activeElement === control.current) message.current?.focus();
            setFailed(true);
            setPlaying(false);
          }}
        />
        <span className="hf-who">{now.who}</span>
        <p className="hf-failed" role="status" ref={message} tabIndex={-1}>{failed ? "This video didn't load." : ""}</p>
        {!failed && (
          <button
            ref={control}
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
      <p className="sr-only" role="status">{said}</p>
      {order.slice(1).map((r, i) => (
        <button
          key={i}
          type="button"
          className="hf-pick"
          aria-label={`Show the ${reels[r].who.toLowerCase()} example Reel`}
          onClick={() => {
            wants.current = true;
            picked.current = true;
            setSaid(`Now showing the ${reels[r].who.toLowerCase()} example Reel.`);
            show(i + 1);
          }}
        >
          <Still src={reels[r].still} />
          <span>{reels[r].who}</span>
        </button>
      ))}
    </div>
  );
}
