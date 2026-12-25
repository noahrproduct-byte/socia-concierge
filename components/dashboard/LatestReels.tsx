"use client";

// Home's "Your latest Reels": the account's newest Reels with their views so far and how each is doing against the
// account's usual (lib/reelPace.ts). Every number is Instagram's, as SOCIA last synced it (lib/dashboardLoad.ts posts);
// a Reel whose views aren't read yet says so instead of showing zero. Nothing shows until the account has a Reel.

import Link from "next/link";
import { fmtNum, type PostCard } from "@/lib/overview";
import { reelVerdict } from "@/lib/reelPace";

const SHOW = 4;

function ago(iso: string, clock: Date): string {
  const days = Math.floor((new Date(clock.toDateString()).getTime() - new Date(new Date(iso).toDateString()).getTime()) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}

export default function LatestReels({ posts, usual, clock }: { posts: PostCard[]; usual: number | null; clock: Date | null }) {
  const reels = posts.filter((p) => p.isVideo).slice(0, SHOW);
  if (!reels.length) return null;
  return (
    <section className="s-hm-card s-hm-reels" aria-labelledby="s-hm-reels-h">
      <div className="s-hm-card-head">
        <h2 id="s-hm-reels-h">Your latest Reels</h2>
        <Link href="/analytics" className="s-link">Analytics</Link>
      </div>
      <ul className="s-hm-reel-row">
        {reels.map((p) => {
          const v = clock ? reelVerdict(p.views, usual, p.published, clock.getTime()) : null;
          const said = `${p.views != null ? `${fmtNum(p.views)} views` : "Views not read yet"}${clock ? `, ${ago(p.published, clock).toLowerCase()}` : ""}${v ? `, ${v.label}` : ""}`;
          const body = (
            <>
              <span className="s-hm-reel-pic">
                {/* eslint-disable-next-line @next/next/no-img-element -- Instagram's own cover URL, shown as it is */}
                {p.thumb ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
              </span>
              <span className="s-hm-reel-text">
                <b>{p.views != null ? `${fmtNum(p.views)} views` : "Views not read yet"}</b>
                {clock && <small>{ago(p.published, clock)}</small>}
                {v && <small className={`s-hm-reel-tag is-${v.tone}`}>{v.label}</small>}
              </span>
            </>
          );
          return (
            <li key={p.id}>
              {p.permalink ? (
                <a href={p.permalink} target="_blank" rel="noreferrer noopener" aria-label={`Open on Instagram: ${p.title}. ${said}`}>{body}</a>
              ) : (
                <div aria-label={`${p.title}. ${said}`}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="s-hm-reel-src">Views so far, from Instagram as of SOCIA&apos;s last sync.{usual != null ? ` Your usual is ${fmtNum(Math.round(usual))} views, the middle of your posts.` : ""}</p>
    </section>
  );
}
