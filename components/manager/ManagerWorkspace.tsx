"use client";

// SOCIA Manager: the customer's social media manager as one dark room with SOCIA at its centre (Noah's brief of
// 2026-12-17, his JARVIS app as the reference). Nothing sits on the screen but the sphere, one line from the manager
// and the input. Strategy, the week, results, experiments, what needs the customer and what SOCIA knows open on a stage when asked
// for (a lens under the input, or the parts an answer points to) and close back to the sphere; no AI call opens one.
// Each message still goes where it can be answered properly (lib/manager/route.ts): a plan to the Planner's engine,
// a script or a schedule to Ask SOCIA's, the rest to the manager. Changes are shown as the server saved them, with
// Undo; the conversation is kept for next time. The sphere's state is set only from real events (Sphere.tsx).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, ArrowLeft, Check, Undo2, X, Pencil, ImageIcon, Mic, Square } from "lucide-react";
import type { ManagerData, Knows, PostView, StrategyView } from "@/lib/manager/overview";
import type { ChangeCard, ManagerAnswer } from "@/lib/manager/converse";
import type { ChangeField } from "@/lib/manager/changes";
import { routeOf } from "@/lib/manager/route";
import type { ThreadMsg } from "@/lib/manager/thread";
import type { AskAnswer, AskMessage } from "@/lib/ask";
import { isPlanError, type PlanError } from "@/lib/planErrors";
import { viewerTimeZone } from "@/lib/publishing/timing";
import { askApi, AnswerView } from "@/components/AskSocia";
import PlanNotice from "@/components/PlanNotice";
import { Button, Textarea } from "@/components/system";
import { useSpeech } from "@/components/studio/useSpeech";
import PlanRun, { type PlanMsgData } from "./PlanRun";
import KnowsPanel from "./Knows";
import { ProgressPart, RecommendationsPart, StrategyNotes, WeekPart } from "./Briefing";
import { ExperimentsPart } from "./Experiments";
import Notebook, { RefLine } from "./Notebook";
import { Sphere, SPHERE_LABEL, WeekRing, type SphereState } from "./Sphere";

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const localDay = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function greetingFor(tz: string, name: string | null): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const part = h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
  return `${part}${name ? `, ${name}` : ""}.`;
}

/** Reads the manager's streamed answer: its text as it is written, then the whole answer. */
async function managerApi(messages: { role: "user" | "assistant"; content: string }[], tz: string, onText: (t: string) => void, post: { platform: string; id: string } | null = null) {
  const res = await fetch("/api/manager/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages, tz, ...(post ? { post } : {}) }) });
  if (!res.ok || !res.body || !(res.headers.get("content-type") ?? "").includes("ndjson")) {
    const j = await res.json().catch(() => ({}));
    if (isPlanError(j)) return { planError: j as PlanError };
    throw new Error((j as { error?: string }).error ?? "SOCIA couldn't answer right now. Nothing was charged.");
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", final: Record<string, unknown> | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: !done });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const o = JSON.parse(line) as Record<string, unknown>;
        if (o.type === "text" && typeof o.text === "string") onText(o.text); else final = o;
      } catch { /* a broken line is skipped */ }
    }
    if (done) break;
  }
  if (!final) throw new Error("SOCIA's answer was cut off. Nothing was charged. Try again.");
  if (final.type === "error") throw new Error((final.error as string) ?? "SOCIA couldn't answer right now.");
  return final as { answer: ManagerAnswer; knows?: Knows; strategy?: StrategyView };
}

function suggestionsFor(d: ManagerData): string[] {
  const out = ["What's our strategy so far?"];
  out.push(d.week.when === "next" ? "What's planned for next week?" : "Give me my content plan for next week");
  if (d.connected.length) out.push("Why aren't our videos performing better?");
  if (d.growth?.active.length || d.growth?.results.length) out.push("What have our experiments shown?");
  out.push(d.knows.remembered.length ? "What have I told you I don't want?" : "I don't like promotional videos");
  return out;
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };

