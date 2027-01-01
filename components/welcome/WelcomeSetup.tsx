"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Check, Volume2 } from "lucide-react";
import { Sphere, type SphereState } from "@/components/manager/Sphere";
import { loadSetupSound, type SetupSound } from "./setupSound";

// The welcome after a first checkout (Noah's brief, 2027-01-01, docs/plans/welcome-setup-2027-01-01.md):
// "SOCIA: Personalising Your Intelligence". Black, white type, the manager's sphere.
//
//   "Welcome to SOCIA." and "Your social media operation is coming online."
//   the sphere, "Getting to know your business", and SOCIA's setup step by step
//   "SOCIA is getting ready for <name>."
//   "Your SOCIA is ready." and Enter SOCIA, which opens onto the app
//
// Every step's state is what SOCIA has actually saved (GET /api/welcome/setup), never a timer: a step is done when its
// result exists, and the sphere is lit by the share that is. Nothing waits on slow work: after CAP_MS the screen
// says what is still running and lets the person in. Skip is there from the first frame, and Escape.

export type SetupStepId = "presence" | "brand" | "content" | "trends" | "preferences" | "manager" | "workspace";
export type SetupStep = {
  id: SetupStepId;
  state: "done" | "running" | "waiting" | "none";
  detail: string | null;
  progress: { done: number; total: number } | null;
};
export type SetupData = { name: string | null; steps: SetupStep[]; ready: boolean };
/** Reads the setup; `start` also starts what's missing (every read of a real welcome, never a replay: some work can only start once an earlier step is done, and the server starts nothing twice). */
export type SetupLoad = (start: boolean) => Promise<SetupData | null>;

const LABEL: Record<SetupStepId, string> = {
  presence: "Connecting your social presence",
  brand: "Understanding your brand identity",
  content: "Analysing your existing content",
  trends: "Researching your industry and trends",
  preferences: "Learning your content preferences",
  manager: "Personalising your AI Manager",
  workspace: "Preparing your content workspace",
};

/** The same work, named short, for the line that says what is still running at the end. */
const SHORT: Record<SetupStepId, string> = {
  presence: "syncing your accounts",
  brand: "your brand read",
  content: "reading your posts",
  trends: "your niche research",
  preferences: "your content preferences",
  manager: "your Manager's first note",
  workspace: "your first weekly plan",
};

/** Milliseconds. The welcome's two lines, before the steps. */
const HELLO_MS = 3600;
/** The steps stay at least this long, so they can be read. */
const STEPS_MIN_MS = 2800;
/** Longest anyone waits for slow work before Enter SOCIA shows. */
const CAP_MS = 14_000;
const NAME_MS = 3200;
const POLL_MS = 2500;
/** Polling stops after this, with the screen still honest about what it last read. */
const POLL_FOR_MS = 180_000;

type Phase = "hello" | "steps" | "name" | "ready";

const isStep = (v: unknown): v is SetupStep => {
  const o = v as SetupStep | null;
  return !!o && typeof o.id === "string" && o.id in LABEL && ["done", "running", "waiting", "none"].includes(o.state);
};

/** The real welcome's read: the signed-in person's current brand. */
export const fetchSetup: SetupLoad = async (start) => {
  try {
    const res = await fetch("/api/welcome/setup", { method: start ? "POST" : "GET", cache: "no-store" });
    if (!res.ok) return null;
    const d = ((await res.json()) as { data?: Partial<SetupData> }).data;
    if (!d || !Array.isArray(d.steps)) return null;
    const steps = d.steps.filter(isStep);
    return { name: typeof d.name === "string" && d.name.trim() ? d.name.trim() : null, steps, ready: d.ready === true };
  } catch {
    return null;
  }
};

const still0 = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function stateText(s: SetupStep): string {
  if (s.state === "done") return "Done";
  // The only count the setup gives is the niche scan's: Reels studied of those it picked.
  if (s.state === "running") return s.progress && s.progress.total > 0 ? `${Math.min(s.progress.done, s.progress.total)} of ${s.progress.total} Reels studied` : "Working";
  if (s.state === "waiting") return "Waiting";
  return s.detail ?? "Not available yet";
}

