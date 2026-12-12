"use client";

// "Already posted" (Noah, 2026-12-12): mark a planned video as published when it went out outside SOCIA. Three ways:
// choose the post from the account's own recent posts (confirmed by the platform), paste its link, or mark it posted
// with no link. Nothing is linked without the person choosing it, nothing is published, and no AI is used.
import { useEffect, useState } from "react";
import { Check, ExternalLink } from "lucide-react";
import { Button, Dialog } from "@/components/system";
import { postUrl, postedByHand, postedFromPlatform, suggestPosts, type OwnPost, type PlanPosted } from "@/lib/planPosted";
import "./posted-dialog.css";

const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : "");

export default function PostedDialog({ open, plan, onClose, onConfirm }: {
  open: boolean;
  plan: { title?: string; hook: string; day: string };
  onClose: () => void;
  /** saves the mark; resolves true once saved */
  onConfirm: (posted: PlanPosted) => Promise<boolean>;
}) {
  const [posts, setPosts] = useState<OwnPost[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(null); setLink(""); setError(null); setPosts(null);
    let live = true;
    fetch("/api/plan/own-posts").then(async (r) => {
      const j = await r.json().catch(() => null);
      if (live) setPosts(r.ok && Array.isArray(j?.posts) ? (j.posts as OwnPost[]) : []);
    }).catch(() => { if (live) setPosts([]); });
    return () => { live = false; };
  }, [open]);

  const list = posts ? suggestPosts(plan, posts) : [];
  const typed = link.trim();
  const url = typed ? postUrl(typed) : null;

  const save = async (mark: PlanPosted) => {
    setBusy(true); setError(null);
    const ok = await onConfirm(mark);
    setBusy(false);
    if (ok) onClose(); else setError("That couldn't be saved. Try again.");
  };
  const confirm = () => {
    const chosen = list.find((p) => p.id === picked);
    if (chosen) return void save(postedFromPlatform(chosen, new Date()));
    if (typed && !url) { setError("That link isn't a post on Instagram, TikTok, YouTube or Facebook. Paste the post's own link, or mark it posted without one."); return; }
    void save(postedByHand(url, new Date()));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title="Already posted"
      description="Link the post this became, so SOCIA can learn from how it did. Nothing is published."
      actions={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={confirm} busy={busy}><Check size={14} aria-hidden /> Mark as posted</Button>
        </>
      )}
    >
      <div className="pd">
        <section aria-labelledby="pd-own">
          <h4 id="pd-own">Your recent posts</h4>
          {posts == null ? <p className="pd-muted">Reading your posts…</p>
            : list.length === 0 ? <p className="pd-muted">No posts from your connected Instagram account to choose from. Paste the link below instead.</p>
            : (
              <ul className="pd-posts" role="radiogroup" aria-label="Which post is it?">
                {list.map((p) => (
                  <li key={p.id}>
                    <label className={`pd-post${picked === p.id ? " on" : ""}`}>
                      <input type="radio" name="pd-post" checked={picked === p.id} onChange={() => { setPicked(p.id); setLink(""); }} />
                      {p.thumb
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                        : <span className="pd-thumb" aria-hidden />}
                      <span className="pd-text">
                        <b>{p.caption || "No caption"}</b>
                        <small>{[dayOf(p.timestamp), p.likely ? "Its caption matches this idea" : null].filter(Boolean).join(", ")}</small>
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
          <small id="pd-hint" className="pd-muted">Leave both empty to mark it posted without a link. Without a linked post, SOCIA shows no results for it.</small>
        </section>
        {error && <p className="pd-err" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
