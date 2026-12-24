// The growth engine's reading as facts for SOCIA Manager's conversation, with what was observed here kept apart from
// what was seen on other accounts. Pure and client-safe.
import { followerLine, type GrowthState } from "./state";
import { LESSONS_KEPT } from "./lessons";
import { STANDING_LABEL, type TestsView, type TestView } from "./tests";

const WORD = { up: "Up", down: "Down", steady: "About the same", unclear: "Not clear" } as const;

const test = (t: TestView) => `- ${t.title.replace(/\.$/, "")}${t.about ? ` (${t.about.toLowerCase()})` : ""}. Standing: ${STANDING_LABEL[t.standing]}. ${t.measure ? `Meant to be judged by ${t.measure.replace(/\.$/, "")}. ` : ""}${t.ended ? `Ended ${t.ended}. ` : ""}${t.planned ? `${t.posted} of ${t.planned} test posts out, ${t.measured} with a settled result. ` : ""}${t.versions ? `Compares ${t.versions.map((v) => `"${v.label}"`).join(" with ")}. ` : ""}${t.reading}${t.next ? ` Next: ${t.next}` : ""}`;

export function growthLines(g: (GrowthState & TestsView) | null): string {
  if (!g) return "# Whether we are growing, and experiments\nThis couldn't be read just now. Say so if they ask.";
  return [
    "# Whether we are growing (their own recent posts against the four weeks before; from a small sample, say it's an early sign)",
    ...(g.followers ? [`- ${followerLine(g.followers)}`] : []),
    ...g.trends.map((t) => `- ${WORD[t.direction]}. ${t.line}`),
    ...(g.gap ? [g.gap] : []),
    ...(g.limit ? [g.limit] : []),
    "# Experiments collecting results",
    ...(g.active.length ? g.active.map(test) : ["None."]),
    "# What experiments have shown (each test post against their own usual, or the versions against each other a week after posting; other things changed in those weeks too). Interactions are likes, comments, saves and shares; they say nothing about visits, calls or sales",
    ...(g.results.length ? g.results.slice(0, LESSONS_KEPT).map(test) : g.unread ? [] : ["No experiment has a result yet."]),
    ...(g.results.length > LESSONS_KEPT ? [`${g.results.length - LESSONS_KEPT} older finished ones are in the Experiments view.`] : []),
    ...(g.unread ? ["What finished experiments taught couldn't be read just now, so some may be missing. Say so if they ask, and give no advice on a finished one."] : []),
    g.next ? `# Worth testing next (seen on other accounts, not proven here)\n${g.next.title}. ${g.next.seen} ${g.next.you} How: ${g.next.how}` : "",
  ].filter(Boolean).join("\n");
}
