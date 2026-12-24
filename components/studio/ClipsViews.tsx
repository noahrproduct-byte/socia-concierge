"use client";
/* eslint-disable @next/next/no-img-element -- keyframes are short-lived signed URLs and local blob URLs; next/image cannot optimise them */

// Presentational pieces of Build from Clips: the clip grid, the understanding
// progress, the Content Yield (the videos found in the clips), and the project
// list. No fetching here — ClipsStudio owns the flow and hands these data.
import Link from "next/link";
import "@/app/(app)/studio/studio.css";
import "@/app/(app)/dashboard/dashboard.css";
import { Bar, Reveal, Ring } from "@/components/dashboard/motion";
import { FileVideo, AlertTriangle, Check, Clock, Trash2, ChevronDown, Loader2, FolderOpen, Clapperboard, Pencil, Folder, Archive, ArchiveRestore } from "lucide-react";
import { useState } from "react";
import { organiseProjects } from "@/lib/studioClips/projectLibrary";
import type { Opportunity, StudioClip, UnderstandProgress, YieldResult } from "@/lib/studioClips/types";
import type { StudioOutcome } from "@/lib/studioClips/learn";
import { ResultChip } from "./LearnCard";
import { clipLabel, fmtClock } from "@/lib/studioClips/types";
import { clipScore } from "@/lib/studioClips/rank";
import type { ProjectSummary } from "@/lib/studioClips/server";

export type LocalPhase = "reading" | "registering" | "analyzing" | "uploading" | "done" | "error" | "duplicate";

/** A clip as the page tracks it: server row when there is one, plus what the browser is doing to it. */
export type LocalClip = {
  key: string;
  name: string;
  phase: LocalPhase;
  /** 0..1 inside the current phase */
  progress: number;
  stageNote: string | null;
  error: string | null;
  thumb: string | null;
  clip: StudioClip | null;
  durationSec: number | null;
  reused: boolean;
};

export const fmtMinutes = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")} min` : `${Math.round(s)} sec`);

export function ClipGrid({ clips, onRemove, busy }: { clips: LocalClip[]; onRemove: (c: LocalClip) => void; busy: boolean }) {
  return (
    <ul className="cb-grid">
      {clips.map((c) => {
        const pos = c.clip?.position ?? clips.indexOf(c);
        const facts = c.clip?.facts;
        const flags = [
          facts?.visual?.brightness === "dark" ? "dark" : facts?.visual?.brightness === "bright" ? "bright" : null,
          facts?.audio?.level === "quiet" ? "quiet audio" : facts?.audio?.level === "silent" ? "no sound" : facts?.audio?.hasAudio === false ? "no audio track" : null,
        ].filter(Boolean) as string[];
        const rating = c.clip?.card ? clipScore({ id: c.clip.id, position: pos, durationSec: c.durationSec ?? 0, card: c.clip.card, facts: facts ?? null }) : null;
        return (
          <Reveal as="li" key={c.key} index={Math.min(clips.indexOf(c), 11)} className={`cb-clip ${c.phase}`}>
            <div className="cb-clip-thumb">
              {c.thumb ? <img src={c.thumb} alt="" /> : <span className="cb-clip-ph"><FileVideo size={18} /></span>}
              {c.durationSec != null && <small className="cb-clip-dur">{fmtClock(c.durationSec)}</small>}
              {c.phase !== "done" && c.phase !== "error" && c.phase !== "duplicate" && (
                <span className="cb-clip-progress" aria-hidden><i style={{ width: `${Math.round(c.progress * 100)}%` }} /></span>
              )}
            </div>
            <div className="cb-clip-meta">
              <b>{clipLabel(pos)}</b>
              <small title={c.name}>{c.name}</small>
              {c.phase === "done" ? (
                <>
                  <span className="cb-clip-state ok"><Check size={11} /> {c.reused ? "Analysis reused" : c.clip?.card ? "Understood" : "Ready"}{flags.length ? ` · ${flags.join(", ")}` : ""}</span>
                  {rating && rating.score != null && (
                    <div className="sd-ring-row sd-clip-rating" title={rating.parts.map((p) => `${p.label}: ${p.value == null ? "not measured" : p.note}`).join("; ")}>
                      <Ring share={rating.score / 100} size={40} stroke={5} tone={rating.score >= 80 ? "good" : rating.score >= 60 ? "ok" : "low"} label={`Clip score ${rating.score} of 100, ${rating.label.toLowerCase()}: ${rating.reason}`}><b>{rating.score}</b></Ring>
                      <small className="sd-clip-why"><b>{rating.label}.</b> {rating.reason}</small>
                    </div>
                  )}
                </>
              ) : c.phase === "error" ? (
                <span className="cb-clip-state bad"><AlertTriangle size={11} /> {c.error ?? "Failed"}</span>
              ) : c.phase === "duplicate" ? (
                <span className="cb-clip-state"><Clock size={11} /> Already in this project</span>
              ) : (
                <span className="cb-clip-state"><Loader2 size={11} className="spin" /> {c.stageNote ?? phaseCopy(c.phase)}</span>
              )}
            </div>
            {(c.phase === "done" || c.phase === "error" || c.phase === "duplicate") && (
              <button type="button" className="cb-clip-x" aria-label={`Remove ${clipLabel(pos)}`} disabled={busy} onClick={() => onRemove(c)}><Trash2 size={13} /></button>
            )}
          </Reveal>
        );
      })}
    </ul>
  );
}

