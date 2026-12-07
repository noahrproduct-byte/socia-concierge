"use client";

// The screens the active-brand rule (lib/backgroundAi) changes, on made-up data, for looking at them without an
// account, a database or the AI. Development and preview only (app/dev/background-lab). The components are the
// real ones; only their first state is given. Their buttons call the real routes, which answer signed-out
// requests with an error, and the components show their own error states.
import NicheScanCard from "@/components/NicheScanCard";
import AutomaticAiSwitch from "@/components/settings/AutomaticAiSwitch";
import ReelFeed from "@/components/discover/ReelFeed";
import { PageTitle } from "@/components/system";
import type { ScanView } from "@/lib/nicheScan/run";
import type { Playbook } from "@/lib/nicheScan/playbook";
import { pauseLine, pauseState } from "@/lib/backgroundAi/rule";

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

const evidence = (i: number, account: string) => ({
  id: `E${i}`, url: `https://www.instagram.com/reel/LABBG${i}/`, account, platform: "instagram", multiplier: 3 + i, views: 40_000 + i * 9_000, basis: "views", publishedAt: ago(10 + i),
});

const PLAYBOOK: Playbook = {
  v: 1, niche: "Pizza restaurant", builtAt: ago(19),
  scanned: { accounts: 14, reels: 112, studied: 40, from: ago(60), to: ago(19) },
  formats: [{ key: "f1", label: "Dough to first slice in one take", reels: 9, accounts: 5, medianMultiplier: 4.2, evidence: [evidence(1, "@napoli_corner"), evidence(2, "@slicehouse")] }],
  texts: [{ template: "Day {n} of {thing}", examples: ["Day 3 of perfecting our crust"], reels: 6, accounts: 4, evidence: [evidence(3, "@crustlab")] }],
  hooks: [{ template: "POV: {moment}", examples: ["POV: the oven hits 450 degrees"], reels: 5, accounts: 3, evidence: [evidence(4, "@woodfired_co")] }],
  ctas: [], avoid: [], notes: [],
};

const view = (paused: ScanView["paused"]): ScanView => ({ jobId: null, progress: null, playbook: PLAYBOOK, playbookAt: ago(19), niche: "Pizza restaurant", paused });

const TREND_PAUSED = pauseLine(pauseState(null, { since: ago(1) }, false), { what: "Automatic trend updates" });

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="s-stack">
      <h2 className="s-section-title">{title}</h2>
      {children}
    </section>
  );
}

export default function BackgroundLab() {
  return (
    <main className="s-stack">
      <PageTitle title="Automatic AI lab" meta="Made-up data. Buttons call the real routes and fail when signed out." />

      <Section title="Niche card: automatic updates running">
        <NicheScanCard initial={view(null)} />
      </Section>
      <Section title="Niche card: paused, brand not used lately">
        <NicheScanCard initial={view("inactive")} />
      </Section>
      <Section title="Niche card: automatic updates switched off">
        <NicheScanCard initial={view("switched_off")} />
      </Section>
      <Section title="Niche card, compact: paused">
        <NicheScanCard compact initial={view("inactive")} />
      </Section>

      <Section title="Automatic niche research: loading">
        <AutomaticAiSwitch canEdit initial={{ on: null, loading: true }} />
      </Section>
      <Section title="Automatic niche research: could not load">
        <AutomaticAiSwitch canEdit initial={{ on: null, failed: true }} />
      </Section>
      <Section title="Automatic niche research: on">
        <AutomaticAiSwitch canEdit initial={{ on: true }} />
      </Section>
      <Section title="Automatic niche research: off">
        <AutomaticAiSwitch canEdit initial={{ on: false }} />
      </Section>
      <Section title="Automatic niche research: member, read only">
        <AutomaticAiSwitch canEdit={false} initial={{ on: true }} />
      </Section>

      <Section title="Discover Trending: automatic discovery paused">
        <ReelFeed
          recommended={[]} trending={[]} trendingNext={null} trendingWaiting={0} trendAuto trendUpdatedAt={ago(9)} trendPaused={TREND_PAUSED}
          trendCanManage adapted={[]} now={new Date(NOW).toISOString()} nicheAccess nicheUpgrade={null} emptyWhy=""
        />
      </Section>
    </main>
  );
}
