"use client";

import OnboardingFlow from "@/components/OnboardingFlow";
import ReadReveal from "@/components/ReadReveal";
import type { Understanding } from "@/lib/intel/understanding";

// A made-up account, for looking at the screens only (app/dev/onboarding-lab).
const SAMPLE: Understanding = {
  analyzed_at: "2027-01-01T12:00:00Z",
  facts: [{ platform: "instagram", handle: "@example", followers: 1240, bio: null, postsSampled: 20, postsLast30: 9, postsPerWeek: 2.1, formats: [{ format: "Reel", count: 14 }, { format: "Photo", count: 6 }],
    standouts: [{ text: "How we shape the Sunday loaf before anyone is awake", format: "Reel", multiple: 6.4, metric: "views", value: 5300, usual: 820 }] }],
  account_type: null, niche: { value: { category: "Food & Restaurant", subcategory: "Bakery", specific: null }, confidence: 90, evidence: [] },
  audience: null, geography: null, personality: null, themes: [], suggested_goal: null, limitations: [],
};

export default function OnboardingLab({ show }: { show: string }) {
  if (show === "connect") {
    return <OnboardingFlow initial={{ step: "connect", tableReady: true, niche: null, brandName: null, detail: null, introSeen: true }}
      connections={[{ id: "Instagram", href: "#", connectedAs: null }, { id: "YouTube", href: "#", connectedAs: null }]} />;
  }
  return <div className="ob-root"><div className="ob-shell"><ReadReveal understanding={SAMPLE} onContinue={() => undefined} /></div></div>;
}