function phaseCopy(p: LocalPhase): string {
  switch (p) {
    case "reading": return "Reading the file";
    case "registering": return "Checking your plan";
    case "analyzing": return "Measuring picture and sound";
    case "uploading": return "Uploading";
    default: return "";
  }
}

const STAGES: { id: UnderstandProgress["stage"]; label: string }[] = [
  { id: "transcribing", label: "Transcribing speech" },
  { id: "understanding", label: "Understanding footage" },
  { id: "grouping", label: "Grouping related clips" },
  { id: "building", label: "Building post opportunities" },
];

export function UnderstandCard({ progress, clipCount }: { progress: UnderstandProgress | null; clipCount: number }) {
  const idx = progress ? STAGES.findIndex((s) => s.id === progress.stage) : 0;
  // Transcription runs before cards; a run with nothing to transcribe skips that line.
  const stages = progress?.stage === "transcribing" || (progress?.transcribing ?? 0) > 0 || idx > 0 ? STAGES : STAGES.filter((s) => s.id !== "transcribing");
  return (
    <div className="ov-card st-progress cb-understand" aria-live="polite">
      <b>SOCIA is understanding your footage</b>
      <ul>
        {stages.map((s) => {
          const i = STAGES.findIndex((x) => x.id === s.id);
          const state = !progress ? (i === 1 ? "on" : "") : i < idx ? "done" : i === idx ? "on" : "";
          let detail = "";
          if (progress && s.id === "understanding") detail = ` ${Math.min(progress.done, progress.total)}/${progress.total || clipCount}`;
          if (progress && s.id === "transcribing" && progress.stage === "transcribing") detail = progress.transcribing ? ` · ${progress.transcribing} clip${progress.transcribing === 1 ? "" : "s"} at the transcriber` : "";
          return <li key={s.id} className={state}><i />{s.label}{detail}</li>;
        })}
      </ul>
      {progress && progress.total > 0 && progress.stage === "understanding" && (
        <div className="sd-progress" aria-hidden><Bar share={Math.min(1, progress.done / progress.total)} /></div>
      )}
      <p className="ov-source">
        {progress?.noTranscription ? "No transcription service is configured, so clips are understood from their frames and measured sound only. " : ""}
        Each clip is understood once and remembered; adding clips later only costs the new ones. Usually one to three minutes.
      </p>
    </div>
  );
}

/** The picture for an idea: the frame where it opens, else its first moment, else its first clip's first frame. */
function coverOf(o: Opportunity, byId: Map<string, StudioClip>): string | null {
  const m = o.opener ?? o.moments[0] ?? null;
  const c = m ? byId.get(m.clipId) : byId.get(o.clipIds[0]);
  if (!c) return null;
  const inside = m ? c.frames.filter((f) => f.t >= m.start && f.t <= m.end).sort((a, b) => a.t - b.t)[0] : null;
  return (inside ?? c.frames[0])?.url ?? null;
}

/**
 * The videos SOCIA found in a project's clips (simplified 2026-12-23, Noah: "way too much text, way too many
 * options"): a short headline, then one card per idea with its picture, its name, how much footage it has and one
 * action, Make this video, which has SOCIA's editor cut it and opens it there. SOCIA's own notes on the batch and
 * the ideas that didn't make it sit behind one disclosure.
 */
