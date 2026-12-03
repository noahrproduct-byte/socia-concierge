"use client";

// Help me make a video, the research result (components/plan/VideoWorkspace.tsx holds the state): the real videos
// found for the idea in one horizontal row, what they suggest, and three ways to make the video, each a timeline read
// left to right whose parts open to what to film, say and edit. Drawings show the kind of shot a part describes
// (lib/shotMove.ts, lib/shotProps.ts), never footage; a reference with no cover from its platform says so.
import { useState } from "react";
import { BookOpen, ChartColumn, Check, ChevronDown, ExternalLink, Eye, Flag, ListOrdered, Loader2, Plus, type LucideIcon } from "lucide-react";
import ShotDiagram from "./ShotDiagram";
import { shotMove } from "@/lib/shotMove";
import { shotProps, statedAmount } from "@/lib/shotProps";
import { refNumbers, REFS_SHOWN, SEGMENT_DETAIL_FIELDS, type LessonArea, type WsDirection, type WsLesson, type WsRef, type WsSegment, type WsSources } from "@/lib/videoWorkspace";
import "./plan-flow.css";
import "./video-research.css";

const PLATFORM = { youtube: "YouTube", instagram: "Instagram" } as const;
const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n));
const secs = (s: number) => `${Math.round(s)}s`;

/** The real stages of a research run as they start, the last one still working. */
export function ResearchProgress({ stages }: { stages: string[] }) {
  return (
    <ol className="vr-progress" aria-live="polite">
      {stages.map((s, i) => {
        const now = i === stages.length - 1;
        return <li key={i} className={now ? "now" : undefined}>{now ? <Loader2 size={13} className="spin" aria-hidden /> : <Check size={13} aria-hidden />} {s}</li>;
      })}
    </ol>
  );
}

/** What was searched and read, and what couldn't be, in one line that opens to the detail. */
export function SourcesLine({ sources }: { sources: WsSources }) {
  const head = [
    sources.youtube.length ? `${sources.youtube.length} YouTube search${sources.youtube.length === 1 ? "" : "es"}` : null,
    sources.instagram.length ? `${sources.instagram.length} Instagram account${sources.instagram.length === 1 ? "" : "s"} read by name` : null,
    sources.followed ? `${sources.followed} Reels SOCIA reads for your brand` : null,
  ].filter(Boolean).join(", ");
  return (
    <details className="vr-sources">
      <summary>{sources.read} videos read{head ? `: ${head}` : ""}. TikTok can&apos;t be searched.</summary>
      <ul>
        {sources.youtube.length > 0 && <li>YouTube Shorts searched for {sources.youtube.map((q) => `“${q}”`).join(", ")}.</li>}
        {sources.instagram.length > 0 && <li>Instagram Reels read from {sources.instagram.join(", ")}.</li>}
        <li>Instagram has no search SOCIA can use, so Reels come from accounts SOCIA reads by name. TikTok offers no search to apps.</li>
        {sources.missed.map((m) => <li key={m}>{m}</li>)}
      </ul>
    </details>
  );
}

function Cover({ r }: { r: WsRef }) {
  const [failed, setFailed] = useState(false);
  const show = r.thumb && !failed;
  return (
    <a className="vr-cover" href={r.url} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${r.creator}'s ${r.format} on ${PLATFORM[r.platform]}`}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={r.thumb!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="vr-nocover">No preview from {PLATFORM[r.platform]}</span>
      )}
      <span className="vr-badge">{PLATFORM[r.platform]} {r.format}</span>
    </a>
  );
}

function RefCard({ r, on, onToggle }: { r: WsRef; on: boolean; onToggle: () => void }) {
  const counts = [r.likes != null ? `${short(r.likes)} likes` : null, r.comments != null ? `${short(r.comments)} comments` : null].filter(Boolean).join(", ");
  return (
    <li className={on ? "on" : undefined}>
      <Cover r={r} />
      <div className="vr-card-body">
        <b className="vr-creator">{r.creator}</b>
        <small className="vr-nums">{r.views == null && r.multiplier == null && counts ? counts : `${refNumbers(r)}${counts ? `. ${counts}` : ""}`}</small>
        <small className="vr-kind">{r.kind === "inspiration" ? `Another field, for: ${r.technique || "one technique"}` : "Same kind of video"}</small>
        <p className="vr-why">{r.why}</p>
        <details className="vr-more">
          <summary>Details <ChevronDown size={12} aria-hidden /></summary>
          {r.effective && <p><b>What seems to work:</b> {r.effective}</p>}
          {r.adapt.length > 0 && <><b>For your video:</b><ul>{r.adapt.map((a) => <li key={a}>{a}</li>)}</ul></>}
          {r.caption && <p className="vr-cap">{r.platform === "youtube" ? "Title" : "Caption"}: “{r.caption.slice(0, 160)}”</p>}
          <p className="vr-known">Read from its {r.platform === "youtube" ? "title" : "caption"} and numbers. SOCIA hasn&apos;t watched it.</p>
        </details>
        <div className="vr-acts">
          <a className="ov-btn ghost small" href={r.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} aria-hidden /> Watch</a>
          <button type="button" className={`ov-btn small ${on ? "primary" : "ghost"}`} aria-pressed={on} onClick={onToggle}>
            {on ? <><Check size={12} aria-hidden /> Using it</> : <><Plus size={12} aria-hidden /> Use as reference</>}
          </button>
        </div>
      </div>
    </li>
  );
}

