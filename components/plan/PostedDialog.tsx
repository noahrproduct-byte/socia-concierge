"use client";

// "Already posted" (Noah, 2026-12-12): mark a planned video as published when it went out outside SOCIA. Three ways:
// choose the post from the account's own recent posts on any connected platform (confirmed by the platform), paste
// its link (reported by the person), or mark it posted with no link. Nothing is linked without the person choosing
// it, nothing is published, and no AI or credits are used. A video SOCIA is about to publish is not marked here: the
// Calendar's publication is the person's to cancel or move, never silently.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { Button, Dialog } from "@/components/system";
import { PLATFORM_WORD, matchPosts, postUrl, postedByHand, postedFromPlatform, type OwnPost, type PlanPosted, type PostPlatform } from "@/lib/planPosted";
import "./posted-dialog.css";

const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : "");

export default function PostedDialog({ open, plan, own, plannedAt, scheduledFor, onClose, onConfirm }: {
  open: boolean;
  plan: { title?: string; hook: string; concept?: string; platform?: string; day: string };
  /** the brand's recent posts (lib/ownPostsServer.ts), null while they load */
  own: { posts: OwnPost[]; connected: PostPlatform[]; taken: Set<string> } | null;
  plannedAt: Date | null;
  /** set when SOCIA is scheduled to publish this video: marking it posted here is refused */
  scheduledFor: string | null;
  onClose: () => void;
  /** saves the mark; resolves true once saved, or the reason it wasn't (shown in the dialog) */
  onConfirm: (posted: PlanPosted) => Promise<boolean | string>;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setPicked(null); setLink(""); setError(null); } }, [open]);

  const list = own ? matchPosts(plan, own.posts, { plannedAt, taken: own.taken }) : [];
  const typed = link.trim();
  const url = typed ? postUrl(typed) : null;
  const key = (p: OwnPost) => `${p.platform}:${p.id}`;

  const save = async (mark: PlanPosted) => {
    setBusy(true); setError(null);
    const ok = await onConfirm(mark);
    setBusy(false);
    if (ok === true) onClose(); else setError(typeof ok === "string" && ok ? ok : "That couldn't be saved. Try again.");
  };
  const confirm = () => {
    const chosen = list.find((p) => key(p) === picked);
    if (chosen) return void save(postedFromPlatform(chosen, new Date()));
    if (typed && !url) { setError("That link isn't a post on Instagram, TikTok, YouTube or Facebook. Paste the post's own link, or mark it posted without one."); return; }
    void save(postedByHand(url, new Date()));
  };

  if (scheduledFor) {
    return (
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title="This video is scheduled" actions={<><Button variant="ghost" onClick={onClose}>Close</Button><Link href="/plan/calendar" className="s-btn s-btn--primary">Open the Calendar</Link></>}>
        <p className="pd-muted">SOCIA is set to publish it {dayOf(scheduledFor)}. Marking it posted here would not stop that, so it could go out twice. Cancel or move it on the Calendar first, then mark it posted.</p>
      </Dialog>
    );
  }

  const platforms = own?.connected.length ? own.connected.map((p) => PLATFORM_WORD[p]).join(", ") : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title="Already posted"
      description="Link the post this became, so SOCIA can learn from how it did. Nothing is published and no credits are used."
      actions={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={confirm} busy={busy}><Check size={14} aria-hidden /> Mark as posted</Button>
        </>
      )}
    >
      <div className="pd">
        <section aria-labelledby="pd-own">
          <h4 id="pd-own">Your recent posts{platforms ? ` on ${platforms}` : ""}</h4>
          {own == null ? <p className="pd-muted">Reading your posts…</p>
            : list.length === 0 ? <p className="pd-muted">{own.connected.length ? "No recent posts left to choose from." : "No connected account to choose from."} Paste the link below instead.</p>
            : (
              <ul className="pd-posts" role="radiogroup" aria-label="Which post is it?">
                {list.map((p) => (
                  <li key={key(p)}>
                    <label className={`pd-post${picked === key(p) ? " on" : ""}`}>
                      <input type="radio" name="pd-post" checked={picked === key(p)} onChange={() => { setPicked(key(p)); setLink(""); }} />
                      {p.thumb
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                        : <span className="pd-thumb" aria-hidden />}
                      <span className="pd-text">
                        <b>{p.caption || "No caption"}</b>
                        <small>{[PLATFORM_WORD[p.platform], dayOf(p.timestamp), p.likely ? "Matches this idea" : null].filter(Boolean).join(", ")}</small>
                      </span>
                      {p.permalink && <a href={p.permalink} target="_blank" rel="noopener noreferrer" aria-label="Open this post" onClick={(e) => e.stopPropagation()}><ExternalLink size={13} aria-hidden /></a>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
        </section>
        <section aria-labelledby="pd-link">
          <h4 id="pd-link">Or paste its link</h4>
          <input className="pd-input" type="url" inputMode="url" placeholder="https://www.instagram.com/reel/…" value={link} onChange={(e) => { setLink(e.target.value); setPicked(null); }} aria-describedby="pd-hint" />
          <small id="pd-hint" className="pd-muted">A post you choose above is confirmed by the platform and its results count. A pasted link or no link is marked as reported by you, with no results.</small>
        </section>
        {error && <p className="pd-err" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
