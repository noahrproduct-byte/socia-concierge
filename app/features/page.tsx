import type { Metadata } from "next";
import Link from "next/link";
import HomeNav from "@/components/home/HomeNav";
import HomeFooter from "@/components/home/HomeFooter";
import FeatureDirectory from "@/components/marketing/FeatureDirectory";
import { marketingFonts } from "@/components/home/fonts";
import { FEATURES, FEATURES_PATH, featureHref } from "@/lib/marketing/features";
import { START_HREF, START_LABEL } from "@/lib/signups";
import "@/components/home/home.css";
import "@/components/marketing/mk.css";

// The public features directory. Static: the list comes from
// lib/marketing/features.ts, and the category filter runs in the browser.

const DESCRIPTION =
  "From figuring out what to post to creating professional videos and growing your audience, SOCIA brings your entire social media workflow together.";

export const metadata: Metadata = {
  title: "Features: Social Media Planning, Video, Scheduling and Analytics | SOCIA",
  description:
    "Every SOCIA feature in one place: a weekly content planner, competitor and trend research, an AI video editor, scheduling for Instagram, Facebook, YouTube and TikTok, and analytics.",
  alternates: { canonical: FEATURES_PATH },
  openGraph: { title: "SOCIA features", description: DESCRIPTION, url: FEATURES_PATH },
};

export default async function FeaturesPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams;
  return (
    <div className={`${marketingFonts} hm mk-page`}>
      <HomeNav signedIn={false} current={FEATURES_PATH} />
      <main>
        <header className="hm-wrap mk-head">
          <h1 className="hm-h2">
            Everything your social media team does. <em>In one platform.</em>
          </h1>
          <p className="hm-lead">{DESCRIPTION}</p>
        </header>

        <div className="hm-wrap">
          <FeatureDirectory initial={category} />
        </div>

        <section className="hm-wrap mk-cta" aria-labelledby="mk-cta-heading">
          <div className="mk-cta-in">
            <div>
              <h2 id="mk-cta-heading" className="mk-cta-title">Start with your own account</h2>
              <p className="hm-body">The Free plan includes an account audit, a content plan and scheduling. Upgrade when you need more.</p>
            </div>
            <div className="mk-cta-actions">
              <Link href={START_HREF} className="hm-btn hm-btn--primary hm-btn--lg">
                {START_LABEL}
              </Link>
              <Link href="/pricing" className="hm-btn hm-btn--outline hm-btn--lg">
                See plans and prices
              </Link>
            </div>
          </div>
        </section>

        {/* Plain links to every feature page, for people without scripts and for crawlers. */}
        <nav className="hm-wrap mk-index" aria-label="All feature pages">
          <h2 className="mk-panel-title">All feature pages</h2>
          <ul>
            {FEATURES.map((f) => (
              <li key={f.slug}>
                <Link href={featureHref(f.slug)}>{f.name}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>
      <HomeFooter onHome={false} />
    </div>
  );
}
