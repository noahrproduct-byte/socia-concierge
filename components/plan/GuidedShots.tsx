"use client";

// Guided Creation (Planner, Noah 2026-12-10; in the creation workspace 2026-12-12): a filmed post's storyboard as
// steps. Each shot takes its footage, recorded or uploaded right here through the same clip upload the Content Studio
// uses (lib/studioClips/clipUpload.ts; no AI call), or picked from the video's footage: its takes, one chosen, or the
// shot skipped. Build My Video copies the chosen clips into a studio project (copyClipsInto: analysis reused, no new
// charge) and opens the video editor with the plan as guidance. Saved on the plan post through its owner's save.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Camera, Check, Clapperboard, Eye, Loader2, Move, Play, SkipForward, Smartphone, Sun, Trash2, Upload, Video, X } from "lucide-react";
import { cheerOf, secondsWords, shotShares, tipsOf, zoneOf } from "@/lib/filmGuide";
import type { PlanBeat } from "@/lib/schema";
import { Button } from "@/components/system";
import { addTake, canBuild, chooseTake, chosenClips, nextToFinish, progressOf, removeTake, shotReady, skipShot, type ShotTakes } from "@/lib/guidedCreation";
import { handFiles } from "@/lib/studioClips/handoff";
import { planFromGuided, type CreativePlan } from "@/lib/studioClips/creativePlan";
import { clipErrCopy, isVideoFile, registerClipFile, uploadClipFile } from "@/lib/studioClips/clipUpload";
import { createClient } from "@/lib/supabase/client";
import "./guided-shots.css";
import PlanNotice from "@/components/PlanNotice";
import { isPlanError, type PlanError } from "@/lib/planErrors";
import { clock, shotPlanText } from "@/lib/shotDetail";
import { clipFeedback, needsWatching, placeIntoBeats, placedNoteOf, planWithTakes, reopenGuesses, type FootageClip } from "@/lib/guidedFootage";
import { actionCredits } from "@/lib/credits/config";
import { watchable } from "@/lib/studioClips/analysisCharge";
import type { ClipCard, ClipFacts } from "@/lib/studioClips/types";

type Clip = { id: string; name: string; status: string; durationSec: number | null; width?: number | null; height?: number | null; facts?: ClipFacts | null; card?: ClipCard | null; transcript?: FootageClip["transcript"]; frames?: { t: number; url: string }[] };

/** The plan's words as guidance for the editor: its shots in order, what is said, and how to edit each. Pure. */
export function guideOf(beats: PlanBeat[], direction?: string, editing?: string, footageOf?: (k: number) => string | null): string {
  const t = shotPlanText(beats, { direction, editing });
  // The editor fits the guide by cutting from its end, so the whole-video notes come first and each shot is kept
  // short, its clip (or skip) leading: with many shots, what is cut is detail, never which clip goes where.
  const short = (v: string, n: number) => (v.length > n ? `${v.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : v);
  return [
    t.editing.length ? `How to edit it: ${t.editing.map((n) => n.text).join(" ")}` : "",
    `SOCIA's production plan for this video, shot by shot (${beats.length} shots):`,
    ...beats.map((b, k) => {
      // Which clip the person filmed for the shot, by its file name, or that they skipped it.
      const f = footageOf?.(k);
      const clip = f === null ? " Skipped: no footage, leave it out." : f ? ` Footage: ${f}.` : "";
      return `- ${clock(b.from)} to ${clock(b.to)}:${clip} ${short(t.shots[k].film, 140)}${b.say ? ` Said: "${short(b.say, 120)}".` : ""}${t.shots[k].editing.length ? ` Edit: ${short(t.shots[k].editing.join(" "), 120)}` : ""}`;
    }),
    t.filming.length ? `Filming: ${t.filming.map((n) => n.text).join(" ")}` : "",
  ].filter(Boolean).join("\n");
}

