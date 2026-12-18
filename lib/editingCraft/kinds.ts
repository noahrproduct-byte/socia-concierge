// How a professional edits each kind of social video, in one table that every creative step reads (Noah, 2026-12-18:
// SOCIA "has to have a generalized knowledge and expertise when it comes to social media editing", not a fix per
// video). Until now only the cut planner was told anything about the kind of video; the graphics, the animation and
// the check of the finished video did not know whether they were looking at a recipe, a joke or a tutorial.
//
// Not a fourth list of kinds beside the others: each entry names the content formats (editingKnowledge/style.ts), the
// editing style (profiles.ts) and the house genres (houseStyle.ts) it goes with, so those keep their jobs.
// `from` says what an entry rests on: techniques of the editing library by id, and Reels of the 2026-12-13 study by
// number (docs/video-editing/reel-research-2026-12-13, PR #605). Those are what editors do, seen; never why a video did
// well. A line that is only SOCIA's judgement belongs in `judgement`. Pure.
import type { ContentFormat } from "@/lib/editingKnowledge/style";
import type { HouseGenre } from "@/lib/studioClips/houseStyle";
import type { EditStyleId } from "@/lib/studioClips/profiles";

/** What the viewer stays for. It decides more than the subject does: a chef telling a story is words, not food. */
export const CARRIERS = {
  words: "what is said",
  action: "the thing being done",
  result: "the result or the change",
  place: "the place",
  joke: "the joke",
  feeling: "the mood or the feeling",
} as const;
export type Carrier = keyof typeof CARRIERS;

export type Kind = {
  label: string;
  /** how to tell it from the others, from the footage and the request */
  tell: string;
  /** what the video has to do for the viewer */
  job: string;
  story: string;
  cut: string;
  text: string;
  graphics: string;
  sound: string;
  /** what a professional would be embarrassed by in this kind: the check of the finished video looks for these */
  faults: readonly string[];
  carrier: Carrier;
  formats: readonly ContentFormat[];
  style: EditStyleId;
  genres: readonly HouseGenre[];
  from: { techniques: readonly string[]; reels: readonly number[] };
  /** set where part of the entry is SOCIA's own judgement, not yet seen in a study */
  judgement?: string;
};

