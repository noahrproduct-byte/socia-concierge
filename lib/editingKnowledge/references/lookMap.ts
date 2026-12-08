// A competitor Reel's look (./look.ts, the shared per-video store) put onto one
// brand's reference to that Reel (Phase 5, item 5d). Pure: nothing here reads
// a table or asks a model. docs/editing-knowledge/README.md, "Competitive
// library", is the one explanation.
//
// What a look gives is a model's reading of still frames, never a measurement,
// and the reference says so three times: the values sit in the style schema's
// "as seen" places (captions.seen, typography.<kind>Seen, composition.seen),
// which retrieval takes out of any reference's lendable style before it can
// lend anything (lib/editingKnowledge/retrieve.ts reachable, through the same
// conflicts.ts withoutSeen a preference goes through; held by
// retrieveCompetitorRefs.test.ts); each kind of text seen
// is an observation marked "described" that names how many frames it rests on
// and the model's own confidence; and a limitation line says a model looked at
// frames. Only the look's own enumerated words, colours and editor font names
// are kept: never the words on screen (the look keeps none), and nothing about
// any other brand.

import { captionsAsSeen, framingAsSeen, textAsSeen, type StyleSpec } from "../style";
import type { Observation, ReferenceVideo } from "../types";
import type { SeenElement, Typography } from "@/lib/videoObservations/typography";
import type { Composition } from "@/lib/videoObservations/visual";
import type { TextRole } from "@/lib/videoObservations/vocab";
import type { CompetitorLook } from "./look";

const NO = "cannot_tell";
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The schema's place for each kind of text a look names. */
const PLACE: Record<TextRole, { section: "captions" | "typography"; key: string; name: string }> = {
  caption: { section: "captions", key: "seen", name: "Captions" },
  headline: { section: "typography", key: "headlineSeen", name: "Headlines" },
  supporting: { section: "typography", key: "supportingSeen", name: "Supporting text" },
  label: { section: "typography", key: "labelSeen", name: "Labels" },
  call_to_action: { section: "typography", key: "callToActionSeen", name: "Calls to action" },
  end_card: { section: "typography", key: "endCardSeen", name: "End cards" },
};

/** SOCIA's own words for what a look put on a reference. Each begins with LOOK_MARK, so a later look replaces them. */
export const LOOK_MARK = "Look:";
export const LOOK_SAID = {
  text: (name: string, frames: number, confidence: string) => `${LOOK_MARK} ${name} as a model saw them in ${frames} still ${frames === 1 ? "frame" : "frames"}; the model's confidence: ${confidence}. Not measured.`,
  framing: (frames: number, confidence: string) => `${LOOK_MARK} framing as a model saw it in ${frames} still ${frames === 1 ? "frame" : "frames"}; the model's lowest confidence: ${confidence}. Not measured.`,
  noText: (frames: number) => `${LOOK_MARK} a model saw no text added in the edit in ${frames} still ${frames === 1 ? "frame" : "frames"}. Not measured.`,
  limitation: "Caption, text and framing look read by a model from still frames of the video (SOCIA's shared look at this public Reel), not measured; how the text moves is not known from stills.",
} as const;

/** One kind of text as the schema's "as seen" value: every part the look could tell, nothing it could not. */
function seenValue(e: SeenElement, captions: boolean): Record<string, unknown> | null {
  const v: Record<string, unknown> = {};
  const font: Record<string, string> = {};
  if (e.font.category !== NO) font.category = e.font.category;
  if (e.font.width !== NO) font.width = e.font.width;
  if (e.font.name) font.name = e.font.name;
  if (Object.keys(font).length) v.font = font;
  for (const k of ["weight", "size", "letterCase", "color", "align", "position", "lineSpacing", "shadow", "outline", "outlineColor", "background", "backgroundColor", "highlight", "highlightColor"] as const) {
    if (e[k] !== NO) v[k] = e[k];
  }
  if (captions && e.grouping !== NO) v.grouping = e.grouping;
  const ok = (captions ? captionsAsSeen : textAsSeen).safeParse(v);
  return ok.success ? (ok.data as Record<string, unknown>) : null;
}

const CONF = { low: 0, medium: 1, high: 2 } as const;

/** For each kind of text, the treatment seen in the most frames (the surer one on a tie). */
function mainOf(t: Typography): Map<TextRole, SeenElement> {
  const out = new Map<TextRole, SeenElement>();
  for (const e of t.elements) {
    const had = out.get(e.role);
    if (!had || e.seen.frames > had.seen.frames || (e.seen.frames === had.seen.frames && CONF[e.confidence] > CONF[had.confidence])) out.set(e.role, e);
  }
  return out;
}

