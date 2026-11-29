"use client";

// Learn my style (Umar, 2026-11-28): up to three videos the person likes, each a pasted link or a dropped file,
// read in this browser like any reference (components/studio/useReference.ts). SOCIA studies each one
// (POST /api/studio/style/learn), the results are merged into one sheet (lib/studioClips/storyboard.ts
// mergeLearned), and the person reads it, removes any line, and approves it. Once approved it is the brand's
// style sheet: every cut made from a brief follows it until it is changed or removed.
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Upload, X } from "lucide-react";
import { Button, Dialog, Checkbox } from "@/components/system";
import { useReference } from "./useReference";
import { mergeLearned } from "@/lib/studioClips/storyboard";
import { DIRECTION_OPTIONS, type DirectionKey } from "@/lib/studioClips/editDirection";
import type { EdlStyle, StyleSheet, VideoPresets } from "@/lib/studioClips/style";
import "./storyboard.css";

type Learned = { name: string; style: EdlStyle; direction: Record<string, string>; notes: string[] };
type Slot = { state: "empty" | "busy" | "done" | "error"; note?: string; learned?: Learned };

const optionLabel = (k: string, v: string): string | null => {
  const o = DIRECTION_OPTIONS[k as DirectionKey];
  const hit = o?.options.find((x) => x[0] === v);
  return o && hit ? `${o.label}: ${hit[1]}` : null;
};

/** One of the three videos: paste a link or drop a file, then it is read and studied. */
function VideoSlot({ n, viewerId, slot, onSlot, disabled }: { n: number; viewerId: string; slot: Slot; onSlot: (s: Slot) => void; disabled: boolean }) {
  const r = useReference(viewerId);
  const [link, setLink] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const sent = useRef<unknown>(null);
  // Once the browser has read the video, send what it measured to be studied (once per read).
  const onSlotRef = useRef(onSlot);
  onSlotRef.current = onSlot;
  useEffect(() => {
    if (!r.ref || sent.current === r.ref) return;
    sent.current = r.ref;
    const { music: _music, from: _from, ...reference } = r.ref;
    onSlotRef.current({ state: "busy", note: "Studying its style" });
    fetch("/api/studio/style/learn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference }) })
      .then(async (res) => ({ ok: res.ok, j: (await res.json().catch(() => null)) as (Learned & { error?: string }) | null }))
      .then(({ ok, j }) => onSlotRef.current(ok && j?.notes ? { state: "done", learned: { name: j.name, style: j.style, direction: j.direction ?? {}, notes: j.notes } } : { state: "error", note: j?.error ?? "SOCIA couldn't study that video. Try another." }))
      .catch(() => onSlotRef.current({ state: "error", note: "Couldn't reach SOCIA. Check your connection." }));
  }, [r.ref]);
  const reading = r.reading;
  const clear = () => { sent.current = null; r.clear(); setLink(""); onSlot({ state: "empty" }); };
  return (
    <li className={`ss-slot is-${slot.state}`}>
      <b className="ss-n">{n}</b>
      {slot.state === "done" && slot.learned ? (
        <span className="ss-done"><Check size={14} aria-hidden /> <span>{slot.learned.name}</span><Button variant="ghost" size="sm" onClick={clear} disabled={disabled}><X size={14} aria-hidden /> Remove</Button></span>
      ) : reading || slot.state === "busy" ? (
        <span className="ss-done" role="status"><Loader2 size={14} className="spin" aria-hidden /> <span>{reading ?? slot.note}</span></span>
      ) : (
        <span className="ss-in">
          <input className="sb-input" type="url" inputMode="url" placeholder="Paste an Instagram Reel link" aria-label={`Video ${n} link`} value={link} disabled={disabled} onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && link.trim()) void r.readReel(link.trim()); }} />
          <Button size="sm" disabled={disabled || !link.trim()} onClick={() => void r.readReel(link.trim())}>Study</Button>
          <Button size="sm" variant="ghost" disabled={disabled} onClick={() => input.current?.click()}><Upload size={14} aria-hidden /> File</Button>
          <input ref={input} type="file" hidden accept="video/mp4,video/quicktime,video/webm,video/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void r.readFile(f); e.target.value = ""; }} />
        </span>
      )}
      {(slot.state === "error" || r.note || r.needHandle) && <small className="ss-note">{slot.state === "error" ? slot.note : r.needHandle ? "SOCIA needs the account's name to find that Reel. Use a link that includes it, or add the video as a file." : r.note}</small>}
    </li>
  );
}

