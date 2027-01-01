import Image from "next/image";
import { YEARLY_PER_MONTH, isPaidPlanId, money, yearlySaving } from "@/lib/yearly";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { PLANS, SALE_ORDER, formatHistory, type PlanId } from "@/lib/plans";
import { MONTHLY_CREDITS, actionCredits } from "@/lib/credits/config";
import { CONTACT_EMAIL, OFFLINE_LIST, awaitingAccessText, openPlatformsText } from "@/lib/platformStatus";
import HomeNav from "./HomeNav";
import HomeFooter from "./HomeFooter";
import HomeFaq from "./HomeFaq";
import HomeMotion from "./HomeMotion";
import { Clipper, Connected, Editor, HeroShow, Included, Insight, Manager, Planner } from "./Flagship";
import IntroGate from "@/components/intro/IntroGate";
import { LaunchBadge, LaunchKeep, LaunchOffer, LaunchWas, PlanCredits } from "@/components/pricing/Launch";
import OfferPopup from "@/components/pricing/OfferPopup";
import { OfferPeriod } from "@/components/pricing/visitOfferClock";
import { launchLeft } from "@/lib/launch";
import "./home.css";
import { START_HREF, START_LABEL } from "@/lib/signups";

// The public homepage. Every screen shown is an HTML example of a real SOCIA
// screen, labelled "Example"; every number on them is illustrative and says
// what it is compared with. Nothing here is a testimonial, a logo wall or a
// count SOCIA has not measured. The visual system is documented in home.css.

const FAQ = [
  {
    q: "Which platforms does SOCIA support?",
    a: `${openPlatformsText()} connect today: analytics, scheduling and publishing.${OFFLINE_LIST.length ? ` ${OFFLINE_LIST.map(awaitingAccessText).join(" ")} To ask about ${OFFLINE_LIST.length > 1 ? "either one" : "it"}, email ${CONTACT_EMAIL}.` : ""}`,
  },
  {
    q: "What does the free plan include?",
    a: `One Brand Workspace, ${MONTHLY_CREDITS.free.toLocaleString("en-US")} AI credits a month, ${PLANS.free.limits.competitors} competitors, ${formatHistory(PLANS.free.limits.analytics_history_days)} of analytics history, scheduling and publishing, breakout alerts, Content Studio's Video editor, and read-only access for AI assistants. The pricing page lists every limit.`,
  },
  {
    q: "How do AI credits work?",
    a: `Every plan comes with AI credits each month, and every AI feature uses them from the same balance: ${actionCredits("ask_socia")} for an Ask SOCIA question, ${actionCredits("content_studio")} for a video rating, ${actionCredits("animated_videos")} for an animated video. Each feature shows what it uses before you start. Monthly credits refill on the 1st and don't carry over.`,
  },
  {
    q: "Does SOCIA post for me?",
    a: "Only what is put on your Calendar. Nothing publishes until you, or an approver on your team, schedule it. On paid plans an AI assistant you connect can create and schedule posts within your plan's limits, and you can withdraw them before they go out.",
  },
  {
    q: "Where do the numbers come from?",
    a: "From each platform's own API, for the accounts you connect. When a platform does not report a metric, SOCIA says so instead of showing a zero.",
  },
  {
    q: "How does SOCIA use my data?",
    a: "To build your analytics, plans and recommendations. It is not sold. Disconnect a platform and SOCIA deletes that platform's history. The privacy policy has the full list of what is stored and for how long.",
  },
  {
    q: "Can I cancel?",
    a: "Yes. Plans are billed monthly with no lock-in. A downgrade takes effect at the end of the period you have paid for.",
  },
];

/** What each plan's card lists after its brands and AI credits. The credits follow the price the card shows, so they are drawn with it (PlanCredits). */
const brands = (id: PlanId) => { const w = PLANS[id].limits.workspaces; return `${w} Brand ${w === 1 ? "Workspace" : "Workspaces"}`; };
const PLAN_LINES: Record<PlanId, string[]> = Object.fromEntries(
  SALE_ORDER.map((id) => {
    const l = PLANS[id].limits;
    return [
      id,
      [
        `${l.competitors} competitors per brand`,
        `${formatHistory(l.analytics_history_days)} of analytics history`,
        l.team_members > 1 ? `${l.team_members} team members` : "Single user",
      ],
    ];
  }),
) as Record<PlanId, string[]>;

