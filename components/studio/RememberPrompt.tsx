"use client";

// "Remember this" in the video editor (roadmap 7c): after the person changes, by hand, a thing SOCIA's editing style
// can keep, a quiet offer to save it as their preference, for the brand or for this project only. When it is offered,
// what it says and where it sits are decided outside this file (lib/editingLearning/rememberPrompt.ts); everything
// it says about the brand's style is the server's words (lib/editingLearning/rememberOffer.ts, and the route's own
// answer). It never blocks an edit and never says "saved" before the route has answered.
//
// Three parts, so the prompt can sit in the open tool panel or under the editor's head without losing its state:
//   useRemember     the request and its answer, held by the editor;
//   RememberPrompt  what is drawn, in whichever place rememberSlot names;
//   RememberLive    one polite live region, always in the same place, that says the prompt and the answer aloud.
// Where the feature is not on for the account, or the person may not answer for the brand, all three draw nothing.

import { useEffect, useRef, useState } from "react";
import type { RememberGateView, RememberOffer } from "@/lib/editingLearning/rememberPrompt";
import { REMEMBER_WORDS, promptLines, readAnswer, rememberAnnouncement } from "@/lib/editingLearning/rememberPrompt";
import { REMEMBER_PATH, rememberBody, type RememberScope } from "@/lib/editingLearning/rememberRequest";
import { REMEMBER_NOTES } from "@/lib/editingLearning/words";

export { REMEMBER_WORDS };

export type RememberNote = { ok: boolean; text: string } | null;
export type RememberControl = {
  busy: RememberScope | null;
  /** The route's answer: the sentence it gave once saved, or why it was not. */
  note: RememberNote;
  /** A failure that may be tried again, beside the offer it was for. */
  retry: { key: string; text: string } | null;
  choose: (o: RememberOffer, scope: RememberScope) => Promise<void>;
  notNow: (o: RememberOffer) => void;
  clearNote: () => void;
};

/** `onClose`: the offer is closed (dismissed or answered) and is not offered again while the editor is open. */
export function useRemember(buildId: string, onClose: (key: string) => void): RememberControl {
  const [busy, setBusy] = useState<RememberScope | null>(null);
  const [note, setNote] = useState<RememberNote>(null);
  const [retry, setRetry] = useState<{ key: string; text: string } | null>(null);
  const choose = async (o: RememberOffer, scope: RememberScope) => {
    if (o.value === null) return;
    setBusy(scope); setRetry(null);
    let status = 0, json: unknown = null;
    try {
      // The value shown goes with the choice: the route saves nothing if the cut as stored no longer has it.
      const res = await fetch(REMEMBER_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(rememberBody(o.kind, buildId, scope, o.value)) });
      status = res.status;
      json = await res.json().catch(() => null);
    } catch { status = 0; }
    const a = readAnswer(status, json);
    setBusy(null);
    if (a.ok) { setNote({ ok: true, text: a.said }); onClose(o.key); return; }
    if (a.final) { setNote({ ok: false, text: a.error }); onClose(o.key); return; }
    setRetry({ key: o.key, text: a.error });
  };
  return { busy, note, retry, choose, notNow: (o) => { setRetry(null); onClose(o.key); }, clearNote: () => setNote(null) };
}

/** The polite live region: always drawn while the feature is on, so what is put in it is read out. Takes no space. */
export function RememberLive({ gate, offer, ctl }: { gate: RememberGateView | null | undefined; offer: RememberOffer | null; ctl: Pick<RememberControl, "note"> }) {
  if (!gate?.on) return null;
  return <p className="sr-only" aria-live="polite" aria-atomic="true">{rememberAnnouncement(ctl.note ? null : offer, ctl.note)}</p>;
}

/**
 * `offer`: the one shown now (rememberPrompt.ts shownOffer). `held`: rememberPrompt.ts rememberHeld, the choices wait
 * while the editor saves or the cut has unsaved changes to the thing. `reveal`: in the tool panel, which scrolls on its own, the
 * prompt and the answer are brought into the panel's view when they appear (the panel only, at once, with no motion),
 * so a panel scrolled down to the control just used still shows them; nothing outside the panel moves.
 */
export default function RememberPrompt({ gate, offer, ctl, held = null, reveal = false }: { gate: RememberGateView | null | undefined; offer: RememberOffer | null; ctl: RememberControl; held?: "saving" | "unsaved" | null; reveal?: boolean }) {
  const box = useRef<HTMLElement | null>(null);
  const shown = gate?.on ? (ctl.note ? `note:${ctl.note.text}` : offer?.key ?? null) : null;
  useEffect(() => {
    const el = box.current, panel = el?.closest(".sd-tool");
    if (!reveal || !shown || !el || !(panel instanceof HTMLElement)) return;
    // The panel's own scroll only: scrollIntoView would also scroll the page.
    const top = el.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    const bottom = top + el.offsetHeight;
    if (top < 0) panel.scrollTop += top - 8;
    else if (bottom > panel.clientHeight) panel.scrollTop += Math.min(top - 8, bottom - panel.clientHeight + 8);
  }, [reveal, shown]);
  if (!gate?.on) return null;
  if (ctl.note) {
    return (
      <div className="sd-remember" ref={(el) => { box.current = el; }}>
        {/* A refusal is an alert; a saved answer is read out by RememberLive. */}
        <p role={ctl.note.ok ? undefined : "alert"}>{ctl.note.text}</p>
        <div className="sd-remember-actions"><button type="button" className="ov-btn ghost small" onClick={ctl.clearNote}>{REMEMBER_WORDS.close}</button></div>
      </div>
    );
  }
  if (!offer) return null;
  const lines = promptLines(offer, gate.confirmed);
  const failed = ctl.retry && ctl.retry.key === offer.key ? ctl.retry.text : null;
  const titleId = `sd-remember-${offer.kind}`;
  const wait = ctl.busy !== null || held !== null;
  return (
    <section className="sd-remember" aria-labelledby={titleId} ref={(el) => { box.current = el; }}>
      <p className="sd-remember-title" id={titleId}>{REMEMBER_WORDS.title}</p>
      <p className="sd-remember-name">{offer.name}</p>
      <p className="sd-remember-does"><span className="sd-remember-level">{lines.label}.</span> {lines.does}</p>
      {lines.project && <p className="sd-remember-does">{REMEMBER_WORDS.project}: {lines.project}</p>}
      <div className="sd-remember-actions">
        <button type="button" className="ov-btn primary small" disabled={wait} onClick={() => void ctl.choose(offer, "brand")}>{ctl.busy === "brand" ? REMEMBER_WORDS.saving : REMEMBER_WORDS.brand}</button>
        <button type="button" className="ov-btn ghost small" disabled={wait} onClick={() => void ctl.choose(offer, "project")}>{ctl.busy === "project" ? REMEMBER_WORDS.saving : REMEMBER_WORDS.project}</button>
        <button type="button" className="ov-btn ghost small" disabled={ctl.busy !== null} onClick={() => ctl.notNow(offer)}>{REMEMBER_WORDS.notNow}</button>
      </div>
      {held === "unsaved" && <p className="sd-remember-does">{REMEMBER_NOTES.saveFirst}</p>}
      {failed && <p className="cbb-err" role="alert">{failed}</p>}
    </section>
  );
}
