// How SOCIA made a video, step by step (app/(app)/admin/videos), from the step record (lib/studioTrace). Server
// rendered, no script: a step's long texts open through the address (?step=), so one step at a time is loaded and a
// step can be linked to. Also rendered on fixture steps at /dev/video-steps-lab.
import Link from "next/link";
import { Card, CardHeader, CardSource, Chip, Empty, ErrorBlock, KpiStrip, KpiCell, TableWrap, Unavailable } from "@/components/system";
import type { VideoLine, VideoSteps } from "@/lib/studioTrace/load";
import { costOf, costWords, dollars, KIND_NAME, OUTCOME_NAME, seconds, shownRuns, STAGE_NAME, stepName, UNKNOWN_COST, type ShownStep, type StepTexts } from "@/lib/studioTrace/view";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", timeZoneName: "short" });
export const emailWords = (email: string | null) => (email == null ? "Email couldn't be read" : email || "No email on this account");
const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const LEFT_OUT = "They may draw on results from a YouTube channel, which SOCIA promises people don't read.";
/** The changes shown before the rest are folded. */
const SHOWN = 6;

export function VideoListView({ videos, older, base = "/admin/videos" }: { videos: VideoLine[]; older: string | null; base?: string }) {
  if (!videos.length) return <Empty full>No videos recorded here yet. Every video SOCIA makes from now on is listed, and its steps are kept for 30 days.</Empty>;
  return (
    <Card>
      <TableWrap>
        <table className="s-table s-table--stack">
          <thead><tr><th>Video</th><th>Result</th><th className="num">AI calls</th><th className="num">AI cost</th><th className="num">Problems</th></tr></thead>
          <tbody>
            {videos.map((v) => (
              <tr key={v.id}>
                <td className="id"><Link className="s-link" href={`${base}/${v.id}`}>{v.hidden ? "Title left out" : v.title ?? "Title couldn't be read"}</Link><span className="sub">{emailWords(v.email)}, {when(v.startedAt)}</span></td>
                <td className="key">{OUTCOME_NAME[v.outcome]}</td>
                <td className="num" data-label="AI calls">{v.cost.calls}</td>
                <td className="num" data-label="AI cost">{costWords(v.cost) ?? <Unavailable compact reason={UNKNOWN_COST} />}</td>
                <td className="num" data-label="Problems">{v.errors}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <CardSource>AI cost covers making the video. Watching the clips happens once for a project, so it is on the video&apos;s own page.</CardSource>
      {older && <p style={{ marginTop: "var(--sp-3)" }}><Link className="s-link" href={`${base}?before=${encodeURIComponent(older)}`}>Older videos</Link></p>}
    </Card>
  );
}

export function VideoStepsView({ v, href }: { v: VideoSteps; href: string }) {
  const runs = shownRuns(v.rows, (id) => (v.clips ? v.clips[id] ?? "a clip no longer in the project" : "a clip"));
  const ai = v.rows.filter((r) => r.kind === "ai");
  const cost = costOf(v.rows);
  const problems = v.rows.filter((r) => r.error);
  return (
    <div style={{ display: "grid", gap: "var(--gap)" }}>
      {v.unread.length > 0 && <ErrorBlock what={listed(v.unread)} />}
      {(v.hidden || v.rows.some((r) => r.cut?.wordless)) && <Card><p>{v.hidden ? "The words are left out of this page: what was typed, what SOCIA's AI was given and answered, and the text on screen." : "The words of some steps were not kept: what SOCIA's AI was given and answered, and the text on screen."} {LEFT_OUT}</p></Card>}
      <KpiStrip cols={4}>
        <KpiCell label="AI calls" value={String(ai.length)} />
        <KpiCell label="AI cost" value={costWords(cost)} reason={UNKNOWN_COST} note={cost.unknown && cost.unknown < cost.calls ? `${cost.unknown} of ${cost.calls} calls gave no cost` : "Watching the clips included"} />
        <KpiCell label="Time in AI calls" value={seconds(ai.reduce((n, r) => n + (r.ms ?? 0), 0))} note="Added up; some run at the same time" />
        <KpiCell label="Problems" value={String(problems.length)} note={problems.length ? "Steps that failed or stopped early" : "No step failed"} />
      </KpiStrip>
      {v.prompt && <Card><CardHeader title="What the customer typed" /><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{v.prompt}</p></Card>}
      {runs.map((run) => (
        <Card key={run.runId}>
          <CardHeader title={STAGE_NAME[run.stage] ?? run.stage} period={`${when(run.at)}${run.calls ? `, ${costWords(run.cost) ? `${costWords(run.cost)} of AI` : "AI cost not known"}` : ""}`} />
          <TableWrap>
            <table className="s-table s-table--stack">
              <thead><tr><th>Step</th><th style={{ width: 104 }}>Done by</th><th className="num" style={{ width: 84 }}>Time</th><th className="num" style={{ width: 92 }}>AI cost</th></tr></thead>
              <tbody>
                {run.steps.map((s) => (
                  <tr key={s.id} id={`step-${s.id}`} style={{ scrollMarginTop: 120 }}>
                    <td style={{ verticalAlign: "top" }}><StepCell s={s} href={href} more={!v.hidden && (s.kind === "ai" || v.more.includes(s.id))} open={v.open?.id === s.id ? v.open : null} /></td>
                    <td className="key" style={{ verticalAlign: "top" }}><Chip>{KIND_NAME[s.kind] ?? s.kind}</Chip></td>
                    <td className="num" data-label="Time" style={{ verticalAlign: "top", whiteSpace: "nowrap" }}>{s.ms != null ? seconds(s.ms) : <Unavailable compact reason="Only AI calls are timed." />}</td>
                    <td className="num" data-label="AI cost" style={{ verticalAlign: "top", whiteSpace: "nowrap" }}>{s.cost_micros != null ? dollars(Number(s.cost_micros)) : <Unavailable compact reason={s.kind === "ai" ? "The call gave no usage numbers." : "Not an AI call."} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>
      ))}
      <CardSource>What the browser did between two requests (the look, word graphics, moving text off faces) shows on the next request&apos;s first step, as what changed in the cut it sent.</CardSource>
    </div>
  );
}

function StepCell({ s, href, more, open }: { s: ShownStep; href: string; more: boolean; open: StepTexts | null }) {
  const c = s.changes;
  return (
    <div style={{ display: "grid", gap: "var(--sp-2)", minWidth: 0, maxWidth: "78ch" }}>
      <div><b style={{ fontWeight: "var(--fw-medium)" }}>{stepName(s)}</b>{s.kind === "ai" && <span className="sub">{[s.model, s.input_tokens != null ? `${s.input_tokens.toLocaleString("en-US")} tokens in` : null, s.output_tokens != null ? `${s.output_tokens.toLocaleString("en-US")} out` : null, s.thinking_tokens ? `${s.thinking_tokens.toLocaleString("en-US")} of them reasoning` : null].filter(Boolean).join(", ")}</span>}</div>
      {s.error && <p style={{ color: "var(--negative-ink)", overflowWrap: "anywhere" }}>{s.error}</p>}
      {s.start && s.cut && <p>The first cut: {s.cut.shots.length} {s.cut.shots.length === 1 ? "shot" : "shots"}, {s.cut.sec.toFixed(1)} s, {s.cut.lines.length} text {s.cut.lines.length === 1 ? "line" : "lines"}.</p>}
      {c && !c.length && <p style={{ color: "var(--ink-3)" }}>{s.cut?.wordless ? "No change to the shots. A change to the words, the look, the music or when text comes on would not show here." : "No change to the cut."}</p>}
      {c && c.length > 0 && <Changes items={c.slice(0, SHOWN)} />}
      {c && c.length > SHOWN && <details><summary>{c.length - SHOWN} more {c.length - SHOWN === 1 ? "change" : "changes"}</summary><Changes items={c.slice(SHOWN)} /></details>}
      {s.reasoning && <details><summary>Its reasoning, summed up by the model</summary><Text label="Reasoning" value={s.reasoning} /></details>}
      {open && withheld(open) ? (
        <p style={{ color: "var(--ink-3)" }}>The words of this step are left out. {LEFT_OUT}</p>
      ) : open ? (
        <>
          <Text label={s.kind === "ai" ? "What it answered" : "Details"} title value={s.kind === "ai" ? pretty(open.output) : open.detail == null ? null : JSON.stringify(open.detail, null, 2)} />
          {s.kind === "ai" && <><Text label="What it was given" title value={open.input} /><Text label="SOCIA's instructions to it" title value={open.instructions} /></>}
          <p><Link className="s-link" href={`${href}#step-${s.id}`} scroll={false}>Close this step</Link></p>
        </>
      ) : more && <p><Link className="s-link" href={`${href}${href.includes("?") ? "&" : "?"}step=${s.id}#step-${s.id}`} scroll={false} aria-label={`Open ${stepName(s)}`}>{s.kind === "ai" ? "See what it was given and answered" : "See the details"}</Link></p>}
    </div>
  );
}

const withheld = (t: StepTexts) => (t.detail as { withheld?: unknown } | null)?.withheld != null;

const Changes = ({ items }: { items: string[] }) => <ul style={{ margin: 0, paddingLeft: "var(--sp-5)", listStyle: "disc", overflowWrap: "anywhere" }}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>;

function Text({ label, value, title }: { label: string; value: string | null; title?: boolean }) {
  if (!value) return <p style={{ color: "var(--ink-3)" }}>{label}: nothing was kept.</p>;
  return (
    <div>
      {title && <span className="sub" style={{ color: "var(--ink-3)", fontSize: "var(--fs-meta)" }}>{label}</span>}
      {/* Focusable, so a long text can be scrolled from the keyboard. */}
      <pre tabIndex={0} role="region" aria-label={label} style={{ margin: "var(--sp-1) 0 0", padding: "var(--sp-3)", maxHeight: 420, overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "var(--surface-raised)", border: "1px solid var(--border)", borderRadius: "var(--r-control)", fontFamily: "var(--font)", fontSize: "var(--fs-nav)", lineHeight: "var(--lh-nav)" }}>{value}</pre>
    </div>
  );
}

/** An answer in JSON laid out to be read; anything else as it came. */
function pretty(s: string | null): string | null {
  if (!s) return s;
  try { return JSON.stringify(JSON.parse(s.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()), null, 2); } catch { return s; }
}
