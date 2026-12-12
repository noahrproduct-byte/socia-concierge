"use client";

// "From your own edits" on My editing style (lib/editingLearning): the changes the person keeps making by hand to
// SOCIA's cuts, offered back as proposals with their counts, and how the brand's posts did by what SOCIA decided on
// their cuts. Everything shown is the route's view (app/api/editing-dna/learned) as the server gave it: the screen
// adds no number or sentence of its own about the brand. With nothing to show the section is not drawn at all, so the
// page is exactly what it was. It draws with the page's own classes (components/editingStyle/editing-style.css).
// The proposals from the Reels the person chose as examples are their own small group, after the ones from edits,
// answered the same way.
//
// Nothing here changes a preference until the person says yes, and nothing changes a cut.

import { Fragment, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/system";
import { callError } from "@/lib/editingDna/words";
import type { LearnedView, ProposalView, ReferenceProposalView } from "@/lib/editingLearning/load";
import { LEARNED_WORDS, ownBlocks, REFERENCE_WORDS } from "@/lib/editingLearning/words";

type Notice = { tone: "ok" | "error"; text: string; at: string } | null;

async function send(method: "GET" | "POST", body?: unknown): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  const changes = method !== "GET";
  try {
    const res = await fetch("/api/editing-dna/learned", { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json) return { ok: false, error: callError(res.status, json?.error, changes) };
    return { ok: true, body: json };
  } catch {
    return { ok: false, error: callError(0, null, changes) };
  }
}

/** `onSaved`: loads the rest of the page again after a proposal becomes a preference, so Your preferences shows it. */
export default function FromYourEdits({ onSaved }: { onSaved: () => Promise<unknown> }) {
  const [view, setView] = useState<LearnedView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const load = useCallback(async () => {
    const r = await send("GET");
    // A section that could not be read is not drawn: nothing here is shown as nothing found.
    if (r.ok) setView((r.body.learned as LearnedView | null) ?? null);
    return r.ok;
  }, []);
  useEffect(() => { void load(); }, [load]);

  const answer = async (key: string, yes: boolean, said: string) => {
    setBusy(`${yes ? "yes" : "no"}:${key}`); setNotice(null);
    const r = await send("POST", yes ? { confirm: key } : { dismiss: key });
    if (!r.ok) { setNotice({ tone: "error", text: r.error, at: key }); setBusy(null); return; }
    if (yes) await onSaved();
    await load();
    // The row is gone once answered, so what was saved is said at the top of the section.
    setNotice({ tone: "ok", text: said, at: "section" });
    setBusy(null);
  };

  const fromReferences = view?.fromReferences ?? [];
  const item = (p: ProposalView | ReferenceProposalView, dismissed: string) => (
    <li key={p.key} className="es-item">
      <div className="es-item-head"><h3>{p.says}</h3></div>
      <p className="es-note">{p.from}</p>
      <dl className="es-facts">
        {p.sets.map((s) => <Fragment key={s.label}><dt>{s.label}</dt><dd>{s.words}</dd></Fragment>)}
      </dl>
      {!p.own && <p className="es-note es-level-line"><span className="es-level">{p.level.label}.</span> {p.level.says}</p>}
      <div className="es-answer">
        {p.own && <span className="es-answered es-answered--earlier">{ownBlocks(p.own.name)}</span>}
        {!p.own && <Button size="sm" busy={busy === `yes:${p.key}`} disabled={busy != null} onClick={() => void answer(p.key, true, p.onConfirm)}>{LEARNED_WORDS.yes}</Button>}
        <Button size="sm" variant="ghost" busy={busy === `no:${p.key}`} disabled={busy != null} onClick={() => void answer(p.key, false, dismissed)}>{LEARNED_WORDS.no}</Button>
      </div>
      {notice?.at === p.key && <p className={`es-notice${notice.tone === "error" ? " es-notice--error" : ""}`} role={notice.tone === "error" ? "alert" : "status"}>{notice.text}</p>}
    </li>
  );

  if (!view || (!view.proposals.length && !fromReferences.length && !view.results)) {
    return notice && notice.at === "section" ? <p className="es-notice" role="status">{notice.text}</p> : null;
  }
  return (
    <section className="es-section" aria-labelledby="from-your-edits">
      <h2 className="es-h2" id="from-your-edits">{LEARNED_WORDS.title}</h2>
      {notice?.at === "section" && <p className="es-notice" role="status">{notice.text}</p>}
      {view.proposals.length > 0 && (
        <>
          <p className="es-lead">{LEARNED_WORDS.lead}</p>
          <ul className="es-list">{view.proposals.map((p) => item(p, LEARNED_WORDS.dismissed))}</ul>
        </>
      )}
      {fromReferences.length > 0 && (
        <>
          <h3 className="es-h2">{REFERENCE_WORDS.title}</h3>
          <p className="es-lead">{REFERENCE_WORDS.lead}</p>
          <ul className="es-list">{fromReferences.map((p) => item(p, REFERENCE_WORDS.dismissed))}</ul>
        </>
      )}
      {view.results && (
        <>
          <h3 className="es-h2">{LEARNED_WORDS.resultsTitle}</h3>
          <p className="es-lead">{LEARNED_WORDS.resultsLead}</p>
          <ul className="es-list">
            {view.results.lines.map((l) => (
              <li key={l.key} className="es-item">
                <div className="es-item-head"><h4>{l.what}</h4></div>
                <p className="es-says">{l.direction}</p>
                <p className="es-note">{l.counts}</p>
                <p className="es-note">{l.caution}</p>
              </li>
            ))}
          </ul>
          <details className="es-why">
            <summary>{LEARNED_WORDS.why}</summary>
            <ul className="es-notes">{view.results.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </details>
        </>
      )}
    </section>
  );
}
