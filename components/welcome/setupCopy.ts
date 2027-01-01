// What the welcome (WelcomeSetup.tsx) says and lights from SOCIA's saved setup. Pure, so every case is tested
// (setupCopy.test.ts). The rules (Noah, 2027-01-01): a step counts only when its result is saved; "still working"
// names only work that is running; nothing is called ready that isn't.

export type SetupStepId = "presence" | "brand" | "content" | "trends" | "preferences" | "manager" | "workspace";
export type SetupStep = {
  id: SetupStepId;
  state: "done" | "running" | "waiting" | "none";
  detail: string | null;
  /** A machine code beside the detail; the welcome reads only presence's "no_account". */
  reason?: string | null;
  progress: { done: number; total: number } | null;
};
export type SetupData = { name: string | null; steps: SetupStep[]; ready: boolean };

export const LABEL: Record<SetupStepId, string> = {
  presence: "Connecting your social presence",
  brand: "Understanding your brand identity",
  content: "Analysing your existing content",
  trends: "Researching your industry and trends",
  preferences: "Learning your content preferences",
  manager: "Personalising your AI Manager",
  workspace: "Preparing your content workspace",
};

/** The same work, named short, for the end line. */
export const SHORT: Record<SetupStepId, string> = {
  presence: "syncing your accounts",
  brand: "your brand read",
  content: "reading your posts",
  trends: "your niche research",
  preferences: "your content preferences",
  manager: "your Manager's first note",
  workspace: "your weekly plan",
};

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));

/** A row's state, in words. The only count the setup gives is the niche scan's: Reels studied of those it picked. */
export function stateText(s: SetupStep): string {
  if (s.state === "done") return "Done";
  if (s.state === "running") return s.progress && s.progress.total > 0 ? `${Math.min(s.progress.done, s.progress.total)} of ${s.progress.total} Reels studied` : "Working";
  if (s.state === "waiting") return "Next";
  return s.detail ?? "Not available yet";
}

/** Every step finished: the only time the welcome is fully lit, says ready and plays the ready chord. */
export const allDone = (d: SetupData | null) => !!d && d.steps.length > 0 && d.steps.every((s) => s.state === "done");

/** How lit the sphere is: the share of steps whose result is saved. */
export const lift = (d: SetupData | null) => (d && d.steps.length ? d.steps.filter((s) => s.state === "done").length / d.steps.length : 0);

/** Nothing is running or waiting: what the welcome can show is final. */
export const settled = (d: SetupData | null) => !!d && !d.steps.some((s) => s.state === "running" || s.state === "waiting");

export function endCopy(d: SetupData | null): { title: string; line: string } {
  if (!d) return { title: "Welcome to SOCIA.", line: "SOCIA couldn't check your setup just now. Your account is ready to use." };
  if (allDone(d)) return { title: "Your SOCIA is ready.", line: "Your AI social media manager is waiting." };
  const running = d.steps.filter((s) => s.state === "running").map((s) => SHORT[s.id]);
  const next = d.steps.filter((s) => s.state === "waiting").map((s) => SHORT[s.id]);
  if (running.length || next.length) {
    const parts: string[] = [];
    if (running.length) parts.push(`Still working on ${list(running)}.`);
    if (next.length) parts.push(`${running.length ? "Then" : "Next"}: ${list(next)}.`);
    if (running.length) parts.push("It carries on while you look around.");
    return { title: "Your SOCIA is nearly ready.", line: parts.join(" ") };
  }
  // Settled, with steps that couldn't happen now.
  if (d.steps.some((s) => s.id === "presence" && s.reason === "no_account")) {
    return { title: "Your SOCIA is ready to use.", line: "Connect an Instagram, Facebook, YouTube or TikTok account so SOCIA can read your posts." };
  }
  if (d.steps.some((s) => s.reason === "unsupported_platform")) {
    return { title: "Your SOCIA is ready to use.", line: "SOCIA reads Instagram and YouTube posts for now. Connect one of those so it can learn from your content." };
  }
  const yours = d.steps.some((s) => s.id === "workspace" && s.reason === "your_turn");
  const missing = d.steps.filter((s) => s.state === "none" && !(s.id === "workspace" && yours)).map((s) => SHORT[s.id]);
  const parts = [yours ? "Your weekly plan is waiting for you." : "", missing.length ? `Not finished yet: ${list(missing)}.` : ""].filter(Boolean);
  return { title: "Your SOCIA is ready to use.", line: parts.join(" ") };
}
