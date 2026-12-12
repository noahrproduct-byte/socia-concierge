"use client";

// My editing style (app/(app)/settings/editing-style): what SOCIA found in a
// brand's own videos, the brand's editing preferences, and the videos it
// studied, for the owner or an Admin to answer, correct and confirm.
//
// Everything shown is the profile view (lib/editingDna/profileView.ts) as the
// server gave it. The screen adds no number of its own: counts, sentences,
// confidence and what the editor does with each thing all come from the view.
// Every control calls a real route and then loads the view again, so what is
// on screen is what is stored.

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ExternalLink, Star } from "lucide-react";
import { Button, Card, CardHeader, Checkbox, ConfirmDialog, Empty, Field, Input, PageTitle, Select, StatusPill, Tab, TabList, TabPanel, TableWrap, Tabs } from "@/components/system";
import { addRangeBody, changeRangeBody, customizeBody, keepBody, keepMineBody, rangeHint, readRange, removeNowBody, adoptDiscoveredBody, shownOf, type RangeField, type RangeThing } from "@/lib/editingDna/rangeWords";
import type { KindView, PatternView, PreferenceView, ProfileView, SeenView, VideoView } from "@/lib/editingDna/profileView";
import type { RunView } from "@/lib/editingDna/runView";
import { Preview, PreviewsProvider } from "./Previews";
import FromYourEdits from "@/components/editingLearning/FromYourEdits";
import { ColdStart } from "./ColdStart";
import { ReferenceVideos, type HeldChoiceView } from "./ReferenceVideos";
import { REFERENCE_WORDS } from "@/lib/editingDna/referenceVideos";
import { COLD_START, coldStart, startSavedWords, startingStyles, type StartingStyle } from "@/lib/editingDna/coldStart";
import { KIND_LEVEL_ALL, sharedKindLevel, sharedKindNotes, CONFIDENCE_WORDS, REASON_WORDS, STEP_STATE_WORDS, CONFLICT_CHOICES, awaitsAnswer, besideSeenWords, besideWords, seenAwaitsAnswer, seenLead, toldLead, SEEN_CONFIDENCE_WORDS, SEEN_NOTHING_KEPT, TOLD_NOTHING_KEPT_WORDS, callError, alsoWords, canCustomize, conflictLead, conflictSaved, customizeAsk, inConflict, keptWords, ownAgrees, ownAgreesWords, adoptDiscoveredAsk, count, dayWords, differsWords, changeNowAsk, levelSays, kindAnswerSaved, kindDiffersWords, kindsLead, seenKindLead, KIND_READ_ONLY, ownBlocksWords, patternName, progressNotRead, removalSaidAt, removeAsk, removeNowAsk, rowActions, savedWords, scopeWords, SEEN_NO_IS_WHOLE, SEEN_NO_PART, SEEN_PARTS_ASK, SEEN_SET_BY_VALUE, SEEN_SOME_PARTS_LEVEL, seenPartsAnswered, seenPartsSaved, stageWords, styleWords, supportWords, type Ask } from "@/lib/editingDna/words";

const POLL_MS = 5000;

// Every date on the screen is said in one time zone, handed in by the page, so the server's drawing of the screen
// and the browser's say the same day.
const Zone = createContext("UTC");
function useDay(): (iso: string | null | undefined) => string {
  const zone = useContext(Zone);
  return (iso) => dayWords(iso, zone);
}

type Call = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };
/**
 * One request to one of the screen's routes. A failure is the route's own sentence, or a plain one when there is
 * none (lib/editingDna/words.ts callError). A change that got no answer that can be read is not said to have been
 * made or not made: it is not known.
 */
async function call(url: string, method: "GET" | "POST" | "PATCH" | "DELETE", body?: unknown): Promise<Call> {
  const changes = method !== "GET";
  try {
    const res = await fetch(url, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json) return { ok: false, error: callError(res.status, json?.error, changes) };
    return { ok: true, body: json };
  } catch {
    return { ok: false, error: callError(0, null, changes) };
  }
}

const STANDING_GROUPS: { standing: PreferenceView["standing"][]; title: string; note: string }[] = [
  { standing: ["stated"], title: "What you said", note: "Yours: you stated or confirmed each of these." },
  { standing: ["rejected"], title: "What you do not want", note: "You have said no to each of these." },
  { standing: ["observed", "inferred"], title: "What SOCIA noticed, not confirmed by you", note: "SOCIA's notes, not your instructions. No editor setting is made from them." },
  { standing: ["this_project_only"], title: "For one project only", note: "Each applies to its own project and is changed there." },
];

/** The one sentence under the title: how things stand, in the brand's own numbers. */
function nextLine(v: ProfileView, day: (iso: string | null | undefined) => string): string {
  const r = v.run;
  if (r.status === "none") return "SOCIA has not studied this brand's videos yet. A study reads a sample of its published videos and measures their length and pace, their picture (brightness, contrast, colour) and how loud their sound is.";
  if (r.underWay) {
    const footage = r.steps.find((s) => s.step === "footage");
    // "Gone through", not "read": the step counts every video it is finished with, the ones it could not read too.
    return footage?.total ? `SOCIA is studying this brand's videos: ${footage.done ?? 0} of ${footage.total} gone through so far.` : "SOCIA is studying this brand's videos.";
  }
  if (r.problem && !r.ready) return `The last study did not finish. ${r.problem}`;
  // Waiting: what the videos agree on now and the customer has not answered as it stands now.
  // A finding with no answer left to give, because a preference of the customer's own stands in the way of both, is not waiting on them.
  const open = v.patterns.all.filter(awaitsAnswer).length + (v.seen?.findings.filter(seenAwaitsAnswer).length ?? 0) + (v.told?.findings.filter(seenAwaitsAnswer).length ?? 0);
  const counted = `${count(v.counts.counted, "video")} counted`;
  if (v.confirmedAt) return `You confirmed this editing style on ${day(v.confirmedAt)}. ${counted}.`;
  return open ? `${counted}. ${open === 1 ? "1 thing they have in common is" : `${open} things they have in common are`} waiting for your answer.` : `${counted}. Nothing is waiting for your answer.`;
}

function StudySteps({ run }: { run: RunView }) {
  if (!run.steps.length) return null;
  return (
    <ol className="es-steps">
      {run.steps.map((s) => (
        <li key={s.step} className={`es-step es-step--${s.state}`}>
          <span className="es-step-label">{s.label}</span>
          <span className="es-step-state">
            {STEP_STATE_WORDS[s.state]}
            {s.total != null ? `, ${s.done ?? 0} of ${s.total}` : ""}
          </span>
          {s.note && <span className="es-step-note">{s.note}</span>}
        </li>
      ))}
    </ol>
  );
}

function VideoLinks({ ids, videos }: { ids: string[]; videos: Map<string, VideoView> }) {
  const day = useDay();
  if (!ids.length) return <span className="es-muted">None</span>;
  return (
    <ul className="es-links">
      {ids.map((id, i) => {
        const v = videos.get(id);
        const label = v?.label || (v?.publishedAt ? `Video from ${day(v.publishedAt)}` : `Video ${i + 1}`);
        return <li key={id}>{v?.permalink ? <a href={v.permalink} target="_blank" rel="noreferrer">{label}<ExternalLink size={12} aria-hidden /><span className="s-sr"> (opens in a new tab)</span></a> : label}</li>;
      })}
    </ul>
  );
}

type Rules = Record<PatternView["confidence"], string>;
/** What the last action answered, and where on the page it was made, so the answer is shown beside the control that was used. */
type Notice = { tone: "ok" | "error"; text: string; at: string } | null;

function Note({ notice, at }: { notice: Notice; at: string }) {
  if (!notice || notice.at !== at) return null;
  return <p className={`es-notice${notice.tone === "error" ? " es-notice--error" : ""}`} role={notice.tone === "error" ? "alert" : "status"}>{notice.text}</p>;
}

type ConflictActions = {
  things: RangeThing[];
  onKeep: (p: PatternView) => void;
  onUse: (p: PatternView) => void;
  /** Asks first, then saves the person's own numbers in place of their preference. */
  onCustomize: (p: PatternView, min: number, max: number) => Promise<boolean>;
};

/**
 * A finding that conflicts with a preference of the customer's own: both are shown, and the three choices
 * (lib/editingDna/decisions.ts keepMine, adoptDiscovered, customizeOver). Nothing is replaced without the question
 * that names what is replaced (lib/editingDna/words.ts adoptDiscoveredAsk, customizeAsk).
 */
