"use client";

import { useState } from "react";
import { Button, buttonClass } from "@/components/system/Button";

// The admin waitlist page's two sends: the welcome emails that failed or never
// went, and the launch email. The launch email asks for a second click that
// names how many people it goes to, and the server refuses it until SOCIA has
// launched, so it can't go out early.
export default function WaitlistAdminActions({ mailOn, launched, discountReady, unsentWelcome, unsentLaunch }: { mailOn: boolean; launched: boolean; discountReady: boolean; unsentWelcome: number; unsentLaunch: number }) {
  const [busy, setBusy] = useState<null | "welcome" | "launch">(null);
  const [armed, setArmed] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function run(kind: "welcome" | "launch") {
    setBusy(kind);
    setNote(null);
    try {
      const res = await fetch("/api/admin/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "welcome" ? { action: "retry-confirmations" } : { action: "send-launch", confirm: "send" }),
      });
      const data = (await res.json().catch(() => null)) as { sent?: number; failed?: number; unconfirmed?: number; error?: string } | null;
      if (!res.ok || !data || data.error) setNote(data?.error ?? "That didn't work. Try again in a minute.");
      else setNote(`${data.sent ?? 0} sent${data.failed ? `, ${data.failed} refused by the email provider (try again to retry them)` : ""}${data.unconfirmed ? `, ${data.unconfirmed} got no answer from the provider in time (marked sent so nobody gets two; check Resend's log)` : ""}. Reload to see the table.`);
    } catch {
      setNote("SOCIA couldn't be reached. Check your connection and try again.");
    } finally {
      setBusy(null);
      setArmed(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button disabled={!mailOn || unsentWelcome === 0} busy={busy === "welcome"} onClick={() => run("welcome")}>
          Send {unsentWelcome} unsent welcome {unsentWelcome === 1 ? "email" : "emails"}
        </Button>
        <a className={buttonClass("ghost")} href="/api/admin/waitlist/preview?email=welcome" target="_blank" rel="noreferrer">Preview welcome email</a>
        <a className={buttonClass("ghost")} href="/api/admin/waitlist/preview?email=launch" target="_blank" rel="noreferrer">Preview launch email</a>
        <a className={buttonClass("ghost")} href="/api/admin/waitlist/preview?email=launch&who=member" target="_blank" rel="noreferrer">Launch email after the first 100</a>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {!armed ? (
          <Button variant="secondary" disabled={!mailOn || !launched || !discountReady || unsentLaunch === 0} onClick={() => setArmed(true)}>Send the launch email</Button>
        ) : (
          <>
            <Button variant="primary" busy={busy === "launch"} onClick={() => run("launch")}>Send it to {unsentLaunch} {unsentLaunch === 1 ? "person" : "people"} now</Button>
            <Button variant="ghost" disabled={busy === "launch"} onClick={() => setArmed(false)}>Cancel</Button>
          </>
        )}
        <span className="s-hint">
          {!launched ? "Opens once SOCIA has launched: set SIGNUPS_OPEN to true in lib/signups.ts and deploy." : !discountReady ? "Locked until the 25% coupon is set up in Stripe, so the email never promises a discount checkout won't give." : !mailOn ? "Emails are off on this server." : unsentLaunch === 0 ? "Everyone on the list has had the launch email." : "Each person gets it once. The first 100 get their code and how to use it."}
        </span>
      </div>
      {note && <p className="s-hint" role="status">{note}</p>}
    </div>
  );
}
