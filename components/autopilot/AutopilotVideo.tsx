"use client";

// The finished video on an Autopilot "Ready for you" card. Autopilot makes the cut on the server; the video file is
// rendered here, in the person's browser, through the same renderBuild the editor's Make and schedule uses
// (components/studio/renderBuild.ts), uploaded to the path the editor's export route signs, and kept with the video,
// so the next visit plays the kept file. A video Autopilot made was paid for when it was made: making its file
// counts nothing (app/api/studio/builds/[id]/export). The file is kept on the video itself (keep_file), never as a
// Calendar post: nothing lands in the Calendar, nothing is scheduled or published.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/system";
import { createClient } from "@/lib/supabase/client";
import { uploadMedia } from "@/lib/supabase/uploadMedia";
import { renderErrorCopy } from "@/lib/studioClips/renderErrors";
import type { BuildPlayerData } from "@/lib/studioClips/types";
import type { MadeVideo } from "@/lib/autopilot/video";
import { leftOutNotes, renderBlocker, renderBuild } from "@/components/studio/renderBuild";

type Phase =
  | { at: "idle" }
  | { at: "waiting" }
  | { at: "loading" }
  | { at: "rendering"; progress: number }
  | { at: "checking" }
  | { at: "keeping"; progress: number }
  | { at: "done"; url: string; kept: boolean; note: string | null; notes: string[] }
  | { at: "blocked"; message: string }
  | { at: "error"; message: string };

/** One render at a time on the page, in the order the cards ask: rendering is heavy for the browser. */
let line: Promise<unknown> = Promise.resolve();
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const next = line.then(job, job);
  line = next.catch(() => null);
  return next;
}

