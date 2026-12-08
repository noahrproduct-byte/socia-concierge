This chapter is internal documentation only. No prompt loads it, and nothing in it reaches a cut.
The library entries it names are staged (`reach: "staged"`, `lib/editingKnowledge/seed/research/d1.ts`): in the library, not released to cuts.

# Story, emotion, attention, pacing, cutting and hooks

Phase 4, workstream D1, written 2026-12-07 from the research file for this workstream (Scout, 2026-12-07). It covers
eight of the library's categories: storytelling, emotion, attention, retention (pacing), cutting, visual hooks, spoken
hooks and text hooks. For each it lists the decisions a professional editor makes, the ideas behind them, the
technique ids that carry each decision, what SOCIA's editor can and cannot carry out today, and what is contested or
has no source. The source list is at the end.

## How much to trust what follows

Almost all the research behind this chapter was done on feature films, television and lab material: still images,
film excerpts, a four-page written story. None of it was done on 15 to 60 second vertical videos for small
businesses. So every finding below is, for SOCIA's videos, a reasoned guess until SOCIA measures it on real cuts.
The library records this in each entry's `kind`: an `established_principle` is something working editors teach,
with the research at most showing it holds in film; a `hypothesis` is reasoned but untested; a `platform_recommendation`
is a platform's own advice, and here every one of them is advice about ads. An entry that rests on research findings
alone (film, lab or written-story studies), with no editors' practice behind it, is a `hypothesis`, however strong the
finding: since the integration step's source-fidelity fixes (2026-12-07) none of this chapter's research-only entries
is an established principle. The ones that are, in the seed today, are practice: `cut-to-a-different-angle-or-size`,
`l-cut-voice-carries-over`, `j-cut-leads-the-next-shot`, `reaction-shot-carries-the-feeling`, `eye-trace-continuity`,
`pace-from-content` and `rule-of-six-priority`. The hook types are SOCIA's and the researcher's synthesis and are never
an established principle. Confidence is never high. Where the technique plan gives a cut one of these entries, it
says the entry's kind as it stands in the library, a hypothesis as untested (`docs/editor/CREATIVE_DECISIONS.md`
section 19).

Several papers could not be opened (a Kuleshov replication, the music and film paper, the peak-end paper, the
Zeigarnik meta-analysis, a gaze study) and are not cited anywhere. Where a source was only an abstract, a summary or a
secondary report, the entry's source record says so in its `section`.

## 1. How viewers watch an edit (attention)

**Decisions.** Where the eye should be at each moment; whether a cut should vanish or be seen; what motion or sound
carries the eye across a cut; how much changes and how often; how cluttered the frame is around the point; where the
natural breaks are for text and changes of section; how tightly to steer the viewer.

**Concepts.** Viewers follow attention and story, not the cut. In one film study about a quarter of edits joining
two views of a scene went unnoticed, and about a third when the edit came with a sudden burst of motion; edits that
followed the continuity rules were missed more often, mostly because people were following the story. Viewers split
what they watch into events and update their picture of what is happening at the changes; a break in the action
matters more than a jump in place or time. So an editor first decides whether a cut should disappear (cut during
matching motion) or be felt (break the match on purpose, the same way each time). Breaks placed where one action ends
help people remember; breaks in the middle of an action hurt. Small faces and products in busy frames are read
slowly, so the editor clears the frame or moves closer. Directing tightly makes viewers look at the same things, which
helps a product detail and hurts a loose, candid brand.

**Techniques.** `eye-trace-continuity`, `visible-or-invisible-cut`, `break-at-event-boundaries`,
`edit-rate-raises-arousal`, `uncluttered-frame-for-the-point`, `steer-attention-with-direction`. Existing:
`cut-on-action` (an editor rule).

**What the editor can do.** It can order, trim and punch in (`cut_trim_reorder`, `punch_in`). It cannot see where the
subject is in a frame, find events in the footage, or measure clutter, so every line here except the cutting rate is
guidance for the editing model and a check for a person. Shots under 0.8 s are not possible (`short_shot`: none).

**Contested or unsourced.** Cutting rate: a television study found faster edits raised arousal and memory, while
calm and premium styles hold shots on purpose and film research ties longer shots to calmer passages. Both are
recorded, neither chosen. Murch's weight for eye trace is challenged by one editor for fast online video (an
opinion). "Faces and motion pull the eye" is not recorded as a finding: the gaze study could not be read.

## 2. Emotion first, then the rest