/** A post as a small picture and its title; the picture is left out when the platform's link no longer loads. */
function PostThumb({ p }: { p: PostView }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="mg-thumb">
      {p.thumb && !broken
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : <span className="mg-thumb-none" aria-hidden>{p.format}</span>}
    </span>
  );
}

function ChangeCardView({ c, kept, canEdit, onApprove, onUndo, onDismiss }: {
  c: ChangeCard;
  /** False when what this card saved was removed since, elsewhere ("Forget" under What I know). */
  kept: boolean;
  canEdit: boolean;
  onApprove: (c: ChangeCard, value: string) => Promise<string | null>; onUndo: (c: ChangeCard) => Promise<string | null>; onDismiss: (c: ChangeCard) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(c.value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (f: () => Promise<string | null>) => { setBusy(true); setError(null); const e = await f(); setBusy(false); if (e) setError(e); else setEditing(false); };
  const head = c.state === "saved" ? (kept ? "Saved" : "Removed since") : c.state === "approve" ? "Proposed change" : c.state === "undone" ? "Undone" : c.state === "dismissed" ? "Not changed" : "Not saved";
  return (
    <div className={`mg-change is-${c.state === "saved" && !kept ? "undone" : c.state}`}>
      <p className="mg-change-head">{c.state === "saved" && kept && <Check size={13} aria-hidden />}{head}<span>{c.label}</span></p>
      {editing ? (
        <form onSubmit={(e) => { e.preventDefault(); void act(() => onApprove(c, value)); }} className="mg-edit">
          <label className="mg-visually-hidden" htmlFor={`mg-c-${c.key}`}>{c.label}</label>
          <Textarea id={`mg-c-${c.key}`} rows={3} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          <div className="mg-row">
            <Button type="submit" size="sm" variant="primary" busy={busy}>Save this</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="mg-diff">
          {c.from && c.field !== "like" && c.field !== "dislike" && c.field !== "rule" && c.field !== "forget" && <span className="mg-was">{c.from}</span>}
          <span className="mg-now">{c.to ?? c.value}</span>
        </div>
      )}
      {c.ref && <RefLine r={c.ref} />}
      {c.why && !editing && <p className="mg-why">{c.why}</p>}
      {c.note && <p className="mg-why">{c.note}</p>}
      {error && <p className="mg-error" role="alert">{error}</p>}
      {canEdit && !editing && (
        <div className="mg-row">
          {c.state === "approve" && <>
            <Button size="sm" variant="primary" busy={busy} onClick={() => void act(() => onApprove(c, c.value))}><Check size={13} aria-hidden /> Approve</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}><Pencil size={13} aria-hidden /> Edit</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDismiss(c)}><X size={13} aria-hidden /> Not now</Button>
          </>}
          {c.state === "saved" && kept && c.entryId && <Button size="sm" variant="ghost" busy={busy} onClick={() => void act(() => onUndo(c))}><Undo2 size={13} aria-hidden /> Undo</Button>}
        </div>
      )}
    </div>
  );
}

/** Whether a remembered like, dislike or rule a card saved is still remembered. Other changes are always kept as saved. */
function stillKept(c: ChangeCard, k: Knows): boolean {
  if (c.field !== "like" && c.field !== "dislike" && c.field !== "rule") return true;
  return k.remembered.some((r) => r.kind === c.field && r.text === (c.to ?? c.value));
}

type ViewKind = "strategy" | "week" | "results" | "experiments" | "attention" | "memory" | "plan";
type View = { kind: ViewKind; msgId?: string };
const VIEW_LABEL: Record<ViewKind, string> = { strategy: "Strategy", week: "This week", results: "Results", experiments: "Experiments", attention: "What needs you", memory: "What I know", plan: "The plan" };
const LENSES: ViewKind[] = ["strategy", "week", "results", "experiments", "attention", "memory"];
/** The view an answer's card points to. */
const CARD_VIEW: Record<string, ViewKind> = { strategy: "strategy", week: "week", progress: "results", performance: "results", experiments: "experiments", recommendations: "attention", knows: "memory" };

