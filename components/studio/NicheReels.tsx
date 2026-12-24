"use client";
/* eslint-disable @next/next/no-img-element -- the platform's own cover images; next/image can't proxy them */

// What's going viral in the brand's niche, as pictures: the covers of the Reels that took off by their own
// published numbers (app/api/dashboard/viral, the same Reels Discover and the Video editor's "Make it like one of
// these" show). Replaced the text playbook in Content Studio on 2026-12-23 (Noah: "it should have the real pictures
// instead of having the text, because nobody's gonna read all of that"). Each cover opens the Reel on its platform.
// With no access, nothing proven or an error, the row isn't shown: nothing made up fills it.
import { useEffect, useState } from "react";
import { ArrowRight, Play } from "lucide-react";
import type { ViralPick, ViralReel } from "@/lib/viralPick";
import { day } from "@/lib/nicheScan/cardLines";

const PLATFORM: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };
const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(n));

/** Why it's here, in its own numbers: its multiple of the account's usual, else its views; null when neither came back. */
function proof(r: ViralReel): string | null {
  if (r.multiplier != null) return `${r.multiplier >= 10 ? r.multiplier.toFixed(0) : r.multiplier.toFixed(1)}× their usual`;
  return r.views != null ? `${fmt(r.views)} views` : null;
}

export default function NicheReels() {
  const [d, setD] = useState<ViralPick | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/dashboard/viral?max=6")
      .then((r) => (r.ok ? (r.json() as Promise<ViralPick>) : null))
      .then((j) => { if (alive) setD(j); })
      .catch(() => { if (alive) setD(null); });
    return () => { alive = false; };
  }, []);

  if (!d?.access || !d.reels.length) return null;
  const niche = d.niche ? d.niche.toLowerCase() : "your niche";
  return (
    <section className="sd-trend" aria-labelledby="sd-trend-h">
      <div className="sd-trend-head">
        <h2 id="sd-trend-h">Going viral in {niche}</h2>
        <a className="s-link" href="/discover">See more <ArrowRight size={13} aria-hidden /></a>
      </div>
      <ul className="sd-trend-row">
        {d.reels.slice(0, 6).map((r) => {
          const who = r.accountHandle ? `@${r.accountHandle}` : r.accountName;
          const why = proof(r);
          return (
            <li key={r.url}>
              <a href={r.url} target="_blank" rel="noopener noreferrer" aria-label={`Watch the ${r.format} by ${who} on ${PLATFORM[r.platform] ?? r.platform}${why ? `, ${why}` : ""}`}>
                <span className="sd-trend-pic">
                  {r.thumb ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="sd-trend-blank">{r.format}</span>}
                  <span className="sd-trend-play" aria-hidden><Play size={14} /></span>
                </span>
                <b>{who}</b>
                {why && <small>{why}</small>}
              </a>
            </li>
          );
        })}
      </ul>
      <p className="sd-trend-src">Each account&apos;s own numbers{d.readAt ? `, read ${day(d.readAt)}` : ", as of SOCIA's last read"}. &ldquo;Their usual&rdquo; is that account&apos;s median.</p>
    </section>
  );
}