/** The framing seen in more than half of the frames that said something of each part; nothing for a part with no majority. */
function framingOf(c: Composition): { value: Record<string, string>; frames: number; confidence: string } | null {
  if (!c.frames.length) return null;
  const value: Record<string, string> = {};
  for (const k of ["framing", "subject", "angle", "subjectPlace", "people"] as const) {
    const told = c.frames.map((f) => f[k]).filter((x) => x !== NO) as string[];
    const counts = new Map<string, number>();
    for (const x of told) counts.set(x, (counts.get(x) ?? 0) + 1);
    const best = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] * 2 > told.length) value[k] = best[0];
  }
  const ok = framingAsSeen.safeParse(value);
  if (!ok.success) return null;
  const lowest = c.frames.reduce((m, f) => (CONF[f.confidence] < CONF[m] ? f.confidence : m), "high" as keyof typeof CONF);
  return { value: ok.data as Record<string, string>, frames: c.frames.length, confidence: lowest };
}

export type LookPatch = Pick<ReferenceVideo, "characteristics" | "observations" | "limitations" | "availability" | "analysisStatus">;

/**
 * The reference with what a look saw, or null when the look gives nothing to add. Replaces what an earlier look put
 * there (its "as seen" places, its observations and its limitation), never anything else on the reference. A
 * reference whose footage SOCIA had not reached before now has it (a model looked at frames of the public video), and
 * a pending or unavailable one becomes partial. Pure.
 */
export function lookOntoReference(ref: Pick<ReferenceVideo, "characteristics" | "observations" | "limitations" | "availability" | "analysisStatus">, look: CompetitorLook | null): LookPatch | null {
  if (!look || (!look.typography && !look.composition)) return null;
  const characteristics = structuredClone(ref.characteristics ?? {}) as Record<string, Record<string, unknown>>;
  // What an earlier look put on the reference goes first: a look's values are replaced whole, never mixed.
  for (const p of Object.values(PLACE)) if (characteristics[p.section]) delete characteristics[p.section][p.key];
  if (characteristics.composition) delete characteristics.composition.seen;
  for (const s of ["captions", "typography", "composition"]) if (characteristics[s] && !Object.keys(characteristics[s]).length) delete characteristics[s];
  const observations: Observation[] = (ref.observations ?? []).filter((o) => !o.text.startsWith(LOOK_MARK));
  const added: Observation[] = [];

  if (look.typography) {
    const t = look.typography;
    for (const [role, e] of mainOf(t)) {
      const v = seenValue(e, role === "caption");
      if (!v) continue;
      const p = PLACE[role];
      characteristics[p.section] = { ...(characteristics[p.section] ?? {}), [p.key]: v };
      added.push({ fromSec: r2(e.seen.firstSec), toSec: r2(Math.max(e.seen.firstSec, e.seen.lastSec)), kind: role === "caption" ? "caption" : "text", text: LOOK_SAID.text(p.name, e.seen.frames, e.confidence), basis: "described" });
    }
    if (!t.hasText && !t.elements.length && look.composition?.frames.length) added.push({ fromSec: 0, toSec: 0, kind: "text", text: LOOK_SAID.noText(look.composition.frames.length), basis: "described" });
  }
  if (look.composition) {
    const f = framingOf(look.composition);
    if (f && Object.keys(f.value).length) {
      characteristics.composition = { ...(characteristics.composition ?? {}), seen: f.value };
      const times = look.composition.frames.map((x) => x.atSec);
      added.push({ fromSec: r2(Math.min(...times)), toSec: r2(Math.max(...times)), kind: "framing", text: LOOK_SAID.framing(f.frames, f.confidence), basis: "described" });
    }
  }
  if (!added.length) return null;
  // The schema holds 20 limitations at most: a reference already that full keeps its own and gains no line here
  // (its observations still say "a model", "described" and "Not measured").
  const own = (ref.limitations ?? []).filter((l) => l !== LOOK_SAID.limitation);
  const limitations = own.length < 20 ? [...own, LOOK_SAID.limitation] : own;
  return {
    characteristics: characteristics as StyleSpec,
    observations: [...observations, ...added].slice(0, 200),
    limitations,
    availability: { ...ref.availability, footage: true },
    analysisStatus: ref.analysisStatus === "pending" || ref.analysisStatus === "unavailable" ? "partial" : ref.analysisStatus,
  };
}
