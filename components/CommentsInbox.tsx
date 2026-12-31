"use client";

// The AI comment-replies inbox. Every item shows the real comment on the left
// and SOCIA's suggested reply on the right, editable. Nothing is sent until the
// person clicks "Approve & send", unless the brand turned on automatic replies:
// then praise and answerable questions go out on their own (lib/commentAuto.ts) and the
// rest still wait here. The platform's own response decides whether a reply
// becomes "sent" or "failed". History (sent/skipped) stays below for context.

import { useState } from "react";
import { Check, X, RefreshCw, Sparkles, Send, Loader2, AlertCircle } from "lucide-react";
import { platformMark } from "./platformMarks";
import type { CommentDraft } from "@/lib/commentDrafts";
import "./comments.css";

import type { SyncProblem } from "@/lib/commentDrafts";
import { ANSWERED_ELSEWHERE, SUGGEST_SKIP } from "@/lib/commentDraftFlags";

type SyncInfo = { scanned: number; newComments: number; drafted: number; capped: boolean; facebook: boolean; instagram: boolean; problems: SyncProblem[] };

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

export default function CommentsInbox({ initial, connected, auto: initialAuto, canChangeAuto }: {
  initial: CommentDraft[];
  connected: { facebook: boolean; instagram: boolean };
  /** Automatic replies for this brand; null before the database supports them (the switch isn't shown). */
  auto: { enabled: boolean } | null;
  canChangeAuto: boolean;
}) {
  const [items, setItems] = useState<CommentDraft[]>(initial);
  const [auto, setAuto] = useState(initialAuto);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoErr, setAutoErr] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, "send" | "skip" | "redraft">>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [syncing, setSyncing] = useState(false);
  const [syncInfo, setSyncInfo] = useState<SyncInfo | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  const open = items.filter((d) => d.status === "drafted" || d.status === "failed");
  const history = items.filter((d) => d.status === "sent" || d.status === "skipped");

  const patch = (id: string, p: Partial<CommentDraft>) => setItems((xs) => xs.map((d) => (d.id === id ? { ...d, ...p } : d)));
  /** The reply already went out (the automatic replies, or another tab): show the row as sent, with the text that was sent. */
  const showSent = (d: CommentDraft, row?: Partial<CommentDraft> | null) => patch(d.id, { status: "sent", draft: row?.draft ?? d.draft, sent_reply_id: row?.sent_reply_id ?? null, sent_automatically: row?.sent_automatically ?? null, error: null });
  const setBusyFor = (id: string, b: "send" | "skip" | "redraft" | null) => setBusy((m) => { const n = { ...m }; if (b) n[id] = b; else delete n[id]; return n; });

  async function sync() {
    setSyncing(true); setSyncErr(null);
    try {
      const res = await fetch("/api/comments/sync", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || "Couldn't check for comments.");
      setSyncInfo({ scanned: j.scanned, newComments: j.newComments, drafted: j.drafted, capped: j.capped, facebook: j.facebook, instagram: j.instagram, problems: Array.isArray(j.problems) ? j.problems : [] });
      if (Array.isArray(j.drafts)) setItems(j.drafts);
    } catch (e) {
      setSyncErr(e instanceof Error ? e.message : "Couldn't check for comments.");
    } finally {
      setSyncing(false);
    }
  }

  async function act(d: CommentDraft, action: "send" | "skip" | "redraft") {
    setBusyFor(d.id, action);
    setErrors((m) => { const n = { ...m }; delete n[d.id]; return n; });
    try {
      const text = (edits[d.id] ?? d.draft ?? "").trim();
      const res = await fetch("/api/comments/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: d.id, action, text }) });
      const j = await res.json();
      if (action === "send") {
        if (j?.answered) patch(d.id, { status: "skipped", error: j.error ?? ANSWERED_ELSEWHERE });
        // The reply already went out (the automatic replies, or another tab): show it as sent, with the text that was sent.
        else if (j?.alreadySent) showSent(d, j.draft);
        // Another send holds this comment, or it changed a moment ago: say so and leave the row as it is.
        else if (j?.sending) setErrors((m) => ({ ...m, [d.id]: j.error ?? "This reply is already being sent." }));
        else if (!res.ok || !j.ok) { patch(d.id, { status: "failed", error: j?.error ?? "The platform rejected the reply." }); setErrors((m) => ({ ...m, [d.id]: j?.error ?? "The platform rejected the reply." })); }
        else patch(d.id, { status: "sent", draft: text, sent_reply_id: j.draft?.sent_reply_id ?? null, error: null });
      } else if (action === "skip") {
        if (j.ok) patch(d.id, { status: "skipped" });
        else if (j?.alreadySent) showSent(d, j.draft);
        else if (j?.error) setErrors((m) => ({ ...m, [d.id]: j.error }));
      } else {
        if (j?.alreadySent) showSent(d, j.row);
        else if (j?.sending) setErrors((m) => ({ ...m, [d.id]: j.error ?? "This reply is already being sent." }));
        else if (j.ok && (j.draft || j.skip)) { patch(d.id, { draft: j.draft ?? null, status: "drafted", error: j.skip ? SUGGEST_SKIP : null }); setEdits((m) => { const n = { ...m }; delete n[d.id]; return n; }); }
        else setErrors((m) => ({ ...m, [d.id]: "Couldn't draft another suggestion right now." }));
      }
    } catch {
      setErrors((m) => ({ ...m, [d.id]: "SOCIA couldn't reach the server for that. Check your connection and try again." }));
    } finally {
      setBusyFor(d.id, null);
    }
  }

  async function toggleAuto(enabled: boolean) {
    setAutoBusy(true); setAutoErr(null);
    try {
      const res = await fetch("/api/comments/auto", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "Couldn't change it.");
      setAuto({ enabled: Boolean(j.setting?.enabled) });
    } catch (e) {
      setAutoErr(e instanceof Error ? e.message : "Couldn't change it.");
    } finally {
      setAutoBusy(false);
    }
  }

  const noPlatforms = !connected.facebook && !connected.instagram;

  return (
    <div className="cm">
      <div className="cm-bar">
        <div className="cm-bar-meta">
          {open.length ? <><b>{open.length}</b> waiting for your approval</> : syncInfo?.problems.length ? "Nothing waiting, but some comments couldn't be read." : "Nothing waiting; you're all caught up."}
          {syncInfo && <> · checked {syncInfo.scanned} comment{syncInfo.scanned === 1 ? "" : "s"}, {syncInfo.newComments} new{syncInfo.capped ? " (drafting the rest on the next check)" : ""}</>}
        </div>
        <button type="button" className="cm-sync" onClick={sync} disabled={syncing || noPlatforms} title={noPlatforms ? "Connect Facebook or Instagram first" : ""}>
          {syncing ? <Loader2 size={14} className="cp-spin" /> : <RefreshCw size={14} />} {syncing ? "Checking…" : "Check for new comments"}
        </button>
      </div>
      {auto && (
        <div className="cm-auto">
          <button type="button" className={`cbb-toggle${auto.enabled ? " on" : ""}`} role="switch" aria-checked={auto.enabled} aria-label="Reply to comments automatically" disabled={autoBusy || !canChangeAuto} onClick={() => void toggleAuto(!auto.enabled)}><i /></button>
          <span>
            <b>Reply to comments automatically</b>
            <small>{auto.enabled
              ? "On. Praise and questions get a short reply within about 30 minutes, answered only from your brand profile, or with an invitation to DM. Complaints and anything sensitive still wait here for you."
              : canChangeAuto ? "Off. Turn it on and SOCIA answers praise and questions on its own from now on, using only your brand profile. Complaints and anything sensitive still wait for you." : "Off. The owner or an Admin can turn it on."}</small>
          </span>
        </div>
      )}
      {autoErr && <p className="cm-err" role="alert"><AlertCircle size={13} /> {autoErr}</p>}
      {syncErr && <p className="cm-err" role="alert"><AlertCircle size={13} /> {syncErr}</p>}
      {syncInfo?.problems.map((p, i) => (
        <p key={`${p.platform}-${i}`} className="cm-err" role="alert">
          <AlertCircle size={13} /> {p.message}
          {p.postsFailed < p.postsChecked ? ` (${p.postsFailed} of ${p.postsChecked} posts couldn't be read.)` : ""}
        </p>
      ))}
      {noPlatforms && <div className="ov-empty"><b>Connect a platform to start</b><p>Comment replies work on your connected Facebook Page and Instagram account. Connect one in Settings → Connected accounts.</p></div>}

      {open.length > 0 && (
        <ul className="cm-list">
          {open.map((d) => {
            const b = busy[d.id];
            const value = edits[d.id] ?? d.draft ?? "";
            // SOCIA suggests not replying (spam, bots): no text, so nothing goes out unless the person writes it.
            const skipSuggested = d.error === SUGGEST_SKIP;
            return (
              <li key={d.id} className="cm-item">
                <div className="cm-comment">
                  <div className="cm-who">
                    <span className={`cm-plat ${d.platform}`}>{platformMark(d.platform, "currentColor", 12)} {d.platform === "facebook" ? "Facebook" : "Instagram"}</span>
                    <b>{d.author ?? "Someone"}</b>
                    <span>{when(d.comment_created_at)}</span>
                  </div>
                  <p className="cm-text">{d.comment_text}</p>
                  {d.post_caption && <p className="cm-post">on: {d.post_caption}</p>}
                </div>
                <div className="cm-draft">
                  <span className="cm-draft-label"><Sparkles size={12} /> SOCIA&apos;s suggested reply</span>
                  {skipSuggested && <p className="cm-skip">SOCIA suggests not replying: this looks like spam or a bot. Skip it, or write a reply yourself.</p>}
                  <textarea value={value} onChange={(e) => setEdits((m) => ({ ...m, [d.id]: e.target.value }))} placeholder={skipSuggested ? "Write a reply only if you want to answer this one." : d.draft == null ? "SOCIA couldn't draft a reply for this one. Write yours here." : ""} aria-label="Reply text" />
                  <div className="cm-actions">
                    <button type="button" className="cm-btn primary" disabled={Boolean(b) || !value.trim()} onClick={() => act(d, "send")}>
                      {b === "send" ? <Loader2 size={14} className="cp-spin" /> : <Send size={14} />} Approve &amp; send
                    </button>
                    <button type="button" className="cm-btn" disabled={Boolean(b)} onClick={() => act(d, "redraft")} title="Ask SOCIA for another suggestion">
                      {b === "redraft" ? <Loader2 size={14} className="cp-spin" /> : <RefreshCw size={14} />} Another
                    </button>
                    <button type="button" className="cm-btn ghost" disabled={Boolean(b)} onClick={() => act(d, "skip")}>
                      {b === "skip" ? <Loader2 size={14} className="cp-spin" /> : <X size={14} />} Skip
                    </button>
                  </div>
                  {(errors[d.id] || (d.status === "failed" && d.error)) && <p className="cm-err" role="alert"><AlertCircle size={13} /> {errors[d.id] ?? d.error}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!open.length && !noPlatforms && (
        <div className="ov-empty"><b>No new comments to reply to</b><p>Click &ldquo;Check for new comments&rdquo; and SOCIA will draft a reply for each new comment on your recent posts. {auto?.enabled ? "Simple ones are answered automatically; you approve the rest." : "You approve every one before it's sent."}</p></div>
      )}

      {history.length > 0 && (
        <>
          <h3 className="cm-section-h">Recent</h3>
          <ul className="cm-list">
            {history.slice(0, 20).map((d) => (
              <li key={d.id} className="cm-item history">
                <div className="cm-comment">
                  <div className="cm-who">
                    <span className={`cm-plat ${d.platform}`}>{platformMark(d.platform, "currentColor", 12)} {d.platform === "facebook" ? "Facebook" : "Instagram"}</span>
                    <b>{d.author ?? "Someone"}</b>
                    <span>{when(d.comment_created_at)}</span>
                    <span className={`cm-status ${d.status}`}>{d.status === "sent" ? (d.sent_automatically ? "Replied automatically" : "Replied") : d.error === ANSWERED_ELSEWHERE ? "Already answered from SOCIA" : "Skipped"}</span>
                  </div>
                  <p className="cm-text">{d.comment_text}</p>
                  {d.status === "sent" && d.draft && <p className="cm-ok"><Check size={13} /> {d.draft}</p>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
