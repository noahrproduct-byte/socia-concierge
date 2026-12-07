"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Link2, Loader2, Share } from "lucide-react";
import { emailProblem } from "@/lib/waitlist/email";
import { LAUNCH_GOAL, SUPPORTER_PERCENT_OFF, formatNumber, progressOf } from "@/lib/waitlist/launch";
import { COUNT_EVENT, ProgressBar, useWaitlistTotal } from "./WaitlistProgress";

// The waitlist form: one email field and one button. Validates as the person
// types only after a first try, shows a busy state while the request runs,
// and swaps itself for a plain confirmation when it worked. Both forms on the
// page share the outcome, so joining at the top also settles the one at the
// bottom (a window event, no global store).

const JOINED = "socia-waitlist-joined";
// This browser's own number, so coming back to the page shows it again (a convenience only; the number
// lives in the database). The email address is not kept, so a shared device doesn't show it.
const MINE = "socia-waitlist-me";
type Joined = { email: string; confirms: boolean; already: boolean; position: number | null; supporter: boolean; total: number | null };
const SHARE_URL = "https://sociaos.com/waitlist?ref=share";

function remembered(): Joined | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(MINE) ?? "null") as Joined | null;
    return v && typeof v.position === "number" ? { ...v, email: "", already: false, total: null } : null;
  } catch {
    return null;
  }
}

/** Where the visitor came from (?utm_source= or ?ref=), kept short; null when absent. */
function sourceFromUrl(): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const s = (q.get("utm_source") || q.get("ref") || "").replace(/[^a-z0-9_.-]/gi, "").slice(0, 40);
    return s || null;
  } catch {
    return null;
  }
}

