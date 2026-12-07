"use client";

// The visual previews on My editing style (Phase 3, D3): what is drawn beside a finding or a preference, from the
// profile view's own `previews` (lib/editingDna/previews.ts). The screen adds no number and no sentence of its own:
// every position, label and sentence is the view's, and a key with nothing at it draws nothing.
//
//   - The range bar: each measured video a mark (a tick where it agrees, an open circle where it differs, so the two
//     differ by shape and not by colour alone), the band shaded for SOCIA's range or outlined for the customer's own,
//     the scale's two ends as text under it, and the sentence that says what it shows.
//   - The shot rows: one row a video, each shot a block whose width is its time.
//   - The caption sample: the editor's starting captions and the same line with what a rule sets, drawn by the
//     editor itself (./CaptionFrames.tsx, loaded only where a sample is shown).
// Bars and strips are images with labels; the lists of the videos they show are already text on the row.

import "./previews.css";
import { createContext, useContext } from "react";
import dynamic from "next/dynamic";
import type { BarPreview, CaptionPreview, Previews as PreviewMap, ShotRow } from "@/lib/editingDna/previews";

const CaptionFrame = dynamic(() => import("./CaptionFrames"), { ssr: false });

type Shown = {
  previews: PreviewMap;
  /** A video's name as the page says it elsewhere; absent: the row's own label. */
  nameOf?: (id: string) => string;
};
const Ctx = createContext<Shown>({ previews: {} });

/** Holds the profile view's previews for every <Preview> below it. */
export function PreviewsProvider({ previews, nameOf, children }: { previews: PreviewMap | undefined; nameOf?: (id: string) => string; children?: React.ReactNode }) {
  return <Ctx.Provider value={{ previews: previews ?? {}, nameOf }}>{children}</Ctx.Provider>;
}

/** A 0 to 1 position as a percentage, the only sum this screen does. */
const pct = (at: number) => `${at * 100}%`;

/** The preview at `at` (`pattern:<path>`, `shots:<path>`, `seen:<path>` or `pref:<id>`), or nothing where there is none. */
export function Preview({ at }: { at: string }) {
  const { previews, nameOf } = useContext(Ctx);
  const p = previews[at];
  if (!p) return null;
  if (p.kind === "bar") return <RangeBar p={p} />;
  if (p.kind === "shots") {
    // Each video's strip is held once for the page (`strips`); a finding lists its videos and whether each agrees.
    const strips = previews.strips;
    const rows: ShotRow[] = strips?.kind === "strips" ? p.rows.flatMap((r) => (strips.of[r.id] ? [{ ...strips.of[r.id], agrees: r.agrees }] : [])) : [];
    return rows.length ? <ShotRows says={p.says} rows={rows} nameOf={nameOf} /> : null;
  }
  if (p.kind === "strips") return null;
  return <CaptionSample p={p} />;
}

function RangeBar({ p }: { p: BarPreview }) {
  const band = p.band;
  return (
    <div className="es-pv es-pv-bar">
      <div className="es-pv-scale">
        <svg className="es-pv-svg es-pv-svg--bar" role="img" aria-label={p.label} width="100%" overflow="visible" focusable="false">
          {band && p.of === "pattern" && <line className="es-pv-band" x1={pct(band.from)} x2={pct(band.to)} y1="50%" y2="50%" />}
          {band && p.of === "preference" && (
            <g className="es-pv-range">
              <line x1={pct(band.from)} x2={pct(band.to)} y1="15%" y2="15%" />
              <line x1={pct(band.from)} x2={pct(band.to)} y1="85%" y2="85%" />
              <line x1={pct(band.from)} x2={pct(band.from)} y1="15%" y2="85%" />
              <line x1={pct(band.to)} x2={pct(band.to)} y1="15%" y2="85%" />
            </g>
          )}
          <line className="es-pv-axis" x1="0%" x2="100%" y1="50%" y2="50%" />
          {p.marks.map((m) => m.agrees
            ? <line key={m.id} className="es-pv-mark es-pv-mark--agrees" data-agrees="" x1={pct(m.at)} x2={pct(m.at)} y1="25%" y2="75%" />
            : <circle key={m.id} className="es-pv-mark es-pv-mark--differs" data-differs="" cx={pct(m.at)} cy="50%" r="5" />)}
        </svg>
      </div>
      <div className="es-pv-ends">
        <span>{p.ends.min.label}</span>
        <span>{p.ends.max.label}</span>
      </div>
      <p className="es-note es-pv-says">{p.says}</p>
    </div>
  );
}

function ShotRows({ says, rows, nameOf }: { says: string; rows: ShotRow[]; nameOf?: (id: string) => string }) {
  const row = (r: ShotRow) => (
    <li key={r.id} className="es-pv-row">
      <span className="es-pv-row-name">{nameOf?.(r.id) ?? r.label ?? "Untitled video"}</span>
      {r.drawn ? (
        <svg className="es-pv-svg es-pv-svg--strip" role="img" aria-label={r.aria} style={{ width: pct(r.span) }} focusable="false">
          {r.blocks.map((b, i) => <rect key={i} className="es-pv-shot" x={pct(b.start)} width={pct(b.width)} y="0" height="100%" />)}
        </svg>
      ) : <span className="es-pv-row-says">{r.says}</span>}
    </li>
  );
  const agreeing = rows.filter((r) => r.agrees);
  const differing = rows.filter((r) => !r.agrees);
  return (
    <div className="es-pv es-pv-shots">
      <p className="es-pv-says">{says}</p>
      {/* The same two groups, named the same way, as the lists of videos beside it. */}
      {agreeing.length > 0 && (<><p className="es-pv-group">Videos that agree</p><ul className="es-pv-rows">{agreeing.map(row)}</ul></>)}
      {differing.length > 0 && (<><p className="es-pv-group">Videos that differ</p><ul className="es-pv-rows">{differing.map(row)}</ul></>)}
    </div>
  );
}

function CaptionSample({ p }: { p: CaptionPreview }) {
  if (!p.drawn) return <p className="es-note es-pv-says">{p.says}</p>;
  // Both sides show the same page of the line: the one with the line's key word as the editor starts it.
  const keys = p.emphasis.before;
  return (
    <figure className="es-pv es-pv-caption">
      {/* The figcaption is the frames' text: it says what each side is and lists what is set. Left and right stay
          left and right at every width, as the sentence says. */}
      <div className="es-pv-frames" aria-hidden="true">
        <div className="es-pv-frame"><CaptionFrame words={p.words} style={p.before} emphasis={p.emphasis.before} keys={keys} /></div>
        <div className="es-pv-frame"><CaptionFrame words={p.words} style={p.after} emphasis={p.emphasis.after} keys={keys} /></div>
      </div>
      <figcaption className="es-note es-pv-says">{p.says}</figcaption>
    </figure>
  );
}
