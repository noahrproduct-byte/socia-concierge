import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import SignupProof from "./SignupProof";
import "./signup.css";

// The sign-up page (Noah's brief, 2027-01-01) and the login and password pages, which match it: light or dark as the
// visitor's device is (lib/appearance.ts followsDevice). The order here
// is the phone's (words, form, proof); from 900px the form moves to the right.

/** The three parts of getting started. Setup itself has more screens (lib/onboarding.ts). */
const STAGES = ["Account", "Setup", "First plan"];

/**
 * `confirming`: the form gave way to "Check your email", which brings its own page heading.
 * `steps`: the getting started strip, for sign-up only; everyone else is past it.
 */
export default function SignupShell({ children, confirming = false, steps = true }: { children: React.ReactNode; confirming?: boolean; steps?: boolean }) {
  const Headline = confirming ? "p" : "h1";
  return (
    <main className="sup">
      <div className="sup-grid">
        <div className="sup-intro">
          <Link href="/" className="sup-logo" aria-label="SOCIA home"><BrandMark size={36} /><span>SOCIA</span></Link>
          <p className="sup-eyebrow">Your AI social strategist</p>
          <Headline className="sup-head">Know what to post <em>before you post it.</em></Headline>
          <p className="sup-sub">SOCIA studies your posts, tells you what&apos;s working, and plans your week.</p>
        </div>
        <div className="sup-card auth-formcard">
          {steps && (
            <ol className="sup-steps" aria-label="Getting started">
              {STAGES.map((s, i) => <li key={s} aria-current={i === 0 ? "step" : undefined}>{i + 1} · {s}</li>)}
            </ol>
          )}
          {children}
        </div>
        <SignupProof />
      </div>
    </main>
  );
}
