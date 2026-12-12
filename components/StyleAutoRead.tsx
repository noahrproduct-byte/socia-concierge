"use client";

// Reads the account's video style without being asked (Umar, 2026-11-28): once the account is connected, its
// own Reels and the best of its competitors' are read in the background (POST /api/video-style), and again when
// that read is a week old. It renders nothing and never blocks the page; the server decides who may run it and
// how often, and one attempt is made per browser session.
import { useEffect } from "react";

const KEY = "socia.style.autoread";

export default function StyleAutoRead() {
  useEffect(() => {
    try { if (sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, "1"); } catch { return; }
    fetch("/api/video-style")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { due?: boolean } | null) => {
        if (j?.due) void fetch("/api/video-style", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", keepalive: true }).catch(() => {});
      })
      .catch(() => {});
  }, []);
  return null;
}
