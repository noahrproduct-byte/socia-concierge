"use client";

// A filmed post's storyboard as text (Noah, 2026-12-05, from his mockup "a premium digital video director"): the
// shots as a row of cards, the chosen shot's instructions underneath, and the same shots as a timeline or a list.
// Everything comes from the plan as saved (lib/shotDetail.ts); choosing a shot or a view never calls the AI or
// costs anything. "Filmed" is the person's own mark, saved on the plan.
import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, ChevronRight, ExternalLink, Lightbulb, Mic, Move, Music, Scan, Scissors, Type, Video } from "lucide-react";
import type { PlanBeat } from "@/lib/schema";
import type { ReelRef } from "@/lib/trendSignals";
import { cardLabel, clock, shotPlanText, type ShotDetail, type WholeNote } from "@/lib/shotDetail";
import { wholeSentences } from "@/lib/planItems";
import { Button, SegmentedControl } from "@/components/system";
import type { ShotFrame } from "./PostFocus";
import "./shot-plan.css";

type View = "board" | "timeline" | "list";
const VIEWS = [
  { value: "board" as const, label: "Storyboard" },
  { value: "timeline" as const, label: "Timeline" },
  { value: "list" as const, label: "Shot list" },
];

const num = (k: number) => String(k + 1).padStart(2, "0");
const span = (b: PlanBeat) => `${clock(b.from)}–${clock(b.to)}`;

/** The parts of a shot that its words give, in the order a person films them; nothing empty. */
function parts(s: ShotDetail): { key: string; icon: ReactNode; title: string; body: ReactNode }[] {
  const out: { key: string; icon: ReactNode; title: string; body: ReactNode }[] = [];
  out.push({ key: "film", icon: <Video size={16} aria-hidden />, title: "What to film", body: s.film });
  if (s.camera.length || s.move) out.push({ key: "camera", icon: <Move size={16} aria-hidden />, title: s.move ? `Camera: ${s.move.toLowerCase()}` : "Camera", body: s.camera.length ? s.camera.join(" ") : s.move });
  if (s.framing) out.push({ key: "framing", icon: <Scan size={16} aria-hidden />, title: "Framing", body: s.framing });
  if (s.onScreen) out.push({ key: "text", icon: <Type size={16} aria-hidden />, title: "On-screen text", body: <q>{s.onScreen}</q> });
  if (s.words) out.push({ key: "words", icon: <Mic size={16} aria-hidden />, title: "Script", body: <q>{s.words}</q> });
  if (s.editing.length) out.push({ key: "edit", icon: <Scissors size={16} aria-hidden />, title: "Editing", body: s.editing.join(" ") });
  if (s.audio.length) out.push({ key: "audio", icon: <Music size={16} aria-hidden />, title: "Audio", body: s.audio.join(" ") });
  return out;
}

/** Whole-video notes as the plan wrote them: unnumbered ones apply to every shot, numbered ones keep their number. */
function grouped(notes: WholeNote[], every: string, numbered: string): { key: string; lead: string; body: string }[] {
  const by = new Map<string, string[]>();
  for (const n of notes) {
    const which = n.list ? `shots ${n.list.join(" and ")}` : n.last != null ? `shots ${n.shot} to ${n.last}` : `shot ${n.shot}`;
    const lead = n.shot == null ? every : `${numbered} ${which}`;
    by.set(lead, [...(by.get(lead) ?? []), n.text]);
  }
  return [...by].map(([lead, texts]) => ({ key: lead, lead, body: texts.join(" ") }));
}

/**
 * The notes that belong to no single shot: filming direction and editing for the whole video, and the example Reel to
 * film from with what to copy from it. Also shown on its own for a filmed post that has no shots.
 */
export function FilmNotes({ filming, editing, filmLike, filmRef }: { filming: WholeNote[]; editing: WholeNote[]; filmLike?: string; filmRef?: ReelRef | null }) {
  const how = wholeSentences(filmLike ?? "");
  const items: { key: string; lead: string; body: ReactNode }[] = [
    ...grouped(filming, "Every shot", "Filming, written for"),
    ...(filmRef?.url || how ? [{
      key: "like",
      lead: filmRef?.url ? "Film it like the example" : "How to film it",
      body: (
        <>
          {how}
          {filmRef?.url && <>{how ? " " : ""}<a className="s-link" href={filmRef.url} target="_blank" rel="noopener noreferrer" title="Another account's Reel, to film from; its numbers are their result, not a prediction">Watch {filmRef.account?.trim() || "the example"}&apos;s Reel <ExternalLink size={11} aria-hidden /></a></>}
        </>
      ),
    }] : []),
    ...grouped(editing, "Editing", "Editing, written for"),
  ];
  if (!items.length) return null;
  return (
    <ul className="sp-notes">
      {items.map((n) => <li key={n.key}><Lightbulb size={15} aria-hidden /><span><b>{n.lead}:</b> {n.body}</span></li>)}
    </ul>
  );
}

