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
import { ArrowLeft, Clapperboard, Copy, Loader2, Search } from "lucide-react";
import { Directions, Learned, RefRow, ResearchProgress, SourcesLine } from "./VideoResearch";
import { actionCredits } from "@/lib/credits/config";
import { handFiles } from "@/lib/studioClips/handoff";
import { servedVideoOf } from "@/lib/studioClips/referenceSource";
import { briefText, editorPromptOf, planItemOf, PLAN_CHANGES, workspaceStoreKey, type PlanChange, type WsPlan, type WsResearch } from "@/lib/videoWorkspace";

/** Keys kept before: v1 was shared by every brand (2026-12-01); v2 held research without timelines (2026-12-02). Cleared. */
const OLD_STORES = ["socia.videoWorkspace.v1"];
const OLD_PREFIX = "socia.videoWorkspace.v2.";
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CHANGE_LABEL: Record<PlanChange, string> = { hook: "Improve the hook", script: "Rewrite the script", engaging: "More engaging", cinematic: "More cinematic", simpler: "Simplify filming", shorter: "Shorten it" };

type Saved = { idea: string; research: WsResearch | null; picked: string[]; chosen: string | null; plan: WsPlan | null };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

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
  const [busy, setBusy] = useState<"research" | "plan" | PlanChange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** The research stages that have started, as the server streams them. */
  const [stages, setStages] = useState<string[]>([]);
  const [day, setDay] = useState("Friday");
  const cost = actionCredits("content_ideas");

  // Back where it was: what was researched and planned for this brand stays in this browser. Nothing is written until
  // this brand's own copy has been read, so switching brands never saves one brand's work under another's key.
  const [loaded, setLoaded] = useState<string | null>(null);
  /** The idea whose research came back free (kept from earlier); the note shows only while the box still says it. */
  const [cachedFor, setCachedFor] = useState<string | null>(null);
  // The brand the screen is showing now: an answer for a brand the person has since switched away from is dropped.
  const brandNow = useRef(brandKey);
  brandNow.current = brandKey;
  useEffect(() => {
    let v: Saved | null = null;
    try { OLD_STORES.forEach((k) => window.localStorage.removeItem(k)); window.localStorage.removeItem(`${OLD_PREFIX}${brandKey}`); const raw = window.localStorage.getItem(workspaceStoreKey(brandKey)); if (raw) v = JSON.parse(raw) as Saved; } catch { /* none */ }
    setS(v ?? { idea: "", research: null, picked: [], chosen: null, plan: null });
    setCachedFor(null); setBusy(null); setError(null); setNote(null); setStages([]);
    setLoaded(brandKey);
  }, [brandKey]);
  useEffect(() => { if (loaded !== brandKey) return; try { window.localStorage.setItem(workspaceStoreKey(brandKey), JSON.stringify(s)); } catch { /* not kept */ } }, [s, loaded, brandKey]);

  const refs = useMemo(() => s.research?.refs ?? [], [s.research]);
  const picked = useMemo(() => refs.filter((r) => s.picked.includes(r.key)), [refs, s.picked]);
  const chosen = s.research?.directions.find((d) => d.id === s.chosen) ?? null;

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
        if (!j) throw new Error("The research stopped before it finished. Try again; if it was counted, it shows in your credits under Settings, Plan and billing.");
      }
      if (brandNow.current !== forBrand) return;
      setCachedFor(j.cached === true ? s.idea : null);
      const r: WsResearch = { refs: (j.refs ?? []) as WsResearch["refs"], learned: (j.learned ?? []) as WsResearch["learned"], directions: (j.directions ?? []) as WsResearch["directions"], note: (j.note as string | null) ?? null, sources: (j.sources as WsResearch["sources"]) ?? null };
      setS((x) => ({ ...x, research: r, picked: r.refs.filter((y) => y.kind !== "inspiration").slice(0, 1).map((y) => y.key), chosen: r.directions.find((d) => d.recommended)?.id ?? null, plan: null }));
    } catch (e) { if (brandNow.current === forBrand) setError((e as Error).message); } finally { if (brandNow.current === forBrand) { setBusy(null); setStages([]); } }
  };
  const plan = async (change: PlanChange | null) => {
    if (busy || !chosen) return;
    const forBrand = brandKey;
    setBusy(change ?? "plan"); setError(null); setNote(null);
    try {
      const j = await call({ step: "plan", idea: s.idea, direction: chosen, refs: picked, ...(change && s.plan ? { change, current: s.plan } : {}) });
      if (brandNow.current !== forBrand) return;
      setS((x) => ({ ...x, plan: j.plan as WsPlan }));
    } catch (e) { if (brandNow.current === forBrand) setError((e as Error).message); } finally { if (brandNow.current === forBrand) setBusy(null); }
  };
  const edit = (patch: Partial<WsPlan>) => setS((x) => (x.plan ? { ...x, plan: { ...x.plan, ...patch } } : x));

  const makeIt = () => {
    if (!s.plan) return;
    // The chosen Reel goes to the editor's reference slot when its file can be served; the prompt never carries its link or numbers.
    const ref = picked.find((r) => r.platform === "instagram" && servedVideoOf(r));
    const reference = ref ? { url: servedVideoOf(ref)!, name: `${ref.creator} ${ref.format}.mp4` } : undefined;
    handFiles("edit", [], { prompt: editorPromptOf(s.plan), ...(reference ? { reference } : {}) });
    router.push("/studio?mode=edit");
  };
  const addToPlan = async () => {
    if (!s.plan || !planId || !planItems) return;
    setNote(null);
    const next = [...planItems, planItemOf(s.plan, day)];
    const res = await fetch("/api/plans", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: planId, weeklyPlan: next }) }).catch(() => null);
    if (!res?.ok) { setError("SOCIA couldn't add it to your weekly plan just now. Try again."); return; }
    onPlanSaved?.(next);
    setNote(`Added to your weekly plan on ${day}. Nothing else in the plan changed.`);
  };
  const copy = async () => { if (!s.plan) return; try { await navigator.clipboard.writeText(briefText(s.plan)); setNote("Filming brief copied."); } catch { setNote("Couldn't copy. Select the plan and copy it."); } };
  // Until this brand's own copy is read, nothing of the previous brand is shown, not even for one frame.
  const showing = loaded === brandKey;
  const reset = () => { setS({ idea: "", research: null, picked: [], chosen: null, plan: null }); setError(null); setNote(null); };

  if (!showing) return <section className="vw" aria-busy="true" />;
  return (
    <section className="vw" aria-labelledby="vw-h">
      <div className="vw-head">
        <button type="button" className="ov-btn ghost small" onClick={onBack}><ArrowLeft size={13} aria-hidden /> Back to my weekly plan</button>
        <h2 id="vw-h">Help me make a video</h2>
      </div>

      <form className="vw-ask" onSubmit={(e) => { e.preventDefault(); void research(); }}>
        <label htmlFor="vw-idea">What video do you want to make?</label>
        <textarea id="vw-idea" rows={3} maxLength={800} value={s.idea} disabled={Boolean(busy)} placeholder={ideaExample(niche)} onChange={(e) => setS((x) => ({ ...x, idea: e.target.value }))} />
        <div className="vw-row">
          <button type="submit" className="ov-btn primary" disabled={Boolean(busy) || s.idea.trim().length < 6}>
            {busy === "research" ? <Loader2 size={14} className="spin" /> : <Search size={14} />} {busy === "research" ? "Researching…" : s.research ? "Research again" : "Research it"}
          </button>
          <small>{cost} credits. SOCIA searches YouTube Shorts, reads Instagram accounts that make this kind of video and the Reels it follows for your brand, picks the closest, and lays out three ways to make yours. About a minute. The same idea again within a day is free.</small>
        </div>
      </form>
      {error && <p className="cbb-err" role="alert">{error}</p>}
      {cachedFor != null && cachedFor === s.idea && s.research && !busy && (
        <p className="vw-muted" role="status">
          Your research of this idea from the last day, so nothing was counted.{" "}
          <button type="button" className="ov-btn ghost small" onClick={() => void research(true)}>Research it again: {cost} credits</button>
        </p>
      )}

      {busy === "research" && stages.length > 0 && <ResearchProgress stages={stages} />}

      {s.research && busy !== "research" && (
        <>
          <section className="vw-sec" aria-labelledby="vr-refs-h">
            <h3 id="vr-refs-h">Videos like your idea{s.research.refs.length ? ` (${s.research.refs.length})` : ""}</h3>
            {s.research.sources && <SourcesLine sources={s.research.sources} />}
            {s.research.refs.length === 0 ? <p className="vw-muted">{s.research.note ?? "SOCIA didn't find videos close enough to this idea."}</p> : (
              <>
                {s.research.note && <p className="vw-muted">{s.research.note}</p>}
                <p className="vw-muted">Choose the ones to build on. Open one to watch it: SOCIA knows each by its caption and numbers only.</p>
                <RefRow refs={refs} picked={s.picked} onToggle={(k) => setS((x) => ({ ...x, picked: x.picked.includes(k) ? x.picked.filter((y) => y !== k) : [...x.picked, k] }))} />
              </>
            )}
          </section>

          <Learned learned={s.research.learned ?? []} refs={refs} />

          <Directions directions={s.research.directions} chosen={s.chosen} disabled={Boolean(busy)} onChoose={(id) => setS((x) => ({ ...x, chosen: id }))} />
          <div className="vw-row">
            <button type="button" className="ov-btn primary" disabled={!chosen || Boolean(busy)} onClick={() => void plan(null)}>
              {busy === "plan" ? <Loader2 size={14} className="spin" /> : <Clapperboard size={14} />} {busy === "plan" ? "Writing the plan…" : s.plan ? "Write the plan again" : "Write the production plan"}
            </button>
            <small>{cost} credits. The full script, shot list, editing, sound and caption for {chosen ? `"${chosen.title}"` : "the way you choose"}{picked.length ? `, built on ${picked.length} reference${picked.length === 1 ? "" : "s"}` : ""}, ready for the video editor.</small>
          </div>
        </>
      )}

      {s.plan && (
        <div className="vw-plan" aria-label="Production plan">
          <div className="vw-sec">
            <h3>{s.plan.title}</h3>
            <dl className="vw-over">
              {[["Goal", s.plan.objective], ["For", s.plan.audience], ["Length", `About ${Math.round(s.plan.seconds)} seconds`], ["Where", `${s.plan.platform} ${s.plan.format}`], ["Direction", s.plan.direction]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
          <div className="vw-sec">
            <h3>Opening</h3>
            <ul className="vw-hook">
              {s.plan.hook.visual && <li><b>First thing seen:</b> {s.plan.hook.visual}</li>}
              {s.plan.hook.text && <li><b>On screen:</b> &ldquo;{s.plan.hook.text}&rdquo;</li>}
              {s.plan.hook.say && <li><b>Said:</b> &ldquo;{s.plan.hook.say}&rdquo;</li>}
              {s.plan.hook.sound && <li><b>Sound:</b> {s.plan.hook.sound}</li>}
            </ul>
          </div>
          {s.plan.script && (
            <div className="vw-sec">
              <h3>Script</h3>
              <textarea className="vw-script" rows={6} value={s.plan.script} disabled={Boolean(busy)} onChange={(e) => edit({ script: e.target.value })} aria-label="Script, edit freely" />
              <small className="vw-muted">Edit anything here; it&apos;s free and goes to the editor as written.</small>
            </div>
          )}
          <div className="vw-sec">
            <h3>Shot list</h3>
            <ol className="vw-shots">
              {s.plan.shots.map((x, i) => (
                <li key={i}>
                  <span className="vw-time">{clock(x.from)}–{clock(x.to)}</span>
                  <div>
                    <b>{x.film}</b>
                    <small>{[x.angle, x.move].filter(Boolean).join(", ")}</small>
                    {x.say && <small>Say: &ldquo;{x.say}&rdquo;</small>}
                    {x.text && <small>On screen: &ldquo;{x.text}&rdquo;</small>}
                    {x.edit && <small>Edit: {x.edit}</small>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <details className="vw-sec vw-more" open>
            <summary>Editing, music and voiceover</summary>
            {s.plan.editing && <p><b>Editing:</b> {s.plan.editing}</p>}
            {s.plan.music && <p><b>Music:</b> {s.plan.music} Use a track you have the right to use: add it in the editor under Sound.</p>}
            {s.plan.voiceover && <p><b>Voiceover:</b> {s.plan.voiceover} The editor writes it for your approval before any audio is made.</p>}
          </details>
          <div className="vw-sec">
            <h3>Publishing</h3>
            <textarea className="vw-script" rows={4} value={s.plan.caption} disabled={Boolean(busy)} onChange={(e) => edit({ caption: e.target.value })} aria-label="Caption, edit freely" />
            {s.plan.hashtags.length > 0 && <small className="vw-muted">{s.plan.hashtags.join(" ")}</small>}
            {s.plan.cta && <p className="vw-line"><b>Call to action:</b> {s.plan.cta}</p>}
            <p className="vw-line"><b>When to post:</b> {s.plan.postTime || "SOCIA needs more of your own posts to say; use your Calendar's best window."}</p>
          </div>

          <div className="vw-changes" aria-label="Change one part">
            {(Object.keys(PLAN_CHANGES) as PlanChange[]).map((c) => (
              <button key={c} type="button" className="cbr-dir-chip" disabled={Boolean(busy)} onClick={() => void plan(c)}>{busy === c && <Loader2 size={12} className="spin" />} {CHANGE_LABEL[c]}</button>
            ))}
            <button type="button" className="cbr-dir-chip" disabled={Boolean(busy)} onClick={() => document.getElementById("vw-h")?.scrollIntoView({ behavior: "smooth" })}>Change the direction</button>
            <small className="vw-muted">Each change rewrites only that part and uses {cost} credits. Your edits to the script and caption are kept until you change those parts.</small>
          </div>

          <div className="vw-acts">
            <button type="button" className="ov-btn primary" onClick={makeIt}><Clapperboard size={14} aria-hidden /> Make this video</button>
            {planId && planItems ? (
              <span className="vw-add">
                <select aria-label="Day in your weekly plan" value={day} onChange={(e) => setDay(e.target.value)}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
                <button type="button" className="ov-btn ghost" onClick={() => void addToPlan()}>Add to my weekly plan</button>
              </span>
            ) : null}
            <a className="ov-btn ghost" href={`/plan/calendar?compose=1&caption=${encodeURIComponent(s.plan.caption.slice(0, 600))}`}>Schedule it</a>
            <button type="button" className="ov-btn ghost" onClick={() => void copy()}><Copy size={13} aria-hidden /> Copy filming brief</button>
            <button type="button" className="ov-btn ghost" onClick={reset}>Start another video</button>
          </div>
          <small className="vw-muted">Make this video opens the video editor with this plan as its brief{picked.some((r) => r.platform === "instagram" && servedVideoOf(r)) ? " and your chosen Reel as the reference" : ""}. You add your clips; nothing is made or charged until you press Make the video there.</small>
        </div>
      )}
      {note && <p className="vw-note" role="status">{note}</p>}
    </section>
  );
}
