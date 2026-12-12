"use client";

import ReuseVideo from "@/components/ReuseVideo";
import RepurposeCard from "@/components/RepurposeCard";
import RepostSettings from "@/components/settings/RepostSettings";
import { repostPicks, REPOST_DEFAULTS } from "@/lib/smartRepost";

// Fixture only: an Instagram Reel 120 days old at 2.4 times the median of 12 posts.
const NOW = Date.parse("2026-12-10T12:00:00Z");
const picks = repostPicks({
  posts: [{ ref: { kind: "instagram", id: "fixture-1" }, platform: "instagram", externalId: "fixture-1", caption: "How we roll our croissants by hand", kind: "video", format: "Reel", thumb: null, permalink: null, postedAt: new Date(NOW - 120 * 86_400_000).toISOString(), multiplier: 2.4, sample: 12, metric: "interactions" }],
  held: [], connected: ["instagram"], settings: { ...REPOST_DEFAULTS, enabled: true }, now: NOW,
});

export default function ReuseLab() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "var(--sp-8) var(--sp-4)", display: "grid", gap: "var(--sp-6)" }}>
      <section><h2>Reuse video</h2><ReuseVideo source={{ kind: "instagram", id: "fixture-1" }} from="instagram" /></section>
      <section><RepurposeCard candidates={picks} variant="again" /></section>
      <section><h2>Reposting setting</h2><RepostSettings canEdit planAllows /></section>
    </main>
  );
}
