"use client";

import HubTabs from "@/components/HubTabs";
import TopBar from "@/components/TopBar";
import { Button, ToastProvider, TooltipProvider } from "@/components/system";
import WelcomeStage, { replayWelcome } from "@/components/welcome/WelcomeStage";

/** A stand-in page under the film. Reloading after the end doesn't replay it here; the button does. */
export default function WelcomeLab() {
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
                  <h1>The page under the film</h1>
                  <p>Stand-in content, for checking how the film opens onto the app.</p>
                </div>
              </header>
              <Button onClick={replayWelcome}>Play again</Button>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16, marginTop: 24 }}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="s-card" style={{ height: 180 }} />
                ))}
              </div>
            </div>
          </main>
        </div>
        <WelcomeStage userId="welcome-lab" due />
      </ToastProvider>
    </TooltipProvider>
  );
}
