import Link from "next/link";
import { ArrowDown, Check, Video } from "lucide-react";
import { PlatformMark } from "@/components/system/PlatformMark";
import FeatureIcon from "@/components/marketing/FeatureIcon";
import { featureBySlug, planSentence } from "@/lib/marketing/features";
import { FEATURE_MIN_PLAN, PLANS, PLAN_ORDER } from "@/lib/plans";
import { offlineReason } from "@/lib/platformStatus";
import { CATEGORY_INFO } from "@/lib/studio";
import ManagerDemo from "./ManagerDemo";
import ReelDemo from "./ReelDemo";
import ReelWall, { type WallReel } from "./ReelWall";
import "./flagship.css";

// The homepage's flagship sections (Noah's brief, 2026-12-31): one headline,
// one sentence and one demonstration each. Five examples share them, so
// more than one kind of customer sees themselves: a florist, a restaurant, a barber, a creator and an
// influencer. The people and footage were made with AI, none is a customer, and the page says so. The
// Reels were cut by hand and rendered with SOCIA's own composition, and the page says that too; the false
// start the florist's Reel drops is what the editor is told to leave out (lib/studioClips/analysis.ts, "leave out
// false starts") and the fillers what lib/studioClips/speech.ts drops. Every number
// is an example and is labelled so. Which plan includes a feature comes from
// lib/marketing/features.ts, never from here.

const F = "/landing/film";
const REEL_LABEL = "Example Reel with AI-made footage, cut by hand: a florist talks to her phone, then trims, arranges, wraps and hands over a bouquet";

