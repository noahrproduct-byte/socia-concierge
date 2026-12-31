"use client";

import { useState } from "react";
import { Clock } from "lucide-react";

// An example conversation with SOCIA Manager. The
// three questions are the three things it does (components/manager): it builds
// the week in the Planner, reads results against the account's own usual, and
// proposes a change to the brand's growth priorities, which
// waits for approval (lib/manager/changes.ts, field "goals"). The answers are written here; no AI is called.

const ASKS = [
  { id: "plan", ask: "Plan my week", answer: "Three videos. You can film them all in one morning." },
  { id: "results", ask: "What's working?", answer: "Videos of you making the food. Do more of those." },
  { id: "goal", ask: "We want more weekday lunches", answer: "Here's the new goal. Once you approve it, your next plan aims for it." },
] as const;

const WEEK = [
  { day: "Mon", title: "Pressing the dough", img: "press" },
  { day: "Wed", title: "The hand stretch", img: "stretch" },
  { day: "Fri", title: "Loading a pepperoni", img: "pepperoni" },
];

export default function ManagerDemo() {
  const [on, setOn] = useState(0);
  const a = ASKS[on];
  return (
    <div className="hf-mgr">
        <div className="hf-asks" role="group" aria-label="Ask the example manager">
          {ASKS.map((x, i) => (
            <button key={x.id} type="button" aria-pressed={i === on} onClick={() => setOn(i)}>
              {x.ask}
            </button>
          ))}
        </div>
        <div className="hf-answer" aria-live="polite">
          <p key={a.id}>{a.answer}</p>
          {a.id === "plan" && (
            <ul className="hf-mini">
              {WEEK.map((d) => (
                <li key={d.day}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/landing/film/${d.img}.jpg`} alt="" width={36} height={48} loading="lazy" />
                  <span>{d.day}</span>
                  <b>{d.title}</b>
                </li>
              ))}
            </ul>
          )}
          {a.id === "results" && (
            <>
              <dl className="hf-cmp">
                <div><dt>Making the food</dt><dd>1.8× your usual views</dd><i style={{ width: "100%" }} /></div>
                <div><dt>Talking to camera</dt><dd>1.1× your usual views</dd><i style={{ width: "61%" }} /></div>
                <div><dt>Menu photos</dt><dd>0.7× your usual views</dd><i style={{ width: "39%" }} /></div>
              </dl>
              <p className="hf-then">So all three of this week&apos;s videos show you making it.</p>
            </>
          )}
          {a.id === "goal" && (
            <>
              <dl className="hf-goal">
                <div><dt>Growth priorities</dt><dd>More weekday lunches</dd></div>
              </dl>
              <p className="hf-saved"><Clock aria-hidden /> Waiting for your approval. Nothing changes until you say yes.</p>
            </>
          )}
        </div>
    </div>
  );
}
