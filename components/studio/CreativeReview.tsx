"use client";

// The Creative Review in the editor (Noah's brief 2026-12-12, section 23): what SOCIA did to the video, anything its
// own check still sees, and a few specific ways to make the next one better. Every tip is optional: the person can
// look at the moment, swap the clip, ask SOCIA to change it, read how to film it next time, or dismiss it. Keeping the
// video as it is needs nothing. The tips come from lib/studioClips/finishedReview.ts; the checks are recomputed here
// as the cut changes, so a fixed problem leaves the list at once.

import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Eye, MessageSquare, Repeat, X } from "lucide-react";
import { improvementsMade, technicalFindings, type CreativeReview as Review, type ReviewClip } from "@/lib/studioClips/finishedReview";
import type { Edl } from "@/lib/studioClips/types";

const sentence = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export default function CreativeReview({ review, edl, clips, canEdit, onSeek, onSwap, onAsk, onDismiss }: {
  review: Review;
  edl: Edl;
  /** the clips' words, for the live checks */
  clips: ReviewClip[];
  canEdit: boolean;
  onSeek: (sec: number) => void;
  /** open the cut that plays this clip, to swap it */
  onSwap: (clipId: string) => void;
  /** open Tell SOCIA with these words */
  onAsk: (words: string) => void;
  onDismiss: (tipId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [howTo, setHowTo] = useState<string | null>(null);
  const dismissed = useMemo(() => new Set(edl.reviewDismissed ?? []), [edl.reviewDismissed]);
  const tips = review.tips.filter((t) => !dismissed.has(t.id));
  const checks = useMemo(() => technicalFindings(edl, clips), [edl, clips]);
  // What SOCIA did, as made with the cut, only while the cut still holds it: an edit that undoes one drops its line.
  const made = useMemo(() => { const now = new Set(improvementsMade(edl, clips)); return review.made.filter((m) => now.has(m)); }, [review.made, edl, clips]);
  if (!made.length && !tips.length && !checks.length) return null;

  return (
    <section className="ov-card cbb-review" aria-labelledby="cbb-review-title">
      <div className="cbb-review-head">
        <h3 id="cbb-review-title">Creative review</h3>
        <button type="button" className="cbb-tl-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />} <span>{open ? "Hide" : "Show"}</span>
        </button>
      </div>
      {open && (
        <>
          {made.length > 0 && <p className="cbb-review-made"><Check size={14} aria-hidden /> Your video is ready. SOCIA {sentence(made)}.</p>}
          {checks.length > 0 && (
            <div className="cbb-review-checks">
              <p>SOCIA&apos;s check still sees:</p>
              <ul>{checks.map((c) => <li key={c.id}>{c.text}{c.at != null && <> <button type="button" className="cbb-review-link" onClick={() => onSeek(c.at!)}>Show me</button></>}</li>)}</ul>
            </div>
          )}
          {tips.length > 0 && (
            <>
              <p className="cbb-review-sub">{tips.length === 1 ? "One way" : `${tips.length} ways`} to make it even better. All optional.</p>
              <ul className="cbb-review-tips">
                {tips.map((t) => (
                  <li key={t.id} className="cbb-review-tip">
                    <p>{t.text}</p>
                    <div className="cbb-review-acts">
                      {t.at != null && <button type="button" className="cbb-tl-btn" onClick={() => onSeek(t.at!)}><Eye size={14} aria-hidden /> <span>Show me</span></button>}
                      {t.clipId && (t.kind === "light" || t.kind === "sound") && canEdit && <button type="button" className="cbb-tl-btn" onClick={() => onSwap(t.clipId!)}><Repeat size={14} aria-hidden /> <span>Swap this clip</span></button>}
                      {canEdit && t.ask && <button type="button" className="cbb-tl-btn" onClick={() => onAsk(t.ask!)}><MessageSquare size={14} aria-hidden /> <span>Ask SOCIA</span></button>}
                      {t.filming && <button type="button" className="cbb-tl-btn" aria-expanded={howTo === t.id} onClick={() => setHowTo((h) => (h === t.id ? null : t.id))}><span>How to film it</span></button>}
                      {canEdit && <button type="button" className="cbb-tl-btn" onClick={() => onDismiss(t.id)} aria-label={`Dismiss: ${t.text}`}><X size={14} aria-hidden /> <span>Dismiss</span></button>}
                    </div>
                    {howTo === t.id && t.filming && <p className="cbb-review-how">{cap(t.filming)}</p>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
