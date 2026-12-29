"use client";

// Content detail: the post, every metric Instagram returned for it, and why it
// worked, split into observed data, a possible explanation and a recommendation.

import Link from "next/link";
import { ExternalLink, Sparkles, CalendarPlus, Play } from "lucide-react";
import Drawer from "./Drawer";
import { fmtNum, type PostCard } from "@/lib/overview";
import { askSocia } from "@/lib/ask";
import { trialLine } from "@/lib/publishing/trial";
import DeleteOnPlatform, { useDeleteInfo, type DeleteInfo } from "@/components/DeleteOnPlatform";
import { deletedLine } from "@/lib/platformDelete/types";
import { postVerdicts, standout } from "@/lib/postVerdicts";
import { postDiagnosis } from "@/lib/postDiagnosis";
import { SETTLED_DAYS, sameKind, timesUsual } from "@/lib/reelPace";
import "@/app/(app)/dashboard/dashboard-week.css";
import ReuseVideo from "@/components/ReuseVideo";

type MediaDeleteAnswer = { canDelete: boolean; target: DeleteInfo };
const pickMediaDelete = (j: unknown): MediaDeleteAnswer | null => {
  const o = j as Partial<MediaDeleteAnswer> | null;
  return o && o.target ? { canDelete: Boolean(o.canDelete), target: o.target } : null;
};

const IG = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

function why(p: PostCard, baseline: number | null, usualViews: number | null, settled: boolean) {
  const observed: string[] = [];
  const parts = [p.likes != null ? `${p.likes} likes` : "likes hidden", p.comments != null ? `${p.comments} comments` : null].filter(Boolean);
  observed.push(`${p.engagements.toLocaleString("en-US")} engagements (${parts.join(", ")})`);
  if (p.views != null) observed.push(`${p.views.toLocaleString("en-US")} views${usualViews ? ` vs. your usual ${fmtNum(Math.round(usualViews))}` : ""}`);
  if (p.reach != null) observed.push(`${p.reach.toLocaleString("en-US")} accounts reached`);
  if (p.saves != null) observed.push(`${p.saves.toLocaleString("en-US")} saves`);
  if (p.shares != null) observed.push(`${p.shares.toLocaleString("en-US")} shares`);
  if (p.multiplier != null && baseline) observed.push(`${p.multiplier.toFixed(1)}× your median post (${Math.round(baseline)} engagements)`);
  const strong = p.multiplier != null && p.multiplier >= 1.5;
  const weak = p.multiplier != null && p.multiplier < 0.7;
  const viewsButLowEng = p.views != null && p.reach != null && p.reach > 0 && p.engagements / p.reach < 0.01;
  const interpretation = strong
    ? `Well above your median. The ${p.format === "Reel" ? "format, the opening" : "opening"} or the subject may explain it; one post can't show which, so test it again.`
    : weak && !settled
      ? "Under a week old: its likes and comments are still arriving, so it is too early to compare."
    : weak
      ? "Below your own median. A weaker opening or a subject your audience has seen before are possible reasons; the numbers alone can't say which."
      : "Around your median: solid, not a breakout. Useful as a control when you test a bolder version.";
  const recommendation = strong
    ? `Make a second post with the same format and hook structure as "${p.title.slice(0, 40)}" and compare it against the ${baseline ? Math.round(baseline) : "median"} baseline.`
    : viewsButLowEng
      ? "Reach is there but people aren't reacting; add a question or a clear ask in the first line next time."
      : "Re-shoot the strongest idea in this post with a spoken or on-screen hook in the first two seconds.";
  return { observed, interpretation, recommendation };
}

/** `posts` turns on the readings and the diagnosis. `pool` only gives the usual views to compare with (Analytics).
 *  `readAt` is when Instagram's numbers were read: the usual is worked out as of then (lib/reelPace.ts). */