function Conflict({ p, own, rejected, busy, actions }: { p: PatternView; own: NonNullable<PatternView["own"]>; rejected: boolean; busy: string | null; actions: ConflictActions }) {
  const thing = actions.things.find((t) => t.path === p.path);
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<RangeError>(null);
  // "Customize" starts from what SOCIA found: the person changes the numbers they want changed.
  const start = () => { setFrom(p.found ? String(p.found.min) : ""); setTo(p.found ? String(p.found.max) : ""); setError(null); setOpen(true); };
  const close = () => { setOpen(false); setError(null); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!thing) return;
    const read = readRange(from, to, thing);
    if (!read.ok) { setError({ text: read.error, fields: read.fields }); return; }
    setError(null);
    void actions.onCustomize(p, read.min, read.max).then((saved) => { if (saved) close(); });
  };
  const typing = (which: RangeField, set: (v: string) => void) => (v: string) => { set(v); setError((x) => (x?.fields.includes(which) ? null : x)); };
  const kept = p.kept?.how === "kept";
  return (
    <div className="es-conflict">
      <p className="es-note">{conflictLead(own)}</p>
      <dl className="es-facts es-facts--open">
        <div><dt>Your preference</dt><dd>{own.standing === "rejected" ? "Not wanted: " : ""}{own.lines.join("; ") || own.name}{own.scope ? ` (${own.scope})` : ""}</dd></div>
        <div><dt>What SOCIA found</dt><dd>{p.says}</dd></div>
      </dl>
      {rejected && <p className="es-answered">You said this is not your style.</p>}
      {p.kept && <p className="es-answered">{keptWords(p.kept, own)}</p>}
      {/* Two of theirs in the way: replacing one would be refused for the other, so it is not offered; the line says what clears it. */}
      {own.also && <p className="es-note">{alsoWords({ name: own.name, also: own.also })}</p>}
      <div className="es-answer">
        {!kept && <Button size="sm" variant="secondary" busy={busy === `keep:${p.path}`} disabled={busy != null} onClick={() => actions.onKeep(p)}>{CONFLICT_CHOICES.keep}</Button>}
        {!own.also && <Button size="sm" variant="secondary" disabled={busy != null} onClick={() => actions.onUse(p)}>{CONFLICT_CHOICES.use}</Button>}
        {canCustomize(own) && thing && !open && <Button size="sm" variant="ghost" disabled={busy != null} onClick={start}>{CONFLICT_CHOICES.customize}</Button>}
      </div>
      {canCustomize(own) && thing && open && (
        <form className="es-range" onSubmit={save} noValidate>
          <RangeFields thing={thing} id={`es-customize-${p.path.replace(".", "-")}`} from={from} to={to} setFrom={typing("from", setFrom)} setTo={typing("to", setTo)} disabled={busy != null} error={error}>
            <Button type="submit" variant="secondary" busy={busy === `customize:${p.path}`} disabled={busy != null}>Save my numbers</Button>
            <Button type="button" variant="ghost" disabled={busy != null} onClick={close}>Cancel</Button>
          </RangeFields>
        </form>
      )}
    </div>
  );
}

/** A row of one kind of video: its key (for the controls' own names on the page) and the name it is shown under. */
type ForKind = { key: string; name: string };
/** The id a row's controls and notices are named by: its path, and for a kind's row the kind's key as well, so one kind's answer is never said beside another's. */
const rowId = (path: string, forKind?: ForKind) => (forKind ? `kind:${forKind.key}:${path}` : path);
/** The two answers' labels: for a kind's row they say it is for this kind only, and the kind's name is read out with them. */
function AnswerLabel({ yes, after, forKind }: { yes: boolean; after: boolean; forKind?: ForKind }) {
  const text = after ? (yes ? "It is my style after all" : "It is not my style after all") : yes ? "That is my style" : "Not my style";
  return <>{text}{forKind && <>{" for this kind"}<span className="s-sr">: {forKind.name}</span></>}</>;
}

function PatternRow({ p, videos, rules, busy, notice, onAnswer, conflict, under, forKind, levelSaid }: { p: PatternView; videos: Map<string, VideoView>; rules: Rules; busy: string | null; notice?: Notice; onAnswer?: (path: string, answer: "confirm" | "reject") => void; /** The three choices where a preference of the customer's own stands in the way; set with onAnswer. */ conflict?: ConflictActions; /** Set where the row sits under a heading of its own level (a kind of video). */ under?: boolean; /** A kind's own pattern: an answer is for that kind only. */ forKind?: ForKind; /** The level is said once above the kinds (every answer there has the same one), so the row does not say it again. */ levelSaid?: boolean }) {
  const Name = under ? "h4" : "h3";
  const id = rowId(p.path, forKind);
  // An answer counts as this pattern's only while it is about the value the pattern has now (lib/editingDna/answers.ts).
  const stated = Boolean(p.answer?.matches) && p.answer?.standing === "stated";
  const rejected = Boolean(p.answer?.matches) && p.answer?.standing === "rejected";
  const earlier = p.answer && !p.answer.matches ? p.answer.standing : null;
  return (
    <li className="es-item">
      <div className="es-item-head">
        <Name>{patternName(p)}</Name>
        <span className="es-item-meta">
          <StatusPill tone={p.confidence === "high" ? "positive" : p.confidence === "medium" ? "neutral" : "outline"}>{CONFIDENCE_WORDS[p.confidence]}</StatusPill>
        </span>
      </div>
      <p className="es-says">{p.says}</p>
      {!under && !forKind && <Preview at={`pattern:${p.path}`} />}
      {/* How far SOCIA's editor would carry it out if it were their style (lib/editingDna/supportLevel.ts): a plain label
          and one short sentence, in the open beside the answer it is about, and only while that answer is open: not
          once they have said yes (the preference's own row says its level) and not where a preference of their own
          stands in the way. The fuller account stays under the fold, without a label: a finding is in use nowhere, so
          nothing there may read as if it were. */}
      {onAnswer && p.usual && !stated && !p.own?.blocksYes && !levelSaid && <p className="es-note es-level-line"><span className="es-level">{p.level.label}.</span> {p.level.says}</p>}
      {onAnswer && p.usual && besideWords(p.beside, stated, "answer", Boolean(p.own?.blocksYes)) && <p className="es-note">{besideWords(p.beside, stated, "answer", Boolean(p.own?.blocksYes))}</p>}
      {onAnswer && conflict && inConflict(p) && p.own && <Conflict p={p} own={p.own} rejected={rejected} busy={busy} actions={conflict} />}
      {onAnswer && p.usual && !(conflict && inConflict(p)) && (
        <div className="es-answer">
          {stated && <span className="es-answered">You said this is your style.</span>}
          {rejected && <span className="es-answered">You said this is not your style.</span>}
          {earlier && <span className="es-answered es-answered--earlier">You said {earlier === "stated" ? "yes" : "no"} to this when these videos were different. That answer is in your preferences; answering now replaces it.</span>}
          {/* An answer the server would refuse for a preference of the customer's own is not offered; the line says what stands in the way. */}
          {p.own && ownAgrees(p.own) && <span className="es-answered">{ownAgreesWords(p.own)}</span>}
          {p.own && !ownAgrees(p.own) && ownBlocksWords(p.own, stated ? "stated" : rejected ? "rejected" : null) && <span className="es-answered es-answered--earlier">{ownBlocksWords(p.own, stated ? "stated" : rejected ? "rejected" : null)}</span>}
          {!stated && !p.own?.blocksYes && <Button size="sm" busy={busy === `confirm:${id}`} disabled={busy != null} onClick={() => onAnswer(p.path, "confirm")}><AnswerLabel yes after={rejected} forKind={forKind} /></Button>}
          {!rejected && !p.own?.blocksNo && <Button size="sm" variant="ghost" busy={busy === `reject:${id}`} disabled={busy != null} onClick={() => onAnswer(p.path, "reject")}><AnswerLabel yes={false} after={stated} forKind={forKind} /></Button>}
        </div>
      )}
      {onAnswer && <Note notice={notice ?? null} at={`pattern:${id}`} />}
      <details className="es-why">
        <summary>Why SOCIA says this</summary>
        <dl className="es-facts">
          <dt>How consistent</dt>
          <dd>{rules[p.confidence]}</dd>
          <dt>What was measured</dt>
          {/* The shots are drawn in the same entry: a dl holds only its terms and their descriptions. */}
          <dd>The middle value of {p.what} is {p.typical}. The lowest measured is {p.spread.min} and the highest is {p.spread.max}.{!under && !forKind && <Preview at={`shots:${p.path}`} />}</dd>
          {p.recent && (<><dt>Newest videos</dt><dd>{p.recent.seen} of the newest {p.recent.of} agree.</dd></>)}
          <dt>Videos that agree</dt>
          <dd><VideoLinks ids={p.agreeing} videos={videos} /></dd>
          <dt>Videos that differ</dt>
          <dd><VideoLinks ids={p.differing} videos={videos} /></dd>
          <dt>In the editor today</dt>
          {/* A kind's own pattern: the level an answer for this kind would have, which is what is true of it (the brand's range sentence is not). */}
          <dd>{forKind ? (onAnswer ? `${p.level.label}. ${p.level.says}` : KIND_READ_ONLY) : p.effect || supportWords(p.support, "pattern")}</dd>
        </dl>
      </details>
    </li>
  );
}

