"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { emailProblem } from "@/lib/waitlist/email";

// The waitlist form: one email field and one button. Validates as the person
// types only after a first try, shows a busy state while the request runs,
// and swaps itself for a plain confirmation when it worked. Both forms on the
// page share the outcome, so joining at the top also settles the one at the
// bottom (a window event, no global store).

const JOINED = "socia-waitlist-joined";
type Joined = { email: string; confirms: boolean };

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
      const data = (await res.json().catch(() => null)) as { ok?: boolean; confirms?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError({ text: data?.error ?? "We couldn't add you just now. Check your connection and try again.", badEmail: res.status === 400 });
        return;
      }
      const detail: Joined = { email: email.trim(), confirms: Boolean(data.confirms) };
      window.dispatchEvent(new CustomEvent(JOINED, { detail }));
      setJoined(detail);
      requestAnimationFrame(() => done.current?.focus());
    } catch {
      setError({ text: "We couldn't reach SOCIA. Check your connection and try again.", badEmail: false });
    } finally {
      setBusy(false);
    }
  }

  if (joined) {
    return (
      <div className={`wl-done is-${place}`} role="status">
        <span className="wl-done-tick" aria-hidden><Check size={16} strokeWidth={2.5} /></span>
        <div>
          <p className="wl-done-title" ref={done} tabIndex={-1}>You&apos;re on the waitlist.</p>
          <p className="wl-done-body">
            We&apos;ll email <b>{joined.email}</b> when your access is ready.
            {joined.confirms ? " New sign-ups also get a confirmation email." : ""}
          </p>
        </div>
      </div>
    );
  }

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
