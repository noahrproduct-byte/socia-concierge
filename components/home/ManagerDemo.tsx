"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Sphere } from "@/components/manager/Sphere";

// An example conversation with SOCIA Manager, on the Manager's own sphere. The
// three questions are the three things it does (components/manager): it builds
// the week in the Planner, reads results against the account's own usual, and
// proposes a change to the goals, which
// waits for approval (lib/manager/changes.ts). The answers are written here; no AI is called.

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
      <div className="hf-sphere" aria-hidden>
        <Sphere state={a.id === "plan" ? "creating" : a.id === "results" ? "reading" : "ready"} size={300} />
      </div>
      <div className="hf-talk">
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
            <dl className="hf-cmp">
              <div><dt>Making the food</dt><dd>1.8× your usual views</dd><i style={{ width: "100%" }} /></div>
              <div><dt>Menu photos</dt><dd>0.7× your usual views</dd><i style={{ width: "39%" }} /></div>
            </dl>
          )}
          {a.id === "goal" && (
            <p className="hf-saved"><Clock aria-hidden /> More weekday lunches. Waiting for your approval.</p>
          )}
        </div>
      </div>
    </div>
  );
}
