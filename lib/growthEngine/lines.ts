// The growth engine's reading as facts for SOCIA Manager's conversation, with what was observed here kept apart from
// what was seen on other accounts. Pure and client-safe.
import { followerLine, type GrowthState } from "./state";
import { STANDING_LABEL, type TestsView, type TestView } from "./tests";

const WORD = { up: "Growing", down: "Falling", steady: "About the same", unclear: "Not clear" } as const;

const test = (t: TestView) => `- ${t.title.replace(/\.$/, "")}${t.about ? ` (${t.about.toLowerCase()})` : ""}. Standing: ${STANDING_LABEL[t.standing]}. ${t.posted} of ${t.planned} test posts out, ${t.measured} with a settled result. ${t.reading} Next: ${t.next}`;

export function growthLines(g: (GrowthState & TestsView) | null): string {
  if (!g) return "# Whether we are growing, and experiments\nThis couldn't be read just now. Say so if they ask.";
  return [
    "# Whether we are growing (their own posts, the last four weeks against the four before)",
    ...(g.followers ? [`- ${followerLine(g.followers)}`] : []),
    ...g.trends.map((t) => `- ${WORD[t.direction]}. ${t.line}`),
    ...(g.gap ? [g.gap] : []),
    ...(g.limit ? [g.limit] : []),
    "# Experiments collecting results",
    ...(g.active.length ? g.active.map(test) : ["None."]),
    "# What experiments have shown (each test post against their own usual; other things changed in those weeks too)",
    ...(g.results.length ? g.results.map(test) : ["No experiment has a result yet."]),
    g.next ? `# Worth testing next (seen on other accounts, untested here)\n${g.next.title}. ${g.next.seen} ${g.next.you} How: ${g.next.how}` : "",
  ].filter(Boolean).join("\n");
}
