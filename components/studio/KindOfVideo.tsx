"use client";

// "Kind of video" in Make a video your way (Phase 3, Personal Editing DNA, slice "kinds", step 3): the person says
// which of the brand's own kinds of video this one is, so the cut also reads that kind's preferences. Shown only
// where the server offers kinds (GET /api/studio/style `kinds`: lib/editingDna/cutKinds.ts); with none it renders
// nothing at all, so the panel is exactly what it was. SOCIA never picks one: the default is "Not saying".

import { Field, Select } from "@/components/system";

/** One kind the server offered: the name it is shown by and the key sent back. */
export type KindChoice = { name: string; key: string };

export const KIND_LABEL = "Kind of video";
export const KIND_NOT_SAYING = "Not saying";
export const KIND_HINT = "Your editing style has preferences for these kinds of video. Choose one and SOCIA also reads that kind's preferences when it makes this video. With Not saying, it reads your brand's preferences only. SOCIA never guesses the kind.";

/** The kinds as the style route sent them, kept only where well formed; anything else is no kinds. */
export function kindChoices(raw: unknown): KindChoice[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((k): k is KindChoice => Boolean(k) && typeof k === "object" && typeof (k as KindChoice).name === "string" && typeof (k as KindChoice).key === "string" && Boolean((k as KindChoice).key));
}

export default function KindOfVideo({ kinds, value, disabled, onChange }: { kinds: readonly KindChoice[]; value: string; disabled?: boolean; onChange: (key: string) => void }) {
  if (!kinds.length) return null;
  return (
    // The label is set in the panel's own small label style (as "Change style" above it), inside the system's field so
    // it stays tied to the select.
    <Field label={<span className="cbr-ref-label">{KIND_LABEL}</span>} hint={KIND_HINT}>
      <Select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{KIND_NOT_SAYING}</option>
        {kinds.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
      </Select>
    </Field>
  );
}
