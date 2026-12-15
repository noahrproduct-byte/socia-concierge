import { notFound } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import { VideoListView, VideoStepsView } from "@/components/admin/VideoStepsView";
import type { CutSummary } from "@/lib/studioTrace/cut";
import type { StepLine } from "@/lib/studioTrace/view";
import { withoutWords } from "@/lib/studioTrace/youtube";
import type { VideoSteps } from "@/lib/studioTrace/load";

export const metadata = { title: "Video steps lab", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const BASE: CutSummary = {
  sec: 24, theme: "clean", captions: true, ending: null, music: null, voiceover: false, graphics: [],
  shots: [{ clip: "c1", in: 0, out: 8, at: 0, end: 8 }, { clip: "c2", in: 2, out: 10, at: 8, end: 16 }, { clip: "c1", in: 12, out: 20, at: 16, end: 24 }],
  lines: [{ text: "We open at six", at: 0, end: 2.5 }, { text: "Fresh every morning", at: 9, end: 12 }],
};
const PACED: CutSummary = { ...BASE, sec: 18.4, shots: [{ ...BASE.shots[0], out: 5.2, end: 5.2 }, { ...BASE.shots[1], at: 5.2, end: 13.2 }, { ...BASE.shots[2], in: 14.8, at: 13.2, end: 18.4 }] };
const LOOKED: CutSummary = { ...PACED, theme: "bold", lines: [PACED.lines[0], { ...PACED.lines[1], at: 6.1, end: 9.1 }], graphics: [{ kind: "stat", text: "6 am", at: 1.2, dur: 2 }] };

/** The admins' step pages on fixture steps (?view=list, empty, failed, unread, hidden). Development only: production answers 404. */
export default async function VideoStepsLab({ searchParams }: { searchParams: Promise<{ view?: string; step?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { view, step } = await searchParams;
  const t0 = Date.parse("2026-12-15T15:00:00Z");
  let id = 0;
  const line = (run_id: string, stage: StepLine["stage"], min: number, s: Partial<StepLine>): StepLine => ({
    id: ++id, run_id, stage, seq: id, kind: "code", name: "Step", model: null, reasoning: null, cut: null, input_tokens: null, output_tokens: null, thinking_tokens: null, cost_micros: null, ms: null, error: null,
    created_at: new Date(t0 + min * 60_000 + id * 1000).toISOString(), ...s,
  });
  const ai = (name: string, micros: number, ms: number, more: Partial<StepLine> = {}): Partial<StepLine> => ({ kind: "ai", name, model: "claude-opus-5-5", input_tokens: 18_240, output_tokens: 2_310, thinking_tokens: 940, cost_micros: micros, ms, ...more });
  const rows: StepLine[] = [
    line("r0", "watch", 0, ai("studio_clip", 6_300, 4_800, { model: "claude-sonnet-5-5" })),
    line("r1", "cut", 2, { name: "Picked the editing style" }),
    line("r1", "cut", 2, ai("studio_edl", 148_000, 41_200, { reasoning: "The owner wants the opening time first. Clip 1 shows the door opening, so it opens the cut. Clip 2 carries the baking, and the last shot goes back to the counter." })),
    line("r1", "cut", 2, { name: "Fitted to the real clips", cut: BASE }),
    line("r1", "cut", 2, { name: "Set the pace", cut: PACED }),
    line("r1", "cut", 2, { name: "Applied SOCIA's editing rules", cut: PACED }),
    line("r2", "visuals", 4, { kind: "browser", name: "Cut sent by the browser", cut: LOOKED }),
    line("r2", "visuals", 4, ai("studio_visuals", 21_000, 9_700, view === "failed" ? { error: "529 overloaded_error: Overloaded", output_tokens: null, thinking_tokens: null, cost_micros: null } : {})),
    ...(view === "failed" ? [line("r2", "visuals", 4, { name: "Stopped", error: "SOCIA is busy right now. Try again in a minute." })] : []),
  ];
  const n = Number(step), hidden = view === "hidden";
  const v: VideoSteps = {
    hidden,
    unread: view === "unread" ? ["the clips' names", "what the customer typed"] : [], title: "Bakery opening", email: "owner@bakery.example", prompt: hidden ? null : "Make a short video about our early opening. Say the time first.", projectId: "p", buildId: "b", rows: hidden ? rows.map(withoutWords) : rows, clips: { c1: "Clip 1", c2: "Clip 2" }, more: [2],
    open: n ? { id: n, instructions: "You are SOCIA's editor. Cut the clips into one vertical video.", input: "# What they typed\nMake a short video about our early opening.\n\n[picture]\n[picture]", output: view === "failed" ? null : '{"segments":[{"clipId":"c1","in":0,"out":8}],"text":[{"text":"We open at six","at":0}]}', detail: { id: "talking", why: "someone speaks to the camera" } } : null,
  };
  const at = (h: number) => new Date(t0 - h * 3_600_000).toISOString();
  return (
    <div style={{ padding: 20, maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader title={view === "list" || view === "empty" ? "How videos were made" : "Bakery opening"} sub="Fixture steps. The real pages are /admin/videos, for admins only." />
      {view === "empty" ? <VideoListView videos={[]} older={null} />
        : view === "list" ? <VideoListView base="/dev/video-steps-lab" older={at(40)} videos={[
          { id: "b1", hidden: false, title: "Bakery opening", email: v.email, startedAt: at(1), outcome: "made", cost: { calls: 6, micros: 231_000, unknown: 0 }, errors: 0 },
          { id: "b2", hidden: true, title: null, email: "", startedAt: at(5), outcome: "stopped", cost: { calls: 1, micros: 0, unknown: 1 }, errors: 2 },
          { id: "b3", hidden: false, title: "A long project title that has to wrap on a phone without pushing the table wider than the screen", email: "someone.with.a.long.address@example.com", startedAt: at(9), outcome: "cut_off", cost: { calls: 2, micros: 98_000, unknown: 1 }, errors: 0 },
        ]} />
        : <VideoStepsView v={v} href={view ? `/dev/video-steps-lab?view=${view}` : "/dev/video-steps-lab"} />}
    </div>
  );
}
