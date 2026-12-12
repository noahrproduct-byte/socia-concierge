# Phase 4 research D1: storytelling, emotion, attention, retention (pacing), cutting, visual hooks, spoken hooks, text hooks

Researched 2026-12-07 by Scout. Every URL below was fetched in this session and read; where only an abstract or a secondary report loaded, the register says so. Search used generic queries only. Nothing here is a rule for every video: where evidence is research, professional principle or my own hypothesis for short-form social video, each entry says which (`basis`).

How to read an entry: `kind` is the five-value field from the format. `basis` is extra and plain: **research finding** (measured, with the sample named), **professional principle** (what working editors teach), **hypothesis** (reasoned from the above, not measured on short-form social video). Capability names are from `lib/editingKnowledge/capabilities.ts` on ws-rules (text_slot, text_timing, cut_trim_reorder, l_cut, broll_over_voice, punch_in, speed_change, speed_ramp, transitions, music_volume, action_sound, beat_sync, end_card_style, caption_*, short_shot, text_follows_shot).

Existing entries I did not duplicate (ws-rules seed): hero-shot-first, matched-before-after, strongest-line-first, question-hook, pov-premise-line, no-automatic-opening-headline, product-reveal, process-bookends, two-act-story, end-on-the-payoff, ending-room-to-land, burst-then-hold, fewer-segments-hold-longer, one-hero-hold, no-shot-drags, hook-inside-three-seconds, cut-on-action, opener-on-the-action, sentence-whole-picture-over-voice, short-form-average-cut, energetic-quick-cuts, calm-premium-long-shots, demo-steps-held, sound-of-the-action. I deepen some by adding sources (section 6). I did not read the roadmap brief's repo-sourced candidates beyond what you listed (`no-setup-opening`, `slow-push-or-hold`, `punch-in-for-variety` belong to the fill slice; I do not repeat them).

## 0. Source register (all fetched; "read" = what I could open)

| Id | Source | URL | What I could read |
|---|---|---|---|
| Smith12 | Tim J. Smith, "The Attentional Theory of Cinematic Continuity", Projections 6(1):1-27, 2012 | https://ualresearchonline.arts.ac.uk/id/eprint/21187/ | Abstract only. Full text not read. |
| SH08 | Smith & Henderson, "Edit blindness...", Journal of Eye Movement Research 2(2), 2008 | https://bop.unibe.ch/JEMR/article/view/2264 | Abstract |
| MZ11 | Magliano & Zacks, "The impact of continuity editing in narrative film on event segmentation", Cognitive Science 35(8):1489-1517, 2011 | https://pmc.ncbi.nlm.nih.gov/articles/PMC3208769 | First ~100k of 124k characters |
| Zacks07 | Zacks, Speer, Swallow, Braver, Reynolds, "Event perception: a mind-brain perspective", Psychological Bulletin 133(2):273-293, 2007 | https://pmc.ncbi.nlm.nih.gov/articles/2852534/ | First ~100k of 204k characters |
| Lang00 | Lang, Zhou, Schwartz, Bolls, Potter, "The effects of edits on arousal, attention, and memory for television messages", J. Broadcasting & Electronic Media 44(1):94-109, 2000 | https://scholars.cityu.edu.hk/en/publications/the-effects-of-edits-on-arousal-attention-and-memory-for-televisi/ | Abstract |
| CDB18 | Cutting, DeLong, Brunick, "Temporal fractals in movies and mind", Cognitive Research: Principles and Implications 3:8, 2018 (295 films, 1915-2015) | https://pmc.ncbi.nlm.nih.gov/articles/PMC5849648 | First ~100k of 146k |
| Salt | Barry Salt, "Comments on Attention and Hollywood Films" (a critique of Cutting, DeLong & Nothelfer 2010), Cinemetrics | https://cinemetrics.uchicago.edu/article/7026830d-73a7-4b27-b8fe-41ebe823589b | Full page; no date shown |
| CBD11 | Cutting, Brunick, DeLong, "How act structure sculpts shot lengths and shot transitions in Hollywood film", Projections 5(1), 2011 | https://www.berghahnbooks.com/journals/proj/issue/5/1 | Abstract listing |
| Cut16 | Cutting, "Narrative theory and the dynamics of popular movies", Psychonomic Bulletin & Review 23(6):1713-1743, 2016 | https://pmc.ncbi.nlm.nih.gov/articles/PMC5133278 | First ~100k of 218k |
| CA16 | Cutting & Armstrong, "Facial expression, size, and clutter...", Attention, Perception & Psychophysics 78:891-901, 2016 | https://pmc.ncbi.nlm.nih.gov/articles/PMC4819543/ | Main text summary |
| Mobbs06 | Mobbs et al., "The Kuleshov effect: the influence of contextual framing on emotional attributions", Social Cognitive and Affective Neuroscience 1(2):95-106, 2006 (14 adults, fMRI, still-image "movies") | https://pmc.ncbi.nlm.nih.gov/articles/PMC1810228 | First ~100k of 100.6k |
| Calbi17 | Calbi, Heimann, Barratt, Siri, Umilta, Gallese, "How context influences our perception of emotional faces", Frontiers in Psychology 8:1684, 2017 | https://pmc.ncbi.nlm.nih.gov/articles/PMC5632723 | Abstract and findings |
| Hasson08 | Hasson et al., "Neurocinematics: the neuroscience of film", Projections 2(1), 2008 | https://berghahnbooks.com/journals/proj/issue/2/1 ; the 65% vs 5% figures only from a secondary report: https://www.motionpictures.org/2013/01/this-is-your-brain-on-movies-neuroscientists-weigh-in-on-the-brain-science-of-cinema/ | Abstract; secondary article |
| Loew94 | Loewenstein, "The psychology of curiosity: a review and reinterpretation", Psychological Bulletin 116(1):75-98, 1994 | https://stafforini.com/works/loewenstein-1994-psychology-curiosity-review/ | Summary of the paper's argument; the paper itself not read |
| BL81 | Brewer & Lichtenstein, "Event schemas, story schemas, and story grammars", in Attention and Performance IX, 1981, as summarised by D. Miall | https://sites.ualberta.ca/~dmiall/694Empirical/Brewer_Lichtenstein_1981.htm | A third-party summary of one study (4-page story, readers) |
| Reagan16 | Reagan, Mitchell, Kiley, Danforth, Dodds, "The emotional arcs of stories are dominated by six basic shapes", EPJ Data Science 5:31, 2016 | https://arxiv.org/abs/1606.07772v3 | Abstract page. Shape names not confirmed from a fetched page. |
| MurchNFS | "6 'Rules' for Good Cutting According to Oscar-Winning Editor Walter Murch", No Film School, 2016-12-01 (summarises Murch, In the Blink of an Eye; book not read by me) | https://nofilmschool.com/2016/11/6-rules-good-cutting-according-oscar-winning-editor-walter-murch | Full |
| MurchSB | "Walter Murch's Rule of Six", StudioBinder, 2024-05-28 | https://studiobinder.com/blog/walter-murch-rule-of-six | Full |
| MurchCrit | Piotr Toczynski, No Film School, 2018-08-03, argues eye trace matters more in very fast online video | https://nofilmschool.com/2018/08/editing-eye-trace-mind-rule-six-incorrect | Full |
| Pearlman | Karen Pearlman, Cutting Rhythms: Creative Film Editing, 3rd ed., Routledge, 2025 (publisher page; book not read) | https://www.routledge.com/Cutting-Rhythms-Creative-Film-Editing/Pearlman/p/book/9781041024088 | Contents description only |
| SBReact | "What is a reaction shot", StudioBinder, 2021-06-13 | https://www.studiobinder.com/blog/what-is-a-reaction-shot-definition/ | Full |
| SBKule | "The Kuleshov effect", StudioBinder, 2024-12-15 | https://www.studiobinder.com/blog/kuleshov-effect/ | Full |
| Vimeo | "How to use J-cuts vs. L-cuts", Vimeo blog, shown updated 2026-08-10 | https://vimeo.com/blog/post/j-cuts-l-cuts | Full |
| SBRhythm | "How does an editor control the rhythm of a film", StudioBinder, no date shown | https://www.studiobinder.com/blog/how-does-an-editor-control-the-rhythm-of-a-film/ | Full |
| Hullfish | Steve Hullfish, "Pacing and rhythm in editing", ProVideo Coalition, 2015-11-30 | https://www.provideocoalition.com/pacing-and-rhythm-in-editing/ | Full |
| FrameSilence | Andrew LaSane, "5 excellent reasons to choose silence over sound", Frame.io Insider, 2016-10-21, updated 2023-12-19 | https://blog.frame.io/2016/10/21/silence-over-sound/ | Full |
| LAFilm | "Cinematic silence", Los Angeles Film School blog (no date shown) | https://www.lafilm.edu/blog/cinematic-silence/ | Full |
| MurchDense | Designing Sound, "Walter Murch: womb tone and dense clarity / clear density", 2009-10-15 | https://designingsound.org/2009/10/15/walter-murch-special-womb-tone-and-dense-clarityclear-density/ | Excerpts only |
| TikTok | "Creative best practices for performance ads", TikTok for Business help, last updated June 2025 | https://ads.tiktok.com/help/article/creative-best-practices?lang=en | Full |
| MetaSMT | Social Media Today, 2025-12-02, reporting Meta's Reels-ad creative tips (a secondary report; Meta's own page not opened) | https://www.socialmediatoday.com/news/meta-shares-reels-tips-for-marketers/806808/ | Full |
| YTHelp | YouTube Help, "Content tab analytics tips - Shorts" | https://support.google.com/youtube/answer/12942217 | Full; contains no hook or retention-structure guidance |

