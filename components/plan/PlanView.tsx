"use client";

// Help me make a video, the production plan (P27.5, Noah 2026-12-05): the chosen direction expanded and navigated by
// its timeline, the same way the Planner's storyboard works (components/plan/ShotPlan.tsx). Every camera and editing
// detail is a field the plan wrote (lib/videoWorkspace.ts WsShot), never read out of sentences; each editing operation
// is marked as SOCIA's editor's or by hand from the editor's capability map (lib/videoEditOps.ts). Switching shots or
// views calls nothing and costs nothing. Pure presentation; VideoWorkspace.tsx owns the plan and saves edits.
import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, Clapperboard, Hand, Lightbulb, Mic, Move, Music, Palette, Scissors, Send, Subtitles, Type, Video, Zap } from "lucide-react";
import { Button, SegmentedControl } from "@/components/system";
import { EDIT_OPS, opNote, opSupport, type EditOp } from "@/lib/videoEditOps";
import { planHand, planSeconds, shotCheckKeys, type WsPlan, type WsShot } from "@/lib/videoWorkspace";
import "./shot-plan.css";
import "./plan-view.css";

type View = "timeline" | "script" | "checklist";
const VIEWS = [
  { value: "timeline" as const, label: "Timeline" },
  { value: "script" as const, label: "Full script" },
  { value: "checklist" as const, label: "Checklist" },
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const num = (k: number) => String(k + 1).padStart(2, "0");
const span = (s: { from: number; to: number }) => `${clock(s.from)}–${clock(s.to)}`;
/** A shot's name on the timeline: the first words of what to film. */
const nameOf = (s: WsShot) => s.film.split(/[.,;:]/)[0].trim().slice(0, 48);

/** The checklist, from the plan as written: getting set up, each shot, and the voice when there is one. */
export function checklistOf(p: WsPlan): { key: string; label: string; detail?: string }[] {
  return [
    ...(p.recording ? [{ key: "setup", label: "Set up to record", detail: p.recording }] : []),
    ...p.shots.map((s, k) => ({ key: shotCheckKeys(p.shots)[k], label: `Film shot ${k + 1}: ${nameOf(s)}`, detail: [s.angle, s.move].filter(Boolean).join(", ") || undefined })),
    ...(p.voiceover ? [{ key: "voice", label: "Record or approve the voiceover", detail: p.voiceover }] : []),
  ];
}

function OpChip({ op }: { op: EditOp }) {
  const who = opSupport(op);
  const note = opNote(op);
  return (
    <li className={`pv-op is-${who}`} title={note ?? "SOCIA's editor does this"}>
      {who === "hand" ? <Hand size={12} aria-hidden /> : <Check size={12} aria-hidden />}
      {EDIT_OPS[op].label}
      <span className="pv-op-who">{who === "editor" ? "SOCIA's editor" : who === "part" ? "Editor, in part" : "By hand"}</span>
      {note && <span className="sr-only">: {note}</span>}
    </li>
  );
}

/** One part of a shot or the video, only when the plan wrote it. */
function Part({ icon, title, children, level = 5 }: { icon: ReactNode; title: string; children: ReactNode; level?: 4 | 5 }) {
  const H = level === 4 ? "h4" : "h5";
  return (
    <section className="sp-part">
      {icon}
      <div>
        <H>{title}</H>
        <div className="pv-part-body">{children}</div>
      </div>
    </section>
  );
}

export default function PlanView({ plan, busy, onEdit, checks, onCheck }: {
  plan: WsPlan;
  busy: boolean;
  /** an edit to the plan's own words (script, caption), free */
  onEdit: (patch: Partial<WsPlan>) => void;
  /** the checklist ticks for this plan, kept with it in this browser */
  checks: string[];
  onCheck: (key: string, on: boolean) => void;
}) {
  const [view, setView] = useState<View>("timeline");
  const [sel, setSel] = useState(0);
  const at = Math.min(sel, plan.shots.length - 1);
  const s = plan.shots[at];
  const end = planSeconds(plan);
  const keys = shotCheckKeys(plan.shots);
  const hand = planHand(plan, "hand");
  const part = planHand(plan, "part");
  // The whole video's ops not already shown by its own part (captions has its own; graphics is "other").
  const wholeOps = (plan.wholeOps ?? []).filter((o) => !(o === "captions" && plan.captions));
  const where = (n: number[]) => n.map((x) => (x === 0 ? "the whole video" : `shot ${x}`)).join(", ");
  const meta = [
    plan.objective && ["Goal", plan.objective],
    plan.audience && ["Audience", plan.audience],
    ["Length", `About ${clock(Math.round(end))}`],
    ["Where", `${plan.platform} ${plan.format}`],
  ].filter(Boolean) as [string, string][];
  const list = checklistOf(plan);
  const done = list.filter((c) => checks.includes(c.key)).length;

  return (
    <div className="pv" aria-label="Production plan">
      <div className="pv-head">
        <h3>{plan.title}</h3>
        {plan.direction && <p className="pv-dir">{plan.direction}</p>}
        <ul className="pf-meta" aria-label="About this video">
          {meta.map(([k, v]) => <li key={k}><span><span className="pf-meta-k">{k}:</span> {v}</span></li>)}
        </ul>
      </div>

      {(plan.hook.visual || plan.hook.text || plan.hook.say || plan.hook.sound) && (
        <div className="pf-hook pv-hook">
          <b><Zap size={15} aria-hidden /> Hook</b>
          <span>
            {plan.hook.visual && <>{plan.hook.visual.replace(/[.\s]+$/, "")}.</>}
            {plan.hook.text && <> On screen: <q>{plan.hook.text}</q></>}
            {plan.hook.say && <> Said: <q>{plan.hook.say}</q></>}
            {plan.hook.sound && <> Sound: {plan.hook.sound.replace(/[.\s]+$/, "")}.</>}
          </span>
        </div>
      )}

      <section className="sp" aria-labelledby="pv-shots-h">
        <div className="sp-head">
          <h3 id="pv-shots-h">Shots</h3>
          <SegmentedControl options={VIEWS} value={view} onChange={setView} label="Show the plan as" role="tablist" panelId={(v) => (v === view ? `pv-${v}` : "")} />
        </div>

        {view === "timeline" && s && (
          <div className="sp-panel" id="pv-timeline" role="tabpanel" aria-label="Timeline, each shot as long as it lasts">
            <div className="sp-tl">
              <div className="sp-tl-bar">
                {plan.shots.map((x, k) => (
                  <button key={k} type="button" className={`sp-tl-seg${k === at ? " on" : ""}`} style={{ flexGrow: Math.max(1, x.to - x.from) }} aria-current={k === at ? "true" : undefined} aria-label={`Shot ${k + 1}: ${nameOf(x)}, ${span(x)}`} onClick={() => setSel(k)}>
                    <span className="sp-n">{num(k)}</span>
                    <b>{nameOf(x)}</b>
                    <small>{span(x)}</small>
                  </button>
                ))}
              </div>
            </div>
            <div className="sp-detail">
              <ol className="sp-side" aria-label="Shots">
                {plan.shots.map((x, k) => (
                  <li key={k}>
                    <button type="button" className={k === at ? "on" : undefined} aria-current={k === at ? "true" : undefined} onClick={() => setSel(k)}>
                      <span className="sp-n">{num(k)}</span>
                      <span className="sp-side-text"><b>{nameOf(x)}</b><small>{span(x)}</small></span>
                      {checks.includes(keys[k]) && <Check size={14} className="sp-done" aria-label="Filmed" />}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="sp-main">
                <div className="sp-main-head">
                  <h4 aria-live="polite">Shot {at + 1}: {nameOf(s)}</h4>
                  <span className="sp-badge">{span(s)}</span>
                  <label className="sp-filmed" htmlFor={`pv-filmed-${at}`}>
                    <input id={`pv-filmed-${at}`} type="checkbox" checked={checks.includes(keys[at])} disabled={busy} onChange={(e) => onCheck(keys[at], e.target.checked)} />
                    <span>Mark as filmed</span>
                  </label>
                </div>
                <div className="sp-grid">
                  <Part icon={<Video size={16} aria-hidden />} title="What to film">{s.film}</Part>
                  {s.angle && <Part icon={<Camera size={16} aria-hidden />} title="Camera angle">{s.angle}</Part>}
                  {s.move && <Part icon={<Move size={16} aria-hidden />} title="Camera movement">{s.move}</Part>}
                  {s.say && <Part icon={<Mic size={16} aria-hidden />} title="What to say"><q>{s.say}</q></Part>}
                  {s.text && <Part icon={<Type size={16} aria-hidden />} title="On-screen text"><q>{s.text}</q></Part>}
                  {(s.edit || s.ops.length > 0) && (
                    <Part icon={<Scissors size={16} aria-hidden />} title="Editing">
                      {s.edit && <p>{s.edit}</p>}
                      {s.ops.length > 0 && <ul className="pv-ops" aria-label="Who does each edit">{s.ops.map((o) => <OpChip key={o} op={o} />)}</ul>}
                    </Part>
                  )}
                </div>
                <div className="sp-foot">
                  <span className="sp-steps">
                    <Button size="sm" variant="ghost" disabled={at === 0} onClick={() => setSel(at - 1)}><ArrowLeft size={14} aria-hidden /> Previous</Button>
                    <Button size="sm" disabled={at >= plan.shots.length - 1} onClick={() => setSel(at + 1)}>Next shot <ArrowRight size={14} aria-hidden /></Button>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {view === "script" && (
          <div className="sp-panel" id="pv-script" role="tabpanel" aria-label="Full script">
            {plan.script ? (
              <>
                <textarea className="pv-script" rows={8} value={plan.script} disabled={busy} onChange={(e) => onEdit({ script: e.target.value })} aria-label="Script, edit freely" />
                <small className="pv-muted">Edit anything here; it&apos;s free and goes to the editor as written.</small>
              </>
            ) : <p className="pv-muted">This plan has no spoken script: its words are on screen, shot by shot.</p>}
            {plan.shots.some((x) => x.say || x.text) && (
              <ol className="pv-lines" aria-label="Words shot by shot">
                {plan.shots.map((x, k) => (x.say || x.text) && (
                  <li key={k}><span className="sp-n">{num(k)}</span><span className="sp-time">{span(x)}</span>
                    <span>{x.say && <>Say: <q>{x.say}</q></>}{x.say && x.text && " "}{x.text && <>On screen: <q>{x.text}</q></>}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {view === "checklist" && (
          <div className="sp-panel" id="pv-checklist" role="tabpanel" aria-label="Checklist">
            <p className="pv-muted">{done} of {list.length} done. Kept in this browser with the plan.</p>
            <ul className="pv-check">
              {list.map((c) => (
                <li key={c.key}>
                  <label>
                    <input type="checkbox" checked={checks.includes(c.key)} disabled={busy} onChange={(e) => onCheck(c.key, e.target.checked)} />
                    <span><b>{c.label}</b>{c.detail && <small>{c.detail}</small>}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="sp-grid pv-whole" role="group" aria-label="The whole video">
        {plan.recording && <Part level={4} icon={<Clapperboard size={16} aria-hidden />} title="Recording">{plan.recording}</Part>}
        {plan.voiceover && <Part level={4} icon={<Mic size={16} aria-hidden />} title="Voiceover">{plan.voiceover} The editor writes it for your approval before any audio is made.</Part>}
        {plan.captions && <Part level={4} icon={<Subtitles size={16} aria-hidden />} title="Captions">{plan.captions}<ul className="pv-ops" aria-label="Who does it"><OpChip op="captions" /></ul></Part>}
        {plan.graphics && <Part level={4} icon={<Palette size={16} aria-hidden />} title="Graphics">{plan.graphics}<ul className="pv-ops" aria-label="Who does it"><OpChip op="other" /></ul></Part>}
        {plan.music && <Part level={4} icon={<Music size={16} aria-hidden />} title="Music">{plan.music} Use a track you have the right to use: add it in the editor under Sound.</Part>}
        {(plan.editing || wholeOps.length > 0) && (
          <Part level={4} icon={<Scissors size={16} aria-hidden />} title="Editing, the whole video">
            {plan.editing && <p>{plan.editing}</p>}
            {wholeOps.length > 0 && <ul className="pv-ops" aria-label="Who does each edit">{wholeOps.map((o) => <OpChip key={o} op={o} />)}</ul>}
          </Part>
        )}
      </div>

      {part.length > 0 && (
        <section className="pv-hand" aria-labelledby="pv-part-h">
          <h3 id="pv-part-h"><Check size={16} aria-hidden /> Partly in SOCIA&apos;s editor</h3>
          <ul className="sp-notes">
            {part.map((h) => <li key={h.op}><Lightbulb size={15} aria-hidden /><span><b>{h.label}</b> ({where(h.shots)}). {h.note}</span></li>)}
          </ul>
        </section>
      )}

      {hand.length > 0 && (
        <section className="pv-hand" aria-labelledby="pv-hand-h">
          <h3 id="pv-hand-h"><Hand size={16} aria-hidden /> Done by hand</h3>
          <p className="pv-muted">SOCIA&apos;s editor can&apos;t do these, or hasn&apos;t been checked for them, so they aren&apos;t asked of it. Do them in your own app, or leave them out.</p>
          <ul className="sp-notes">
            {hand.map((h) => (
              <li key={h.op}><Lightbulb size={15} aria-hidden /><span><b>{h.label}</b> ({where(h.shots)}){h.op === "other" ? `: ${h.shots.map((n) => (n === 0 ? plan.graphics : plan.shots[n - 1]?.edit)).filter(Boolean).map((t) => t!.replace(/[.\s]+$/, "")).join("; ")}` : ""}. {h.op === "other" ? "" : h.note}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section className="pv-pub" aria-labelledby="pv-pub-h">
        <h3 id="pv-pub-h"><Send size={16} aria-hidden /> Publishing</h3>
        <textarea className="pv-script" rows={4} value={plan.caption} disabled={busy} onChange={(e) => onEdit({ caption: e.target.value })} aria-label="Caption, edit freely" />
        {plan.hashtags.length > 0 && <small className="pv-muted">{plan.hashtags.join(" ")}</small>}
        {plan.cta && <p><b>Call to action:</b> {plan.cta}</p>}
        <p><b>When to post:</b> {plan.postTime || "SOCIA needs more of your own posts to say; use your Calendar's best window."}</p>
      </section>
    </div>
  );
}