/** The references in one row that scrolls sideways, the first few shown and the rest behind Show more. */
export function RefRow({ refs, picked, onToggle }: { refs: WsRef[]; picked: string[]; onToggle: (key: string) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? refs : refs.slice(0, REFS_SHOWN);
  return (
    <>
      <ul className="vr-row" aria-label="Videos like your idea">
        {shown.map((r) => <RefCard key={r.key} r={r} on={picked.includes(r.key)} onToggle={() => onToggle(r.key)} />)}
      </ul>
      {refs.length > REFS_SHOWN && (
        <button type="button" className="ov-btn ghost small vr-showmore" aria-expanded={all} onClick={() => setAll((x) => !x)}>
          {all ? "Show fewer" : `Show ${refs.length - REFS_SHOWN} more`}
        </button>
      )}
    </>
  );
}

const AREA: Record<LessonArea, { label: string; icon: LucideIcon }> = {
  hook: { label: "Hook", icon: Eye }, story: { label: "Story", icon: BookOpen }, series: { label: "Series", icon: ListOrdered },
  ending: { label: "Ending", icon: Flag }, results: { label: "What did well", icon: ChartColumn },
};

/** What the references suggest, one short line per part of the video, and how to use it in yours. */
export function Learned({ learned, refs }: { learned: WsLesson[]; refs: WsRef[] }) {
  const known = new Set(refs.map((r) => r.key));
  const shown = learned.filter((l) => l.refKeys.some((k) => known.has(k)));
  if (!shown.length) return null;
  return (
    <section className="vw-sec" aria-labelledby="vr-learned-h">
      <h3 id="vr-learned-h">What we learned from these videos</h3>
      <p className="vw-muted">From their captions, titles and numbers. SOCIA hasn&apos;t watched them.</p>
      <ul className="vr-learned">
        {shown.map((l) => {
          const a = AREA[l.area];
          if (!a) return null;
          const Icon = a.icon;
          return (
            <li key={l.area}>
              <span className="vr-area"><Icon size={14} aria-hidden /> {a.label}</span>
              <p>{l.insight}</p>
              {l.apply && <small>{l.apply}</small>}
              <small className="vr-from">From {l.refKeys.length} video{l.refKeys.length === 1 ? "" : "s"}</small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A segment's frame: a drawing of the kind of shot its words describe, with its on-screen words when it has some. */
function Frame({ g }: { g: WsSegment }) {
  const words = `${g.footage}. ${g.edit}`;
  const move = g.text && !g.footage ? "text" : shotMove(words);
  return (
    <span className="vr-frame">
      <ShotDiagram move={move} props={g.text ? [] : shotProps(g.footage, 2)} amount={g.text ? null : statedAmount(g.footage)} />
      {g.text && <span className="vr-frame-text">{g.text}</span>}
    </span>
  );
}

function Timeline({ d, open, onOpen }: { d: WsDirection; open: number | null; onOpen: (i: number | null) => void }) {
  const seg = open != null ? d.segments[open] : null;
  return (
    <div className="vr-tl-wrap">
      <ol className="vr-tl" aria-label={`${d.title}, left to right`}>
        {d.segments.map((g, i) => (
          <li key={`${g.title}-${i}`} style={{ flexGrow: Math.max(1, g.to - g.from) }}>
            <button type="button" className={`vr-seg${open === i ? " open" : ""}`} aria-expanded={open === i} aria-controls={`vr-seg-${d.id}`} onClick={() => onOpen(open === i ? null : i)}>
              <Frame g={g} />
              <span className="vr-seg-title">{g.title}</span>
              <span className="vr-seg-time">{secs(g.from)} to {secs(g.to)}</span>
              <span className="vr-seg-line">{g.footage}</span>
              {g.edit && <span className="vr-seg-edit">{g.edit}</span>}
            </button>
          </li>
        ))}
      </ol>
      {seg && (
        <div className="vr-detail" id={`vr-seg-${d.id}`} role="region" aria-label={`${seg.title}, details`}>
          <b>{seg.title}, {secs(seg.from)} to {secs(seg.to)}</b>
          {seg.details ? (
            <dl>
              {SEGMENT_DETAIL_FIELDS.filter(([k]) => seg.details![k]).map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{seg.details![k]}</dd></div>)}
            </dl>
          ) : (
            <p className="vw-muted">{[seg.footage, seg.edit].filter(Boolean).map((x) => x.replace(/[.\s]+$/, "")).join(". ")}. The full words and shots come with the production plan.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Three ways to make the video, stacked; each a timeline, one recommended, any one chosen. */
export function Directions({ directions, chosen, onChoose, disabled }: { directions: WsDirection[]; chosen: string | null; onChoose: (id: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState<Record<string, number | null>>({});
  return (
    <section className="vw-sec" aria-labelledby="vr-dirs-h">
      <h3 id="vr-dirs-h">Choose how to make it</h3>
      <p className="vw-muted">Each line is the whole video, left to right. Open a part to see what to film, say and edit. The drawings show the kind of shot, not real footage.</p>
      <div className="vr-dirs" role="radiogroup" aria-labelledby="vr-dirs-h">
        {directions.map((d) => {
          const on = chosen === d.id;
          const total = d.segments.length ? d.segments[d.segments.length - 1].to : d.seconds;
          return (
            <article key={d.id} className={`vr-dir${on ? " on" : ""}`}>
              <label className="vr-dir-head">
                <input type="radio" name="vr-direction" checked={on} disabled={disabled} onChange={() => onChoose(d.id)} />
                <span className="vr-dir-text">
                  <span className="vr-dir-top"><b>{d.title}</b>{d.recommended && <em>SOCIA recommends</em>}<span className="vr-total">About {secs(total)}</span></span>
                  <span>{d.concept}</span>
                  {d.why && <small>{d.why}</small>}
                </span>
              </label>
              <Timeline d={d} open={open[d.id] ?? null} onOpen={(i) => setOpen((x) => ({ ...x, [d.id]: i }))} />
            </article>
          );
        })}
      </div>
    </section>
  );
}
