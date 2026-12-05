"use client";

// A filmed post's storyboard (ShotPlan.tsx, the written shots, complete on their own: Noah, 2026-12-05) with
// "Draw the shots" (Noah, 2026-11-23) kept as a quiet option: on request, an AI-drawn still of each shot, paid in
// the owner's credits at the price the image service quotes, shown before anything is spent. The drawings are
// saved on the plan (app/api/plan/storyboard, lib/storyboardServer.ts) and shown with the shot they belong to.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanBeat } from "@/lib/schema";
import type { ReelRef } from "@/lib/trendSignals";
import { Button } from "@/components/system";
import type { ShotFrame } from "./PostFocus";
import ShotPlan from "./ShotPlan";

type FrameView = { state: "none" | "drawing" | "drawn" | "failed"; url: string | null; error?: string };
type Quote = { shots: number; perShot: number; credits: number; balance: number | null };

const POLL_MS = 4000;
const POLL_FOR_MS = 10 * 60_000;
const n = (v: number) => v.toLocaleString("en-US");

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || "SOCIA hit an error on its side. Try again in a moment.");
  return j;
}

/** The post's own words the written storyboard is read from, and the "filmed" mark. */
type PostText = {
  direction?: string; editing?: string; filmLike?: string; filmRef?: ReelRef | null;
  onFilmed?: (shot: number, filmed: boolean) => void; savingShot?: number | null;
};

export default function DrawStoryboard({ beats, planId, itemId, niche, canDraw = true, post }: { beats: PlanBeat[]; planId: string | null; itemId?: string; niche?: string | null; canDraw?: boolean; post: PostText }) {
  const saved = Boolean(planId && itemId);
  const [frames, setFrames] = useState<FrameView[] | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState<"price" | "start" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const since = useRef(0);
  const had = beats.some((b) => b.frame || b.frameJob);

  const load = useCallback(async () => {
    if (!saved) return;
    try {
      const j = await call<{ frames: FrameView[] }>(`/api/plan/storyboard?plan=${encodeURIComponent(planId!)}&item=${encodeURIComponent(itemId!)}`);
      setFrames(j.frames);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [saved, planId, itemId]);

  // A post that has drawings (or drawings under way) reads them when it opens.
  useEffect(() => {
    setFrames(null); setQuote(null); setError(null);
    if (had) { since.current = Date.now(); void load(); }
  }, [planId, itemId, had, load]);

  const drawing = frames?.some((f) => f.state === "drawing") ?? false;
  useEffect(() => {
    if (!drawing || Date.now() - since.current > POLL_FOR_MS) return;
    const t = setTimeout(() => { void load(); }, POLL_MS);
    return () => clearTimeout(t);
  }, [drawing, frames, load]);

  if (!saved) return <ShotPlan beats={beats} {...post} />;

  const shown: (ShotFrame | null)[] | undefined = frames?.map((f) => (f.state === "drawn" || f.state === "drawing" ? { url: f.url, drawing: f.state === "drawing" } : null));
  const drawn = frames?.filter((f) => f.state === "drawn").length ?? 0;
  const failed = frames?.filter((f) => f.state === "failed") ?? [];
  const left = beats.length - drawn - (frames?.filter((f) => f.state === "drawing").length ?? 0);

  const price = async () => {
    setBusy("price"); setError(null);
    try {
      setQuote(await call<Quote>("/api/plan/storyboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: planId, item: itemId, quote: true }) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const start = async () => {
    setBusy("start"); setError(null);
    try {
      const j = await call<{ frames: FrameView[] }>("/api/plan/storyboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: planId, item: itemId, niche }) });
      since.current = Date.now();
      setFrames(j.frames); setQuote(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const short = quote && quote.balance != null && quote.balance < quote.credits;
  // Drawing is an option, never needed to understand the shots: a quiet button until asked, then its price.
  const controls = drawing ? (
    <p role="status">Drawing the shots. Each one appears with its shot when it&apos;s done.</p>
  ) : quote && quote.shots > 0 ? (
    <>
      <p>
        Drawing {quote.shots === 1 ? "1 shot" : `${quote.shots} shots`} costs <b>{n(quote.credits)} credits</b> ({n(quote.perShot)} each).
        {quote.balance != null && <> You have {n(quote.balance)}.</>}
        {short && <> That&apos;s {n(quote.credits - (quote.balance ?? 0))} short, so nothing can be drawn yet.</>}
      </p>
      <span className="pl-draw-actions">
        <Button variant="primary" size="sm" busy={busy === "start"} disabled={Boolean(short) || busy != null} onClick={start}>Draw {quote.shots === 1 ? "it" : `${quote.shots} shots`}</Button>
        <Button variant="ghost" size="sm" disabled={busy === "start"} onClick={() => setQuote(null)}>Cancel</Button>
      </span>
    </>
  ) : left > 0 && canDraw ? (
    <span className="pl-draw-actions">
      <Button variant="ghost" size="sm" busy={busy === "price"} disabled={busy != null} onClick={price} title="An AI picture of each shot, paid in credits. You see the price first">{drawn ? "Draw the other shots with AI" : "Draw the shots with AI"}</Button>
    </span>
  ) : null;
  const errors = (failed.length > 0 && !drawing) || error;
  return (
    <ShotPlan
      beats={beats}
      {...post}
      frames={shown}
      footer={controls || errors ? (
        <div className="pl-draw">
          {controls}
          {failed.length > 0 && !drawing && <p className="pl-draw-error" role="alert">{failed[0].error}</p>}
          {error && <p className="pl-draw-error" role="alert">{error}</p>}
        </div>
      ) : null}
    />
  );
}
