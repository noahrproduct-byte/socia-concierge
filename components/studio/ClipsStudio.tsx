"use client";

// Build from Clips. Flow: upload raw clips → SOCIA understands them →
// Content Yield (which posts the footage really supports, with evidence) →
// open a post → the edit guide. Everything heavy about a clip is measured on
// this device; the server runs the analysis and keeps the project so it
// survives a refresh. Plan limits are enforced by the API; this only shows them.
import { footageUnderstood } from "@/lib/studioClips/understood";
import { understandStalled } from "@/lib/studioClips/understandStale";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Upload, ScanSearch, Lock, AlertTriangle, Loader2, RefreshCw, Layers, FolderOpen, Scissors, CalendarClock, PenLine } from "lucide-react";
import PageHeader from "../PageHeader";
import PlanNotice, { UsageLine } from "../PlanNotice";
import { isPlanError, type PlanError } from "@/lib/planErrors";
import type { UsageSnapshot } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/client";
import { clipErrCopy, isVideoFile, registerClipFile, uploadClipFile, type ClipProgress, type RegisteredClip } from "@/lib/studioClips/clipUpload";
import type { BuildPlayerData, Opportunity, StudioBuild, StudioProject, EdlText } from "@/lib/studioClips/types";
import type { ProjectSummary } from "@/lib/studioClips/server";
import { ClipGrid, UnderstandCard, YieldView, ProjectList, fmtMinutes, type LocalClip } from "./ClipsViews";
import BatchPanel from "./BatchPanel";
import BriefPanel from "./BriefPanel";
import VideoList from "./VideoList";
import ClipLibrary from "./ClipLibrary";
import { HANDOFF_EVENT, takeHandoff, type HandoffReference } from "@/lib/studioClips/handoff";
import type { CreativePlan } from "@/lib/studioClips/creativePlan";
import { overlayStyle } from "@/lib/studioClips/overlay";
import { applyCuts } from "@/lib/studioFixes";
import type { HandoffFix } from "@/lib/studioClips/handoff";
import { fileLabel } from "@/lib/publishing/postLabel";
import type { VideoSummary } from "@/lib/studioClips/videos";
import LearnCard, { useStudioLearn } from "./LearnCard";
import StudioEmpty from "./StudioEmpty";
import QuickEdit from "./QuickEdit";
import { measureHeads } from "@/lib/studioClips/measureHeads";
import NicheReels from "./NicheReels";
import NicheScanCard from "@/components/NicheScanCard";

type Meta = { limits: { clipsPerProject: number; footageMinutes: number; uploadMb: number }; usage: UsageSnapshot | null; transcription: boolean; autoBuild: boolean; designs: boolean };

// The video builder pulls in Remotion; load it only when a post is opened for building.
const ClipBuilder = dynamic(() => import("./ClipBuilder"), { ssr: false, loading: () => <div className="ov-card st-progress"><ul><li className="on"><i />Opening the video builder</li></ul></div> });

const UPLOAD_CONCURRENCY = 2;
const POLL_MS = 2500;
/** The longest SOCIA spends measuring where the person is in the clips before it goes on without. */
const MEASURE_MS = 20_000;


