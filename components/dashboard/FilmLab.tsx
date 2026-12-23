"use client";

// The filming page (/dashboard/film) on made-up shots, for looking at its layout without a signed-in plan.
// Saving is kept in memory only; uploads need a signed-in account, so they fail here.
import { useState } from "react";
import GuidedShots from "@/components/plan/GuidedShots";
import type { PlanBeat } from "@/lib/schema";
import "./home.css";

const START: PlanBeat[] = [
  { label: "The dough", from: 0, to: 3, show: "Flour and water going into the mixer.", how: "Phone upright at bench height, an arm's length away; window light from the side; hold still for 3 seconds.", say: "Three things nobody tells you about our dough." },
  { label: "Kneading", from: 3, to: 8, show: "Hands kneading the dough, close.", how: "Phone close over the bench; soft daylight, no overhead light; pan the camera slowly with the hands.", say: "One. We rest it for two days." },
  { label: "The oven", from: 8, to: 12, show: "The pizza going into the oven.", how: "Phone at oven height; keep the flames in frame.", say: "Two. The oven runs at 900 degrees." },
  { label: "The slice", from: 12, to: 17, show: "Pulling a slice, the cheese stretching.", how: "Close-up, phone still; light from the window behind you.", say: "Three. You can taste it." },
  { label: "Your ask", from: 17, to: 20, show: "You, smiling at the counter.", how: "Selfie, phone at eye height.", say: "Come try a slice this week." },
] as PlanBeat[];

export default function FilmLab() {
  const [beats, setBeats] = useState(START);
  return (
    <div className="s-page">
      <div className="s-hm">
        <GuidedShots
          view="page"
          back={{ href: "/dev/dash-lab", label: "Home" }}
          meta="Instagram · Reel · 20 seconds · 5 shots"
          beats={beats}
          idea=""
          title="Show how your dough is made"
          resumeKey="film-lab"
          onSave={async (patch) => { if (patch.beats) setBeats(patch.beats); return true; }}
        />
      </div>
    </div>
  );
}