export default function ManagerWorkspace({ initial, greeting: serverGreeting }: { initial: ManagerData; greeting: string }) {
  const [data, setData] = useState(initial);
  const [thread, setThread] = useState<ThreadMsg[] | null>(null);
  const [threadError, setThreadError] = useState(false);
  const [mode, setMode] = useState<"home" | "talk">("home");
  const [view, setView] = useState<View | null>(null);
  const [mountedPlans, setMountedPlans] = useState<Set<string>>(new Set());
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<string | null>(null);
  const [greeting, setGreeting] = useState(serverGreeting);
  const [tz, setTz] = useState("UTC");
  const [today, setToday] = useState(initial.today);
  const [applied, setAppliedMap] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState(false);
  const [about, setAbout] = useState<PostView | null>(null);
  const [focused, setFocused] = useState(false);
  // What the sphere shows, each from a real event.
  const [typing, setTyping] = useState(false);
  const [reading, setReading] = useState(false);
  const [planWorking, setPlanWorking] = useState(false);
  const [saving, setSaving] = useState(0);
  const [ready, setReady] = useState(false);
  const impulse = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fresh = useRef(new Set<string>());
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spokenFrom = useRef("");
  const speech = useSpeech((words) => setText((spokenFrom.current ? `${spokenFrom.current} ${words}` : words).slice(0, 4000)));

  // The viewer's own clock decides the greeting and "next week".
  useEffect(() => {
    const z = viewerTimeZone() ?? "UTC";
    setTz(z); setToday(localDay(z)); setGreeting(greetingFor(z, initial.firstName));
  }, [initial.firstName]);

  // The conversation from earlier visits.
  useEffect(() => {
    fetch("/api/manager/thread").then((r) => (r.ok ? r.json() : Promise.reject(r))).then((j: { messages: ThreadMsg[] }) => setThread(j.messages ?? [])).catch(() => { setThread([]); setThreadError(true); });
  }, []);

  const flashReady = useCallback(() => {
    setReady(true);
    if (readyTimer.current) clearTimeout(readyTimer.current);
    readyTimer.current = setTimeout(() => setReady(false), 2200);
  }, []);

  const persist = useCallback((msgs: ThreadMsg[]) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      fetch("/api/manager/thread", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: msgs }) }).catch(() => undefined);
    }, 400);
  }, []);
  const write = useCallback((f: (m: ThreadMsg[]) => ThreadMsg[]) => {
    setThread((cur) => { const next = f(cur ?? []); persist(next); return next; });
  }, [persist]);
  const patchMsg = useCallback((id: string, data: unknown) => write((m) => m.map((x) => (x.id === id ? { ...x, data } : x))), [write]);

  useEffect(() => { if (mode === "talk") endRef.current?.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [thread?.length, live, mode]);

  const refresh = useCallback(() => {
    fetch(`/api/manager/overview?tz=${encodeURIComponent(tz)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.data) setData(j.data); }).catch(() => undefined);
  }, [tz]);
  const patchKnows = (k?: Knows, s?: StrategyView) => {
    if (!k) return;
    setData((d) => ({ ...d, knows: k, ...(s ? { strategy: { ...s, working: d.strategy.working, workingGap: d.strategy.workingGap } } : {}) }));
  };

  const saveField = useCallback(async (field: ChangeField, value: string, from: "chat" | "edit" = "edit", post: { platform: string; id: string } | null = null): Promise<{ error: string | null; entryId?: string; from?: string | null; to?: string | null }> => {
    setSaving((n) => n + 1);
    try {
      const res = await fetch("/api/manager/changes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", field, value, from, ...(post ? { post } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return { error: j.same ? "That's already what SOCIA has saved." : j.error ?? "It couldn't be saved. Nothing was changed." };
      patchKnows(j.knows, j.strategy);
      flashReady();
      return { error: null, entryId: j.entry?.id, from: j.entry?.from ?? null, to: j.entry?.to ?? null };
    } catch { return { error: "SOCIA couldn't be reached. Nothing was changed." }; }
    finally { setSaving((n) => n - 1); }
  }, [flashReady]);
  const undoEntry = useCallback(async (id: string): Promise<string | null> => {
    setSaving((n) => n + 1);
    try {
      const res = await fetch("/api/manager/changes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "undo", id }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return j.error ?? "It couldn't be undone.";
      patchKnows(j.knows, j.strategy);
      return null;
    } catch { return "SOCIA couldn't be reached. Nothing was changed."; }
    finally { setSaving((n) => n - 1); }
  }, []);
  /** "More like this" on a post: a like that keeps the post, saved without a model call. */
  const moreLike = useCallback((p: PostView) => saveField("like", "", "edit", { platform: p.platform, id: p.id }), [saveField]);

  const updateChange = (msgId: string, key: string, patch: Partial<ChangeCard>) =>
    write((m) => m.map((x) => {
      if (x.id !== msgId) return x;
      const d = x.data as { answer: ManagerAnswer };
      return { ...x, data: { ...d, answer: { ...d.answer, changes: d.answer.changes.map((c) => (c.key === key ? { ...c, ...patch } : c)) } } };
    }));

  /** Opens a view on the stage. Asked for by the person, focus moves to it; opened by an answer, focus stays put. */
  const open = useCallback((v: View, by: "person" | "answer" = "person") => {
    if (v.kind === "plan" && v.msgId) setMountedPlans((s) => (s.has(v.msgId!) ? s : new Set(s).add(v.msgId!)));
    setView(v);
    focusStage.current = by === "person";
  }, []);
  // Focus moves into a view the person opened once it is on screen.
  const focusStage = useRef(false);
  useEffect(() => {
    if (view && focusStage.current) { focusStage.current = false; stageRef.current?.focus(); }
  }, [view]);
  // Each view opens at its top, not where the one before it was left.
  useEffect(() => { stageRef.current?.scrollTo({ top: 0 }); }, [view?.kind]);
  const close = useCallback(() => { setView(null); inputRef.current?.focus(); }, []);

  useEffect(() => {
    if (!view) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, close]);

  const send = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy || thread == null) return;
    const post = about;
    if (speech.listening) speech.stop();
    setText(""); setAbout(null); setPicking(false); setMode("talk"); setBusy(true); setReading(Boolean(post)); setTyping(false);
    const last = [...thread].reverse().find((m) => m.role !== "user" && m.role !== "note");
    const lastAsk = last?.role === "ask" ? (last.data as { answer?: AskAnswer })?.answer : null;
    // A message about one of their posts is the manager's: it is the one that can see the post and keep it.
    const route = post ? { to: "manager" as const } : routeOf(q, { hasWork: Boolean(lastAsk?.draft) });
    const user: ThreadMsg = { id: newId(), role: "user", text: q, at: new Date().toISOString(), ...(post ? { data: { post } } : {}) };
    write((m) => [...m, user]);
    try {
      if (route.to === "plan") {
        const id = newId();
        fresh.current.add(id);
        write((m) => [...m, { id, role: "plan", text: "", at: new Date().toISOString(), data: { week: ("week" in route ? route.week : undefined) ?? "next" } satisfies PlanMsgData }]);
        open({ kind: "plan", msgId: id }, "answer");
      } else if (route.to === "ask") {
        // Ask SOCIA's engine, with the pieces it wrote earlier in this conversation as its history.
        const history: AskMessage[] = [...thread, user].filter((m) => m.role === "user" || m.role === "ask").slice(-12)
          .map((m) => (m.role === "user" ? { role: "user", content: m.text } : { role: "assistant", content: m.text, answer: (m.data as { answer?: AskAnswer })?.answer }));
        setLive("");
        const r = await askApi({ page: "global", ...(lastAsk?.brief ? { brief: lastAsk.brief } : {}) }, history, (t) => setLive(t));
        if (!r.ok) write((m) => [...m, { id: newId(), role: "note", text: r.planError.error, at: new Date().toISOString(), data: { planError: r.planError } }]);
        else {
          const a = r.answer;
          write((m) => [...m, { id: newId(), role: "ask", text: a.draft ? `${a.text}\n\n${a.draft.title}:\n${a.draft.body}` : a.text, at: new Date().toISOString(), data: { answer: a } }]);
          flashReady();
        }
      } else {
        const history = [...thread, user].filter((m) => m.role === "user" || m.role === "manager" || m.role === "ask").slice(-10)
          .map((m) => {
            const p = m.role === "user" ? (m.data as { post?: PostView } | undefined)?.post : null;
            return { role: m.role === "user" ? "user" as const : "assistant" as const, content: p ? `(About their ${PLATFORM[p.platform] ?? p.platform} ${p.format} "${p.title}") ${m.text}` : m.text };
          });
        setLive("");
        const r = await managerApi(history, tz, (t) => setLive(t), post ? { platform: post.platform, id: post.id } : null);
        if ("planError" in r) write((m) => [...m, { id: newId(), role: "note", text: r.planError.error, at: new Date().toISOString(), data: { planError: r.planError } }]);
        else {
          patchKnows(r.knows, r.strategy);
          write((m) => [...m, { id: newId(), role: "manager", text: r.answer.text, at: new Date().toISOString(), data: { answer: r.answer } }]);
          // Beside the conversation the view the answer points to opens with it; on a narrow screen it would cover the
          // answer, so there it waits behind its button under the reply.
          const first = r.answer.cards.map((c) => CARD_VIEW[c]).find(Boolean);
          if (first && window.matchMedia("(min-width: 1080px)").matches) open({ kind: first }, "answer");
          flashReady();
        }
      }
    } catch (e) {
      write((m) => [...m, { id: newId(), role: "note", text: (e as Error).message || "SOCIA couldn't answer right now.", at: new Date().toISOString() }]);
    } finally {
      setLive(null); setBusy(false); setReading(false);
      inputRef.current?.focus();
    }
  };

  const startOver = async () => {
    const res = await fetch("/api/manager/thread", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "new" }) }).catch(() => null);
    if (res?.ok) { setThread([]); setMode("home"); setView(null); }
  };

  const onType = (v: string) => {
    setText(v);
    impulse.current += 1;
    setTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), 1400);
  };
  // The input grows with what is written, up to a few lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
    el.style.overflowY = el.scrollHeight > 168 ? "auto" : "hidden";
  }, [text]);

  const sphere: SphereState = planWorking ? "creating" : saving > 0 ? "saving" : busy ? (live ? "writing" : reading ? "reading" : "thinking") : speech.listening || typing ? "listening" : ready ? "ready" : "idle";
  const line = SPHERE_LABEL[sphere] ?? greeting;

  const suggestions = useMemo(() => (about ? ["Make more like this", "What worked in this one?", "Don't make posts like this"] : suggestionsFor(data)), [data, about]);
  const hasThread = (thread?.length ?? 0) > 0;
  const planWeek = (w: "this" | "next") => void send(w === "this" ? "Make my content plan for this week" : "Give me my content plan for next week");
  const planMsgs = (thread ?? []).filter((m) => m.role === "plan");
  // Posts waiting for approval, unless a recommendation already says so.
  const waitingLine = data.week.waiting.team > 0 && !data.recommendations.some((r) => r.href?.includes("approvals"));
  const needs = data.recommendations.length + (waitingLine ? 1 : 0);
  const showSuggestions = !busy && !text && (about != null || (focused && mode === "home"));

  const input = (
    <div className="mg-dock">
      {picking && data.posts.length > 0 && (
        <div className="mg-pick" role="group" aria-label="Your latest posts">
          <p>Which post? SOCIA reads its format, subject and numbers.</p>
          <ul>
            {data.posts.map((p) => (
              <li key={`${p.platform}:${p.id}`}>
                <button type="button" aria-pressed={about?.id === p.id} onClick={() => { setAbout(p); setPicking(false); inputRef.current?.focus(); }}>
                  <PostThumb p={p} />
                  <span className="mg-pick-title">{p.title}</span>
                  <small>{PLATFORM[p.platform]} {p.format}{p.date ? `, ${shortDay(p.date)}` : ""}{p.value != null && p.metricName ? `, ${p.value.toLocaleString("en-US")} ${p.metricName}` : ""}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {showSuggestions && (
        <div className="mg-suggest" aria-label="Things to ask">
          {suggestions.map((s) => <button key={s} type="button" className="mg-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => void send(s)}>{s}</button>)}
        </div>
      )}
      <form className="mg-input" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        {about && (
          <p className="mg-about">
            <PostThumb p={about} />
            <span>About your {PLATFORM[about.platform]} {about.format} <b>{about.title}</b></span>
            <button type="button" className="mg-icon" onClick={() => setAbout(null)} aria-label="Remove the post"><X size={14} aria-hidden /></button>
          </p>
        )}
        {data.posts.length > 0 && (
          <button type="button" className="mg-icon" aria-expanded={picking} onClick={() => setPicking((v) => !v)} aria-label="Point at one of your posts" title="Point at one of your posts">
            <ImageIcon size={17} aria-hidden />
          </button>
        )}
        <label htmlFor="mg-input" className="mg-visually-hidden">Message your manager</label>
        <textarea
          id="mg-input" ref={inputRef} rows={1} value={text} maxLength={4000}
          placeholder={about ? "What about this post? For example: make more like this" : speech.listening ? "Listening. Press stop when you're done." : mode === "talk" ? "Reply" : "Tell me what you need"}
          onChange={(e) => onType(e.target.value)}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }}
        />
        {speech.supported && (
          <button type="button" className={`mg-icon${speech.listening ? " is-on" : ""}`} aria-pressed={speech.listening}
            onClick={() => { if (!speech.listening) spokenFrom.current = text.trim(); speech.toggle(); }}
            aria-label={speech.listening ? "Stop listening" : "Speak instead of typing"} title={speech.listening ? "Stop listening" : "Speak instead of typing"}>
            {speech.listening ? <Square size={14} aria-hidden /> : <Mic size={17} aria-hidden />}
          </button>
        )}
        <button type="submit" className="mg-send" disabled={!text.trim() || busy || thread == null} aria-label="Send"><ArrowUp size={16} aria-hidden /></button>
      </form>
      {speech.error && <p className="mg-error" role="alert">{speech.error}</p>}
      <nav className="mg-lenses" aria-label="Open a view">
        {mode === "home" && hasThread && <button type="button" className="mg-lens" onClick={() => setMode("talk")}>Our conversation</button>}
        {LENSES.map((k) => (
          <button key={k} type="button" className="mg-lens" aria-pressed={view?.kind === k} onClick={() => (view?.kind === k ? close() : open({ kind: k }))}>
            {VIEW_LABEL[k]}{k === "attention" && needs > 0 && <span className="mg-lens-n">{needs}</span>}
          </button>
        ))}
      </nav>
    </div>
  );

  const viewsFor = (a: ManagerAnswer) => [...new Set(a.cards.map((c) => CARD_VIEW[c]).filter(Boolean))];

  const since = data.since;
  return (
    <div className={`mg mg--${mode}${view ? " has-view" : ""}`}>
      <h1 className="mg-visually-hidden">Your social media manager{data.brand ? ` for ${data.brand}` : ""}</h1>
      <div className="mg-field">
        {mode === "talk" && (
          <header className="mg-talk-head">
            <button type="button" className="mg-link" onClick={() => { setMode("home"); setView(null); refresh(); }}><ArrowLeft size={14} aria-hidden /> Back</button>
            {hasThread && <button type="button" className="mg-link" disabled={busy} onClick={() => void startOver()}>New conversation</button>}
          </header>
        )}

        <div className="mg-presence">
          <div className="mg-orb" onClick={() => inputRef.current?.focus()}>
            <Sphere state={sphere} size={420} impulse={impulse} />
            {mode === "home" && <WeekRing size={420} week={data.week} today={today} onOpen={() => open({ kind: "week" })} />}
          </div>
          <div className="mg-voice">
            <p className="mg-state" role="status" aria-live="polite">{line}</p>
            {mode === "home" && data.focus && <p className="mg-line">{data.focus}</p>}
          </div>
        </div>

        {mode === "talk" && (
          <>
            {threadError && <p className="mg-note" role="status">Your earlier conversation couldn&apos;t be loaded. New messages are still saved.</p>}
            <ol className="mg-thread">
              {(thread ?? []).map((m, i) => {
                const latest = i === thread!.length - 1;
                if (m.role === "user") {
                  const p = (m.data as { post?: PostView } | undefined)?.post;
                  return (
                    <li key={m.id} className="mg-msg is-user">
                      {p && <p className="mg-about is-sent"><PostThumb p={p} /><span>About your {PLATFORM[p.platform] ?? p.platform} {p.format} <b>{p.title}</b></span></p>}
                      <p>{m.text}</p>
                    </li>
                  );
                }
                if (m.role === "note") {
                  const pe = (m.data as { planError?: PlanError } | undefined)?.planError;
                  return <li key={m.id} className="mg-msg is-note">{pe && isPlanError(pe) ? <PlanNotice error={pe} compact /> : <p className="mg-error">{m.text}</p>}</li>;
                }
                if (m.role === "plan") {
                  const d = (m.data ?? { week: "next" }) as PlanMsgData;
                  return (
                    <li key={m.id} className="mg-msg is-socia">
                      <p>{d.week === "this" ? "This week's plan" : "Next week's plan"}{d.planId ? ", in your Planner." : "."}</p>
                      <div className="mg-opens"><button type="button" className="mg-open" aria-pressed={view?.kind === "plan" && view.msgId === m.id} onClick={() => open({ kind: "plan", msgId: m.id })}>Open the plan</button></div>
                    </li>
                  );
                }
                if (m.role === "ask") {
                  const a = (m.data as { answer?: AskAnswer } | undefined)?.answer;
                  return (
                    <li key={m.id} className="mg-msg is-socia">
                      {a ? <AnswerView a={a} applied={applied} setApplied={(k, v) => setAppliedMap((x) => ({ ...x, [k]: v }))} onAsk={latest ? (t) => void send(t) : undefined} /> : <p>{m.text}</p>}
                    </li>
                  );
                }
                const a = (m.data as { answer?: ManagerAnswer } | undefined)?.answer;
                const views = a ? viewsFor(a) : [];
                return (
                  <li key={m.id} className="mg-msg is-socia">
                    {(a?.text ?? m.text).split(/\n{2,}/).map((p, k) => <p key={k}>{p}</p>)}
                    {a?.notice && <p className="mg-notice" role="status">{a.notice}</p>}
                    {a?.changes.map((c) => (
                      <ChangeCardView
                        key={c.key} c={c} kept={stillKept(c, data.knows)} canEdit={data.canEdit}
                        onApprove={async (cc, v) => { const r = await saveField(cc.field, v, "chat", cc.ref ? { platform: cc.ref.platform, id: cc.ref.id } : null); if (!r.error) updateChange(m.id, cc.key, { state: "saved", entryId: r.entryId, from: r.from ?? cc.from, to: r.to ?? v, value: v }); return r.error; }}
                        onUndo={async (cc) => { const e = await undoEntry(cc.entryId!); if (!e) updateChange(m.id, cc.key, { state: "undone" }); return e; }}
                        onDismiss={(cc) => updateChange(m.id, cc.key, { state: "dismissed" })}
                      />
                    ))}
                    {a && a.recommendations.length > 0 && <RecommendationsPart items={a.recommendations} title={null} />}
                    {(views.length > 0 || a?.cards.includes("plan_offer")) && (
                      <div className="mg-opens">
                        {views.map((k) => <button key={k} type="button" className="mg-open" aria-pressed={view?.kind === k} onClick={() => open({ kind: k })}>{VIEW_LABEL[k]}</button>)}
                        {a?.cards.includes("plan_offer") && <button type="button" className="mg-open is-act" disabled={busy} onClick={() => planWeek("next")}>Make next week&apos;s plan</button>}
                      </div>
                    )}
                  </li>
                );
              })}
              {busy && live && (
                <li className="mg-msg is-socia is-live" aria-busy>
                  {live.split(/\n{2,}/).map((p, k) => <p key={k}>{p}</p>)}
                </li>
              )}
            </ol>
          </>
        )}
        {input}
        {/* After the input, so scrolling here leaves the newest message above it, never behind it. */}
        {mode === "talk" && <div ref={endRef} />}
      </div>

      <section ref={stageRef} className="mg-stage" hidden={!view} tabIndex={-1} aria-label={view ? VIEW_LABEL[view.kind] : undefined}>
        <div className="mg-stage-bar">
          <button type="button" className="mg-icon" onClick={close} aria-label={view ? `Close ${VIEW_LABEL[view.kind].toLowerCase()}` : "Close"}><X size={16} aria-hidden /></button>
        </div>
        <div className="mg-stage-body">
          {view?.kind === "strategy" && <><Notebook data={data} onEdit={() => open({ kind: "memory" })} /><StrategyNotes data={data} /></>}
          {view?.kind === "week" && <WeekPart data={data} onPlan={planWeek} />}
          {view?.kind === "results" && <ProgressPart data={data} onMore={moreLike} onUndo={undoEntry} />}
          {view?.kind === "experiments" && <ExperimentsPart g={data.growth} connected={data.connected.length > 0} canEdit={data.canEdit} />}
          {view?.kind === "attention" && (
            <>
              <section className="mg-part" aria-labelledby="mg-att">
                <header className="mg-part-head">
                  <h2 id="mg-att">What needs you</h2>
                  {since && <p>Since we last spoke on {shortDay(since.at)}: {since.lines.join(" ")}</p>}
                </header>
                {waitingLine && <p><Link href="/plan/calendar?view=approvals">{data.week.waiting.team} {data.week.waiting.team === 1 ? "post is" : "posts are"} waiting for approval</Link></p>}
              </section>
              <RecommendationsPart items={data.recommendations} title={null} />
            </>
          )}
          {view?.kind === "memory" && (
            <section className="mg-part" aria-labelledby="mg-knows-h">
              <header className="mg-part-head"><h2 id="mg-knows-h">What I know</h2></header>
              <KnowsPanel knows={data.knows} canEdit={data.canEdit} onSave={async (f, v) => (await saveField(f, v)).error} onUndo={undoEntry} />
              <p className="mg-source">Also in <Link href="/settings">Settings</Link>, where the same details are kept.</p>
            </section>
          )}
          {planMsgs.filter((m) => mountedPlans.has(m.id)).map((m) => (
            <div key={m.id} hidden={!(view?.kind === "plan" && view.msgId === m.id)}>
              <PlanRun data={(m.data ?? { week: "next" }) as PlanMsgData} fresh={fresh.current.has(m.id)} today={today} tz={tz}
                onChange={(nd) => patchMsg(m.id, nd)} onFinished={() => { refresh(); flashReady(); }} onWorking={setPlanWorking} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
