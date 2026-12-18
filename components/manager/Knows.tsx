"use client";

// What SOCIA knows about the business, as it is saved, and where the customer corrects it. The same fields the
// conversation changes (lib/manager/changes.ts), so a correction here is what the next answer, plan and script work
// from. Every save is the server's answer, never assumed; each change can be undone from the list below.
import { useState } from "react";
import type { Knows, KnownField } from "@/lib/manager/overview";
import type { ChangeField } from "@/lib/manager/changes";
import { REMEMBERED_LABEL, type LogEntry } from "@/lib/manager/memory";
import { Button, Input, Select, Textarea, Checkbox } from "@/components/system";
import { RefLine } from "./Notebook";

export type SaveFn = (field: ChangeField, value: string) => Promise<string | null>;
export type UndoFn = (id: string) => Promise<string | null>;

function Editor({ f, onSave, onCancel }: { f: KnownField; onSave: (v: string) => Promise<string | null>; onCancel: () => void }) {
  const [value, setValue] = useState(f.kind === "choices" ? "" : f.kind === "choice" ? f.selected[0] ?? "" : f.value ?? "");
  const [picked, setPicked] = useState<string[]>(f.selected);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `mg-edit-${f.id}`;
  const save = async () => {
    setBusy(true); setError(null);
    const err = await onSave(f.kind === "choices" ? picked.join("\n") : value);
    setBusy(false);
    if (err) setError(err); else onCancel();
  };
  return (
    <form className="mg-edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label htmlFor={id} className="mg-visually-hidden">{f.label}</label>
      {f.kind === "choice" && f.options ? (
        <Select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="" disabled>Choose one</option>
          {f.options.map((o) => <option key={o.id} value={o.label}>{o.label}</option>)}
        </Select>
      ) : f.kind === "choices" && f.options ? (
        <fieldset className="mg-checks">
          <legend className="mg-visually-hidden">{f.label}</legend>
          {f.options.map((o) => (
            <Checkbox key={o.id} label={o.label} checked={picked.includes(o.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, o.id] : p.filter((x) => x !== o.id)))} />
          ))}
        </fieldset>
      ) : f.kind === "number" ? (
        <Select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="" disabled>Choose</option>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={String(n)}>{n} {n === 1 ? "day" : "days"} a week</option>)}
        </Select>
      ) : f.kind === "text" ? (
        <Input id={id} value={value} maxLength={f.max} onChange={(e) => setValue(e.target.value)} autoFocus />
      ) : (
        <Textarea id={id} value={value} rows={f.kind === "lines" ? 4 : 3} maxLength={f.kind === "lines" ? 1_500 : f.max} onChange={(e) => setValue(e.target.value)} autoFocus />
      )}
      {f.kind === "lines" && <small className="mg-hint">One per line.</small>}
      {error && <p className="mg-error" role="alert">{error}</p>}
      <div className="mg-row">
        <Button type="submit" size="sm" variant="primary" busy={busy}>Save</Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}

const ago = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function KnowsPanel({ knows, canEdit, onSave, onUndo }: { knows: Knows; canEdit: boolean; onSave: SaveFn; onUndo: UndoFn }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const undo = async (e: Omit<LogEntry, "patches">) => {
    setBusy(e.id); setNote(null);
    const err = await onUndo(e.id);
    setBusy(null);
    setNote(err ?? (e.from == null ? `Undone. "${e.to}" is no longer saved.` : `Undone. ${e.label} is back to ${e.from}.`));
  };
  const forget = async (text: string, id: string) => {
    setBusy(id); setNote(null);
    const err = await onSave("forget", text);
    setBusy(null);
    setNote(err ?? `SOCIA no longer applies "${text}".`);
  };
  return (
    <div className="mg-knows">
      <p className="mg-knows-lede">Everything SOCIA writes, plans and edits starts from this. {canEdit ? "Correct anything that's wrong; the change applies from the next answer." : "Only the brand's owner or an admin can change it."}</p>
      {knows.sections.map((s) => (
        <section key={s.id} className="mg-knows-section" aria-labelledby={`mg-k-${s.id}`}>
          <h3 id={`mg-k-${s.id}`}>{s.label}</h3>
          <dl>
            {s.fields.map((f) => (
              <div key={f.id} className="mg-knows-row">
                <dt>{f.label}</dt>
                <dd>
                  {editing === f.id ? (
                    <Editor f={f} onSave={(v) => onSave(f.id, v)} onCancel={() => setEditing(null)} />
                  ) : (
                    <>
                      {f.value ? <span className="mg-knows-value">{f.value}</span> : <span className="mg-na">{f.empty}</span>}
                      {/* Pillars and priorities are part of a written strategy: editable once there is one. */}
                      {canEdit && (f.value || (f.id !== "pillars" && f.id !== "priorities")) ? (
                        <button type="button" className="mg-link" onClick={() => setEditing(f.id)} aria-label={`Edit ${f.label}`}>Edit</button>
                      ) : null}
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}

      <section className="mg-knows-section" aria-labelledby="mg-k-mem">
        <h3 id="mg-k-mem">What you&apos;ve told SOCIA</h3>
        {knows.remembered.length ? (
          <ul className="mg-told">
            {knows.remembered.map((r) => (
              <li key={r.id}>
                <span className="mg-k">{REMEMBERED_LABEL[r.kind]}</span>
                <span>{r.text}{r.ref && <RefLine r={r.ref} />}</span>
                {canEdit && <Button size="sm" variant="ghost" busy={busy === r.id} disabled={busy != null} onClick={() => void forget(r.text, r.id)}>Forget</Button>}
              </li>
            ))}
          </ul>
        ) : <p className="mg-na">Nothing yet. Say what you like or don&apos;t want in the conversation, and SOCIA keeps it here.</p>}
      </section>

      {knows.log.length > 0 && (
        <section className="mg-knows-section" aria-labelledby="mg-k-log">
          <h3 id="mg-k-log">Recent changes</h3>
          <ul className="mg-log">
            {knows.log.slice(0, 10).map((e) => (
              <li key={e.id} className={e.undone ? "is-undone" : undefined}>
                <span className="mg-k">{ago(e.at)}</span>
                <span>{e.label}: {e.from == null ? e.to : e.to == null ? `removed "${e.from}"` : `${e.from}, now ${e.to}`}{e.undone ? " (undone)" : ""}<small>{e.via === "chat" ? "From the conversation" : "Edited here"}</small></span>
                {canEdit && knows.undoable.includes(e.id) && <Button size="sm" variant="ghost" busy={busy === e.id} disabled={busy != null} onClick={() => void undo(e)}>Undo</Button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {note && <p className="mg-note" role="status">{note}</p>}
    </div>
  );
}