**Decisions.** What the viewer should feel and whether that outranks everything else in this cut; whether to show
the feeling on a face or show the cause and let context carry it; how big the face is; how long to hold; reaction shot
or not; music, silence or the room's sound at the moment; cut, or let the voice carry over the cut; how plain the
joins are around the feeling.

**Concepts.** Walter Murch ranks the reasons for a cut: emotion, story, rhythm, eye trace, the flat frame, the space.
When they conflict, give up the lower one first. His percentages are his own estimates, not measurements. A
reaction shot lets the viewer feel the event through a face; what comes before a plain face changes how it reads (the
Kuleshov effect), which lab studies support but find modest and strongest with an arousing context. Larger faces are
read faster. A feeling needs time: the editor finds its peak and holds a beat past it. Taking the music away at the
moment makes a small sound or a breath stand out, as long as the room's sound stays so it does not read as a fault.
An L-cut lets a line or a laugh carry over the next picture. Fades and wipes mark breaks in a story and are rare at a
film's climax, so the moment itself gets plain cuts. Honesty limits all of this: never a staged reaction, never a
face paired with a cause it did not react to.

**Techniques.** `rule-of-six-priority`, `reaction-shot-carries-the-feeling`,
`shot-before-a-face-sets-the-reading`, `bigger-face-for-the-feeling`, `hold-the-feeling-moment`,
`silence-at-the-feeling`, `l-cut-voice-carries-over`, `restrained-transitions-for-feeling`. Combination: `a-feeling-held`.

