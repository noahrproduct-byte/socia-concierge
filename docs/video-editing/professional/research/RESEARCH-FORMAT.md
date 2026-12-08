# Phase 4 research: shared format and rules (all research workstreams)

> Committed 2026-12-07 at the integration step: a local machine path and a working-file path were replaced with descriptions; nothing else changed.

Owner's words (2026-12-07): the objective is "to give SOCIA the knowledge, judgment and creative decision-making abilities of an experienced professional video editor". "Do not consider a category complete simply because it contains one or two techniques. Coverage should reflect the meaningful decisions a professional editor makes within that category." "Do not invent sources, copy entire copyrighted educational materials, bypass paywalls or present unsupported opinions as established professional rules." "Do not turn subjective creative guidance into rigid universal rules." Measure by "the professional editing decisions SOCIA has been equipped to make", not the number of techniques.

## Sources you may use
Publicly accessible professional material only: Blackmagic Design official training, Adobe documentation and learning resources, Apple Final Cut Pro documentation, Avid educational resources, Frame.io Insider, StudioBinder, YouTube official creator resources, Meta official creator resources, TikTok Creative Center and official TikTok business/creator pages, reputable filmmaking textbooks (cite by title, author, chapter; only what you can actually read publicly or know as the book's well-known stated principle, and mark which), established cinematography and sound production resources (e.g. ASC, Sound on Sound, iZotope learning, the EBU or ITU for loudness), relevant academic research. Prefer primary and official sources; use two sources for anything contestable. No paywall bypass. Never invent a URL, title, date or quote: fetch the page and confirm it says what you record; if a page will not load, say so and do not cite it. Paraphrase; at most one short quote (under 15 words) per source. Search with generic queries only: never put the product's name, the owner's name or anything about this project in a search or URL.

## Before researching
Read (read-only, from the repository using `git show ws-rules:<path>`; do not check out or edit anything; never read `.env*`): `lib/editingKnowledge/seed/techniques.ts` (the existing entries for your categories: do not duplicate them; you may deepen one), `lib/editingKnowledge/types.ts` (the technique fields and TECHNIQUE_CATEGORIES), `lib/editingKnowledge/capabilities.ts` or wherever the editor capability map lives (find it: the list of what the editor can and cannot execute), and the repo-sourced candidates already being added for your categories, listed in the Phase 4 fill brief (a working file, not committed; do not repeat those; build beyond them).

## What to produce
One markdown file (path given in your task). Short-form vertical social video for small businesses and creators is the product: research the professional principle, then say how it applies there.

1. **The decisions.** For each of your categories: the list of meaningful decisions a professional editor makes in it (5 to 12 a category), in plain words. This is the measure of coverage.
2. **Techniques.** For each decision, one or more technique entries, each with ALL of these fields (write "none found" rather than guess):
   - id (kebab-case, new), name, category
   - kind: one of `technical_requirement` | `established_principle` | `creative_preference` | `platform_recommendation` | `hypothesis`
   - purpose (one sentence); creative rationale (why an editor uses it; its effect on the viewer)
   - use when; avoid when; required footage or context
   - execution (how, in steps an editor or the software could follow); timing considerations (numbers only where a source gives them, with the source); adjustable parameters
   - how it changes by brand, audience, objective and platform
   - complements (ids, yours or existing); conflicts (ids) and why
   - common mistakes; evaluation criteria (each marked `software` if decidable from an edit decision list: segment times, text, slots, levels, motion, soundtrack; `audiovisual` if it needs the frames or sound; `human` if it is taste)
   - support: `fully_executable` | `partially_executable` | `guidance_only` | `not_supported`, judged against the capability map, with the capability names; for the last two, the capability that would be needed
   - sources: title, publisher, URL, section or heading, publication or last-updated date if shown, and the exact principle that source supports; evidence strength: `strong` (official or several independent professional sources agree), `moderate` (one reputable source), `weak` (practitioner opinion; say so)
3. **Combinations** within and across your categories: named groups of techniques that work together (members with roles and order), when the combination is effective, when its members conflict, how to adapt it; sourced the same way or marked as your synthesis of sourced parts.
4. **Curriculum chapter outline** for your categories: the headings and three to six sentences each of what an editor must understand (concepts, not techniques), with sources. This becomes internal documentation.
5. **Gaps**: decisions you could not source; capabilities the editor lacks (for the implementation backlog); anything contested between sources.

Aim for depth over count: roughly 6 to 12 well-sourced techniques a category where the category has that many real decisions. Finish with a five-line summary. Your final message is only: the file path, counts by category, and the gaps in five lines.
