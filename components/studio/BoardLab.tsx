"use client";

// The storyboard review on the Studio lab's fixture cut, and the style sheet dialog on a made-up sheet
// (?screen=style). Development only (app/dev/board-lab).
import { useEffect, useState } from "react";
import StoryboardReview from "./StoryboardReview";
import StyleSheetDialog from "./StyleSheetDialog";
import BriefPanel from "./BriefPanel";
import { BUILD_ID, playerData } from "./labFixtures";

const SHEET = {
  direction: { pace: "fast", captions: "word", transitions: "punchy", lead: "person" },
  notes: ["Video 1: 14 shots in 31 seconds, about 1.9 s each.", "Video 1: Opening: a question on screen in the first second.", "Video 2: Text: a line per shot, middle, capitals, with word-by-word captions.", "Video 3: Ending: one ask, said and written."],
  cutPauses: true, sources: ["reel-1.mp4", "reel-2.mp4", "reel-3.mp4"], at: "2026-11-28T00:00:00Z",
};

export default function BoardLab() {
  const [screen, setScreen] = useState<string | null>(null);
  useEffect(() => { setScreen(new URLSearchParams(window.location.search).get("screen") ?? "board"); }, []);
  if (!screen) return null;
  if (screen === "brief") return <div className="s-page"><BriefPanel projectId="fx" viewerId="lab" canMake onOpen={() => {}} /></div>;
  return screen === "style"
    ? <StyleSheetDialog viewerId="lab" current={SHEET} canSave onSaved={() => {}} onClose={() => {}} />
    : <StoryboardReview buildId={BUILD_ID} title="Friday shoot" initial={playerData([], 12)} onDone={() => {}} onClose={() => {}} />;
}
