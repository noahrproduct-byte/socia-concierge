"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { WELCOME_SEEN_KEY } from "@/lib/welcome";
import "./welcome.css";

// Where the welcome film plays: over the signed-in app, so its end is the app
// itself. The server decides (lib/welcomeLoad.ts) and draws the dark first
// frame, so nothing shows before it. The film's code is only fetched when it
// is due. If that fails, the dark lifts and the app is simply there.

const SIGNAL = "socia:welcome";
const LOCAL = "socia:welcome-seen";

type Film = ComponentType<{ onOpening: () => void; onDone: () => void }>;

/** Plays the film again over the app without saving anything: the admin page's button. */
export const replayWelcome = () => window.dispatchEvent(new CustomEvent(SIGNAL, { detail: "replay" }));

/** Settings draws this after it has confirmed a first payment itself: the layout round it was drawn before that. */
export function WelcomeSignal() {
  useEffect(() => {
    window.dispatchEvent(new Event(SIGNAL));
  }, []);
  return null;
}

export default function WelcomeStage({ userId, due }: { userId: string; due: boolean }) {
  const [on, setOn] = useState(due);
  const [Film, setFilm] = useState<Film | null>(null);
  const replay = useRef(false);
  const router = useRouter();
  const path = usePathname();

  // Seen in this browser, though the account write didn't get through.
  const seenHere = useCallback(() => {
    try {
      return localStorage.getItem(LOCAL) === userId;
    } catch {
      return false;
    }
  }, [userId]);

  useEffect(() => {
    if (seenHere()) setOn(false);
    const start = (e: Event) => {
      replay.current = e instanceof CustomEvent && e.detail === "replay";
      if (replay.current || !seenHere()) setOn(true);
    };
    window.addEventListener(SIGNAL, start);
    return () => window.removeEventListener(SIGNAL, start);
  }, [seenHere]);

  useEffect(() => {
    if (!on) return;
    let live = true;
    import("./WelcomeFilm").then(
      (m) => live && setFilm(() => m.default),
      () => live && setOn(false),
    );
    return () => {
      live = false;
    };
  }, [on]);

  // Paid from the pricing page, Stripe returns to Settings. The film opens onto Home.
  useEffect(() => {
    if (on && path === "/settings") router.replace("/dashboard");
  }, [on, path, router]);

  // Saved as the app starts to show, or on a skip: a reload before then plays it again, one after doesn't.
  const remember = useCallback(() => {
    if (replay.current) return;
    try {
      localStorage.setItem(LOCAL, userId);
    } catch {
      /* storage blocked: the account still remembers */
    }
    createClient()
      .auth.updateUser({ data: { [WELCOME_SEEN_KEY]: new Date().toISOString() } })
      .catch(() => {
        /* this browser still remembers; another device may show it once more */
      });
  }, [userId]);

  const done = useCallback(() => setOn(false), []);

  if (!on) return null;
  return Film ? <Film onOpening={remember} onDone={done} /> : <div className="wf-cover" aria-hidden />;
}
