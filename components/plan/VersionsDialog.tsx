"use client";

// Make versions to test (growth engine, stage 3; lib/planVersions.ts): the post stays as it is and is one version of a
// running test; SOCIA writes the others. The price is on the button before anything runs, the person reads what each
// version changes and picks its day, and nothing joins the plan until "Add to the plan".
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Dialog } from "@/components/system";
import { actionCredits } from "@/lib/credits/config";
import { roomFor, versionsToWrite, type PostVersion } from "@/lib/planVersions";
import { DIMENSION_LABEL, type ExperimentDimension, type ExperimentVersion, type StrategyExperiment, type VersionKey } from "@/lib/strategy";
import type { PlanItem } from "@/lib/planItems";
import "./posted-dialog.css";

const COST = actionCredits("content_ideas");
/** The browser's time zone, so SOCIA reads the plan's days on the person's own clock. */
export const browserZone = (): string | null => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; } };
export type VersionTest = StrategyExperiment & { id: string; dimension: ExperimentDimension; versions: ExperimentVersion[] };

export default function VersionsDialog({ planId, plan, post, tests, days: shown, onClose, onAccept }: {
  planId: string;
  plan: PlanItem[];
  post: PlanItem;
  /** the running tests this post can join */
  tests: VersionTest[];
  /** weekdays still free for a version */
  days: string[];
  onClose: () => void;
  /** adds the versions to the saved plan; resolves null once saved, else what went wrong (and the days really free, when that was it) */
  onAccept: (test: VersionTest, own: VersionKey, versions: PostVersion[], days: string[]) => Promise<{ error: string; days?: string[] } | null>;
}) {
  const [testId, setTestId] = useState(tests[0].id);
  const test = tests.find((t) => t.id === testId) ?? tests[0];
  const fixed = post.experiment === test.id ? post.version : undefined;
  const [picked, setPicked] = useState<VersionKey | null>(null);
  const own = fixed ?? picked;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState<PostVersion[] | null>(null);
  const [on, setOn] = useState<string[]>([]);
  // The days SOCIA found free, counting the Calendar's posts and the days already over, once it has said. Before that,
  // the page's own reading of the plan.
  const [free, setFree] = useState<string[] | null>(null);
  const days = free ?? shown;

  const wanted = own ? versionsToWrite(plan, post, test, own) : [];
  const room = roomFor(plan, days), short = own != null && wanted.length > room;
  // A day taken elsewhere meanwhile is no longer a choice.
  const dayFor = (n: number) => (days.includes(on[n]) ? on[n] : "");
  const many = wanted.length === 1 ? "1 version" : `${wanted.length} versions`;

  const write = async () => {
    if (!own) { setError("Choose which version this post is."); return; }
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/plan/versions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ planId, itemId: post.id, experimentId: test.id, version: own, zone: browserZone() }) });
      const j = await r.json().catch(() => null);
      const open = Array.isArray(j?.days) ? (j.days as unknown[]).filter((d): d is string => typeof d === "string") : days;
      if (Array.isArray(j?.days)) setFree(j.days as string[]);
      if (!r.ok || !Array.isArray(j?.versions)) setError(j?.error ?? "SOCIA couldn't write the versions. Try again.");
      else { setVersions(j.versions as PostVersion[]); setOn(open.slice(0, j.versions.length)); }
    } catch {
      setError("SOCIA couldn't be reached. Check your connection and try again.");
    }
    setBusy(false);
  };
  const accept = async () => {
    if (!versions || !own) return;
    const chosen = versions.map((_, n) => dayFor(n));
    if (chosen.includes("") || new Set(chosen).size < versions.length) { setError("Give each version its own day."); return; }
    setBusy(true); setError(null);
    const wrong = await onAccept(test, own, versions, chosen);
    setBusy(false);
    if (!wrong) { onClose(); return; }
    setError(wrong.error);
    // A day taken meanwhile leaves the choices, and its version asks for another.
    if (wrong.days) setFree(wrong.days);
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o && !busy) onClose(); }}
      title="Make versions to test"
      description={versions ? "Read what changes, then add them to your plan. Your post stays as it is." : `SOCIA writes the other versions of this post for you to read first. Uses ${COST} credits in all. Nothing is added until you choose it, and nothing is posted.`}
      actions={versions ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Don&apos;t add them</Button>
          <Button variant="primary" onClick={accept} busy={busy}><Plus size={14} aria-hidden /> Add to the plan</Button>
        </>
      ) : (
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={write} busy={busy} disabled={own != null && (short || !wanted.length)}>{wanted.length ? `Write ${many}, ${COST} credits` : `Write the versions, ${COST} credits`}</Button>
        </>
      )}
    >
      <div className="pd pv">
        {!versions ? (
          <>
            {tests.length > 1 && (
              <fieldset className="pi-opts">
                <legend className="pd-legend">Which test is it for?</legend>
                {tests.map((t) => (
                  <label key={t.id} className={`pd-post${t.id === test.id ? " on" : ""}`}>
                    <input type="radio" name="pv-test" checked={t.id === test.id} onChange={() => { setTestId(t.id); setPicked(null); setError(null); }} />
                    <span className="pd-text pv-wrap"><b>{t.hypothesis}</b><small>{DIMENSION_LABEL[t.dimension]}</small></span>
                  </label>
                ))}
              </fieldset>
            )}
            {tests.length === 1 && <p className="pd-muted">The test: {test.hypothesis}</p>}
            {fixed ? <p className="pd-muted">This post is the version &quot;{test.versions.find((v) => v.key === fixed)?.label}&quot;.</p> : (
              <fieldset className="pi-opts">
                <legend className="pd-legend">Which version is this post?</legend>
                {test.versions.map((v) => (
                  <label key={v.key} className={`pd-post${picked === v.key ? " on" : ""}`}>
                    <input type="radio" name="pv-own" checked={picked === v.key} onChange={() => { setPicked(v.key); setError(null); }} />
                    <span className="pd-text pv-wrap"><b>{v.label}</b>{v.does && <small>{v.does}</small>}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {own && !wanted.length && <p className="pd-muted" role="status">Every version of this post is already in your plan.</p>}
            {short && <p className="pd-muted" role="status">Each version needs a day that isn&apos;t over yet and has no other filmed post, and this plan has {room === 0 ? "none" : `only ${room}`} left. Make versions from a newer plan with more room.</p>}
          </>
        ) : (
          <div className="pi-compare">
            {versions.map((v, n) => {
              const kept = v.beats.filter((b) => b.keep).length;
              return (
                <section key={v.key} aria-label={v.label}>
                  <h4>{v.label}: {v.title}</h4>
                  <p>Hook: {v.hook}</p>
                  {v.concept !== post.concept && <p>{v.concept}</p>}
                  <ol className="pi-shots">{v.beats.map((b, k) => <li key={k}>{b.label} ({b.from} to {b.to}s), {b.keep ? `your shot ${b.keep}` : "new"}: {b.show}{b.say ? `, "${b.say}"` : ""}</li>)}</ol>
                  <p className="pd-muted">{v.beats.length - kept} new {v.beats.length - kept === 1 ? "shot" : "shots"} to film.{kept ? ` The other ${kept === 1 ? "one is" : `${kept} are`} the same as in your post.` : ""}</p>
                  {(v.direction || v.editing) && (
                    <details className="pv-notes">
                      <summary>Filming and editing notes</summary>
                      {v.direction && <p>{v.direction}</p>}
                      {v.editing && <p>{v.editing}</p>}
                    </details>
                  )}
                  <label className="pv-day">Day
                    <select className="pd-input" value={dayFor(n)} onChange={(e) => { setOn((d) => d.map((x, i) => (i === n ? e.target.value : x))); setError(null); }}>
                      {!dayFor(n) && <option value="">Choose a day</option>}
                      {days.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </label>
                </section>
              );
            })}
            <p className="pd-muted">SOCIA compares them a week after each post goes out, and needs four posts of each version before it says which did better.</p>
          </div>
        )}
        {error && <p className="pd-err" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
