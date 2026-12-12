"use client";

// "Tell SOCIA what to change": one box at the top of the editor where the
// person types, or presses the microphone and says, what they want done to
// the cut ("mute the background sound", "make the captions bigger", "cut the
// second shot", "add 'come see this rug' over the close-ups"). The words go
// to /api/studio/builds/[id]/instruct, the changed cut comes back as one
// undoable change in the editor, and SOCIA says what it did and what it
// could not. Speech is the browser's own recognition (Chrome, Edge, Safari);
// where it isn't there the microphone says so and typing works the same.
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Loader2, Send } from "lucide-react";
import { useSpeech } from "./useSpeech";
import MicButton from "./MicButton";
import type { Edl, RegenerateDirective } from "@/lib/studioClips/types";

export type InstructReply = { edl: Edl; reply: string; done: string[]; skipped: string[]; regenerate: RegenerateDirective | null; regenerateAsk?: string; changed: boolean };

const EXAMPLES = ["mute the background sound", "captions bigger", "cut the second shot", "no transitions", "add “come see this rug” over the close-ups", "make it shorter"];

/** One-tap revisions after the first cut. Each goes through the same route as typed words, so the editor says what it did and what it couldn't. */
export const QUICK_CHANGES = [
  "Make it faster: shorter shots and tighter gaps",
  "Add more animated text on the key points",
  "Make it more cinematic: slower, smoother, a richer grade",
  "Reduce the effects and animations",
  "Change the captions to bold key words",
  "Show more of the product demo",
] as const;

export default function AskPanel({ buildId, edl, canEdit, busy, fixture, onApply, onRegenerate, remaking = false, remakeError = null, canRemake = true, seed }: {
  buildId: string;
  edl: Edl;
  canEdit: boolean;
  busy: boolean;
  fixture: boolean;
  /** The changed cut, to commit as one undoable step. */
  onApply: (next: Edl, reply: InstructReply) => void;
  /** SOCIA is making the cut again (a change only a new cut can make); and why the last try failed */
  remaking?: boolean;
  remakeError?: string | null;
  /** false for the person's own edit, which SOCIA never remakes */
  canRemake?: boolean;
  /** A structural re-cut asked for in words: the editor's own Make it again, with the person's words when they named the change. */
  onRegenerate: (directive: RegenerateDirective, ask?: string) => void;
  /** Words to start with (the Creative Review's "Ask SOCIA"), for the person to change or send. */
  seed?: string;
}) {
  const [text, setText] = useState(seed ?? "");
  const [sending, setSending] = useState(false);
  const [last, setLast] = useState<{ reply: string; done: string[]; skipped: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const edlRef = useRef(edl);
  useEffect(() => { edlRef.current = edl; }, [edl]);
  // Speaking: the words land in the box as they come; stop is "I'm done", then Do it sends.
  const speech = useSpeech((words) => setText(words));
  const listening = speech.listening;
  // chip: one of SOCIA's suggestion buttons, not the person's own words; it is never kept as a correction for later videos.
  const send = async (words: string, chip = false) => {
    const instruction = words.trim();
    if (!instruction || sending) return;
    setSending(true); setErr(null); setLast(null);
    try {
      if (fixture) {
        // The lab has no model: the box shows what a reply looks like.
        setLast({ reply: "In the lab nothing is sent; on SOCIA this applies the change to the cut.", done: [], skipped: [] });
        return;
      }
      const res = await fetch(`/api/studio/builds/${buildId}/instruct`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instruction, edl: edlRef.current, ...(canRemake ? {} : { noRemake: "manual" }), ...(chip ? { chip: true } : {}) }) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as (InstructReply & { error?: string }) | null) : null;
      if (!res) { setErr("SOCIA couldn't be reached. Check your connection and try again; the cut is unchanged."); return; }
      if (!res.ok || !j) { setErr(j?.error ?? "Couldn't apply that. Try saying it another way."); return; }
      setLast({ reply: j.reply, done: j.done, skipped: j.skipped });
      if (j.changed) onApply(j.edl, j);
      if (j.regenerate) onRegenerate(j.regenerate, j.regenerateAsk);
      setText("");
    } finally {
      setSending(false);
    }
  };

  const locked = !canEdit || busy || sending;
  return (
    <section className="ov-card sd-ask" aria-label="Tell SOCIA what to change">
      <div className="sd-ask-head"><b>Tell SOCIA what to change</b><small>Type it, or press the microphone and talk; press it again when you&apos;re done. SOCIA edits this cut; Undo takes it back.</small></div>
      <form className="sd-ask-row" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <textarea
          className="sd-ask-input"
          rows={2}
          value={text}
          placeholder={listening ? "Listening…" : `For example: ${EXAMPLES[Math.floor(Date.now() / 60000) % EXAMPLES.length]}`}
          disabled={locked && !listening}
          aria-label="What to change"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
        />
        <div className="sd-ask-btns">
          <MicButton supported={speech.supported} listening={listening} disabled={locked} onToggle={speech.toggle} labelIdle="Say what to change" />
          <button type="submit" className="ov-btn primary small" disabled={locked || !text.trim()}>{sending ? <Loader2 size={13} className="spin" /> : <Send size={13} />} Do it</button>
        </div>
      </form>
      <div className="sd-ask-quick" aria-label="Quick changes">
        {QUICK_CHANGES.map((q) => (
          <button key={q} type="button" className="sd-ask-chip" disabled={locked} onClick={() => void send(q, true)}>{q.split(":")[0]}</button>
        ))}
      </div>
      {remaking && <p className="sd-ask-reply" role="status"><Loader2 size={12} className="spin" aria-hidden /> SOCIA is making the cut again with your change. Undo brings back the cut you had.</p>}
      {!remaking && remakeError && <p className="sd-ask-err" role="alert"><AlertTriangle size={12} aria-hidden /> {remakeError}</p>}
      {(err ?? speech.error) && <p className="sd-ask-err" role="alert"><AlertTriangle size={12} aria-hidden /> {err ?? speech.error}</p>}
      {last && (
        <div className="sd-ask-reply" role="status">
          <p><Check size={12} aria-hidden /> {last.reply}</p>
          {last.done.length > 0 && <ul>{last.done.map((d, i) => <li key={i}>{d}</li>)}</ul>}
          {last.skipped.length > 0 && <ul className="is-off">{last.skipped.map((d, i) => <li key={i}>Not done: {d}</li>)}</ul>}
        </div>
      )}
    </section>
  );
}