export function YieldView({ y, clips, builds, onMake, canMake, onAddMore, stale, outcomes }: {
  y: YieldResult;
  clips: StudioClip[];
  builds: number[];
  onMake: (o: Opportunity) => void;
  /** null = plan unknown yet; false = making videos isn't on this plan */
  canMake: boolean | null;
  onAddMore: () => void;
  stale: boolean;
  /** published / scheduled posts made from these ideas (Learn) */
  outcomes?: StudioOutcome[];
}) {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const n = y.opportunities.length;
  return (
    <div className="sd-yield">
      <div className="sd-yield-head">
        <div>
          <h2>{n ? `${n} ${n === 1 ? "video" : "videos"} to make from your clips` : "Not enough footage for a video yet"}</h2>
          <p>{y.clipsAnalyzed} clip{y.clipsAnalyzed === 1 ? "" : "s"}, {fmtMinutes(y.footageSec)} of footage{n ? ". Strongest first." : ". More clips of the same moment would change that."}</p>
        </div>
        <button type="button" className="ov-btn ghost small" onClick={onAddMore}>Add more clips</button>
      </div>
      {stale && <p className="cb-stale"><AlertTriangle size={12} /> Your footage changed since these ideas. Use Add more clips, then Understand again, to refresh them.</p>}

      {n > 0 && (
        <ul className="sd-ideas">
          {y.opportunities.map((o, i) => {
            const cover = coverOf(o, byId);
            const oc = outcomes?.find((x) => x.opportunityIdx === o.idx);
            return (
              <Reveal as="li" key={o.idx} index={Math.min(i, 8)} className="sd-idea">
                <span className="sd-idea-pic">
                  {cover ? <img src={cover} alt="" /> : <span className="sd-idea-blank"><FileVideo size={20} /></span>}
                  <span className={`sd-idea-tag is-${o.strength}`}>{o.strength === "strong" ? "Strong" : "Possible"}</span>
                </span>
                <span className="sd-idea-body">
                  <b>{o.title}</b>
                  <small>{o.evidence.clips} clip{o.evidence.clips === 1 ? "" : "s"}, {o.evidence.usableSec} sec</small>
                  {oc && <ResultChip o={oc} />}
                </span>
                {canMake === false ? (
                  <Link className="ov-btn ghost small sd-idea-act" href="/pricing">Make this video: from Starter</Link>
                ) : (
                  <button type="button" className="ov-btn primary small sd-idea-act" disabled={canMake == null} onClick={() => onMake(o)}>
                    <Clapperboard size={13} /> {builds.includes(o.idx) ? "Open the video" : "Make this video"}
                  </button>
                )}
              </Reveal>
            );
          })}
        </ul>
      )}
      {n > 0 && canMake !== false && <p className="sd-yield-note">SOCIA cuts the video from these clips and opens it in the editor to finish. Each new video counts one AI-made video on your plan.</p>}

      {(y.summary || y.rejected.length > 0) && (
        <details className="sd-yield-more">
          <summary>SOCIA&apos;s notes on this footage <ChevronDown size={14} aria-hidden /></summary>
          {y.summary && <p>{y.summary}</p>}
          {y.rejected.length > 0 && (
            <>
              <h3>Ideas without enough footage</h3>
              <ul>{y.rejected.map((r, i) => <li key={i}><b>{r.title}</b> <span>{r.reason}</span></li>)}</ul>
            </>
          )}
        </details>
      )}
    </div>
  );
}

export function ProjectList({ projects, onOpen, onDelete, onChange, busy }: { projects: ProjectSummary[]; onOpen: (id: string) => void; onDelete: (id: string) => void; onChange: (id: string, patch: { title?: string; archived?: boolean; folder?: string | null }) => void; busy: boolean }) {
  const [query, setQuery] = useState("");
  if (!projects.length) return null;
  const { active, archived } = organiseProjects(projects, query);
  const row = (p: ProjectSummary) => (
    <li key={p.id}>
      <button type="button" disabled={busy} onClick={() => onOpen(p.id)}>
        <span>
          <b>{p.title || `Project from ${new Date(p.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}</b>
          <small>{p.clips} clip{p.clips === 1 ? "" : "s"}{p.posts != null ? ` · ${p.posts} post${p.posts === 1 ? "" : "s"} found` : p.status === "understanding" ? " · understanding…" : ""} · {new Date(p.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small>
        </span>
      </button>
      <button type="button" className="cb-clip-x" aria-label="Rename project" disabled={busy} onClick={() => { const t = window.prompt("Project name", p.title ?? ""); if (t !== null) onChange(p.id, { title: t }); }}><Pencil size={13} /></button>
      <button type="button" className="cb-clip-x" aria-label="Move to a folder" disabled={busy} onClick={() => { const f = window.prompt("Folder name (leave empty for none)", p.folder ?? ""); if (f !== null) onChange(p.id, { folder: f.trim() ? f : null }); }}><Folder size={13} /></button>
      <button type="button" className="cb-clip-x" aria-label={p.archivedAt ? "Restore project" : "Archive project"} disabled={busy} onClick={() => onChange(p.id, { archived: !p.archivedAt })}>{p.archivedAt ? <ArchiveRestore size={13} /> : <Archive size={13} />}</button>
      <button type="button" className="cb-clip-x" aria-label="Delete project" disabled={busy} onClick={() => onDelete(p.id)}><Trash2 size={13} /></button>
    </li>
  );
  return (
    <div className="ov-card cb-projects">
      <div className="ov-card-head"><h2><FolderOpen size={15} /> Your clip projects</h2></div>
      {projects.length > 5 && <input type="search" className="cb-project-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects or folders" aria-label="Search projects or folders" />}
      {active.map((g) => (
        <div key={g.folder ?? "none"}>
          {g.folder && <h3 className="cb-project-folder"><Folder size={12} aria-hidden /> {g.folder}</h3>}
          <ul>{g.items.map(row)}</ul>
        </div>
      ))}
      {!active.length && !archived.length && <p className="cb-project-none">No project matches that search.</p>}
      {archived.length > 0 && (
        <details className="cb-project-archived">
          <summary>Archived ({archived.length})</summary>
          <ul>{archived.map(row)}</ul>
        </details>
      )}
    </div>
  );
}
