"use client";

// The brand's reference videos on My editing style (lib/editingDna/referenceVideos.ts says what a reference is, what
// is kept and every sentence). Add one from a pasted Instagram Reel or YouTube link, or pick one SOCIA already holds
// for the brand; remove one. Covers are drawn by reference from the platform's own image server, never from a copy.
// Every control calls a real route (app/api/editing-dna/references) and the page then loads the profile again.

import { useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { Button, Field, Input } from "@/components/system";
import { REFERENCE_WORDS, coverHostOk, coverOf, parseReferenceLink } from "@/lib/editingDna/referenceVideos";
import type { VideoView } from "@/lib/editingDna/profileView";

export type HeldChoiceView = { heldId: string; platform: "instagram" | "youtube"; link: string; cover: string | null };

const platformName = (p: string | null) => (p === "youtube" ? "YouTube video" : "Instagram Reel");

function Cover({ link, platform }: { link: string | null; platform: string | null }) {
  const s = link ? parseReferenceLink(link) : null;
  const src = s ? coverHostOk(coverOf(s)) : null;
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className="es-ref-cover" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" width={64} height={36} />
    : <span className="es-ref-cover es-ref-cover--none" aria-hidden>{platform === "youtube" ? "YouTube" : "Reel"}</span>;
}

export function ReferenceVideos({ references, busy, onAdd, onRemove, loadChoices, notice }: {
  /** The brand's reference videos (VideoView whose "reference"), as the view gave them. */
  references: VideoView[];
  busy: string | null;
  /** Adds one; resolves true when it was saved and the page loaded again. */
  onAdd: (body: { link: string } | { held: string }) => Promise<boolean>;
  onRemove: (id: string) => void;
  /** The videos SOCIA holds for the brand that can be picked, or the sentence saying why they could not be read. */
  loadChoices: () => Promise<HeldChoiceView[] | string>;
  notice?: ReactNode;
}) {
  const [link, setLink] = useState("");
  const [choices, setChoices] = useState<HeldChoiceView[] | string | null>(null);
  const valid = parseReferenceLink(link) != null;
  const add = async () => { if (await onAdd({ link: link.trim() })) setLink(""); };
  return (
    <section className="es-section es-refs" aria-labelledby="es-refs-h">
      <h2 className="es-h2" id="es-refs-h">{REFERENCE_WORDS.title}</h2>
      <p className="es-lead">{REFERENCE_WORDS.lead}</p>
      {references.length ? (
        <ul className="es-ref-list">
          {references.map((v) => (
            <li key={v.id} className="es-ref">
              <Cover link={v.permalink} platform={v.platform} />
              <span className="es-ref-text">
                {v.permalink ? <a href={v.permalink} target="_blank" rel="noreferrer">{v.label ?? platformName(v.platform)}<ExternalLink size={12} aria-hidden /><span className="s-sr"> (opens in a new tab)</span></a> : v.label ?? platformName(v.platform)}
                {v.platform === "instagram" && <span className="sub">{REFERENCE_WORDS.noCover}</span>}
                {v.notes.map((n) => <span key={n} className="sub">{n}</span>)}
              </span>
              <Button size="sm" variant="ghost" busy={busy === `ref-remove:${v.id}`} disabled={busy != null} onClick={() => onRemove(v.id)}>
                {REFERENCE_WORDS.remove}<span className="s-sr"> {v.label ?? platformName(v.platform)}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="es-note">{REFERENCE_WORDS.none}</p>}

      <form className="es-ref-add" onSubmit={(e) => { e.preventDefault(); if (valid) void add(); }}>
        <Field label={REFERENCE_WORDS.linkLabel}>
          <Input type="url" inputMode="url" value={link} maxLength={1000} placeholder="https://www.instagram.com/reel/..." disabled={busy != null} onChange={(e) => setLink(e.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" busy={busy === "ref-add"} disabled={busy != null || !valid}>{REFERENCE_WORDS.add}</Button>
      </form>
      {link.trim() && !valid && <p className="es-note">{REFERENCE_WORDS.notALink}</p>}

      <div className="es-ref-held">
        <h3 className="es-cold-h">{REFERENCE_WORDS.pickTitle}</h3>
        {choices == null ? (
          <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => void loadChoices().then(setChoices)}>{REFERENCE_WORDS.pickLoad}</Button>
        ) : typeof choices === "string" ? <p className="es-note">{choices}</p>
          : choices.length === 0 ? <p className="es-note">{REFERENCE_WORDS.pickNone}</p> : (
            <ul className="es-ref-list">
              {choices.map((c) => (
                <li key={c.heldId} className="es-ref">
                  <Cover link={c.link} platform={c.platform} />
                  <span className="es-ref-text"><a href={c.link} target="_blank" rel="noreferrer">{platformName(c.platform)}<ExternalLink size={12} aria-hidden /><span className="s-sr"> (opens in a new tab)</span></a></span>
                  <Button size="sm" variant="secondary" busy={busy === `ref-held:${c.heldId}`} disabled={busy != null}
                    onClick={() => void onAdd({ held: c.heldId }).then((ok) => { if (ok) setChoices((l) => (Array.isArray(l) ? l.filter((x) => x.heldId !== c.heldId) : l)); })}>
                    {REFERENCE_WORDS.add}<span className="s-sr"> {platformName(c.platform)}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
      </div>
      {notice}
    </section>
  );
}
