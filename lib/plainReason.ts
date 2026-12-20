// A post's reason is shown to the customer, but the model writes it next to the codes it was given for its own
// bookkeeping: an experiment's id ("emw1c21u00", lib/strategy.ts newId) and the numbers of cited posts ("P13" for the
// account's own, "R2" for a niche Reel, lib/planEvidenceFormat.ts). Seen live in a real plan, 2026-12-20. Pure.

const EXPERIMENT = "\\[?\\be[0-9a-z]{8}\\d{1,2}\\b\\]?";
const TESTS = new RegExp(`\\b(tests?|testing)\\s+(?:the\\s+)?(?:running\\s+)?experiment\\s+${EXPERIMENT}`, "gi");
const ALONE = new RegExp(`(?:\\b(?:the\\s+)?(?:running\\s+)?experiment\\s+)?${EXPERIMENT}`, "gi");

/** The reason in words anyone can read: every internal code replaced by what it stands for. */
export function plainReason(text: string): string {
  return text
    .replace(TESTS, (m) => (/^[A-Z]/.test(m) ? "Part of a test in your strategy" : "part of a test in your strategy"))
    .replace(ALONE, "a test in your strategy")
    .replace(/\[?\bP\d{1,2}\b\]?/g, "an earlier post")
    .replace(/\[?\bR\d{1,2}\b\]?/g, "a Reel in your niche");
}
