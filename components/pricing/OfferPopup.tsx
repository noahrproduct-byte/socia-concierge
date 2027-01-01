"use client";
// The first-visit offer as a pop-up, on the homepage and the pricing page: the
// same offer, clock and terms as on the page behind it (Launch.tsx), in the
// app's own dialog. It opens by itself once, when the server says the offer is
// open and no intro film covers the page, and never during the launch offer.
// Escape, the close button, "Not now" and a press outside all close it, and it
// stays closed. The clock is the server's (visitOfferClock.ts): plain text, no
// colour change or motion as it runs down.
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink, Dialog } from "@/components/system";
import { useIntroState } from "@/components/intro/introState";
import { START_HREF } from "@/lib/signups";
import { OFFER_CREDITS, OFFER_FINE, OFFER_MONTHS, OFFER_PERCENT_OFF, OFFER_TERMS, clockText } from "@/lib/visitOffer";
import { nextView, popupShown, rememberPopup, type PopupView } from "./offerPopupState";
import { useSecondsLeft, useVisitOffer } from "./visitOfferClock";
import "./launch.css";

export const POPUP_TITLE = `First-visit offer: ${OFFER_PERCENT_OFF}% off your first ${OFFER_MONTHS} months`;
export const POPUP_ENDED_TITLE = "The first-visit offer has ended";
export const POPUP_ENDED_TEXT = "The time to create an account ran out. Plans are at the standard price.";

/** What the pop-up says while the offer is open. */
export function OfferPopupBody({ seconds, onClose }: { seconds: number; onClose: () => void }) {
  return (
    <>
      <p className="ln-pop-time">
        Time left to create your account: <span role="timer" aria-live="off" className="ln-clock">{clockText(seconds)}</span>
      </p>
      <p className="ln-pop-text">{OFFER_TERMS[0]}</p>
      <details className="ln-pop-terms">
        <summary>All terms</summary>
        <ul>
          {OFFER_TERMS.slice(1).map((t) => <li key={t}>{t}</li>)}
          <li>{OFFER_CREDITS}</li>
          <li>{OFFER_FINE}</li>
        </ul>
      </details>
      <div className="s-dialog-actions">
        <Button variant="ghost" onClick={onClose}>Not now</Button>
        <ButtonLink href={START_HREF} variant="primary" onClick={onClose}>Sign up free</ButtonLink>
      </div>
    </>
  );
}

/** What it says when the time ran out while it was open. */
export function OfferPopupEnded({ onClose }: { onClose: () => void }) {
  return (
    <>
      <p className="ln-pop-text">{POPUP_ENDED_TEXT}</p>
      <div className="s-dialog-actions">
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </div>
    </>
  );
}

/** `afterIntro`: the intro film is due on this page, so the pop-up waits until it is over. */
export default function OfferPopup({ afterIntro = false }: { afterIntro?: boolean }) {
  const offer = useVisitOffer();
  const seconds = useSecondsLeft();
  const intro = useIntroState();
  const [view, setView] = useState<PopupView>("closed");
  // What it last said, kept while it fades out.
  const [ended, setEnded] = useState(false);
  const lastSeconds = useRef(Number.POSITIVE_INFINITY);

  const open = offer?.status === "open";
  const endsAt = offer?.status === "open" ? offer.endsAt : null;
  const pageClear = !afterIntro || intro === "done";

  useEffect(() => {
    if (open) lastSeconds.current = seconds;
  }, [open, seconds]);

  useEffect(() => {
    const next = nextView(view, { offerOpen: open, shown: endsAt !== null && popupShown(endsAt), pageClear, lastSeconds: lastSeconds.current });
    if (next === view) return;
    if (next === "open" && endsAt !== null) rememberPopup(endsAt);
    if (next !== "closed") setEnded(next === "ended");
    setView(next);
  }, [view, open, endsAt, pageClear]);

  const close = () => setView("closed");
  return (
    <Dialog
      open={view !== "closed"}
      onOpenChange={(o) => { if (!o) close(); }}
      title={ended ? POPUP_ENDED_TITLE : POPUP_TITLE}
      width={480}
      className="ln-pop"
    >
      {ended ? <OfferPopupEnded onClose={close} /> : <OfferPopupBody seconds={seconds} onClose={close} />}
    </Dialog>
  );
}
