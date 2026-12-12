"use client";

// The stopwatch on a cut, in the Words tool (lib/studioClips/stopwatch.ts): on or off, and the real final time it
// stops on. With no time typed, it counts the video's own seconds: SOCIA never makes up a final time.
import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { formatStopwatch, typedTime, type EdlStopwatch } from "@/lib/studioClips/stopwatch";

const shown = (sec: number | undefined) => (sec == null ? "" : formatStopwatch(sec));

export default function StopwatchPanel({ stopwatch, disabled, onChange }: {
  stopwatch: EdlStopwatch | undefined;
  disabled: boolean;
  onChange: (stopwatch: EdlStopwatch | undefined) => void;
}) {
  const [typed, setTyped] = useState(shown(stopwatch?.final));
  const [note, setNote] = useState<string | null>(null);
  const on = Boolean(stopwatch);
  useEffect(() => { setTyped(shown(stopwatch?.final)); setNote(null); }, [stopwatch?.final, on]);
  const keep = () => {
    if (!stopwatch) return;
    const t = typed.trim();
    if (!t) { setNote(null); if (stopwatch.final != null) onChange({}); return; }
    const sec = typedTime(t);
    if (sec == null) { setNote("Type the time as minutes and seconds, for example 4:12."); return; }
    setNote(null);
    if (Math.abs(sec - (stopwatch.final ?? -1)) >= 0.05) onChange({ final: sec });
  };
  return (
    <div className="ov-card cbb-caption-copy">
      <b><Timer size={14} aria-hidden /> Stopwatch</b>
      <small className="sd-fx-note">A stopwatch in the top corner for the whole video. It stops on the real final time you type here. With no time, it counts the video&rsquo;s own seconds.</small>
      <label className="cbb-check"><input type="checkbox" checked={Boolean(stopwatch)} disabled={disabled} onChange={(e) => onChange(e.target.checked ? {} : undefined)} /> Show a stopwatch</label>
      {stopwatch && (
        <div className="cbb-endcard-fields">
          <label>Real final time<input type="text" maxLength={10} value={typed} disabled={disabled} placeholder="4:12" onChange={(e) => setTyped(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
        </div>
      )}
      {note && <small className="sd-fx-note" role="alert">{note}</small>}
    </div>
  );
}