export default function GuidedShots({ beats, footage, built, idea, title, direction, editing, onSave, onBusyChange, basePlan, planIds, resumeKey, taken, handedTo, onFilmed, filmable, canBuildVideo = true, view = "card", back, meta }: {
  beats: PlanBeat[];
  /** The post's title: names the footage project, so it can be told apart in the Content Studio. */
  title?: string;
  /** the studio project holding this post's footage, when it has one */
  footage?: string;
  /** the video Build My Video made before, and the chosen clips it was made from */
  built?: { project: string; clips: string[] };
  /** the person's idea for the video (their own words) */
  idea: string;
  direction?: string;
  editing?: string;
  /** saves the storyboard and/or the footage project; resolves true once saved */
  onSave: (patch: { beats?: PlanBeat[]; footage?: string; built?: { project: string; clips: string[] } }) => Promise<boolean>;
  /** The person filmed this shot (on their phone, footage still to come): the plan's own per-shot mark (PlanBeat.filmed). Off: no button. */
  onFilmed?: (shot: number, on: boolean) => void;
  /** told while clips upload, so the screen around it can hold off leaving */
  onBusyChange?: (busy: boolean) => void;
  /** the plan around the shots, saved with the video so the editor keeps it after a reload */
  basePlan?: CreativePlan | null;
  /** the weekly plan and post this video is for */
  planIds?: { planId: string | null; postId: string | null };
  /** where to remember the shot the person was on, so Save for later resumes exactly there (this browser) */
  resumeKey?: string;
  /** which shots this person adds footage to; absent = every shot (a member on the owner's plan: only their own) */
  filmable?: (k: number) => boolean;
  /** false when this person may not build the whole video (they were given single shots) */
  canBuildVideo?: boolean;
  /** clips on the shots of other posts that share this footage (a test's versions): never placed here by a match */
  taken?: string[];
  /** who films a shot when it was handed to someone else ("umar"), so the viewer can move on; null when it's theirs */
  handedTo?: (k: number) => string | null;
  /** "card": the storyboard inside a card (the Planner). "page": the filming page, one shot at a time (/dashboard/film). */
  view?: "card" | "page";
  /** The filming page's way back, and the post's meta line ("Instagram · Reel · 20 seconds"). */
  back?: { href: string; label: string };
  meta?: string;
}) {
  const router = useRouter();
  const mayFilm = (k: number) => !filmable || filmable(k);
  // The viewer's own shots when only some are theirs: those stand out in the strip (Noah, 2026-12-24).
  const yours = (k: number) => Boolean(filmable && mayFilm(k) && beats.some((_, j) => !mayFilm(j)));
  // Upload all and Match by content place clips only on this person's own shots: the others count as closed.
  const placeMine = (bs: PlanBeat[], added: FootageClip[]) => {
    if (!filmable) return placeIntoBeats(bs, added);
    const r = placeIntoBeats(bs.map((x, k) => (mayFilm(k) ? x : { ...x, takes: { clips: x.takes?.clips ?? [], chosen: x.takes?.chosen ?? null, skipped: true } })), added);
    return { beats: r.beats.map((x, k) => (mayFilm(k) ? x : bs[k])), placed: r.placed };
  };
  // Footage another version of this post put on its own shots stays there; a clip this post also has (a shot both keep) is still its own.
  const theirs = new Set((taken ?? []).filter((id) => !beats.some((b) => b.takes?.clips.includes(id))));
  const [at, setAtState] = useState(0);
  // The shot the person was on, read after the first render so the server and the browser render the same thing.
  // With nothing kept, someone given only some shots starts on their first one.
  useEffect(() => {
    let k = NaN;
    if (resumeKey) try { const raw = window.localStorage.getItem(`socia.gc.at.${resumeKey}`); if (raw !== null) k = Number(raw); } catch { /* start at the first shot */ }
    if (!Number.isInteger(k) || k < 0) k = filmable ? beats.findIndex((_, j) => filmable(j)) : 0;
    if (k > 0) setAtState(k);
    // Again when the shots given to this person become known (the team read can land after the first render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeKey, Boolean(filmable)]);
  const setAt = (k: number) => {
    setAtState(k); setPlaying(null); setMoved(null);
    if (resumeKey) try { window.localStorage.setItem(`socia.gc.at.${resumeKey}`, String(k)); } catch { /* not kept */ }
  };
  /** The take being played back here: its short-lived link (GET /api/studio/clips/[id], no credits). */
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [loadingPlay, setLoadingPlay] = useState<string | null>(null);
  /** Where Upload all my footage put the clips, said once so the person can check. */
  const [placedNote, setPlacedNote] = useState<string | null>(null);
  /** The shot chosen in each take's Move select, moved only when Move is pressed (arrow keys never move a take). */
  const [moveTo, setMoveTo] = useState<Record<string, string>>({});
  const [moved, setMoved] = useState<string | null>(null);
  /** Shots Upload all filled by name or order in this visit (not by content), still open to a better match. */
  const [guesses, setGuesses] = useState<{ shot: number; clip: string }[]>([]);
  const takesRef = useRef<HTMLElement | null>(null);
  /** The storyboard as it is now, and whether this screen is still open: a long wait never saves an old storyboard. */
  const beatsRef = useRef(beats);
  // Stop after this clip: a clip being read or uploaded finishes (stopping it halfway would leave a clip with no file).
  const stopRef = useRef(false);
  const [stopping, setStopping] = useState(false);
  /** Clips still to start after the one in progress: the Stop button shows only while there are any. */
  const [left, setLeft] = useState(0);
  const [stopNote, setStopNote] = useState<string | null>(null);
  /** Files held over the filming page's drop area. */
  const [dragging, setDragging] = useState(false);
  beatsRef.current = beats;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The clip being added right now: which shot (null: all footage at once), its name, the step and how far. */
  const [up, setUp] = useState<{ shot: number | null; name: string; note: string; progress: number } | null>(null);
  const [reload, setReload] = useState(0);
  /** A plan limit reached while adding clips: shown with its upgrade, as the Content Studio shows it. */
  const [planErr, setPlanErr] = useState<PlanError | null>(null);
  /** Recording straight from the camera is offered where it works: phones and tablets. */
  const [canRecord, setCanRecord] = useState(false);
  useEffect(() => { onBusyChange?.(busy === "upload"); }, [busy, onBusyChange]);
  useEffect(() => { try { setCanRecord(window.matchMedia("(pointer: coarse)").matches); } catch { /* not offered */ } }, []);
  const supabase = useMemo(() => createClient(), []);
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
  }, [footage, reload]);

  const write = async (next: PlanBeat[], label: string) => {
    setError(null); setBusy(label); if (label !== "move") setMoved(null);
    const ok = await onSave({ beats: next });
    setBusy(null);
    if (!ok) setError("That couldn't be saved. Try again.");
    return ok;
  };
  /** Move a take to another shot, in one save: it leaves this shot and becomes that shot's chosen take. */
  const moveTake = async (id: string, to: number) => {
    if (!Number.isInteger(to) || to === cur || !beats[to]) return;
    const name = nameOf(id);
    const ok = await write(beats.map((x, i) => {
      if (i === cur) { const t = removeTake(x.takes ?? null, id); return t ? { ...x, takes: t } : (({ takes: _t, ...rest }) => rest)(x) as PlanBeat; }
      return i === to ? { ...x, takes: addTake(x.takes ?? null, id) } : x;
    }), "move");
    setMoveTo((m) => { const { [id]: _drop, ...rest } = m; return rest; });
    if (ok) {
      setMoved(`Moved ${name} to shot ${to + 1}.`);
      // The take's row is gone from this shot: focus goes to the takes list, where the status line says where it went.
      // The takes list goes away when its last take moves; the shot's own heading takes focus then.
      requestAnimationFrame(() => (takesRef.current ?? document.getElementById("s-film-shot"))?.focus());
    }
  };
  const setTakes = (k: number, takesNext: ShotTakes | null, label: string) =>
    write(beats.map((x, i) => (i === k ? (takesNext ? { ...x, takes: takesNext } : (({ takes: _t, ...rest }) => rest)(x) as PlanBeat) : x)), label);

  /** The studio project holding this video's footage: made with the first clip, then kept on the post. */
  const ensureFootage = async (): Promise<string | null> => {
    if (footage) return footage;
    const name = title?.trim() ? `Footage: ${title.trim()}`.slice(0, 120) : undefined;
    const r = await fetch("/api/studio/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(name ? { title: name } : {}) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || typeof j?.id !== "string") { setError(j?.error ?? "Couldn't open the footage for this video. Try again."); return null; }
    return j.id as string;
  };

  /**
   * Record or upload clips here (lib/studioClips/clipUpload.ts, the same way the Content Studio adds them; no AI call).
   * For a shot, each clip becomes a take and the newest is chosen; with no shot, the clips join the footage to be
   * chosen per shot. Everything is saved once, at the end, so nothing saved earlier is overwritten.
   */
  const addFiles = async (list: FileList | null, shot: number | null) => {
    const files = Array.from(list ?? []).filter(isVideoFile);
    if (!files.length || busy) return;
    setBusy("upload"); setError(null); setPlanErr(null);
    stopRef.current = false; setStopping(false); setStopNote(null);
    const project = await ensureFootage();
    if (!project) { setBusy(null); return; }
    let next = beats;
    const problems: string[] = [];
    const added: FootageClip[] = [];
    let stoppedAt = -1;
    let uploaded = 0;
    for (const [n, f] of files.entries()) {
      if (stopRef.current) { stoppedAt = n; break; }
      setLeft(files.length - n - 1);
      const step = (p: { stageNote?: string | null; progress?: number }) => setUp((u) => ({ shot, name: f.name, note: p.stageNote ?? u?.note ?? "Reading the clip", progress: p.progress ?? u?.progress ?? 0 }));
      try {
        const r = await registerClipFile(f, project, step);
        if (!r.ok) {
          if ("duplicate" in r) { problems.push(`${f.name} is already in this video's footage: choose it below.`); continue; }
          setPlanErr(r.planError);
          break;
        }
        const clip = await uploadClipFile(supabase, r.reg, step);
        uploaded++;
        if (shot != null) next = next.map((x, i) => (i === shot ? { ...x, takes: addTake(x.takes ?? null, clip.id) } : x));
        else added.push({ id: clip.id, name: clip.name, durationSec: clip.durationSec, width: clip.width, height: clip.height, facts: clip.facts, card: clip.card, transcript: clip.transcript });
      } catch (e) {
        problems.push(`${f.name}: ${clipErrCopy(e)}`);
      }
    }
    setUp(null);
    // Counted from the clips that uploaded, not how far the list got (a duplicate or a failed clip isn't added).
    if (stoppedAt > 0) setStopNote(`Stopped. ${uploaded === 1 ? "1 clip added" : `${uploaded} clips added`}, ${files.length - stoppedAt === 1 ? "1 not started" : `${files.length - stoppedAt} not started`}.`);
    setStopping(false); setLeft(0);
    // Upload all: each new clip goes to a shot still waiting for footage, by what SOCIA already knows it shows or says,
    // else its name, else the order filmed (lib/guidedFootage.ts; no AI). Shots with a chosen take or skipped are never
    // touched. The person checks and can move any.
    setPlacedNote(null);
    if (shot == null && added.length) {
      const r = placeMine(next, added);
      next = r.beats;
      setPlacedNote(placedNoteOf(r.placed, added.length));
      // Placed by name or order: Match by what's in them may place these again, while the person hasn't changed them.
      setGuesses(r.placed.filter((p) => p.by !== "content").map((p) => ({ shot: p.shot, clip: p.clip })));
    }
    const patch = { ...(footage ? {} : { footage: project }), ...(next !== beats ? { beats: next } : {}) };
    if (Object.keys(patch).length && !(await onSave(patch))) problems.push(shot == null ? "Your clips are uploaded, but they couldn't be saved with this video. Try again." : "Your clips are uploaded, but this shot couldn't be saved. Try again.");
    if (problems.length) setError(problems.join(" "));
    setBusy(null);
    setReload((n) => n + 1);
  };

  /**
   * Match by what's in them: SOCIA watches the clips it hasn't understood yet (the footage analysis, price shown first,
   * only on this click; /understand counts each run and reuses every card it already has, so a run is asked for only while a clip is unwatched), then places them by what they
   * show or say. Shots the person chose or skipped are never touched; Upload all's own guesses are placed again only
   * while the person hasn't changed them. Nothing moves if the watching fails.
   */
  const matchByContent = async () => {
    if (!footage || busy) return;
    setBusy("match"); setError(null); setPlanErr(null); setPlacedNote(null);
    try {
      const ids = new Set(matchable.map((c) => c.id));
      if (needsWatching(clips ?? [])) {
        const r = await fetch(`/api/studio/projects/${footage}/understand`, { method: "POST" }).catch(() => null);
        const j = r ? await r.json().catch(() => null) : null;
        if (!r || (!r.ok && r.status !== 409)) { if (j && isPlanError(j)) setPlanErr(j); else setError(j?.error ?? "SOCIA couldn't watch the clips just now. Nothing was moved."); return; }
        // Wait for the watching (it runs on the server): stop if this screen closes, if the run stops reporting, or after
        // about five minutes.
        for (let i = 0; ; i++) {
          await new Promise((res) => setTimeout(res, 3000));
          if (!mounted.current) return;
          const p = await fetch(`/api/studio/projects/${footage}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
          if (p?.status === "failed") { setError(p.error ?? "SOCIA couldn't watch the clips. Nothing was moved."); return; }
          if (p && p.status !== "understanding") break;
          const quiet = p?.progress?.updatedAt ? Date.now() - Date.parse(p.progress.updatedAt) > 90_000 : false;
          if (i >= 100 || quiet) { setError("Watching the clips is taking longer than usual. Nothing was moved. Try again in a few minutes."); return; }
        }
      }
      if (!mounted.current) return;
      const p = await fetch(`/api/studio/projects/${footage}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      const fresh: Clip[] | null = Array.isArray(p?.clips) ? p.clips : null;
      // No clips read back: stop, nothing changes (the guesses stay on their shots).
      if (!fresh?.length) { setError("SOCIA couldn't read the clips back just now. Nothing was moved. Try again."); return; }
      setClips(fresh);
      const now = beatsRef.current;
      const open = reopenGuesses(now, guesses);
      const onNow = new Set(now.flatMap((x) => x.takes?.clips ?? []));
      const toPlace = fresh.filter((c) => ids.has(c.id) && !theirs.has(c.id) && (!onNow.has(c.id) || open.freed.includes(c.id)))
        .map((c) => ({ id: c.id, name: c.name, durationSec: c.durationSec, width: c.width, height: c.height, facts: c.facts, card: c.card, transcript: c.transcript }));
      if (!toPlace.length) { setPlacedNote("Nothing left to place: every clip is on a shot or already chosen."); return; }
      const r = placeMine(open.beats, toPlace);
      if (await write(r.beats, "match")) { setGuesses([]); setPlacedNote(placedNoteOf(r.placed, toPlace.length)); }
    } finally {
      if (mounted.current) setBusy((b) => (b === "match" ? null : b));
    }
  };

  const build = async () => {
    const ids = chosenClips(shots);
    setBusy("build"); setError(null);
    // Building again with the same chosen clips opens the video made before (if it is still there), never a second copy.
    let id: string | null = null;
    if (built && built.clips.join() === ids.join()) {
      const had = await fetch(`/api/studio/projects/${built.project}`).catch(() => null);
      if (had?.ok) id = built.project;
    }
    if (!id) {
      const r = await fetch("/api/studio/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fromClips: ids }) }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (!r?.ok || typeof j?.id !== "string") { setBusy(null); setError(j?.error ?? "Couldn't gather the footage for the video. Try again."); return; }
      id = j.id as string;
      if (!(await onSave({ built: { project: id, clips: ids } }))) { setBusy(null); setError("Your clips are gathered, but this post couldn't remember them. Try again."); return; }
    }
    // The plan, with each shot's clip, is kept on the video (studio_projects.creative_plan) so the editor still has it
    // after a reload. The idea goes only as the person's own words; the plan is SOCIA's guidance (docs/editor/CREATIVE_DECISIONS.md).
    const footageOf = (k: number) => { const t = shots[k]?.takes; return t?.chosen ? nameOf(t.chosen) : t?.skipped ? null : ""; };
    const guide = guideOf(beats, direction, editing, footageOf);
    const stored = planWithTakes(basePlan, beats, { direction, editing, ids: planIds });
    if (stored) await fetch(`/api/studio/projects/${id}/creative-plan`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ creativePlan: stored }) }).catch(() => null);
    // The storyboard also goes as data (creativePlan.ts): each beat with the take chosen for it, held to by the editor.
    const creativePlan = planFromGuided(beats, { direction, editing });
    handFiles("edit", [], { ...(idea.trim() ? { prompt: idea.trim(), theirs: true } : {}), guide, ...(creativePlan ? { creativePlan } : {}) });
    router.push(`/studio?mode=edit&project=${id}`);
  };

  if (!beats.length) return null;
  const onShots = new Set(beats.flatMap((x) => x.takes?.clips ?? []));
  const waiting = beats.some((x) => !x.takes?.chosen && !x.takes?.skipped);
  /** Clips Match by what's in them would place: footage on no shot yet (when a shot is waiting), and this visit's guesses. */
  const matchable = (clips ?? []).filter((c) => watchable(c) && !theirs.has(c.id) && ((waiting && !onShots.has(c.id)) || guesses.some((g) => g.clip === c.id)));
  /** Clips in this video's footage SOCIA hasn't watched yet: what one analysis run would look at. */
  const unwatched = (clips ?? []).filter((c) => watchable(c) && !c.card).length;
  const ready = canBuild(shots);
  const others = (clips ?? []).filter((c) => !(takes?.clips ?? []).includes(c.id) && c.status !== "failed");
  const nameOf = (id: string) => clips?.find((c) => c.id === id)?.name ?? "A clip";
  const clipOf = (id: string) => clips?.find((c) => c.id === id) ?? null;
  const play = async (id: string) => {
    if (playing?.id === id) { setPlaying(null); return; }
    if (loadingPlay) return;
    setLoadingPlay(id);
    const r = await fetch(`/api/studio/clips/${id}`).catch(() => null);
    setLoadingPlay(null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || typeof j?.url !== "string") { setError(j?.error ?? "That clip can't be played just now."); return; }
    setPlaying({ id, url: j.url });
  };
  const thumbOf = (id: string | null | undefined) => (id ? clips?.find((c) => c.id === id)?.frames?.[0]?.url ?? null : null);
  const uploading = (shot: number | null) => up && up.shot === shot && (
    <p className="gc-up"><Loader2 size={13} className="spin" aria-hidden /> <span role="status">{up.name}: {up.note}</span> <span aria-hidden>{Math.round(up.progress * 100)}%</span>{left > 0 && <>{" "}<Button size="sm" variant="ghost" aria-disabled={stopping} onClick={() => { stopRef.current = true; setStopping(true); }}>{stopping ? "Stopping after this clip" : "Stop after this clip"}</Button></>}</p>
  );

  if (view === "page") {
    const shares = shotShares(beats);
    const tips = b ? tipsOf(b) : { phone: null, light: null, move: null };
    const len = b ? secondsWords(b) : null;
    const nextShot = cur < beats.length - 1 ? beats[cur + 1] : null;
    // Clips the "Use a clip I already have" list offers: none already on another shot, so one clip never ends up chosen
    // on two shots (Move to shot moves a clip between shots).
    const spare = others.filter((c) => !beats.some((x, k) => k !== cur && x.takes?.clips.includes(c.id)));
    /** Another shot: bring the shot line into view and put focus on the new shot's heading. */
    const goTo = (k: number) => {
      setAt(k);
      requestAnimationFrame(() => {
        document.querySelector(".s-film-line")?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        document.getElementById("s-film-shot")?.focus({ preventScroll: true });
      });
    };
    const pct = total ? done / total : 0;
    const tipRows = [
      { key: "phone", Icon: Smartphone, label: "Phone", text: tips.phone },
      { key: "light", Icon: Sun, label: "Light", text: tips.light },
      { key: "move", Icon: Move, label: "Move", text: tips.move },
    ].filter((x) => x.text);
    const filePick = (shot: number | null, primary: boolean, label: string, multiple = true) => (
      <label className={`s-btn ${primary ? "s-btn--primary" : "s-btn--secondary"} s-film-file${busy ? " is-off" : ""}`}>
        <Upload aria-hidden /> {label}
        <input className="sr-only" type="file" accept="video/*" multiple={multiple} disabled={busy != null} onChange={(e) => { void addFiles(e.target.files, shot); e.target.value = ""; }} />
      </label>
    );
    return (
      <div className="s-film">
        <header className="s-film-head">
          {back && <Link href={back.href} className="s-film-back"><ArrowLeft aria-hidden /> {back.label}</Link>}
          <div className="s-film-title">
            <h1>{title}</h1>
            {meta && <p>{meta}</p>}
          </div>
          <div className="s-film-ring" role="img" aria-label={`${done} of ${total} shots ready`}>
            <svg viewBox="0 0 36 36" aria-hidden><circle className="is-track" cx="18" cy="18" r="15.5" />{pct > 0 && <circle className="is-done" cx="18" cy="18" r="15.5" style={{ strokeDasharray: `${pct * 97.4} 97.4` }} />}</svg>
            <span aria-hidden><b>{done}/{total}</b> shots ready</span>
          </div>
          {canBuildVideo && <div className="s-film-build">
            <Button variant={ready ? "primary" : "secondary"} aria-disabled={!ready || busy != null} busy={busy === "build"} onClick={() => { if (ready && !busy) void build(); }} aria-describedby="s-film-build-why">
              <Clapperboard aria-hidden /> Build my video
            </Button>
            <small id="s-film-build-why">{ready ? "Every shot has footage or is skipped." : done === total && total > 0 ? "Add footage to at least one shot to build it." : "Give each shot footage, or skip it, to unlock this."}</small>
          </div>}
        </header>

        <ol className="s-film-line" aria-label="Shots">
          {beats.map((x, k) => (
            <li key={k} style={{ flexGrow: shares[k] }}>
              <button type="button" className={`s-film-block${k === cur ? " is-on" : ""}${shotReady(x.takes as ShotTakes | null) ? " is-ready" : ""}`} aria-current={k === cur ? "step" : undefined} onClick={() => setAt(k)}>
                <span className="s-film-block-n">{k + 1}{shotReady(x.takes as ShotTakes | null) && <><Check aria-hidden /><span className="sr-only">{x.takes?.skipped && !x.takes?.chosen ? " (skipped)" : " (ready)"}</span></>}</span>
                <b>{x.label}</b>
                <small>{clock(x.from)} to {clock(x.to)}</small>
              </button>
            </li>
          ))}
        </ol>

        {b && (
          <div className="s-film-body">
            <figure className={`s-film-phone is-${zoneOf(b)}`} aria-label={`Framing guide for shot ${cur + 1}`}>
              <span className="s-film-subject" aria-hidden />
              {b.say && <figcaption>{b.say}</figcaption>}
            </figure>

            <section className="s-film-side" aria-labelledby="s-film-shot">
              <p className="s-film-kicker" id="s-film-shot" tabIndex={-1}>Shot {cur + 1} of {beats.length}{len ? ` · ${len}` : ""}</p>
              <h2>{cheerOf(cur, beats.length)}</h2>
              <p className="s-film-what"><Video aria-hidden /> <span><b>Film:</b> {t.shots[cur].film}</span></p>

              {b.say ? (
                <div className="s-film-say">
                  <span className="s-film-label">Say this</span>
                  <p>{b.say}</p>
                </div>
              ) : t.shots[cur].onScreen ? (
                <div className="s-film-say">
                  <span className="s-film-label">On screen</span>
                  <p>{t.shots[cur].onScreen}</p>
                </div>
              ) : null}

              {tipRows.length > 0 && (
                <ul className="s-film-tips" aria-label="How to film it">
                  {tipRows.map(({ key, Icon, label, text }) => (
                    <li key={key}><Icon aria-hidden /><span><b>{label}</b> {text}</span></li>
                  ))}
                </ul>
              )}

              {!mayFilm(cur) ? (
                <p className="s-film-muted">This shot isn&apos;t given to you. You add footage only to the shots given to you.</p>
              ) : (
              <div
                className={`s-film-drop${dragging ? " is-over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); if (!dragging) setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files, cur); }}
              >
                <p><b>Drop your takes here</b><small>{takes?.skipped ? "Skipped. You can still add footage for it." : (takes?.clips ?? []).length ? `${(takes?.clips ?? []).length === 1 ? "1 take" : `${(takes?.clips ?? []).length} takes`} so far.` : "Or choose them from your phone or computer."}</small></p>
                <div className="s-film-drop-actions">
                  {canRecord && (
                    <label className={`s-btn s-btn--secondary s-film-file${busy ? " is-off" : ""}`}>
                      <Camera aria-hidden /> Record this shot
                      <input className="sr-only" type="file" accept="video/*" capture="environment" disabled={busy != null} onChange={(e) => { void addFiles(e.target.files, cur); e.target.value = ""; }} />
                    </label>
                  )}
                  {filePick(cur, !ready, "Upload takes")}
                  {!takes?.skipped && <Button variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, skipShot(takes), "skip")}><SkipForward aria-hidden /> Skip this shot</Button>}
                </div>
                {uploading(cur)}
              </div>
              )}

              <p className="s-film-muted" role="status">{moved ?? ""}</p>
              {(takes?.clips ?? []).length > 0 && (
                <ul className="s-film-takes" aria-label="Takes for this shot" tabIndex={-1} ref={(el) => { takesRef.current = el; }}>
                  {(takes?.clips ?? []).map((id) => (
                    <li key={id} className={takes?.chosen === id ? "is-chosen" : undefined}>
                      {thumbOf(id) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbOf(id)!} alt={`First frame of ${nameOf(id)}`} />
                      ) : <span className="s-film-thumb" aria-hidden />}
                      <span className="s-film-take-name">{nameOf(id)}{takes?.chosen === id ? " (chosen)" : ""}</span>
                      <Button size="sm" variant="ghost" busy={loadingPlay === id} disabled={loadingPlay != null && loadingPlay !== id} onClick={() => void play(id)} aria-pressed={playing?.id === id} aria-label={playing?.id === id ? `Stop ${nameOf(id)}` : `Play ${nameOf(id)}`}>{playing?.id === id ? <X aria-hidden /> : <Play aria-hidden />}</Button>
                      {mayFilm(cur) && takes?.chosen !== id && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, chooseTake(takes, id), "choose")}>Use this take</Button>}
                      {mayFilm(cur) && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, removeTake(takes, id), "remove")} aria-label={`Remove ${nameOf(id)}`}><Trash2 aria-hidden /></Button>}
                      {mayFilm(cur) && beats.some((_, k) => k !== cur && mayFilm(k)) && (
                        <span className="s-film-move">
                          <label>
                            <span className="sr-only">Shot to move {nameOf(id)} to</span>
                            <select value={moveTo[id] ?? ""} disabled={busy != null} onChange={(e) => setMoveTo((m) => ({ ...m, [id]: e.target.value }))}>
                              <option value="">Move to shot…</option>
                              {beats.map((x, k) => (k === cur || !mayFilm(k) ? null : <option key={k} value={k}>Shot {k + 1}: {x.label}</option>))}
                            </select>
                          </label>
                          <Button size="sm" variant="ghost" disabled={busy != null || !moveTo[id]} onClick={() => void moveTake(id, Number(moveTo[id]))}>Move</Button>
                        </span>
                      )}
                      {playing?.id === id && <video className="s-film-play" src={playing.url} controls playsInline autoPlay preload="metadata" />}
                      {(() => {
                        const c = clipOf(id);
                        const lines = c && b ? clipFeedback(c, { from: b.from, to: b.to, show: b.show, say: b.say, label: b.label }) : [];
                        return lines.length ? (
                          <ul className="s-film-feedback" aria-label={`About ${nameOf(id)} for this shot`}>
                            {lines.map((l) => <li key={l.text} className={l.tone === "note" ? "is-note" : undefined}>{l.text}</li>)}
                          </ul>
                        ) : null;
                      })()}
                    </li>
                  ))}
                </ul>
              )}
              {mayFilm(cur) && spare.length > 0 && (
                <label className="s-film-pick">
                  <span className="sr-only">Use a clip you already have for this shot</span>
                  <select value="" disabled={busy != null} onChange={(e) => e.target.value && void setTakes(cur, addTake(takes, e.target.value), "add")}>
                    <option value="">Use a clip I already have…</option>
                    {spare.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              )}

              {planErr && <PlanNotice error={planErr} compact />}
              {error && <p className="s-film-err" role="alert">{error}</p>}

              <div className="s-film-next">
                {nextShot ? <p>Up next: <b>{nextShot.label}</b>{secondsWords(nextShot) ? `, ${secondsWords(nextShot)}` : ""}</p>
                  : <p>{ready ? (canBuildVideo ? "Every shot is ready. Build your video at the top." : "Every shot is ready. Your team builds the video from here.") : "That's the last shot. Shots still waiting are the ones without a tick."}</p>}
                <div className="s-film-next-actions">
                  {cur > 0 && <Button variant="ghost" onClick={() => goTo(cur - 1)}><ArrowLeft aria-hidden /> Previous</Button>}
                  {nextShot && <Button variant="secondary" onClick={() => goTo(cur + 1)}>Next shot <ArrowRight aria-hidden /></Button>}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Only for someone who may film a shot here: a Member's clips land on their own shots only (placeMine). */}
        {beats.some((_, k) => mayFilm(k)) && <section className="s-film-all" id="all" aria-labelledby="s-film-all-h">
          <h2 id="s-film-all-h">All your footage at once</h2>
          <p>Upload every clip together and SOCIA puts each on the shot it fits, by its name or the order you filmed. Check each shot after.</p>
          <div className="s-film-drop-actions">
            {filePick(null, false, "Upload all my footage")}
            {matchable.length > 0 && (
              <Button variant="ghost" disabled={busy != null} busy={busy === "match"} onClick={() => void matchByContent()}>
                <Eye aria-hidden /> Match by what&apos;s in them
              </Button>
            )}
          </div>
          {matchable.length > 0 && (
            <small className="s-film-muted">
              {needsWatching(clips ?? [])
                ? `SOCIA first watches the ${unwatched === 1 ? "clip" : `${unwatched} clips`} it hasn't seen: the footage analysis, ${actionCredits("content_build")} credits. Clips it has already watched are never watched again.`
                : "SOCIA has already watched these clips. Free."}
            </small>
          )}
          {uploading(null)}
          <p className="s-film-muted" role="status">{[stopNote, placedNote].filter(Boolean).join(" ")}</p>
        </section>}
      </div>
    );
  }

  return (
    <section className="gc" aria-labelledby="gc-h">
      <div className="gc-head">
        <h3 id="gc-h"><Clapperboard size={16} aria-hidden /> Film it, shot by shot</h3>
        <p className="gc-progress" role="status"><b>{done} of {total}</b> shots ready</p>
        <div className="gc-bar" aria-hidden><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        <label className={`ov-btn ghost small gc-file${busy ? " is-off" : ""}`}>
          <Upload size={13} aria-hidden /> Upload all my footage
          <input className="sr-only" type="file" accept="video/*" multiple disabled={busy != null} onChange={(e) => { void addFiles(e.target.files, null); e.target.value = ""; }} />
        </label>
        {uploading(null)}
        <p className="gc-placed" role="status">{[stopNote, placedNote].filter(Boolean).join(" ")}</p>
        {matchable.length > 0 && (
          <div className="gc-match">
            <Button size="sm" variant="ghost" disabled={busy != null} busy={busy === "match"} onClick={() => void matchByContent()}>
              <Eye size={13} aria-hidden /> Match by what&apos;s in them
            </Button>
            <small className="gc-muted">
              {needsWatching(clips ?? [])
                ? `SOCIA first watches the ${unwatched === 1 ? "clip" : `${unwatched} clips`} in this video's footage it hasn't seen: the footage analysis, ${actionCredits("content_build")} credits. Clips it has already watched are never watched again.`
                : "SOCIA has already watched these clips. Free."}
            </small>
          </div>
        )}
      </div>

      <ol className="gc-steps" aria-label="Shots">
        {beats.map((x, k) => (
          <li key={k}>
            <button type="button" className={`gc-step${k === cur ? " on" : ""}${handedTo?.(k) || !mayFilm(k) ? " is-handed" : yours(k) ? " is-yours" : ""}`} aria-current={k === cur ? "step" : undefined} onClick={() => setAt(k)}>
              {thumbOf(x.takes?.chosen)
                // eslint-disable-next-line @next/next/no-img-element
                ? <img className="gc-thumb" src={thumbOf(x.takes?.chosen)!} alt="" />
                : <span className="sp-n">{String(k + 1).padStart(2, "0")}</span>}
              <span className="gc-step-text"><b>{x.label}</b>{yours(k) && <span className="sr-only"> (given to you)</span>}<small>{handedTo?.(k) ? `${handedTo(k)} films it` : !mayFilm(k) ? "Not given to you" : `${clock(x.from)}–${clock(x.to)}`}</small></span>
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
              <div><dt><Camera size={14} aria-hidden /> How to film</dt><dd>{t.shots[cur].camera.length ? t.shots[cur].camera.join(" ") : [t.shots[cur].move, t.shots[cur].framing].filter(Boolean).join(", ")}</dd></div>
            )}
            {b.say && <div><dt>Say</dt><dd>&ldquo;{b.say}&rdquo;</dd></div>}
            {t.shots[cur].onScreen && <div><dt>On screen</dt><dd>&ldquo;{t.shots[cur].onScreen}&rdquo;</dd></div>}
          </dl>

          <div className="gc-takes" role="group" aria-label="Takes for this shot" tabIndex={-1} ref={(el) => { takesRef.current = el; }}>
            {/* Always in the page, so the message is announced when it is filled in. */}
            <p className="gc-placed" role="status">{moved ?? ""}</p>
            {handedTo?.(cur) && (
              <p className="gc-handed">
                <span>Handed to {handedTo(cur)}. They film this shot.</span>
                {cur < beats.length - 1 && <Button size="sm" variant="secondary" onClick={() => setAt(cur + 1)}>Next shot <ArrowRight size={14} aria-hidden /></Button>}
              </p>
            )}
            {(takes?.clips ?? []).length === 0 && !takes?.skipped && <p className="gc-muted">No footage for this shot yet.</p>}
            {takes?.skipped && <p className="gc-muted">Skipped. You can still add footage for it.</p>}
            <ul>
              {(takes?.clips ?? []).map((id) => (
                <li key={id} className={takes?.chosen === id ? "is-chosen" : undefined}>
                  {thumbOf(id) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="gc-thumb" src={thumbOf(id)!} alt={`First frame of ${nameOf(id)}`} />
                  ) : <span className="gc-thumb is-empty" aria-hidden />}
                  <span className="gc-take-name">{nameOf(id)}{takes?.chosen === id ? " (chosen)" : ""}</span>
                  <Button size="sm" variant="ghost" busy={loadingPlay === id} disabled={loadingPlay != null && loadingPlay !== id} onClick={() => void play(id)} aria-pressed={playing?.id === id} aria-label={playing?.id === id ? `Stop ${nameOf(id)}` : `Play ${nameOf(id)}`}>{playing?.id === id ? <X size={13} aria-hidden /> : <Play size={13} aria-hidden />}</Button>
                  {mayFilm(cur) && takes?.chosen !== id && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, chooseTake(takes, id), "choose")}>Use this take</Button>}
                  {mayFilm(cur) && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, removeTake(takes, id), "remove")} aria-label={`Remove ${nameOf(id)}`}><Trash2 size={13} aria-hidden /></Button>}
                  {mayFilm(cur) && beats.filter((_, k) => k !== cur && mayFilm(k)).length > 0 && (
                    <span className="gc-move">
                      <label>
                        <span className="sr-only">Shot to move {nameOf(id)} to</span>
                        <select value={moveTo[id] ?? ""} disabled={busy != null} onChange={(e) => setMoveTo((m) => ({ ...m, [id]: e.target.value }))}>
                          <option value="">Move to shot…</option>
                          {beats.map((x, k) => (k === cur || !mayFilm(k) ? null : <option key={k} value={k}>Shot {k + 1}: {x.label}</option>))}
                        </select>
                      </label>
                      <Button size="sm" variant="ghost" disabled={busy != null || !moveTo[id]} onClick={() => void moveTake(id, Number(moveTo[id]))}>Move</Button>
                    </span>
                  )}
                  {playing?.id === id && (
                    <video className="gc-play" src={playing.url} controls playsInline autoPlay preload="metadata" />
                  )}
                  {(() => {
                    const c = clipOf(id);
                    const lines = c ? clipFeedback(c, { from: b.from, to: b.to, show: b.show, say: b.say, label: b.label }) : [];
                    return lines.length ? (
                      <ul className="gc-feedback" aria-label={`About ${nameOf(id)} for this shot`}>
                        {lines.map((l) => <li key={l.text} className={l.tone === "note" ? "is-note" : undefined}>{l.text}</li>)}
                      </ul>
                    ) : null;
                  })()}
                </li>
              ))}
            </ul>
          </div>

          {!mayFilm(cur) ? (
            handedTo?.(cur) ? null : <p className="gc-muted">This shot isn&apos;t given to you. You add footage only to the shots given to you.</p>
          ) : (
          <div className="gc-add">
            {canRecord && (
              <label className={`ov-btn primary small gc-file${busy ? " is-off" : ""}`}>
                <Camera size={13} aria-hidden /> Record this shot
                <input className="sr-only" type="file" accept="video/*" capture="environment" disabled={busy != null} onChange={(e) => { void addFiles(e.target.files, cur); e.target.value = ""; }} />
              </label>
            )}
            <label className={`ov-btn ${canRecord ? "ghost" : "primary"} small gc-file${busy ? " is-off" : ""}`}>
              <Upload size={13} aria-hidden /> Upload takes
              <input className="sr-only" type="file" accept="video/*" multiple disabled={busy != null} onChange={(e) => { void addFiles(e.target.files, cur); e.target.value = ""; }} />
            </label>
            {others.length > 0 && (
              <label className="gc-pick">
                <span className="sr-only">Use a clip you already have for this shot</span>
                <select value="" disabled={busy != null} onChange={(e) => e.target.value && void setTakes(cur, addTake(takes, e.target.value), "add")}>
                  <option value="">Use a clip I already have…</option>
                  {others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            {onFilmed && (
              // Off while footage is saving: that save writes the shots it started from and would drop this mark.
              <Button size="sm" variant="ghost" aria-pressed={Boolean(b.filmed)} disabled={busy != null} onClick={() => onFilmed(cur, !b.filmed)}>
                {b.filmed && <Check size={14} aria-hidden />} Mark as filmed
              </Button>
            )}
            {!takes?.skipped && (
              <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => setTakes(cur, skipShot(takes), "skip")}><SkipForward size={14} aria-hidden /> Skip this shot</Button>
            )}
          </div>
          )}
          {uploading(cur)}

          <div className="gc-nav">
            <Button size="sm" variant="ghost" disabled={cur === 0} onClick={() => setAt(cur - 1)}><ArrowLeft size={14} aria-hidden /> Previous</Button>
            <Button size="sm" variant="ghost" disabled={cur >= beats.length - 1} onClick={() => setAt(cur + 1)}>Next shot <ArrowRight size={14} aria-hidden /></Button>
            <Button size="sm" onClick={() => setAt(nextToFinish(shots, cur))}>Next clip</Button>
          </div>
        </article>
      )}

      {planErr && <PlanNotice error={planErr} compact />}
      {error && <p className="gc-err" role="alert">{error}</p>}
      {canBuildVideo && <div className="gc-build">
        <Button variant="primary" disabled={!ready || busy != null} busy={busy === "build"} onClick={() => void build()}>
          {busy === "build" ? <Loader2 size={14} className="spin" aria-hidden /> : <Clapperboard size={14} aria-hidden />} Build my video
        </Button>
        <small className="gc-muted">{ready ? "Every shot has its footage or is skipped. The editor starts with your clips and this storyboard." : "Give each shot its footage, or skip it, to build the video."}</small>
      </div>}
    </section>
  );
}