/**
 * One thing a look at the brand's own videos saw (lib/editingDna/seenFindings.ts): its parts, each with its own
 * count, and one answer for the parts that are kept (a part with a usual value can still be left out; it then says why). Every number is the view's own, and so is each part's own sentence; the short lines that put a part's words and count together, and the sentences about the customer's answer, are this component's.
 *
 * Where more than one part is kept, "that is my style" asks which of them (seenChoice): every part starts ticked;
 * unticking a thing unticks its colour, and a colour cannot be ticked without it; with some unticked the button says
 * "These parts are my style", the whole's count and (where what the editor sets depends on the parts) the whole's
 * level are not shown, and the request names the ticked parts only. The server refuses a set too few videos share,
 * with a sentence. "Not my style" is always to the whole finding, and says so. After a yes with some of the parts,
 * the notice is the saved answer's own level (the route's answer), not the finding's.
 *
 * A finding from what was heard (`f.from` not "look", lib/editingDna/toldPatterns.ts) uses the same row, answered
 * whole only: no choice of parts is offered (the server refuses one), and the row says "found" where a look's says "seen".
 */
function SeenRow({ f, videos, busy, notice, onAnswer, forKind, differs, levelSaid }: { f: SeenView; videos: Map<string, VideoView>; busy: string | null; notice: Notice; /** `parts`: some of the kept parts, by their keys; absent for all of them and for a "no". Absent: shown, not answered. */ onAnswer?: (path: string, answer: "confirm" | "reject", parts?: string[]) => Promise<boolean>; /** A kind's own finding: an answer is for that kind only. */ forKind?: ForKind; /** For a kind's finding: the parts (keys) where it and the brand as a whole both have a usual value and disagree. */ differs?: string[]; /** The level is said once above the kinds, so the row does not say it again. */ levelSaid?: boolean }) {
  const Name = forKind ? "h4" : "h3";
  const id = rowId(f.path, forKind);
  const stated = Boolean(f.answer?.matches) && f.answer?.standing === "stated";
  const rejected = Boolean(f.answer?.matches) && f.answer?.standing === "rejected";
  const earlier = f.answer && !f.answer.matches ? f.answer.standing : null;
  const kept = f.parts.filter((p) => p.kept);
  const rest = f.parts.filter((p) => !p.kept);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  // Found in what was heard: answered whole, and never said to have been seen.
  const heard = f.from !== "look";
  const beside = besideSeenWords(f.beside, stated, Boolean(f.own?.blocksYes), heard ? "found" : "seen");
  // The parts of a stated answer that holds only some of them (the view's own list); null where it holds all of them.
  const answered = stated && f.answer?.parts ? f.answer.parts : null;
  // Which parts are the customer's style: asked where "that is my style" is offered and there is more than one part
  // to choose from. Once they have said yes it is asked again only when they choose to change which parts.
  const canChoose = Boolean(onAnswer) && f.usual && !f.own?.blocksYes && kept.length > 1 && !heard;
  const [changing, setChanging] = useState(false);
  const shownParts = answered ?? kept.map((p) => p.property);
  const [ticked, setTicked] = useState<string[]>(shownParts);
  // When the stored profile comes back different (another answer, the finding changed), the ticks start from it again.
  const keptNow = kept.map((p) => `${p.property}=${p.value}`).join("|");
  const startFrom = shownParts.join(",");
  const answerId = f.answer?.preferenceId ?? "";
  useEffect(() => { setTicked(startFrom ? startFrom.split(",") : []); setChanging(false); }, [keptNow, startFrom, answerId]);
  const choosing = canChoose && (!stated || changing);
  const some = choosing && ticked.length < kept.length;
  const toggle = (property: string, on: boolean) => setTicked((t) => {
    // Unticking a thing unticks its colour: the colour is kept only with it.
    const next = on ? [...t, property] : t.filter((x) => x !== property && kept.find((p) => p.property === x)?.owner !== property);
    return kept.map((p) => p.property).filter((x) => next.includes(x));
  });
  const yes = () => void onAnswer?.(f.path, "confirm", some ? ticked : undefined).then((saved) => { if (saved) setChanging(false); });
  const labelOf = (property: string) => kept.find((p) => p.property === property)?.label ?? property;
  const differing = (differs ?? []).map((x) => f.parts.find((p) => p.property === x)?.label ?? x);
  return (
    <li className="es-item">
      <div className="es-item-head">
        <Name>{f.what}</Name>
        {f.usual && <span className="es-item-meta"><StatusPill tone={f.confidence === "high" ? "positive" : f.confidence === "medium" ? "neutral" : "outline"}>{SEEN_CONFIDENCE_WORDS[f.confidence]}</StatusPill></span>}
      </div>
      {choosing ? (
        <fieldset className="es-parts">
          <legend className="es-parts-ask">{SEEN_PARTS_ASK}</legend>
          {kept.map((p) => {
            const ownerOff = Boolean(p.owner) && !ticked.includes(p.owner!);
            const ownerLabel = p.owner ? kept.find((x) => x.property === p.owner)?.label ?? p.owner : null;
            return (
              <Checkbox key={p.property} className="es-part" checked={ticked.includes(p.property)} disabled={busy != null || ownerOff}
                onChange={(e) => toggle(p.property, e.target.checked)}
                label={<>{cap(p.label)}: {p.words ?? ""}, in {p.seen} of {count(p.of, "video")}{ownerOff && ownerLabel ? <span className="es-part-note"> Kept only with {ownerLabel}.</span> : null}</>} />
            );
          })}
        </fieldset>
      ) : kept.length > 0 ? (
        <dl className="es-facts es-facts--open">
          {kept.map((p) => (<div key={p.property}><dt>{cap(p.label)}</dt><dd>{cap(p.words ?? "")}, in {p.seen} of {count(p.of, "video")}</dd></div>))}
        </dl>
      ) : <p className="es-says">{heard ? TOLD_NOTHING_KEPT_WORDS : SEEN_NOTHING_KEPT}</p>}
      {differing.length > 0 && <p className="es-note">{kindDiffersWords(differing.join(", "))}</p>}
      {/* The whole's count is about every part listed; with some unticked it is not the count of what would be kept, so it is not shown. */}
      {kept.length > 1 && !some && <p className="es-note">{f.together} of the {count(f.count, "video")} that tell every part listed here agree on all of them.</p>}
      {/* The level is the whole finding's. Where what the editor sets depends on the parts kept, it is not said of some of them. */}
      {onAnswer && f.usual && (!stated || changing) && !f.own?.blocksYes && !levelSaid && (some && SEEN_SET_BY_VALUE.has(f.path) && !forKind
        ? <p className="es-note es-level-line">{SEEN_SOME_PARTS_LEVEL}</p>
        : <p className="es-note es-level-line"><span className="es-level">{f.level.label}.</span> {f.level.says}</p>)}
      {!forKind && <Preview at={`seen:${f.path}`} />}
      {f.usual && beside && <p className="es-note">{beside}</p>}
      {/* Shown, not answered (a kind's finding while answers for a kind are off): only the answer already given, if any. */}
      {!onAnswer && f.usual && (stated || rejected) && <p className="es-answered">{answered ? seenPartsAnswered(answered.map(labelOf)) : stated ? "You said this is your style for this kind." : "You said this is not your style for this kind."}</p>}
      {onAnswer && f.usual && (
        <div className="es-answer">
          {stated && !answered && <span className="es-answered">You said this is your style.</span>}
          {answered && <span className="es-answered es-answered--earlier">{seenPartsAnswered(answered.map(labelOf))}</span>}
          {rejected && <span className="es-answered">You said this is not your style.</span>}
          {earlier && <span className="es-answered es-answered--earlier">You said {earlier === "stated" ? "yes" : "no"} to this when what was {heard ? "found" : "seen"} was different. That answer is in your preferences; answering now replaces it.</span>}
          {f.own && ownAgrees(f.own) && <span className="es-answered">{ownAgreesWords(f.own)}</span>}
          {f.own && !ownAgrees(f.own) && ownBlocksWords(f.own, stated ? "stated" : rejected ? "rejected" : null) && <span className="es-answered es-answered--earlier">{ownBlocksWords(f.own, stated ? "stated" : rejected ? "rejected" : null)}</span>}
          {choosing && ticked.length === 0 && <span className="es-answered es-answered--earlier">{SEEN_NO_PART}</span>}
          {(!stated || changing) && !f.own?.blocksYes && (!choosing || ticked.length > 0) && <Button size="sm" busy={busy === `confirm:${id}`} disabled={busy != null} onClick={yes}>{some ? <>These parts are my style{forKind && <>{" for this kind"}<span className="s-sr">: {forKind.name}</span></>}</> : <AnswerLabel yes after={rejected} forKind={forKind} />}</Button>}
          {stated && canChoose && !changing && <Button size="sm" variant="secondary" disabled={busy != null} onClick={() => setChanging(true)}>Change which parts</Button>}
          {changing && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => { setChanging(false); setTicked(shownParts); }}>Cancel</Button>}
          {!rejected && !f.own?.blocksNo && <Button size="sm" variant="ghost" busy={busy === `reject:${id}`} disabled={busy != null} onClick={() => void onAnswer(f.path, "reject")}><AnswerLabel yes={false} after={stated} forKind={forKind} /></Button>}
          {!rejected && !f.own?.blocksNo && (some || answered) && <span className="es-answered es-answered--earlier">{SEEN_NO_IS_WHOLE}</span>}
        </div>
      )}
      <Note notice={notice} at={`pattern:${id}`} />
      <details className="es-why">
        <summary>Why SOCIA says this</summary>
        <dl className="es-facts">
          {f.usual && (<><dt>How consistent</dt><dd>{f.rule}</dd></>)}
          {kept.map((p) => (
            <div key={p.property}>
              <dt>{cap(p.label)}</dt>
              <dd>{p.says}{p.recent ? ` ${p.recent.seen} of the newest ${p.recent.of} agree.` : ""} Videos that agree: <VideoLinks ids={p.agreeing} videos={videos} /> Videos that differ: <VideoLinks ids={p.differing} videos={videos} /></dd>
            </div>
          ))}
          {rest.length > 0 && (<><dt>{f.usual ? "Not part of your answer" : "What was counted"}</dt><dd>{rest.map((p) => (p.why ? `${p.says} ${p.why}` : p.says)).join(" ")}</dd></>)}
        </dl>
      </details>
    </li>
  );
}