Pages that would not load or that I could not read, and so are not cited as support: PubMed (Barratt et al. 2016, Perception, the "does the Kuleshov effect exist" replication), Springer/EPJ full text of Reagan16, Avid's rhythm article (403), the Boltz 2001 music-and-film paper (publisher 403; only title, journal and pages confirmed), the Kahneman et al. 1993 peak-end paper (403), the Ghibellini & Meier Zeigarnik meta-analysis (connection error), Brewer & Lichtenstein 1982 (only a 1981 chapter summary read), Mital et al. 2011 on gaze and motion (PDF unreadable), Hasson's own PDF, and the TikTok Creative Codes and SMB playbook PDFs (binary). Several results I saw only in search snippets are not used as support.

---

## 1. Decisions an editor makes (coverage measure)

**Storytelling (9)**: (1) which story shape fits the idea and the length; (2) what the viewer knows at each moment (what to withhold and what to show); (3) where the payoff sits; (4) how many ideas the video carries; (5) what the turn or change is; (6) whether cause comes before effect and each step is readable as one event; (7) how it ends (answer the opening, land, hand off); (8) whether the feeling changes across the video; (9) what to leave out.

**Emotion (8)**: (1) what the viewer should feel, and whether that outranks everything else in this cut; (2) whether to show the feeling on a face, or show the cause and let context carry it; (3) how big the face is in frame; (4) how long to hold; (5) reaction shot or not; (6) music, silence or the sound of the room at the moment; (7) cut or let the voice or sound carry over the cut; (8) how restrained the transitions are around feeling.

**Attention (7)**: (1) where the eye should be at each moment; (2) whether a cut should vanish or be seen; (3) what motion or sound pulls the eye across a cut; (4) how much changes and how often; (5) how cluttered the frame is around the point; (6) where the natural breaks are for text, cards and shifts; (7) how tightly to steer.

**Retention and pacing (8)**: (1) what the opening must do; (2) how fast the first beats go; (3) when to speed up and when to hold; (4) where to place a re-hook; (5) where the payoff lands; (6) how the ending works; (7) how long the video should be for the idea; (8) what to cut as dead time.

**Cutting (9)**: (1) which criterion wins when they conflict; (2) where in an action or a sentence to cut; (3) cut on action or on a breath; (4) cut the sentence or cover it; (5) jump cut seen, or covered; (6) cut to a reaction or stay; (7) vary shot length or keep a beat; (8) how long wide versus close shots stay; (9) whether the voice leads or trails the picture (J and L).

**Visual hooks (6)**: (1) what the first frame shows; (2) result first or problem first; (3) motion, change or contrast in the first second; (4) a face or the thing; (5) readable without sound; (6) whether the picture and the words/sound make the hook together.

**Spoken hooks (6)**: (1) which line first; (2) the hook type (problem, contrarian, story, authority, curiosity); (3) how the line sets up the payoff; (4) what the picture shows while it is said; (5) where the line ends relative to the first cut; (6) how it combines with text.

**Text hooks (5)**: (1) whether the hook is a text line; (2) what it says that the picture does not; (3) when it appears and how long it holds; (4) how it combines with spoken and picture; (5) how it is replaced once the payoff starts.

---

## 2. Storytelling techniques

### setup-and-payoff-shape
- name: Promise, then deliver it before the end. category: storytelling. kind: creative_preference. basis: professional principle plus one small reader study; hypothesis for 15-60 s.
- purpose: The video plants a question or promise early and answers it in the last beat. creative rationale: In the one study I could read, a story version that withheld the outcome (suspense) was liked and judged more "a story" than versions that gave the outcome away on page one or left it out [BL81]; a perceived gap in knowledge is what makes people want to resolve it [Loew94].
- use when: one clear result, answer or reveal exists. avoid when: the proof is the whole video and nothing is held back (a pure demo, see demo-steps-held), or the account's style is calm and listing.
- required footage: a shot that shows the end state clearly; a first beat that implies something is not yet known.
- execution: (1) name the payoff in a sentence ("the cake is cut open"); (2) open on the setup so the viewer can tell something is missing; (3) put every shot that is not setup or path after the opening beat and before the payoff; (4) place the payoff shot last or second to last; (5) trim anything after it that explains it (see end-on-the-payoff).
- timing: no number from a source. For TikTok's guidance on stating the proposition in the first 3 seconds see hook-opening-promise-and-proof.
- parameters: how much the opening shows; whether payoff has a held beat.
- changes by: brand (calm brands keep the setup shorter, premium brands keep the payoff held); objective (conversion: payoff is followed by the ask, not replaced by it); platform: none found.
- complements: end-on-the-payoff, curiosity-gap-hook, delayed-reveal-with-clues, ending-answers-the-opening. conflicts: hero-shot-first when the hero shot IS the answer (it gives the outcome before the setup; see combination C2).
- mistakes: a promise nothing pays; payoff buried in the middle; explaining the payoff after showing it.
- evaluation: payoff shot is in the last two segments (software); the opening beat poses something the payoff answers (human); no segment after payoff longer than a hold (software).
- support: partially_executable. Capabilities: cut_trim_reorder (order), text_timing. Needs: labels of which clip is the payoff (clip understanding is not in the capability map).
- sources: [BL81] one study: suspense version outcome withheld, liking 4.85 and "a story" 5.05 against 3.65 liking when outcome revealed on page one; [Loew94] curiosity as perceived knowledge gap. Strength: moderate (principle reasonably supported; shape-for-video is hypothesis).

### problem-solution-shape
- name: Problem, then fix. category: storytelling. kind: creative_preference. basis: professional principle (common structure; no measured source found).
- purpose: Show a pain, then the thing that resolves it, in that order. rationale: the problem is the setup; the fix is the payoff; the contrast makes the fix legible.
- use when: product or service solves a visible problem (stain, mess, hard task). avoid when: the problem would have to be staged or exaggerated beyond what the brand really does; platform or brand tone avoids negatives.
- required footage: a clear problem shot and a clear result shot of the same subject.
- execution: (1) open on the problem, tightest framing that reads it; (2) one beat of the application or the action (see demo-steps-held); (3) result shot, same framing as the problem so the change reads (see matched-before-after); (4) end on the result.
- timing: none found. params: how long the problem is held before the fix starts. changes by: objective (conversion wants the product visible during the fix); platform none found.
- complements: problem-hook, demonstration-hook, matched-before-after, end-on-the-payoff. conflicts: calm-premium-long-shots when the brand does not show problems.
- mistakes: problem takes more than half the video; fix shown without the same framing; claiming a result the footage does not show.
- evaluation: first segment is the problem and last is the result (human: needs frames); problem shorter than the fix plus result (software, durations).
- support: partially_executable. cut_trim_reorder, text_timing. Needs clip labels.
- sources: TikTok help suggests a structure of a hook, then unique selling points, then a call to action [TikTok] (the "hook, benefit, call to action" frame, not "problem-solution" by name). No source found that names problem-solution as measured. Strength: weak.

### transformation-shape
- name: Before, the change, after. category: storytelling. kind: creative_preference. basis: professional principle; the visual match is in matched-before-after, this is the story beats.
- purpose: Make a change feel earned by showing the start state, the work or event, and the end state. rationale: two states plus the path read as a story of cause and effect; the viewer waits for the second state.
- use when: renovation, makeover, restoration, progress. avoid when: end state is not clearly better; there is no visible path.
- required footage: same subject and angle at start and end; at least one shot of the work.
- execution: (1) start state, held long enough to read; (2) the work as 2-4 short shots, fastest in the middle (burst-then-hold); (3) end state, held; (4) optional return to start state for contrast (process-bookends is the result-first version).
- timing: none found. params: result-first or result-last (a choice between this and process-bookends). 
- complements: matched-before-after, process-bookends, speed-up-toward-the-climax. conflicts: product-reveal (it hides the result until the end; this shows start state first, which can still work if the start is not the product).
- mistakes: different angles at start and end; hiding the work entirely.
- evaluation: first and last segments come from different moments of the same clip or matched clips (audiovisual).
- support: partially_executable. cut_trim_reorder, speed_change (time-lapse of the work, partial). Needs clip pairing and labels.
- sources: StudioBinder reaction/Kuleshov pages support the general idea that two shots together mean more than either [SBKule]. No source found for transformation as a short-form structure. Strength: weak.