export default function WaitlistForm({ place }: { place: "hero" | "end" }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; badEmail: boolean } | null>(null);
  const [joined, setJoined] = useState<Joined | null>(null);
  // Sent here after trying to create an account (sign-ups are closed): say so.
  const [closedNote, setClosedNote] = useState(false);
  const done = useRef<HTMLParagraphElement>(null);
  const local = tried ? emailProblem(email) : null;
  const shown = error?.text ?? local;
  const invalid = Boolean(local || error?.badEmail);

  useEffect(() => {
    try {
      if (place === "hero" && new URLSearchParams(window.location.search).get("closed") === "1") setClosedNote(true);
    } catch { /* no URL: no note */ }
  }, [place]);

  useEffect(() => {
    const mine = remembered();
    if (mine) setJoined(mine);
  }, []);

  useEffect(() => {
    const on = (e: Event) => setJoined((e as CustomEvent<Joined>).detail);
    window.addEventListener(JOINED, on);
    return () => window.removeEventListener(JOINED, on);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    setError(null);
    if (emailProblem(email)) return;
    const hp = (new FormData(e.currentTarget).get("hp_field") as string | null) ?? "";
    setBusy(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, hp, source: sourceFromUrl() }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; confirms?: boolean; already?: boolean; position?: number; supporter?: boolean; total?: number | null; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError({ text: data?.error ?? "We couldn't add you just now. Check your connection and try again.", badEmail: res.status === 400 });
        return;
      }
      const detail: Joined = {
        email: email.trim(),
        confirms: Boolean(data.confirms),
        already: Boolean(data.already),
        position: typeof data.position === "number" ? data.position : null,
        supporter: Boolean(data.supporter),
        total: typeof data.total === "number" ? data.total : null,
      };
      if (detail.position != null) try { window.localStorage.setItem(MINE, JSON.stringify({ ...detail, email: "" })); } catch { /* private window: no memory, nothing lost */ }
      if (detail.total != null) window.dispatchEvent(new CustomEvent(COUNT_EVENT, { detail: detail.total }));
      window.dispatchEvent(new CustomEvent(JOINED, { detail }));
      setJoined(detail);
      requestAnimationFrame(() => done.current?.focus());
    } catch {
      setError({ text: "We couldn't reach SOCIA. Check your connection and try again.", badEmail: false });
    } finally {
      setBusy(false);
    }
  }

  if (joined) return <Joined joined={joined} place={place} titleRef={done} />;

  return (
    <form className={`wl-form is-${place}`} onSubmit={submit} noValidate>
      <div className="wl-field">
        <label htmlFor={`${id}-email`} className="wl-sr">Email address</label>
        <input
          id={`${id}-email`}
          className="wl-input"
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@business.com"
          maxLength={254}
          value={email}
          onChange={(e) => { setEmail(e.target.value); setError(null); }}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-msg`}
          disabled={busy}
        />
        {/* Hidden from people; bots that fill every field fill this one. A
            name and label no browser autofill recognises, so a real visitor's
            autofill never trips it. */}
        <div className="wl-trap" aria-hidden>
          <label htmlFor={`${id}-hp`}>Leave this empty</label>
          <input id={`${id}-hp`} name="hp_field" type="text" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" />
        </div>
        <button className="wl-btn" type="submit" disabled={busy} aria-busy={busy || undefined}>
          {busy ? <><Loader2 className="s-spin" size={16} aria-hidden /> Joining</> : <>Join the waitlist <ArrowRight size={16} aria-hidden /></>}
        </button>
      </div>
      <p id={`${id}-msg`} className={shown ? "wl-msg is-error" : "wl-msg"} aria-live="polite">
        {shown ?? (closedNote ? "New accounts are closed for now. Leave your email to be first in line." : "Just your email. No account, no card.")}
      </p>
    </form>
  );
}

function Joined({ joined, place, titleRef }: { joined: Joined; place: "hero" | "end"; titleRef: React.RefObject<HTMLParagraphElement | null> }) {
  const [copied, setCopied] = useState(false);
  const total = useWaitlistTotal(joined.total);
  const reached = total != null && progressOf(total).reached;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(SHARE_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      window.prompt("Copy the waitlist link", SHARE_URL);
    }
  }
  async function share() {
    const text = reached ? "I just joined the SOCIA waitlist." : `I just joined the SOCIA waitlist. The first ${LAUNCH_GOAL} people get ${SUPPORTER_PERCENT_OFF}% off at launch.`;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: "SOCIA", text, url: SHARE_URL }); return; } catch (e) { if ((e as Error)?.name === "AbortError") return; }
    }
    await copyLink();
  }

  // Already on the list: say so, never show the number to whoever typed the address.
  if (joined.already || joined.position == null) {
    return (
      <div className={`wl-done is-${place}`} role="status">
        <span className="wl-done-tick" aria-hidden><Check size={16} strokeWidth={2.5} /></span>
        <div>
          <p className="wl-done-title" ref={titleRef} tabIndex={-1}>{joined.already ? "You're already on the list." : "You're on the waitlist."}</p>
          <p className="wl-done-body">
            {joined.already
              ? "Your number is yours for good. It's in your welcome email to that address."
              : <>We&apos;ll email <b>{joined.email}</b> when your access is ready.</>}
          </p>
        </div>
      </div>
    );
  }

  const no = formatNumber(joined.position);
  if (place === "end") {
    return (
      <div className="wl-done is-end" role="status">
        <span className="wl-done-tick" aria-hidden><Check size={16} strokeWidth={2.5} /></span>
        <div>
          <p className="wl-done-title" ref={titleRef} tabIndex={-1}>You&apos;re number {no} on the list.</p>
          <p className="wl-done-body">{joined.supporter ? `Your ${SUPPORTER_PERCENT_OFF}% launch discount is reserved.` : "We'll email you when SOCIA opens."}</p>
        </div>
      </div>
    );
  }

  return (
    // Focus moves to the title when this appears, so screen readers read it from there; no live region
    // around the buttons.
    <div className={`wl-ticket${joined.supporter ? " is-supporter" : ""}`}>
      {joined.supporter && <p className="wl-badge">Early supporter</p>}
      <p className="wl-ticket-title" ref={titleRef} tabIndex={-1}>You&apos;re officially on the list!</p>
      <p className="wl-ticket-no">
        <span aria-hidden>{no}</span>{joined.supporter && <span className="wl-ticket-of" aria-hidden> / {LAUNCH_GOAL}</span>}
        <span className="wl-sr">{joined.supporter ? `Your number: ${joined.position} of the first ${LAUNCH_GOAL}.` : `Your number: ${joined.position}.`}</span>
      </p>
      {joined.supporter ? (
        <>
          <p className="wl-ticket-lead">You&apos;ve secured your spot as one of SOCIA&apos;s first {LAUNCH_GOAL} supporters.</p>
          <p className="wl-ticket-body">
            Your exclusive {SUPPORTER_PERCENT_OFF}% discount is reserved{joined.email ? <> for <b>{joined.email}</b></> : null}. We&apos;ll email you your personal code and how to use it.
          </p>
        </>
      ) : (
        <p className="wl-ticket-body">
          The {LAUNCH_GOAL} launch discount spots were claimed before you joined, but your place is saved. We&apos;ll email {joined.email ? <b>{joined.email}</b> : "you"} when SOCIA opens.
        </p>
      )}
      {total != null && (
        <div className="wl-ticket-progress">
          <p className="wl-ticket-meta">{reached ? `${LAUNCH_GOAL}/${LAUNCH_GOAL}: SOCIA is ready for launch.` : `${progressOf(total).claimed} of ${LAUNCH_GOAL} toward launch`}</p>
          <ProgressBar total={total} label="Launch progress" />
        </div>
      )}
      <div className="wl-ticket-actions">
        <button type="button" className="wl-btn" onClick={share}><Share size={16} aria-hidden /> Share SOCIA</button>
        <button type="button" className="wl-btn is-quiet" onClick={copyLink}><Link2 size={16} aria-hidden /> {copied ? "Link copied" : "Copy waitlist link"}</button>
      </div>
      <p className="wl-sr" aria-live="polite">{copied ? "Waitlist link copied." : ""}</p>
    </div>
  );
}