/** A plain image: decorative stills, already sized, so next/image would add nothing. */
const Still = ({ src, alt = "", className }: { src: string; alt?: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt={alt} className={className} loading="lazy" />
);

function Head({ id, title, line, slug, plan }: { id: string; title: string; line: string; slug?: string; plan?: string }) {
  const f = slug ? featureBySlug(slug) : null;
  return (
    <div className="hf-head">
      <h2 id={id} className="hm-h2">{title}</h2>
      <p className="hm-lead">{line}</p>
      {(plan || f?.gate) && <p className="hf-plan">{plan ?? planSentence({ ...f!, planNote: undefined })}</p>}
    </div>
  );
}

const WALL: WallReel[] = [
  { who: "Florist", src: `${F}/florist-reel.mp4`, poster: `${F}/florist-reel.jpg`, label: REEL_LABEL },
  { who: "Restaurant", src: `${F}/restaurant-reel.mp4`, poster: `${F}/restaurant-reel.jpg`, label: "Example Reel with AI-made footage: a cook tosses pasta, plates it and sends it out" },
  { who: "Barber", src: `${F}/barber-reel.mp4`, poster: `${F}/barber-reel.jpg`, label: "Example Reel with AI-made footage: a barber finishes a skin fade and shows it" },
  { who: "Creator", src: `${F}/creator-reel.mp4`, poster: `${F}/creator-reel.jpg`, label: "Example Reel with AI-made footage: a creator talks about his film camera at his desk" },
  { who: "Influencer", src: `${F}/influencer-reel.mp4`, poster: `${F}/influencer-reel.jpg`, label: "Example Reel with AI-made footage: a runner ties her shoes, runs through a park and laughs at the camera" },
];

/** The first thing under the promise: finished videos for very different people. */
export function HeroShow() {
  return (
    <figure className="hf-show" id="see">
      <ReelWall reels={WALL} />
      <figcaption>Example Reels, cut by hand from footage made with AI. These people are not customers.</figcaption>
    </figure>
  );
}

export function Manager() {
  return (
    <section className="hm-section" id="manager" aria-labelledby="hf-manager">
      <div className="hm-wrap">
        <Head id="hf-manager" title="Meet your AI social media manager." line="It knows your business. Ask for a plan, your results or a change of direction." />
        <ManagerDemo />
        <p className="hf-note">Example conversation with a restaurant. The pictures are made with AI.</p>
      </div>
    </section>
  );
}

/** Everyone can edit; SOCIA making the first cut starts on the cheapest plan that includes any (lib/plans.ts). */
const FIRST_CUT = `Edit on every plan. SOCIA makes the first cut from the ${PLANS[PLAN_ORDER.find((p) => PLANS[p].meters.video_builds !== 0) ?? "starter"].name} plan.`;

/** The clips the example Reel was cut from, with their real lengths in seconds: one talking take, four of the work. */
const TAKE_SEC = 15;
const RAW = [
  { img: "stems", sec: 4 },
  { img: "arrange", sec: 4 },
  { img: "wrap", sec: 4 },
  { img: "hand", sec: 4 },
];
/** public/landing/film/florist-reel.mp4 runs 10.4 s. */
const REEL_SEC = 10;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

export function Editor() {
  return (
    <section className="hm-section" id="editor" aria-labelledby="hf-editor">
      <div className="hm-wrap hf-edit">
        <Head id="hf-editor" plan={FIRST_CUT} title="Turn footage into professional content." line="Upload your clips. SOCIA drops the false starts, keeps the best moments and adds the text." />
        <div className="hf-turn">
          <div className="hf-raw">
            <h3>Your clips <span>{RAW.length + 1} clips, {clock(RAW.reduce((n, r) => n + r.sec, TAKE_SEC))} of footage</span></h3>
            <div className="hf-shots">
              <div className="hf-take">
                <ReelDemo src={`${F}/take.mp4`} poster={`${F}/take.jpg`} name="unedited clip" label="Unedited AI-made clip: the florist stumbles, looks away and starts again" />
                <span>{clock(TAKE_SEC)}</span>
              </div>
              <ul>
              {RAW.map((r) => (
                <li key={r.img}>
                  <Still src={`${F}/${r.img}.jpg`} />
                  <span>{clock(r.sec)}</span>
                </li>
              ))}
              </ul>
            </div>
            <p className="hf-said"><s>Okay, so, um. Wait, let me start again.</s> I&apos;ve been meaning to post for three weeks.</p>
          </div>
          <ArrowDown className="hf-arrow" aria-hidden />
          <div className="hf-final">
            <h3>Your Reel <span>{clock(REEL_SEC)}</span></h3>
            <ReelDemo src={`${F}/florist-reel.mp4`} poster={`${F}/florist-reel.jpg`} label={REEL_LABEL} />
          </div>
        </div>
        <p className="hf-note">Example with AI-made footage. We chose these cuts by hand and rendered them with SOCIA. In SOCIA, every cut and word stays editable.</p>
      </div>
    </section>
  );
}

const DUO = "/landing/creators/podcast-duo.jpg";
const CLIPS = [
  { at: "4:12", left: 10, width: 2, pos: "24%", text: "We almost closed" },
  { at: "18:40", left: 44, width: 1.5, pos: "76%", text: "Then it went wild" },
  { at: "31:05", left: 74, width: 2.2, pos: "50%", text: "Start before ready", both: true },
];

export function Clipper() {
  return (
    <section className="hm-section" id="clipper" aria-labelledby="hf-clipper">
      <div className="hm-wrap">
        <Head id="hf-clipper" slug="ai-clipper" title="One video. Multiple clips." line="SOCIA finds the strongest moments, reframes them and adds captions." />
        <div className="hf-clip">
          <div className="hf-long">
            <Still src={DUO} alt="AI-made picture of two people recording a podcast, filmed wide" />
            <span>42:10</span>
            <div className="hf-bar" aria-hidden>
              {CLIPS.map((c) => <i key={c.at} style={{ left: `${c.left}%`, width: `${c.width}%` }} />)}
            </div>
          </div>
          <ul className="hf-cuts">
            {CLIPS.map((c) => (
              <li key={c.at}>
                <div className={c.both ? "is-both" : undefined}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={DUO} alt="" loading="lazy" style={{ objectPosition: `${c.pos} 50%` }} />
                  <b>{c.text}</b>
                </div>
                <span>From {c.at}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="hf-note">Example. The picture is made with AI.</p>
      </div>
    </section>
  );
}

/** Written notes in the rater's own categories (lib/studio.ts CATEGORY_INFO). No scores: a number needs its method beside it. */
const NOTES: { label: string; note: string; fix?: boolean }[] = [
  { label: CATEGORY_INFO.hook.label, note: "Your film camera only shows up after two seconds.", fix: true },
  { label: CATEGORY_INFO.pacing.label, note: "Three shots in four seconds. No slow stretch." },
  { label: CATEGORY_INFO.visual.label, note: "Soft daylight, and a tidy desk behind you." },
];
/** The shape of a proven Reel's line (lib/trendSignals.ts refLine): whose, where, views, and the multiple of that account's usual. */
const RISING = [
  { img: "barber-1", who: "Another barber on Instagram", views: "240K views", x: "4.9×", what: "Close-up, no talking" },
  { img: "barber-3", who: "A salon on Instagram", views: "96K views", x: "3.2×", what: "Opens on the finished cut" },
];

export function Insight() {
  return (
    <section className="hm-section" id="insight" aria-labelledby="hf-insight">
      <div className="hm-wrap">
        <Head id="hf-insight" title="Know what's worth making." line="See what works in your niche, and what to fix before you post." />
        <div className="hf-two">
          <article className="hf-card">
            <h3>Know what&apos;s working in your niche.</h3>
            <ul className="hf-rise">
              {RISING.map((r) => (
                <li key={r.img}>
                  <Still src={`${F}/${r.img}.jpg`} />
                  <b>{r.views}, {r.x} their usual</b>
                  <span>{r.who}. {r.what}</span>
                </li>
              ))}
            </ul>
            <p className="hf-next"><span>Your version</span> Film the last minute of a fade, close up, in one take.</p>
          </article>
          <article className="hf-card">
            <h3>Know what makes your content work.</h3>
            <div className="hf-rate">
              <Still src={`${F}/creator-1.jpg`} />
              <dl>
                {NOTES.map((n) => (
                  <div key={n.label} className={n.fix ? "is-low" : undefined}>
                    <dt>{n.label}</dt>
                    <dd>{n.note}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <p className="hf-next"><span>Fix first</span> Open on the film camera in your hands.</p>
          </article>
        </div>
        <p className="hf-note">Examples for a barber and a creator, with made-up numbers and AI-made pictures. Trend research starts on {PLANS[FEATURE_MIN_PLAN[featureBySlug("trend-discovery")!.gate!]].name}.{" "}
          <Link href="/features/video-rater" className="hm-link-ink">What the rating checks</Link></p>
      </div>
    </section>
  );
}

/** The states are the Planner's own words (lib/planStage.ts PlanStatus; lib/teamWork.ts stageLabel for a video handed to someone). */
const DAYS = [
  { day: "Mon", img: "influencer-1", title: "Getting out the door", state: "Posted" },
  { day: "Wed", img: "influencer-2", title: "The morning run", state: "Ready to post" },
  { day: "Fri", img: null, title: "What's in my race bag", state: "Needs footage" },
];

export function Planner() {
  return (
    <section className="hm-section" id="planner" aria-labelledby="hf-planner">
      <div className="hm-wrap hf-side">
        <Head id="hf-planner" title="Always know what to post next." line="A weekly plan with ideas, a shot list and who films what." />
        <div>
          <ul className="hf-week">
            {DAYS.map((d) => (
              <li key={d.day} className={d.img ? undefined : "is-open"}>
                <span className="hf-day">{d.day}</span>
                {d.img ? <Still src={`${F}/${d.img}.jpg`} /> : <i className="hf-empty"><Video aria-hidden /></i>}
                <b>{d.title}</b>
                <span className="hf-state">{d.state === "Posted" && <Check aria-hidden />}{d.state}</span>
                {!d.img && (
                  <ol>
                    <li>The empty bag, from above</li>
                    <li>Each thing going in</li>
                    <li>Zip it up and head out</li>
                  </ol>
                )}
                {!d.img && <p>With Maya. Film by Thu.</p>}
              </li>
            ))}
          </ul>
          <p className="hf-note">Example for an influencer, with AI-made pictures. The free plan includes one plan a month. Teams start on {PLANS[FEATURE_MIN_PLAN.team].name}.</p>
        </div>
      </div>
    </section>
  );
}

const LOOP = [
  ["Research", "your niche"],
  ["Plan", "your week"],
  ["Make", "the videos"],
  ["Publish", "on schedule"],
  ["Learn", "from results"],
];

export function Connected() {
  return (
    <section className="hm-section" id="how" aria-labelledby="hf-how">
      <div className="hm-wrap">
        <Head id="hf-how" title="One system. It learns as you post." line="Your results shape the next plan." />
        <ol className="hf-loop">
          {LOOP.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}
        </ol>
      </div>
    </section>
  );
}

const MORE = [
  ["ai-captions-and-hooks", "Captions and hashtags"],
  ["social-media-scheduling", "Scheduling"],
  ["content-calendar", "Calendar"],
  ["analytics-reporting", "Analytics"],
  ["social-media-inbox", "Comments and replies"],
  ["team-members", "Team"],
  ["approval-workflows", "Approvals"],
  ["multi-brand-workspaces", "Multiple brands"],
  ["client-reports", "Reports"],
  ["ai-assistants", "Claude and ChatGPT"],
] as const;

export function Included() {
  const all = ["instagram", "facebook", "youtube", "tiktok"] as const;
  const name = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };
  const open = all.filter((p) => (p === "facebook" || p === "tiktok" ? !offlineReason(p) : true));
  return (
    <section className="hm-section" id="platforms" aria-labelledby="hf-more">
      <div className="hm-wrap">
        <Head id="hf-more" title="Everything else, in the same place." line="Post, reply and keep your team in step." />
        <ul className="hf-plat">
          {open.map((p) => <li key={p}><PlatformMark platform={p} brand /> {name[p]}</li>)}
        </ul>
        <ul className="hf-more">
          {MORE.map(([slug, label]) => {
            const f = featureBySlug(slug)!;
            return <li key={slug}><FeatureIcon name={f.icon} size={20} /> {label}</li>;
          })}
        </ul>
        <p className="hf-all"><Link href="/features" className="hm-link-ink">See every feature and which plan includes it</Link></p>
      </div>
    </section>
  );
}