export default function StyleSheetDialog({ viewerId, current, canSave, onSaved, onClose }: { viewerId: string; current: StyleSheet | null; canSave: boolean; onSaved: (p: VideoPresets) => void; onClose: () => void }) {
  const [slots, setSlots] = useState<Slot[]>([{ state: "empty" }, { state: "empty" }, { state: "empty" }]);
  const [dropped, setDropped] = useState<Set<string>>(new Set());
  const [cutPauses, setCutPauses] = useState(current?.cutPauses ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const learned = slots.flatMap((s) => (s.state === "done" && s.learned ? [s.learned] : []));
  const working = slots.some((s) => s.state === "busy");
  const merged = learned.length ? mergeLearned(learned) : null;
  // The sheet on screen: what was just learned, or the one already approved.
  const sheet = merged ?? (current ? { direction: current.direction, notes: current.notes, sources: current.sources } : null);
  const notes = (sheet?.notes ?? []).filter((n) => !dropped.has(n));

  async function save(remove = false) {
    setBusy(true); setError(null);
    try {
      const body = remove ? { action: "sheet", sheet: null } : { action: "sheet", sheet: { direction: sheet!.direction, notes, cutPauses, sources: sheet!.sources, at: new Date().toISOString() }, ...(learned[0] ? { style: learned[0].style, width: 1080, height: 1920 } : {}) };
      const res = await fetch("/api/studio/style", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => null)) as (VideoPresets & { error?: string }) | null;
      if (!res.ok || !j) { setError(j?.error ?? "Couldn't save the style sheet. Try again."); return; }
      onSaved(j);
    } catch { setError("Couldn't reach SOCIA. Check your connection."); } finally { setBusy(false); }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o && !busy) onClose(); }}
      title="My style sheet"
      width={760}
      className="sb"
      description="Give SOCIA up to three videos you like. It studies how they are edited and writes a style sheet. Once you approve it, every video SOCIA makes from a prompt follows it."
      actions={
        <>
          {current && <Button variant="ghost" onClick={() => void save(true)} disabled={busy || !canSave}>Remove my style sheet</Button>}
          <Button variant="primary" onClick={() => void save()} busy={busy} disabled={busy || working || !sheet || !canSave || (!notes.length && !Object.keys(sheet.direction).length)} title={canSave ? undefined : "Only the owner or an admin can approve the brand's style sheet."}>{merged ? "Approve and use it" : "Save"}</Button>
        </>
      }
    >
      <ol className="ss-slots">
        {slots.map((s, i) => <VideoSlot key={i} n={i + 1} viewerId={viewerId} slot={s} disabled={busy} onSlot={(next) => setSlots((x) => x.map((v, k) => (k === i ? next : v)))} />)}
      </ol>
      <p className="sb-sum">Each video is read on this device; SOCIA gets its length, cuts, a few frames and what is said. TikTok and YouTube links can&apos;t be downloaded, so add those as files.</p>
      {error && <p className="sb-status is-error" role="alert">{error}</p>}
      {sheet ? (
        <section className="ss-sheet" aria-label="The style sheet">
          <h3>{merged ? `What SOCIA saw in ${learned.length === 1 ? "that video" : `those ${learned.length} videos`}` : "Your approved style sheet"}</h3>
          <ul className="ss-tags">
            {Object.entries(sheet.direction).map(([k, v]) => optionLabel(k, v)).filter(Boolean).map((t) => <li key={t}>{t}</li>)}
          </ul>
          <ul className="ss-notes">
            {notes.map((n) => (
              <li key={n}><span>{n}</span><button type="button" aria-label={`Remove: ${n.slice(0, 40)}`} disabled={busy} onClick={() => setDropped((d) => new Set(d).add(n))}><X size={14} aria-hidden /></button></li>
            ))}
          </ul>
          <Checkbox label="Cut every pause longer than 0.1 seconds (fast jump cuts)" checked={cutPauses} onChange={(e) => setCutPauses(e.target.checked)} disabled={busy} />
        </section>
      ) : (
        <p className="sb-sum">Add at least one video to see a style sheet.</p>
      )}
    </Dialog>
  );
}