export default function Home({ signedIn, intro = false, yearly = false }: { signedIn: boolean; intro?: boolean; /** Yearly plans are on sale (lib/yearly.ts). */ yearly?: boolean }) {
  const startHref = signedIn ? "/dashboard" : START_HREF;
  const startLabel = signedIn ? "Open your dashboard" : START_LABEL;

  return (
    <OfferPeriod launchLeftMs={launchLeft()}>
    <div className="hm">
      <HomeMotion />
      <HomeNav signedIn={signedIn} />

      <main>
        {/* ---- hero: the promise, then a finished video and the work behind it ---- */}
        <section className="hm-hero hf-hero" aria-labelledby="hm-h1">
          <div className="hm-wrap hf-hero-in">
            <div className="hf-hero-copy">
              <h1 id="hm-h1" className="hm-h1">
                Your entire AI social media team. <em>In one place.</em>
              </h1>
              <p className="hm-lead">For creators and businesses. SOCIA researches your market, plans your week, edits your videos and manages your posts.</p>
              <div className="hm-hero-cta">
                <Link href={startHref} className="hm-btn hm-btn--primary hm-btn--lg">
                  {startLabel} <ArrowRight aria-hidden />
                </Link>
                <Link href="#manager" className="hm-btn hm-btn--outline hm-btn--lg">
                  See SOCIA in action
                </Link>
              </div>
              <p className="hf-free">Free plan. No card needed.</p>
            </div>
            <HeroShow />
            <div className="hf-offer"><LaunchBadge /></div>
          </div>
        </section>

        <Manager />
        <Editor />
        <Clipper />
        <Insight />
        <Planner />
        <Connected />
        <Included />

        {/* ---- pricing ------------------------------------------------------ */}
        <section className="hm-section" id="pricing" aria-labelledby="hm-pricing">
          <div className="hm-wrap">
            <div className="hm-section-head is-center" data-reveal="children">
              <h2 id="hm-pricing" className="hm-h2 is-center">
                {yearly ? <>Pay monthly, <em>or save yearly.</em></> : <>Monthly plans. <em>No lock-in.</em></>}
              </h2>
            </div>
            <LaunchOffer className="hm-launch" />
            <div className="hm-plans" data-reveal="children" style={{ "--plans": SALE_ORDER.length } as React.CSSProperties}>
              {SALE_ORDER.map((id) => {
                const p = PLANS[id];
                const free = p.priceMonthly === 0;
                // The amount in the card's price row, in cents, as on the pricing page.
                const listed = Math.round(p.priceMonthly * 100);
                const lines: { key: string; node: React.ReactNode }[] = [
                  { key: "brands", node: brands(id) },
                  { key: "credits", node: <><PlanCredits plan={id} listed={listed} part="amount" /> AI credits a month</> },
                  ...PLAN_LINES[id].map((line) => ({ key: line, node: line })),
                ];
                return (
                  <div key={id} className="hm-plan">
                    <h3>{p.name}</h3>
                    <div>
                      <LaunchWas plan={id} listed={listed} />
                      <div className="hm-price">
                        <b>${p.priceMonthly}</b>
                        <span>per month</span>
                      </div>
                      <LaunchKeep plan={id} listed={listed} />
                      {yearly && isPaidPlanId(id) && (
                        <p className="hm-price-yearly">Or <b>{money(YEARLY_PER_MONTH[id])}</b> a month, billed yearly. Save {money(yearlySaving(id))} a year.</p>
                      )}
                    </div>
                    <p>{p.tagline}</p>
                    <ul>
                      {lines.map(({ key, node }) => (
                        <li key={key}>
                          <Check aria-hidden />
                          <span>{node}</span>
                        </li>
                      ))}
                    </ul>
                    {free ? (
                      <Link href={startHref} className="hm-btn hm-btn--primary">
                        {startLabel}
                      </Link>
                    ) : (
                      <Link href={`/pricing#plan-${id}`} className="hm-btn hm-btn--outline">
                        See {p.name} in detail
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="hm-plans-note hm-small">
              Every plan includes everything in the plans below it. <Link href="/pricing" className="hm-link-ink">Compare all limits and features.</Link>
            </p>
          </div>
        </section>

        {/* ---- FAQ ---------------------------------------------------------- */}
        <section className="hm-section" id="faq" aria-labelledby="hm-faq">
          <div className="hm-wrap">
            <div className="hm-section-head is-center" data-reveal="children">
              <h2 id="hm-faq" className="hm-h2 is-center">
                Before you connect an account.
              </h2>
            </div>
            <HomeFaq items={FAQ} />
          </div>
        </section>

        {/* ---- end ---------------------------------------------------------- */}
        <section className="hm-end" id="start" aria-labelledby="hm-end">
          <div className="hm-wrap" data-reveal="children">
            <span className="hm-end-mark" aria-hidden>
              <Image src="/brand/socia-mark-tile.png" alt="" width={72} height={72} />
            </span>
            <h2 id="hm-end" className="hm-h2 is-center">
              Your team is ready. <em>Start for free.</em>
            </h2>
            <p className="hm-lead hm-end-lead">Connect {openPlatformsText("or")} and get your first plan.</p>
            <div className="hm-end-cta">
              <Link href={startHref} className="hm-btn hm-btn--primary hm-btn--lg">
                {startLabel}
              </Link>
            </div>
            <p className="hm-end-facts">The free plan needs no card. Paid plans cancel any month.</p>
          </div>
        </section>
      </main>

      <HomeFooter />
      {/* the intro film, once, for a first-time visitor (lib/intro.ts) */}
      {intro && <IntroGate />}
      <OfferPopup afterIntro={intro} />
    </div>
    </OfferPeriod>
  );
}
