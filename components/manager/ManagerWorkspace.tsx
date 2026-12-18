"use client";

// SOCIA Manager: the customer's social media manager in one place, laid out as a desk. The conversation and the
// briefing (drawn from saved data, no AI call) on the left; the notebook with the strategy and everything the
// customer told SOCIA on the right, always open, so a saved change lands in front of them. Each message goes where it can be answered properly
// (lib/manager/route.ts): a plan to the Planner's engine, a script or a schedule to Ask SOCIA's, the rest to the
// manager. Changes are shown as the server saved them, with Undo; the conversation is kept for next time.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, ArrowLeft, Check, Undo2, X, Pencil, ImageIcon } from "lucide-react";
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
import { Button, Drawer, Textarea } from "@/components/system";
import PlanRun, { type PlanMsgData } from "./PlanRun";
import KnowsPanel from "./Knows";
import { PerformancePart, ProgressPart, RecommendationsPart, StrategyPart, WeekPart } from "./Briefing";
import Notebook, { RefLine } from "./Notebook";
import { instrumentSerif } from "@/components/fonts/instrumentSerif";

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

function ChangeCardView({ c, canEdit, onApprove, onUndo, onDismiss }: {
  c: ChangeCard; canEdit: boolean;
  onApprove: (c: ChangeCard, value: string) => Promise<string | null>; onUndo: (c: ChangeCard) => Promise<string | null>; onDismiss: (c: ChangeCard) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(c.value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (f: () => Promise<string | null>) => { setBusy(true); setError(null); const e = await f(); setBusy(false); if (e) setError(e); else setEditing(false); };
  const head = c.state === "saved" ? "Saved" : c.state === "approve" ? "Proposed change" : c.state === "undone" ? "Undone" : c.state === "dismissed" ? "Not changed" : "Not saved";
  return (
    <div className={`mg-change is-${c.state}`}>
      <p className="mg-change-head">{c.state === "saved" && <Check size={13} aria-hidden />}{head}<span>{c.label}</span></p>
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
          {c.state === "saved" && c.entryId && <Button size="sm" variant="ghost" busy={busy} onClick={() => void act(() => onUndo(c))}><Undo2 size={13} aria-hidden /> Undo</Button>}
        </div>
      )}
    </div>
  );
}

