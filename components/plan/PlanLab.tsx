"use client";

// The Planner on a made-up plan, for looking at its layout without an account.
// Development only (app/dev/plan-lab). Nothing here is real data. Help me make a
// video answers from this page: research returns three made-up references (one
// proven against its usual, a YouTube Short against its channel's average, one with
// views only) and two directions. ?brand=<name> sets the brand, to check that what
// the workspace keeps in this browser never crosses brands; the lab's switch
// button changes it in place, the way the brand switcher does.
import { useEffect, useState } from "react";
import ContentPlanClient, { type PlanContext } from "@/components/ContentPlanClient";
import PlanRows from "@/components/dashboard/PlanRows";
import type { Deliverable } from "@/lib/schema";
import "@/app/(app)/dashboard/dashboard.css";
import "@/app/(app)/dashboard/dashboard-week.css";

const item = (day: string, title: string, hook: string, extra: Record<string, unknown> = {}) => ({
  day, title, hook, concept: "A client case study as a Reel, opened on one line and closed with one ask.", format: "Reel", rationale: "It serves the main goal.", evidence: "", predictedPerformance: "",
  platform: "Instagram", audience: "Local owners who think video is expensive", cta: "DM us the word REEL", successMetric: "Beat your usual post (166 interactions)",
  beats: [
    { label: "The hook", from: 0, to: 3, show: "You walk into frame toward the phone at chest height and stop.", say: hook },
    { label: "The proof", from: 3, to: 12, show: "Screen recording scrolling the pizza spot's Reels and their view counts.", say: "One pizza spot we film for. Over 2 million views." },
    { label: "What we did", from: 12, to: 22, show: "Quick cuts of the footage you already shot at the shop.", say: "We filmed it and edited it." },
    { label: "The ending", from: 22, to: 30, show: "Back to you in the same medium shot, static, with the ask on screen.", say: "DM us the word REEL." },
  ],
  ...extra,
});
const data = {
  clientHandle: "waslmediaco", niche: "Business", platform: "Instagram", headline: "", auditSummary: "", strengths: [], problems: [], topFixes: [], competitorInsights: [],
  weeklyPlan: [
    // A made-up example Reel (lab only) and what to copy from it; the second post has none, so its direction stands in.
    { ...item("Tuesday", "Three ways to plan next week", "Three ways to get next week's Reels planned, and what each one really costs.", {
      beats: [
        { label: "The hook", from: 0, to: 3, show: "Selfie at chest height, walking from the doorway to your desk, face in frame from the first frame.", say: "Three ways to get next week's Reels planned, and what each one really costs." },
        { label: "Agency and freelancer", from: 3, to: 13, show: "Screen recording of a real agency price page, then a real freelancer listing, with the price circled on screen.", say: "Option one, an agency. That's the monthly price, before a single post goes up. Option two, a freelancer. Cheaper, but you're still briefing them every week." },
        { label: "SOCIA builds it", from: 13, to: 25, show: "Screen recording of SOCIA reading your Instagram and producing the week's plan, sped up.", say: "Option three, SOCIA. It reads your Instagram, learns your niche and plans the week. Here's mine, being built right now." },
        { label: "The ending", from: 25, to: 30, show: "Back on your face at the desk, phone propped at eye level, laptop showing the finished plan behind you.", say: "Comment PLAN and I'll send you the link to plan yours." },
      ],
      filmRef: { url: "https://www.instagram.com/reel/EXAMPLE/", platform: "instagram", account: "@studio.example", title: "Nobody films small shops right", views: 412000, likes: null, comments: null, multiplier: 9.4, basis: "views", structure: "Contrarian hook" },
      filmLike: "Phone at chest height, you walking toward it in one take, then a hard cut to the screen recording; same plain wall behind you and window light from the side.",
    }), id: "lab-item-0001" }, // The lab plan is never saved, so it shows no Draw button.
    item("Saturday", "Fifty days of silence", "He stayed silent for fifty days.", { made: { step: "filmed", at: new Date().toISOString() }, direction: "Close on your face, phone on a stack of books at eye level, one take; cut to the shop door opening for the ending." }),
  ],
} as unknown as Deliverable;
const context = {
  brandKey: "lab",
  prefill: { clientHandle: "waslmediaco", niche: "Business", platform: "Instagram", brandVoice: "", recentPosts: "", competitors: "", goal: "" },
  autoNotes: {}, profile: { niche: "Business", goal: null, voice: null }, connected: true, username: "waslmediaco", syncedAgo: "2m ago", postsAnalyzed: 11, engRate: null,
  posts: [], evidence: { posts: 11, competitors: 0, winning: 0 }, strategy: null, mix: { onCamera: 2, animated: 0 }, animatedAllowed: false, competitors: [], canAddCompetitor: false, aboutConfirmed: true,
} as unknown as PlanContext;

