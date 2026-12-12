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
import { servedVideoOf } from "@/lib/studioClips/referenceSource";
import { findVideoPost, filmingDifficulty, briefText, editorHandoffOf, keptChecks, planItemOf, sanitizePlan, PLAN_CHANGES, workspaceStoreKey, type PlanChange, type WsPlan, type WsResearch } from "@/lib/videoWorkspace";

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
  const choose = (id: string) => setS((x) => ({ ...x, chosen: id, plan: x.chosen === id ? x.plan : null }));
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
      setS((x) => ({ ...x, research: r, picked: r.refs.filter((y) => y.kind !== "inspiration").slice(0, 1).map((y) => y.key), chosen: null, plan: null }));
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
      setS((x) => ({ ...x, plan: next, checks: kept })); setAddedTo(null);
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
    handFiles("edit", [], { ...(prompt ? { prompt, theirs: true } : {}), guide, ...(reference ? { reference } : {}) });
    router.push("/studio?mode=edit");
  };
  /** The day the plan was added to the weekly plan: its footage is collected on that post. */
  const [addedTo, setAddedTo] = useState<string | null>(null);
  const addToPlan = async () => {
    if (!s.plan || !planId || !planItems) return;
    setNote(null);
    const next = [...planItems, planItemOf(s.plan, day)];
    const res = await fetch("/api/plans", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan: next }) }).catch(() => null);
    if (!res?.ok) { setError("SOCIA couldn't add it to your weekly plan just now. Try again."); return; }
    onPlanSaved?.(next);
    setAddedTo(day);
    setNote(`Added to your weekly plan on ${day}. Nothing else in the plan changed.`);
  };
  // The weekly plan post this video is filmed on. Found by id; a post made earlier for the same plan is reused, so a
  // refresh or a second click never makes a second one.
  const items = (planItems ?? []) as PlanItem[];
  const post = findVideoPost(items, s.postId ?? null, null);
  /** Saves the weekly plan, as the Planner does, and passes the saved list up. */
  const saveList = async (next: unknown[]): Promise<PlanItem[] | null> => {
    if (!planId) return null;
    const res = await fetch("/api/plans", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan: next }) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as { plan?: { data?: { weeklyPlan?: PlanItem[] } } } | null) : null;
    if (!res?.ok) return null;
    const saved = (j?.plan?.data?.weeklyPlan ?? next) as PlanItem[];
    onPlanSaved?.(saved);
    return saved;
  };
  /** Start filming: the post is made once for this video (or found, if it was made before), then its footage is collected here. */
  const startFilming = async () => {
    if (!s.plan || !planId || busy) return;
    if (post) return;
    const existing = findVideoPost(items, null, s.plan.title);
    if (existing?.id) { setS((x) => ({ ...x, postId: existing.id })); return; }
    setBusy("film"); setError(null);
    const saved = await saveList([...items, planItemOf(s.plan, day)]);
    setBusy(null);
    const created = saved?.[saved.length - 1];
    if (!created?.id) { setError("SOCIA couldn't start filming just now. Try again."); return; }
    setS((x) => ({ ...x, postId: created.id }));
  };
  /** Footage and the storyboard are saved to this video's post, through the same save the Planner uses. */
  const savePost = async (patch: { beats?: PlanBeat[]; footage?: string }): Promise<boolean> => {
    if (!post) return false;
    const next = items.map((i) => (i.id === post.id ? { ...i, ...patch } : i));
    return (await saveList(next)) != null;
  };
  const copy = async () => { if (!s.plan) return; try { await navigator.clipboard.writeText(briefText(s.plan)); setNote("Filming brief copied."); } catch { setNote("Couldn't copy. Select the plan and copy it."); } };
  // Until this brand's own copy is read, nothing of the previous brand is shown, not even for one frame.
  const showing = loaded === brandKey;
  const reset = () => { setS({ idea: "", research: null, picked: [], chosen: null, plan: null }); setError(null); setNote(null); setAddedTo(null); };

  if (!showing) return <section className="vw" aria-busy="true" />;

  // Four stages, one at a time (Noah, 2026-12-11: simple by default): ask, searching, three ideas, the workspace.
  const hasIdeas = Boolean(s.research && s.research.directions.length);
  const inWorkspace = Boolean(chosen && s.research && !editing);
  const stage: "ask" | "searching" | "ideas" | "workspace" =
    busy === "research" ? "searching" : inWorkspace ? "workspace" : hasIdeas && !editing ? "ideas" : "ask";
  const steps = ["Choose idea", "Film", "Review video"];
  // The idea is chosen (done); then the plan; then the footage, which is the next step once the plan is written.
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
  const span = g ? Math.round(g.to - g.from) : 0;
  const workspace = chosen && (
    <section className="vw-workspace vw-fullscreen" aria-labelledby="vw-ws-h">
      <header className="vw-ws-head">
        <button type="button" className="ov-btn ghost small" onClick={() => { setEditing(false); setS((x) => ({ ...x, chosen: null })); }}><ArrowLeft size={13} aria-hidden /> Other ideas</button>
        <button type="button" className="ov-btn ghost small" onClick={onBack} title="Your progress is kept in this browser">Save and exit</button>
      </header>
      <div className="vw-ws-intro">
        <h2 id="vw-ws-h" className="vw-ws-title">{chosen.title}</h2>
        <p className="vw-concept">{chosen.concept}</p>
        <ul className="vw-chips" aria-label="About this video">
          <li>About {Math.round(chosen.segments.length ? chosen.segments[chosen.segments.length - 1].to : chosen.seconds)} seconds</li>
          <li>Vertical video</li>
          <li>For Instagram</li>
          <li>{segs.length} {segs.length === 1 ? "shot" : "shots"}</li>
          <li>{filmingDifficulty(chosen)}</li>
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
                  <span className="vw-card-status">Not filmed yet</span>
                </button>
              </li>
            ))}
          </ol>

          <section className="vw-shot" aria-label={`Shot ${seg + 1}: ${g.title}`}>
            <h3>Shot {seg + 1}: {g.title}</h3>
            <dl className="vw-shot-facts">
              <div><dt>What to film</dt><dd>{g.footage || g.title}</dd></div>
              {g.details?.say && <div><dt>What to say</dt><dd>&ldquo;{g.details.say}&rdquo;</dd></div>}
              {g.edit && <div><dt>How to film it</dt><dd>{g.edit}</dd></div>}
              <div><dt>Recording length</dt><dd>About {span} seconds, a little longer is fine</dd></div>
              <div><dt>In the video</dt><dd>About {span} seconds</dd></div>
              {chosen.why && <div><dt>Why it works</dt><dd>{chosen.why}</dd></div>}
            </dl>
            <div className="vw-shot-actions">
              <a className="ov-btn primary" href="/studio"><Video size={14} aria-hidden /> Film or upload footage</a>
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
          idea={s.idea || s.plan.title}
          direction={s.plan.direction}
          editing={s.plan.editing}
          onSave={savePost}
        />
      ) : null}

      {s.plan && (
        <div className="vw-plan">
          <PlanView
            plan={s.plan}
            busy={Boolean(busy)}
            onEdit={edit}
            checks={s.checks ?? []}
            onCheck={(key, on) => setS((x) => ({ ...x, checks: on ? [...new Set([...(x.checks ?? []), key])] : (x.checks ?? []).filter((k) => k !== key) }))}
          />

          <div className="vw-changes" aria-label="Change one part">
            {(Object.keys(PLAN_CHANGES) as PlanChange[]).map((c) => (
              <button key={c} type="button" className="cbr-dir-chip" disabled={Boolean(busy)} onClick={() => void plan(c)}>{busy === c && <Loader2 size={12} className="spin" />} {CHANGE_LABEL[c]}</button>
            ))}
            <small className="vw-muted">Each change rewrites only that part and uses {cost} credits. Your edits to the script and caption are kept until you change those parts.</small>
          </div>

          <div className="vw-acts">
            {!post && <button type="button" className="ov-btn primary" onClick={makeIt}><Clapperboard size={14} aria-hidden /> Make this video</button>}
            {!post && planId && planItems ? (
              <span className="vw-add">
                <select aria-label="Day in your weekly plan" value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
                <button type="button" className="ov-btn primary" disabled={Boolean(busy)} onClick={() => void startFilming()}>{busy === "film" ? <Loader2 size={13} className="spin" aria-hidden /> : <Video size={13} aria-hidden />} Start filming</button>
                <button type="button" className="ov-btn ghost" disabled={Boolean(busy)} onClick={() => void addToPlan()}>Save for later in my weekly plan</button>
              </span>
            ) : null}
            <a className="ov-btn ghost" href={`/plan/calendar?compose=1&caption=${encodeURIComponent(s.plan.caption.slice(0, 600))}`}>Schedule it</a>
            <button type="button" className="ov-btn ghost" onClick={() => void copy()}><Copy size={13} aria-hidden /> Copy filming brief</button>
            <button type="button" className="ov-btn ghost" onClick={reset}>Start another video</button>
          </div>
          <small className="vw-muted">Make this video opens the video editor with this plan as its brief{picked.some((r) => r.platform === "instagram" && servedVideoOf(r)) ? " and your chosen Reel as the reference" : ""}. You add your clips; nothing is made or charged until you press Make the video there.</small>
        </div>
      )}
    </section>
  );

  return (
    <section className="vw vw-simple" aria-labelledby="vw-h" data-stage={stage}>
      {stage !== "workspace" && (
        <div className="vw-head">
          <button type="button" className="ov-btn ghost small" onClick={onBack}><ArrowLeft size={13} aria-hidden /> Back to my weekly plan</button>
          <h2 id="vw-h">Help me make a video</h2>
        </div>
      )}
      {error && <p className="cbb-err" role="alert">{error}</p>}
      {stage === "ask" && ask}
      {stage === "searching" && searching}
      {stage === "ideas" && ideas}
      {stage === "workspace" && workspace}
      {stage === "ideas" && <p className="vw-muted vw-again">Want a different idea? <button type="button" className="ov-btn ghost small" onClick={() => void research(true)} disabled={Boolean(busy)}>Find new ideas: {cost} credits</button></p>}
      {note && <p className="vw-note" role="status">{note}{addedTo && <> <a className="s-link" href="/plan">Open the Planner to film it: its shots are waiting for footage there.</a></>}</p>}
    </section>
  );
}
