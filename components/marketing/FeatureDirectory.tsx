"use client";

import { useState } from "react";
import Link from "next/link";
import { CATEGORIES, FEATURES_PATH, featureHref, inCategory, statusLabel, type CategoryId, type MarketingFeature } from "@/lib/marketing/features";
import FeatureIcon from "./FeatureIcon";
import "./mk.css";

// The /features directory: categories on the left, feature cards on the
// right. Choosing a category filters instantly and writes ?category= to the
// address (no reload), so a filtered view can be shared and Back works within
// the page. Every card is one link to the feature's page.

type Choice = CategoryId | "all";
const CHOICES: { id: Choice; name: string }[] = [{ id: "all", name: "All features" }, ...CATEGORIES];
const isChoice = (v: string | undefined): v is Choice => !!v && CHOICES.some((c) => c.id === v);

export function FeatureCard({ f, headingLevel = 3 }: { f: MarketingFeature; headingLevel?: 2 | 3 }) {
  const label = statusLabel(f);
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <Link href={featureHref(f.slug)} className={`mk-card${f.status === "coming_soon" ? " is-soon" : ""}`}>
      <span className="mk-card-top">
        <span className="mk-card-icon">
          <FeatureIcon name={f.icon} size={20} />
        </span>
        {label && <i className={`mk-tag${f.status === "coming_soon" ? " is-soon" : ""}`}>{label}</i>}
      </span>
      <H className="mk-card-name">{f.name}</H>
      <p className="mk-card-text">{f.summary}</p>
      <span className="mk-card-more" aria-hidden>
        Discover more
      </span>
    </Link>
  );
}

export default function FeatureDirectory({ initial }: { initial?: string }) {
  const [choice, setChoice] = useState<Choice>(isChoice(initial) ? initial : "all");
  const items = inCategory(choice);
  const name = CHOICES.find((c) => c.id === choice)?.name ?? "All features";

  const pick = (c: Choice) => {
    setChoice(c);
    const url = c === "all" ? FEATURES_PATH : `${FEATURES_PATH}?category=${c}`;
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="mk-dir">
      <nav className="mk-dir-nav" aria-label="Feature categories">
        <ul>
          {CHOICES.map((c) => (
            <li key={c.id}>
              <button type="button" aria-pressed={choice === c.id} className={`mk-dir-cat${choice === c.id ? " is-on" : ""}`} onClick={() => pick(c.id)}>
                <span>{c.name}</span>
                <small>{inCategory(c.id).length}</small>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className="mk-dir-main" aria-labelledby="mk-dir-heading">
        <h2 id="mk-dir-heading" className="mk-dir-heading" aria-live="polite">
          {name} <span className="hm-mono">{items.length}</span>
        </h2>
        <ul className="mk-grid">
          {items.map((f) => (
            <li key={f.slug}>
              <FeatureCard f={f} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