**What the editor can do.** The L-cut (`l_cut`, a shot's voice tail) and hard cuts (`transitions`) are fully supported.
Holding a shot is supported, but the editor's own caps stand (`no-shot-drags`: 5 s without speech, 10 s with), so a
longer hold is a preference a brand states, not a default. It cannot find a reaction or the peak of a feeling in the
footage, and it cannot dip the music at a chosen moment: it has one music level and ducking under speech. Faces and
their size are not detected.

**Contested or unsourced.** How music mood changes the reading of a scene has no verified source (the paper would not
open). The Kuleshov evidence rests on two lab studies; StudioBinder presents it as settled.

## 3. Story shapes for 15 to 60 seconds (storytelling)

**Decisions.** Which shape fits the idea and the length; what the viewer knows at each moment; where the payoff sits;
how many ideas the video carries; what the turn or change is; whether cause comes before effect and each step reads as
one event; how it ends; whether the feeling changes; what to leave out.

**Concepts.** Curiosity is a gap in knowledge a person wants to close, stronger when it seems closable. In one reader
study, holding back the outcome made a story liked more than giving it away, and leaving out the resolution made it
feel least like a story. Feature films have a measurable act structure, but a 30 second video is one act: pick one
shape. The shapes in the library are a promise paid off at the end, problem then fix, before then after, a story with
one turn, and an open loop with clues; process videos already have `process-bookends`. Each step should read as one
event with its cause before its effect. One idea per video. The ending answers the question the opening asked. A
change of feeling across the video is a hypothesis from research on written fiction.

**Techniques.** `setup-and-payoff-shape`, `problem-solution-shape`, `transformation-shape`, `one-turn-anecdote`,
`delayed-reveal-with-clues`, `one-idea-per-video`, `ending-answers-the-opening`, `show-cause-before-effect`,
`emotional-arc-moves`. Combinations: `open-loop-to-the-reveal`, `problem-to-proof`, `transformation-told-result-first`.
Existing: `product-reveal`, `process-bookends`, `two-act-story`, `end-on-the-payoff` (an editor rule).

**What the editor can do.** It can order and trim every shape. It cannot tell which clip is the problem, the result,
the reveal or the turn. A cut can carry a payoff mark (`EdlSegment.purpose`) when SOCIA's plan names one, and the
software checks read that mark; nothing finds it in the footage.

**Contested or unsourced.** The problem and solution shape and the transformation shape have no source that names them
as structures; the open loop's "unfinished things are remembered" idea (Zeigarnik) is contested and not used. The
emotional arc shapes were not confirmed from a page that opened.

## 4. Rhythm and pace (retention)

**Decisions.** What the opening must do; how fast the first beats go; when to speed up and when to hold; where to put
a re-hook; where the payoff lands; how the ending works; how long the video should be for the idea; what to cut as
dead time.

**Concepts.** Tempo is a base speed; pacing is how the editor varies it, with holds and rests. A shot's length comes
from what is in it: the shot before, its interest, its movement, the voice's energy, its place in the video and the
video's total length. In feature films shots are longest at the opening, shortest at the start of the climax, and
lengthen again at the end; longer shots go with calm passages and shorter ones with conflict. So the payoff comes
late, the run-up quickens, and the payoff itself is held. TikTok's ads guidance asks for the proposition in the first
3 seconds and the hook in the first 6; a report of Meta's Reels-ad tips puts the brand and message in the first 5. A
re-hook in a sagging middle is a reasonable idea with no measured source.

**Techniques.** `hook-opening-promise-and-proof`, `re-hook-at-the-lull`, `pace-from-content`,
`speed-up-toward-the-climax`, `payoff-placement`. Combination: `fast-then-hold`. Existing: `burst-then-hold`,
`short-form-average-cut`, `no-shot-drags`, `hook-inside-three-seconds`, `one-hero-hold` (the last four are editor rules).

**What the editor can do.** Shot lengths and order are fully in its hands, within its styles' ranges and pacing caps,
which stand. It cannot make a shot under 0.8 s, so the fastest run-ups are not possible. It cannot find a lull or tell
which shot is the payoff without the plan's mark.

**Contested or unsourced.** The opening window: TikTok says 3 and 6 seconds, the Meta report 5; both are recorded and
SOCIA's own rule (`hook-inside-three-seconds`, 3 s) stands. Re-hook timing, loop endings, ideal length for an idea and
peak-end weighting have no verified source. YouTube's Shorts help page gives no hook or structure guidance.

## 5. Cutting decisions

**Decisions.** Which reason wins when they conflict; where in an action or a sentence to cut; cut on action or on a
breath; cut the sentence or cover it; let a jump cut show or cover it; cut to a reaction or stay; vary shot length or
keep a beat; how long wide and close shots stay; whether the voice leads or trails the picture.

**Concepts.** Murch's order settles conflicts. An L-cut keeps a sentence whole while the picture changes; a J-cut lets
the next shot's sound arrive early, to build anticipation or bring in a new voice. A jump in a talking take can be
covered by a reaction, a cutaway or a change of framing. Lengths should vary rather than tick like a metronome,
except in a beat-led edit. Wide shots need more time than close ones: in popular films extreme long shots averaged
about 8 seconds and extreme close-ups about 2.5.

**Techniques.** `rule-of-six-priority`, `l-cut-voice-carries-over`, `j-cut-leads-the-next-shot`,
`cut-to-a-different-angle-or-size`, `vary-shot-length`, `hold-wide-shots-longer`. Combination: `talking-head-covered`.
Existing: `cut-on-action`, `sentence-whole-picture-over-voice`, `punch-in-for-variety`.

**What the editor can do.** L-cuts fully (`l_cut`). Punch-ins fully, and the editor already frames alternate pieces
of a jump cut closer on its own (`punch-in-for-variety`). B-roll over a voice only in part: the talking-head themes
place it, the editing model has no field for it, and it is always muted. J-cuts not at all: there is no lead-in for a
shot's sound. Shot size is not detected.

**Contested or unsourced.** Shot-length variation in films: one group of researchers reads a fractal (1/f) pattern
shaped by filmmakers; a critic reads alternating scene types and faster cutting. Neither is used as a rule, and no
source says how much variation counts. Match cuts, jump-cut conventions, cutaway choice and J-cut timing have no
numbers from any source.

## 6. Hooks: visual, spoken and text

**Decisions.** Visual: what the first frame shows; result first or problem first; motion, change or contrast in the
first second; a face or the thing; whether it reads without sound; whether picture and words make the hook together.
Spoken: which line first; the hook type; how the line sets up the payoff; what the picture shows while it is said;
where the line ends against the first cut; how it combines with text. Text: whether the hook is a text line; what it
says that the picture does not; when it appears and how long it holds; how it combines with the spoken line and the
picture; how it is cleared once the payoff starts.

**Concepts.** A hook is more than a sentence: it has a picture, words, text, sound and timing, and the parts should
say one thing. The sourced pieces are the mechanisms (curiosity as a gap, suspense and surprise, how faces are read)
and a few platform windows and styles from ads guidance: TikTok names suspense, surprise and emotion and asks for
captions or text for context; the Meta report names a question, the punchline first and bold visuals, and says hooks
using both picture and sound did better. The split into types (curiosity, story, demonstration, transformation,
emotional face, sound-off, proposition line) is synthesis. Pick one hook type per video and let its parts agree,
rather than stacking two types that make competing promises. SOCIA's decision that no opening headline is added by
default stands: a proposition line is one reason a line may be chosen, never a template.

**Techniques.** `curiosity-gap-hook`, `text-states-the-proposition` (text); `story-hook`, `spoken-line-matches-picture`
(spoken); `result-first-transformation-hook`, `demonstration-hook`, `emotional-face-hook`, `hook-works-without-sound`
(visual). Combinations: `result-first-with-a-question`, `talking-head-covered`. Existing: `hero-shot-first`,
`question-hook`, `strongest-line-first`, `pov-premise-line`, `matched-before-after`, `no-automatic-opening-headline`,
`no-setup-opening` (staged).

**What the editor can do.** Text timing and slots fully, captions fully; whether the first picture shows what the line
says, whether a face is real, whether the answer stays out of the opening, it cannot see. Text does not follow its shot
when shots move (`text_follows_shot`: none), so a line is cleared before the payoff by time.

**Contested or unsourced.** Problem, contrarian and authority hooks, a text line that adds what the picture lacks, and
clearing the hook line at the payoff had no source and are not in the library. No measured comparison of hook types on
short-form platforms was found. TikTok's ads page leans on text for sound-off viewing while the Meta report pushes
sound-on creative; a hook that works both ways serves both.

## Combinations

Each is SOCIA's synthesis of its sourced members. `result-first-with-a-question`: the hero shot and its sound, a
question, and an ending that answers it. `open-loop-to-the-reveal`: a gap, clues, the answer. `problem-to-proof`: the
problem-solution order, the held steps, the matched before and after. `a-feeling-held`: the face, the reaction, the
hold, the quiet, the plain cuts, the voice carried over. `transformation-told-result-first`: the end state first, the
change, matched framing, the work quickening. `fast-then-hold`: varied lengths, bursts and holds, a re-hook, the
run-up. `talking-head-covered`: the strongest line, a proposition line, L-cuts, covered jumps. Members the research
named that are editor rules (`one-hero-hold`, `end-on-the-payoff`) are held apart by retrieval and so are not members;
the hooks dropped for want of a source are not members either.

## What the editor would need (backlog)

A lead-in for a shot's sound (J-cut); a music level at a chosen moment and a marked silent beat; shots under 0.8 s;
text anchored to its shot; footage understanding that labels the payoff, the problem, the reaction, the reveal, shot
size, face size and the subject's place; event boundaries in the footage. Speed ramps and beat sync are still
unverified.

## Sources

Each was opened by the researcher on 2026-12-07; what could be read is said where it was not the whole page.

- Smith, T. J., "The Attentional Theory of Cinematic Continuity", Projections 6(1):1-27, 2012. Abstract only. https://ualresearchonline.arts.ac.uk/id/eprint/21187/
- Smith and Henderson, "Edit blindness...", Journal of Eye Movement Research 2(2), 2008. Abstract. https://bop.unibe.ch/JEMR/article/view/2264
- Magliano and Zacks, "The impact of continuity editing in narrative film on event segmentation", Cognitive Science 35(8):1489-1517, 2011. Partly read. https://pmc.ncbi.nlm.nih.gov/articles/PMC3208769
- Zacks, Speer, Swallow, Braver, Reynolds, "Event perception: a mind-brain perspective", Psychological Bulletin 133(2):273-293, 2007. Partly read. https://pmc.ncbi.nlm.nih.gov/articles/2852534/
- Lang, Zhou, Schwartz, Bolls, Potter, "The effects of edits on arousal, attention, and memory for television messages", J. Broadcasting & Electronic Media 44(1):94-109, 2000. Abstract. https://scholars.cityu.edu.hk/en/publications/the-effects-of-edits-on-arousal-attention-and-memory-for-televisi/
- Cutting, DeLong, Brunick, "Temporal fractals in movies and mind", Cognitive Research: Principles and Implications 3:8, 2018. Partly read. https://pmc.ncbi.nlm.nih.gov/articles/PMC5849648
- Salt, B., "Comments on Attention and Hollywood Films", Cinemetrics, no date shown. https://cinemetrics.uchicago.edu/article/7026830d-73a7-4b27-b8fe-41ebe823589b
- Cutting, Brunick, DeLong, "How act structure sculpts shot lengths and shot transitions in Hollywood film", Projections 5(1), 2011. Abstract listing; cited in this chapter only. https://www.berghahnbooks.com/journals/proj/issue/5/1
- Cutting, J. E., "Narrative theory and the dynamics of popular movies", Psychonomic Bulletin & Review 23(6):1713-1743, 2016. Partly read. https://pmc.ncbi.nlm.nih.gov/articles/PMC5133278
- Cutting and Armstrong, "Facial expression, size, and clutter...", Attention, Perception & Psychophysics 78:891-901, 2016. Main text summary. https://pmc.ncbi.nlm.nih.gov/articles/PMC4819543/
- Mobbs et al., "The Kuleshov effect: the influence of contextual framing on emotional attributions", Social Cognitive and Affective Neuroscience 1(2):95-106, 2006. https://pmc.ncbi.nlm.nih.gov/articles/PMC1810228
- Calbi, Heimann, Barratt, Siri, Umilta, Gallese, "How context influences our perception of emotional faces", Frontiers in Psychology 8:1684, 2017. Abstract and findings. https://pmc.ncbi.nlm.nih.gov/articles/PMC5632723
- Hasson et al., "Neurocinematics: the neuroscience of film", Projections 2(1), 2008. Abstract. https://berghahnbooks.com/journals/proj/issue/2/1 ; its figures from a secondary report: https://www.motionpictures.org/2013/01/this-is-your-brain-on-movies-neuroscientists-weigh-in-on-the-brain-science-of-cinema/
- Loewenstein, "The psychology of curiosity: a review and reinterpretation", Psychological Bulletin 116(1):75-98, 1994. A summary of its argument. https://stafforini.com/works/loewenstein-1994-psychology-curiosity-review/
- Brewer and Lichtenstein, "Event schemas, story schemas, and story grammars", Attention and Performance IX, 1981, as summarised by D. Miall. https://sites.ualberta.ca/~dmiall/694Empirical/Brewer_Lichtenstein_1981.htm
- Reagan, Mitchell, Kiley, Danforth, Dodds, "The emotional arcs of stories are dominated by six basic shapes", EPJ Data Science 5:31, 2016. Abstract page. https://arxiv.org/abs/1606.07772v3
- "6 'Rules' for Good Cutting According to Oscar-Winning Editor Walter Murch", No Film School, 2016-12-01. https://nofilmschool.com/2016/11/6-rules-good-cutting-according-oscar-winning-editor-walter-murch
- "Walter Murch's Rule of Six", StudioBinder, 2024-05-28. https://studiobinder.com/blog/walter-murch-rule-of-six
- Piotr Toczynski, No Film School, 2018-08-03 (an editor's opinion on eye trace). https://nofilmschool.com/2018/08/editing-eye-trace-mind-rule-six-incorrect
- Pearlman, K., Cutting Rhythms: Creative Film Editing, 3rd ed., Routledge, 2025. Publisher's contents description only. https://www.routledge.com/Cutting-Rhythms-Creative-Film-Editing/Pearlman/p/book/9781041024088
- "What is a reaction shot", StudioBinder, 2021-06-13. https://www.studiobinder.com/blog/what-is-a-reaction-shot-definition/
- "The Kuleshov effect", StudioBinder, 2024-12-15. https://www.studiobinder.com/blog/kuleshov-effect/
- "How to use J-cuts vs. L-cuts", Vimeo blog, updated 2026-08-10. https://vimeo.com/blog/post/j-cuts-l-cuts
- "How does an editor control the rhythm of a film", StudioBinder, no date shown. https://www.studiobinder.com/blog/how-does-an-editor-control-the-rhythm-of-a-film/
- Hullfish, S., "Pacing and rhythm in editing", ProVideo Coalition, 2015-11-30. https://www.provideocoalition.com/pacing-and-rhythm-in-editing/
- LaSane, A., "5 excellent reasons to choose silence over sound", Frame.io Insider, 2016-10-21, updated 2023-12-19. https://blog.frame.io/2016/10/21/silence-over-sound/
- "Cinematic silence", Los Angeles Film School blog, no date shown. https://www.lafilm.edu/blog/cinematic-silence/
- "Walter Murch: womb tone and dense clarity / clear density", Designing Sound, 2009-10-15. Excerpts only. https://designingsound.org/2009/10/15/walter-murch-special-womb-tone-and-dense-clarityclear-density/
- "Creative best practices for performance ads", TikTok for Business help, last updated June 2025. https://ads.tiktok.com/help/article/creative-best-practices?lang=en
- Social Media Today, 2025-12-02, reporting Meta's Reels-ad creative tips (a secondary report; Meta's own page not opened). https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/
- "Content tab analytics tips - Shorts", YouTube Help. Opened; it has no hook or structure guidance, and is cited here only to say so. https://support.google.com/youtube/answer/12942217
