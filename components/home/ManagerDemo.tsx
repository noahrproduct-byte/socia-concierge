"use client";

import { useState } from "react";
import { Clock } from "lucide-react";

// An example conversation with SOCIA Manager. The
// three questions are the three things it does (components/manager): it builds
// the week in the Planner, compares the account's post formats with its own
// median the way lib/manager/overview.ts words it (format, multiple, post count), and
// proposes a change to the brand's growth priorities, which
// waits for approval (lib/manager/changes.ts, field "goals"). The answers are written here; no AI is called.

const ASKS = [
  { id: "plan", ask: "Plan my week", answer: "Three videos this week, each with a shot list." },
  { id: "results", ask: "What's working?", answer: "Reels. They get 1.8× your median views on Instagram." },
  { id: "goal", ask: "We want more weekday lunches", answer: "Here's the new goal. Once you approve it, your next plan aims for it." },
] as const;

const WEEK = [
  { day: "Mon", title: "Tossing the pasta", img: "restaurant-1" },
  { day: "Wed", title: "Plating up", img: "restaurant-2" },
  { day: "Fri", title: "Straight to the table", img: "restaurant-3" },
];

/** Example rows in the shape the Manager reports: each format against the account's median, with its post count. */
const FORMATS = [
  { format: "Reels", posts: 14, multiple: 1.8 },
  { format: "Carousels", posts: 6, multiple: 0.9 },
  { format: "Photos", posts: 5, multiple: 0.6 },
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
                {FORMATS.map((f) => (
                  <div key={f.format} className={f.multiple > 1 ? "is-up" : undefined}>
                    <dt>{f.format} <span>{f.posts} posts</span></dt>
                    <dd>{f.multiple}× your median views</dd>
                    <i style={{ width: `${Math.round((f.multiple / FORMATS[0].multiple) * 100)}%` }} />
                  </div>
                ))}
              </dl>
              <p className="hf-then">So this week&apos;s plan is three Reels.</p>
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