### one-turn-anecdote
- name: A story with one turn. category: storytelling. kind: hypothesis. basis: hypothesis.
- purpose: Tell a 15-60 s story that has a single reversal or surprise. rationale: a story needs something to change; surprise (an unexpected event) and suspense (outcome postponed) are distinct sources of interest [BL81].
- use when: the footage or voiceover contains a real event with a turn (a mistake, a reveal, a customer reaction). avoid when: the only footage is generic; inventing a turn is dishonest for a business.
- execution: (1) one line or shot to set who/where; (2) the expectation; (3) the turn, shown at the moment it happens; (4) the reaction or consequence; (5) stop.
- timing: none found. changes by: objective; platform none found.
- complements: story-hook, reaction-shot-carries-the-feeling. conflicts: one-idea-per-video if the anecdote carries two turns.
- mistakes: explaining the turn before showing it; two turns; ending on explanation.
- evaluation: exactly one reaction or turn shot in the final third (human).
- support: guidance_only; needs clip understanding to find the turn moment.
- sources: [BL81] study found a surprise version (bomb introduced after the explosion) scored 4.30 for liking against 2.15 for a version with no bomb; one summarised study. Strength: weak.

### delayed-reveal-with-clues
- name: Open loop with clues. category: storytelling. kind: creative_preference. basis: research on curiosity (mechanism) plus professional use; the reveal-late structure for 15-60 s is hypothesis.
- purpose: Hold back the answer while giving enough to know something is missing. rationale: curiosity comes from a perceived gap, and it is stronger when the viewer thinks it can be closed [Loew94].
- use when: a reveal exists (what is inside, the final look, the price, the result). avoid when: the reveal is disappointing or the video would feel like bait; the platform's audience or brand is trust-led.
- required footage: the reveal shot; two or three clues that point at it without showing it.
- execution: (1) first beat shows a part (a hand, a shape, a sound); (2) one cut or line frames what is unknown; (3) clues in escalating order; (4) the reveal held (see one-hero-hold); (5) stop soon after.
- timing: none found. A curiosity loop must pay off inside the video; the Zeigarnik "unfinished tasks are remembered" idea is contested (a meta-analysis exists; I could not open it), so this entry does not rely on it.
- complements: curiosity-gap-hook, setup-and-payoff-shape, one-hero-hold. conflicts: hero-shot-first when the hero shot is the reveal.
- mistakes: clue that reveals the answer; reveal later than the viewer's patience (no number found); no payoff.
- evaluation: the reveal shot is not in the first two segments (software); human: the viewer cannot guess it.
- support: partially_executable. cut_trim_reorder. Needs reveal labelling.
- sources: [Loew94] curiosity as "cognitively induced deprivation" from a perceived knowledge gap (summary); [BL81]. Strength: moderate for mechanism, weak for the structure.

### one-idea-per-video
- name: One idea, nothing extra. category: storytelling. kind: creative_preference. basis: professional principle, no source found that measures it.
- purpose: A short video carries one idea so the viewer can follow it without effort. rationale: viewers segment video into events and attend to changes [Zacks07]; each added idea adds boundaries to track.
- use when: any video under about a minute. avoid when: a deliberate list format (a "three things" video) that makes each item one event.
- execution: (1) write the idea in one sentence; (2) drop shots that do not serve it (see shot-needs-a-reason); (3) check that each text line and each spoken line serves it.
- complements: shot-needs-a-reason, two-text-moments-at-most. conflicts: list or roundup formats.
- mistakes: stacking offers, features, a story and an ask.
- evaluation: segment count and text count within the video's own limits (software); human for "one idea".
- support: guidance_only; needs clip understanding.
- sources: [Zacks07] viewers perceive boundaries where situational features change. Weak support for the short-form conclusion; practitioner principle. Strength: weak.

### ending-answers-the-opening
- name: The ending answers what the opening asked. category: storytelling. kind: creative_preference. basis: research finding (small) plus hypothesis for video.
- purpose: The last beat resolves the opening's question or promise. rationale: in the summarised reader study, the version with the final page omitted ("no resolution") got the lowest "a story" rating among suspense versions (2.75) [BL81].
- use when: the hook raised a question, a promise or a problem. avoid when: the video is a pure demonstration or list with no opening question.
- execution: (1) write the question the opening poses; (2) place the shot or line that answers it last; (3) do not add a second question at the end unless a series is intended.
- complements: end-on-the-payoff, ending-room-to-land, curiosity-gap-hook. conflicts: ask-in-post-caption only if the ask would replace the answer on screen.
- mistakes: ending on the ask with the answer missing; answering a different question.
- evaluation: human; software can check the final segment is not an end card of words only.
- support: partially_executable (cut_trim_reorder, end_card_style). 
- sources: [BL81] one summarised study; [Loew94]. Strength: weak.

### show-cause-before-effect
- name: Show the cause, then the effect; keep each step one event. category: storytelling. kind: established_principle. basis: research finding on event perception; short-form application hypothesis.
- purpose: Keep the viewer's model of what is happening intact across cuts. rationale: viewers predict what comes next, perceive an event boundary when prediction fails, and update their model there; boundaries follow changes in actions, goals, time, space, objects and characters [Zacks07]. Breaks placed at event boundaries improved later memory and breaks mid-event impaired it [Zacks07 reviewing studies]; the same review says simple cuts at boundaries had weak effects.
- use when: a sequence has steps or an action and its result. avoid when: the video is a deliberate montage of unrelated beats.
- execution: (1) list the events; (2) cut between events, not in the middle of one; (3) keep cause before effect; (4) if footage deletes the part that explains a step, restore a shot or a line.
- timing: none found.
- complements: cut-on-action, one-action-shown-whole, break-at-event-boundaries.
- mistakes: cutting away mid-action then returning; showing the effect with no cause.
- evaluation: audiovisual (needs event boundaries in frames).
- support: guidance_only. Needs event segmentation of footage.
- sources: [Zacks07]; [MZ11] action discontinuities had the largest effect on perceived event boundaries. Strength: moderate (research is on lab and feature-film stimuli).

### emotional-arc-moves
- name: The feeling changes across the video. category: storytelling. kind: hypothesis. basis: hypothesis from text research.
- purpose: Give the video a start feeling and an end feeling that differ. rationale: a corpus study of 1,327 fiction texts found a small set of recurring emotional arcs, and the arcs differed in download counts [Reagan16]; that study is text, not video.
- use when: the video has room for a turn (problem to relief, doubt to pride). avoid when: a flat mood is the brand (calm product shots).
- execution: name the start and end feeling; choose shots and music for each; make the change at one point, not gradually.
- complements: setup-and-payoff-shape. conflicts: calm-premium-long-shots.
- mistakes: borrowing a famous arc shape by name; faking sentiment.
- evaluation: human.
- support: guidance_only.
- sources: [Reagan16] abstract page (shape names not verified by me). Strength: weak.

---

## 3. Emotion techniques

Emotion has no source in the repository. The sources below are the first.

