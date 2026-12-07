"use client";

// "Remember this" in the video editor (roadmap 7c): after the person changes, by hand, a thing SOCIA's editing style
// can keep, a quiet offer to save it as their preference, for the brand or for this project only. When it is offered
// and what it says are decided outside this file (lib/editingLearning/rememberPrompt.ts); everything it says about
// the brand's style is the server's words (lib/editingLearning/rememberOffer.ts, and the route's own answer). It
// never blocks an edit and never says "saved" before the route has answered.
//
// Where the feature is not on for the account, or the person may not answer for the brand, it draws nothing.

import { useState } from "react";
import type { RememberGateView, RememberOffer } from "@/lib/editingLearning/rememberPrompt";
import { promptLines, readAnswer } from "@/lib/editingLearning/rememberPrompt";
import { REMEMBER_PATH, rememberBody, type RememberScope } from "@/lib/editingLearning/rememberRequest";

export const REMEMBER_WORDS = {
  title: "Remember this change?",
  brand: "For this brand",
  project: "For this project only",
  notNow: "Not now",
  saving: "Saving",
  close: "Close",
} as const;

type Note = { ok: boolean; text: string } | null;

/**
 * `offer`: the one shown now (rememberPrompt.ts shownOffer). `onClose`: the offer is closed, dismissed or answered,
 * and is not offered again while the editor is open.
 */
export default function RememberPrompt({ buildId, gate, offer, onClose }: { buildId: string; gate: RememberGateView | null | undefined; offer: RememberOffer | null; onClose: (key: string) => void }) {
  const [busy, setBusy] = useState<RememberScope | null>(null);
  // The route's answer: a sentence it gave once saved, or why it was not.
  const [note, setNote] = useState<Note>(null);
  // A failure that may be tried again stays beside the offer it was for.
  const [retry, setRetry] = useState<{ key: string; text: string } | null>(null);
  if (!gate?.on) return null;

  const choose = async (o: RememberOffer, scope: RememberScope) => {
    setBusy(scope); setRetry(null);
    let status = 0, json: unknown = null;
    try {
      const res = await fetch(REMEMBER_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(rememberBody(o.kind, buildId, scope)) });
      status = res.status;
      json = await res.json().catch(() => null);
    } catch { status = 0; }
    const a = readAnswer(status, json);
    setBusy(null);
    if (a.ok) { setNote({ ok: true, text: a.said }); onClose(o.key); return; }
    if (a.final) { setNote({ ok: false, text: a.error }); onClose(o.key); return; }
    setRetry({ key: o.key, text: a.error });
  };

  if (note) {
    return (
      <div className="sd-remember" role={note.ok ? "status" : "alert"}>
        <p>{note.text}</p>
        <div className="sd-remember-actions"><button type="button" className="ov-btn ghost small" onClick={() => setNote(null)}>{REMEMBER_WORDS.close}</button></div>
      </div>
    );
  }
  if (!offer) return null;
  const lines = promptLines(offer, gate.confirmed);
  const failed = retry && retry.key === offer.key ? retry.text : null;
  const titleId = `sd-remember-${offer.kind}`;
  return (
    <section className="sd-remember" aria-labelledby={titleId}>
      <p className="sd-remember-title" id={titleId}>{REMEMBER_WORDS.title}</p>
      <p className="sd-remember-name">{offer.name}</p>
      <p className="sd-remember-does"><span className="sd-remember-level">{lines.label}.</span> {lines.does}</p>
      {lines.project && <p className="sd-remember-does">{REMEMBER_WORDS.project}: {lines.project}</p>}
      <div className="sd-remember-actions">
        <button type="button" className="ov-btn primary small" disabled={busy !== null} onClick={() => void choose(offer, "brand")}>{busy === "brand" ? REMEMBER_WORDS.saving : REMEMBER_WORDS.brand}</button>
        <button type="button" className="ov-btn ghost small" disabled={busy !== null} onClick={() => void choose(offer, "project")}>{busy === "project" ? REMEMBER_WORDS.saving : REMEMBER_WORDS.project}</button>
        <button type="button" className="ov-btn ghost small" disabled={busy !== null} onClick={() => { setRetry(null); onClose(offer.key); }}>{REMEMBER_WORDS.notNow}</button>
      </div>
      {failed && <p className="cbb-err" role="alert">{failed}</p>}
    </section>
  );
}