const fileName = (title: string) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "socia-video"}.mp4`;
/** Supabase public links download as a file with ?download= (a cross-origin link ignores the download attribute). */
const downloadHref = (url: string, title: string) => `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(fileName(title))}`;

export default function AutopilotVideo({ oppId, buildId, projectHref, title, file, canDraft, onKept }: {
  oppId: string; buildId: string; projectHref: string | null; title: string;
  /** The kept file, when one was made (GET /api/autopilot `videos`). */
  file: MadeVideo | null;
  /** The viewer may keep the file as a draft (owner, admin or editor); others watch a file made for them only. */
  canDraft: boolean;
  onKept: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  const abort = useRef<AbortController | null>(null);
  const blobUrl = useRef<string | null>(null);

  // Leaving the page stops whatever this card was making ("Make the file again" included) before the link is let go.
  useEffect(() => () => { abort.current?.abort(); if (blobUrl.current) URL.revokeObjectURL(blobUrl.current); }, []);
  /** The kept file couldn't be loaded (MEDIA_ERR_SRC_NOT_SUPPORTED: a 404 once it was deleted with its Calendar draft, say), never a passing network drop: made again, or said plainly. */
  const [goneUrl, setGoneUrl] = useState<string | null>(null);
  // Tied to the link that failed: a file kept again comes with a new link and plays.
  const gone = Boolean(file && goneUrl === file.url);

  const make = () => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase({ at: "waiting" });
    void inLine(async () => {
      if (ctrl.signal.aborted) return;
      let path: string | null = null;
      let made: { url: string; notes: string[] } | null = null;
      try {
        setPhase({ at: "loading" });
        const res = await fetch(`/api/studio/builds/${buildId}`, { signal: ctrl.signal }).catch(() => null);
        const data = res?.ok ? ((await res.json().catch(() => null)) as BuildPlayerData | null) : null;
        if (!data?.build?.edl) throw new Error("SOCIA couldn't load this video's cut. Check your connection and try again.");
        const blocked = await renderBlocker(data.build.edl.width, data.build.edl.height);
        if (blocked) { setPhase({ at: "blocked", message: blocked }); return; }
        setPhase({ at: "rendering", progress: 0 });
        const out = await renderBuild(data, { signal: ctrl.signal, onProgress: (f) => setPhase(f >= 1 ? { at: "checking" } : { at: "rendering", progress: f }) });
        if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
        const url = URL.createObjectURL(out.blob);
        blobUrl.current = url;
        const notes = leftOutNotes(out);
        made = { url, notes };
        if (!canDraft) { setPhase({ at: "done", url, kept: false, note: "Made in this browser for you to watch. It's kept for everyone when someone who can edit this brand opens this page.", notes }); return; }
        // Kept with the video (keep_file), so the next visit plays this file. Never a Calendar post.
        setPhase({ at: "keeping", progress: 0 });
        const ex = await fetch(`/api/studio/builds/${buildId}/export`, { method: "POST", signal: ctrl.signal }).catch(() => null);
        const ej = ex ? ((await ex.json().catch(() => null)) as { path?: string; error?: string } | null) : null;
        if (!ex?.ok || !ej?.path) { setPhase({ at: "done", url, kept: false, note: `It couldn't be kept (${(ej?.error ?? "SOCIA couldn't be reached").replace(/\.$/, "")}), so it's made again the next time you open this page. Download it to keep this copy.`, notes }); return; }
        path = ej.path;
        await uploadMedia(supabase, "scheduled-media", path, new File([out.blob], "video.mp4", { type: "video/mp4" }), (sent, total) => setPhase({ at: "keeping", progress: total ? sent / total : 0 }), ctrl.signal);
        const d = await fetch(`/api/autopilot/opportunities/${oppId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "keep_file", path }), signal: ctrl.signal });
        const dj = (await d.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!d.ok || !dj?.ok) throw new Error(dj?.error ?? "The file couldn't be kept.");
        path = null;
        setPhase({ at: "done", url, kept: true, note: "Kept here with this idea. Nothing is scheduled or posted.", notes });
        onKept();
      } catch (e) {
        if (path) void fetch(`/api/studio/builds/${buildId}/export`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ path }) }).catch(() => null);
        if ((e as Error)?.name === "AbortError") return;
        // Made but not kept: the video is still here to watch and download.
        if (made) { setPhase({ at: "done", url: made.url, kept: false, note: `It couldn't be kept (${((e as Error)?.message || "the upload failed").replace(/^Upload failed: /, "").replace(/\.$/, "")}), so it's made again the next time you open this page. Download it to keep this copy.`, notes: made.notes }); return; }
        setPhase({ at: "error", message: `${renderErrorCopy(e)} Nothing more was charged: the credits paid for the cut, which is saved.` });
      }
    });
  };

  // No kept file yet: made as soon as the card is on screen, in this browser; stopped when the card goes (a remount,
  // as React's development mode does, starts it again rather than leaving it waiting).
  // Keyed on what decides it (no file, a file, a file that failed), never on the file object, which every refresh of
  // the page makes anew: a render in progress is never restarted by a refresh.
  const need = !file ? "none" : gone ? `gone:${file.url}` : "ok";
  useEffect(() => {
    if (need === "ok") return;
    if (need !== "none" && !canDraft) return;
    make();
    // Stopped because the file arrived from elsewhere (another tab or person kept it first): the card shows that file
    // instead of a frozen progress line. A finished render ("done") stays as it is.
    return () => { abort.current?.abort(); setPhase((p) => (p.at === "done" ? p : { at: "idle" })); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [need]);

  const editor = projectHref ? <Link className="s-btn s-btn--ghost s-btn--sm" href={projectHref}>Open in the editor</Link> : null;

  if (phase.at === "done") {
    return (
      <div className="ap-video">
        <video className="ap-video-player" src={phase.url} controls playsInline preload="metadata" aria-label={`${title}, the finished video`} />
        <div className="ap-row">
          <a className="s-btn s-btn--primary s-btn--sm" href={phase.url} download={fileName(title)}>Download the video</a>
          {editor}
        </div>
        {phase.note && <p className="ap-meta">{phase.note}</p>}
        {phase.notes.map((n) => <p key={n} className="ap-meta">{n}</p>)}
      </div>
    );
  }
  if (file && gone && !canDraft && phase.at === "idle") {
    return <div className="ap-video ap-video--empty"><p className="ap-meta">This video&apos;s file isn&apos;t there anymore. It&apos;s made again when someone who can edit this brand opens this page.</p>{editor && <div className="ap-row">{editor}</div>}</div>;
  }
  if (file && !gone && phase.at === "idle") {
    return (
      <div className="ap-video">
        <video className="ap-video-player" src={file.url} controls playsInline preload="metadata" aria-label={`${title}, the finished video`} onError={(e) => { if (e.currentTarget.error?.code === 4) setGoneUrl(file.url); }} />
        <div className="ap-row">
          <a className="s-btn s-btn--primary s-btn--sm" href={downloadHref(file.url, title)}>Download the video</a>
          {editor}
          {file.older && canDraft && <Button size="sm" variant="ghost" onClick={make}>Make the file again</Button>}
        </div>
        {file.older && <p className="ap-meta">The cut was saved again in the editor after this file was made, so the file may not match it.{canDraft ? " Making it again uses the cut as it is now and costs nothing." : ""}</p>}
      </div>
    );
  }
  const working = phase.at === "waiting" || phase.at === "loading" || phase.at === "rendering" || phase.at === "checking" || phase.at === "keeping";
  return (
    <div className="ap-video ap-video--empty">
      {working && (
        <div role="status" className="ap-video-status">
          <p className="ap-line">
            {phase.at === "waiting" ? "Waiting for the video above to finish, then making this one in your browser."
              : phase.at === "loading" ? "Getting the cut ready to make the video."
              : phase.at === "rendering" ? `Making your video in this browser: ${Math.round(phase.progress * 100)}%.`
              : phase.at === "checking" ? "Checking the finished video's picture and sound."
              : `Keeping it as a draft: ${Math.round(phase.progress * 100)}%.`}
          </p>
          {(phase.at === "rendering" || phase.at === "keeping") && <progress className="ap-video-progress" value={phase.progress} max={1} aria-hidden="true" />}
          <p className="ap-meta">Keep this page open until it&apos;s done. It costs nothing more.</p>
        </div>
      )}
      {phase.at === "blocked" && <p className="ap-err">{phase.message}</p>}
      {phase.at === "error" && <p className="ap-err">{phase.message}</p>}
      <div className="ap-row">
        {(phase.at === "error" || phase.at === "idle") && <Button size="sm" variant="primary" onClick={make}>Make the video</Button>}
        {editor}
      </div>
    </div>
  );
}

