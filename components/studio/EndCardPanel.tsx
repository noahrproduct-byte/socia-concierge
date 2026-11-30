"use client";

// The ending card in the editor (lib/studioClips/teach.ts): the place, the ask
// and the website, big in the middle of the last shot. SOCIA proposes it; the
// person's words win. Saved when they leave a field, so typing doesn't add a
// step to undo per letter. All three empty means no card. The look: the
// video's own style, or bold capitals with an outline (lib/studioClips/endCardLook.ts).
import { useEffect, useState } from "react";
import { cleanEndCard } from "@/lib/studioClips/teach";
import { endCardLookOf } from "@/lib/studioClips/endCardLook";
import type { EndCard, EndCardLook } from "@/lib/studioClips/types";

const EMPTY: EndCard = { location: "", cta: "", site: "" };
const FIELDS: { key: keyof EndCard; label: string; placeholder: string; max: number }[] = [
  { key: "location", label: "Place", placeholder: "Nashville, Tennessee", max: 40 },
  { key: "cta", label: "The ask", placeholder: "Order now", max: 24 },
  { key: "site", label: "Website", placeholder: "yourshop.com", max: 40 },
];

const LOOKS: [EndCardLook, string][] = [["style", "Match the video"], ["bold", "Bold capitals, outlined"]];

export default function EndCardPanel({ card, disabled, onChange, onShow, newLook, lookFixed }: {
  card: EndCard | null; disabled: boolean; onChange: (card: EndCard | null) => void; onShow: () => void;
  /** the look a card started here takes: the video's own style on a cut built since 2026-11-29; absent = the bold look stored cuts have */
  newLook?: EndCardLook;
  /** the theme draws its own ending, so the look choice would do nothing: why, in a sentence; null = the choice is shown */
  lookFixed?: string | null;
}) {
  const empty: EndCard = newLook ? { ...EMPTY, look: newLook } : EMPTY;
  const [draft, setDraft] = useState<EndCard>(card ?? empty);
  useEffect(() => { setDraft(card ?? (newLook ? { ...EMPTY, look: newLook } : EMPTY)); }, [card, newLook]);
  const save = () => {
    const next = cleanEndCard(draft);
    if (JSON.stringify(next) !== JSON.stringify(cleanEndCard(card))) onChange(next);
  };
  const look = endCardLookOf(card);
  return (
    <div className="ov-card cbb-endcard">
      <b>Ending</b>
      <small>Big type in the middle of the last shot. Leave all three empty for no ending.</small>
      <div className="cbb-endcard-fields">
        {FIELDS.map((f) => (
          <label key={f.key} className="cbb-field">{f.label}
            <input type="text" value={draft[f.key]} maxLength={f.max} placeholder={f.placeholder} disabled={disabled} onFocus={onShow} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} onBlur={save} />
          </label>
        ))}
      </div>
      {card && (lookFixed ? <small>{lookFixed}</small> : (
        <div className="cbb-field">
          <span>Look</span>
          <div className="cal2-seg" role="radiogroup" aria-label="Ending look">
            {LOOKS.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={look === id} className={look === id ? "on" : ""} disabled={disabled} onClick={() => { if (look !== id) { onShow(); onChange({ ...card, look: id }); } }}>{label}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
