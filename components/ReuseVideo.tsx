"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Repeat2 } from "lucide-react";
import { Button } from "@/components/system";
import { PLATFORM_NAME } from "@/components/system/PlatformMark";
import type { RepurposeSourceRef } from "@/lib/repurpose";
import type { Platform } from "@/lib/publishing/types";

const ORDER: Platform[] = ["instagram", "tiktok", "youtube", "facebook"];

/**
 * "Reuse video": a new draft with a copy of a published video and its caption,
 * through the existing repurpose route (POST /api/repurpose). No AI is called
 * and nothing is scheduled or published here: the draft opens in Create post,
 * which checks each platform's requirements and permissions again before
 * anything goes out. Plan limits are the route's (repurposing, Growth and up).
 */
export default function ReuseVideo({ source, from, kind = "video" }: { source: RepurposeSourceRef; from?: Platform | null; kind?: "video" | "image" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const takes = ORDER.filter((p) => kind === "video" || p === "instagram" || p === "facebook");
  const [picked, setPicked] = useState<Platform[]>(() => takes.filter((p) => p !== from).slice(0, 1));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (p: Platform) => setPicked((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const make = async () => {
    if (!picked.length || busy) return;
    setBusy(true); setErr(null);
    const res = await fetch("/api/repurpose", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source, platforms: picked }) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as { postId?: string; error?: string } | null) : null;
    if (!res?.ok || !j?.postId) {
      setBusy(false);
      setErr(j?.error ?? "Couldn't reach SOCIA. Check your connection and try again.");
      return;
    }
    router.push(`/create?post=${encodeURIComponent(j.postId)}`);
  };

  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        <Repeat2 size={14} aria-hidden /> Reuse video
      </Button>
    );
  }
  return (
    <fieldset className="reuse-video">
      <legend>Reuse this {kind === "video" ? "video" : "photo"}</legend>
      <div className="reuse-video-platforms">
        {takes.map((p) => (
          <label key={p}>
            <input type="checkbox" checked={picked.includes(p)} onChange={() => toggle(p)} /> {PLATFORM_NAME[p]}{p === from ? " (again)" : ""}
          </label>
        ))}
      </div>
      <p className="reuse-video-note">SOCIA makes a new draft with a copy of the file and the original caption. You can change the caption, time and settings in Create post; nothing goes out until you schedule it there.</p>
      <div className="reuse-video-actions">
        <Button variant="primary" size="sm" busy={busy} disabled={!picked.length} onClick={() => void make()}>Make the draft</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setOpen(false); setErr(null); }}>Cancel</Button>
      </div>
      {err && <p className="reuse-video-err" role="alert">{err}</p>}
    </fieldset>
  );
}