/**
 * One of the brand's own kinds of video: its measured patterns and what a look saw in its videos, each counted over
 * that kind's videos alone, with the same notes on whose word the kind rests. Where answers for a kind are switched
 * on (`k.canAnswer`) each finding offers an answer for this kind only; otherwise everything is shown and nothing is
 * offered.
 */
function KindBlock({ k, videos, rules, busy, notice, levelSaid, saidAbove, onAnswer, onSeenAnswer }: {
  k: KindView; videos: Map<string, VideoView>; rules: Rules; busy: string | null; notice: Notice;
  /** Every answer in the section has the same level and it is said once above the kinds. */
  levelSaid: boolean;
  /** The notes every kind carries: said once above the kinds, not here. */
  saidAbove: string[];
  onAnswer: (k: KindView, path: string, answer: "confirm" | "reject") => void;
  onSeenAnswer: (k: KindView, f: SeenView, answer: "confirm" | "reject", parts?: string[]) => Promise<boolean>;
}) {
  const forKind = { key: k.key, name: k.kind };
  const seen = k.seen;
  const found = k.patterns.length + (seen?.findings.length ?? 0);
  const body = (
    <div className="es-kind-body">
      {k.patterns.length > 0 && <ul className="es-list es-list--plain">{k.patterns.map((p) => <PatternRow key={p.path} p={p} videos={videos} rules={rules} busy={busy} notice={notice} under forKind={forKind} levelSaid={levelSaid} onAnswer={k.canAnswer ? (path, answer) => onAnswer(k, path, answer) : undefined} />)}</ul>}
      {seen && (seen.looked.text > 0 || seen.looked.visual > 0) && <p className="es-note">{seenKindLead(seen.looked)}</p>}
      {seen && seen.notes.map((n) => <p key={`seen:${n}`} className="es-note">{n}</p>)}
      {seen && seen.findings.length > 0 && (
        <ul className="es-list es-list--plain">
          {seen.findings.map((f) => <SeenRow key={f.path} f={f} videos={videos} busy={busy} notice={notice} forKind={forKind} differs={f.differs} levelSaid={levelSaid} onAnswer={k.canAnswer ? (path, answer, parts) => onSeenAnswer(k, f, answer, parts) : undefined} />)}
        </ul>
      )}
    </div>
  );
  return (
    <section className="es-kind">
      <div className="es-item-head">
        <h3>{k.kind}</h3>
        <span className="es-item-meta">{count(k.videos, "video")}</span>
      </div>
      {k.notes.filter((n) => !saidAbove.includes(n)).map((n) => <p key={n} className="es-note">{n}</p>)}
      {k.differs.length > 0 && <p className="es-note">{kindDiffersWords(differsWords(k.differs))}</p>}
      {/* A brand can have many kinds and each as many findings as the brand itself: a kind's findings are folded, shut
          at first, so the section reads as a list of kinds. With nothing found there is nothing to fold. */}
      {found > 0
        ? <details className="es-why es-kind-more"><summary>{count(found, "finding")}<span className="s-sr">: {k.kind}</span></summary>{body}</details>
        : body}
    </section>
  );
}

/** What is wrong with the typed numbers, and which of the two fields it is about. */
type RangeError = { text: string; fields: RangeField[] } | null;

/**
 * The two numbers of a range, typed, with the line that says which numbers the thing can hold and, when they are
 * refused, the sentence that says why. The sentence is tied to the fields it is about: each is marked invalid and
 * described by it, so it is read out with the field and not only shown near it.
 */
function RangeFields({ thing, id, from, to, setFrom, setTo, disabled, error, children }: { thing: RangeThing; /** Unique on the page: the hint's and the error's ids are made from it. */ id: string; from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void; disabled: boolean; error: RangeError; /** The form's buttons, between the fields and the lines under them. */ children: React.ReactNode }) {
  const [hintId, errorId] = [`${id}-hint`, `${id}-error`];
  const field = (which: RangeField, label: string, value: string, set: (v: string) => void) => {
    const bad = Boolean(error?.fields.includes(which));
    return (
      <Field label={label} className="es-range-field">
        <Input inputMode="decimal" autoComplete="off" aria-describedby={bad ? `${errorId} ${hintId}` : hintId} aria-invalid={bad || undefined} value={value} disabled={disabled} onChange={(e) => set(e.target.value)} />
      </Field>
    );
  };
  return (
    <>
      {field("from", "From", from, setFrom)}
      {field("to", "To", to, setTo)}
      {children}
      {error && <p id={errorId} className="s-error es-range-line" role="alert">{error.text}</p>}
      <p id={hintId} className="es-note es-range-line">Any number from {rangeHint(thing)}.{thing.note ? ` ${thing.note}` : ""}</p>
    </>
  );
}

/** A range of the customer's own for one of the things SOCIA measures. The server builds the value from the thing and the two numbers. */
function AddRange({ things, beside, busy, notice, onAdd }: { things: RangeThing[]; /** For a measured thing: the brand's preferences that say the same thing another way (the view's `beside`). */ beside: Record<string, string[]>; busy: string | null; notice: Notice; onAdd: (path: string, min: number, max: number) => Promise<boolean> }) {
  const [path, setPath] = useState(things[0]?.path ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<RangeError>(null);
  const thing = things.find((t) => t.path === path);
  if (!thing) return null;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const read = readRange(from, to, thing);
    if (!read.ok) { setError({ text: read.error, fields: read.fields }); return; }
    setError(null);
    void onAdd(thing.path, read.min, read.max).then((saved) => { if (saved) { setFrom(""); setTo(""); } });
  };
  // A sentence about a number that has since been retyped, or about another thing, is not left standing; one about the other field is.
  const typing = (which: RangeField, set: (v: string) => void) => (v: string) => { set(v); setError((e) => (e?.fields.includes(which) ? null : e)); };
  return (
    <section className="es-section">
      <h2 className="es-h2">Add a preference of your own</h2>
      <p className="es-lead">Set a range for one of the things SOCIA measures in a video. It is kept with your preferences below. What SOCIA&apos;s editor does with it is said under the numbers, before you add it.</p>
      <form className="es-range" onSubmit={submit} noValidate>
        <Field label="What it is about" className="es-range-what">
          <Select value={path} disabled={busy != null} onChange={(e) => { setPath(e.target.value); setError(null); }}>
            {things.map((t) => <option key={t.path} value={t.path}>{t.name}</option>)}
          </Select>
        </Field>
        <RangeFields thing={thing} id="es-add-range" from={from} to={to} setFrom={typing("from", setFrom)} setTo={typing("to", setTo)} disabled={busy != null} error={error}>
          <Button type="submit" variant="secondary" busy={busy === "add-range"} disabled={busy != null}>Add</Button>
        </RangeFields>
      </form>
      {/* What the editor does with a range for the thing picked, said before it is added: keeping it is not acting on it. */}
      <p className="es-note es-effect es-level-line"><span className="es-level">{thing.level.label}.</span> {thing.effect}</p>
      {besideWords(beside[thing.path] ?? [], false, "add") && <p className="es-note">{besideWords(beside[thing.path] ?? [], false, "add")}</p>}
      <Note notice={notice} at="add-range" />
    </section>
  );
}

