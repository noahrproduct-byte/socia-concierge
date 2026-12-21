"use client";

// Help me make a video (the Planner's Content ideas): a workspace in place of the
// weekly plan, which stays as it is underneath. The person describes the video;
// SOCIA finds real videos that made a similar idea work and offers two or three
// directions (one staged request); the person picks references and a
// direction; SOCIA writes the production plan (a second request), which they
// edit freely or change one part at a time; then Make this video hands it to the
// video editor with the chosen Reel as its reference. Kept in this browser, per
// brand, so leaving and coming back finds it as it was and switching brands never
// shows another brand's research (lib/videoWorkspace.ts workspaceStoreKey).
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Copy, Loader2, Search, Video } from "lucide-react";
import { Learned, RefRow, ResearchProgress, SourcesLine } from "./VideoResearch";
import PlanView from "./PlanView";
import GuidedShots from "./GuidedShots";
import type { PlanBeat } from "@/lib/schema";
import type { PlanItem } from "@/lib/planItems";
import "./video-workspace.css";
import { actionCredits } from "@/lib/credits/config";
import { handFiles } from "@/lib/studioClips/handoff";
import { planFromWorkspace, type CreativePlan } from "@/lib/studioClips/creativePlan";

import { servedVideoOf } from "@/lib/studioClips/referenceSource";
import { cleanBeats } from "@/lib/planItems";
import { findVideoPost, filmingDifficulty, briefText, editorHandoffOf, keptChecks, planItemOf, planSeconds, sanitizePlan, PLAN_CHANGES, workspaceStoreKey, type PlanChange, type WsPlan, type WsResearch } from "@/lib/videoWorkspace";

/** Keys kept before: v1 was shared by every brand (2026-12-01); v2 held research without timelines (2026-12-02). Cleared. */
const OLD_STORES = ["socia.videoWorkspace.v1"];
const OLD_PREFIX = "socia.videoWorkspace.v2.";
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CHANGE_LABEL: Record<PlanChange, string> = { hook: "Improve the hook", script: "Rewrite the script", engaging: "More engaging", cinematic: "More cinematic", simpler: "Simplify filming", shorter: "Shorten it" };

/** `checks`: the plan's checklist ticks (PlanView), kept with it; a new or rewritten plan starts with none. */
/** `postId`: the weekly plan post this video is filmed on, once the customer starts filming (created once, never twice). */
type Saved = { idea: string; research: WsResearch | null; picked: string[]; chosen: string | null; plan: WsPlan | null; checks?: string[]; postId?: string | null };


/** An example of a video idea in the business's own world, so the box never shows the same line to everyone. */
export function ideaExample(niche: string | null): string {
  const n = (niche ?? "").toLowerCase();
  if (/food|restaurant|pizza|cafe|bakery/.test(n)) return "I want to show how we make our signature pizza, from dough to the first slice.";
  if (/tech|software|app|saas|business/.test(n)) return "I want to show all the features of my app in under 45 seconds.";
  if (/fitness|health|gym/.test(n)) return "I want a fast video of one workout that anyone can do at home.";
  if (/beauty|skin|hair|salon/.test(n)) return "I want a before and after of one client's transformation.";
  if (/fashion|style|clothing/.test(n)) return "I want to style one piece three different ways.";
  return "Describe the video you want to make, even if it's just a rough idea.";
}

/** The workspace plan in the editor's shape (planFromWorkspace), with what it doesn't carry: the storyline, voiceover,
 * caption, each shot's angle and move, and the Reels the person picked as references. */
function basePlanOf(p: WsPlan, refs: { url: string; creator: string; platform: string; format: string }[]): CreativePlan | null {
  const plan = planFromWorkspace(p);
  if (!plan) return null;
  return {
    ...plan,
    ...(p.direction ? { storyline: p.direction } : {}), ...(p.voiceover ? { voiceover: p.voiceover } : {}), ...(p.caption ? { caption: p.caption } : {}),
    beats: plan.beats.map((b) => { const x = p.shots.find((s) => s.from === b.from && s.to === b.to); return { ...b, ...(x?.angle ? { angle: x.angle } : {}), ...(x?.move ? { move: x.move } : {}) }; }),
    ...(refs.length ? { references: refs.slice(0, 5).map((r) => ({ name: `${r.creator} ${r.format}`.trim(), url: r.url, creator: r.creator, platform: r.platform })) } : {}),
  };
}