### emotion-first-cut-criterion
- name: Emotion outranks the other reasons to cut. category: emotion. kind: established_principle. basis: professional principle (Murch); his percentages are his own estimate, not measured.
- purpose: When criteria conflict, protect the feeling of the moment first. rationale: Murch ranks emotion, story, rhythm, eye trace, 2D plane, 3D space; the priority is: never give up emotion for story, story for rhythm, rhythm for eye trace, and so on [MurchNFS]. Emotion is "over 50%" of a great cut in StudioBinder's account [MurchSB].
- use when: two choices conflict (a clean cut that kills the moment, or a rough cut that keeps it). avoid when: not a rule that says always cut for feeling; for informational video the story criterion may govern what viewers need.
- execution: (1) name the feeling of the moment; (2) pick the in and out points that keep the performance; (3) let rhythm and eye trace give way if they fight it; (4) where nothing conflicts, satisfy all six.
- params: none. changes by: brand and objective (informational brands often put story first; say so rather than force emotion).
- complements: hold-the-feeling-moment, rule-of-six-priority (cutting). conflicts: shot-needs-a-reason and short-form-average-cut when a held shot breaks the average; resolve in favour of the emotion for that shot.
- mistakes: cutting out a pause because it is slower than the average cut; treating "emotion" as sad music.
- evaluation: human.
- support: guidance_only. needs frames/performance understanding.
- sources: [MurchNFS], [MurchSB], [SBRhythm] (cut for emotion; letting a shot breathe can beat cutting quickly). Book itself not read. Strength: moderate (several independent write-ups of one author's view).

### reaction-shot-carries-the-feeling
- name: Show the reaction. category: emotion. kind: established_principle. basis: professional principle; supporting research mixed.
- purpose: Cut to someone's face after the event so the viewer feels the event. rationale: reaction shots "suggest emotions", control pacing and give the editor flexibility, and can hide a jump cut in dialogue [SBReact].
- use when: a person is reacting to a product, result, joke, news. avoid when: no real reaction was filmed; staged smiles read as fake.
- required footage: a reaction shot (face, framed close enough to read).
- execution: (1) event or object shown; (2) cut to the face; (3) hold until the reaction peaks and settles; (4) optionally return to the object (the "triangle" pattern in Spielberg's work, per [SBKule]).
- timing: no number in the sources ("the article doesn't give durations" [SBReact]).
- complements: shot-before-a-face-sets-the-reading, hold-the-feeling-moment, cover-a-jump-with-a-cutaway. conflicts: energetic-quick-cuts.
- mistakes: reaction that does not match the object; cutting away before it lands.
- evaluation: audiovisual (a face is in the shot); software can check the reaction segment is longer than the minimum.
- support: partially_executable. cut_trim_reorder, broll_over_voice (partial). Needs reaction clip identification.
- sources: [SBReact] 2021; [SBKule] 2024; research: [Mobbs06] and [Calbi17] below. Strength: moderate.

### shot-before-a-face-sets-the-reading
- name: What comes before the face sets how it reads. category: emotion. kind: hypothesis. basis: research finding (mixed) in lab conditions; application is hypothesis.
- purpose: Use the shot that precedes a neutral face to steer the feeling. rationale: In an fMRI study (14 adults), identical neutral, subtly happy or subtly fearful faces were rated differently after negative, neutral or positive "movies" built from still images [Mobbs06]. A video study found neutral faces after fearful scenes rated more negative and more arousing, with no significant change after happy scenes; category choices followed the preceding context [Calbi17]. Effect size depends on how strongly arousing the context is, per the authors' suggestion.
- use when: a face with a plain expression is the only reaction available. avoid when: the context is not clearly emotional; do not use to imply a customer felt something they did not.
- execution: (1) put the cause shot immediately before the face; (2) hold the face about as long as a read takes (no number found); (3) never imply a claim the footage does not support (honesty).
- complements: reaction-shot-carries-the-feeling. conflicts: none.
- mistakes: borrowing a testimonial face for an unrelated claim.
- evaluation: human.
- support: partially_executable (cut_trim_reorder); needs reaction and cause labelling.
- sources: [Mobbs06], [Calbi17]; the earlier "does the effect really exist" replication (Barratt et al. 2016) would not open for me. Strength: moderate for existence in lab, weak for short-form.

### bigger-face-for-the-feeling
- name: If the feeling lives in a face, make the face big enough to read. category: emotion. kind: established_principle. basis: research finding.
- purpose: Make an expression legible quickly. rationale: viewers judged the valence of larger faces faster (about 50 ms across shot scales with no clutter, about 150 ms in movie stills); clutter made small faces much slower; and in 24 popular films mean shot length fell from about 8 s (extreme long shots) to about 2.5 s (extreme close-ups), so filmmakers hold wide shots longer [CA16].
- use when: the emotion is in a face. avoid when: the feeling is in the setting, gesture or crowd (then keep it wide).
- execution: (1) prefer the closer take; (2) if only a wide take exists, hold it longer and reduce clutter (crop, punch-in); (3) keep text off the face (text-clear-of-the-face).
- timing: the figures above, from [CA16], are for stills and feature films, not social video.
- complements: reaction-shot-carries-the-feeling, hold-wide-shots-longer. conflicts: none.
- mistakes: punching in on a low-resolution face.
- evaluation: audiovisual (face size in frame); software: punch_in present on the segment.
- support: partially_executable: punch_in (full), cut_trim_reorder; needs face size detection.
- sources: [CA16]. Strength: moderate.

### hold-the-feeling-moment
- name: Let the moment breathe. category: emotion. kind: creative_preference. basis: professional principle.
- purpose: Hold the shot where the feeling is. rationale: letting a shot breathe can be more effective than cutting quickly; emotion is the editor's first criterion [SBRhythm]; Pearlman distinguishes physical, emotional and event rhythm [Pearlman, contents description only].
- use when: a reaction, a first bite, a reveal, a quiet line. avoid when: the video's whole format is rapid-fire; or the held shot has nothing happening in it (see no-shot-drags).
- execution: (1) find the peak of the feeling; (2) hold past it by a beat; (3) remove other motion that competes (text, zoom); (4) cut when the feeling has settled.
- timing: none found; existing one-hero-hold has the repository's 4 to 8 s.
- complements: one-hero-hold, silence-at-the-feeling. conflicts: energetic-quick-cuts, short-form-average-cut.
- mistakes: holding after the feeling has passed; adding motion over it.
- evaluation: segment duration (software) vs the video's average; human for "peak".
- support: fully_executable for the hold itself (cut_trim_reorder); choosing the peak needs audiovisual understanding.
- sources: [SBRhythm]; [Pearlman] (publisher description). Strength: moderate.

### silence-at-the-feeling
- name: Drop the music at the moment that matters. category: emotion. kind: creative_preference. basis: professional principle.
- purpose: Remove sound so the face, breath or a small sound carries the moment. rationale: removing expected sound makes a later or small sound stand out; silence directs focus, and conveys a character's experience [FrameSilence]; in film "silence" usually means removing dialogue or music, not all sound; room tone keeps it from reading as a fault [LAFilm]. Murch's essay notes density does not equal complexity: a few well chosen elements can work [MurchDense, excerpts].
- use when: a held reaction, a reveal, a quiet closing line. avoid when: dead air would read as an error; a platform audience mostly watching with sound off (it is moot); speech already covers the moment.
- execution: (1) duck the music to a very low level or off for the moment; (2) keep room tone or the action's own sound (see sound-of-the-action); (3) bring music back after.
- timing: none found.
- complements: hold-the-feeling-moment, action-sound. conflicts: any "always music" rule.
- mistakes: total digital silence; silence with no moment worth listening to.
- evaluation: software if the soundtrack has a level at a point in time; audio needed otherwise.
- support: partially_executable. music_volume (level, original level, duck under speech); a music dip at a chosen moment is not in the map. Capability needed: music level keyed to time.
- sources: [FrameSilence], [LAFilm], [MurchDense]. Strength: moderate.

### l-cut-carries-feeling-over
- name: Let the sound outlast the picture. category: emotion. kind: established_principle. basis: professional principle.
- purpose: Keep a line, laugh or sound playing over the next shot so the feeling continues. rationale: L-cuts "extend an emotional moment as new visuals appear" and suit dialogue and reactions, montages with voiceover, closing scenes [Vimeo].
- use when: someone's line carries the feeling and the next picture is the reaction or the thing referred to. avoid when: the voice needs to match lips on screen.
- execution: (1) separate the voice from the picture; (2) end the picture before the voice; (3) the voice runs under the next shot; (4) test whether the overlap feels natural.
- timing: none given by the source [Vimeo].
- complements: reaction-shot-carries-the-feeling, sentence-whole-picture-over-voice. conflicts: none.
- evaluation: segments[].voiceTail present (software).
- support: fully_executable. Capability: l_cut (segments[].voiceTail).
- sources: [Vimeo]. Strength: moderate (one reputable source plus standard practice).

### restrained-transitions-for-feeling
- name: Plain cuts around feeling. category: emotion. kind: established_principle. basis: research finding on features plus existing seed rule.
- purpose: Keep decoration out of an emotional moment. rationale: in a corpus of popular movies cuts make up almost all transitions; fades, dissolves and wipes typically mark narrative breaks (scene change, time jump, mood shift), and are least frequent in the climax where they would slow the action [Cut16].
- use when: the emotional beat arrives. avoid when: a deliberate fade marks time passing.
- execution: use hard cuts into and out of the feeling beat; use a fade only to mark a break (see hard-cuts-by-default, dissolve-only-without-speech).
- complements: hard-cuts-by-default. conflicts: energetic-quick-cuts only if the brand style requires effects.
- evaluation: segments[].transition on the segments around the beat (software).
- support: fully_executable. Capability: transitions.
- sources: [Cut16]. Strength: moderate (for film; short-form is hypothesis).

---

## 4. Attention techniques

### eye-trace-continuity
- name: Keep the eye where the next shot expects it. category: attention. kind: established_principle. basis: professional principle plus research on continuity.
- purpose: Make the cut easy to follow by placing the next shot's point of interest near where the viewer was looking. rationale: Murch's fourth criterion is eye trace, the audience's attention to where the focus of interest sits and moves [MurchNFS]. Smith proposes that attention is central to perceiving continuity across cuts and that viewers can carry expectations across a cut without a full map of the space [Smith12, abstract only]. For very fast online video, one editor argues eye trace deserves more than Murch's weight [MurchCrit, practitioner opinion].
- use when: quick cuts within one scene; cutting between related subjects. avoid when: a deliberate jolt is the effect.
- execution: (1) note where the main subject sits at the end of shot A; (2) choose shot B so its subject sits in a similar area, or is led there by motion; (3) keep text and captions out of that area (see text-clear-of-the-face).
- complements: cut-on-action, rule-of-six-priority.
- mistakes: subject jumping from the top to the bottom between cuts; text over the eye-trace area.
- evaluation: audiovisual (subject position across the join).
- support: guidance_only. Needs subject position per segment.
- sources: [MurchNFS], [Smith12], [MurchCrit]. Strength: moderate.

### visible-or-invisible-cut
- name: Choose whether the cut disappears. category: attention. kind: established_principle. basis: research finding.
- purpose: Pick a cut that is felt only when it should be. rationale: in a film-watching study about a quarter of edits joining two viewpoints of one scene went unnoticed, rising to about a third when the edit coincided with a sudden onset of motion; edits built to the continuity rules were missed more than those that broke them, mostly because viewers were following the story [SH08]. Viewers also carry meaning across breaks in space and time when action stays continuous; discontinuities in action had the largest effect on perceived event boundaries [MZ11].
- use when: invisible: dialogue, demonstrations, steps. visible: a deliberate beat, a jump to add energy.
- execution: invisible: cut during motion with matching direction and position (cut-on-action); visible: break the match on purpose and keep it consistent.
- timing: the 25% and 33% figures are for feature-film excerpts, not social video.
- complements: cut-on-action, eye-trace-continuity. conflicts: none.
- mistakes: a cut that is neither matched nor clearly deliberate.
- evaluation: audiovisual.
- support: guidance_only (needs motion and position per segment).
- sources: [SH08], [MZ11]. Strength: strong for the finding, moderate for use.

### break-at-event-boundaries
- name: Put breaks where the action changes. category: attention. kind: established_principle. basis: research finding.
- purpose: Place text cards, chapter shifts and transitions at natural boundaries. rationale: breaks placed at event boundaries improved later recall and memory for event order, while mid-event breaks impaired memory (reviewed studies, mostly television and lab stimuli) [Zacks07]. Boundaries track changes in movement, goals and narrative dimensions [Zacks07].
- use when: placing a mid-video text card, a slate, a section change. avoid when: no clear boundary exists (single-action clips).
- execution: (1) identify where the step or action ends; (2) put the break there; (3) do not delete the footage around boundaries to save time (deleting boundary material hurt memory, deleting footage between did not [Zacks07]).
- complements: show-cause-before-effect, text-starts-and-ends-with-its-shot (fill slice).
- evaluation: audiovisual.
- support: guidance_only (needs event segmentation).
- sources: [Zacks07]. Strength: moderate.

### edit-rate-raises-arousal
- name: More cuts, more arousal and better memory, up to a point. category: attention. kind: hypothesis. basis: research finding on television, applied to short-form as a hypothesis.
- purpose: Treat cutting rate as a lever for arousal. rationale: in a TV message study, higher edit rates from slow to very fast came with greater physiological and self-reported arousal and better memory; the authors argue edits can aid encoding without adding much cognitive load [Lang00, abstract only; the question in the title of whether it can be too much I could not read].
- use when: energetic, informational content that benefits from alertness (a list, tips). avoid when: calm or premium brands (see calm-premium-long-shots); emotional holds (see hold-the-feeling-moment).
- execution: choose the baseline cut rate for the content, then vary (see vary-shot-length).
- conflicts: calm-premium-long-shots, hold-the-feeling-moment.
- mistakes: reading this as "always cut faster".
- evaluation: segment durations (software).
- support: fully_executable for the rate itself (cut_trim_reorder); minimum shot length 0.8 s (short_shot capability is none; edl.ts drops shorter).
- sources: [Lang00]. Strength: weak for short-form; moderate as a 2000 television result.

### uncluttered-frame-for-the-point
- name: Clear the frame around the point. category: attention. kind: established_principle. basis: research finding.
- purpose: Make the thing the viewer should read easy to read. rationale: cluttered backgrounds impaired reading of small, distant faces more than large ones; filmmakers hold cluttered wide shots longer [CA16].
- use when: a face or product is small in frame. avoid when: the context is the point.
- execution: crop or punch in; choose a take with cleaner background; hold longer if wide.
- complements: bigger-face-for-the-feeling. support: partially_executable (punch_in, cut_trim_reorder).
- sources: [CA16]. Strength: moderate.

### steer-attention-with-direction
- name: Direct the viewer on purpose. category: attention. kind: hypothesis. basis: research finding at lab scale; application hypothesis.
- purpose: Tightly structured shots and edits make viewers look at the same things. rationale: a Hitchcock short engaged about 65% of viewers' cortex in a shared response against about 5% for an unedited park scene (reported in a secondary article; the paper's abstract says influence depends on content, editing and directing style) [Hasson08].
- use when: the point must be seen by everyone (a small detail on a product). avoid when: a loose, candid style is the brand.
- execution: use a shot that places the detail in the frame centre, motion toward it, a cue in sound.
- support: guidance_only. sources: [Hasson08] abstract; secondary figures. Strength: weak.

---

## 5. Retention and pacing techniques

Platform retention numbers belong to another workstream; entries here are about story and pacing. The only official platform page that gave anything about hooks is TikTok's help page [TikTok]; YouTube's Shorts help page has no hook or structure guidance [YTHelp].

### hook-opening-promise-and-proof
- name: The opening states what the video is and shows it. category: retention. kind: platform_recommendation. basis: platform guidance; the mechanism (show and say together) is hypothesis.
- purpose: Give the viewer a reason to stay in the first seconds. rationale: TikTok's help page says to introduce the content proposition in the first 3 seconds (better recall and awareness) and to prioritise the hook in the first 6 seconds, using suspense, surprise or other emotions [TikTok, June 2025]. A report of Meta's Reels tips says showing the brand and main message within 5 seconds made a creative 1.7x more likely to rank in the top 20% for purchase intent, and that a hook using both visuals and sound raised the likelihood about 1.5x [MetaSMT, 2025-12-02; secondary report].
- use when: any short video. avoid when: a deliberate slow open fits the brand and the objective is not reach.
- execution: (1) the first frame already shows the subject; (2) within about 3 s one line or text says what the viewer gets; (3) picture and sound both carry the hook; (4) the brand appears early only if the objective is brand or purchase intent, not at the cost of the hook.
- timing: 3 s and 6 s from [TikTok]; 5 s from [MetaSMT]. The two vendors give different windows; treat as ranges.
- complements: hook-inside-three-seconds (existing), hero-shot-first, strongest-line-first. conflicts: delayed-reveal-with-clues if the proposition states the reveal (state the promise, not the answer).
- mistakes: logo-first openings; a vague proposition.
- evaluation: first text or caption segment starts by 3 s (software: text[].at); first segment shows the subject (audiovisual).
- support: partially_executable. text_timing, cut_trim_reorder. Needs frame-level subject detection.
- sources: [TikTok], [MetaSMT]. Strength: moderate for the guidance, weak for causation (vendor-reported).

### re-hook-at-the-lull
- name: A second reason to stay, midway. category: retention. kind: hypothesis. basis: hypothesis; no measured source found.
- purpose: Give the viewer a new reason to continue where interest would sag. rationale: pacing comes from varying a base tempo, including rests and speed-ups, and shot position in the video is one driver of shot length [Hullfish]; TikTok suggests transitions, stickers and graphics to retain engagement [TikTok].
- use when: video longer than about 20 s with a flat middle (no source for 20 s; my judgement). avoid when: the video is under 15 s or the middle already has the payoff.
- execution: (1) find the lull (longest run without a visual change or new information); (2) put a change there: a new shot type, a reveal of the next step, a line ("here's where it goes wrong"), a text question; (3) keep it about the same idea.
- complements: speed-up-toward-the-climax, burst-then-hold. conflicts: one-idea-per-video if the re-hook adds a new idea.
- evaluation: longest run without a visual change (software: segment durations; text at times).
- support: partially_executable. cut_trim_reorder, text_timing, punch_in, transitions.
- sources: [Hullfish], [TikTok]. Strength: weak.

### pace-from-content
- name: Let the footage and the voice set the shot length. category: retention. kind: established_principle. basis: professional principle.
- purpose: Choose each shot's length from what is in it. rationale: shot length is driven by the length of the preceding shot, the interest of the shot, movement within it, the energy of the voiceover or delivery, the shot's position in the video, and the total length of the video; very short cuts that work in a 30 second promo would not work for an hour [Hullfish]. Editors set a baseline average and then break it with shorter shots for speed or longer for relief [SBRhythm].
- use when: setting pace after the story order is fixed. avoid when: a single imposed rhythm is the brand (a beat-led edit).
- execution: (1) set the baseline from the format (see short-form-average-cut); (2) shorten shots with strong motion; (3) lengthen shots that carry feeling or information; (4) vary neighbouring lengths.
- timing: SBRhythm cites roughly 4-6 s average for many modern films, and about 13.3 s for a film known for slow pace; these are features, not social video.
- complements: vary-shot-length, short-form-average-cut, calm-premium-long-shots. conflicts: none.
- evaluation: durations (software); human.
- support: fully_executable (cut_trim_reorder, speed_change partial).
- sources: [Hullfish], [SBRhythm]. Strength: moderate.

### speed-up-toward-the-climax
- name: Build pace toward the payoff, then release. category: retention. kind: hypothesis. basis: research finding on features; short-form hypothesis.
- purpose: Make the payoff feel earned by quickening before it and holding at it. rationale: in 150 popular films shots were longest at the opening, shortened through the complication, lengthened in development and were shortest at the start of the climax, lengthening again at the end [Cut16]; the same paper reads longer shots as calmer, expository passages and shorter shots as action and conflict [Cut16]. Hullfish: a storyteller may start slowly, build speed toward a climax, then pause [Hullfish].
- use when: a reveal or result closes the video. avoid when: the format is level-paced (a recipe step list, a calm tour).
- execution: (1) slower first beats to establish; (2) shortest shots just before the payoff; (3) a held payoff shot (one-hero-hold).
- timing: none found for 15-60 s.
- complements: burst-then-hold, one-hero-hold, setup-and-payoff-shape. conflicts: calm-premium-long-shots.
- evaluation: segment duration trend (software).
- support: fully_executable for durations; short_shot is none so very short bursts below 0.8 s cannot be made.
- sources: [Cut16], [Hullfish]. Strength: moderate for feature films; weak for short-form.

### payoff-placement
- name: Put the payoff in the last third and do not bury it. category: retention. kind: hypothesis. basis: hypothesis from [Cut16], [BL81].
- purpose: Keep the viewer until the answer. rationale: the climax is where features concentrate their shortest shots [Cut16], and the reader study ranks withheld-outcome versions highest [BL81].
- use when: there is a payoff. avoid when: the video is a loop meant to replay (no source found).
- execution: (1) payoff in the final third; (2) no new material after it except the ask; (3) an early small reward (an interesting shot) in the first third so the wait is not empty.
- complements: setup-and-payoff-shape, end-on-the-payoff. conflicts: hero-shot-first (see C2).
- evaluation: payoff position (software if payoff segment is marked).
- support: partially_executable.
- sources: [Cut16], [BL81]. Strength: weak.

---

## 6. Cutting techniques

### rule-of-six-priority
- name: A priority order for cut decisions. category: cutting. kind: established_principle. basis: professional principle; the weights are Murch's own, not measured.
- purpose: Decide a conflict between the reasons for a cut. rationale: emotion, story, rhythm, eye trace, 2D plane, 3D space, in that order of priority; Murch does not say all six must be satisfied at once [MurchNFS], [MurchSB]. For fast online video, eye trace may deserve more weight (an editor's opinion) [MurchCrit].
- use when: a cut has competing demands. avoid when: taking the percentages as precise.
- execution: write the competing reasons, resolve in order; where short shots dominate, check eye trace earlier.
- complements: emotion-first-cut-criterion, eye-trace-continuity. conflicts: none.
- evaluation: human.
- support: guidance_only.
- sources: [MurchNFS], [MurchSB], [MurchCrit]. Strength: moderate (the book not read).

### l-cut-for-a-spoken-line
- name: Cover a spoken line by cutting the picture, not the words. category: cutting. kind: established_principle. basis: professional principle.
- purpose: Keep a sentence whole while changing the picture. rationale: in an L-cut the first clip's audio continues under the new visuals; used for dialogue, reactions, montages with voiceover [Vimeo]. Reaction shots also hide a jump cut in the main dialogue [SBReact].
- use when: a talking head runs on, or a line refers to something you can show. avoid when: lip-sync matters on the new picture.
- execution: unlink audio; extend the first clip's audio under the next picture; adjust the overlap by ear.
- complements: sentence-whole-picture-over-voice (existing), cover-a-jump-with-a-cutaway. conflicts: none.
- evaluation: voiceTail (software).
- support: fully_executable (l_cut); partial for B-roll (broll_over_voice: muted, set by themes).
- sources: [Vimeo], [SBReact]. Strength: moderate.

### j-cut-previews-the-next-shot
- name: Let the next sound arrive early. category: cutting. kind: established_principle. basis: professional principle.
- purpose: Build anticipation or introduce a new speaker by letting the next clip's audio start under the current picture. rationale: J-cuts build anticipation, suit opening scenes and scene changes and introducing a new speaker [Vimeo].
- use when: moving to a new place or person. avoid when: audio would confuse (two voices over each other).
- execution: unlink audio; drag the next clip's audio left under the current shot.
- timing: none given [Vimeo].
- complements: l-cut-for-a-spoken-line. conflicts: none.
- evaluation: audio start vs picture start (software if stored).
- support: not_supported. The map lists voiceTail (an L-cut) only. Capability needed: a lead-in for the next shot's sound (for example segments[].voiceHead).
- sources: [Vimeo]. Strength: moderate.

### cover-a-jump-with-a-cutaway
- name: Hide a jump with another picture. category: cutting. kind: established_principle. basis: professional principle.
- purpose: Remove material from a talking take without a visible jump. rationale: the editor cuts to a reaction shot (or other shot) to avoid a jump cut in the main dialogue [SBReact].
- use when: trimming the speaker's take. avoid when: the jump is the style (a vlog style).
- required footage: any relevant cutaway.
- execution: choose the removal; place a relevant picture over the join (see l-cut-for-a-spoken-line); keep the voice continuous.
- complements: punch-in-for-variety (fill slice), l-cut-for-a-spoken-line. conflicts: none.
- evaluation: audiovisual.
- support: partially_executable. broll_over_voice (partial), punch_in (full).
- sources: [SBReact]. Strength: moderate.

### vary-shot-length
- name: Vary lengths; avoid a metronome. category: cutting. kind: creative_preference. basis: professional principle; research on feature films is contested.
- purpose: Make rhythm feel alive. rationale: tempo is a base speed and pacing comes from varying it, holds and rests; uniform patterns bore, using the writing analogy of not all five-word sentences [Hullfish]. Across 295 films, shot-duration fluctuations became more fractal-like (near 1/f) after about 1960, and the authors propose filmmakers shape fluctuations in attention-holding dimensions, with the link to viewers' eye movements and brain activity correlational and acknowledged as speculative [CDB18]. A critic argues the variation arises from alternating scene types and that cutting rates simply increased [Salt]. Sources disagree; do not treat 1/f as a rule.
- use when: any edit longer than ~10 s. avoid when: a beat-driven edit (cuts on the beat), where regularity is the point.
- execution: (1) set a baseline; (2) alternate shorter and longer; (3) put a hold at the feeling.
- complements: pace-from-content, burst-then-hold. conflicts: cuts-on-the-beat when the beat is regular.
- evaluation: spread of segment durations (software).
- support: fully_executable.
- sources: [Hullfish], [CDB18], [Salt]. Strength: moderate (contested).

### hold-wide-shots-longer
- name: Wide shots need more time than close shots. category: cutting. kind: established_principle. basis: research finding observed in films.
- purpose: Give the viewer time to take in a wider picture. rationale: in 24 popular films mean shot length fell from about 8 s (extreme long) to about 2.5 s (extreme close-up), and cluttered wide shots run longer; faces are read faster the larger they are [CA16].
- use when: setting shot length by scale. avoid when: the wide shot is a quick establishing glance.
- execution: classify each segment by scale; start longer for wide, shorter for close.
- timing: figures from feature films [CA16].
- complements: pace-from-content, bigger-face-for-the-feeling. conflicts: energetic-quick-cuts for wide, cluttered footage.
- evaluation: needs scale (audiovisual).
- support: partially_executable (cut_trim_reorder; needs scale).
- sources: [CA16]; also [Cut16] (scale rises and falls within scenes: wide first, closer, then pulling back at the end). Strength: moderate.

### Source additions to existing entries (not new entries)
- cut-on-action: add [MZ11] (action discontinuity had the largest effect on perceived event boundaries; edits that keep action continuous are bridged across breaks in space or time), [SH08] (continuity edits missed more often, about 25%, about a third with motion onset). Strength becomes strong.
- hook-inside-three-seconds: add [TikTok] (3 s content proposition; 6 s hook) and [MetaSMT] (5 s brand and message, secondary).
- end-on-the-payoff, ending-room-to-land: add [BL81] (weak) for "final resolution matters".
- hard-cuts-by-default: add [Cut16] (cuts are nearly all transitions in features; non-cut transitions mark narrative breaks).
- one-hero-hold: add [SBRhythm], [FrameSilence] for the hold-and-silence pairing.
- burst-then-hold: add [Hullfish] (vary tempo, holds and rests).
- sentence-whole-picture-over-voice: add [Vimeo], [SBReact].

---

## 7. Hooks by type

A hook is more than a sentence. Each type below lists the footage, words, text, sound, timing, what it combines with and what it conflicts with. Evidence is thin: the research gives mechanisms (curiosity gap [Loew94], suspense, surprise [BL81], emotional reading of faces [Mobbs06, Calbi17]) and official platform pages give a few windows and styles [TikTok, MetaSMT]. Meta's tips as reported name asking a question, delivering the punchline upfront, and bold visuals as hook styles, and say hooks using both visuals and sound do better [MetaSMT]; TikTok names suspense, surprise and other emotions [TikTok]. The eight-type split is my synthesis of those, not a source's list. I found no measured comparison of hook types on short-form platforms; practitioner hook lists from vendor blogs appeared in searches but I did not open them and do not cite them.

### curiosity-gap-hook (text_hooks)
- kind: creative_preference. basis: research (mechanism) plus hypothesis.
- purpose: Create a gap the video closes. rationale: curiosity comes from a perceived gap in knowledge [Loew94]; suspense, curiosity and surprise are different structures [BL81].
- use when: there is something to reveal. avoid when: the answer is trivial or the video would be bait.
- footage: part of a subject or an unexplained result (not the answer). words: a question or an incomplete claim ("what's inside"). text: the same in 3 to 8 words (existing question-hook is the text form; this entry is the mechanism). sound: a sound that implies the unseen (action sound, sound-of-the-action). timing: lands in the first 3 s (TikTok); the answer arrives before the end.
- combines with: delayed-reveal-with-clues, ending-answers-the-opening, question-hook, sound-of-the-action. conflicts: hero-shot-first when the hero shot gives the answer.
- mistakes: a question the picture already answers; a gap too vague to care about.
- evaluation: text starts by 3 s (software); the answer shot is after the hook (software).
- support: partially_executable (text_slot, text_timing, cut_trim_reorder).
- sources: [Loew94], [BL81], [TikTok]. Strength: moderate for mechanism, weak for type effect.

### problem-hook (spoken_hooks)
- kind: creative_preference. basis: hypothesis (TikTok names "pain point" in fashion tips only in a snippet I did not open; not cited).
- purpose: Name a pain the viewer already feels, so the fix has weight.
- use when: product solves a visible problem. avoid when: it would need to exaggerate.
- footage: the problem, in frame, within the first beat. words: one line naming the problem in the viewer's terms. text: the same line, or a short label. sound: ambient of the problem (a drip, a squeak). timing: line starts at 0 to 1 s; ends before the first cut (see strongest-line-first).
- combines with: problem-solution-shape, demonstration-hook, matched-before-after. conflicts: calm-premium brand tone; emotional-face-hook if faces would be used for the problem.
- mistakes: stating the problem without showing it.
- evaluation: first spoken line time (software if transcript timing exists); human.
- support: partially_executable. Spoken line choice: guidance_only.
- sources: none found for effectiveness. Strength: weak.

### contrarian-hook (spoken_hooks)
- kind: hypothesis. basis: hypothesis; no source found.
- purpose: Open by contradicting a common belief, so the viewer wants to hear the reason.
- use when: the brand has a real, defensible position that differs from the norm. avoid when: the claim cannot be supported on screen; regulated claims.
- footage: the thing contradicting (the proof) or the speaker. words: one sentence "stop doing X"/"X is not what you think". text: optional. sound: voice first. timing: first 3 s; reason follows within the video.
- combines with: authority-hook, demonstration-hook, strongest-line-first. conflicts: calm brand tone; setup-and-payoff if the reveal is the contradiction.
- mistakes: contradicting something nobody believes; no proof.
- evaluation: human.
- support: guidance_only.
- sources: none found. Strength: weak.

### story-hook (spoken_hooks)
- kind: hypothesis. basis: research mechanism (surprise and suspense, BL81) plus hypothesis.
- purpose: Start in the middle of an event. rationale: suspense (outcome postponed) and surprise are story interest sources [BL81].
- use when: a real moment exists. avoid when: the story must be invented.
- footage: the moment of the turn or just before it. words: "so this happened" style opener: first-person past tense (my wording; no source). text: optional. sound: natural sound of the scene. timing: the line starts in the first second.
- combines with: one-turn-anecdote, ending-answers-the-opening. conflicts: no-setup-opening only if "no setup" and story context compete.
- evaluation: human.
- support: guidance_only.
- sources: [BL81]. Strength: weak.

### authority-hook (spoken_hooks)
- kind: hypothesis. basis: hypothesis; no source found.
- purpose: Establish why to listen in a line. 
- use when: a real credential or number exists and it can be shown. avoid when: an invented or unverifiable claim (honesty gate: no invented metrics).
- footage: speaker on camera or the credential in context. words: one line stating the credential or result. text: optional. sound: voice. timing: within 3 s, then move on.
- combines with: contrarian-hook, talking-head-one-take. conflicts: transformation hook when picture-led.
- evaluation: human; the claim must be verifiable.
- support: guidance_only.
- sources: none found. Strength: weak.

### spoken-line-matches-picture (spoken_hooks)
- kind: creative_preference. basis: hypothesis plus platform report.
- purpose: Make the first spoken line and the first picture say one thing. rationale: hooks using both visuals and sound raised purchase-intent likelihood about 1.5x in Meta's analysis as reported [MetaSMT].
- execution: pick the picture that shows what the line says; start the line on the first or second frame; do not show unrelated footage under the hook.
- combines with: all spoken hook types. conflicts: none.
- evaluation: audiovisual.
- support: partially_executable (cut_trim_reorder, caption_style).
- sources: [MetaSMT] (secondary report). Strength: weak to moderate.

### result-first-transformation-hook (visual_hooks)
- kind: creative_preference. basis: professional principle plus hypothesis. Deepens matched-before-after and hero-shot-first; the difference is this one opens on the end state then goes back.
- purpose: Show the end state first and rewind.
- use when: a transformation or a finished product. avoid when: the reveal is the point (use product-reveal).
- footage: the end-state shot at 0-1 s; then the start state. words: optional "here's how". text: optional. sound: sound of the result. timing: end state held about as long as it reads, then cut to the start state (no number).
- combines with: process-bookends, transformation-shape, matched-before-after, end-on-the-payoff. conflicts: delayed-reveal-with-clues.
- evaluation: first and last segments show the result (audiovisual).
- support: partially_executable. cut_trim_reorder.
- sources: [TikTok] (hook early); existing seed entries. Strength: weak.

### demonstration-hook (visual_hooks)
- kind: creative_preference. basis: hypothesis.
- purpose: Open on the action that shows what the thing does.
- use when: a product that does something visible. avoid when: the action takes more than a few seconds to show anything.
- footage: the action in progress, tight (see opener-on-the-action). words: optional. text: "watch this" avoided (no value). sound: action sound. timing: in the first second.
- combines with: demo-steps-held, one-action-shown-whole, sound-of-the-action, problem-hook. conflicts: curiosity-gap-hook if the action reveals the answer.
- evaluation: audiovisual.
- support: partially_executable.
- sources: [MetaSMT] (bold visuals, hook with visuals and sound). Strength: weak.

### emotional-face-hook (visual_hooks)
- kind: hypothesis. basis: research mechanism plus hypothesis.
- purpose: Open on a face showing a feeling, then explain.
- rationale: viewers read larger faces faster [CA16], and the shot before a face affects how it reads [Mobbs06, Calbi17].
- use when: a real reaction exists. avoid when: staged or when the face cannot be shown (consent).
- footage: close face at 0 s. words: a line that names or explains the reaction after one beat. text: none. sound: the person's sound or a held silence. timing: hold past the peak (see hold-the-feeling-moment).
- combines with: reaction-shot-carries-the-feeling, silence-at-the-feeling. conflicts: energetic-quick-cuts.
- evaluation: audiovisual.
- support: partially_executable (cut_trim_reorder, punch_in).
- sources: [CA16], [Mobbs06], [Calbi17], [TikTok] (emotions as hook). Strength: weak.

### hook-works-without-sound (visual_hooks)
- kind: platform_recommendation. basis: platform guidance.
- purpose: The hook reads when sound is off.
- rationale: TikTok says to use captions or text overlays to give context [TikTok]. Meta's tip pushes sound-on creative [MetaSMT]; both are needed: do not assume either.
- execution: caption or text line carries the proposition; picture alone carries the subject.
- combines with: text-states-the-proposition. 
- support: fully_executable (caption_style, text_slot, text_timing).
- sources: [TikTok], [MetaSMT]. Strength: moderate.

### text-states-the-proposition (text_hooks)
- kind: platform_recommendation. basis: platform guidance.
- purpose: One line of text says what the video offers. rationale: [TikTok] says to use text to give context; its figure of about 5-10 words per second is a reading-speed note, not a count for hooks (the page's wording); keep hooks to a few words (see short-text-lines).
- use when: the picture alone is ambiguous. avoid when: the picture is already clear (it repeats).
- execution: text at 0 to 1 s in the top or middle slot clear of the face; replaced when the payoff starts.
- timing: appears at start; readable duration (see text-time-to-read).
- combines with: curiosity-gap-hook, hook-works-without-sound. conflicts: no-automatic-opening-headline unless the customer or brand asks.
- evaluation: text at <= 1 s (software).
- support: fully_executable (text_slot, text_timing).
- sources: [TikTok]. Strength: moderate.

### text-adds-what-picture-lacks (text_hooks)
- kind: hypothesis. basis: hypothesis.
- purpose: Text carries information the picture does not (a number, a place, a premise).
- execution: write the line after choosing the picture; remove a line that describes what is seen.
- combines with: pov-premise-line. conflicts: none.
- evaluation: human.
- support: guidance_only.
- sources: none found. Strength: weak.

### text-hook-replaced-at-the-payoff (text_hooks)
- kind: hypothesis. basis: hypothesis; the capability map's text_follows_shot is none, so the removal is by time.
- purpose: Clear the hook text before the payoff so it does not compete.
- execution: end the hook line before the payoff segment starts.
- support: partially_executable: text_timing; text does not follow its shot if shots move (text_follows_shot none).
- sources: none found. Strength: weak.

---

## 8. Combinations

Each is my synthesis of the sourced parts above unless stated.

**C1 Result first with a question.** hero-shot-first (picture, 0 s) + question-hook (text, by 1 s) + sound-of-the-action (sound) + ending-answers-the-opening (last beat). Works for finished products with a "how". Conflicts if the hero shot answers the question: choose a partial view, or drop the question. Adapt: calm brand uses a held shot and a quieter line.

**C2 Open loop.** curiosity-gap-hook + delayed-reveal-with-clues + one-hero-hold + end-on-the-payoff. Works when a reveal exists. Members conflict with hero-shot-first and with a stated answer in the proposition. Adapt: shorten clues for 15 s videos.

**C3 Problem to proof.** problem-hook + problem-solution-shape + demonstration-hook/demo-steps-held + matched-before-after. Works for services with visible fixes. Conflict: calm tone; emotional-face-hook.

**C4 A feeling held.** emotional-face-hook + reaction-shot-carries-the-feeling + hold-the-feeling-moment + silence-at-the-feeling + l-cut-carries-feeling-over + restrained-transitions-for-feeling. Works for reactions and quiet closings. Conflicts: energetic-quick-cuts, edit-rate-raises-arousal.

**C5 Transformation.** result-first-transformation-hook + transformation-shape + matched-before-after + speed-up-toward-the-climax + end-on-the-payoff. Conflicts: product-reveal.

**C6 Fast, then hold.** vary-shot-length + burst-then-hold + speed-up-toward-the-climax + one-hero-hold + re-hook-at-the-lull. Works for 20-60 s explainers. Conflict: calm-premium-long-shots.

**C7 Talking head with authority.** authority-hook + contrarian-hook (optional) + strongest-line-first + l-cut-for-a-spoken-line + cover-a-jump-with-a-cutaway + text-states-the-proposition. Works for one person to camera; conflict with visually led hooks.

Rule for hook sets: pick one hook type per video; combine it with picture, sound and text parts that say the same thing, not two hook types that make competing promises.

---

## 9. Curriculum chapter outline (internal documentation)

1. **How viewers watch an edit.** Viewers follow attention, not the cut. Cuts joining two views of one scene often go unnoticed (about 25%, about a third with motion onset) because viewers follow the story [SH08]; attention is central to continuity [Smith12]; viewers segment video into events and update a model at boundaries [Zacks07]; action discontinuity matters most [MZ11]. Practical consequence: decide whether a cut should vanish or be felt.
2. **Emotion first, then the rest.** Murch's priority order [MurchNFS, MurchSB]; the Kuleshov effect, supported in lab studies with limits [Mobbs06, Calbi17, SBKule]; reaction shots [SBReact]; face size and clutter [CA16]. State plainly: the percentages are opinion; the Kuleshov effect is real but modest and strongest with arousing context.
3. **Rhythm and pace.** Tempo versus pacing [Hullfish]; baseline and break [SBRhythm]; rhythm types [Pearlman]; shot length by scale [CA16]; shots shortest at climax in features [Cut16]; 1/f debate [CDB18, Salt]. Short-form needs its own measurements (existing short-form-average-cut).
4. **Story shapes for 15 to 60 seconds.** Promise and payoff, problem and fix, transformation, process, anecdote with one turn, list. Curiosity [Loew94], suspense and surprise [BL81]. Four-act structure in features is real in statistics [CBD11, Cut16] but a 30 second video is one act: pick one shape.
5. **Sound and silence at the moment.** L-cut and J-cut [Vimeo]; silence as contrast [FrameSilence, LAFilm]; density and clarity [MurchDense].
6. **Hooks.** What the first seconds must do [TikTok, MetaSMT]; hook parts (picture, words, text, sound, timing) and types; honesty gate.
7. **Retention structure.** Opening, re-hook, payoff, ending; mostly hypothesis; platform numbers elsewhere.
8. **How much to trust each source.** Research on features and TV is not research on short-form social video; label each choice as finding, principle or hypothesis.

---

## 10. Gaps

**Decisions I could not source**
- Emotion: how music mood changes the reading of a scene (the Boltz 2001 paper would not open); music choice for feeling: no source verified. The Barratt et al. 2016 replication also did not open (Kuleshov evidence therefore rests on Mobbs06 and Calbi17 only, and Calbi17 found effects only for fearful context on dimensional ratings).
- Retention: re-hook timing, loop endings, ideal length per idea, peak-end weighting (Kahneman et al. 1993 would not open): no verified source. No measured comparison of hook types in short-form.
- Zeigarnik / open loops as memory: contested; not used.
- Gaze and motion/faces (Mital et al. 2011; Smith12 full text): not read, so "faces and motion pull the eye" is not recorded as a finding.
- Spoken hooks: delivery pace, the first-breath trim: no source.
- Visual hooks: motion in frame 1, contrast: no source beyond the platform pages.
- Match cuts, jump-cut conventions, cutaway selection, J-cut timing: no timing numbers from any source.
- Text hooks: placement beyond the safe zone and reading time are in other workstreams.

**Capabilities the editor lacks (implementation backlog)**
- J-cut (next shot's sound leading in): `segments[].voiceHead` or equivalent. Map lists only voiceTail.
- Music level keyed to time (dip at a moment) and a marked "silent beat".
- Short shots under 0.8 s (short_shot: none) limit bursts.
- Text that follows its shot (text_follows_shot: none).
- Clip labels: payoff, problem, reaction, reveal, scale, face size, subject position (needed for every storytelling, emotion and attention check marked audiovisual).
- Speed ramp and beat sync remain `verify`.
- Event-boundary detection.

**Contested between sources**
- Cutting rate and attention: Lang00 (more edits, more arousal and memory, TV) against calm and premium holds; CDB18 (1/f) against Salt (alternating scene types, rising cut rates).
- Murch's weights: StudioBinder and NoFilmSchool report them; MurchCrit argues eye trace deserves more weight for fast online video.
- Platform windows: TikTok 3 s and 6 s; Meta 5 s (secondary report).
- Kuleshov: lab support is real but modest and context-dependent [Mobbs06, Calbi17]; StudioBinder presents it as established [SBKule].

---

## Five-line summary
1. 47 techniques: storytelling 9, emotion 8, attention 6, retention 5, cutting 6 (plus 7 source additions to existing entries), visual hooks 4, spoken hooks 5, text hooks 4; 7 combinations; 8 curriculum chapters.
2. Emotion and attention now have research and professional sources (Murch, Kuleshov studies, Zacks, Smith, Cutting and colleagues), each marked finding, principle or hypothesis; strength is mostly moderate or weak for short-form.
3. Hook types are my synthesis; only the mechanisms and platform windows are sourced; contrarian, authority, problem and story hooks have no measured source. The hook-type entries are compressed: fields I could not source say so or are omitted.
4. Papers that would not open (Boltz, Kahneman, Barratt, Ghibellini and Meier, Mital, Reagan full text) are not cited as support.
5. Main implementation gaps: J-cut, timed music dips, sub-0.8 s shots, text anchored to shots, clip labels for payoff, reaction, face size and subject position.
