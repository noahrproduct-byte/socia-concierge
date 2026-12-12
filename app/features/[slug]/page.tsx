import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import HomeNav from "@/components/home/HomeNav";
import HomeFooter from "@/components/home/HomeFooter";
import { FeaturePreview } from "@/components/home/FeatureExplorer";
import FeatureIcon from "@/components/marketing/FeatureIcon";
import { FeatureCard } from "@/components/marketing/FeatureDirectory";
import { marketingFonts } from "@/components/home/fonts";
import { CATEGORIES, FEATURES, FEATURES_PATH, featureBySlug, featureHref, planSentence, statusLabel, type MarketingFeature } from "@/lib/marketing/features";
import { START_HREF, START_LABEL } from "@/lib/signups";
import "@/components/home/home.css";
import "@/components/marketing/mk.css";

// One template for every feature page. Priority features carry a full page
// (benefits, how it works, use cases, questions); the rest a short one (three
// points). The window is an example from the homepage's feature explorer,
// labelled Example, and only where one exists. Coming-soon features say so
// and send people to the plans instead of a sign-up promise.

export const dynamicParams = false;
export function generateStaticParams() {
  return FEATURES.map((f) => ({ slug: f.slug }));
}

const describe = (f: MarketingFeature) => f.page?.seoDescription ?? `${f.summary} ${planSentence(f)}`.slice(0, 160);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const f = featureBySlug((await params).slug);
  if (!f) return {};
  const title = f.page?.seoTitle ?? `${f.name} | SOCIA`;
  return {
    title,
    description: describe(f),
    alternates: { canonical: featureHref(f.slug) },
    openGraph: { title, description: describe(f), url: featureHref(f.slug) },
  };
}

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const f = featureBySlug((await params).slug);
  if (!f) notFound();
  const page = f.page;
  const label = statusLabel(f);
  const soon = f.status === "coming_soon";
  const category = CATEGORIES.find((c) => c.id === f.categories[0]);
  const related = f.related.map((s) => featureBySlug(s)).filter((x): x is MarketingFeature => !!x);

  return (
    <div className={`${marketingFonts} hm mk-page`}>
      <HomeNav signedIn={false} current={featureHref(f.slug)} />
      <main>
        <header className="hm-wrap mk-fhead">
          <nav aria-label="Breadcrumb" className="mk-crumbs">
            <ol>
              <li><Link href={FEATURES_PATH}>Features</Link></li>
              {category && <li><Link href={`${FEATURES_PATH}?category=${category.id}`}>{category.name}</Link></li>}
              <li aria-current="page">{f.name}</li>
            </ol>
          </nav>
          <p className="mk-fname">
            <FeatureIcon name={f.icon} size={18} /> {f.name}
            {label && <i className={`mk-tag${soon ? " is-soon" : ""}`}>{label}</i>}
          </p>
          <h1 className="hm-h2">{page?.headline ?? f.summary}</h1>
          {page && <p className="hm-lead">{page.intro}</p>}
          <div className="mk-fhead-actions">
            {soon ? (
              <Link href={FEATURES_PATH} className="hm-btn hm-btn--primary hm-btn--lg">See features available today</Link>
            ) : (
              <Link href={START_HREF} className="hm-btn hm-btn--primary hm-btn--lg">{START_LABEL}</Link>
            )}
            <Link href="/pricing" className="hm-btn hm-btn--outline hm-btn--lg">See plans and prices</Link>
          </div>
          <p className="hm-small mk-plan">{planSentence(f)}</p>
        </header>

        {f.preview && (
          <div className="hm-wrap mk-preview">
            <FeaturePreview id={f.preview} />
            <p className="hm-caption">Example screen with sample data. Your own account shows your own posts and results.</p>
          </div>
        )}

        {page ? (
          <>
            <section className="hm-wrap mk-sec" aria-labelledby="mk-benefits">
              <h2 id="mk-benefits" className="mk-sec-title">What you get</h2>
              <ul className="mk-benefits">
                {page.benefits.map((b) => (
                  <li key={b.title}>
                    <h3>{b.title}</h3>
                    <p>{b.text}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section className="hm-wrap mk-sec mk-split" aria-labelledby="mk-how">
              <h2 id="mk-how" className="mk-sec-title">How it works</h2>
              <ol className="mk-steps">
                {page.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </section>

            <section className="hm-wrap mk-sec mk-split" aria-labelledby="mk-uses">
              <h2 id="mk-uses" className="mk-sec-title">Who it helps</h2>
              <dl className="mk-uses">
                {page.useCases.map((u) => (
                  <div key={u.who}>
                    <dt>{u.who}</dt>
                    <dd>{u.text}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="hm-wrap mk-sec mk-split" aria-labelledby="mk-faq">
              <h2 id="mk-faq" className="mk-sec-title">Questions</h2>
              <div className="mk-faq">
                {page.faqs.map((q) => (
                  <details key={q.q}>
                    <summary>{q.q}</summary>
                    <p>{q.a}</p>
                  </details>
                ))}
              </div>
            </section>
          </>
        ) : (
          <section className="hm-wrap mk-sec mk-split" aria-labelledby="mk-points">
            <h2 id="mk-points" className="mk-sec-title">{soon ? "What it will do" : "What you can do"}</h2>
            <ul className="mk-steps is-plain">
              {(f.points ?? []).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="hm-wrap mk-cta" aria-labelledby="mk-cta-heading">
          <div className="mk-cta-in">
            <div>
              <h2 id="mk-cta-heading" className="mk-cta-title">{soon ? "Use SOCIA today" : `Try ${f.name} on your own account`}</h2>
              <p className="hm-body">{soon ? "Start with the planning, video, scheduling and analytics features that are available now." : planSentence(f)}</p>
            </div>
            <div className="mk-cta-actions">
              <Link href={START_HREF} className="hm-btn hm-btn--primary hm-btn--lg">{START_LABEL}</Link>
              <Link href="/pricing" className="hm-btn hm-btn--outline hm-btn--lg">See plans and prices</Link>
            </div>
          </div>
        </section>

        {related.length > 0 && (
          <section className="hm-wrap mk-sec" aria-labelledby="mk-related">
            <h2 id="mk-related" className="mk-sec-title">Works well with</h2>
            <ul className="mk-grid">
              {related.map((r) => (
                <li key={r.slug}>
                  <FeatureCard f={r} />
                </li>
              ))}
            </ul>
            <p className="mk-all">
              <Link href={FEATURES_PATH} className="hm-btn hm-btn--outline">Explore all features</Link>
            </p>
          </section>
        )}
      </main>
      <HomeFooter onHome={false} />
    </div>
  );
}
