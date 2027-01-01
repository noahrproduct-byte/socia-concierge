"use client";

import { useState } from "react";
import HubTabs from "@/components/HubTabs";
import TopBar from "@/components/TopBar";
import { Button, ToastProvider, TooltipProvider } from "@/components/system";
import WelcomeStage, { replayWelcome } from "@/components/welcome/WelcomeStage";
import type { SetupData, SetupLoad, SetupStep, SetupStepId } from "@/components/welcome/WelcomeSetup";

// Stand-in setups for this development page only (?setup=fresh|done|slow|none|fail), so each case can be looked at
// without an account. The real welcome reads SOCIA's saved setup (GET /api/welcome/setup) and nothing here reaches it.
const IDS: SetupStepId[] = ["presence", "brand", "content", "trends", "preferences", "manager", "workspace"];
/** Seconds after the welcome starts when each step finishes, per case; null = still running at the end. */
const CASES: Record<string, { name: string | null; at: (number | null | "none")[] }> = {
  fresh: { name: "Salvo's Pizza", at: [0, 0, 1.5, 7, 4.5, 8.5, 9.5] },
  done: { name: "Salvo's Pizza", at: [0, 0, 0, 0, 0, 0, 0] },
  slow: { name: "@salvoshermitage", at: [0, 0, 2, null, 5, 7, null] },
  none: { name: null, at: ["none", 0, "none", 3, 4, 6, 7] },
};
const NONE_DETAIL: Partial<Record<SetupStepId, string>> = { presence: "No account connected yet", content: "Needs a connected account" };

function labLoad(kind: string): SetupLoad {
  const t0 = Date.now();
  return async () => {
    if (kind === "fail") return null;
    const c = CASES[kind] ?? CASES.fresh;
    const s = (Date.now() - t0) / 1000;
    const steps: SetupStep[] = IDS.map((id, i) => {
      const at = c.at[i];
      if (at === "none") return { id, state: "none", detail: NONE_DETAIL[id] ?? "Not available yet", reason: id === "presence" ? "no_account" : null, progress: null };
      if (at !== null && s >= at) return { id, state: "done", detail: null, progress: null };
      if (id === "trends") return { id, state: "running", detail: null, progress: { done: Math.min(11, Math.floor(s * 1.4)), total: 24 } };
      return { id, state: i > 0 && c.at[i - 1] !== null && c.at[i - 1] !== "none" && s < (c.at[i - 1] as number) ? "waiting" : "running", detail: null, progress: null };
    });
    const data: SetupData = { name: c.name, steps, ready: !steps.some((x) => x.state === "running" || x.state === "waiting") };
    return data;
  };
}

/** A stand-in page under the welcome. Reloading after the end doesn't replay it here; the button does. */
export default function WelcomeLab({ kind }: { kind: string }) {
  // A fresh clock for each play, so Play again runs the case from the start.
  const [load, setLoad] = useState<SetupLoad>(() => labLoad(kind));
  const again = () => {
    setLoad(() => labLoad(kind));
    replayWelcome();
  };
  return (
    <TooltipProvider>
      <ToastProvider>
        <div className="s-shell">
          <TopBar index={[]} activity={[]} account={null} sheet={null} />
          <HubTabs />
          <main className="s-content">
            <div className="s-page">
              <header className="s-page-head">
                <div>
                  <h1>The page under the welcome</h1>
                  <p>Stand-in content, for checking how the welcome opens onto the app. Case: {kind} (?setup=fresh, done, slow, none or fail).</p>
                </div>
              </header>
              <Button onClick={again}>Play again</Button>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16, marginTop: 24 }}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="s-card" style={{ height: 180 }} />
                ))}
              </div>
            </div>
          </main>
        </div>
        <WelcomeStage userId="welcome-lab" due load={load} />
      </ToastProvider>
    </TooltipProvider>
  );
}