const research = {
  refs: [
    { key: "r1", url: "https://www.instagram.com/reel/LAB1/", platform: "instagram", creator: "@founder.lab", thumb: null, views: 412000, multiplier: 9.4, basis: "views", format: "Reel", caption: "Day 12 of building my app in public", why: "A numbered daily build in public series, like yours.", adapt: ["Put the day number on screen in the first second"] },
    { key: "r2", url: "https://www.youtube.com/shorts/LAB2", platform: "youtube", creator: "Lab Channel", thumb: null, views: 35700, multiplier: 3.2, basis: "channel average", format: "Short", caption: "How to build a $10k/month app", why: "Names the same revenue goal.", adapt: ["Say the goal in the title"] },
    { key: "r3", url: "https://www.youtube.com/shorts/LAB3", platform: "youtube", creator: "Small Channel", thumb: null, views: 1100, multiplier: null, basis: "views", format: "Short", caption: "Building my SaaS in public, week 1", why: "Same series format.", adapt: ["Keep one fixed opening"] },
  ],
  directions: [
    { id: "A", title: "Daily number check in", concept: "A short update each day built around the real revenue figure.", hook: "Today's real MRR on screen", seconds: 35, filming: "One phone on a stand.", editing: "Basic trims, burned in captions.", why: "A numbered series gives viewers a reason to come back.", refKeys: ["r1"], recommended: true },
    { id: "B", title: "Faceless build log", concept: "A fast screen recorded log of what you shipped today.", hook: "Screen recording of today's feature", seconds: 25, filming: "Screen recordings and a voiceover.", editing: "Quick cuts, captions synced to the voice.", why: "Keeps the streak alive with no camera.", refKeys: ["r3"], recommended: false },
  ],
  note: null,
};

const labPlan = {
  title: "Day 1 of 30 to $10,000 MRR", objective: "Start a daily series", audience: "Founders building in public", seconds: 35, platform: "Instagram", format: "Reel", direction: "Daily number check in",
  hook: { visual: "Today's revenue dashboard", say: "", text: "Day 1 of 30", sound: "" },
  script: "Day one. Here is today's number.",
  shots: [{ from: 0, to: 3, film: "Phone screen showing today's revenue", angle: "straight on", move: "static", say: "", text: "Day 1 of 30", edit: "hard cut" }, { from: 3, to: 35, film: "You talking to camera", angle: "eye level", move: "static", say: "Day one. Here is today's number.", text: "", edit: "trims" }],
  editing: "Basic trims", music: "", voiceover: "", caption: "Day 1 of 30.", hashtags: ["buildinpublic"], cta: "Follow for day 2", postTime: "",
};

export default function PlanLab() {
  const [brandKey, setBrandKey] = useState<string | null>(null);
  useEffect(() => {
    setBrandKey(`lab.${new URLSearchParams(window.location.search).get("brand") ?? "a"}`);
    const real = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (String(url).startsWith("/api/plan/video")) {
        await new Promise((r) => setTimeout(r, 600));
        const step = (JSON.parse(String(init?.body ?? "{}")) as { step?: string }).step;
        return new Response(JSON.stringify(step === "plan" ? { plan: labPlan } : research), { status: 200, headers: { "content-type": "application/json" } });
      }
      return real(url, init);
    };
    return () => { window.fetch = real; };
  }, []);
  if (!brandKey) return null;
  return (
    <div className="s-page">
      {/* Lab only: change the brand in place, as the brand switcher does (the page stays mounted). */}
      <button type="button" className="ov-btn ghost small" data-lab-switch onClick={() => setBrandKey((k) => (k === "lab.a" ? "lab.b" : "lab.a"))}>Lab: switch brand ({brandKey})</button>
      <ContentPlanClient context={{ ...context, brandKey }} initial={{ data, id: null }} />
      <div className="dash-stack">
        <PlanRows planId="lab" items={data.weeklyPlan} rows={[
          { index: 0, title: "Over 2 million views for one pizza spot", day: "Tuesday", stage: 1, animated: false },
          { index: 1, title: "Fifty days of silence", day: "Saturday", stage: 2, animated: false },
        ]} />
      </div>
    </div>
  );
}
