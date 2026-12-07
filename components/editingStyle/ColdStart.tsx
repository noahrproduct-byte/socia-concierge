"use client";

// My editing style for a brand with no videos of its own to study (lib/editingDna/coldStart.ts says when, what a
// ready-made style saves and every sentence). Two parts: one of the editor's ready-made styles saved as the
// customer's own preferences, and the brand's reference videos, listed, with a plain line that one cannot be added
// from here yet. The screen adds nothing of its own: what is saved is shown before it is saved, and the save goes
// through the preferences route's existing "add", once for each preference (EditingStyle.tsx onStart).

import { useState, type ReactNode } from "react";
import { Button, Card, CardHeader, Field, Select } from "@/components/system";
import { COLD_START, notSavedWords, type StartingStyle } from "@/lib/editingDna/coldStart";
import type { VideoView } from "@/lib/editingDna/profileView";

export function ColdStart({ styles, references, nameOf, confirmed, busy, onStart, notice }: {
  styles: StartingStyle[];
  /** The brand's reference videos (VideoView whose "reference"), as the view gave them. */
  references: VideoView[];
  nameOf: (id: string) => string;
  confirmed: boolean;
  busy: string | null;
  onStart: (style: StartingStyle) => void;
  /** What the last save answered, drawn under the button. */
  notice?: ReactNode;
}) {
  const [id, setId] = useState(styles[0]?.id ?? "");
  const style = styles.find((s) => s.id === id);
  const left = style ? notSavedWords(style) : null;
  const levels = style ? Array.from(new Map(style.saves.flatMap((p) => (p.level ? [[p.level.label, p.level] as const] : []))).values()) : [];
  return (
    <Card className="es-cold">
      <CardHeader title={COLD_START.title} />
      <p className="es-lead">{COLD_START.lead}</p>

      <div className="es-cold-part">
        <h3 className="es-cold-h">{COLD_START.styleTitle}</h3>
        <p className="es-note">{COLD_START.styleLead}</p>
        {style && (
          <>
            <Field label={COLD_START.pick} className="es-cold-pick">
              <Select value={id} disabled={busy != null} onChange={(e) => setId(e.target.value)}>
                {styles.map((s) => <option key={s.id} value={s.id}>{s.label}: {s.sub.toLowerCase()}</option>)}
              </Select>
            </Field>
            <p className="es-note">{COLD_START.saves}</p>
            {/* Each choice with how far SOCIA's editor carries it out (the server's level, lib/editingDna/coldStartLevels.ts);
                each level's sentence is said once below the list, not under every choice that has it. */}
            <dl className="es-facts es-facts--open es-cold-saves">
              {style.saves.map((p) => (<div key={p.add.category}><dt>{p.choice}</dt><dd>{p.level ? p.level.label : COLD_START.levelUnknown}</dd></div>))}
            </dl>
            {levels.map((l) => <p key={l.label} className="es-note es-level-line"><span className="es-level">{l.label}.</span> {l.says}</p>)}
            {left && <p className="es-note">{left}</p>}
            <div className="es-answer">
              <Button variant="secondary" busy={busy === "cold-start"} disabled={busy != null || style.saves.length === 0} onClick={() => onStart(style)}>{COLD_START.save}<span className="s-sr">: {style.label}</span></Button>
            </div>
            <p className="es-note">{confirmed ? COLD_START.confirmed : COLD_START.notConfirmed}</p>
            {notice}
          </>
        )}
      </div>

      <div className="es-cold-part">
        <h3 className="es-cold-h">{COLD_START.refTitle}</h3>
        <p className="es-note">{COLD_START.refLead}</p>
        {references.length
          ? <ul className="es-notes">{references.map((v) => <li key={v.id}>{nameOf(v.id)}. {v.stateLabel}{v.excluded ? ". Taken out of this brand's style" : ""}</li>)}</ul>
          : <p className="es-note">{COLD_START.refNone}</p>}
        <p className="es-note">{COLD_START.refCannot}</p>
      </div>
    </Card>
  );
}