export default function ClipsStudio({ viewerId, modeTabs, variant = "build", fromPlan = null }: {
  viewerId: string; modeTabs?: ReactNode;
  /** A planned post opened in the editor: its plan, written as the prompt (lib/planEditorBrief.ts). */
  fromPlan?: { title: string; day: string; prompt: string; from?: "post"; reference?: HandoffReference | null; plan?: { id: string; index: number } } | null;
  /** build: SOCIA understands the clips as soon as they're in and leads with Make and schedule. edit: the person's videos, and new footage opens straight in the editor. audio: a video dropped here opens on Music, with a track added from the brand's taste. */
  variant?: "build" | "edit" | "audio";
}) {
  const editing = variant === "edit";
  const audio = variant === "audio";
  const modeParam = editing ? "edit" : audio ? "audio" : "clips";
  const router = useRouter();
  const params = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const input = useRef<HTMLInputElement>(null);
  const oppReq = useRef(0);

  const [meta, setMeta] = useState<Meta | null>(null);
  const [migration, setMigration] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState<StudioProject | null>(null);
  // Learn: results of posts made from this project's ideas, for the chips on each idea.
  const learn = useStudioLearn(project?.yield ? project.id : null);
  const [locals, setLocals] = useState<LocalClip[]>([]);
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState(false);
  const [planError, setPlanError] = useState<PlanError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [openOpp, setOpenOpp] = useState<Opportunity | null>(null);
  const [build, setBuild] = useState<StudioBuild | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  // The person's own edit of these clips (Editor V1, every plan, no AI).
  const [manual, setManual] = useState<StudioBuild | null>(null);
  // A cut made from a prompt or a reference video, open in the editor.
  const [custom, setCustom] = useState<{ id: string; title: string; panel?: "cut" | "text" | "finish" | "audio" } | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [building, setBuilding] = useState(false);
  /** Which of the other ways to make videos is open under the ideas (simplified page, 2026-12-23). */
  const [more, setMore] = useState<"batch" | "brief" | null>(null);
  const [busyIds, setBusyIds] = useState(0);
  const [autoStart, setAutoStart] = useState(false);
  const [autoAudio, setAutoAudio] = useState(false);
  // Rate → Improve: the text layers and the fix to apply to the clip once it's in.
  const overlaysRef = useRef<EdlText[] | null>(null);
  const fixRef = useRef<HandoffFix | null>(null);
  const [autoText, setAutoText] = useState(false);
  // A video idea from the Dashboard: its plan starts the prompt.
  const [startPrompt, setStartPrompt] = useState<string | null>(null);
  /** The handed prompt is the person's own words (their idea from Help me make a video), not SOCIA's text. */
  const [startTheirs, setStartTheirs] = useState(false);
  /** SOCIA's production plan handed with it, sent as SOCIA's guidance. */
  const [startGuide, setStartGuide] = useState<string | null>(null);
  const [startPlan, setStartPlan] = useState<CreativePlan | null>(null);
  // The creative style chosen in Ask SOCIA, for the brief panel's direction defaults.
  const [startStyle, setStartStyle] = useState<import("@/lib/research/direction").CreativeStyle | null>(null);
  // A Reel from Discover to read as the reference ("Make a video like this").
  const [startReference, setStartReference] = useState<HandoffReference | null>(null);
  // Edit: every video made in this brand (null while loading).
  const [videos, setVideos] = useState<VideoSummary[] | null>(null);
  // Video editor: one screen for every way in (components/studio/QuickEdit.tsx). `running` is a video being made there,
  // which holds new footage until it's done; `session` starts the screen afresh after "Edit another".
  const [running, setRunning] = useState(false);
  const [session, setSession] = useState(0);
  const projectRef = useRef<StudioProject | null>(null);
  projectRef.current = project;

  // ---------------------------------------------------------- loading ----
  const loadMeta = useCallback(async () => {
    const res = await fetch("/api/studio/projects").catch(() => null);
    if (!res) return;
    const j = await res.json().catch(() => null);
    if (res.status === 503 && j?.migration) { setMigration(j.error); return; }
    if (!res.ok) { setNotice(j?.error ?? "Couldn't load your projects."); return; }
    setMeta({ limits: j.limits, usage: j.usage ?? null, transcription: Boolean(j.transcription), autoBuild: Boolean(j.features?.autoBuild), designs: Boolean(j.features?.designs) });
    setProjects(j.projects ?? []);
  }, []);

  const syncLocals = useCallback((p: StudioProject) => {
    setLocals((cur) => {
      const inflight = cur.filter((l) => l.phase !== "done" && l.phase !== "duplicate" && !l.clip);
      const fromServer: LocalClip[] = p.clips.map((c) => {
        const prev = cur.find((l) => l.clip?.id === c.id);
        // Still uploading in this tab: keep its progress. Registered but never finished (closed tab, a refused
        // upload): it isn't usable, so it says so instead of "Ready".
        if (c.status === "registered") {
          if (prev && prev.phase !== "done" && prev.phase !== "error") return prev;
          // What went wrong in this tab is kept (too big to convert, signed out, storage refused it): it says what to do.
          return { key: c.id, name: c.name, phase: "error", progress: 0, stageNote: null, error: prev?.phase === "error" && prev.error ? prev.error : "This clip didn't finish uploading. Remove it and add it again.", thumb: prev?.thumb ?? null, clip: c, durationSec: c.durationSec, reused: c.reused };
        }
        return {
          key: c.id, name: c.name, phase: c.status === "failed" ? "error" : "done", progress: 1, stageNote: null,
          error: c.status === "failed" ? c.error : null, thumb: c.frames[0]?.url ?? prev?.thumb ?? null, clip: c,
          durationSec: c.durationSec, reused: c.reused,
        };
      });
      return [...fromServer, ...inflight];
    });
  }, []);

  const openProject = useCallback(async (id: string, quiet = false): Promise<StudioProject | null> => {
    const res = await fetch(`/api/studio/projects/${id}`).catch(() => null);
    if (!res) return null;
    const j = await res.json().catch(() => null);
    if (!res.ok) { if (!quiet) setNotice(j?.error ?? "Couldn't open that project."); return null; }
    const p = j as StudioProject;
    setProject(p);
    syncLocals(p);
    const sp = new URLSearchParams(Array.from(params.entries()));
    sp.set("mode", modeParam); sp.set("project", id);
    router.replace(`/studio?${sp.toString()}`, { scroll: false });
    return p;
  }, [params, router, syncLocals, modeParam]);

  const loadVideos = useCallback(async () => {
    const res = await fetch("/api/studio/videos").catch(() => null);
    const j = res?.ok ? ((await res.json().catch(() => null)) as { videos?: VideoSummary[] } | null) : null;
    setVideos(j?.videos ?? []);
  }, []);

  useEffect(() => { void loadMeta(); }, [loadMeta]);
  useEffect(() => { if (editing) void loadVideos(); }, [editing, loadVideos]);
  // Open the project the address names: on load, and when something on this
  // page pushes a new one (the clip library's "Make a new video" stays on
  // /studio, so this component is not remounted).
  const wantedProject = params.get("project");
  useEffect(() => {
    if (wantedProject && wantedProject !== projectRef.current?.id) void openProject(wantedProject, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedProject]);

  // Poll while SOCIA is understanding (also after a refresh mid-run). `now` moves with each poll, so a run that stopped
  // writing progress (its function died) shows as stopped, with Read again (lib/studioClips/understandStale.ts).
  // Polling stops once the run looks stopped; a refused Read again (the server still sees it running) starts it again.
  const [now, setNow] = useState(() => Date.now());
  const [pollKey, setPollKey] = useState(0);
  useEffect(() => {
    if (project?.status !== "understanding") return;
    setNow(Date.now());
    const t = setInterval(async () => {
      const p = await openProject(project.id, true);
      const at = Date.now();
      setNow(at);
      if (p && p.status !== "understanding") { clearInterval(t); void loadMeta(); }
      else if (p && understandStalled(p, at)) clearInterval(t);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [project?.status, project?.id, openProject, loadMeta, pollKey]);

  // ----------------------------------------------------------- uploads ----
  const ensureProject = useCallback(async (): Promise<StudioProject | null> => {
    if (projectRef.current) return projectRef.current;
    const res = await fetch("/api/studio/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res) { setNotice("Couldn't start a project: SOCIA couldn't be reached. Check your connection and drop the clips again."); return null; }
    if (!res.ok) {
      if (isPlanError(j)) setPlanError(j); else if (j?.migration) setMigration(j.error); else setNotice(j?.error ?? "Couldn't start a project.");
      return null;
    }
    return openProject(j.id);
  }, [openProject]);

  const patchLocal = (key: string, patch: Partial<LocalClip>) => setLocals((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  // Thumbnails are object URLs: released when their clip leaves the list and when this screen closes.
  const thumbs = useRef(new Map<string, string>());
  const gone = useRef(new AbortController());
  useEffect(() => { const t = thumbs.current, g = gone.current; return () => { for (const u of t.values()) URL.revokeObjectURL(u); t.clear(); g.abort(); }; }, []);
  const releaseThumb = (key: string) => { const u = thumbs.current.get(key); if (u) { URL.revokeObjectURL(u); thumbs.current.delete(key); } };

  type Registered = RegisteredClip & { key: string };
  /** Progress from the shared clip upload (lib/studioClips/clipUpload.ts) onto this screen's list; the first frame becomes the preview. */
  const onProgress = (key: string) => ({ thumb, ...rest }: ClipProgress) => {
    if (thumb) { const url = URL.createObjectURL(thumb); thumbs.current.set(key, url); patchLocal(key, { thumb: url }); }
    if (Object.keys(rest).length) patchLocal(key, rest);
  };

  /** Step 1, one file at a time: identify, measure the basics, reserve the slot (plan limits are checked here). */
  const registerFile = useCallback(async (file: File, p: StudioProject, key: string): Promise<Registered | null> => {
    try {
      const r = await registerClipFile(file, p.id, onProgress(key), gone.current.signal);
      if (!r.ok && "duplicate" in r) { patchLocal(key, { phase: "duplicate", progress: 1 }); return null; }
      if (!r.ok) { setPlanError(r.planError); setLocals((cur) => cur.filter((l) => l.key !== key)); return null; }
      patchLocal(key, { clip: r.reg.clip, reused: r.reg.reused, phase: "analyzing", progress: 0, stageNote: "Waiting to measure" });
      return { ...r.reg, key };
    } catch (e) {
      patchLocal(key, { phase: "error", error: clipErrCopy(e), stageNote: null });
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Step 2, a couple at a time: frames, sound and facts on this device, then the uploads. */
  const uploadFile = useCallback(async (r: Registered) => {
    try {
      const clip = await uploadClipFile(supabase, r, onProgress(r.key));
      patchLocal(r.key, { phase: "done", progress: 1, stageNote: null, clip });
    } catch (e) {
      patchLocal(r.key, { phase: "error", error: clipErrCopy(e), stageNote: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  const onFiles = useCallback(async (list: FileList | File[]) => {
    const files = Array.from(list).filter(isVideoFile);
    if (!files.length) { setNotice("Drop video clips (MP4 or MOV). Photos come in a later step."); return; }
    setPlanError(null);
    const p = await ensureProject();
    if (!p) return;
    setAdding(true); setOpenOpp(null);
    const entries = files.map((f) => ({ key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, file: f }));
    setLocals((cur) => [...cur, ...entries.map<LocalClip>((e) => ({ key: e.key, name: e.file.name, phase: "reading", progress: 0, stageNote: null, error: null, thumb: null, clip: null, durationSec: null, reused: false }))]);
    setBusyIds((n) => n + 1);
    // Register in order (positions and plan limits are decided server-side,
    // one clip at a time), then measure and upload a couple at a time.
    const registered: Registered[] = [];
    for (const e of entries) {
      const r = await registerFile(e.file, p, e.key);
      if (r) registered.push(r);
    }
    let i = 0;
    const workers = Array.from({ length: Math.min(UPLOAD_CONCURRENCY, registered.length) }, async () => {
      while (i < registered.length) await uploadFile(registered[i++]);
    });
    await Promise.all(workers);
    setBusyIds((n) => n - 1);
    const fresh = await openProject(p.id, true);
    void loadMeta();
    const usable = Boolean(fresh?.clips.some((c) => c.status === "ready" || c.status === "uploaded"));
    // The person's own edit: the clips' words are transcribed now (lib/studioClips/job.ts), so captions and the
    // themes' hooks work in the editor as they do in Build; the editor picks the words up as they land.
    if ((editing || audio) && fresh && usable) void fetch(`/api/studio/projects/${p.id}/transcribe`, { method: "POST" }).catch(() => null);
    // Audio: the footage opens straight in the editor, on Music. Text from Rate: on Text, with the lines in.
    if (audio && fresh && usable) setAutoAudio(true);
    else if (editing && overlaysRef.current && fresh && usable) setAutoText(true);
    // Build: the first time clips are in, SOCIA starts understanding them without another click.
    // Footage added after a result waits for "Understand again" (each run counts on the plan).
    else if (!editing && fresh && !fresh.yield && fresh.status !== "understanding" && usable) setAutoStart(true);
  }, [ensureProject, registerFile, uploadFile, openProject, loadMeta, editing, audio]);

  // Rate → "Add music" (Audio) or "Put the text on the video" (Video editor): the video comes with it.
  // Ask SOCIA can hand clips over while this page is already open: then the event brings them.
  useEffect(() => {
    if (!audio && !editing) return;
    const take = () => {
      const handed = takeHandoff(audio ? "audio" : "edit");
      if (editing && handed.data.prompt) setStartPrompt(handed.data.prompt);
      // A handoff that brings a prompt brings who wrote it and its plan (or none); one without a prompt leaves them be.
      if (editing && handed.data.prompt) { setStartTheirs(handed.data.theirs === true); setStartGuide(handed.data.guide ?? null); setStartPlan(handed.data.creativePlan ?? null); }
      // A plan handed over without the person's own words (they wrote no idea): the plan still comes, as SOCIA's guidance.
      else if (editing && handed.data.creativePlan) { setStartPrompt(null); setStartTheirs(false); setStartGuide(handed.data.guide ?? null); setStartPlan(handed.data.creativePlan); }
      if (editing && handed.data.reference) setStartReference(handed.data.reference);
      if (editing && handed.data.style) setStartStyle(handed.data.style);
      // Everything handed over fills the Video editor's one screen; nothing is made until the person presses Make the video
      // (Noah, 2026-11-25: no expensive generation starts by itself, Ask SOCIA's "send to the editor" included).
      if (!handed.files.length) return;
      if (editing) { overlaysRef.current = handed.data.layers?.length ? handed.data.layers : null; fixRef.current = handed.data.fix ?? null; }
      void onFiles(handed.files);
    };
    take();
    window.addEventListener(HANDOFF_EVENT, take);
    return () => window.removeEventListener(HANDOFF_EVENT, take);
    // On arrival, and for each handoff after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const removeClip = useCallback(async (l: LocalClip) => {
    if (l.clip) {
      const res = await fetch(`/api/studio/clips/${l.clip.id}`, { method: "DELETE" }).catch(() => null);
      if (!res?.ok) { setNotice(res ? "Couldn't remove that clip." : "Couldn't remove that clip: SOCIA couldn't be reached."); return; }
    }
    releaseThumb(l.key);
    setLocals((cur) => cur.filter((x) => x.key !== l.key));
    if (project) void openProject(project.id, true);
  }, [project, openProject]);

  // -------------------------------------------------------- understand ----
  const understand = useCallback(async () => {
    if (!project) return;
    setStarting(true); setPlanError(null); setNotice(null);
    const res = await fetch(`/api/studio/projects/${project.id}/understand`, { method: "POST" }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    setStarting(false);
    if (!res) { setNotice("Couldn't start: SOCIA couldn't be reached. Check your connection and try again."); return; }
    if (!res.ok) {
      if (isPlanError(j)) setPlanError(j);
      else if (res.status === 409 && j?.running) { setNotice("SOCIA is still reading this footage. This page updates when it finishes."); setNow(Date.now()); setPollKey((k) => k + 1); void openProject(project.id, true); }
      else setNotice(j?.error ?? "Couldn't start.");
      return;
    }
    setAdding(false);
    // What the route has just written, until the first poll brings the run's own progress.
    const at = new Date().toISOString();
    setNow(Date.now());
    setProject({ ...project, status: "understanding", error: null, progress: { stage: "understanding", done: 0, total: project.clips.filter((c) => c.status === "uploaded" || c.status === "ready").length, startedAt: at, updatedAt: at } });
    if (j?.usage) setMeta((m) => (m ? { ...m, usage: j.usage } : m));
  }, [project, openProject]);

  useEffect(() => {
    if (!autoStart || busyIds > 0 || starting) return;
    setAutoStart(false);
    void understand();
  }, [autoStart, busyIds, starting, understand]);

  // Where the person's head is in each clip, measured here once and kept with the clip (lib/studioClips/measureHeads.ts),
  // so the cut is made knowing it. Only when the server asks for it. A clip that can't be measured is left as it is.
  // alive: whether the person is still where this started (openOpportunity's request); once they leave, measuring
  // stops and the project is not reopened over whatever they moved to.
  const measurePeople = useCallback(async (p: StudioProject | null, alive: () => boolean = () => true) => {
    if (!p?.measureHeads) return;
    const until = performance.now() + MEASURE_MS;
    let saved = false;
    for (const c of p.clips) {
      if (!alive()) return;
      if (c.facts?.heads || !c.facts || !c.frames.length || !c.card || c.card.people === "none") continue;
      const heads = await measureHeads(c.frames, until);
      if (!heads) { if (performance.now() > until) break; continue; }
      const res = await fetch(`/api/studio/clips/${c.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ heads }), signal: AbortSignal.timeout(5000) }).catch(() => null);
      saved = saved || Boolean(res?.ok);
    }
    if (saved && alive()) await openProject(p.id, true);
  }, [openProject]);

  const openOpportunity = useCallback(async (o: Opportunity) => {
    if (!project) return;
    // Each request has a number; leaving the idea or the project moves it on, so a late answer is dropped instead of
    // landing on another idea or another project.
    const req = ++oppReq.current;
    const live = () => oppReq.current === req;
    setOpenOpp(o); setBuild(null); setBuildError(null);
    // A dropped connection reads as an error with Try again, never a card that waits forever.
    const offline = "SOCIA couldn't reach the server. Check your connection and try again.";
    const get = await fetch(`/api/studio/projects/${project.id}/opportunities/${o.idx}`).catch(() => null);
    if (!live()) return;
    if (get?.ok) { const b = await get.json().catch(() => null); if (!live()) return; if (b) { setBuild(b); return; } }
    await measurePeople(project, live).catch(() => null);
    if (!live()) return;
    const post = await fetch(`/api/studio/projects/${project.id}/opportunities/${o.idx}`, { method: "POST" }).catch(() => null);
    if (!live()) return;
    if (!post) { setBuildError(offline); return; }
    const j = await post.json().catch(() => null);
    if (!live()) return;
    if (!post.ok) { setBuildError(j?.error ?? "SOCIA couldn't build that idea just now. Try again."); return; }
    if (!j) { setBuildError("SOCIA couldn't read the answer from the server. Try again."); return; }
    setBuild(j);
    setProject((p) => (p && !p.builds.includes(o.idx) ? { ...p, builds: [...p.builds, o.idx] } : p));
  }, [project, measurePeople]);

  /** Make this video: SOCIA's editor cuts the idea from its clips and opens it (the edit plan is written first when
   *  there isn't one yet). The page shows "Getting it ready" until the cut opens. */
  const makeOpportunity = useCallback((o: Opportunity) => {
    setBuilding(true);
    void openOpportunity(o);
  }, [openOpportunity]);
  const leaveOpportunity = useCallback(() => { oppReq.current++; setOpenOpp(null); setBuild(null); setBuildError(null); setBuilding(false); }, []);

  const openManual = useCallback(async () => {
    if (!project) return;
    setManualBusy(true); setNotice(null);
    const res = await fetch(`/api/studio/projects/${project.id}/edit`, { method: "POST" });
    const j = await res.json().catch(() => null);
    setManualBusy(false);
    if (!res.ok) { if (isPlanError(j)) setPlanError(j); else setNotice(j?.error ?? "Couldn't open the editor."); return; }
    setManual(j as StudioBuild);
  }, [project]);

  // Video editor: new clips are understood when the person asks for a video from a prompt or a
  // reference (that's what the cut needs), never just for being added. Waits for the result.
  const ensureUnderstood = useCallback(async (say: (step: string) => void): Promise<string | null> => {
    const p = projectRef.current;
    if (!p) return "Add your clips first.";
    if (busyIds > 0) return "Wait for your clips to finish uploading.";
    if (footageUnderstood(p)) { await measurePeople(p); return null; }
    say("Understanding your clips first (about a minute)…");
    if (p.status !== "understanding") {
      const res = await fetch(`/api/studio/projects/${p.id}/understand`, { method: "POST" }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!res?.ok && !(res?.status === 409 && j?.running)) {
        if (isPlanError(j)) { setPlanError(j); return "Your plan doesn't have a footage analysis left this month."; }
        return j?.error ?? "SOCIA couldn't understand these clips. Try again.";
      }
      if (j?.usage) setMeta((m) => (m ? { ...m, usage: j.usage } : m));
    }
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const fresh = await openProject(p.id, true);
      if (fresh && fresh.status !== "understanding") {
        if (fresh.status === "failed") return fresh.error ?? "Understanding didn't finish. Nothing was counted.";
        await measurePeople(fresh);
        return null;
      }
    }
    return "Understanding is taking longer than usual. Try again in a minute.";
  }, [busyIds, openProject, measurePeople]);

  /** The spoken line SOCIA found in a clip it has watched (the clip's card), for deciding whether its speech carries it. */
  const hookLineOf = useCallback((clipId: string): string | null => projectRef.current?.clips.find((c) => c.id === clipId)?.card?.speech.hookLine ?? null, []);
  const cardOf = useCallback((clipId: string) => projectRef.current?.clips.find((c) => c.id === clipId)?.card ?? null, []);

  // Video editor: clips picked from Your clips join the video being made here.
  const addFromLibrary = useCallback(async (clipIds: string[]): Promise<string | null> => {
    const p = projectRef.current ?? (await ensureProject());
    if (!p) return "Couldn't start a video.";
    const res = await fetch(`/api/studio/projects/${p.id}/from-library`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clipIds }) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) { if (isPlanError(j)) setPlanError(j); return j?.error ?? "Couldn't add those clips."; }
    await openProject(p.id, true);
    const skipped = (j?.skipped as string[] | undefined) ?? [];
    return j?.added ? (skipped.length ? skipped.join(" ") : null) : skipped.join(" ") || "Those clips are already in this video.";
  }, [ensureProject, openProject]);

  // Audio: one video opens as its own cut; several open together in the editor.
  useEffect(() => {
    if (!autoAudio || busyIds > 0 || manualBusy || !project) return;
    setAutoAudio(false);
    const usable = project.clips.filter((c) => c.status === "ready" || c.status === "uploaded");
    if (usable.length !== 1) { void openManual(); return; }
    const clip = usable[0];
    void (async () => {
      setManualBusy(true);
      const res = await fetch(`/api/studio/projects/${project.id}/clip-build`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clipId: clip.id }) }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      setManualBusy(false);
      if (!res?.ok || !j?.id) { if (isPlanError(j)) setPlanError(j); else setNotice(j?.error ?? "Couldn't open the video."); return; }
      setCustom({ id: j.id as string, title: fileLabel(clip.name) ?? clip.name });
    })();
  }, [autoAudio, busyIds, manualBusy, project, openManual]);

  // What Rate asked for goes on the clip (preset lines, noise reduction, cuts; the server re-validates), then it opens on that tab.
  useEffect(() => {
    if (!autoText || busyIds > 0 || manualBusy || !project) return;
    setAutoText(false);
    const lines = overlaysRef.current ?? [];
    const fix = fixRef.current;
    overlaysRef.current = null; fixRef.current = null;
    const clip = project.clips.filter((c) => c.status === "ready" || c.status === "uploaded").slice(-1)[0];
    if (!clip) return;
    void (async () => {
      setManualBusy(true);
      try {
        const res = await fetch(`/api/studio/projects/${project.id}/clip-build`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clipId: clip.id }) }).catch(() => null);
        const j = res ? await res.json().catch(() => null) : null;
        if (!res?.ok || !j?.id) { if (isPlanError(j)) setPlanError(j); else setNotice(j?.error ?? "Couldn't open the video."); return; }
        const id = j.id as string;
        const title = fileLabel(clip.name) ?? clip.name;
        const pres = await fetch(`/api/studio/builds/${id}`).catch(() => null);
        const pj = pres?.ok ? ((await pres.json().catch(() => null)) as BuildPlayerData | null) : null;
        const edl = pj?.build.edl;
        if (edl && (lines.length || fix)) {
          const style = overlayStyle({ preset: pj?.presets?.brand?.style ?? null, brightness: clip.facts?.visual?.brightness ?? null });
          const next = { ...edl, style, ...(lines.length ? { text: lines } : {}), ...(fix?.cleanSound ? { cleanSound: true } : {}), ...(fix?.cuts?.length ? { segments: applyCuts(edl.segments, fix.cuts) } : {}) };
          const saved = await fetch(`/api/studio/builds/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ edl: next }) }).catch(() => null);
          if (!saved?.ok) setNotice("The video is open, but SOCIA couldn't apply the fix to it. Do it in the editor's tabs.");
        }
        setCustom({ id, title, panel: fix?.panel ?? "text" });
      } finally {
        setManualBusy(false);
      }
    })();
  }, [autoText, busyIds, manualBusy, project]);

  const changeProject = useCallback(async (id: string, patch: { title?: string; archived?: boolean; folder?: string | null }) => {
    const res = await fetch(`/api/studio/projects/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(patch) }).catch(() => null);
    if (!res?.ok) {
      const j = res ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      setNotice(j?.error ?? (res ? "Couldn't change that project." : "Couldn't change that project: SOCIA couldn't be reached."));
      return;
    }
    void loadMeta();
  }, [loadMeta]);

  const deleteProject = useCallback(async (id: string) => {
    if (!window.confirm("Delete this project and its uploaded clips? This can't be undone.")) return;
    const res = await fetch(`/api/studio/projects/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { setNotice(res ? "Couldn't delete that project." : "Couldn't delete that project: SOCIA couldn't be reached."); return; }
    if (project?.id === id) { setProject(null); setLocals([]); router.replace(`/studio?mode=${modeParam}`, { scroll: false }); }
    void loadMeta();
  }, [project, router, loadMeta, modeParam]);

  // ------------------------------------------------------------ derive ----
  const uploading = busyIds > 0;
  const readyClips = locals.filter((l) => l.phase === "done" && l.clip && (l.clip.status === "uploaded" || l.clip.status === "ready"));
  const footageSec = readyClips.reduce((a, l) => a + (l.durationSec ?? 0), 0);
  const bytes = readyClips.reduce((a, l) => a + (l.clip?.bytes ?? 0), 0);
  const stale = Boolean(project?.yield && project.status === "collecting");
  // A reading that stopped partway: the clips stay in view with Read again, instead of progress that never moves.
  const stalled = Boolean(project && understandStalled(project, now));
  const view: "start" | "collect" | "understanding" | "yield" | "opportunity" | "builder" | "manual" | "custom" =
    custom ? "custom" : !project ? "start" : manual ? "manual" : project.status === "understanding" ? (stalled ? "collect" : "understanding") : openOpp && building && build ? "builder" : openOpp ? "opportunity" : project.yield && !adding ? "yield" : "collect";
  const canUnderstand = readyClips.length > 0 && !uploading && !starting;
  const limits = meta?.limits;

  const backToStart = () => {
    oppReq.current++;
    setProject(null); setLocals([]); setOpenOpp(null); setBuild(null); setBuildError(null); setBuilding(false); setMore(null); setAdding(false); setCustom(null); setManual(null);
    setRunning(false); setSession((n) => n + 1); setStartPrompt(null); setStartReference(null); setStartStyle(null); setStartTheirs(false); setStartGuide(null); setStartPlan(null);
    router.replace(`/studio?mode=${modeParam}`, { scroll: false });
    void loadMeta();
    if (editing) void loadVideos();
  };

  // Video editor: one screen whatever the way in (a new video, a project in the address, a hand-off), until a cut is open in the editor.
  const editorScreen = editing && !migration && view !== "custom" && view !== "manual";
  /** Files dropped or chosen anywhere on the page join the video being set up; while one is being made they wait. */
  const incoming = (list: FileList | File[]) => {
    if (running) { setNotice("Wait for this video to finish, then add more footage."); return; }
    void onFiles(list);
  };

  const dropZone = (compact: boolean) => (
    <div className={`st-drop cb-drop${compact ? " compact" : ""}${drag ? " drag" : ""}`} role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}>
      <span className="st-drop-ico"><Upload size={compact ? 16 : 22} /></span>
      <b>{drag ? "Drop them" : compact ? "Drop more clips, or click to browse" : audio ? "Drop a video to add music, or click to browse" : editing ? "Drop your clips here, or click to browse" : "Drop your raw clips here, or click to browse"}</b>
      {!compact && <p>MP4 or MOV{audio ? ". SOCIA listens to it and puts in a song from your playlist that fits your taste." : editing ? ", one video or many clips." : ", the raw footage from your phone."} SOCIA measures each clip on your device, keeps a few frames and the sound for analysis, and keeps the footage privately until you delete it, so you can post it again or use it in a new video.</p>}
      {limits && <small className="cb-limits">Up to {limits.clipsPerProject} clips · {limits.footageMinutes} minutes · {limits.uploadMb} MB per project</small>}
    </div>
  );

  return (
    <div className="st cb" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files?.length && view !== "understanding") incoming(e.dataTransfer.files); }}>
      <PageHeader
        title="Content Studio"
        sub={audio ? "Drop a video. SOCIA puts in a song from your playlist that fits your taste, and you can hear the others and pick one." : editing ? "Put in your clips, then write what you want or add a video to copy. SOCIA cuts it, and you finish it in the editor." : "Drop your raw clips. SOCIA finds the videos in them and makes them."}
        status={meta && !project ? <span className="ov-status"><i className={meta.transcription ? "live" : ""} />{meta.transcription ? "Speech is transcribed with timestamps" : "No transcription service configured. Clips are understood from frames and measured sound"}</span> : null}
        actions={
          <>
            {(project || custom) && view !== "understanding" && <button type="button" className="ov-btn ghost" onClick={backToStart}><FolderOpen size={14} /> {editing ? "Your videos" : "Projects"}</button>}
            <button type="button" className="ov-btn primary" disabled={view === "understanding" || running} onClick={() => input.current?.click()}><Upload size={14} /> {audio ? "Upload a video" : "Add clips"}</button>
            <input ref={input} type="file" hidden accept="video/mp4,video/quicktime,video/webm,video/*" multiple onChange={(e) => { if (e.target.files) incoming(e.target.files); e.target.value = ""; }} />
          </>
        }
      />
      {modeTabs}
      {/* What goes viral in the niche, as the Reels' own covers (components/studio/NicheReels.tsx). The cuts still follow
          the written playbook (lib/nicheScan); it is no longer printed here. The Video editor has its own row of
          Reels to make the video like (components/studio/Inspiration.tsx). */}
      {!audio && !editing && view !== "builder" && view !== "custom" && view !== "manual" && <><NicheScanCard statusOnly /><NicheReels /></>}

      {migration && (
        <div className="ov-card st-error cb-notice"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><b>Build from Clips isn&apos;t set up in the database yet</b><p>{migration}</p></div></div>
      )}
      {planError && <div className="ov-card st-error cb-notice"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><PlanNotice error={planError} compact onCta={() => setPlanError(null)} /></div></div>}
      {notice && <div className="cal2-toast cb-toast" role="status">{notice}<button type="button" className="ov-x" aria-label="Dismiss" onClick={() => setNotice(null)}>×</button></div>}

      {editorScreen && (
        <div className="cb-editor cb-editor-quick">
          {fromPlan && (
            fromPlan.from === "post"
              ? <p className="qe-from-plan" role="status"><b>A new version of {fromPlan.title}</b>. What to change, from how that post did, is in the prompt below. Add your clips, read it through and make the video.</p>
              : <p className="qe-from-plan" role="status"><b>From your plan: {fromPlan.title}</b> ({fromPlan.day}). Its shots, opening line and ending are in the prompt below. Add your clips and change the words first if you filmed it differently.</p>
          )}
          <QuickEdit
            key={session}
            viewerId={viewerId}
            locals={locals}
            uploading={uploading}
            projectId={project?.id ?? null}
            understood={footageUnderstood(project)}
            canTranscribe={meta ? meta.transcription : null}
            canPicture={meta ? meta.autoBuild : null} designs={Boolean(meta?.designs)}
            drag={drag}
            onPick={(files) => incoming(files)}
            onRemove={(c) => void removeClip(c)}
            understand={ensureUnderstood}
            hookLineOf={hookLineOf}
            cardOf={cardOf}
            onOpenEditor={(id, title) => { setRunning(false); setCustom({ id, title }); }}
            onManual={() => void openManual()}
            manualBusy={manualBusy}
            onReset={backToStart}
            onPlanLeft={() => setStartGuide(null)}
            onRunning={setRunning}
            handed={{ prompt: startPrompt ?? fromPlan?.prompt ?? null, theirs: startPrompt != null && startTheirs, guide: startGuide, creativePlan: startPlan, reference: startReference ?? fromPlan?.reference ?? null, style: startStyle, goal: fromPlan ? fromPlan.title : null, plan: fromPlan?.plan ?? null }}
          />
          {!running && <VideoList videos={videos} onOpen={(v) => setCustom({ id: v.id, title: v.title })} />}
          {!running && <ClipLibrary onOpenCut={(id, title) => setCustom({ id, title })} onUse={addFromLibrary} useLabel={project ? "Add to this video" : "Add to a new video"} />}
        </div>
      )}

      {view === "start" && !migration && audio && (
        <div className="st-grid empty">
          <div className="st-preview">
            <StudioEmpty art="music" title="Add music to a video" action={<button type="button" className="ov-btn primary" onClick={() => input.current?.click()}><Upload size={14} /> Upload a video</button>}>
              Drop a finished video, MP4 or MOV. SOCIA listens to it and puts in a song from your playlist that fits your taste; you can hear the others and pick one instead.
            </StudioEmpty>
          </div>
          <div className="st-work">
            <div className="ov-card st-intro">
              <h2>What happens</h2>
              <ul>
                <li><b>1 · Drop a video</b><span>It&apos;s measured on this device and kept privately until you delete it.</span></li>
                <li><b>2 · SOCIA picks the music</b><span>A song from your playlist, chosen by your taste: how your best posts sound, whether music or your own sound has done better, and the tracks you chose before. Lower under speech.</span></li>
                <li><b>3 · Hear the others</b><span>The rest of the playlist is there to listen to and pick instead, with levels for the music and the video&apos;s own sound.</span></li>
                <li><b>4 · Make it and post it</b><span>Make the video with the music in, then schedule it.</span></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {view === "start" && !migration && !editing && !audio && (
        <div className="st-grid empty">
          <div className="st-preview">
            <StudioEmpty art="clips" title="Add your first clips" action={<button type="button" className="ov-btn primary" onClick={() => input.current?.click()}><Upload size={14} /> Add clips</button>}>
              Drop the raw footage from your phone here, MP4 or MOV. Each clip is measured on your device and kept privately until you delete it.{limits ? ` Up to ${limits.clipsPerProject} clips, ${limits.footageMinutes} minutes and ${limits.uploadMb} MB per project.` : ""}
            </StudioEmpty>
          </div>
          <div className="st-work">
            <div className="ov-card st-intro">
              <h2>What happens</h2>
              <ul>
                <li><b>1 · Drop your clips</b><span>Everything from the shoot. Each clip is measured on this device and uploaded privately.</span></li>
                <li><b>2 · SOCIA understands them</b><span>It starts on its own once the clips are in: speech, scenes and the posts the footage really supports. If 20 clips make one post, it says one. Counts one footage analysis on your plan.</span></li>
                <li><b>3 · Make the videos</b><span>Pick the ideas, post each clip on its own, or describe a video or give a reference to copy. SOCIA makes each one and writes its caption.</span></li>
                <li><b>4 · Check, then schedule</b><span>See every video with its day, time and caption, change anything, then schedule them all with one click. Or tell Ask SOCIA when to post them.</span></li>
              </ul>
              <p className="ov-source">No invented scores. Picture and sound fixes appear only where the measurements support them. From Starter, a song from your playlist goes in on its own, chosen by your taste; you can pick another or take it out.</p>
            </div>
            <LearnCard />
            <ProjectList projects={projects} onOpen={(id) => void openProject(id)} onDelete={(id) => void deleteProject(id)} onChange={(id, patch) => void changeProject(id, patch)} busy={uploading} />
            <ClipLibrary allowPost={false} />
          </div>
        </div>
      )}

      {!editing && (view === "collect" || view === "understanding") && project && (
        <div className="cb-collect">
          <div className="ov-card cb-bar">
            <div className="cb-bar-facts">
              <b><Layers size={14} /> {readyClips.length} clip{readyClips.length === 1 ? "" : "s"}{uploading ? ` · ${locals.filter((l) => l.phase !== "done" && l.phase !== "error" && l.phase !== "duplicate").length} adding` : ""}</b>
              <span>{fmtMinutes(footageSec)} of footage · {(bytes / 1024 / 1024).toFixed(0)} MB</span>
              {stale && <span className="cb-stale-inline"><AlertTriangle size={12} /> Footage changed. Understand again</span>}
              {project.status === "failed" && project.error && <span className="cb-stale-inline"><AlertTriangle size={12} /> {project.error}</span>}
            </div>
            <div className="cb-bar-actions">
              {meta?.usage && <UsageLine meter="content_build" used={meta.usage.used} limit={meta.usage.limit} resetsOn={meta.usage.resetsOn} credits={meta.usage.credits} always />}
              {view === "collect" && project.yield && !stalled && <button type="button" className="ov-btn ghost small" onClick={() => setAdding(false)}>Back to results</button>}
              {view === "collect" && (
                <button type="button" className={`ov-btn ${editing ? "primary" : "ghost"}`} disabled={!(readyClips.length > 0 && !uploading) || manualBusy} onClick={() => void openManual()} title="Cut, arrange and export these clips yourself. No AI, nothing counted.">
                  {manualBusy ? <Loader2 size={14} className="spin" /> : <Scissors size={14} />} {editing ? "Open the editor" : "Edit them yourself"}
                </button>
              )}
              {view === "collect" && !editing && !stalled && (
                <button type="button" className="ov-btn primary" disabled={!canUnderstand} onClick={() => void understand()}>
                  {starting ? <Loader2 size={14} className="spin" /> : <ScanSearch size={14} />} {project.yield ? "Understand again" : "Understand this footage"}
                </button>
              )}
            </div>
          </div>
          {locals.length > 0 && <ClipGrid clips={locals} onRemove={(c) => void removeClip(c)} busy={uploading || view === "understanding"} />}
          {view === "understanding" ? <UnderstandCard progress={project.progress} clipCount={readyClips.length} /> : dropZone(locals.length > 0)}
          {view === "collect" && stalled && (
            <div className="ov-card st-error"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><b>Reading stopped partway</b><p>Nothing has moved on this footage for over a minute, so the reading has most likely stopped. Clips it already read are kept and aren&apos;t read again.</p><button type="button" className="ov-btn ghost small" disabled={!canUnderstand} onClick={() => void understand()}>{starting ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />} Read again{meta?.usage?.credits ? ` (${meta.usage.credits.cost} credits)` : ""}</button></div></div>
          )}
          {view === "collect" && project.status === "failed" && (
            <div className="ov-card st-error"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><b>Understanding didn&apos;t finish</b><p>{project.error ?? "Something went wrong."} Nothing was counted against your plan.</p><button type="button" className="ov-btn ghost small" onClick={() => void understand()}><RefreshCw size={12} /> Try again</button></div></div>
          )}
        </div>
      )}

      {!editing && view === "yield" && project?.yield && (
        <>
          <YieldView y={project.yield} clips={project.clips} onMake={makeOpportunity} canMake={meta ? meta.autoBuild : null} onAddMore={() => setAdding(true)} stale={stale} outcomes={learn?.outcomes} />
          {/* The other ways to make videos from these clips, one click away instead of three panels open at once. */}
          <div className="sd-other" role="group" aria-label="Other ways to make videos from these clips">
            <span>Or</span>
            {project.yield.opportunities.length > 0 && (
              <button type="button" className={`ov-btn ghost small${more === "batch" ? " is-on" : ""}`} aria-expanded={more === "batch"} onClick={() => setMore(more === "batch" ? null : "batch")}><CalendarClock size={13} /> Make them all and schedule</button>
            )}
            <button type="button" className={`ov-btn ghost small${more === "brief" ? " is-on" : ""}`} aria-expanded={more === "brief"} onClick={() => setMore(more === "brief" ? null : "brief")}><PenLine size={13} /> Describe a different video</button>
            <button type="button" className="ov-btn ghost small" disabled={manualBusy} onClick={() => void openManual()}>{manualBusy ? <Loader2 size={13} className="spin" /> : <Scissors size={13} />} Edit the clips yourself</button>
          </div>
          {more === "batch" && <BatchPanel key={project.id} project={project} autoBuild={meta ? meta.autoBuild : null} />}
          {more === "brief" && <BriefPanel projectId={project.id} viewerId={viewerId} canMake={meta ? meta.autoBuild : null} onOpen={(id, title) => setCustom({ id, title })} />}
        </>
      )}

      {!editing && view === "opportunity" && project && openOpp && (
        buildError ? (
          <div className="ov-card st-error"><span className="st-error-ico"><AlertTriangle size={16} /></span><div><b>Couldn&apos;t get &ldquo;{openOpp.title}&rdquo; ready</b><p>{buildError}</p><div className="st-row-actions"><button type="button" className="ov-btn ghost small" onClick={() => void openOpportunity(openOpp)}><RefreshCw size={12} /> Try again</button><button type="button" className="ov-btn ghost small" onClick={leaveOpportunity}>Back to the ideas</button></div></div></div>
        ) : (
          <div className="ov-card sd-making" role="status"><Loader2 size={18} className="spin" aria-hidden /><div><b>Getting &ldquo;{openOpp.title}&rdquo; ready</b><small>SOCIA is planning the cut from your clips. It opens in the editor next.</small></div><button type="button" className="ov-btn ghost small" onClick={leaveOpportunity}>Cancel</button></div>
        )
      )}

      {view === "custom" && custom && (
        <ClipBuilder buildId={custom.id} title={custom.title} initialPanel={custom.panel ?? (audio ? "audio" : undefined)} onBack={() => { if (audio) { backToStart(); return; } setCustom(null); if (editing) void loadVideos(); }} />
      )}

      {view === "manual" && manual && (
        <ClipBuilder buildId={manual.id} title={project?.title || "Your edit"} initialPanel={audio ? "audio" : undefined} onBack={() => { setManual(null); if (editing || audio) backToStart(); }} />
      )}

      {view === "builder" && openOpp && build && (
        <ClipBuilder buildId={build.id} title={openOpp.title} onBack={leaveOpportunity} />
      )}

      <div className="st-privacy"><Lock size={11} /> Clips are measured on your device and stored privately. SOCIA counts a post only when the footage supports it.</div>
    </div>
  );
}