export default function WelcomeSetup({
  onOpening,
  onDone,
  load = fetchSetup,
  replay = false,
}: {
  onOpening: () => void;
  onDone: () => void;
  load?: SetupLoad;
  replay?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const enter = useRef<HTMLButtonElement>(null);
  const api = useRef<{ leave: () => void; enter: () => void; unmute: () => void } | null>(null);
  const [still] = useState(still0);
  const [phase, setPhase] = useState<Phase>("hello");
  const [data, setData] = useState<SetupData | null>(null);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [on, setOn] = useState(false);

  // What the timers read: the latest setup, without re-running them.
  const live = useRef<{ data: SetupData | null; failed: boolean }>({ data: null, failed: false });
  live.current = { data, failed };
  const soundRef = useRef<SetupSound | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    html.dataset.welcome = "playing";
    el.focus({ preventScroll: true });
    setOn(true);

    const t0 = performance.now();
    const abort = new AbortController();
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };
    let sound: SetupSound | null = null;
    let gone = false;
    // Set the moment Skip, Escape or Enter SOCIA is pressed: nothing may start after it.
    let left = false;
    let opened = false;
    let polling = true;

    const opening = () => {
      if (opened) return;
      opened = true;
      // The page under the welcome is drawn again from here, and the welcome is saved as seen.
      delete html.dataset.welcome;
      onOpening();
    };
    const finish = () => {
      if (gone) return;
      gone = true;
      opening();
      onDone();
    };
    const leave = () => {
      if (gone || left) return;
      left = true;
      polling = false;
      opening();
      sound?.end(0.4);
      gsap.to(el, { autoAlpha: 0, duration: 0.45, ease: "power2.out", onComplete: finish });
      // Frames can stop (a hidden tab): the app is never left covered.
      later(finish, 900);
    };
    const enterApp = () => {
      if (gone || left) return;
      if (still) return leave();
      left = true;
      polling = false;
      opening();
      sound?.end(1.2);
      // A circle opens from the sphere onto the app.
      const hole = { r: 0 };
      const cut = () => {
        const [w, h] = [window.innerWidth, window.innerHeight];
        const r = hole.r * (Math.hypot(w, h) / 2 + 2);
        el.style.clipPath = r ? `path(evenodd, "M0 0H${w}V${h}H0Z M${w / 2 - r} ${h / 2}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z")` : "none";
      };
      gsap.to(el.querySelectorAll(".ws-end, .ws-controls"), { opacity: 0, duration: 0.3 });
      gsap.to(hole, { r: 1, duration: 1.5, ease: "expo.inOut", onUpdate: cut, onComplete: finish });
      later(finish, 2400);
    };
    const play = async () => {
      if (!sound || gone || left) return;
      const ok = await sound.play((performance.now() - t0) / 1000);
      if (!gone && !left) setMuted(!ok);
    };
    api.current = { leave, enter: enterApp, unmute: () => void play() };

    // ---- the real setup, read now and again until nothing is running
    const poll = async (start: boolean) => {
      if (!polling || gone || left) return;
      const d = await load(start);
      if (gone || left) return;
      if (d) {
        setData(d);
        setFailed(false);
      } else if (!live.current.data) {
        setFailed(true);
      }
      if (polling && (!d || !d.ready) && performance.now() - t0 < POLL_FOR_MS) later(() => void poll(!replay), POLL_MS);
    };
    void poll(!replay);

    // ---- the phases: the hello, then the steps until the setup is settled (or the cap), the name, the end
    const settled = () => live.current.failed || live.current.data?.ready === true;
    later(() => {
      if (gone || left) return;
      setPhase("steps");
      const from = performance.now();
      const check = () => {
        if (gone || left) return;
        const waited = performance.now() - from;
        if ((settled() && waited >= STEPS_MIN_MS) || waited >= CAP_MS) {
          // The end: the app is drawn under the welcome from here, and the welcome is saved as seen.
          const end = () => {
            if (gone || left) return;
            opening();
            setPhase("ready");
          };
          if (!live.current.data) return end();
          setPhase("name");
          later(end, NAME_MS);
          return;
        }
        later(check, 250);
      };
      check();
    }, HELLO_MS);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return leave();
      // The welcome is the whole screen: Tab stays on its own buttons.
      if (e.key === "Tab") {
        const b = Array.from(el.querySelectorAll<HTMLButtonElement>("button:not([disabled])")).filter((x) => x.offsetParent !== null);
        const at = b.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        b[(at + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus();
      }
    };
    const onHide = () => {
      if (gone || left || !sound) return;
      if (document.hidden) sound.pause();
      else void play();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);

    if (!still) {
      void loadSetupSound(abort.signal).then((s) => {
        if (gone || left || abort.signal.aborted) return void s?.end(0);
        sound = s;
        soundRef.current = s;
        if (!document.hidden) void play();
      });
    }
    // Lets the lab page read where it is (app/dev/welcome-lab).
    if (process.env.NODE_ENV === "development") (window as unknown as { __welcome?: unknown }).__welcome = { t0 };

    return () => {
      const finished = gone;
      gone = true;
      polling = false;
      abort.abort();
      timers.forEach((id) => clearTimeout(id));
      sound?.end(finished ? 1.2 : 0.3);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
      html.style.overflow = overflow;
      delete html.dataset.welcome;
    };
    // The welcome runs once per mount; `load` and `replay` are read when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onOpening, onDone, still]);

  // The ready chord when the end shows, or later if the setup finishes after it. Once.
  const ready = data?.ready === true;
  useEffect(() => {
    if (phase !== "ready") return;
    if (ready) soundRef.current?.ready();
  }, [phase, ready]);
  useEffect(() => {
    if (phase !== "ready") return;
    // Focus moves to the way in.
    enter.current?.focus({ preventScroll: true });
  }, [phase]);

  const leave = useCallback(() => (api.current ? api.current.leave() : onDone()), [onDone]);

  const steps = data?.steps ?? [];
  const doneCount = steps.filter((s) => s.state === "done").length;
  const lift = steps.length ? doneCount / steps.length : 0;
  const busy = steps.some((s) => s.state === "running");
  const sphere: SphereState = phase === "ready" && ready ? "ready" : busy ? "reading" : "idle";
  const pending = steps.filter((s) => s.state === "running" || s.state === "waiting").map((s) => SHORT[s.id]);
  const name = data?.name ?? null;

  let endTitle = "Your SOCIA is ready.";
  let endLine = "Your AI social media manager is waiting.";
  if (!data) {
    endTitle = "Welcome to SOCIA.";
    endLine = "SOCIA couldn't check your setup just now. Your account is ready to use.";
  } else if (ready && steps.some((x) => x.id === "presence" && x.state === "none")) {
    endLine = "Connect an Instagram, Facebook, YouTube or TikTok account so SOCIA can read your posts.";
  } else if (!ready) {
    endTitle = "Your SOCIA is nearly ready.";
    const joined = pending.length > 1 ? `${pending.slice(0, -1).join(", ")} and ${pending[pending.length - 1]}` : pending[0];
    endLine = joined ? `Still working on ${joined}. It carries on while you look around.` : "It carries on while you look around.";
  }

  return (
    <div
      ref={root}
      className={`ws${still ? " is-still" : ""}${on ? " is-on" : ""}${phase === "ready" && ready ? " is-ready" : ""}`}
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label="Welcome to SOCIA"
      // A browser that held the sound back lets it start on any tap.
      onPointerDown={(e) => {
        const hit = e.target as HTMLElement;
        if (!muted || hit.closest(".ws-skip, .ws-enter")) return;
        // Pressing Sound on starts the sound and the button goes with it: focus moves to Skip first.
        if (hit.closest(".ws-sound")) {
          e.preventDefault();
          skip.current?.focus();
        }
        api.current?.unmute();
      }}
    >
      <div className="ws-hello" aria-hidden={phase !== "hello"}>
        <p className="ws-mark">SOCIA</p>
        <h1 className="ws-title">Welcome to SOCIA.</h1>
        <p className="ws-sub">Your social media operation is coming online.</p>
      </div>

      <div className="ws-stage" aria-hidden={phase === "hello"}>
        <div className="ws-sphere">
          <Sphere state={sphere} size={360} lift={phase === "ready" && ready ? 1 : lift} />
        </div>

        <div className="ws-steps" aria-hidden={phase !== "steps"}>
          <h2 className="ws-head">Getting to know your business</h2>
          {!data ? (
            <p className="ws-note">{failed ? "SOCIA couldn't check your setup just now." : "Reading your setup"}</p>
          ) : (
            <>
              <ol className="ws-list">
                {steps.map((s, i) => (
                  <li key={s.id} className={`ws-row is-${s.state}`} style={{ ["--i" as string]: i }}>
                    <span className="ws-label">{LABEL[s.id]}</span>
                    <span className="ws-state">
                      {s.state === "done" && <Check aria-hidden />}
                      {stateText(s)}
                    </span>
                  </li>
                ))}
              </ol>
              {steps.length > 0 && (
                <p className="ws-count">
                  {doneCount} of {steps.length} done
                </p>
              )}
            </>
          )}
        </div>

        <div className="ws-name" aria-hidden={phase !== "name"}>
          <p className="ws-name-line">{name ? `SOCIA is getting ready for ${name}.` : "SOCIA is getting ready for you."}</p>
          <p className="ws-name-sub">Your brand. Your audience. Your strategy. Your SOCIA.</p>
        </div>

        <div className="ws-end" aria-hidden={phase !== "ready"}>
          <h2 className="ws-end-title">{endTitle}</h2>
          <p className="ws-end-line">{endLine}</p>
          <button ref={enter} type="button" className="ws-enter" onClick={() => api.current?.enter()} disabled={phase !== "ready"}>
            Enter SOCIA
          </button>
        </div>
      </div>

      <p className="ws-sr" aria-live="polite">
        {phase === "hello"
          ? "Welcome to SOCIA. Your social media operation is coming online."
          : phase === "steps"
            ? `Getting to know your business. ${doneCount} of ${steps.length} done.`
            : phase === "name"
              ? name ? `SOCIA is getting ready for ${name}.` : "SOCIA is getting ready for you."
              : `${endTitle} ${endLine}`}
      </p>

      <div className="ws-controls">
        {muted && (
          <button
            type="button"
            className="ws-btn ws-sound"
            onClick={() => {
              // Also after a pointer press: a phone only lets the sound start on the tap's click, and a sound already playing isn't started again.
              skip.current?.focus();
              api.current?.unmute();
            }}
          >
            <Volume2 aria-hidden />
            Sound on
          </button>
        )}
        <button ref={skip} type="button" className="ws-btn ws-skip" onClick={leave}>
          Skip
        </button>
      </div>
    </div>
  );
}
