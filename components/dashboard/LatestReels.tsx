"use client";

// Home's "Your latest Reels": the account's own newest Reels with their views and how each is doing (lib/reelPace.ts).
// Every number is Instagram's, as of SOCIA's last read of the posts (readAt); the verdict is measured at that read,
// never from today. A Reel whose views Instagram didn't report says so instead of showing zero. Collab posts another
// account published are left out. Nothing shows until the account has a Reel of its own.

import Link from "next/link";
import { Play } from "lucide-react";
import { fmtNum, type PostCard } from "@/lib/overview";
import { ownReels, reelVerdict } from "@/lib/reelPace";

const SHOW = 4;

function ago(iso: string, clock: Date): string {
  // Rounded, not floored: across a clock change two local midnights are 23 or 25 hours apart.
  const days = Math.round((new Date(clock.toDateString()).getTime() - new Date(new Date(iso).toDateString()).getTime()) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}
// A video with no cover falls back to the video file itself (lib/overview.ts), which an image can't show.
const cover = (thumb: string | null) => (thumb && !/\.(mp4|mov|m4v)(\?|$)/i.test(thumb) ? thumb : null);
const readDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function LatestReels({ posts, readAt, clock }: { posts: PostCard[]; readAt: string | null; clock: Date | null }) {
  const reels = ownReels(posts);
  const shown = reels.slice(0, SHOW);
  if (!shown.length) return null;
  return (
    <section className="s-hm-card s-hm-reels" aria-labelledby="s-hm-reels-h">
      <div className="s-hm-card-head">
        <h2 id="s-hm-reels-h">Your latest Reels</h2>
        <Link href="/analytics" className="s-link">Analytics</Link>
      </div>
      <ul className="s-hm-reel-row">
        {shown.map((p) => {
          const v = reelVerdict(p, reels, readAt);
          const views = p.views != null ? `${fmtNum(p.views)} views` : "No views reported";
          const body = (
            <>
              <span className="s-hm-reel-pic">
                {/* eslint-disable-next-line @next/next/no-img-element -- Instagram's own cover URL, shown as it is */}
                {cover(p.thumb) ? <img src={cover(p.thumb)!} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Play aria-hidden />}
              </span>
              <span className="s-hm-reel-text">
                <span className="s-sr">{/[.!?]$/.test(p.title.trim()) ? p.title.trim() : `${p.title.trim()}.`} </span>
                <b>{views}</b>
                {clock && <small><span className="s-sr">, </span>{ago(p.published, clock)}</small>}
                {v && (
                  <small className={`s-hm-reel-tag is-${v.tone}`}>
                    <span className="s-sr">, </span>
                    <span aria-hidden>{v.label}</span>
                    <span className="s-sr">{v.spoken}</span>
                  </small>
                )}
                {p.permalink && <span className="s-sr"> (opens Instagram in a new tab)</span>}
              </span>
            </>
          );
          return <li key={p.id}>{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer noopener">{body}</a> : <div>{body}</div>}</li>;
        })}
      </ul>
      <p className="s-hm-reel-src">
        {/* The read date waits for the clock, like every date on Home: the server's time zone isn't the viewer's. */}
        Views from Instagram{readAt && clock ? ` as of ${readDay(readAt)}` : ", as of SOCIA's last read"}. A Reel a week or older is compared with the middle views of your other Reels a week or older, from the last 50 posts SOCIA read.
      </p>
    </section>
  );
}