export default function ContentDrawer({ post, posts, pool, baseline, readAt, onClose }: { post: PostCard | null; posts?: PostCard[]; pool?: PostCard[]; baseline: number | null; readAt: string | null; onClose: () => void }) {
  const p = post;
  const verdicts = p && posts ? postVerdicts(p, posts, readAt) : null;
  const tag = p ? standout(p, readAt) : null;
  const among = posts ?? pool;
  // The usual is stated only when the post can be compared with it: a post under a week old is not set beside a
  // number it has had no time to reach (lib/reelPace.ts timesUsual).
  const w = p ? why(p, baseline, among && !p.collabWith ? timesUsual(p, sameKind(p, among), readAt)?.usual ?? null : null, readAt != null && Date.parse(readAt) - Date.parse(p.published) >= SETTLED_DAYS * 86_400_000) : null;
  const dx = p && posts && posts.length > 3 ? postDiagnosis(p, posts, readAt) : null;
  // A post this account posted can be deleted from its platform here: an
  // Instagram post or Reel, a Facebook Page post, a YouTube video or Short (a
  // collab post another account posted cannot). Asked only while open.
  const deletable = p && !p.collabWith ? p.id : null;
  const delUrl = p && deletable ? `/api/platform-posts/${p.platform}/${encodeURIComponent(deletable)}` : null;
  const del = useDeleteInfo(delUrl, pickMediaDelete);
  const deletedAt = deletable ? del.data?.target.deletedAt ?? null : null;
  return (
    <Drawer open={Boolean(p)} title="Content detail" onClose={onClose}>
      {p && w && (
        <>
          <div className="ov-detail-media">
            {p.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.thumb} alt="" />
            ) : (
              <span className="ov-card-ph" aria-hidden />
            )}
            {p.isVideo && <span className="ov-card-play big" aria-hidden><Play size={16} fill="currentColor" /></span>}
          </div>
          <div className="ov-detail-meta">
            <span className="ov-detail-plat">{IG} Instagram {p.format}</span>
            <span>{new Date(p.published).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
          </div>
          {p.trial && <p className="ov-detail-trial">{trialLine(p.trial, true)} Until it is, its numbers come only from people who don&apos;t follow you.</p>}
          {p.collabWith && <p className="ov-detail-trial">Collab post by @{p.collabWith}. You&apos;re a collaborator, so Instagram shares the post&apos;s totals with you; reach stays with the account that posted it.</p>}
          {deletedAt && <p className="ov-detail-trial">{deletedLine(p.platform, deletedAt)}. These are the last numbers SOCIA saw; they will not update.</p>}
          <p className="ov-detail-caption">{p.caption || "(no caption)"}</p>
          <dl className="ov-detail-stats">
            {[
              ["Views", p.views], ["Reach", p.reach], ["Likes", p.likes], ["Comments", p.comments], ["Saves", p.saves], ["Shares", p.shares],
            ].map(([k, v]) => (
              <div key={k as string}><dt>{k}</dt><dd>{v == null ? "—" : fmtNum(v as number)}</dd></div>
            ))}
            <div><dt>Engagement</dt><dd>{fmtNum(p.engagements)}</dd></div>
            <div><dt>vs. baseline</dt><dd className={p.multiplier != null ? (p.multiplier >= 1 ? "up" : "down") : ""}>{p.multiplier != null ? `${p.multiplier.toFixed(1)}×` : "—"}</dd></div>
          </dl>
          {verdicts && (
            <section className="dash-verdicts" aria-label="How this post did against your other posts">
              {tag && <span className={`dash-week-tag is-${tag.tone}`}>{tag.word}</span>}
              <ul>
                {verdicts.map((v) => (
                  <li key={v.id} className={`is-${v.tone}`}>
                    <b>{v.label}</b>
                    <span className="dash-verdict-bar" aria-hidden><i style={{ width: `${Math.round(v.share * 100)}%` }} /></span>
                    <small>{v.line}</small>
                  </li>
                ))}
              </ul>
              <p>Read from this post&apos;s totals. Instagram does not share where in a video people stop watching.</p>
            </section>
          )}
          {dx ? (
            // With other posts to compare against: the one thing to change next, and the button that starts it (lib/postDiagnosis.ts).
            <section className="ov-why" aria-labelledby="ov-dx-h">
              <h3 id="ov-dx-h">{dx.heading}</h3>
              <p className="ov-dx-title"><b>{dx.title}</b></p>
              {dx.evidence.length > 0 && <div className="ov-why-block"><small>What the numbers show</small><ul>{dx.evidence.map((o) => <li key={o}>{o}</li>)}</ul></div>}
              <div className="ov-why-block rec"><small>What to change</small><p>{dx.fix}</p></div>
              {dx.action && (dx.action.kind === "editor"
                ? <Link className="ov-btn primary" href={`/studio?mode=edit&about=${encodeURIComponent(p.title.slice(0, 80))}&brief=${encodeURIComponent(dx.action.prompt)}`}><Sparkles size={13} /> {dx.action.label}</Link>
                : <button type="button" className="ov-btn primary" onClick={() => askSocia({ question: dx.action!.prompt, autoSend: true, context: { page: "post", postId: p.id }, contextLabel: `Post: ${p.title.slice(0, 40)}` })}><Sparkles size={13} /> {dx.action.label}</button>)}
            </section>
          ) : (
            <section className="ov-why">
              <h3>Why this worked</h3>
              <div className="ov-why-block"><small>Observed data</small><ul>{w.observed.map((o) => <li key={o}>{o}</li>)}</ul></div>
              <div className="ov-why-block ai"><small>Possible explanation</small><p>{w.interpretation}</p></div>
              <div className="ov-why-block rec"><small>Recommendation</small><p>{w.recommendation}</p></div>
            </section>
          )}
          <div className="ov-detail-actions">
            <button type="button" className={`ov-btn ${dx?.action ? "ghost" : "primary"}`} onClick={() => askSocia({ context: { page: "post", postId: p.id }, contextLabel: `Post: ${p.title.slice(0, 40)}` })}><Sparkles size={13} /> Ask SOCIA about this post</button>
            {p.permalink && !deletedAt && <a href={p.permalink} target="_blank" rel="noreferrer" className="ov-btn ghost"><ExternalLink size={13} /> View original</a>}
            <Link href={`/plan/calendar?compose=1&caption=${encodeURIComponent(p.title)}`} className="ov-btn ghost"><CalendarPlus size={13} /> Create variation</Link>
            <Link href={`/plan?note=${encodeURIComponent(`Build on "${p.title.slice(0, 60)}" (${p.multiplier != null ? `${p.multiplier.toFixed(1)}× my median` : `${p.engagements} engagements`}).`)}`} className="ov-btn ghost"><Sparkles size={13} /> Add idea to Content Plan</Link>
          </div>
          {p.platform === "instagram" && !deletedAt && !/carousel/i.test(p.format) && (
            <ReuseVideo source={{ kind: "instagram", id: p.id }} from="instagram" kind={p.isVideo ? "video" : "image"} />
          )}
          {delUrl && del.data && (
            <div className="ov-detail-actions">
              <DeleteOnPlatform
                key={deletable}
                info={del.data.target}
                canDelete={del.data.canDelete}
                request={{ url: delUrl, method: "DELETE" }}
                onDeleted={del.reload}
              />
            </div>
          )}
        </>
      )}
    </Drawer>
  );
}