/**
 * One preference. What it offers and what it says about how it stands come from lib/editingDna/words.ts
 * (rowActions, stageWords), by the staging rule (lib/editingDna/staging.ts): a preference a cut already reads is
 * never changed or removed from here before the editing style is confirmed, unless the person says to do it now,
 * and that is asked first with what it changes.
 */
function PreferenceRow({ p, confirmed, busy, notice, things, onRemove, onRemoveNow, onBack, onRange }: {
  p: PreferenceView; confirmed: boolean; busy: string | null; notice: Notice; things: RangeThing[];
  onRemove: (p: PreferenceView) => void; onRemoveNow: (p: PreferenceView) => void; onBack: (p: PreferenceView) => void;
  /** `now`: the person asked for their own preference to be changed where it is, now. */
  onRange: (p: PreferenceView, min: number, max: number, now: boolean) => Promise<boolean>;
}) {
  // Nothing made on this page is used by a cut until the profile is confirmed; a preference from anywhere else is.
  const notUsedYet = p.madeHere && !confirmed;
  const can = rowActions(p, confirmed);
  const stands = stageWords(p);
  // Its two numbers can be changed only where the server would change them (the view says so) and the thing is one the form knows.
  const thing = p.range && can.changeNumbers ? things.find((t) => t.path === p.range!.path) : undefined;
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<RangeError>(null);
  const open = () => { setFrom(String(p.range!.min)); setTo(String(p.range!.max)); setError(null); setEditing(true); };
  const close = () => { setEditing(false); setError(null); };
  const typing = (which: RangeField, set: (v: string) => void) => (v: string) => { set(v); setError((e) => (e?.fields.includes(which) ? null : e)); };
  const send = (now: boolean) => {
    const read = readRange(from, to, thing!, p.range);
    if (!read.ok) { setError({ text: read.error, fields: read.fields }); return; }
    setError(null);
    void onRange(p, read.min, read.max, now).then((saved) => { if (saved) setEditing(false); });
  };
  const save = (e: React.FormEvent) => { e.preventDefault(); send(false); };
  const lines = styleWords(p.value);
  const day = useDay();
  const scope = scopeWords(p);
  return (
    <li className="es-item">
      <div className="es-item-head">
        <h3>{p.name}</h3>
        <span className="es-item-meta">
          {thing && !editing && <Button size="sm" variant="ghost" disabled={busy != null} onClick={open}>Change the numbers<span className="s-sr"> of {p.name}</span></Button>}
          {can.back && <Button size="sm" variant="ghost" busy={busy === `back:${p.id}`} disabled={busy != null} onClick={() => onBack(p)}>{can.back}<span className="s-sr">: {p.name}</span></Button>}
          {can.removeNow && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => onRemoveNow(p)}>Remove now<span className="s-sr">: {p.name}</span></Button>}
          {can.remove && <Button size="sm" variant="ghost" disabled={busy != null} onClick={() => onRemove(p)}>Remove<span className="s-sr"> {p.name}</span></Button>}
        </span>
      </div>
      {lines.length > 0 && (
        <dl className="es-facts es-facts--open">
          {lines.map((l) => (<div key={l.path}><dt>{l.section}: {l.label.toLowerCase()}</dt><dd>{l.words}</dd></div>))}
        </dl>
      )}
      <Preview at={`pref:${p.id}`} />
      {thing && editing && (
        <form className="es-range" onSubmit={save} noValidate>
          <RangeFields thing={thing} id={`es-range-${p.id}`} from={from} to={to} setFrom={typing("from", setFrom)} setTo={typing("to", setTo)} disabled={busy != null} error={error}>
            <Button type="submit" variant="secondary" busy={busy === `range:${p.id}`} disabled={busy != null}>Save</Button>
            {can.changeNow && <Button type="button" variant="ghost" disabled={busy != null} onClick={() => send(true)}>Save and use now</Button>}
            <Button type="button" variant="ghost" disabled={busy != null} onClick={close}>Cancel</Button>
          </RangeFields>
        </form>
      )}
      <Note notice={notice} at={`pref:${p.id}`} />
      {scope && <p className="es-note">{scope}</p>}
      {stands && <p className="es-note es-stands">{stands}</p>}
      {/* How far SOCIA's editor carries it out (lib/editingDna/supportLevel.ts), in the open on the row: a plain label and
          one sentence. For a range the sentence is the fuller one about what the editor does with it. */}
      {p.level && can.editorToday && <p className="es-note es-effect es-level-line"><span className="es-level">{p.level.label}.</span> {levelSays(p.level, { notUsedYet, effect: p.effect })}</p>}
      {besideWords(p.beside, false, "kept") && <p className="es-note">{besideWords(p.beside, false, "kept")}</p>}
      <p className="es-note">From: {p.source}. Last changed {day(p.updatedAt)}.</p>
      {p.levels.length > 1 && can.editorToday && (
        <details className="es-why">
          <summary>What the editor does with each part today</summary>
          <dl className="es-facts">
            {p.levels.map((m) => { const line = lines.find((l) => l.path === m.path); return (<div key={m.path}><dt>{line ? line.label : m.path}</dt><dd><span className="es-level">{m.label}.</span> {levelSays(m, { notUsedYet })}</dd></div>); })}
          </dl>
        </details>
      )}
    </li>
  );
}

function VideoRow({ v, kinds, busy, notice, onMark }: { v: VideoView; kinds: string[]; busy: string | null; notice: Notice; onMark: (id: string, change: { excluded: boolean } | { kind: string | null } | { favorite: boolean }, key: string) => Promise<boolean> }) {
  const stored = v.kind?.name ?? "";
  const [kind, setKind] = useState(stored);
  useEffect(() => { setKind(stored); }, [stored]);
  const day = useDay();
  const favourite = v.reasons.includes("customer_favorite");
  const commitKind = () => {
    const next = kind.trim().replace(/\s+/g, " ");
    if (next === stored) { setKind(next); return; }
    // A name that was not saved does not stay in the field as if it had been: the field goes back to what is stored,
    // and the reason is said under the video's title.
    void onMark(v.id, { kind: next || null }, `kind:${v.id}`).then((saved) => { if (!saved) setKind(stored); });
  };
  const title = v.label || (v.publishedAt ? `Video from ${day(v.publishedAt)}` : "Untitled video");
  const listId = `es-kinds-${v.id}`;
  return (
    <tr className={v.excluded ? "es-out" : undefined}>
      <td>
        <span className="es-video-title">
          {v.permalink ? <a href={v.permalink} target="_blank" rel="noreferrer">{title}<ExternalLink size={12} aria-hidden /><span className="s-sr"> (opens in a new tab)</span></a> : title}
        </span>
        <span className="sub">
          {[v.excluded ? "Taken out of this brand's style" : null, v.whose === "reference" ? "A reference you picked, not counted as your own" : null, v.publishedAt ? `Posted ${day(v.publishedAt)}` : null, v.lengthSec != null ? `${Math.round(v.lengthSec)} seconds` : null, ...v.reasons.filter((r) => r !== "customer_favorite").map((r) => REASON_WORDS[r])].filter(Boolean).join(". ")}
        </span>
        {v.notes.map((n) => <span key={n} className="sub">{n}</span>)}
        <Note notice={notice} at={`video:${v.id}`} />
      </td>
      <td data-label="SOCIA read">
        {v.stateLabel}
        {v.access === "metadata_only" && <span className="sub">Only what the platform publishes about the post</span>}
      </td>
      <td data-label="Kind of video">
        <label className="s-sr" htmlFor={`es-kind-${v.id}`}>Kind of video for {title}</label>
        <Input id={`es-kind-${v.id}`} className="es-kind-input" list={listId} value={kind} maxLength={80} placeholder="Not set" disabled={busy != null}
          onChange={(e) => setKind(e.target.value)} onBlur={commitKind} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <datalist id={listId}>{kinds.map((k) => <option key={k} value={k} />)}</datalist>
        {v.kind && <span className="sub">{v.kind.by === "you" ? "Set by you" : "SOCIA's suggestion"}</span>}
        {/* A suggestion becomes the customer's own only by their say: typing the same name changes nothing, so this says it. */}
        {v.kind && v.kind.by !== "you" && <Button size="sm" variant="ghost" busy={busy === `kind:${v.id}`} disabled={busy != null} onClick={() => void onMark(v.id, { kind: stored }, `kind:${v.id}`)}>Use this name<span className="s-sr"> for {title}</span></Button>}
      </td>
      <td className="act">
        {/* A favourite is only acted on for the brand's own videos (lib/editingDna/samplePlan.ts), so a reference has no such control. */}
        {v.whose === "own" && <Button size="sm" variant="ghost" aria-pressed={favourite} busy={busy === `fav:${v.id}`} disabled={busy != null} onClick={() => onMark(v.id, { favorite: !favourite }, `fav:${v.id}`)}>
          <Star size={14} aria-hidden fill={favourite ? "currentColor" : "none"} />{favourite ? "Favourite" : "Mark as favourite"}
        </Button>}
        <Button size="sm" variant="ghost" busy={busy === `out:${v.id}`} disabled={busy != null} onClick={() => onMark(v.id, { excluded: !v.excluded }, `out:${v.id}`)}>
          {v.excluded ? "Put back" : "Take out"}
        </Button>
      </td>
    </tr>
  );
}

