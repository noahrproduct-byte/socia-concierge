import { useEffect, useRef, useState, type RefObject } from "react";
import type { Edl, RegenerateDirective, StudioBuild } from "@/lib/studioClips/types";
import { asksOf, isMade, type AskEntry } from "@/lib/studioClips/askHistory";

// One request to SOCIA on a video, from the words to the changed video on screen (the editor's "Tell SOCIA what to
// change"). It lives with the editor, not the panel, so closing the panel never loses a request or its answer:
// the person's own unsaved changes are saved, SOCIA makes the change, the new video is saved, and only then is it called
// done. Each request is kept in the video's history with what came of it (lib/studioClips/askHistory.ts).

export type InstructReply = { edl: Edl; reply: string; done: string[]; skipped: string[]; regenerate: RegenerateDirective | null; regenerateAsk?: string; rest?: true; changed: boolean; sec?: number };
/** What SOCIA is doing right now, for the cover over the video. */
export type Asking = { said: string; stage: "change" | "cut" | "save" | "back" };
export const ASKING_LINE: Record<Asking["stage"], string> = {
  change: "Making your change",
  cut: "Cutting the video again. This can take a few minutes",
  save: "Saving the new version",
  back: "Putting the earlier version back",
};

/** The result in a line, for the person who can't see the panel. */
export type Result = { state: AskEntry["state"]; line: string };

/** What came of it: failed = not answered, so it can be sent again. */
export type Answer = "done" | "partly" | "nothing" | "failed";