export default function ManagerWorkspace({ initial, greeting: serverGreeting }: { initial: ManagerData; greeting: string }) {
  const [data, setData] = useState(initial);
  const [thread, setThread] = useState<ThreadMsg[] | null>(null);
  const [threadError, setThreadError] = useState(false);
  const [mode, setMode] = useState<"briefing" | "talk">("briefing");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<string | null>(null);
  const [knowsOpen, setKnowsOpen] = useState(false);
  const [greeting, setGreeting] = useState(serverGreeting);
  const [tz, setTz] = useState("UTC");
  const [today, setToday] = useState(initial.today);
  const [applied, setAppliedMap] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState(false);
  const [about, setAbout] = useState<PostView | null>(null);
  const fresh = useRef(new Set<string>());
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The viewer's own clock decides the greeting and "next week".
  useEffect(() => {
    const z = viewerTimeZone() ?? "UTC";
    setTz(z); setToday(localDay(z)); setGreeting(greetingFor(z, initial.firstName));
  }, [initial.firstName]);

  // The conversation from earlier visits.
  useEffect(() => {
    fetch("/api/manager/thread").then((r) => (r.ok ? r.json() : Promise.reject(r))).then((j: { messages: ThreadMsg[] }) => setThread(j.messages ?? [])).catch(() => { setThread([]); setThreadError(true); });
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
    try {
      const res = await fetch("/api/manager/changes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", field, value, from, ...(post ? { post } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return { error: j.same ? "That's already what SOCIA has saved." : j.error ?? "It couldn't be saved. Nothing was changed." };
      patchKnows(j.knows, j.strategy);
      return { error: null, entryId: j.entry?.id, from: j.entry?.from ?? null, to: j.entry?.to ?? null };
    } catch { return { error: "SOCIA couldn't be reached. Nothing was changed." }; }
  }, []);
  const undoEntry = useCallback(async (id: string): Promise<string | null> => {
    try {
      const res = await fetch("/api/manager/changes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "undo", id }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return j.error ?? "It couldn't be undone.";
      patchKnows(j.knows, j.strategy);
      return null;
    } catch { return "SOCIA couldn't be reached. Nothing was changed."; }
  }, []);
  /** "More like this" on a post: a like that keeps the post, saved without a model call. */
  const moreLike = useCallback((p: PostView) => saveField("like", "", "edit", { platform: p.platform, id: p.id }), [saveField]);

  const updateChange = (msgId: string, key: string, patch: Partial<ChangeCard>) =>
    write((m) => m.map((x) => {
      if (x.id !== msgId) return x;
      const d = x.data as { answer: ManagerAnswer };
      return { ...x, data: { ...d, answer: { ...d.answer, changes: d.answer.changes.map((c) => (c.key === key ? { ...c, ...patch } : c)) } } };
    }));

  const send = async (raw: string) => {
    const q = raw.trim();
    if (!q || busy || thread == null) return;
    const post = about;
    setText(""); setAbout(null); setPicking(false); setMode("talk"); setBusy(true);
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
        }
      }
    } catch (e) {
      write((m) => [...m, { id: newId(), role: "note", text: (e as Error).message || "SOCIA couldn't answer right now.", at: new Date().toISOString() }]);
    } finally {
      setLive(null); setBusy(false);
      inputRef.current?.focus();
    }
  };

  const startOver = async () => {
    const res = await fetch("/api/manager/thread", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "new" }) }).catch(() => null);
    if (res?.ok) { setThread([]); setMode("briefing"); }
  };

  const suggestions = useMemo(() => (about ? ["Make more like this", "What worked in this one?", "Don't make posts like this"] : suggestionsFor(data)), [data, about]);
  const hasThread = (thread?.length ?? 0) > 0;
  const lastAt = hasThread ? thread![thread!.length - 1].at : null;
  const planWeek = (w: "this" | "next") => void send(w === "this" ? "Make my content plan for this week" : "Give me my content plan for next week");

  const composer = (
    <div className={`mg-compose${mode === "talk" ? " is-docked" : ""}`}>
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
      <form className="mg-composer" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        {about && (
          <p className="mg-about">
            <PostThumb p={about} />
            <span>About your {PLATFORM[about.platform]} {about.format} <b>{about.title}</b></span>
            <button type="button" className="mg-icon" onClick={() => setAbout(null)} aria-label="Remove the post"><X size={14} aria-hidden /></button>
          </p>
        )}
        <label htmlFor="mg-input" className="mg-visually-hidden">Message SOCIA</label>
        <textarea
          id="mg-input" ref={inputRef} rows={mode === "talk" ? 1 : 2} value={text} maxLength={4000}
          placeholder={about ? "What about this post? For example: make more like this" : mode === "talk" ? "Reply to SOCIA" : "Ask about your strategy, your week or your results, or tell me what to change"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }}
        />
        <div className="mg-composer-actions">
          {data.posts.length > 0 && (
            <button type="button" className="mg-icon" aria-expanded={picking} onClick={() => setPicking((v) => !v)} aria-label="Point at one of your posts" title="Point at one of your posts">
              <ImageIcon size={16} aria-hidden />
            </button>
          )}
          <button type="submit" className="mg-send" disabled={!text.trim() || busy || thread == null} aria-label="Send"><ArrowUp size={16} aria-hidden /></button>
        </div>
      </form>
      {(mode === "briefing" || about) && (
        <div className="mg-suggest" aria-label="Things to ask">
          {suggestions.map((s) => <button key={s} type="button" className="mg-chip" disabled={busy || thread == null} onClick={() => void send(s)}>{s}</button>)}
        </div>
      )}
    </div>
  );

  const cardsFor = (a: ManagerAnswer) => a.cards.map((c) => {
    if (c === "strategy") return <StrategyPart key={c} data={data} full={false} />;
    if (c === "week") return <WeekPart key={c} data={data} onPlan={planWeek} />;
    if (c === "progress") return <ProgressPart key={c} data={data} chart={!a.cards.includes("performance")} onMore={moreLike} onUndo={undoEntry} />;
    if (c === "performance") return <PerformancePart key={c} data={data} onMore={moreLike} onUndo={undoEntry} />;
    if (c === "recommendations") return <RecommendationsPart key={c} items={data.recommendations} title="What I'd do next" />;
    if (c === "knows") return <button key={c} type="button" className="s-btn s-btn--secondary s-btn--sm" onClick={() => setKnowsOpen(true)}>Open what SOCIA knows</button>;
    return <button key={c} type="button" className="s-btn s-btn--primary s-btn--sm" disabled={busy} onClick={() => planWeek("next")}>Make next week&apos;s plan</button>;
  });

  const since = data.since;
  return (
    <div className={`mg mg--${mode} ${instrumentSerif.variable}`}>
      <div className="mg-main">
        {mode === "briefing" ? (
          <>
            <header className="mg-hello">
              <p className="mg-kicker">Your social media manager{data.brand ? ` for ${data.brand}` : ""}</p>
              <h1 className="mg-title">{greeting}</h1>
              {data.focus && <p className="mg-focus">{data.focus}</p>}
              {since && (
                <p className="mg-since"><span>Since we last spoke on {shortDay(since.at)}:</span> {since.lines.join(" ")}</p>
              )}
            </header>
            {composer}
            <div className="mg-quiet">
              {hasThread && (
                <button type="button" className="mg-link" onClick={() => setMode("talk")}>
                  Continue our conversation<span>{lastAt ? `, last message ${shortDay(lastAt)}` : ""}</span>
                </button>
              )}
              <button type="button" className="mg-link mg-phone-only" onClick={() => setKnowsOpen(true)}>What SOCIA knows about {data.brand ?? "your business"}</button>
            </div>
            <div className="mg-briefing">
              <WeekPart data={data} onPlan={planWeek} />
              <ProgressPart data={data} onMore={moreLike} onUndo={undoEntry} />
              <RecommendationsPart items={data.recommendations} />
            </div>
          </>
        ) : (
          <>
            <header className="mg-talk-head">
              <button type="button" className="mg-link" onClick={() => { setMode("briefing"); refresh(); }}><ArrowLeft size={14} aria-hidden /> Briefing</button>
              <div className="mg-row">
                <button type="button" className="mg-link mg-phone-only" onClick={() => setKnowsOpen(true)}>Our strategy</button>
                {hasThread && <button type="button" className="mg-link" disabled={busy} onClick={() => void startOver()}>Start a new conversation</button>}
              </div>
            </header>
            {threadError && <p className="mg-note" role="status">Your earlier conversation couldn&apos;t be loaded. New messages are still saved.</p>}
            <ol className="mg-thread" aria-live="polite">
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
                      <PlanRun data={d} fresh={fresh.current.has(m.id)} today={today} tz={tz} onChange={(nd) => patchMsg(m.id, nd)} onFinished={refresh} />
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
                return (
                  <li key={m.id} className="mg-msg is-socia">
                    {(a?.text ?? m.text).split(/\n{2,}/).map((p, k) => <p key={k}>{p}</p>)}
                    {a?.notice && <p className="mg-notice" role="status">{a.notice}</p>}
                    {a?.changes.map((c) => (
                      <ChangeCardView
                        key={c.key} c={c} canEdit={data.canEdit}
                        onApprove={async (cc, v) => { const r = await saveField(cc.field, v, "chat", cc.ref ? { platform: cc.ref.platform, id: cc.ref.id } : null); if (!r.error) updateChange(m.id, cc.key, { state: "saved", entryId: r.entryId, from: r.from ?? cc.from, to: r.to ?? v, value: v }); return r.error; }}
                        onUndo={async (cc) => { const e = await undoEntry(cc.entryId!); if (!e) updateChange(m.id, cc.key, { state: "undone" }); return e; }}
                        onDismiss={(cc) => updateChange(m.id, cc.key, { state: "dismissed" })}
                      />
                    ))}
                    {a && a.recommendations.length > 0 && <RecommendationsPart items={a.recommendations} title="What I'd do" />}
                    {a && a.cards.length > 0 && <div className="mg-cards">{cardsFor(a)}</div>}
                  </li>
                );
              })}
              {busy && (
                <li className="mg-msg is-socia is-live" aria-busy>
                  {live ? live.split(/\n{2,}/).map((p, k) => <p key={k}>{p}</p>) : <p className="mg-thinking" role="status">SOCIA is reading your account</p>}
                </li>
              )}
            </ol>
            <div ref={endRef} />
            {composer}
          </>
        )}
      </div>
      <Notebook data={data} onEdit={() => setKnowsOpen(true)} />
      <Drawer open={knowsOpen} onOpenChange={setKnowsOpen} title="What SOCIA knows" width={560}>
        <KnowsPanel
          knows={data.knows} canEdit={data.canEdit}
          onSave={async (f, v) => (await saveField(f, v)).error}
          onUndo={undoEntry}
        />
        <p className="mg-source">Also in <Link href="/settings">Settings</Link>, where the same details are kept.</p>
      </Drawer>
    </div>
  );
}