export const KINDS = {
  advice: {
    label: "Advice or opinion to camera",
    tell: "one person talks to the lens to make a point, give tips or argue something",
    job: "land one idea the viewer can repeat",
    story: "Open on the strongest claim, already mid-thought. One idea. Each point adds something new. End on the line that tells the viewer what to do or to remember, whole.",
    cut: "Cut between whole sentences, tighten pauses, keep the pause that sets up a point. Other footage only where it shows what is being said.",
    text: "Captions carry it: short pages in step with the voice, clear of the face. At most one held title. Never a title that repeats the caption under it.",
    graphics: "A few, each acting out the exact thing named: the number, the object, the list as it builds. Beside or above the face, never over it. A strong line straight to the lens stays clean.",
    sound: "The voice leads. Music without lyrics, low under speech, or none.",
    faults: ["opening on a greeting or an introduction instead of the point", "the line that says what to do, and how, cut out or cut short", "the same point made twice", "a long stretch of one unchanged framing with nothing new to look at", "a graphic that only repeats the caption"],
    carrier: "words", formats: ["talking_head", "educational"], style: "talking", genres: ["talking_head_reel"],
    from: { techniques: ["strongest-line-first", "no-setup-opening", "cut-on-the-thought", "one-idea-per-video", "kinetic-type-follows-the-speech", "ending-answers-the-opening"], reels: [6, 10, 57, 89] },
  },
  founder_ad: {
    label: "A founder or business selling",
    tell: "someone from the business presents what it sells, or the request calls it an ad or a promo",
    job: "make one person recognise their problem, believe the answer and know the next step",
    story: "Name the viewer's problem or the result first, then the product as the answer, then proof it is real, then one ask, once.",
    cut: "Talking shots for what has to be believed, the product or the work on screen for everything that can be shown. Change the picture as the argument turns.",
    text: "Captions, the product's name spelled right when it is first said, and the offer exactly as given, once.",
    graphics: "Designed moments at the turns: the problem, the name, what it does, the offer. Fill the frame when the footage is covered: one clear idea built as it is said, never a small icon on an empty field.",
    sound: "The voice leads. Music may lift at the turn from problem to answer.",
    faults: ["the product never shown or named too late", "the offer or the ask said or shown more than once", "a claim, price or result that was not given", "an ending card in a different style from the rest", "a large empty background with a small graphic on it"],
    carrier: "words", formats: ["promotional", "talking_head"], style: "talking", genres: ["talking_head_reel"],
    from: { techniques: ["problem-solution-shape", "problem-to-proof", "brand-presence-early-but-capped", "proof-placement", "offer-and-link-handoff", "show-product-more-than-once"], reels: [36, 73, 74] },
  },
  tutorial: {
    label: "How-to or lesson",
    tell: "the viewer is shown or told how to do something, step by step",
    job: "let the viewer do it after one watch",
    story: "The finished result or the mistake first, then the steps in order, each one whole, then the result again.",
    cut: "One step a shot, held until what changed can be seen. No step skipped or out of order. Cut the waiting, not the action.",
    text: "Name each step or ingredient as it happens and take the label off with it. A few words. Enough time to read it.",
    graphics: "Useful ones: a mark on the part that matters, a count of steps for four steps or more, a figure as it is said. The hands and the thing stay visible.",
    sound: "The voice, or the sound of the work. Steps never race the music.",
    faults: ["a step that can't be followed from what is shown", "a label for another step than the one on screen", "a text that leaves before it can be read", "the result never shown"],
    carrier: "words", formats: ["educational"], style: "demo", genres: [],
    from: { techniques: ["demo-steps-held", "show-cause-before-effect", "callout-or-zoom-to-explain", "reading-rate-budget", "give-the-viewer-what-they-need-before-they-ask"], reels: [2, 52, 65, 75, 89] },
  },
  screen_demo: {
    label: "App, website or software on screen",
    tell: "screen recordings or a phone or laptop screen are the footage",
    job: "show what it does for someone, not every feature",
    story: "The result or the annoying old way first, then the few taps that get there, then the result.",
    cut: "Zoom to the part being used and hold it until it is understood. Speed up typing and loading. One feature at a time.",
    text: "What the viewer gets, not the button's name. Keep it off the part of the screen being used.",
    graphics: "Point, zoom or frame the part that matters. Show the screen whole inside a frame when a crop would lose it. Never draw an interface that is not the real one.",
    sound: "The voice leads, small clicks only where something is really clicked.",
    faults: ["the screen too small to read on a phone", "text over the part being shown", "waiting, scrolling or typing at normal speed", "an invented screen, number or result"],
    carrier: "result", formats: ["product_demo", "educational"], style: "demo", genres: ["saas_demo"],
    from: { techniques: ["screen-recording-clean-then-guide", "screen-demo-zoom-fade", "callout-or-zoom-to-explain", "demonstration-hook"], reels: [2, 8, 12, 74, 75] },
  },
  product: {
    label: "A product to look at or use",
    tell: "a physical product is the subject: worn, held, used, compared or revealed",
    job: "make the viewer want to hold it, and understand one thing it does",
    story: "The product doing its best trick first, then how it works or what it is like up close, then the whole thing again.",
    cut: "Hands using it, one feature a shot. Mix close details with one clear look at the whole. Hold the best look.",
    text: "Few: its name, or a feature as it is used. A choice between two is labelled the same way on both.",
    graphics: "Rarely. A feature's name beside it, a price that was given. The product is the graphic: never cover it.",
    sound: "The real sound of it in use, then music.",
    faults: ["the product never seen clearly and whole", "a detail shot so short it can't be made out", "text or graphics over the product", "a feature or price that was not given"],
    carrier: "action", formats: ["product_demo", "promotional"], style: "demo", genres: ["product_ab"],
    from: { techniques: ["product-demo-in-use", "product-reveal", "product-a-or-b", "show-product-more-than-once"], reels: [36, 67, 73, 87] },
  },
  review: {
    label: "A customer or creator review",
    tell: "someone who uses a thing says what they think of it, filmed like a friend would",
    job: "be believed",
    story: "The doubt or the result in their own words, what happened, what they would tell a friend.",
    cut: "Keep it close to how it was filmed: whole sentences and their real pauses. Their voice runs unbroken; the picture goes to the thing they talk about while they talk about it, then back to them.",
    text: "Plain captions. Their words exactly, never made stronger.",
    graphics: "Almost none. Real proof when it was given: a before photo, a screenshot. Polish costs belief.",
    sound: "Their voice as recorded, cleaned but not studio.",
    faults: ["their words changed, shortened into another meaning or made stronger", "slick effects that make it look like an ad", "the thing they talk about never shown"],
    carrier: "words", formats: ["ugc"], style: "talking", genres: ["talking_head_reel"],
    from: { techniques: ["testimonial-customer-voice", "social-native-vs-polished", "edit-captions-by-deletion-not-rewording"], reels: [71, 72, 73] },
  },
  conversation: {
    label: "Interview, podcast or conversation",
    tell: "two or more people talk to each other, or someone answers questions",
    job: "make one exchange land without the rest of the talk",
    story: "Open on the line that makes people lean in, then only the context it needs, then the answer whole. End on the reaction or the last word.",
    cut: "Cut to who is talking, or to the face reacting. Never cut an answer so it means something else.",
    text: "Captions at the speed of the talk, gone in the pauses. Who is speaking must be clear. A name once, when they first appear.",
    graphics: "Few: a picture of the person, place or thing named. The faces are the show.",
    sound: "Voices even with each other. Music only under, or none.",
    faults: ["an answer cut so its meaning changes", "a reaction or silence that mattered taken out", "not clear who is speaking", "starting before the viewer can know what it is about"],
    carrier: "words", formats: ["talking_head", "documentary"], style: "talking", genres: ["talking_head_reel"],
    from: { techniques: ["non-speech-sound-and-speakers", "reaction-shot-carries-the-feeling", "j-cut-leads-the-next-shot", "l-cut-voice-carries-over"], reels: [10, 41, 57] },
  },
  story: {
    label: "A true story or short documentary",
    tell: "something that happened is told, by a voice or by the footage, with a beginning and a turn",
    job: "make the viewer need to know how it ends",
    story: "Start at the moment of most doubt, not at the beginning. One turn. Let the feeling sit before moving on. End on what changed.",
    cut: "Show the thing while the voice tells it. Hold on faces and silences. Slower at the feeling, never evenly paced.",
    text: "A name, place or date when it first matters. Captions if someone talks.",
    graphics: "Only what helps follow it: a map, a date, a real photo or headline that was given. Nothing playful over something serious.",
    sound: "The voice and the place. Music follows the feeling and leaves room at the hardest moment.",
    faults: ["the turn given away or missed", "a joke effect on a serious moment", "a fact, date or quote that was not given", "the ending cut before it lands"],
    carrier: "feeling", formats: ["documentary", "talking_head"], style: "calm", genres: ["two_act_story"],
    from: { techniques: ["one-turn-anecdote", "story-hook", "hold-the-feeling-moment", "silence-at-the-feeling", "restrained-transitions-for-feeling"], reels: [33, 38, 39] },
  },
  food: {
    label: "Food or drink",
    tell: "a dish, a drink or a kitchen is the subject",
    job: "make the viewer hungry",
    story: "The best bite, pull or pour first. Then the making in the order it happens, or a few dishes one after another. The finished dish again.",
    cut: "Cut on the action: the pull, the slice, the pour, the flame. One satisfying action is shown whole. Close, then closer.",
    text: "None or one or two lines. Name dishes only in a menu run. Recipe steps get short labels.",
    graphics: "None on the food. The place or the ask at the end at most.",
    sound: "The sizzle, the crunch, the knife: louder than the music while it happens.",
    faults: ["the dish never seen finished and clean", "a satisfying action cut before it ends", "text or graphics over the food", "a dark, cold or grey look on the food"],
    carrier: "action", formats: ["restaurant"], style: "process", genres: ["food_reel", "food_reel_text_led", "two_act_story"],
    from: { techniques: ["hero-shot-first", "one-action-shown-whole", "sound-of-the-action", "two-text-moments-at-most", "process-bookends"], reels: [44, 46, 64, 65, 66] },
  },
  process: {
    label: "Work being done: craft, cleaning, packing, treatment",
    tell: "hands or tools do a job from start to finish and nobody needs to explain it",
    job: "be satisfying to watch to the end",
    story: "A glimpse of the result or the worst of the mess, then the work in order, then the finished thing held.",
    cut: "Keep takes long when the work itself is the pleasure, speed up what repeats, never skip the moment it changes. Tighten toward the end.",
    text: "Often none. A true time or number can open it. A step name only if the step isn't clear.",
    graphics: "None, or a clock when the time is the point and it is real.",
    sound: "The real sound of the work first. Music quiet or absent.",
    faults: ["the finished thing missing or rushed", "jumps inside one continuous action", "text on work that explains itself", "a made up time or number"],
    carrier: "action", formats: ["behind_the_scenes"], style: "process", genres: ["two_act_story"],
    from: { techniques: ["one-action-shown-whole", "process-bookends", "speed-up-toward-the-climax", "payoff-placement"], reels: [60, 67, 68, 83, 84] },
  },
  before_after: {
    label: "Before and after",
    tell: "the same thing is seen in two states: a room, a car, hair, a body, a garden",
    job: "make the change feel bigger than words could",
    story: "The before long enough to take in, or the after first as a promise. One clear change. The after held longest.",
    cut: "The same framing on both sides of the cut, so only the thing changes. One hard cut on the change.",
    text: "The same short label in the same place on both, or none.",
    graphics: "None over the change. At most a side by side at the end.",
    sound: "A change in the sound or the music on the cut.",
    faults: ["the two shots framed so differently the change can't be compared", "the after shown for less time than the before", "different light or colour used to fake the change", "labels swapped, or in different places"],
    carrier: "result", formats: ["promotional", "behind_the_scenes"], style: "process", genres: ["before_after_match"],
    from: { techniques: ["matched-before-after", "transformation-shape", "result-first-transformation-hook", "match-cut-on-a-real-match"], reels: [56, 58, 71] },
  },
  place: {
    label: "A place to visit, stay or buy",
    tell: "rooms, a venue, a property or a destination is the subject",
    job: "make the viewer feel they are there",
    story: "The best view or a walk in first, then through it the way a visitor would go, ending on the moment they would stay for.",
    cut: "Move one way through the space. Hold wide shots longer than details. No random order of rooms.",
    text: "The place's name and where it is. A price or size only when given. Small and out of the view.",
    graphics: "Very few. A title set in the empty part of the picture.",
    sound: "The place itself: the room, the water, the street. Music sets the mood.",
    faults: ["rooms in an order nobody would walk", "a wide shot too short to take in", "shaky or tilted shots left long", "never saying or showing what or where it is"],
    carrier: "place", formats: ["cinematic", "promotional"], style: "calm", genres: [],
    from: { techniques: ["hold-wide-shots-longer", "keep-screen-direction", "ambience-keeps-the-place", "subject-and-text-share-the-frame"], reels: [24, 26, 28, 63, 93] },
  },
  skit: {
    label: "A joke, skit or point of view",
    tell: "people act out a situation, or the camera plays a person in it",
    job: "get to the laugh",
    story: "The premise in the first second, the turn, the laugh, out. Nothing after the laugh.",
    cut: "Few cuts. Keep the pause before the punchline and the face after it. End right after the reaction.",
    text: "One line that states the premise and stays. Never write the punchline.",
    graphics: "None, unless the graphic is the joke.",
    sound: "The voices and the silence. A sound effect only if it is the joke.",
    faults: ["the premise not clear in the first seconds", "the punchline written on screen or explained", "the pause or the reaction cut out", "carrying on after the laugh"],
    carrier: "joke", formats: ["pov"], style: "process", genres: ["one_take_skit"],
    from: { techniques: ["one-take-skit", "pov-premise-line", "reaction-shot-carries-the-feeling"], reels: [77, 78, 79, 88, 90, 92] },
  },
  day: {
    label: "A day, a routine or behind the scenes",
    tell: "many moments of one day, shift or job, usually with no one explaining",
    job: "let the viewer live it for a few seconds",
    story: "Start where the day starts, or on its busiest moment. Real order. End on the calm after it, or the result.",
    cut: "Quick where it is busy, longer where it is calm. Mix wide, hands and faces. No two shots alike in a row.",
    text: "A time or a few words per part, changing with the cut. Times only when real.",
    graphics: "None beyond that text.",
    sound: "Music carries it, with the real sounds at the best moments.",
    faults: ["every shot the same length", "moments in an order that makes no sense", "times or facts that were made up", "shots where nothing happens"],
    carrier: "action", formats: ["behind_the_scenes", "ugc"], style: "energetic", genres: ["two_act_story"],
    from: { techniques: ["day-in-the-life-sequence", "vary-shot-length", "shot-size-variety-in-sequence", "pace-from-content"], reels: [69, 70, 81] },
  },
  energy: {
    label: "Sport, event or high energy",
    tell: "people moving fast, a crowd, a match, a workout or a party",
    job: "raise the pulse and pay it off",
    story: "The peak for a second, then build back up to it, then hold the biggest moment.",
    cut: "Cut on impact and on the beat when there is one. Faster as it builds, then one long hold. Keep movement going the same way across cuts.",
    text: "Little: the event, the score or the name, if given.",
    graphics: "Few and quick: a score, a name. Never over the action.",
    sound: "Music drives. Let the crowd, the hit or the whistle through.",
    faults: ["the best moment too short or missing", "the same speed all the way through", "cuts that skip the hit itself", "so many effects the action can't be followed"],
    carrier: "action", formats: ["cinematic"], style: "energetic", genres: ["sports_montage"],
    from: { techniques: ["sports-montage-build", "burst-then-hold", "fast-then-hold", "build-to-the-reveal", "flash-rate-limit"], reels: [] },
    judgement: "No Reel of the study is one of these: this rests on the library and on SOCIA's own judgement.",
  },
  mood: {
    label: "Cinematic or mood piece",
    tell: "beautiful shots with little or no speech, made to feel something",
    job: "leave one feeling",
    story: "One feeling that grows. Start close or mysterious, open up, end on the most beautiful frame.",
    cut: "Long, steady shots. Let movement in one lead into the next. Cut or dissolve with the music's phrases.",
    text: "None, or a few words set with room around them.",
    graphics: "None.",
    sound: "One piece of music or the place. Space matters as much as sound.",
    faults: ["shots that don't belong to the same world in light or colour", "busy text or graphics over the picture", "quick cuts with no reason", "ending in the middle of a movement"],
    carrier: "feeling", formats: ["cinematic"], style: "calm", genres: [],
    from: { techniques: ["calm-premium-long-shots", "look-serves-the-brand-mood", "match-shots-to-a-home-base", "slow-push-or-hold"], reels: [61, 80, 91, 93] },
  },
} as const satisfies Record<string, Kind>;

export type KindId = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as KindId[];
export const isKind = (v: unknown): v is KindId => typeof v === "string" && Object.hasOwn(KINDS, v);
export const isCarrier = (v: unknown): v is Carrier => typeof v === "string" && Object.hasOwn(CARRIERS, v);
