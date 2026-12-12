"use client";

// Improve the idea (Noah, 2026-12-12): choose how, see the credit cost before anything runs, read the proposal beside
// the original, then use it or keep the original. Nothing on the plan changes until "Use this version".
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button, Dialog } from "@/components/system";
import { actionCredits } from "@/lib/credits/config";
import { IMPROVE_OPTIONS, type ImproveInput, type ImproveKey, type ImproveProposal } from "@/lib/planImprove";
import "./posted-dialog.css";

const COST = actionCredits("content_ideas");

export default function ImproveDialog({ open, item, onClose, onAccept }: {
  open: boolean;
  item: ImproveInput;
  onClose: () => void;
  /** saves the accepted proposal; resolves true once saved */
  onAccept: (p: ImproveProposal) => Promise<boolean>;
}) {
  const [how, setHow] = useState<ImproveKey>("engaging");
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<ImproveProposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setProposal(null); setError(null); setBusy(false); } }, [open]);

  const write = async () => {
    if (how === "custom" && !custom.trim()) { setError("Say what to change."); return; }
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/plan/improve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item, how, custom }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.proposal) setError(j?.error ?? "SOCIA couldn't write a better version. Try again.");
      else setProposal(j.proposal as ImproveProposal);
    } catch {
      setError("SOCIA couldn't be reached. Check your connection and try again.");
    }
    setBusy(false);
  };
  const accept = async () => {
    if (!proposal) return;
    setBusy(true);
    const ok = await onAccept(proposal);
    setBusy(false);
    if (ok) onClose(); else setError("That couldn't be saved. Try again.");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title="Improve the idea"
      description={proposal ? "Read the new version, then use it or keep yours." : `SOCIA writes a new version for you to read first. Uses ${COST} credits; nothing changes until you choose it.`}
      actions={proposal ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Keep the original</Button>
          <Button variant="primary" onClick={accept} busy={busy}><Check size={14} aria-hidden /> Use this version</Button>
        </>
      ) : (
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={write} busy={busy}>Write a new version, {COST} credits</Button>
        </>
      )}
    >
      <div className="pd">
        {!proposal ? (
          <>
            <fieldset className="pi-opts">
              <legend className="pd-legend">How should it change?</legend>
              {IMPROVE_OPTIONS.map((o) => (
                <label key={o.key} className={`pd-post${how === o.key ? " on" : ""}`}>
                  <input type="radio" name="pi-how" checked={how === o.key} onChange={() => setHow(o.key)} />
                  <span className="pd-text"><b>{o.label}</b></span>
                </label>
              ))}
            </fieldset>
            {how === "custom" && (
              <input className="pd-input" placeholder="For example: make it funnier, or set it in the kitchen" value={custom} maxLength={400} onChange={(e) => setCustom(e.target.value)} aria-label="What should change?" />
            )}
            {item.keepShots && <small className="pd-muted">Filming has started, so the shots stay the same and keep their footage. Only their words change.</small>}
          </>
        ) : (
          <div className="pi-compare">
            {proposal.why && <p className="pd-muted">{proposal.why}</p>}
            <section aria-label="New version">
              <h4>New version</h4>
              <p><b>{proposal.title}</b></p>
              <p>Hook: {proposal.hook}</p>
              <p>{proposal.concept}</p>
              {proposal.beats?.length ? <ol className="pi-shots">{proposal.beats.map((b, k) => <li key={k}>{b.label}: {b.show}{b.say ? `, "${b.say}"` : ""}</li>)}</ol> : null}
            </section>
            <details>
              <summary>Your original</summary>
              <p><b>{item.title}</b></p>
              <p>Hook: {item.hook}</p>
              <p>{item.concept}</p>
            </details>
          </div>
        )}
        {error && <p className="pd-err" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
