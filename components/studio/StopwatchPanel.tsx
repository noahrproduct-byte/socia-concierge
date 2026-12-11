"use client";

// The stopwatch on a cut, in the Words tool (lib/studioClips/stopwatch.ts): on or off, and the real final time it
// stops on. With no time typed, the hand sweeps and no reading is shown: SOCIA never makes one up.
import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { finalTimeIn, formatStopwatch, type EdlStopwatch } from "@/lib/studioClips/stopwatch";

const shown = (sec: number | undefined) => (sec == null ? "" : formatStopwatch(sec).replace(/\.0$/, ""));

export default function StopwatchPanel({ stopwatch, disabled, onChange }: {
  stopwatch: EdlStopwatch | undefined;
  disabled: boolean;
  onChange: (stopwatch: EdlStopwatch | undefined) => void;
}) {
  const [typed, setTyped] = useState(shown(stopwatch?.final));
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { setTyped(shown(stopwatch?.final)); }, [stopwatch?.final]);
  const keep = () => {
    if (!stopwatch) return;
    const t = typed.trim();
    if (!t) { setNote(null); if (stopwatch.final != null) onChange({}); return; }
    const sec = finalTimeIn(`final time ${t}`);
    if (sec == null) { setNote("Type the time as minutes and seconds, for example 4:12."); return; }
    setNote(null);
    if (sec !== stopwatch.final) onChange({ final: sec });
  };
  return (
    <div className="ov-card cbb-caption-copy">
      <b><Timer size={14} aria-hidden /> Stopwatch</b>
      <small className="sd-fx-note">A stopwatch in the top corner for the whole video. It stops on the real final time you type here; with no time, the hand runs and no time is shown.</small>
      <label className="cbb-check"><input type="checkbox" checked={Boolean(stopwatch)} disabled={disabled} onChange={(e) => onChange(e.target.checked ? {} : undefined)} /> Show a stopwatch</label>
      {stopwatch && (
        <div className="cbb-endcard-fields">
          <label>Real final time<input type="text" inputMode="numeric" maxLength={10} value={typed} disabled={disabled} placeholder="4:12" onChange={(e) => setTyped(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === "Enter") keep(); }} /></label>
        </div>
      )}
      {note && <small className="sd-fx-note" role="alert">{note}</small>}
    </div>
  );
}
