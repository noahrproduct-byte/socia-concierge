import { useEffect, useRef, useState, type RefObject } from "react";
import type { Edl, RegenerateDirective, StudioBuild } from "@/lib/studioClips/types";
import { asksOf, type AskEntry } from "@/lib/studioClips/askHistory";

// One request to SOCIA on a video, from the words to the changed video on screen (the editor's "Tell SOCIA what to
// change"). It lives with the editor, not the panel, so closing the panel never loses a request or its answer:
// the person's own unsaved changes are saved, SOCIA makes the change, the new video is saved, and only then is it called
// done. Each request is kept in the video's history with what came of it (lib/studioClips/askHistory.ts).

export type InstructReply = { edl: Edl; reply: string; done: string[]; skipped: string[]; regenerate: RegenerateDirective | null; regenerateAsk?: string; changed: boolean; sec?: number };
/** What SOCIA is doing right now, for the cover over the video. */
export type Asking = { said: string; stage: "change" | "cut" | "save" | "back" };
export const ASKING_LINE: Record<Asking["stage"], string> = {
  change: "Making your change",
  cut: "Cutting the video again. This can take a few minutes",
  save: "Saving the new version",
  back: "Putting the earlier version back",
};

/** What came of it: failed = not answered, so it can be sent again. */
export type Answer = "done" | "partly" | "nothing" | "failed";

const UNREACHED = "SOCIA couldn't be reached, so the video is unchanged. Check your connection and try again.";
const newId = () => `ask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const post = async <T,>(url: string, body: unknown): Promise<{ ok: boolean; reached: boolean; data: (T & { error?: string }) | null }> => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: Boolean(res?.ok), reached: Boolean(res), data: res ? ((await res.json().catch(() => null)) as (T & { error?: string }) | null) : null };
};

export function useAskSocia(o: {
  buildId: string;
  edlRef: RefObject<Edl | null>;
  dirtyRef: RefObject<boolean>;
  /** false for the person's own edit, which SOCIA never cuts again */
  canRemake: boolean;
  /** put a cut on screen as one step that can be undone */
  commit: (next: Edl) => void;
  save: (next?: Edl, opts?: { own?: boolean; ask?: AskEntry }) => Promise<Edl | null>;
  /** cut the video again; the error when it couldn't be */
  remake: (directive: RegenerateDirective, ask: string | undefined, entry: AskEntry) => Promise<{ error: string | null }>;
  /** the stored video, its history included */
  onBuild: (b: StudioBuild, cut: boolean) => void;
  /** a request that changed nothing, when its history couldn't be stored: shown for this visit */
  onUnstored: (entry: AskEntry) => void;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** where the finished change shows, for the editor to play from there */
  const [shown, setShown] = useState<{ sec: number; n: number } | null>(null);
  const on = useRef(false);
  const live = useRef(o);
  useEffect(() => { live.current = o; });

  const run = async (said: string, stage: Asking["stage"], work: () => Promise<Answer | { error: string }>): Promise<Answer> => {
    if (on.current) return "failed";
    on.current = true;
    setError(null); setAsking({ said, stage });
    try {
      // The person's own changes are saved first: a new cut starts from the stored video, and "Go back" returns to it.
      if (live.current.dirtyRef.current && !(await live.current.save())) { setError("Your own changes couldn't be saved first, so nothing else was changed. Save them, then ask again."); return "failed"; }
      const came = await work();
      if (typeof came === "string") return came;
      setError(came.error);
      return "failed";
    } catch {
      setError("Something went wrong, so this wasn't finished. Check the video, then ask again.");
      return "failed";
    } finally {
      on.current = false;
      setAsking(null);
    }
  };

  const send = (words: string, chip = false): Promise<Answer> => {
    const said = words.trim();
    if (!said) return Promise.resolve("failed" as const);
    return run(said, "change", async () => {
      const { buildId, edlRef, canRemake, commit, save, remake, onBuild, onUnstored } = live.current;
      const url = `/api/studio/builds/${buildId}`;
      const sent = edlRef.current;
      const r = await post<InstructReply>(`${url}/instruct`, { instruction: said, edl: sent, ...(canRemake ? {} : { noRemake: "manual" }), ...(chip ? { chip: true } : {}) });
      if (!r.reached) return { error: UNREACHED };
      const j = r.data;
      if (!r.ok || !j?.edl) return { error: j?.error ?? "Couldn't make that change. Try saying it another way." };
      const entry = { id: newId(), at: new Date().toISOString(), said };
      const nothing = async (left: string[]) => {
        const e: AskEntry = { ...entry, state: "nothing", done: [], left };
        const kept = await post<StudioBuild>(`${url}/asks`, { entry: e });
        if (kept.ok && kept.data) onBuild(kept.data, false); else onUnstored(e);
        return "nothing" as const;
      };
      const state = j.skipped.length ? "partly" as const : "done" as const;
      if (j.regenerate) {
        setAsking({ said, stage: "cut" });
        const made = await remake(j.regenerate, j.regenerateAsk, { ...entry, state, done: ["cut the video again with your request. Play it to check"], left: j.skipped });
        return made.error ? nothing([made.error]) : state;
      }
      if (!j.changed) return nothing(j.skipped);
      setAsking({ said, stage: "save" });
      commit(j.edl);
      const saved = await save(edlRef.current ?? j.edl, { own: false, ask: { ...entry, state, done: j.done, left: j.skipped, ...(j.sec != null ? { sec: j.sec } : {}) } });
      // The change is on screen but not stored: the editor's own message says so, with Save again.
      if (!saved) return state;
      // As the history has it: what didn't stay on the saved video is not done (askHistory.ts settleAsk).
      const kept = asksOf(saved).find((a) => a.id === entry.id)?.state ?? state;
      if (j.sec != null && kept !== "nothing") setShown((c) => ({ sec: j.sec!, n: (c?.n ?? 0) + 1 }));
      return kept === "back" ? state : kept;
    });
  };

  /** The video as it was just before a request. */
  const goBack = (entry: AskEntry): Promise<Answer> => run(entry.said, "back", async () => {
    const { buildId, onBuild } = live.current;
    const r = await post<StudioBuild>(`/api/studio/builds/${buildId}/asks`, { before: entry.id, id: newId() });
    if (!r.reached) return { error: UNREACHED };
    if (!r.ok || !r.data?.edl) return { error: r.data?.error ?? "Couldn't go back, so the video is unchanged. Try again." };
    onBuild(r.data, true);
    return "done";
  });

  return { asking, askingRef: on, error, shown, send, goBack };
}
