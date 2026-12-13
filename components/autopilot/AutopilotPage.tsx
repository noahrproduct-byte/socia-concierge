"use client";

// SOCIA Autopilot: Add footage, Videos in progress, Ready for you, Your footage, and what SOCIA has read about the
// business. Every number on this page comes from the server (/api/autopilot): the credit costs are the existing
// per-action prices, the usage is the credit ledger, the clips are the brand's own. Nothing is shown as 0 when it
// couldn't be read.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Upload, Camera, Search, Play, X, RotateCcw, Check, SlidersHorizontal } from "lucide-react";
import { Button, Card, CardHeader, ConfirmDialog, Dialog, Drawer, Empty, Field, Input, Select, SegmentedControl, SkeletonStack, StatusPill, Switch, Unavailable, ErrorBlock, Checkbox } from "@/components/system";
import type { PillTone } from "@/components/system";
import { createClient } from "@/lib/supabase/client";
import { clipErrCopy, isVideoFile, registerClipFile, uploadClipFile, type ClipProgress } from "@/lib/studioClips/clipUpload";
import { isPlanError } from "@/lib/planErrors";
import type { Observation, Verdict } from "@/lib/autopilot/observations";
import { CONTENT_TYPES, STATUS_LABEL, typeLabel, type AutopilotMode, type AutopilotSettings, type Opportunity, type OppStatus } from "@/lib/autopilot/types";
import { projectHref } from "@/lib/autopilot/notify";
import PostedDialog from "@/components/plan/PostedDialog";
import AutopilotVideo from "./AutopilotVideo";
import type { MadeVideo } from "@/lib/autopilot/video";
import { PLATFORM_WORD, postKey, type OwnPost, type PlanPosted, type PostPlatform } from "@/lib/planPosted";

type Clip = Observation & { thumb: string | null };
type State = {
  available: boolean;
  setup?: boolean;
  setupHint?: string | null;
  canManage?: boolean;
  canDraft?: boolean;
  settings?: AutopilotSettings | null;
  opportunities?: Opportunity[];
  publishedViaSocia?: string[];
  /** Each made video's kept file, by opportunity id (lib/autopilot/video.ts). */
  videos?: Record<string, MadeVideo>;
  costs: { video: number; analysis: number };
  emailOn?: boolean;
  usage?: { spentThisMonth: number | null; startedThisWeek: number | null; balance: number | null };
  library?: { total: number; pending: number; unread?: { count: number; projects: { id: string; count: number; failed: boolean; error: string | null; next: "again" | "start" | "stopped" }[] }; notUploaded?: number; query: string; clips: Clip[] };
};

type Upload = { key: string; name: string; phase: NonNullable<ClipProgress["phase"]> | "done" | "duplicate" | "error"; progress: number; note: string | null; error: string | null };

const MODE_OPTIONS: { value: AutopilotMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "suggest", label: "Suggest" },
  { value: "auto_create", label: "Auto create" },
];

const MODE_LINE: Record<AutopilotMode, string> = {
  off: "Autopilot is off. Your footage stays in your library and nothing happens on its own.",
  suggest: "SOCIA looks at new footage, finds videos and tells you what to film. It makes nothing until you ask.",
  auto_create: "SOCIA makes editable drafts when a video is ready, within your limits. Nothing is ever posted for you.",
};

const TONE: Partial<Record<OppStatus, PillTone>> = { ready: "positive", almost: "accent", needs_footage: "outline", low_quality: "warning", creating: "accent", created: "positive", failed: "negative" };

const fmtSec = (s: number) => `${Math.round(s)} sec`;
const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const n = (v: number) => v.toLocaleString("en-US");

