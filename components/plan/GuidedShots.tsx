"use client";

// Guided Creation (Planner, Noah 2026-12-10): a filmed post's storyboard as steps. Each shot takes its footage: the
// clips made for it (takes), one chosen, or the shot skipped. Footage is uploaded and recorded in the Content Studio
// (its existing upload and analysis); this screen only chooses it. Build My Video copies the chosen clips into a new
// studio project (existing copyClipsInto: analysis reused, no new charge) and opens the video editor on it with the
// plan as guidance (the existing handoff). Progress is saved on the plan through the same save as Mark as filmed.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Camera, Check, Clapperboard, Loader2, Plus, SkipForward, Trash2, Video } from "lucide-react";
import type { PlanBeat } from "@/lib/schema";
import { Button } from "@/components/system";
import { addTake, canBuild, chooseTake, chosenClips, nextToFinish, progressOf, removeTake, shotReady, skipShot, type ShotTakes } from "@/lib/guidedCreation";
import { handFiles } from "@/lib/studioClips/handoff";
import { clock, shotPlanText } from "@/lib/shotDetail";

type Clip = { id: string; name: string; status: string; durationSec: number | null };

/** The plan's words as guidance for the editor: its shots in order, what is said, and how to edit each. Pure. */
export function guideOf(beats: PlanBeat[], direction?: string, editing?: string): string {
  const t = shotPlanText(beats, { direction, editing });
  return [
    `SOCIA's production plan for this video, shot by shot (${beats.length} shots):`,
    ...beats.map((b, k) => `- ${clock(b.from)} to ${clock(b.to)}: ${t.shots[k].film}${b.say ? ` Said: "${b.say}".` : ""}${t.shots[k].editing.length ? ` Edit: ${t.shots[k].editing.join(" ")}` : ""}`),
    t.editing.length ? `How to edit it: ${t.editing.map((n) => n.text).join(" ")}` : "",
    t.filming.length ? `Filming: ${t.filming.map((n) => n.text).join(" ")}` : "",
  ].filter(Boolean).join("\n");
}