/** `rules`: the rule behind each confidence word (lib/editingDna/patterns.ts PATTERN_CONFIDENCE), handed in by the page. */
export default function EditingStyle(props: { initial: ProfileView; rules: Rules; timeZone: string; /** What a range can be set for by hand (lib/editingDna/ownRange.ts rangeThings), handed in by the page. */ things: RangeThing[];
  /** The ready-made styles a brand with no videos of its own can start from, each save with its level (lib/editingDna/coldStartLevels.ts), handed in by the page. Without it the styles are shown without their levels. */
  starting?: StartingStyle[] }) {
  return <Zone.Provider value={props.timeZone}><Screen initial={props.initial} rules={props.rules} things={props.things} starting={props.starting} /></Zone.Provider>;
}

function Screen({ initial, rules, things, starting }: { initial: ProfileView; rules: Rules; things: RangeThing[]; starting?: StartingStyle[] }) {
  const day = useDay();
  const [view, setView] = useState<ProfileView>(initial);
  // Set while a study is under way and its progress could not be read: what is shown is then not the latest.
  const [staleProgress, setStaleProgress] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  // One thing asked before it is done: what is asked (lib/editingDna/words.ts), and what doing it is.
  const [asking, setAsking] = useState<{ ask: Ask; key: string; run: () => Promise<boolean>; /** Called when the question is closed without an answer. */ cancel?: () => void } | null>(null);
  const [stopping, setStopping] = useState(false);

  const say = useCallback((tone: "ok" | "error", text: string, at: string) => setNotice({ tone, text, at }), []);
  /** Loads the stored profile again, so the screen shows what the server holds. `at`: where a failure to load is said. */
  const reload = useCallback(async (at: string): Promise<ProfileView | null> => {
    const r = await call("/api/editing-dna/profile", "GET");
    if (!r.ok) { say("error", `${r.error} The page may not show the latest state until it is loaded again.`, at); return null; }
    const loaded = r.body.profile as ProfileView;
    setView(loaded);
    return loaded;
  }, [say]);

  /**
   * One change: the request, then the stored profile again. `done` is said, beside the control at `at`, only once both
   * have worked. Where what is said depends on what was saved (an answer with some of a finding's parts: what the
   * editor does with it is the saved preference's own level), `done` is worked out from the route's answer.
   */
  const change = useCallback(async (key: string, at: string, request: () => Promise<Call>, done: string | ((body: Record<string, unknown>) => string)) => {
    setBusy(key); setNotice(null);
    const r = await request();
    if (!r.ok) { say("error", r.error, at); setBusy(null); return false; }
    const loaded = Boolean(await reload(at));
    if (loaded) say("ok", typeof done === "string" ? done : done(r.body), at);
    setBusy(null);
    return loaded;
  }, [reload, say]);

  // While a study is under way, its real status is read every few seconds; when it ends, the profile is loaded again.
  const underWay = view.run.underWay;
  useEffect(() => {
    if (!underWay) { setStaleProgress(null); return; }
    let stopped = false;
    let asking = false;
    const tick = async () => {
      // One question at a time: a slow answer is waited for, not asked again over.
      if (stopped || asking || document.hidden) return;
      asking = true;
      try {
        const r = await call("/api/editing-dna/run", "GET");
        if (stopped) return;
        // Progress that could not be read is said, so numbers that have stopped moving are not taken for the study's.
        if (!r.ok) { setStaleProgress(progressNotRead(r.error)); return; }
        setStaleProgress(null);
        const run = r.body.run as RunView;
        if (run.underWay) setView((v) => ({ ...v, run }));
        else await reload("study");
      } finally { asking = false; }
    };
    const id = window.setInterval(() => void tick(), POLL_MS);
    return () => { stopped = true; window.clearInterval(id); };
  }, [underWay, reload]);

  const study = async () => {
    setBusy("study"); setNotice(null);
    const r = await call("/api/editing-dna/run", "POST");
    if (!r.ok) { say("error", r.error, "study"); setBusy(null); return; }
    const run = r.body.run as RunView;
    setView((v) => ({ ...v, run }));
    // The answer normally carries the study as it now stands. Where it does not (the profile could not be read back),
    // the stored profile is loaded, so the page starts following the study; if that fails too, the page says so.
    let following = run.underWay;
    if (!following) {
      const loaded = await reload("study");
      if (!loaded) { setBusy(null); return; }
      following = loaded.run.underWay;
    }
    // Progress is promised only where the page is in fact following the study.
    say("ok", !following ? "The study was asked for. Load the page again in a minute to see how it is going." : r.body.started ? "The study has started. This page shows its progress as it goes." : "A study is already under way.", "study");
    setBusy(null);
  };

  const confirmed = Boolean(view.confirmedAt);
  const kindLevel = sharedKindLevel(view.patterns.kinds);
  const kindNotes = sharedKindNotes(view.patterns.kinds);
  const videos = new Map(view.videos.map((v) => [v.id, v]));
  const ownVideos = view.videos.filter((v) => v.whose === "own");
  const referenceVideos = view.videos.filter((v) => v.whose === "reference");
  const kinds = Array.from(new Set(view.videos.map((v) => v.kind?.name).filter((k): k is string => Boolean(k)))).sort();
  const studied = view.run.status !== "none";
  // The server confirms a profile only when there is something to confirm: a video that counts, or a preference the
  // customer stated for the whole brand (lib/editingDna/store.ts confirmProfile). The action is offered on the same terms.
  const somethingToConfirm = view.counts.counted > 0 || view.preferences.some((p) => p.standing === "stated");
  // A confirmed style can be stopped at any time, a study under way or not; confirming waits for the study to end.
  const canConfirm = Boolean(view.confirmedAt) || (studied && !underWay && somethingToConfirm);
  const shownPrefs = STANDING_GROUPS.map((g) => ({ ...g, items: view.preferences.filter((p) => g.standing.includes(p.standing)) })).filter((g) => g.items.length);

  // A video's name as the videos table says it (VideoRow), for the shot rows.
  const nameOf = (id: string) => { const v = videos.get(id); return v?.label || (v?.publishedAt ? `Video from ${day(v.publishedAt)}` : "Untitled video"); };

  /**
   * A ready-made style saved as the customer's own preferences (lib/editingDna/coldStart.ts): one "add" a preference,
   * in order, each to the preferences route as it is. One that is refused does not stop the others; what is said at
   * the end counts only the saves that were answered as made, gives each refusal its own sentence, and is said once
   * the stored profile is loaded again, so the page shows what is stored.
   */
  const startFrom = async (style: StartingStyle) => {
    setBusy("cold-start"); setNotice(null);
    let saved = 0;
    const refused: { choice: string; error: string }[] = [];
    for (const p of style.saves) {
      const r = await call("/api/editing-dna/preferences", "POST", { add: p.add });
      if (r.ok) saved += 1;
      else refused.push({ choice: p.choice, error: r.error });
    }
    const loaded = await reload("cold-start");
    // What was saved and what was refused is said whether or not the page could be loaded again: the saves were made
    // (or refused) by then. Everything saved is the "ok" tone; anything refused is not.
    const words = startSavedWords(style, saved, refused, Boolean((loaded ?? view).confirmedAt));
    say(saved === style.saves.length ? "ok" : "error", loaded ? words : `${words} ${COLD_START.notReloaded}`, "cold-start");
    setBusy(null);
  };

  return (
    <PreviewsProvider previews={view.previews} nameOf={nameOf}>
    <div className="es">
      <PageTitle
        title="My editing style"
        next={nextLine(view, day)}
        stamp={view.run.finishedAt ? `Last study ended ${day(view.run.finishedAt)}` : undefined}
        actions={!underWay && <Button variant={studied ? "secondary" : "primary"} busy={busy === "study"} disabled={busy != null} onClick={() => void study()}>{studied ? "Study my videos again" : "Study my videos"}</Button>}
      />

      <Note notice={notice} at="study" />

      {(underWay || (view.run.problem && !view.run.ready)) && (
        <Card>
          <CardHeader title={underWay ? "The study so far" : "How the last study went"} period={view.run.sample ? `${view.run.sample.chosen} of ${count(view.run.sample.considered, "video")} chosen to study` : undefined} />
          <StudySteps run={view.run} />
          {underWay && staleProgress && <p className="es-notice es-notice--error" role="status">{staleProgress}</p>}
        </Card>
      )}

      {canConfirm && (
        <Card className="es-confirm">
          {view.confirmedAt ? (
            <>
              <div>
                <h2 className="s-card-title">In use since {day(view.confirmedAt)}</h2>
                <p className="es-note">Each time SOCIA makes a new cut for this brand it reads what you set here. Each item says what the editor does with it today.</p>
              </div>
              <Button disabled={busy != null} onClick={() => setStopping(true)}>Stop using it</Button>
              <Note notice={notice} at="confirm" />
            </>
          ) : (
            <>
              <div>
                <h2 className="s-card-title">Use this as your editing style</h2>
                <p className="es-note">Until you confirm, what you make on this page is kept but not used. Once you do, SOCIA reads it each time it makes a new cut for this brand, and no longer applies a look it read from the account&apos;s Reels that nobody saved.</p>
              </div>
              <Button variant="primary" busy={busy === "confirm"} disabled={busy != null} onClick={() => void change("confirm", "confirm", () => call("/api/editing-dna/confirm", "POST"), "Confirmed. SOCIA reads this editing style from the next new cut it makes.")}>Confirm my editing style</Button>
              <Note notice={notice} at="confirm" />
            </>
          )}
        </Card>
      )}

      {/* Only for a brand whose last study found no videos of its own (lib/editingDna/coldStart.ts); nothing else on the page changes. */}
      {coldStart(view) && (
        <ColdStart styles={starting ?? startingStyles()} references={referenceVideos} nameOf={nameOf} confirmed={confirmed} busy={busy}
          onStart={(style) => void startFrom(style)} notice={<Note notice={notice} at="cold-start" />} />
      )}

      <Tabs defaultValue="found">
        <TabList>
          <Tab value="found" count={view.patterns.all.filter((p) => p.usual).length + (view.seen?.findings.filter((f) => f.usual).length ?? 0) + (view.told?.findings.filter((f) => f.usual).length ?? 0)}>What SOCIA found</Tab>
          <Tab value="preferences" count={view.preferences.length}>Your preferences</Tab>
          <Tab value="videos" count={view.videos.length}>Videos</Tab>
        </TabList>

        <TabPanel value="found" className="es-panel">
          {view.patterns.all.length === 0 ? (
            !view.seen?.findings.length && !view.told?.findings.length && <Empty>{view.patterns.notes[0] ?? "Nothing has been found yet."}</Empty>
          ) : (
            <>
              <p className="es-lead">Measured in {count(view.counts.counted, "video")} of this brand&apos;s own. A usual value is stated only where at least three in five of the measured videos agree. Nothing here is used until you say it is your style and your editing style is confirmed. Each one says what the editor does with it today under &quot;Why SOCIA says this&quot;.</p>
              <h2 className="s-sr">Found across this brand&apos;s videos</h2>
              <ul className="es-list">
                {view.patterns.all.map((p) => <PatternRow key={p.path} p={p} videos={videos} rules={rules} busy={busy} notice={notice} onAnswer={(path, answer) => void change(`${answer}:${path}`, `pattern:${path}`, () => call("/api/editing-dna/preferences", "POST", { [answer]: path }), answer === "confirm" ? (view.patterns.all.find((x) => x.path === path)?.level.onConfirm[confirmed ? "confirmed" : "notConfirmed"] ?? "Saved as your style. It is in your preferences now.") : "Saved as not your style. It is in your preferences now.")}
                  conflict={{
                    things,
                    onKeep: (f) => { if (f.own) void change(`keep:${f.path}`, `pattern:${f.path}`, () => call("/api/editing-dna/preferences", "POST", keepMineBody(f.path, f.own!.id, shownOf({ found: f.found, own: f.own! }))), conflictSaved("keep", f.own, confirmed)); },
                    // Replacing a preference of the customer's own is asked first, naming it (Noah, 2026-12-05: "Require explicit approval before replacing a customer-confirmed preference").
                    onUse: (f) => { if (f.own) { const own = f.own; setAsking({ ask: adoptDiscoveredAsk(own, confirmed), key: "ask", run: () => change("ask", `pattern:${f.path}`, () => call("/api/editing-dna/preferences", "POST", adoptDiscoveredBody(f.path, own.id, shownOf({ found: f.found, own }))), conflictSaved("use", own, confirmed)) }); } },
                    onCustomize: (f, min, max) => {
                      const own = f.own;
                      if (!own) return Promise.resolve(false);
                      const thing = things.find((t) => t.path === f.path);
                      const numbers = `${min} to ${max}${thing?.unit ? ` ${thing.unit}` : ""}`;
                      const run = () => change(`customize:${f.path}`, `pattern:${f.path}`, () => call("/api/editing-dna/preferences", "POST", customizeBody(f.path, own.id, min, max, shownOf({ found: f.found, own }))), conflictSaved("customize", own, confirmed));
                      return new Promise<boolean>((resolve) => setAsking({ ask: customizeAsk(own, confirmed, numbers), key: `customize:${f.path}`, run: async () => { const saved = await run(); resolve(saved); return saved; }, cancel: () => resolve(false) }));
                    },
                  }}
                />)}
              </ul>
            </>
          )}
          {view.seen && (
            <section className="es-section">
              <h2 className="es-h2">Seen in this brand&apos;s videos</h2>
              <p className="es-lead">{seenLead(view.seen.looked, view.seen.findings.length)}</p>
              {view.seen.findings.length > 0 && (
                <ul className="es-list">
                  {view.seen.findings.map((f) => <SeenRow key={f.path} f={f} videos={videos} busy={busy} notice={notice} onAnswer={(path, answer, parts) => change(`${answer}:${path}`, `pattern:${path}`,
                    // Some of the parts: the request names them and nothing else; the server works out the value.
                    () => call("/api/editing-dna/preferences", "POST", parts ? { confirm: path, parts } : { [answer]: path }),
                    // What the editor does with some of the parts is the saved answer's own level, not the whole finding's.
                    parts ? (body) => seenPartsSaved((body.preference as PreferenceView | undefined)?.level, confirmed)
                      : answer === "confirm" ? f.level.onConfirm[confirmed ? "confirmed" : "notConfirmed"] : "Saved as not your style. It is in your preferences now.")} />)}
                </ul>
              )}
              {view.seen.notes.length > 0 && (
                <details className="es-why">
                  <summary>What these counts rest on, and what could not be counted</summary>
                  <ul className="es-notes">{view.seen.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                </details>
              )}
            </section>
          )}
          {/* What was heard and how videos are told (lib/editingDna/toldPatterns.ts): only where a video that counts has a
              transcript; for the brand as a whole only; each finding answered whole. */}
          {view.told && (
            <section className="es-section">
              <h2 className="es-h2">Heard in this brand&apos;s videos</h2>
              <p className="es-lead">{toldLead(view.told.heard, view.told.findings.length)}</p>
              {view.told.findings.length > 0 && (
                <ul className="es-list">
                  {view.told.findings.map((f) => <SeenRow key={f.path} f={f} videos={videos} busy={busy} notice={notice} onAnswer={(path, answer) => change(`${answer}:${path}`, `pattern:${path}`,
                    () => call("/api/editing-dna/preferences", "POST", { [answer]: path }),
                    answer === "confirm" ? f.level.onConfirm[confirmed ? "confirmed" : "notConfirmed"] : "Saved as not your style. It is in your preferences now.")} />)}
                </ul>
              )}
              {view.told.notes.length > 0 && (
                <details className="es-why">
                  <summary>What these counts rest on, and what could not be counted</summary>
                  <ul className="es-notes">{view.told.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                </details>
              )}
            </section>
          )}
          {/* What SOCIA learned from the person's own edits and from how the brand's posts did (lib/editingLearning): drawn
              only where there is something to show. */}
          <FromYourEdits onSaved={() => reload("preferences")} />
          {view.patterns.kinds.length > 0 && (
            <section className="es-section">
              <h2 className="es-h2">By kind of video</h2>
              <p className="es-lead">{kindsLead(view.patterns.kinds.some((k) => k.canAnswer), Boolean(kindLevel))}</p>
              {/* Said once for the whole section, not under each kind or finding: the level of an answer, where every
                  answer here has the same one (while no cut names a kind of video they all do; where two differ each
                  finding says its own), and the notes every kind carries. */}
              {(kindLevel || kindNotes.length > 0) && (
                <div className="es-kind-said">
                  {kindLevel && <p className="es-note es-level-line"><span className="es-level">{kindLevel.label}.</span> {kindLevel.says} {KIND_LEVEL_ALL}</p>}
                  {kindNotes.map((n) => <p key={n} className="es-note">{n}</p>)}
                </div>
              )}
              {view.patterns.kinds.map((k) => <KindBlock key={k.key} k={k} videos={videos} rules={rules} busy={busy} notice={notice} levelSaid={Boolean(kindLevel)} saidAbove={kindNotes}
                // An answer for this kind only: the request names the kind by its key, and the server finds it in the rows again.
                // What is said once it is saved is the saved preference's own level (the route's answer), not the finding's.
                onAnswer={(kind, path, answer) => void change(`${answer}:${rowId(path, { key: kind.key, name: kind.kind })}`, `pattern:${rowId(path, { key: kind.key, name: kind.kind })}`, () => call("/api/editing-dna/preferences", "POST", { [answer]: path, kind: kind.key }),
                  (body) => kindAnswerSaved(answer, (body.preference as PreferenceView | undefined)?.level, confirmed))}
                onSeenAnswer={(kind, f, answer, parts) => change(`${answer}:${rowId(f.path, { key: kind.key, name: kind.kind })}`, `pattern:${rowId(f.path, { key: kind.key, name: kind.kind })}`,
                  () => call("/api/editing-dna/preferences", "POST", parts ? { confirm: f.path, kind: kind.key, parts } : { [answer]: f.path, kind: kind.key }),
                  (body) => kindAnswerSaved(answer, (body.preference as PreferenceView | undefined)?.level, confirmed, Boolean(parts)))} />)}
            </section>
          )}
          {view.patterns.all.length > 0 && view.patterns.notes.length > 0 && (
            <section className="es-section">
              <h2 className="es-h2">What SOCIA does not know yet</h2>
              <ul className="es-notes">{view.patterns.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </section>
          )}
        </TabPanel>

        <TabPanel value="preferences" className="es-panel">
          <Note notice={notice} at="preferences" />
          <AddRange things={things} beside={view.beside} busy={busy} notice={notice}
            onAdd={(path, min, max) => change("add-range", "add-range", () => call("/api/editing-dna/preferences", "POST", addRangeBody(path, min, max)), things.find((t) => t.path === path)?.level.added[confirmed ? "confirmed" : "notConfirmed"] ?? "Added. It is in your preferences below.")} />
          {shownPrefs.length === 0 ? (
            <Empty>This brand has no editing preferences yet. What you add above, and your answers to what SOCIA found, are kept here.</Empty>
          ) : shownPrefs.map((g) => (
            <section key={g.title} className="es-section">
              <h2 className="es-h2">{g.title}</h2>
              <p className="es-lead">{g.note}</p>
              <ul className="es-list">
                {g.items.map((p) => <PreferenceRow key={p.id} p={p} confirmed={confirmed} busy={busy} notice={notice} things={things}
                  onRemove={(pref) => setAsking({ ask: removeAsk(pref, confirmed), key: "ask", run: () => change("ask", removalSaidAt(pref), () => call(`/api/editing-dna/preferences/${pref.id}`, "DELETE"), savedWords("remove", pref, confirmed)) })}
                  onRemoveNow={(pref) => setAsking({ ask: removeNowAsk(pref), key: "ask", run: () => change("ask", removalSaidAt(pref, true), () => call(`/api/editing-dna/preferences/${pref.id}`, "DELETE", removeNowBody()), savedWords("remove", pref, confirmed, true)) })}
                  onBack={(pref) => void change(`back:${pref.id}`, `pref:${pref.id}`, () => call(`/api/editing-dna/preferences/${pref.id}`, "PATCH", keepBody()), savedWords("back", pref, confirmed))}
                  onRange={(pref, min, max, now) => {
                    const run = () => change(`range:${pref.id}`, `pref:${pref.id}`, () => call(`/api/editing-dna/preferences/${pref.id}`, "PATCH", changeRangeBody(min, max, now)), savedWords("range", pref, confirmed, now));
                    if (!now) return run();
                    // Changing a preference a cut already reads, now, is asked first with what it changes.
                    return new Promise<boolean>((resolve) => setAsking({ ask: changeNowAsk(pref), key: `range:${pref.id}`, run: async () => { const saved = await run(); resolve(saved); return saved; }, cancel: () => resolve(false) }));
                  }} />)}
              </ul>
            </section>
          ))}
        </TabPanel>

        <TabPanel value="videos" className="es-panel">
          {ownVideos.length === 0 ? (
            <Empty>No videos of this brand&apos;s own have been listed yet. A study lists the brand&apos;s published videos and reads a sample of them.</Empty>
          ) : (
            <>
              <p className="es-lead">{count(view.counts.own, "video")} of this brand&apos;s own{view.counts.references ? ` and ${count(view.counts.references, "reference")} you picked` : ""}. {view.counts.read} read, {view.counts.excluded} taken out. The patterns rest on {view.counts.counted}: the brand&apos;s own, read, not taken out, each file once. The next time SOCIA studies this brand&apos;s videos it takes favourites first, among the recent posts the connected account still offers.</p>
              <TableWrap>
                <table className="s-table es-table">
                  <thead><tr><th scope="col">Video</th><th scope="col">SOCIA read</th><th scope="col">Kind of video</th><th scope="col"><span className="s-sr">Actions</span></th></tr></thead>
                  <tbody>
                    {ownVideos.map((v) => <VideoRow key={v.id} v={v} kinds={kinds} busy={busy} notice={notice} onMark={(id, body, key) => change(key, `video:${id}`, () => call(`/api/editing-dna/videos/${id}`, "PATCH", body), "Saved.")} />)}
                  </tbody>
                </table>
              </TableWrap>
            </>
          )}
          {/* The brand's references, apart from its own videos (lib/editingDna/referenceVideos.ts): added by link or picked, removed whole. */}
          <ReferenceVideos references={referenceVideos} busy={busy}
            onAdd={(body) => change("link" in body ? "ref-add" : `ref-held:${body.held}`, "refs", () => call("/api/editing-dna/references", "POST", body),
              (b) => { const r = b.reference as { created?: boolean; lookOnRecord?: boolean } | undefined; return `${r?.created === false ? REFERENCE_WORDS.already : REFERENCE_WORDS.added}${r?.lookOnRecord ? ` ${REFERENCE_WORDS.lookOnRecord}` : ""}`; })}
            onRemove={(id) => void change(`ref-remove:${id}`, "refs", () => call(`/api/editing-dna/references/${id}`, "DELETE"), REFERENCE_WORDS.removed)}
            loadChoices={async () => { const r = await call("/api/editing-dna/references", "GET"); return r.ok ? ((r.body.choices as HeldChoiceView[] | undefined) ?? []) : r.error; }}
            notice={<Note notice={notice} at="refs" />} />
        </TabPanel>
      </Tabs>

      <ConfirmDialog
        open={asking != null}
        onOpenChange={(open) => { if (!open) { asking?.cancel?.(); setAsking(null); } }}
        title={asking?.ask.title ?? ""}
        body={asking?.ask.body ?? ""}
        confirmLabel={asking?.ask.label ?? ""}
        danger={asking?.ask.danger}
        busy={busy === asking?.key}
        onConfirm={async () => { if (!asking) return; await asking.run(); setAsking(null); }}
      />
      <ConfirmDialog
        open={stopping}
        onOpenChange={setStopping}
        title="Stop using this editing style?"
        body="SOCIA goes back to making this brand's cuts as it did before you confirmed. Your preferences and videos stay as they are, and you can confirm again at any time."
        confirmLabel="Stop using it"
        busy={busy === "unconfirm"}
        onConfirm={async () => { await change("unconfirm", "confirm", () => call("/api/editing-dna/confirm", "DELETE"), "Stopped. SOCIA makes this brand's cuts as it did before."); setStopping(false); }}
      />
    </div>
    </PreviewsProvider>
  );
}
