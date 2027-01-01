"use client";

// "Tell SOCIA what to change": one box at the top of the editor where the
// person types, or presses the microphone and says, what they want done to
// the video ("mute the background sound", "make the captions bigger", "add an
// animation when I say fresh dough"). The request itself runs in the editor
// (useAskSocia.ts), which covers the video while it is being remade; this is
// the box and, under it, the history: what was asked and what came of it.
// Speech is the browser's own recognition (Chrome, Edge, Safari); where it
// isn't there the microphone says so and typing works the same.
import { useState } from "react";
import { AlertTriangle, Check, CircleSlash, Loader2, Send, Undo2 } from "lucide-react";
import { Details } from "@/components/dashboard/motion";
import { useSpeech } from "./useSpeech";
import MicButton from "./MicButton";
import type { AskEntry } from "@/lib/studioClips/askHistory";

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

export const ASK_STATE: Record<AskEntry["state"], string> = { done: "Done", partly: "Partly done", nothing: "Not done", back: "Went back to before this" };
const ICON = { done: Check, partly: AlertTriangle, nothing: CircleSlash, back: Undo2 } as const;
/** Shown before "Show all". */
const FIRST = 3;

export default function AskPanel({ canEdit, busy, asking, error, asks, canGoBack, onSend, onGoBack, onShow, seed }: {
  canEdit: boolean;
  busy: boolean;
  /** SOCIA is working on a request (the cover over the video says what) */
  asking: boolean;
  /** why the last request didn't go through */
  error: string | null;
  /** the history, oldest first, and the requests the video can be put back to before */
  asks: AskEntry[];
  canGoBack: string[];
  /** true when the request was answered, so the box is emptied */
  onSend: (words: string, chip: boolean) => Promise<boolean>;
  onGoBack: (entry: AskEntry) => void;
  /** play the video from where a change shows */
  onShow: (sec: number) => void;
  /** Words to start with (the Creative Review's "Ask SOCIA"), for the person to change or send. */
  seed?: string;
}) {
  const [text, setText] = useState(seed ?? "");
  const [all, setAll] = useState(false);
  // Speaking: the words land in the box as they come; stop is "I'm done", then Do it sends.
  const speech = useSpeech((words) => setText(words));
  const listening = speech.listening;
  const locked = !canEdit || busy || asking;
  // chip: one of SOCIA's suggestion buttons, not the person's own words; it is never kept as a correction for later videos.
  const send = async (words: string, chip = false) => {
    if (!words.trim() || locked) return;
    if (await onSend(words, chip) && !chip) setText("");
  };
  const newest = [...asks].reverse();
  const list = all ? newest : newest.slice(0, FIRST);

  return (
    <section className="ov-card sd-ask" aria-label="Tell SOCIA what to change">
      <form className="sd-ask-row" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <textarea
          className="sd-ask-input"
          rows={2}
          value={text}
          maxLength={600}
          placeholder={listening ? "Listening…" : `For example: ${EXAMPLES[Math.floor(Date.now() / 60000) % EXAMPLES.length]}`}
          disabled={locked && !listening}
          aria-label="What to change"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
        />
        <div className="sd-ask-btns">
          <MicButton supported={speech.supported} listening={listening} disabled={locked} onToggle={speech.toggle} labelIdle="Say what to change" />
          <button type="submit" className="ov-btn primary small" disabled={locked || !text.trim()}>{asking ? <Loader2 size={13} className="spin" aria-hidden /> : <Send size={13} aria-hidden />} {asking ? "Remaking" : "Do it"}</button>
        </div>
      </form>
      <div className="sd-ask-quick" aria-label="Quick changes">
        {QUICK_CHANGES.map((q) => (
          <button key={q} type="button" className="sd-ask-chip" disabled={locked} onClick={() => void send(q, true)}>{q.split(":")[0]}</button>
        ))}
      </div>
      {(error ?? speech.error) && <p className="sd-ask-err" role="alert"><AlertTriangle size={12} aria-hidden /> {error ?? speech.error}</p>}
      {newest.length > 0 && (
        <div className="sd-ask-history">
          <b id="sd-ask-history">History</b>
          <ul aria-labelledby="sd-ask-history">
            {list.map((a) => {
              const Icon = ICON[a.state];
              // Why something wasn't done is never behind a click; what was done is, as the video shows it.
              return (
                <li key={a.id} className={`is-${a.state}`}>
                  <p className="sd-ask-said">{a.said}</p>
                  <p className="sd-ask-state"><Icon size={12} aria-hidden /> <b>{ASK_STATE[a.state]}</b> <time dateTime={a.at}>{when(a.at)}</time></p>
                  {a.left.length > 0 && <ul className="sd-ask-left">{a.left.map((d, i) => <li key={i}>{sentence(d)}</li>)}</ul>}
                  {a.done.length > 0 && <Details label="What changed"><ul className="sd-ask-left">{a.done.map((d, i) => <li key={i}>{sentence(d)}</li>)}</ul></Details>}
                  <div className="sd-ask-acts">
                    {a.sec != null && a === newest.find((x) => x.state !== "nothing") && <button type="button" className="sd-check-go" disabled={asking} onClick={() => onShow(a.sec!)}>Show me</button>}
                    {canEdit && a.state === "nothing" && <button type="button" className="sd-check-go" disabled={locked} onClick={() => setText(a.said)}>Edit and ask again</button>}
                    {canEdit && canGoBack.includes(a.id) && <button type="button" className="sd-check-go" disabled={locked} onClick={() => onGoBack(a)}>{a.state === "back" ? "Bring it back" : "Go back to before this"}</button>}
                  </div>
                </li>
              );
            })}
          </ul>
          {newest.length > FIRST && <button type="button" className="sd-check-go" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${newest.length}`}</button>}
        </div>
      )}
    </section>
  );
}

const sentence = (s: string) => { const t = s.trim().replace(/[.]$/, ""); return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`; };
function when(at: string): string {
  const d = new Date(at), now = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}