export default function ShotPlan({ beats, direction, editing, filmLike, filmRef, frames, onFilmed, footer }: {
  beats: PlanBeat[];
  direction?: string;
  editing?: string;
  /** What to copy from the example Reel, and the Reel itself. */
  filmLike?: string;
  filmRef?: ReelRef | null;
  /** AI drawings, when the owner paid for them before (components/plan/DrawStoryboard.tsx). */
  frames?: (ShotFrame | null)[];
  /** Saves the person's "filmed" mark for a shot, resolving true once saved; without it the mark isn't offered. */
  onFilmed?: (shot: number, filmed: boolean) => Promise<boolean>;
  footer?: ReactNode;
}) {
  const [view, setView] = useState<View>("board");
  const [sel, setSel] = useState(0);
  const [saving, setSaving] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const text = shotPlanText(beats, { direction, editing });
  const at = Math.min(sel, beats.length - 1);
  const end = beats[beats.length - 1]?.to ?? 0;
  const s = text.shots[at];
  const b = beats[at];
  const frame = frames?.[at];
  const notes = <FilmNotes filming={text.filming} editing={text.editing} filmLike={filmLike} filmRef={filmRef} />;

  // One save at a time, so two quick ticks can't race each other to the server.
  const toggle = async (k: number, on: boolean) => {
    if (!onFilmed || saving != null) return;
    setSaving(k); setFailed(null);
    const ok = await onFilmed(k, on).catch(() => false);
    setSaving(null);
    if (!ok) setFailed(k);
  };
  const filmedMark = (k: number, id?: string) => onFilmed && (
    <label className="sp-filmed" htmlFor={id}>
      <input id={id} type="checkbox" checked={Boolean(beats[k].filmed)} disabled={saving != null} onChange={(e) => void toggle(k, e.target.checked)} />
      <span>{id ? "Mark as filmed" : <span className="sr-only">Shot {k + 1} filmed</span>}</span>
    </label>
  );
  const failNote = failed != null && <p className="sp-fail" role="alert">Shot {failed + 1}&apos;s filmed mark couldn&apos;t be saved. Try again.</p>;

  const detail = s && (
    <div className="sp-detail">
      <ol className="sp-side" aria-label="Shots">
        {beats.map((x, k) => (
          <li key={k}>
            <button type="button" className={k === at ? "on" : undefined} aria-current={k === at ? "true" : undefined} onClick={() => setSel(k)}>
              <span className="sp-n">{num(k)}</span>
              <span className="sp-side-text"><b>{x.label}</b><small>{span(x)}</small></span>
              {x.filmed && <Check size={14} className="sp-done" aria-label="Filmed" />}
            </button>
          </li>
        ))}
      </ol>
      <div className="sp-main">
        <div className="sp-main-head">
          <h4 aria-live="polite">Shot {at + 1}: {b.label}</h4>
          <span className="sp-badge">{span(b)}</span>
          {filmedMark(at, `sp-filmed-${at}`)}
        </div>
        {failNote}
        <div className="sp-grid">
          {parts(s).map((p) => (
            <section key={p.key} className="sp-part">
              {p.icon}
              <div>
                <h5>{p.title}</h5>
                <p>{p.body}</p>
              </div>
            </section>
          ))}
          {frame?.url && (
            <a className="sp-part sp-frame" href={frame.url} target="_blank" rel="noopener noreferrer" title="Open the AI drawing of this shot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={frame.url} alt={`AI drawing of shot ${at + 1}: ${b.show}`} />
              <small>AI drawing of this shot. Your footage will look different.</small>
            </a>
          )}
          {frame?.drawing && !frame.url && <p className="sp-part sp-frame-wait" role="status">Drawing this shot</p>}
        </div>
        <div className="sp-foot">
          {notes}
          <span className="sp-steps">
            <Button size="sm" variant="ghost" disabled={at === 0} onClick={() => setSel(at - 1)}><ArrowLeft size={14} aria-hidden /> Previous</Button>
            <Button size="sm" disabled={at >= beats.length - 1} onClick={() => setSel(at + 1)}>Next shot <ArrowRight size={14} aria-hidden /></Button>
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <section className="sp" aria-labelledby="sp-h">
      <div className="sp-head">
        <h3 id="sp-h">Storyboard</h3>
        <SegmentedControl options={VIEWS} value={view} onChange={setView} label="Show the shots as" role="tablist" panelId={(v) => `sp-${v}`} className="sp-views" />
      </div>

      {view === "board" && (
        <div className="sp-panel" id="sp-board" role="tabpanel" aria-label="Storyboard">
          <ol className="sp-cards" aria-label="Shots in order">
            {beats.map((x, k) => {
              const tag = cardLabel(text.shots[k]);
              return (
                <li key={k}>
                  <button type="button" className={`sp-card${k === at ? " on" : ""}`} aria-current={k === at ? "true" : undefined} onClick={() => setSel(k)}>
                    <span className="sp-card-top">
                      <span className="sp-n">{num(k)}</span>
                      <span className="sp-time">{span(x)}</span>
                      {x.filmed && <Check size={14} className="sp-done" aria-label="Filmed" />}
                    </span>
                    <b className="sp-card-title">{x.label}</b>
                    <span className="sp-card-film">{text.shots[k].film}</span>
                    {tag && <span className="sp-tag"><Camera size={13} aria-hidden /> {tag}</span>}
                  </button>
                  <ChevronRight className={`sp-next${k === beats.length - 1 ? " is-last" : ""}`} size={16} aria-hidden />
                </li>
              );
            })}
          </ol>
          {detail}
        </div>
      )}

      {view === "timeline" && (
        <div className="sp-panel" id="sp-timeline" role="tabpanel" aria-label="Timeline, each shot as long as it lasts">
          {end > 0 && (
            <div className="sp-tl">
              <div className="sp-tl-bar">
                {beats.map((x, k) => (
                  <button key={k} type="button" className={`sp-tl-seg${k === at ? " on" : ""}`} style={{ flexGrow: Math.max(1, x.to - x.from) }} aria-current={k === at ? "true" : undefined} aria-label={`Shot ${k + 1}: ${x.label}, ${span(x)}${x.filmed ? ", filmed" : ""}`} onClick={() => setSel(k)}>
                    <span className="sp-n">{num(k)}</span>
                    <b>{x.label}</b>
                    <small>{x.to - x.from} s{x.filmed ? ", filmed" : ""}</small>
                  </button>
                ))}
              </div>
              <div className="sp-tl-marks" aria-hidden>
                {/* A mark too close to the end mark is left out rather than drawn over it. */}
                {beats.filter((x) => (end - x.from) / end >= 0.1).map((x, k) => <small key={k} style={{ left: `${(x.from / end) * 100}%` }}>{clock(x.from)}</small>)}
                <small className="sp-tl-end">{clock(end)}</small>
              </div>
            </div>
          )}
          {detail}
        </div>
      )}

      {view === "list" && (
        <div className="sp-panel" id="sp-list" role="tabpanel" aria-label="Shot list">
          {failNote}
          <div className="sp-list-wrap">
            <table className="sp-list">
              <caption className="sr-only">Shot list</caption>
              <thead>
                <tr><th scope="col">Shot</th><th scope="col">Time</th><th scope="col">What to film</th><th scope="col">Camera and framing</th><th scope="col">On screen or said</th>{onFilmed && <th scope="col">Filmed</th>}</tr>
              </thead>
              <tbody>
                {beats.map((x, k) => {
                  const d = text.shots[k];
                  const camera = [d.move, d.move && d.framing ? d.framing.charAt(0).toLowerCase() + d.framing.slice(1) : d.framing].filter(Boolean).join(", ");
                  return (
                    <tr key={k} className={x.filmed ? "is-filmed" : undefined}>
                      <th scope="row"><span className="sp-n">{num(k)}</span> {x.label}</th>
                      <td className="sp-num">{span(x)}</td>
                      <td>{d.film}</td>
                      <td>{camera || <span className="sp-none">Not given</span>}</td>
                      <td>
                        {d.onScreen && <span className="sp-said">On screen: <q>{d.onScreen}</q></span>}
                        {d.words && <span className="sp-said">Script: <q>{d.words}</q></span>}
                        {!d.onScreen && !d.words && <span className="sp-none">None</span>}
                      </td>
                      {onFilmed && <td>{filmedMark(k)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {notes}
        </div>
      )}
      {footer}
    </section>
  );
}
