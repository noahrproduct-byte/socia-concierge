"use client";

import Link from "next/link";
import { Clapperboard, Gauge, Scissors } from "lucide-react";
import "./studio-hub.css";

export type StudioModeId = "quick" | "clips" | "edit" | "audio" | "guide" | "clipper";

// Content Studio's tools, each a tile: the Video editor, Rate and the AI
// Clipper (Umar, 2026-11-21: the Clipper moved in from the More panel). Audio (music for a video) had a tile here until Noah took it
// out (2026-11-29): music is chosen inside the Video editor, and the Audio
// screen is still opened by Rate's "Add music", where no tile is lit. Plan a
// post (the production guide) is opened from a planned post, and a Build
// project from an old link, so no tile is lit there either.
// The mode lives in the URL so a refresh keeps it.
const HINT: Record<StudioModeId, string> = {
  quick: "Rate a video you've made and fix it before it goes out.",
  clips: "A project from your clips: the videos SOCIA found in them, ready to check and schedule.",
  edit: "Put in clips, then a prompt or a video to copy. Or edit them yourself.",
  audio: "Drop a video and SOCIA puts in a song from your playlist that fits your taste.",
  guide: "Hooks, script and shot list for a planned post, before you film.",
  clipper: "Turn a long video into short clips with captions.",
};

const TILES: { id: StudioModeId; also?: StudioModeId[]; href: string; label: string; sub: string; Icon: typeof Gauge }[] = [
  { id: "edit", also: ["clips"], href: "/studio?mode=edit", label: "Video editor", sub: "Edit your clips", Icon: Scissors },
  { id: "quick", href: "/studio", label: "Rate", sub: "Score a video", Icon: Gauge },
  { id: "clipper", href: "/clipper", label: "AI Clipper", sub: "Long video to clips", Icon: Clapperboard },
];

export default function StudioMode({ mode }: { mode: StudioModeId }) {
  return (
    <nav className="stu-hub" aria-label="Content Studio">
      <ul>
        {TILES.map(({ id, also, href, label, sub, Icon }) => {
          const on = mode === id || Boolean(also?.includes(mode));
          return (
            <li key={id}>
              <Link href={href} aria-current={on ? "page" : undefined} className={on ? "on" : undefined}>
                <i aria-hidden><Icon /></i>
                <span><b>{label}</b><small>{sub}</small></span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="stu-hub-hint">{HINT[mode]}</p>
    </nav>
  );
}