export default function GuidedShots({ beats, footage, idea, direction, editing, onSave }: {
  beats: PlanBeat[];
  /** the studio project holding this post's footage, when it has one */
  footage?: string;
  /** the person's idea for the video (their own words) */
  idea: string;
  direction?: string;
  editing?: string;
  /** saves the storyboard and/or the footage project; resolves true once saved */
  onSave: (patch: { beats?: PlanBeat[]; footage?: string }) => Promise<boolean>;
}) {
  const router = useRouter();
  const [at, setAt] = useState(0);
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shots = beats.map((b) => ({ takes: (b.takes ?? null) as ShotTakes | null }));
  const { done, total } = progressOf(shots);
  const cur = Math.min(at, beats.length - 1);
  const b = beats[cur];
  const t = shotPlanText(beats, { direction, editing });
  const takes = b?.takes ?? null;

  // The footage's clips, read from the studio (the owner's own project).
  useEffect(() => {
    if (!footage) { setClips([]); return; }
    let live = true;
    fetch(`/api/studio/projects/${footage}`).then(async (r) => {
      const j = await r.json().catch(() => null);
      if (live) setClips(r.ok && Array.isArray(j?.clips) ? (j.clips as Clip[]) : []);
    }).catch(() => { if (live) setClips([]); });
    return () => { live = false; };
  }, [footage]);

  const write = async (next: PlanBeat[], label: string) => {
    setError(null); setBusy(label);
    const ok = await onSave({ beats: next });
    setBusy(null);
    if (!ok) setError("That couldn't be saved. Try again.");
    return ok;
  };
  const setTakes = (k: number, takesNext: ShotTakes | null, label: string) =>
    write(beats.map((x, i) => (i === k ? (takesNext ? { ...x, takes: takesNext } : (({ takes: _t, ...rest }) => rest)(x) as PlanBeat) : x)), label);

  const startFootage = async () => {
    setBusy("footage"); setError(null);
    const r = await fetch("/api/studio/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || typeof j?.id !== "string") { setBusy(null); setError(j?.error ?? "Couldn't open the footage for this video. Try again."); return; }
    await onSave({ footage: j.id });
    setBusy(null);
  };

  const build = async () => {
    const ids = chosenClips(shots);
    setBusy("build"); setError(null);
    const r = await fetch("/api/studio/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fromClips: ids }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || typeof j?.id !== "string") { setBusy(null); setError(j?.error ?? "Couldn't gather the footage for the video. Try again."); return; }
    // The idea goes as the person's own words; the storyboard as SOCIA's guidance (docs/editor/CREATIVE_DECISIONS.md).
    handFiles("edit", [], { ...(idea.trim() ? { prompt: idea.trim(), theirs: true } : {}), guide: guideOf(beats, direction, editing) });
    router.push(`/studio?mode=edit&project=${j.id}`);
  };

  if (!beats.length) return null;
  const ready = canBuild(shots);
  const others = (clips ?? []).filter((c) => !(takes?.clips ?? []).includes(c.id) && c.status !== "failed");
  const nameOf = (id: string) => clips?.find((c) => c.id === id)?.name ?? "A clip";

  return (
    <section className="gc" aria-labelledby="gc-h">
      <div className="gc-head">
        <h3 id="gc-h"><Clapperboard size={16} aria-hidden /> Film it, shot by shot</h3>
        <p className="gc-progress" role="status"><b>{done} of {total}</b> shots ready</p>
        <div className="gc-bar" aria-hidden><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      </div>

      <ol className="gc-steps" aria-label="Shots">
        {beats.map((x, k) => (
          <li key={k}>
            <button type="button" className={`gc-step${k === cur ? " on" : ""}`} aria-current={k === cur ? "step" : undefined} onClick={() => setAt(k)}>
              <span className="sp-n">{String(k + 1).padStart(2, "0")}</span>
              <span className="gc-step-text"><b>{x.label}</b><small>{clock(x.from)}–{clock(x.to)}</small></span>
              {shotReady(x.takes as ShotTakes | null) && <Check size={14} aria-label="Ready" />}
            </button>
          </li>
        ))}
      </ol>

      {b && (
        <article className="gc-card" aria-label={`Shot ${cur + 1}: ${b.label}`}>
          <h4>Shot {cur + 1}: {b.label} <span className="sp-badge">{clock(b.from)}–{clock(b.to)}</span></h4>
          <dl className="gc-facts">
            <div><dt><Video size={14} aria-hidden /> What to film</dt><dd>{t.shots[cur].film}</dd></div>
            {(t.shots[cur].move || t.shots[cur].framing || t.shots[cur].camera.length > 0) && (
              <div><dt><Camera size={14} aria-hidden /> Camera</dt><dd>{[t.shots[cur].move, t.shots[cur].framing].filter(Boolean).join(", ")}{t.shots[cur].camera.length ? ` ${t.shots[cur].camera.join(" ")}` : ""}</dd></div>
            )}
            {b.say && <div><dt>Say</dt><dd>&ldquo;{b.say}&rdquo;</dd></div>}
            {t.shots[cur].onScreen && <div><dt>On screen</dt><dd>&ldquo;{t.shots[cur].onScreen}&rdquo;</dd></div>}
          </dl>

          <div className="gc-takes" aria-label="Takes for this shot">
            {(takes?.clips ?? []).length === 0 && !takes?.skipped && <p className="gc-muted">No footage for this shot yet.</p>}
            {takes?.skipped && <p className="gc-muted">Skipped. You can still add footage for it.</p>}
            <ul>
              {(takes?.clips ?? []).map((id) => (
                <li key={id} className={takes?.chosen === id ? "is-chosen" : undefined}>
                  <span>{nameOf(id)}{takes?.chosen === id ? " (chosen)" : ""}</span>
                  {takes?.chosen !== id && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, chooseTake(takes, id), "choose")}>Use this take</Button>}
                  <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, removeTake(takes, id), "remove")} aria-label={`Remove ${nameOf(id)}`}><Trash2 size={13} aria-hidden /></Button>
                </li>
              ))}
            </ul>
          </div>

          {!footage ? (
            <Button size="sm" onClick={() => void startFootage()} busy={busy === "footage"}><Plus size={14} aria-hidden /> Start adding footage</Button>
          ) : (
            <div className="gc-add">
              {others.length > 0 && (
                <label className="gc-pick">
                  <span>Use a clip you already have for this shot</span>
                  <select value="" disabled={busy != null} onChange={(e) => e.target.value && void setTakes(cur, addTake(takes, e.target.value), "add")}>
                    <option value="">Choose a clip…</option>
                    {others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              )}
              <a className="ov-btn ghost small" href={`/studio?project=${footage}`}><Plus size={13} aria-hidden /> Film or upload a clip for this shot</a>
              {!takes?.skipped && (
                <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, skipShot(takes), "skip")}><SkipForward size={14} aria-hidden /> Skip this shot</Button>
              )}
            </div>
          )}

          <div className="gc-nav">
            <Button size="sm" variant="ghost" disabled={cur === 0} onClick={() => setAt(cur - 1)}><ArrowLeft size={14} aria-hidden /> Previous</Button>
            <Button size="sm" variant="ghost" disabled={cur >= beats.length - 1} onClick={() => setAt(cur + 1)}>Next shot <ArrowRight size={14} aria-hidden /></Button>
            <Button size="sm" onClick={() => setAt(nextToFinish(shots, cur))}>Next clip</Button>
          </div>
        </article>
      )}

      {error && <p className="gc-err" role="alert">{error}</p>}
      <div className="gc-build">
        <Button variant="primary" disabled={!ready || busy != null} busy={busy === "build"} onClick={() => void build()}>
          {busy === "build" ? <Loader2 size={14} className="spin" aria-hidden /> : <Clapperboard size={14} aria-hidden />} Build my video
        </Button>
        <small className="gc-muted">{ready ? "Every shot has its footage or is skipped. The editor starts with your clips and this storyboard." : "Give each shot its footage, or skip it, to build the video."}</small>
      </div>
    </section>
  );
}
