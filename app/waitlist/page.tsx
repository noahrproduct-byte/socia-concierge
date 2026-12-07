import type { Metadata, Viewport } from "next";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { CalendarCheck, Clapperboard, Lightbulb, TrendingUp } from "lucide-react";
import { marketingFonts } from "@/components/home/fonts";
import WaitlistForm from "@/components/waitlist/WaitlistForm";
import WaitlistProgress from "@/components/waitlist/WaitlistProgress";
import { waitlistCount } from "@/lib/waitlist/server";
import { CONTACT_EMAIL, openPlatformsText } from "@/lib/platformStatus";
import "./waitlist.css";

const TITLE = "SOCIA: your entire social media team, powered by AI";
const DESCRIPTION = "Discover what to post, understand what's trending, create better content, edit your videos and manage your social media. All in one place. Join the waitlist.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/waitlist" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/waitlist", siteName: "SOCIA", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

// Rebuilt at most every 10 seconds with the real count; the counter then keeps itself current.
export const revalidate = 10;

export const viewport: Viewport = { themeColor: "#f7f6f3", colorScheme: "light" };

// The public waitlist page: one statement, one email field, a look at the
// product and four things it does. The screen shown is the homepage's
// rebuilt Dashboard on its fictional example account, and says so. No
// numbers, dates, offers or quotes SOCIA hasn't got: the counter is the real
// number of signups, and the 25% offer is Noah's (2026-12-06).
const DOES = [
  {
    icon: Lightbulb,
    title: "Know what to post",
    body: "SOCIA reads your account and the accounts you compete with, then plans your week: the idea, the hook and when to publish, with the reason for each.",
    gain: "No more blank calendar.",
  },
  {
    icon: TrendingUp,
    title: "See what's trending in your niche",
    body: "The hooks, topics and Reels taking off for accounts like yours, with the numbers behind them, so you can adapt them to your business.",
    gain: "Make what's working now.",
  },
  {
    icon: Clapperboard,
    title: "Make and edit your videos",
    body: "Upload your clips and SOCIA watches them, cuts the best parts, adds captions and music, and writes the caption to go with it.",
    gain: "Less time editing, more time posting.",
  },
  {
    icon: CalendarCheck,
    title: "Schedule, publish and learn",
    body: `Plan and publish to ${openPlatformsText()} from one calendar, then see what each post did and what to try next.`,
    gain: "Everything in one calendar.",
  },
];

const SHOT_ALT = "SOCIA's Dashboard on an example account, labelled example data. Today lists four things: today's post goes out at 6:30 PM, the best posting window is 5 to 7 PM, 3 comments are waiting for a reply, and an Instagram Reel is taking off.";

export default async function WaitlistPage() {
  const total = await waitlistCount();
  // The phone gets the window as SOCIA lays it out on a phone, so it can be read.
  const common = { alt: SHOT_ALT, priority: true } as const;
  const { props: desk } = getImageProps({ ...common, src: "/waitlist/dashboard.webp", width: 2080, height: 902, sizes: "(max-width: 1120px) 100vw, 1080px" });
  const { props: phone } = getImageProps({ ...common, src: "/waitlist/dashboard-phone.webp", width: 1080, height: 1554, sizes: "100vw" });
  return (
    <div className={`wl ${marketingFonts}`}>
      <header className="wl-top wl-wrap">
        <Link href="/waitlist" className="wl-brand" aria-label="SOCIA waitlist">
          <Image src="/brand/socia-mark.png" alt="" width={28} height={28} className="wl-mark" priority />
          <span>SOCIA</span>
        </Link>
      </header>

      <main id="main">
        <section className="wl-hero wl-wrap" aria-labelledby="wl-title">
          <h1 id="wl-title" className="wl-h1">
            Your entire social media team. <em>Powered by AI.</em>
          </h1>
          <p className="wl-lead">
            Discover what to post, understand what&apos;s trending, create better content, edit your videos and manage your social media. All in one place.
          </p>
          <WaitlistProgress initial={total} />
          <WaitlistForm place="hero" />
        </section>

        <figure className="wl-shot wl-wrap">
          <div className="wl-shot-frame">
            <picture>
              <source media="(max-width: 560px)" srcSet={phone.srcSet} width={1080} height={1554} />
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <img {...desk} />
            </picture>
          </div>
          <figcaption className="wl-caption">The SOCIA Dashboard, shown on an example account.</figcaption>
        </figure>

        <section className="wl-does wl-wrap" aria-labelledby="wl-does-title">
          <h2 id="wl-does-title" className="wl-h2">
            The work of a social media team, <em>in one app.</em>
          </h2>
          <p className="wl-sub">Built for businesses and creators who&apos;d rather spend their time on the business than on the feed.</p>
          <ul className="wl-list">
            {DOES.map(({ icon: Icon, title, body, gain }) => (
              <li key={title} className="wl-item">
                <Icon className="wl-icon" size={20} strokeWidth={1.75} aria-hidden />
                <h3 className="wl-h3">{title}</h3>
                <p>{body}</p>
                <p className="wl-gain">{gain}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="wl-end wl-wrap" aria-labelledby="wl-end-title">
          <h2 id="wl-end-title" className="wl-h2">
            Be first in line <em>for SOCIA.</em>
          </h2>
          <p className="wl-sub">Leave your email and we&apos;ll let you know when your access is ready.</p>
          <WaitlistForm place="end" />
        </section>
      </main>

      <footer className="wl-foot wl-wrap">
        <span>© {new Date().getFullYear()} SOCIA</span>
        <nav aria-label="Legal">
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </nav>
      </footer>
    </div>
  );
}
