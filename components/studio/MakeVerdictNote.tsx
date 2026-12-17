import { AlertTriangle } from "lucide-react";
import { blocking, type MakeVerdict } from "@/lib/studioClips/makeReview";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** What SOCIA found when it watched the video it made (lib/studioClips/makeReview.ts). Nothing when it found nothing. */
export default function MakeVerdictNote({ verdict }: { verdict: MakeVerdict }) {
  const other = !verdict.stored && <p className="qe-err" role="status"><AlertTriangle size={14} aria-hidden /><span>The editor has a different version of this video. Download the file to keep exactly what you see here.</span></p>;
  if (verdict.state === "not_checked") return (
    <><p className="qe-err" role="status"><AlertTriangle size={14} aria-hidden /><span>SOCIA couldn&apos;t check this video after making it. Watch it before you post it.</span></p>{other}</>
  );
  const wrong = blocking(verdict.issues), better = verdict.issues.filter((i) => i.severity === "minor");
  const list = (issues: typeof wrong) => <ul>{issues.map((i, n) => <li key={n}>{i.at != null ? <><b>{clock(i.at)}</b> </> : null}{i.what}</li>)}</ul>;
  return (
    <>
      {wrong.length > 0 && (
        <div className="qe-err" role="alert"><AlertTriangle size={14} aria-hidden /><div><p>{verdict.watched ? "SOCIA watched the finished video and " : "SOCIA couldn't watch the whole video, but "}{wrong.length === 1 ? "this is still wrong" : `these ${wrong.length} things are still wrong`}:</p>{list(wrong)}</div></div>
      )}
      {other}
      {better.length > 0 && <details className="qe-notes"><summary>What could be better</summary>{list(better)}</details>}
    </>
  );
}