const UNREACHED = "SOCIA couldn't be reached, so the video is unchanged. Check your connection and try again.";
const CUT_DONE = "cut the video again with your request. Play it to check";
const REST_LEFT = "the rest of your request isn't on the new cut yet. Ask for it again";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stored = async (buildId: string): Promise<StudioBuild | null> => {
  const res = await fetch(`/api/studio/builds/${buildId}/asks`).catch(() => null);
  const b = res?.ok ? ((await res.json().catch(() => null)) as StudioBuild | null) : null;
  return b?.edl ? b : null;
};
/** A new cut is made at the server whether or not this browser still hears from it: the stored video once it is there (or has failed), null when it can't be reached for longer than a cut takes. */
export async function waitForCut(buildId: string, gone: () => boolean): Promise<StudioBuild | null> {
  for (const until = Date.now() + 6 * 60 * 1000; Date.now() < until && !gone(); ) {
    await wait(5000);
    const b = await stored(buildId);
    if (b && !b.remaking) return b;
  }
  return null;
}
export const newId = () => `ask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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
  remake: (directive: RegenerateDirective, ask: string | undefined, entry: AskEntry) => Promise<{ error: string | null; /** the person left before it came */ left?: boolean }>;
  /** the stored video, its history included */
  onBuild: (b: StudioBuild, cut: boolean) => void;
  /** a request that changed nothing, when its history couldn't be stored: shown for this visit */
  onUnstored: (entry: AskEntry) => void;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** where the finished change shows, for the editor to play from there */
  const [shown, setShown] = useState<{ sec: number; n: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  const on = useRef(false);
  const live = useRef(o);
  useEffect(() => { live.current = o; });

  const run = async (said: string, stage: Asking["stage"], work: () => Promise<Answer | { error: string }>, opts: { saveFirst?: boolean } = {}): Promise<Answer> => {
    if (on.current) return "failed";
    on.current = true;
    setError(null); setResult(null); setAsking({ said, stage });
    try {
      // The person's own changes are saved first: a new cut starts from the stored video, and "Go back" returns to it.
      if (opts.saveFirst !== false && live.current.dirtyRef.current && !(await live.current.save())) { setError("Your own changes couldn't be saved first, so nothing else was changed. Save them, then ask again."); return "failed"; }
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
        setResult({ state: "nothing", line: left[0] ?? "" });
        return "nothing" as const;
      };
      const store = async (x: InstructReply, e: AskEntry): Promise<Answer> => {
        setAsking({ said, stage: "save" });
        if (x.changed) commit(x.edl);
        const saved = await save(edlRef.current ?? x.edl, { own: false, ask: { ...e, ...(x.sec != null ? { sec: x.sec } : {}) } });
        // The change is on screen but not stored: the editor's own message says so, with Save again.
        if (!saved) return isMade(e) ? (e.state as "done" | "partly") : "partly";
        // As the history has it: what didn't stay on the saved video is not done (askHistory.ts settleAsk).
        const kept = asksOf(saved).find((a) => a.id === e.id) ?? e;
        setResult({ state: kept.state, line: kept.left[0] ?? kept.done.find((d) => d !== CUT_DONE) ?? kept.done[0] ?? "" });
        if (x.sec != null && isMade(kept)) setShown((c) => ({ sec: x.sec!, n: (c?.n ?? 0) + 1 }));
        return kept.state === "back" ? "done" : kept.state;
      };
      const state = j.skipped.length ? "partly" as const : "done" as const;
      if (j.regenerate) {
        setAsking({ said, stage: "cut" });
        // Stored with the new cut as what is true of it then: what is left is said to be left until it is done below.
        const made = await remake(j.regenerate, j.regenerateAsk, { ...entry, state: j.rest ? "partly" : state, done: [CUT_DONE], left: j.rest ? [REST_LEFT] : j.skipped });
        // Nobody knows yet how it ended: the new cut brings its own entry when it lands.
        if (made.left) return "done";
        if (made.error) return nothing([made.error]);
        if (!j.rest) { setResult({ state, line: j.skipped[0] ?? CUT_DONE }); return state; }
        setAsking({ said, stage: "change" });
        const more = await post<InstructReply>(`${url}/instruct`, { instruction: said, edl: edlRef.current, noRemake: "remade" });
        const k = more.ok ? more.data : null;
        if (!k?.edl) { setResult({ state: "partly", line: REST_LEFT }); return "partly"; }
        // What was left out the first time still is, unless the second says more about it.
        const now = k.skipped.filter((x) => !x.startsWith("already that way")), left = now.length ? now : j.skipped;
        return store(k, { ...entry, state: left.length ? "partly" : "done", done: [CUT_DONE, ...k.done], left });
      }
      if (!j.changed) return nothing(j.skipped);
      return store(j, { ...entry, state, done: j.done, left: j.skipped });
    });
  };

  /** The video as it was just before a request. */
  const goBack = (entry: AskEntry): Promise<Answer> => run(entry.said, "back", async () => {
    const { buildId, onBuild } = live.current;
    const id = newId(), ask = () => post<StudioBuild>(`/api/studio/builds/${buildId}/asks`, { before: entry.id, id });
    let r = await ask();
    // The reply was lost: asked once more with the same id, which answers the same if it had already gone back.
    if (!r.reached) { await wait(2000); r = await ask(); }
    if (!r.reached) return { error: "SOCIA couldn't be reached. Check your connection, then reload to see which version is there." };
    if (!r.ok || !r.data?.edl) return { error: r.data?.error ?? "Couldn't go back, so the video is unchanged. Try again." };
    onBuild(r.data, true);
    setResult({ state: "back", line: "" });
    return "done";
  });

  /** The editor was opened while a new cut of this video was being made: the same cover, until it is there. */
  const resume = (said: string): Promise<Answer> => run(said, "cut", async () => {
    const { buildId, onBuild } = live.current;
    const b = await waitForCut(buildId, () => gone.current);
    if (gone.current) return "done";
    if (!b) return { error: "SOCIA couldn't be reached. Check your connection, then reload to see the new version." };
    onBuild(b, true);
    return "done";
  }, { saveFirst: false });

  return { asking, askingRef: on, error, shown, result, send, goBack, resume };
}