export default function VideoWorkspace({ onBack, niche, brandKey, planId, planItems, onPlanSaved }: {
  onBack: () => void; niche: string | null;
  /** the brand this is for (owner and Brand Workspace): what is kept in this browser is kept per brand */
  brandKey: string;
  /** the weekly plan the idea can be added to; null when there is none yet */
  planId: string | null; planItems: unknown[] | null;
  onPlanSaved?: (items: unknown[]) => void;
}) {
  const router = useRouter();
  const [s, setS] = useState<Saved>({ idea: "", research: null, picked: [], chosen: null, plan: null });
  const [busy, setBusy] = useState<"research" | "plan" | "film" | PlanChange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** The research stages that have started, as the server streams them. */
  const [stages, setStages] = useState<string[]>([]);
  const [day, setDay] = useState("Friday");
  const cost = actionCredits("content_ideas");

  // Back where it was: what was researched and planned for this brand stays in this browser. Nothing is written until
  // this brand's own copy has been read, so switching brands never saves one brand's work under another's key.
  const [loaded, setLoaded] = useState<string | null>(null);
  /** Asking a different question after ideas came back. */
  const [editing, setEditing] = useState(false);
  /** Clips are uploading in the workspace: leaving waits until they finish, so nothing is saved late. */
  const [uploading, setUploading] = useState(false);
  /** The shot the workspace shows. */
  const [seg, setSeg] = useState(0);
  /** The idea whose research came back free (kept from earlier); the note shows only while the box still says it. */
  const [cachedFor, setCachedFor] = useState<string | null>(null);
  // The brand the screen is showing now: an answer for a brand the person has since switched away from is dropped.
  const brandNow = useRef(brandKey);
  brandNow.current = brandKey;
  useEffect(() => {
    let v: Saved | null = null;
    try { OLD_STORES.forEach((k) => window.localStorage.removeItem(k)); window.localStorage.removeItem(`${OLD_PREFIX}${brandKey}`); const raw = window.localStorage.getItem(workspaceStoreKey(brandKey)); if (raw) v = JSON.parse(raw) as Saved; } catch { /* none */ }
    // A plan kept from before a change to its shape (2026-12-05: ops, recording, captions, graphics) is read through
    // the sanitizer, like anything from outside, so it opens with the new parts empty.
    if (v) v = { ...v, plan: v.plan ? sanitizePlan(v.plan) : null, checks: Array.isArray(v.checks) ? v.checks.filter((k): k is string => typeof k === "string") : [] };
    setS(v ?? { idea: "", research: null, picked: [], chosen: null, plan: null });
    setCachedFor(null); setBusy(null); setError(null); setNote(null); setStages([]);
    setLoaded(brandKey);
  }, [brandKey]);
  useEffect(() => { if (loaded !== brandKey) return; try { window.localStorage.setItem(workspaceStoreKey(brandKey), JSON.stringify(s)); } catch { /* not kept */ } }, [s, loaded, brandKey]);

  const refs = useMemo(() => s.research?.refs ?? [], [s.research]);
  const picked = useMemo(() => refs.filter((r) => s.picked.includes(r.key)), [refs, s.picked]);
  const chosen = s.research?.directions.find((d) => d.id === s.chosen) ?? null;
  /** Choosing an idea opens its workspace; a different idea starts its plan afresh, the same one keeps it. */
  const choose = (id: string) => setS((x) => (x.chosen === id ? { ...x, chosen: id } : { ...x, chosen: id, plan: null, postId: null }));
  const secs = (v: number) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, "0")}`;

  const call = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/plan/video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as Record<string, unknown> | null) : null;
    if (!res?.ok || !j) throw new Error(typeof j?.error === "string" ? j.error : "SOCIA couldn't be reached. Check your connection and try again.");
    return j;
  };
  const research = async (fresh = false) => {
    if (busy || s.idea.trim().length < 6) return;
    const forBrand = brandKey;
    setBusy("research"); setError(null); setNote(null); setStages([]);
    try {
      const res = await fetch("/api/plan/video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step: "research", idea: s.idea, ...(fresh ? { fresh: true } : {}) }) }).catch(() => null);
      if (!res) throw new Error("SOCIA couldn't be reached. Check your connection and try again.");
      let j: Record<string, unknown> | null = null;
      if (!/ndjson/.test(res.headers.get("content-type") ?? "")) {
        // Kept research, a refusal (credits, limits) or an error: one JSON answer.
        j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok || !j || typeof j.error === "string") throw new Error(typeof j?.error === "string" ? j.error : "SOCIA couldn't research that just now. Try again.");
      } else {
        // Fresh research: each real stage as it starts, then the result.
        const reader = res.body!.getReader();
        const lost = () => new Error("The connection dropped during the research. Try again: if it had finished, asking again is free.");
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read().catch(() => { throw lost(); });
          buf += dec.decode(value ?? new Uint8Array(), { stream: !done });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
            if (!line) continue;
            let m: { stage?: string; done?: Record<string, unknown>; error?: string };
            try { m = JSON.parse(line); } catch { throw new Error("SOCIA's answer came back garbled. Try again."); }
            if (m.stage && brandNow.current === forBrand) setStages((x) => [...x, m.stage!]);
            if (m.error) throw new Error(m.error);
            if (m.done) j = m.done;
          }
          if (done) break;
        }
        if (!j) throw new Error("The research stopped before it finished. Try again; if it was counted, it shows in your credits under Settings, Plan & Billing.");
      }
      if (brandNow.current !== forBrand) return;
      setCachedFor(j.cached === true ? s.idea : null);
      const r: WsResearch = { refs: (j.refs ?? []) as WsResearch["refs"], learned: (j.learned ?? []) as WsResearch["learned"], directions: (j.directions ?? []) as WsResearch["directions"], note: (j.note as string | null) ?? null, sources: (j.sources as WsResearch["sources"]) ?? null };
      setEditing(false);
      setS((x) => ({ ...x, research: r, picked: r.refs.filter((y) => y.kind !== "inspiration").slice(0, 1).map((y) => y.key), chosen: null, plan: null, postId: null }));
    } catch (e) { if (brandNow.current === forBrand) setError((e as Error).message); } finally { if (brandNow.current === forBrand) { setBusy(null); setStages([]); } }
  };
  const plan = async (change: PlanChange | null) => {
    if (busy || !chosen) return;
    const forBrand = brandKey;
    setBusy(change ?? "plan"); setError(null); setNote(null);
    try {
      const j = await call({ step: "plan", idea: s.idea, direction: chosen, refs: picked, ...(change && s.plan ? { change, current: s.plan } : {}) });
      if (brandNow.current !== forBrand) return;
      const next = sanitizePlan(j.plan);
      if (!next) throw new Error("SOCIA's plan came back incomplete. Try again.");
      // Ticks stay on the shots a change kept; ticks on shots it rewrote go, and the person is told.
      const was = s.checks ?? [];
      const kept = keptChecks(was, next);
      setS((x) => ({ ...x, plan: next, checks: kept, ...(change ? {} : { postId: null }) }));
      if (was.length > kept.length) setNote(`${was.length - kept.length === 1 ? "One checklist tick was" : `${was.length - kept.length} checklist ticks were`} for a part this change rewrote, so ${was.length - kept.length === 1 ? "it was" : "they were"} cleared.`);
    } catch (e) { if (brandNow.current === forBrand) setError((e as Error).message); } finally { if (brandNow.current === forBrand) setBusy(null); }
  };
  const edit = (patch: Partial<WsPlan>) => setS((x) => (x.plan ? { ...x, plan: { ...x.plan, ...patch } } : x));

  const makeIt = () => {
    if (!s.plan) return;
    // The chosen Reel goes to the editor's reference slot when its file can be served; the prompt never carries its link or numbers.
    const ref = picked.find((r) => r.platform === "instagram" && servedVideoOf(r));
    const reference = ref ? { url: servedVideoOf(ref)!, name: `${ref.creator} ${ref.format}.mp4` } : undefined;
    // The person's idea goes as their own words; SOCIA's plan as SOCIA's guidance (docs/editor/CREATIVE_DECISIONS.md).
    const { prompt, guide } = editorHandoffOf(s.plan, s.idea);
    // The plan also goes as data (creativePlan.ts), so the editor holds the cut to each shot, not only to a note.
    const creativePlan = planFromWorkspace(s.plan);
    handFiles("edit", [], { ...(prompt ? { prompt, theirs: true } : {}), guide, ...(creativePlan ? { creativePlan } : {}), ...(reference ? { reference } : {}) });
    router.push("/studio?mode=edit");
  };
  // The weekly plan post this video is filmed on, found by its id (kept with the workspace in this browser).
  const items = (planItems ?? []) as PlanItem[];
  const post = findVideoPost(items, s.postId ?? null, null);
  // The latest list, for saves that finish after a long upload: they change only their own post and never put back
  // an older copy of the rest of the plan.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  /** Why the last save was refused on purpose, shown instead of "try again". */
  const refusal = useRef<string | null>(null);
  /** Saves the weekly plan, as the Planner does, and passes the saved list (with the server's post ids) up. */
  const saveList = async (next: unknown[]): Promise<PlanItem[] | null> => {
    if (!planId) return null;
    const res = await fetch("/api/plans", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan: next }) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as { plan?: { data?: { weeklyPlan?: PlanItem[] } }; error?: string; refusedPlan?: boolean; kept?: boolean } | null) : null;
    // Refused on purpose (a Member can't change the plan, lib/planEditRole.ts): say why, and show the plan as saved.
    // Footage the save carried and kept still counts as saved.
    if (res?.status === 403 && j?.refusedPlan) {
      refusal.current = j.error ?? null;
      if (j.plan?.data?.weeklyPlan) onPlanSaved?.(j.plan.data.weeklyPlan);
      return j.kept && j.plan?.data?.weeklyPlan ? j.plan.data.weeklyPlan : null;
    }
    if (!res?.ok) return null;
    const saved = (j?.plan?.data?.weeklyPlan ?? next) as PlanItem[];
    onPlanSaved?.(saved);
    return saved;
  };
  /**
   * The post for this video, made once (Start filming, or Save for later): an existing one is used, by id or, for a
   * workspace kept from before, by the same own video's title. Never two.
   */
  const ensurePost = async (): Promise<PlanItem | null> => {
    if (!s.plan || !planId) return null;
    const latest = itemsRef.current;
    const found = findVideoPost(latest, s.postId ?? null, null) ?? findVideoPost(latest, null, s.plan.title);
    if (found?.id) { setS((x) => ({ ...x, postId: found.id })); return found; }
    const saved = await saveList([...latest, planItemOf(s.plan, day, s.idea)]);
    const created = saved?.[saved.length - 1];
    if (!created?.id) return null;
    setS((x) => ({ ...x, postId: created.id }));
    return created;
  };
  const startFilming = async () => {
    if (busy) return;
    setBusy("film"); setError(null); setNote(null); refusal.current = null;
    const p = await ensurePost();
    setBusy(null);
    if (!p) setError(refusal.current ?? "SOCIA couldn't start filming just now. Try again.");
  };
  const addToPlan = async () => {
    if (busy) return;
    setBusy("film"); setError(null); setNote(null); refusal.current = null;
    const p = await ensurePost();
    setBusy(null);
    if (!p) { setError(refusal.current ?? "SOCIA couldn't add it to your weekly plan just now. Try again."); return; }
    setNote(`In your weekly plan on ${p.day}. Film it here now, or come back to it from the Planner.`);
  };
  /** Footage and takes are saved to this video's post only, onto the latest plan list. */
  const savePost = async (patch: { beats?: PlanBeat[]; footage?: string; built?: { project: string; clips: string[] } }): Promise<boolean> => {
    const id = post?.id;
    if (!id) return false;
    const next = itemsRef.current.map((i) => (i.id === id ? { ...i, ...patch } : i));
    return (await saveList(next)) != null;
  };
  // A post saved while posts kept only four shots gets the rest of its plan's shots, once; its footage stays on the
  // shots it was filmed for. Only when the saved shots are the plan's first ones, in the same order and times.
  const healed = useRef<string | null>(null);
  useEffect(() => {
    if (!post?.id || !s.plan || healed.current === post.id) return;
    // The plan's shots as the post saves them (whole seconds, any it can't keep left out), so the two compare.
    const want = cleanBeats(planItemOf(s.plan, post.day).beats) ?? [];
    const have = post.beats ?? [];
    if (have.length < 2 || have.length >= want.length) return;
    if (!have.every((b, k) => b.from === want[k].from && b.to === want[k].to)) return;
    healed.current = post.id;
    void savePost({ beats: [...have, ...want.slice(have.length)] });
  });
  const copy = async () => { if (!s.plan) return; try { await navigator.clipboard.writeText(briefText(s.plan)); setNote("Filming brief copied."); } catch { setNote("Couldn't copy. Select the plan and copy it."); } };
  // Until this brand's own copy is read, nothing of the previous brand is shown, not even for one frame.
  const showing = loaded === brandKey;
  const reset = () => { setS({ idea: "", research: null, picked: [], chosen: null, plan: null, postId: null }); setError(null); setNote(null); };

  if (!showing) return <section className="vw" aria-busy="true" />;

  // Four stages, one at a time (Noah, 2026-12-11: simple by default): ask, searching, three ideas, the workspace.
  const hasIdeas = Boolean(s.research && s.research.directions.length);
  const inWorkspace = Boolean(chosen && s.research && !editing);
  const stage: "ask" | "searching" | "ideas" | "workspace" =
    busy === "research" ? "searching" : inWorkspace ? "workspace" : hasIdeas && !editing ? "ideas" : "ask";
  const steps = ["Choose idea", "Film", "Review video"];
  // In the workspace the idea is chosen; filming (the plan, then the footage) is where the person is; the video is reviewed in the editor.
  const stepNow = 1;

  const ask = (
    <form className="vw-ask vw-ask-simple" onSubmit={(e) => { e.preventDefault(); void research(); }}>
      <label htmlFor="vw-idea" className="vw-question">What video do you want to make?</label>
      <textarea id="vw-idea" rows={3} maxLength={800} value={s.idea} disabled={Boolean(busy)} placeholder={ideaExample(niche)} onChange={(e) => setS((x) => ({ ...x, idea: e.target.value }))} />
      <div className="vw-row">
        <button type="submit" className="ov-btn primary" disabled={Boolean(busy) || s.idea.trim().length < 6}>
          <Search size={14} aria-hidden /> Find video ideas
        </button>
        <small className="vw-cost">{cost} credits. Free to try again for the same idea within a day.</small>
      </div>
      {cachedFor != null && cachedFor === s.idea && s.research && !busy && (
        <p className="vw-muted" role="status">Your ideas for this, from the last day. Nothing was counted.</p>
      )}
    </form>
  );

  const searching = (
    <section className="vw-searching" aria-live="polite" aria-label="Finding video ideas">
      <h3>Finding video ideas</h3>
      {stages.length > 0 ? <ResearchProgress stages={stages} /> : <p className="vw-muted">Starting…</p>}
    </section>
  );

  // The three ideas: a title, what happens, how long, the format, how hard to film, one action. The research behind
  // them (videos, what they teach, sources) waits behind "Why this idea?".
  const R = s.research;
  const ideas = R ? (
    <section className="vw-ideas" aria-labelledby="vw-ideas-h">
      <div className="vw-ideas-head">
        <h3 id="vw-ideas-h">Pick one idea</h3>
        <button type="button" className="ov-btn ghost small" onClick={() => setEditing(true)}>Change my question</button>
      </div>
      <ul className="vw-idea-cards">
        {R.directions.slice(0, 3).map((d) => {
          const total = d.segments.length ? d.segments[d.segments.length - 1].to : d.seconds;
          const diff = filmingDifficulty(d);
          const recommended = d.recommended && refs.length > 0;
          return (
            <li key={d.id}>
              <article className={`vw-idea${recommended ? " is-recommended" : ""}`}>
                {recommended && <span className="vw-idea-flag">Recommended</span>}
                <h4>{d.title}</h4>
                <p>{d.concept}</p>
                <dl>
                  <div><dt>Length</dt><dd>About {Math.round(total)} seconds</dd></div>
                  <div><dt>Format</dt><dd>Vertical video, filmed on your phone</dd></div>
                  <div><dt>Filming</dt><dd>{diff}</dd></div>
                </dl>
                <button type="button" className="ov-btn primary" onClick={() => choose(d.id)}>Choose this idea</button>
              </article>
            </li>
          );
        })}
      </ul>
      <details className="vw-why">
        <summary>Why this idea?</summary>
        <div className="vw-why-body">
          <section className="vw-sec" aria-labelledby="vr-refs-h">
            <h3 id="vr-refs-h">Videos like your idea{R.refs.length ? ` (${R.refs.length})` : ""}</h3>
            {R.sources && <SourcesLine sources={R.sources} />}
            {R.refs.length === 0 ? <p className="vw-muted">{R.note ?? "SOCIA didn't find videos close enough to this idea."}</p> : (
              <>
                {R.note && <p className="vw-muted">{R.note}</p>}
                <p className="vw-muted">SOCIA knows each video by its caption and numbers only.</p>
                <RefRow refs={refs} picked={s.picked} onToggle={(k) => setS((x) => ({ ...x, picked: x.picked.includes(k) ? x.picked.filter((y) => y !== k) : [...x.picked, k] }))} />
              </>
            )}
          </section>
          <Learned learned={R.learned ?? []} refs={refs} />
        </div>
      </details>
    </section>
  ) : null;

  // The dedicated workspace for the chosen idea: its title, the steps, what happens in the video, the plan once written.
  const segs = chosen?.segments ?? [];
  const g = segs[Math.min(seg, Math.max(0, segs.length - 1))];
  const span = g ? Math.max(1, Math.round(g.to - g.from)) : 0;
  // Errors and confirmations, shown wherever the person is: inside the workspace while it is open.
  const feedback = (
    <>
      {error && <p className="cbb-err" role="alert">{error}</p>}
      {note && <p className="vw-note" role="status">{note}</p>}
    </>
  );
  const workspace = chosen && (
    <FullScreen titleId="vw-ws-h" onEscape={onBack} canExit={!busy && !uploading}>
      <section className="vw-workspace vw-fullscreen" aria-labelledby="vw-ws-h">
        <header className="vw-ws-head">
          <button type="button" className="ov-btn ghost small" disabled={Boolean(busy) || uploading} onClick={() => { setEditing(false); setS((x) => ({ ...x, chosen: null })); }}><ArrowLeft size={13} aria-hidden /> Other ideas</button>
          <button type="button" className="ov-btn ghost small" onClick={onBack} disabled={Boolean(busy) || uploading} title={uploading ? "Wait for the clips to finish uploading" : "Your progress is kept"}>Save and exit</button>
        </header>
        <div className="vw-ws-intro">
          <h2 id="vw-ws-h" className="vw-ws-title" tabIndex={-1}>{chosen.title}</h2>
          <p className="vw-concept">{chosen.concept}</p>
          <ul className="vw-chips" aria-label="About this video">
            {/* Once the plan is written its own length and shots are the video's; before, the idea's. */}
            <li>About {Math.round(s.plan ? planSeconds(s.plan) : chosen.segments.length ? chosen.segments[chosen.segments.length - 1].to : chosen.seconds)} seconds</li>
            <li>Vertical video</li>
            <li>{s.plan ? s.plan.shots.length : segs.length} {(s.plan ? s.plan.shots.length : segs.length) === 1 ? "shot" : "shots"}</li>
            <li>{filmingDifficulty(s.plan ? { segments: s.plan.shots.map((x) => ({ title: x.film })) } : chosen)}</li>
          </ul>
        </div>
        <ol className="vw-steps" aria-label="Progress">
          {steps.map((name, k) => (
            <li key={name} className={k < stepNow ? "is-done" : k === stepNow ? "is-now" : undefined} aria-current={k === stepNow ? "step" : undefined}>
              <i aria-hidden>{k < stepNow ? <Check size={12} /> : k + 1}</i>{name}
            </li>
          ))}
        </ol>

        {!s.plan && g && (
          <div className="vw-next">
            <ol className="vw-board" aria-label="Shots, in order">
              {segs.map((x, k) => (
                <li key={`${x.title}-${k}`}>
                  <button type="button" className={`vw-card${k === seg ? " on" : ""}`} aria-pressed={k === seg} onClick={() => setSeg(k)}>
                    <span className="vw-card-n">{k + 1}</span>
                    <b>{x.title}</b>
                    <span className="vw-card-time">{secs(x.from)}–{secs(x.to)}</span>
                  </button>
                </li>
              ))}
            </ol>

            <section className="vw-shot" aria-label={`Shot ${seg + 1}: ${g.title}`}>
              <h3>Shot {seg + 1}: {g.title}</h3>
              <dl className="vw-shot-facts">
                <div><dt>What to film</dt><dd>{g.footage || g.title}</dd></div>
                {g.details?.say && <div><dt>What to say</dt><dd>&ldquo;{g.details.say}&rdquo;</dd></div>}
                {g.edit && <div><dt>How it&apos;s edited</dt><dd>{g.edit}</dd></div>}
                <div><dt>Length</dt><dd>About {span} {span === 1 ? "second" : "seconds"} in the video; film a little longer</dd></div>
                {chosen.why && <div><dt>Why it works</dt><dd>{chosen.why}</dd></div>}
              </dl>
              <div className="vw-shot-actions">
                <small className="vw-muted">Write your plan to film each shot here.</small>
                <div className="vw-shot-nav">
                  <button type="button" className="ov-btn ghost small" disabled={seg === 0} onClick={() => setSeg(seg - 1)}><ArrowLeft size={13} aria-hidden /> Previous shot</button>
                  <button type="button" className="ov-btn ghost small" disabled={seg >= segs.length - 1} onClick={() => setSeg(seg + 1)}>Next shot <ArrowRight size={13} aria-hidden /></button>
                </div>
              </div>
            </section>

            <div className="vw-write">
              <button type="button" className="ov-btn primary" disabled={Boolean(busy)} onClick={() => void plan(null)}>
                {busy === "plan" ? <Loader2 size={14} className="spin" /> : <Clapperboard size={14} />} {busy === "plan" ? "Writing your plan…" : "Write my plan"}
              </button>
              <small className="vw-cost">{cost} credits. Your script, the shots in order, the editing and the caption.</small>
            </div>
          </div>
        )}

        {s.plan && post?.beats?.length ? (
          <GuidedShots
            key={post.id}
            beats={post.beats}
            footage={post.footage}
            built={post.built}
            basePlan={basePlanOf(s.plan, picked)}
            planIds={{ planId: planId ?? null, postId: post.id ?? null }}
            resumeKey={post.id}
            idea={s.idea}
            direction={s.plan.direction}
            editing={s.plan.editing}
            onSave={savePost}
            onBusyChange={setUploading}
          />
        ) : null}

        {s.plan && !post && planId && planItems ? (
          <div className="vw-start">
            <label className="vw-day">
              <span>Day to post</span>
              <select value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
            </label>
            <button type="button" className="ov-btn primary" disabled={Boolean(busy)} onClick={() => void startFilming()}>{busy === "film" ? <Loader2 size={13} className="spin" aria-hidden /> : <Video size={13} aria-hidden />} Start filming</button>
            <button type="button" className="ov-btn ghost" disabled={Boolean(busy)} onClick={() => void addToPlan()}>Save for later</button>
            <small className="vw-muted">Both put this video in your weekly plan on that day, so you can come back to it from here or the Planner.</small>
          </div>
        ) : null}

        {feedback}

        {s.plan && (
          <details className="vw-sec vw-more-plan" open={!post}>
            <summary>{post ? "Script, shots and caption" : "Your plan"}</summary>
            <PlanView
              plan={s.plan}
              busy={Boolean(busy)}
              onEdit={edit}
              checks={s.checks ?? []}
              onCheck={(key, on) => setS((x) => ({ ...x, checks: on ? [...new Set([...(x.checks ?? []), key])] : (x.checks ?? []).filter((k) => k !== key) }))}
            />
            {post ? (
              <p className="vw-muted">Filming has started, so this plan stays as it is. Start another video to plan a different one.</p>
            ) : (
              <div className="vw-changes" aria-label="Change one part">
                {(Object.keys(PLAN_CHANGES) as PlanChange[]).map((c) => (
                  <button key={c} type="button" className="cbr-dir-chip" disabled={Boolean(busy)} onClick={() => void plan(c)}>{busy === c && <Loader2 size={12} className="spin" />} {CHANGE_LABEL[c]}</button>
                ))}
                <small className="vw-muted">Each change rewrites only that part and uses {cost} credits. Your edits to the script and caption are kept until you change those parts.</small>
              </div>
            )}
            <div className="vw-acts">
              {!post && <button type="button" className="ov-btn ghost" onClick={makeIt}><Clapperboard size={14} aria-hidden /> Make it in the editor without filming steps</button>}
              <a className="ov-btn ghost" href={`/plan/calendar?compose=1&caption=${encodeURIComponent(s.plan.caption.slice(0, 600))}`}>Schedule it</a>
              <button type="button" className="ov-btn ghost" onClick={() => void copy()}><Copy size={13} aria-hidden /> Copy filming brief</button>
              <button type="button" className="ov-btn ghost" onClick={reset}>Start another video</button>
            </div>
          </details>
        )}
      </section>
    </FullScreen>
  );

  return (
    <section className="vw vw-simple" aria-labelledby="vw-h" data-stage={stage}>
      {stage !== "workspace" && (
        <div className="vw-head">
          <button type="button" className="ov-btn ghost small" onClick={onBack}><ArrowLeft size={13} aria-hidden /> Back to my weekly plan</button>
          <h2 id="vw-h">Help me make a video</h2>
        </div>
      )}
      {stage !== "workspace" && feedback}
      {stage === "ask" && ask}
      {stage === "searching" && searching}
      {stage === "ideas" && ideas}
      {stage === "workspace" && workspace}
      {stage === "ideas" && <p className="vw-muted vw-again">Want a different idea? <button type="button" className="ov-btn ghost small" onClick={() => void research(true)} disabled={Boolean(busy)}>Find new ideas: {cost} credits</button></p>}
    </section>
  );
}

/**
 * The workspace as its own layer over the page, kept where it is in the app (so the app's button sizes, tap targets and
 * reduced-motion rules still apply): everything beside it, at every level up to the body, made inert (no focus, no
 * screen reader), the page's scroll locked, focus moved to the title and given back on close, and Escape to save and
 * exit unless the key belongs to something else or work is running. Everything is undone on close.
 */
function FullScreen({ children, titleId, onEscape, canExit }: { children: React.ReactNode; titleId: string; onEscape: () => void; canExit: boolean }) {
  const box = useRef<HTMLDivElement | null>(null);
  const escape = useRef(onEscape);
  escape.current = onEscape;
  const exitOk = useRef(canExit);
  exitOk.current = canExit;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const back = document.activeElement as HTMLElement | null;
    const made: Element[] = [];
    for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
      for (const sib of Array.from(node.parentElement?.children ?? [])) {
        if (sib !== node && !sib.hasAttribute("inert")) { sib.setAttribute("inert", ""); made.push(sib); }
      }
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && exitOk.current) escape.current(); };
    document.addEventListener("keydown", onKey);
    document.getElementById(titleId)?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      made.forEach((n) => n.removeAttribute("inert"));
      document.body.style.overflow = overflow;
      if (back && document.contains(back)) back.focus();
    };
  }, [titleId]);
  return <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId}>{children}</div>;
}