export default function AutopilotPage() {
  const [data, setData] = useState<State | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAuto, setConfirmAuto] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [preview, setPreview] = useState<{ name: string; url: string | null; error: string | null } | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [reading, setReading] = useState(false);
  const [showOther, setShowOther] = useState(false);
  // "Link the post": a made draft that went out outside SOCIA, matched by the person to the post it became.
  const [linkFor, setLinkFor] = useState<Opportunity | null>(null);
  const [own, setOwn] = useState<{ posts: OwnPost[]; connected: PostPlatform[]; taken: string[] } | null>(null);

  const load = useCallback(async (q = query) => {
    const res = await fetch(`/api/autopilot${q ? `?q=${encodeURIComponent(q)}` : ""}`).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !j) { setLoadError(j?.error ?? "SOCIA couldn't load Autopilot. Check your connection and try again."); return; }
    setLoadError(null);
    setData(j as State);
  }, [query]);

  useEffect(() => { void load(""); /* first load only; search reloads below */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While new clips are being read, or a video is being made, look again every 8 seconds; stop when nothing is moving.
  const moving = Boolean(data?.library?.pending) || reading || Boolean(data?.opportunities?.some((o) => o.status === "creating"));
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [moving, load]);
  useEffect(() => { if (reading && data && !data.library?.pending) setReading(false); }, [data, reading]);

  const patchSettings = useCallback(async (body: Record<string, unknown>, label: string) => {
    setBusy(label); setNotice(null);
    const res = await fetch("/api/autopilot", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    setBusy(null);
    if (!res || !res.ok) { setNotice(j?.error ?? "That didn't save. Try again."); return false; }
    setData((d) => (d ? { ...d, settings: j.settings } : d));
    return true;
  }, []);

  const opp = useCallback(async (id: string, action: "dismiss" | "restore" | "make") => {
    setBusy(`${action}:${id}`); setNotice(null);
    const res = await fetch(`/api/autopilot/opportunities/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    setBusy(null);
    if (!res || !res.ok) { setNotice(j?.error ?? "That didn't work. Try again."); return; }
    setData((d) => (d ? { ...d, opportunities: (d.opportunities ?? []).map((o) => (o.id === id ? j.opportunity : o)) } : d));
  }, []);

  const ownRead = useRef(0);
  const openLink = useCallback((o: Opportunity) => {
    setLinkFor(o);
    // Read fresh at each open, so a post published since shows and a failed read isn't kept; only the latest read lands.
    setOwn(null);
    const n = ++ownRead.current;
    const latest = () => n === ownRead.current;
    // The brand's own recent posts, as the Planner reads them (no AI, nothing published); YouTube follows when it loads.
    fetch("/api/plan/own-posts").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!latest()) return;
      setOwn(j && Array.isArray(j.posts) ? { posts: j.posts, connected: j.connected ?? [], taken: j.taken ?? [] } : { posts: [], connected: [], taken: [] });
      return fetch("/api/plan/own-posts?youtube=1").then((r) => (r.ok ? r.json() : null)).then((y) => { if (latest() && y && Array.isArray(y.posts)) setOwn({ posts: y.posts, connected: y.connected ?? [], taken: y.taken ?? [] }); });
    }).catch(() => { if (latest()) setOwn((cur) => cur ?? { posts: [], connected: [], taken: [] }); });
  }, []);

  const savePosted = useCallback(async (id: string, posted: PlanPosted | null): Promise<boolean | string> => {
    setBusy(`posted:${id}`); setNotice(null);
    const res = await fetch(`/api/autopilot/opportunities/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(posted ? { action: "link_post", posted } : { action: "unlink_post" }) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    setBusy(null);
    // Linking shows its reason in the dialog; unlinking, on the page.
    if (!res || !res.ok) { const why: string = j?.error ?? "That didn't save. Try again."; if (!posted) setNotice(why); return why; }
    setData((d) => (d ? { ...d, opportunities: (d.opportunities ?? []).map((o) => (o.id === id ? j.opportunity : o)) } : d));
    return true;
  }, []);

  const verdict = useCallback(async (clipId: string, v: Verdict | null) => {
    const res = await fetch(`/api/autopilot/clips/${clipId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ verdict: v }) }).catch(() => null);
    if (!res || !res.ok) { setNotice("That didn't save. Try again."); return; }
    setData((d) => (d?.library ? { ...d, library: { ...d.library, clips: d.library.clips.map((c) => (c.clipId === clipId ? { ...c, feedback: v } : c)) } } : d));
  }, []);

  const memory = useCallback(async (kind: "confirm" | "wrong" | "undo", text: string) => {
    await patchSettings({ memory: { [kind]: text } }, `memory:${text}`);
  }, [patchSettings]);

  const openPreview = useCallback(async (c: Clip) => {
    setPreview({ name: c.name, url: null, error: null });
    const res = await fetch(`/api/studio/clips/${c.clipId}`).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    setPreview({ name: c.name, url: res?.ok ? j?.url ?? null : null, error: res?.ok ? null : j?.error ?? "SOCIA couldn't open that clip just now." });
  }, []);

  // ------------------------------------------------------------ add footage ----
  const supabase = useMemo(() => createClient(), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [touch, setTouch] = useState(false);
  useEffect(() => { setTouch(typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches); }, []);
  const uploading = uploads.some((u) => !["done", "duplicate", "error"].includes(u.phase));

  const addFiles = useCallback(async (list: FileList | null) => {
    const files = Array.from(list ?? []).filter(isVideoFile);
    if (!files.length) { setNotice("Choose video clips (MP4 or MOV)."); return; }
    setNotice(null);
    const res = await fetch("/api/autopilot/footage", { method: "POST" }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res || !res.ok || !j?.id) { setNotice(isPlanError(j) ? j.error : j?.error ?? "SOCIA couldn't start the upload. Check your connection and try again."); return; }
    const projectId = j.id as string;
    const entries = files.map((f) => ({ key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, file: f }));
    setUploads((cur) => [...cur.filter((u) => u.phase !== "done" && u.phase !== "duplicate"), ...entries.map<Upload>((e) => ({ key: e.key, name: e.file.name, phase: "reading", progress: 0, note: null, error: null }))]);
    type Patch = Omit<ClipProgress, "phase" | "thumb"> & { phase?: Upload["phase"]; error?: string };
    const patch = (key: string) => (p: Patch) => setUploads((cur) => cur.map((u) => (u.key === key ? { ...u, ...(p.phase ? { phase: p.phase } : {}), ...(p.progress != null ? { progress: p.progress } : {}), ...(p.stageNote !== undefined ? { note: p.stageNote } : {}), ...(p.error ? { error: p.error } : {}) } : u)));
    // The same two steps as the Studio (lib/studioClips/clipUpload.ts); the first frame is not previewed here.
    const progress = (key: string) => ({ thumb: _thumb, ...rest }: ClipProgress) => { void _thumb; if (Object.keys(rest).length) patch(key)(rest); };
    let sent = 0;
    for (const e of entries) {
      try {
        const r = await registerClipFile(e.file, projectId, progress(e.key));
        if (!r.ok) { patch(e.key)("duplicate" in r ? { phase: "duplicate", progress: 1 } : { phase: "error", error: r.planError.error }); continue; }
        await uploadClipFile(supabase, r.reg, progress(e.key));
        patch(e.key)({ phase: "done", progress: 1, stageNote: null });
        sent++;
      } catch (err) {
        patch(e.key)({ phase: "error", error: clipErrCopy(err), stageNote: null });
      }
    }
    if (!sent) return;
    // The same analysis as the Studio's (one footage analysis per batch). If this page closes first, the Autopilot job starts it.
    const u = await fetch(`/api/studio/projects/${projectId}/understand`, { method: "POST" }).catch(() => null);
    const uj = u ? await u.json().catch(() => null) : null;
    if (u && !u.ok && u.status !== 409) setNotice(isPlanError(uj) ? uj.error : uj?.error ?? "Your clips are in. SOCIA couldn't start reading them; it will try again shortly.");
    setReading(true);
    void load();
  }, [supabase, load]);

  // ------------------------------------------------------------------ render ----
  if (loadError && !data) return <ErrorBlock what="Autopilot" onRetry={() => void load()} />;
  if (!data) return <SkeletonStack rows={6} />;
  if (!data.available) return <Unavailable reason="Autopilot isn't included in your plan." />;
  if (data.setup === false) {
    return <Unavailable reason={data.canManage ? data.setupHint ?? "Autopilot isn't set up yet." : "Autopilot isn't set up for this workspace yet. Ask the workspace owner."} />;
  }

  const s = data.settings!;
  const opps = data.opportunities ?? [];
  const ready = opps.filter((o) => o.status === "created");
  const inProgress = opps.filter((o) => ["creating", "ready", "almost", "needs_footage", "low_quality", "failed"].includes(o.status))
    .sort((a, b) => order(a.status) - order(b.status));
  const other = opps.filter((o) => ["covered", "stale", "dismissed"].includes(o.status));
  const lib = data.library!;
  const weeklyCredits = data.costs.video * Math.max(1, s.weeklyMax);
  const suggestedBudget = Math.max(data.costs.video, Math.ceil((weeklyCredits * 52) / 12));
  const off = s.mode === "off";

  const chooseMode = (m: AutopilotMode) => {
    if (m === s.mode) return;
    if (m === "auto_create") { setBudgetDraft(String(s.monthlyCredits || suggestedBudget)); setConfirmAuto(true); return; }
    void patchSettings({ mode: m }, "mode").then((ok) => { if (ok) void load(); });
  };

  return (
    <div className="ap">
      {notice && <p className="ap-notice" role="status">{notice}</p>}

      <Card className="ap-control">
        <CardHeader title="Autopilot" actions={data.canManage ? <Button size="sm" variant="ghost" onClick={() => setPrefsOpen(true)}><SlidersHorizontal size={14} /> Limits and preferences</Button> : null} />
        {data.canManage
          ? <SegmentedControl label="Autopilot mode" options={MODE_OPTIONS} value={s.mode} onChange={chooseMode} />
          : <p className="ap-meta">Mode: {MODE_OPTIONS.find((o) => o.value === s.mode)?.label}. The workspace owner or an admin can change it.</p>}
        <p className="ap-line">{MODE_LINE[s.mode]}</p>
        {s.mode === "auto_create" && (
          <p className="ap-meta">
            {data.usage && data.usage.spentThisMonth != null && data.usage.startedThisWeek != null
              ? `This month: ${n(data.usage.spentThisMonth)} of ${n(s.monthlyCredits)} Autopilot credits. This week: ${data.usage.startedThisWeek} of ${s.weeklyMax} automatic videos.`
              : "SOCIA couldn't read this month's Autopilot use just now. No automatic video starts until it can."}
            {data.usage?.balance != null ? ` Credit balance: ${n(data.usage.balance)}.` : ""}
          </p>
        )}
      </Card>

      <Card className="ap-add">
        <CardHeader title="Add footage" />
        <p className="ap-line">Add clips whenever you film: one or many, on different days. You don&apos;t need a plan or a prompt. SOCIA connects them.</p>
        <div className="ap-row">
          <Button variant="primary" onClick={() => fileInput.current?.click()} disabled={!data.canDraft || uploading}><Upload size={15} /> Add clips</Button>
          {touch && <Button onClick={() => cameraInput.current?.click()} disabled={!data.canDraft || uploading}><Camera size={15} /> Record a clip</Button>}
          <input ref={fileInput} type="file" accept="video/*" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={cameraInput} type="file" accept="video/*" capture="environment" hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
        </div>
        <p className="ap-meta">Reading new clips uses {n(data.costs.analysis)} credits per upload, the same as in Content Studio. Clips you already uploaded are recognised and not read again.</p>
        {uploads.length > 0 && (
          <ul className="ap-uploads">
            {uploads.map((u) => (
              <li key={u.key}>
                <span className="ap-up-name">{u.name}</span>
                <span className={u.phase === "error" ? "ap-err" : "ap-meta"}>{u.phase === "error" ? u.error : u.phase === "duplicate" ? "Already in your footage" : u.phase === "done" ? "Uploaded" : `${u.note ?? "Working"}${u.progress > 0 && u.progress < 1 ? ` ${Math.round(u.progress * 100)}%` : ""}`}</span>
              </li>
            ))}
          </ul>
        )}
        {s.memory.lookIssue && <p className="ap-meta">SOCIA&apos;s last look at your footage didn&apos;t finish, so no ideas came from it. It looks again when your footage changes.</p>}
        {(reading || lib.pending > 0) && <p className="ap-meta" role="status">SOCIA is reading {lib.pending > 0 ? `${lib.pending} new clip${lib.pending === 1 ? "" : "s"}` : "your new clips"}. You can close this page; it carries on.</p>}
        {lib.unread && lib.unread.count > 0 && <UnreadLine unread={lib.unread} credits={data.costs.analysis} />}
        {(lib.notUploaded ?? 0) > 0 && <p className="ap-meta">{lib.notUploaded} clip{lib.notUploaded === 1 ? "" : "s"} didn&apos;t finish uploading, so SOCIA can&apos;t read {lib.notUploaded === 1 ? "it" : "them"}. Add {lib.notUploaded === 1 ? "it" : "them"} again to use {lib.notUploaded === 1 ? "it" : "them"}.</p>}
      </Card>

      <section className="ap-section" aria-labelledby="ap-progress">
        <h2 id="ap-progress" className="ap-h">Videos in progress</h2>
        {off && !inProgress.length ? (
          <Empty>Turn on Suggest or Auto create and SOCIA will start finding videos in your footage.</Empty>
        ) : !inProgress.length ? (
          <Empty>{lib.total ? "SOCIA hasn't found a video in your footage yet. Add a few more clips of the same thing, from start to finish." : "Add footage and SOCIA will find the videos in it."}</Empty>
        ) : (
          <ul className="ap-list">
            {inProgress.map((o) => (
              <OppRow key={o.id} o={o} clips={lib.clips} mode={s.mode} canDraft={Boolean(data.canDraft)} busy={busy} costs={data.costs} onAction={opp} />
            ))}
          </ul>
        )}
        {other.length > 0 && (
          <div className="ap-other">
            <Button size="sm" variant="ghost" onClick={() => setShowOther((v) => !v)} aria-expanded={showOther}>{showOther ? "Hide" : "Show"} dismissed and covered ({other.length})</Button>
            {showOther && (
              <ul className="ap-list">
                {other.map((o) => (
                  <li key={o.id} className="ap-item ap-item--quiet">
                    <div className="ap-item-head"><b>{o.title}</b><StatusPill tone="neutral">{STATUS_LABEL[o.status]}</StatusPill></div>
                    {o.reason && <p className="ap-meta">{o.reason}</p>}
                    {o.status === "dismissed" && data.canDraft && <Button size="sm" variant="ghost" busy={busy === `restore:${o.id}`} onClick={() => void opp(o.id, "restore")}><RotateCcw size={14} /> Bring back</Button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="ap-section" aria-labelledby="ap-ready">
        <h2 id="ap-ready" className="ap-h">Ready for you</h2>
        {!ready.length ? (
          <Empty>{s.mode === "auto_create" ? "Videos SOCIA makes appear here as editable drafts, and you get a notice in SOCIA." : "Videos made from your footage appear here as editable drafts."}</Empty>
        ) : (
          <ul className="ap-list">
            {ready.map((o) => (
              <li key={o.id} className="ap-item">
                <div className="ap-item-head"><b>{o.title}</b><StatusPill tone="positive">Draft</StatusPill></div>
                <p className="ap-meta">{typeLabel(o.kind)} · made {fmtDate(o.updatedAt)}{o.planRef ? ` · from your plan: ${o.planRef.title}` : ""}</p>
                {o.summary && <p className="ap-line">{o.summary}</p>}
                {o.buildId
                  ? <AutopilotVideo oppId={o.id} buildId={o.buildId} projectHref={o.projectId ? projectHref(o.projectId) : null} title={o.title} file={data.videos?.[o.id] ?? null} canDraft={Boolean(data.canDraft)} onKept={() => void load()} />
                  : o.projectId && <div className="ap-row"><Link className="s-btn s-btn--primary s-btn--sm" href={projectHref(o.projectId)}>Open in the editor</Link></div>}
                {o.recommendation && <p className="ap-tip">{o.recommendation}</p>}
                <div className="ap-row">
                  {!data.publishedViaSocia?.includes(o.id) && !o.posted && data.canDraft && (o.planRef
                    ? <Link className="s-btn s-btn--ghost s-btn--sm" href="/plan">Posted it? Mark it in the Planner</Link>
                    : <Button size="sm" variant="ghost" onClick={() => openLink(o)}>Posted it outside SOCIA? Link the post</Button>)}
                </div>
                <PostedLine o={o} viaSocia={Boolean(data.publishedViaSocia?.includes(o.id))} canDraft={Boolean(data.canDraft)} busy={busy === `posted:${o.id}`} onUnlink={() => void savePosted(o.id, null)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <PostedDialog
        open={linkFor != null}
        plan={{ title: linkFor?.title ?? "", hook: linkFor?.hook ?? "", concept: linkFor?.summary ?? undefined, day: "" }}
        own={own ? { posts: own.posts, connected: own.connected, taken: new Set([...own.taken, ...opps.filter((x) => x.id !== linkFor?.id && x.posted?.source === "platform").map((x) => postKey({ platform: x.posted!.platform, mediaId: x.posted!.mediaId }))]) } : null}
        plannedAt={linkFor?.updatedAt ? new Date(linkFor.updatedAt) : null}
        scheduledFor={null}
        onClose={() => setLinkFor(null)}
        onConfirm={(posted) => (linkFor ? savePosted(linkFor.id, posted) : Promise.resolve(false))}
      />

      <section className="ap-section" aria-labelledby="ap-footage">
        <div className="ap-section-head">
          <h2 id="ap-footage" className="ap-h">Your footage</h2>
          <span className="ap-meta">{lib.total} clip{lib.total === 1 ? "" : "s"}</span>
        </div>
        <form className="ap-search" role="search" onSubmit={(e) => { e.preventDefault(); void load(query); }}>
          <Search size={15} aria-hidden />
          <Input aria-label="Search your footage" placeholder="Search what was filmed or said: dough, oven, close-up" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <Button size="sm" variant="ghost" onClick={() => { setQuery(""); void load(""); }}>Clear</Button>}
        </form>
        {!lib.clips.length ? (
          <Empty>{lib.query ? "No clip matches that. Try another word." : "No footage yet. Add clips above, or use the clips you uploaded in Content Studio: they appear here once SOCIA has read them."}</Empty>
        ) : (
          <ul className="ap-clips">
            {lib.clips.map((c) => (
              <li key={c.clipId} className="ap-clip">
                <button type="button" className="ap-thumb" onClick={() => void openPreview(c)} aria-label={`Play ${c.name}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.thumb ? <img src={c.thumb} alt="" loading="lazy" /> : <span className="ap-thumb-none" aria-hidden />}
                  <span className="ap-play" aria-hidden><Play size={14} /></span>
                  <span className="ap-dur">{fmtSec(c.durationSec)}</span>
                </button>
                <div className="ap-clip-body">
                  <b className="ap-clip-title">{c.subject}</b>
                  <span className="ap-meta">{c.action}</span>
                  <span className="ap-chips">
                    {c.hook && <StatusPill tone="outline">Good opener</StatusPill>}
                    {c.speech.present && <StatusPill tone="outline">Speech</StatusPill>}
                    {c.quality !== "good" && <StatusPill tone={c.quality === "poor" ? "warning" : "neutral"}>{c.quality === "poor" ? "Weak picture" : "Fixable picture or sound"}</StatusPill>}
                    {c.usedIn > 0 && <StatusPill tone="neutral">In {c.usedIn} video{c.usedIn === 1 ? "" : "s"}</StatusPill>}
                  </span>
                  {data.canDraft && (
                    <Select aria-label={`Your verdict on ${c.name}`} value={c.feedback ?? ""} onChange={(e) => void verdict(c.clipId, (e.target.value || null) as Verdict | null)}>
                      <option value="">No verdict</option>
                      <option value="good">Good shot</option>
                      <option value="weak">Weak shot: prefer others</option>
                      <option value="skip">Don&apos;t use in Autopilot</option>
                    </Select>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card className="ap-memory">
        <CardHeader title="What SOCIA has read about your business" />
        <p className="ap-meta">From your footage only. SOCIA never names a person, product or place unless your clips or you say it. Correct anything that&apos;s wrong and it won&apos;t be assumed again.</p>
        {!s.memory.inferred.length && !s.memory.confirmed.length ? (
          <p className="ap-line">{off ? "Turn on Autopilot and SOCIA will start noting what your footage shows." : "Nothing yet. This fills in as SOCIA looks at your footage."}</p>
        ) : (
          <ul className="ap-mem">
            {s.memory.confirmed.map((t) => (
              <li key={`c:${t}`}><span>{t}</span><StatusPill tone="positive">You confirmed</StatusPill>{data.canManage && <Button size="sm" variant="ghost" onClick={() => void memory("undo", t)}>Undo</Button>}</li>
            ))}
            {s.memory.inferred.filter((m) => !s.memory.confirmed.some((c) => c.toLowerCase() === m.text.toLowerCase())).map((m) => (
              <li key={`i:${m.text}`}>
                <span>{m.text}</span>
                <span className="ap-meta">seen in {m.clips} clip{m.clips === 1 ? "" : "s"}</span>
                {data.canManage && <>
                  <Button size="sm" variant="ghost" busy={busy === `memory:${m.text}`} onClick={() => void memory("confirm", m.text)}><Check size={14} /> Right</Button>
                  <Button size="sm" variant="ghost" onClick={() => void memory("wrong", m.text)}><X size={14} /> Not right</Button>
                </>}
              </li>
            ))}
          </ul>
        )}
        {s.memory.wrong.length > 0 && <p className="ap-meta">You said these are wrong: {s.memory.wrong.join("; ")}.</p>}
        {s.memory.results.length > 0 && (
          <>
            <p className="ap-line">How Autopilot&apos;s published videos have done</p>
            <ul className="ap-mem">{s.memory.results.map((t) => <li key={`r:${t}`}><span>{t}</span></li>)}</ul>
            <p className="ap-meta">Measured once each post settled, against your own posts. A few posts show a pattern, not a rule. SOCIA leans towards what has worked and still follows your choices.</p>
          </>
        )}
      </Card>

      <ConfirmDialog
        open={confirmAuto}
        onOpenChange={setConfirmAuto}
        title="Turn on Auto create?"
        confirmLabel="Turn on Auto create"
        busy={busy === "mode"}
        onConfirm={async () => {
          const budget = Math.max(0, Math.round(Number(budgetDraft) || 0));
          const ok = await patchSettings({ mode: "auto_create", monthlyCredits: budget }, "mode");
          if (ok) { setConfirmAuto(false); void load(); }
        }}
        body={(
          <div className="ap-confirm">
            <p>When your footage covers a whole video, SOCIA makes it as an editable draft and tells you. It never posts anything.</p>
            <p>Each automatic video uses {n(data.costs.video)} credits from your monthly balance, the same as making a video from a prompt. At up to {s.weeklyMax} a week, that is about {n(Math.ceil(weeklyCredits * 52 / 12))} credits in a typical month. The budget below is the firm limit.</p>
            <Field label="Most credits Autopilot may use this month" hint="It stops making videos when this is reached and tells you. You can change it any time.">
              <Input type="number" min={0} inputMode="numeric" value={budgetDraft} onChange={(e) => setBudgetDraft(e.target.value)} />
            </Field>
          </div>
        )}
      />

      <Drawer open={prefsOpen} onOpenChange={setPrefsOpen} title="Limits and preferences">
        <Prefs s={s} costs={data.costs} emailOn={Boolean(data.emailOn)} onSave={async (body) => { if (await patchSettings(body, "prefs")) { setPrefsOpen(false); void load(); } }} busy={busy === "prefs"} />
      </Drawer>

      <Dialog open={Boolean(preview)} onOpenChange={(o) => { if (!o) setPreview(null); }} title={preview?.name ?? "Clip"} width={420}>
        {preview?.error ? <p className="ap-err">{preview.error}</p> : preview?.url ? <video className="ap-video" src={preview.url} controls playsInline autoPlay /> : <SkeletonStack rows={3} />}
      </Dialog>
    </div>
  );
}

const ORDER: OppStatus[] = ["creating", "ready", "almost", "failed", "needs_footage", "low_quality"];
const order = (st: OppStatus) => { const i = ORDER.indexOf(st); return i < 0 ? 99 : i; };

function OppRow({ o, clips, mode, canDraft, busy, costs, onAction }: { o: Opportunity; clips: Clip[]; mode: AutopilotMode; canDraft: boolean; busy: string | null; costs: { video: number }; onAction: (id: string, a: "dismiss" | "restore" | "make") => void }) {
  const byId = new Map(clips.map((c) => [c.clipId, c] as const));
  const shots = o.beats.map((b) => ({ ...b, clip: byId.get(b.clipId) })).filter((b) => b.clip);
  return (
    <li className="ap-item">
      <div className="ap-item-head"><b>{o.title}</b><StatusPill tone={TONE[o.status] ?? "neutral"}>{STATUS_LABEL[o.status]}</StatusPill></div>
      <p className="ap-meta">{typeLabel(o.kind)} · {o.clipIds.length} clip{o.clipIds.length === 1 ? "" : "s"}{o.planRef ? ` · matches your plan: ${o.planRef.title}` : ""}</p>
      {o.summary && <p className="ap-line">{o.summary}</p>}
      {o.recommendation && (o.status === "almost" || o.status === "needs_footage" || o.status === "low_quality") && <p className="ap-tip">{o.recommendation}</p>}
      {o.status === "ready" && mode === "auto_create" && <p className="ap-meta">Next in line. SOCIA makes it within your weekly and monthly limits.</p>}
      {o.status === "failed" && <p className="ap-err">{o.lastError ?? "It didn't come out."}</p>}
      {o.status === "ready" && o.lastError && <p className="ap-err">{o.lastError}</p>}
      {shots.length > 0 && (
        <ol className="ap-beats" aria-label="The shots it uses">
          {shots.map((b, i) => <li key={i}><span className="ap-beat-role">{b.role === "hook" ? "Opening" : b.role === "payoff" ? "Ending" : b.role === "talk" ? "Talking" : b.role === "broll" ? "Cutaway" : "Step"}</span> {b.label || b.clip!.subject} <span className="ap-meta">({b.clip!.subject}, {Math.round(b.start)} to {Math.round(b.end)} sec)</span></li>)}
        </ol>
      )}
      {canDraft && o.status !== "creating" && (
        <div className="ap-row">
          {(o.status === "ready" || o.status === "failed") && mode === "off" && <p className="ap-meta">Turn on Suggest or Auto create to make it.</p>}
          {(o.status === "ready" || o.status === "failed") && mode !== "off" && <Button size="sm" variant="primary" busy={busy === `make:${o.id}`} onClick={() => onAction(o.id, "make")}>Make this video ({costs.video} credits)</Button>}
          <Button size="sm" variant="ghost" busy={busy === `dismiss:${o.id}`} onClick={() => onAction(o.id, "dismiss")}>Dismiss</Button>
        </div>
      )}
    </li>
  );
}

function Prefs({ s, costs, emailOn, onSave, busy }: { s: AutopilotSettings; costs: { video: number }; emailOn: boolean; onSave: (body: Record<string, unknown>) => void; busy: boolean }) {
  const [weekly, setWeekly] = useState(String(s.weeklyMax));
  const [budget, setBudget] = useState(String(s.monthlyCredits));
  const [types, setTypes] = useState<string[]>(s.contentTypes);
  const [platforms, setPlatforms] = useState<string[]>(s.platforms);
  const [notify, setNotify] = useState(s.notify);
  const [reuse, setReuse] = useState(s.reuse);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <form className="ap-prefs" onSubmit={(e) => { e.preventDefault(); onSave({ weeklyMax: Number(weekly), monthlyCredits: Number(budget), contentTypes: types, platforms, notify, reuse }); }}>
      <Field label="Automatic videos a week, at most" hint={`Each uses ${costs.video} credits.`}>
        <Input type="number" min={0} max={14} inputMode="numeric" value={weekly} onChange={(e) => setWeekly(e.target.value)} />
      </Field>
      <Field label="Autopilot credits a month, at most" hint="Only automatic videos count. It stops and tells you when this is reached.">
        <Input type="number" min={0} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
      </Field>
      <fieldset className="ap-fieldset">
        <legend>Kinds of video you want</legend>
        <p className="ap-meta">None ticked: any kind your footage suits.</p>
        {CONTENT_TYPES.map((t) => <Checkbox key={t.id} label={t.label} checked={types.includes(t.id)} onChange={() => setTypes((l) => toggle(l, t.id))} />)}
      </fieldset>
      <fieldset className="ap-fieldset">
        <legend>Where they go</legend>
        {(["instagram", "tiktok", "youtube", "facebook"] as const).map((p) => <Checkbox key={p} label={{ instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube Shorts", facebook: "Facebook" }[p]} checked={platforms.includes(p)} onChange={() => setPlatforms((l) => toggle(l, p))} />)}
      </fieldset>
      <Field label="Using a clip again">
        <Select value={reuse} onChange={(e) => setReuse(e.target.value === "never" ? "never" : "new_concepts")}>
          <option value="new_concepts">Only in a clearly different video</option>
          <option value="never">Never: each clip in one video</option>
        </Select>
      </Field>
      <fieldset className="ap-fieldset">
        <legend>Tell me in SOCIA when</legend>
        <div className="ap-switch"><Switch checked={notify.ready} onCheckedChange={(v) => setNotify({ ...notify, ready: v })} label="A video is ready" /> A video is ready</div>
        <div className="ap-switch"><Switch checked={notify.missing} onCheckedChange={(v) => setNotify({ ...notify, missing: v })} label="One shot is missing" /> One shot is missing</div>
        <div className="ap-switch"><Switch checked={notify.budget} onCheckedChange={(v) => setNotify({ ...notify, budget: v })} label="A limit is reached" /> A limit is reached</div>
        <div className="ap-switch"><Switch checked={notify.failed} onCheckedChange={(v) => setNotify({ ...notify, failed: v })} label="Something fails" /> Something fails</div>
        {emailOn
          ? <div className="ap-switch"><Switch checked={notify.email} onCheckedChange={(v) => setNotify({ ...notify, email: v })} label="Also by email, to the account owner" /> Also by email, to the account owner&apos;s address</div>
          : <p className="ap-meta">Notices appear in the bell in SOCIA. Autopilot doesn&apos;t send email or phone notifications.</p>}
      </fieldset>
      <Button type="submit" variant="primary" busy={busy}>Save</Button>
    </form>
  );
}

/** Clips that were uploaded and not read: says so, and where to read them again (only what is known, never a guessed reason). */
function UnreadLine({ unread, credits }: { unread: { count: number; projects: { id: string; count: number; failed: boolean; error: string | null; next: "again" | "start" | "stopped" }[] }; credits: number }) {
  const first = unread.projects[0];
  const one = unread.count === 1;
  const it = one ? "it" : "them";
  const which = unread.projects.length > 1 ? "the project with the most of them" : "the project";
  const href = `/studio?mode=clips&project=${encodeURIComponent(first.id)}`;
  return (
    <p className="ap-meta">
      {unread.count} clip{one ? " wasn't" : "s weren't"} read, so Autopilot can&apos;t use {it} yet. Nothing reads {it} again on its own.
      {first.failed && first.error ? ` Content Studio says: ${first.error}` : ""}{" "}
      {first.next === "stopped"
        ? <>SOCIA&apos;s reading of {which} stopped partway. <Link href={href}>Open it in Content Studio</Link>, then choose Read again</>
        : <><Link href={href}>Open {which} in Content Studio</Link>{first.next === "again" ? ", choose Add more clips, then Understand again" : ", then choose Understand this footage"}</>}
      {" "}({n(credits)} credits per batch).
      {unread.projects.length > 1 ? ` They are in ${unread.projects.length} projects.` : ""}
    </p>
  );
}

/** Where a made draft went: published through SOCIA, or the post the person linked (counted, or reported only). */
function PostedLine({ o, viaSocia, canDraft, busy, onUnlink }: { o: Opportunity; viaSocia: boolean; canDraft: boolean; busy: boolean; onUnlink: () => void }) {
  const p = o.posted;
  if (viaSocia && !p) return <p className="ap-meta">Published through SOCIA. Its results are read from there.</p>;
  if (!p) return null;
  const where = p.platform ? PLATFORM_WORD[p.platform] : "outside SOCIA";
  const when = p.publishedAt ? `, ${fmtDate(p.publishedAt)}` : "";
  return (
    <p className="ap-meta">
      {viaSocia ? "Published through SOCIA, so its results are read from there, not from this link. " : ""}
      {p.source === "platform" ? `Linked to your ${where} post${when}. Its results count once they settle.` : `Marked as posted ${p.platform ? `on ${where}` : "outside SOCIA"}, as reported by you. Reported posts have no results.`}
      {p.url && <> <a href={p.url} target="_blank" rel="noopener noreferrer">Open the post</a></>}
      {canDraft && <> <Button size="sm" variant="ghost" busy={busy} onClick={onUnlink}>Unlink</Button></>}
    </p>
  );
}
