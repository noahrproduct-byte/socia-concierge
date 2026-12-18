// Eight kinds of social video as cut requests: footage described as SOCIA's own cards describe it, the words said with
// their times, and a plain request. Written stand-ins, no customer's footage. They show whether the editor edits each
// kind its own way (lib/editingCraft), and are read by kinds.cases.test.ts and the trial in docs/plans/editing-expertise-2026-12-18.md.
import type { AccountContext, ClipInput } from "../analysis";
import type { ClipCard, Transcript } from "../types";

type Shot = { name: string; sec: number; shows: string; where: string; does: string; people?: ClipCard["people"]; say?: [number, string][]; moments: [number, number, string, "strong" | "good" | "weak"][] };
export type KindCase = { id: string; /** what a person would call it */ expect: string[]; asked: string; niche: string; shots: Shot[] };

const said = (lines: [number, string][]): Transcript => {
  const words = lines.flatMap(([at, text]) => text.split(" ").map((w, i) => ({ text: w, startMs: Math.round((at + i * 0.31) * 1000), endMs: Math.round((at + i * 0.31 + 0.27) * 1000), confidence: 0.95 })));
  return { provider: "test", language: "en", text: lines.map((l) => l[1]).join(" "), words, durationMs: words.at(-1)!.endMs, createdAt: "2026-12-18T00:00:00.000Z" };
};
export const clipsOf = (c: KindCase): ClipInput[] => c.shots.map((s, i) => ({
  id: `${c.id}-${i + 1}`, position: i + 1, name: s.name, durationSec: s.sec, recordedAt: null, facts: null, frames: [], transcript: s.say ? said(s.say) : null,
  card: { subject: s.shows, setting: s.where, action: s.does, people: s.people ?? "none", moments: s.moments.map(([start, end, label, strength]) => ({ start, end, label, strength, why: label, sound: Boolean(s.say) })), speech: { present: Boolean(s.say), summary: s.say ? s.say.map((l) => l[1]).join(" ").slice(0, 160) : "", hookLine: s.say?.[0][1] ?? null }, quality: { visual: "ok", audio: s.say ? "ok" : "quiet", notes: [] }, tags: [], openerCandidate: i === 0, model: "test", createdAt: "2026-12-18T00:00:00.000Z" },
}));
export const acctOf = (c: KindCase): AccountContext => ({ niche: c.niche, location: null, goals: null, brand: null, ownerId: "u-test", learned: null, playbook: null, audio: null });

export const KIND_CASES: KindCase[] = [
  { id: "advice", expect: ["advice"], niche: "physiotherapist", asked: "Make a reel from this about why your lower back hurts when you sit.", shots: [
    { name: "talk.mov", sec: 34, shows: "a physiotherapist facing the camera", where: "a treatment room", does: "talking to the camera", people: "one", moments: [[0.5, 6, "the opening claim", "strong"], [13, 24, "the hip stretch explained", "strong"], [26, 33, "what to do tonight", "good"]], say: [[0.5, "Okay so um hi everyone today I want to talk about backs."], [5.2, "Your back does not hurt because your chair is bad."], [9.2, "It hurts because your hips have been folded for six hours."], [13.8, "When you sit the muscle at the front of your hip gets short and it pulls on your lower back."], [20.2, "So stand up put one knee on the floor and push your hips forward."], [25.2, "You should feel it right here at the front."], [28.6, "Thirty seconds each side tonight and tell me how you sleep."]] },
    { name: "desk.mov", sec: 9, shows: "a person hunched at a desk from the side", where: "an office", does: "sitting and typing", people: "one", moments: [[1, 8, "hips folded in the chair, seen from the side", "good"]] },
    { name: "stretch.mov", sec: 12, shows: "a person in a half kneeling hip stretch", where: "a treatment room floor", does: "kneels, then pushes the hips forward and holds", people: "one", moments: [[1, 4, "one knee goes down", "good"], [4, 10, "hips push forward and hold", "strong"]] },
  ] },
  { id: "skit", expect: ["skit"], niche: "pizza shop", asked: "funny one, when the customer says theyre not that hungry", shots: [
    { name: "bit.mov", sec: 16, shows: "a cashier and a customer at a counter", where: "a pizza shop counter", does: "the customer orders, the cashier stares, then slides over four boxes", people: "several", moments: [[0.4, 7, "the order", "good"], [7, 11.5, "the cashier stares in silence", "strong"], [11.5, 15.5, "four boxes slide across the counter", "strong"]], say: [[0.4, "I'm honestly not that hungry."], [3.0, "Maybe just like one slice."], [5.6, "Actually what are you having?"], [13.4, "So the usual."]] },
    { name: "boxes.mov", sec: 5, shows: "four pizza boxes stacked on a counter", where: "a pizza shop", does: "sits there, steam rising", moments: [[0.5, 4, "the stack of boxes", "good"]] },
  ] },
  { id: "demo", expect: ["screen_demo"], niche: "booking software", asked: "show how fast you can block off a holiday in our app", shots: [
    { name: "screen.mov", sec: 31, shows: "a calendar app on a computer screen", where: "a screen recording", does: "opens the calendar, waits for it to load, drags across a week, picks Holiday, saves", moments: [[3, 7, "the calendar opens", "good"], [7, 12, "loading, nothing moves", "weak"], [12, 19, "the pointer drags across a week and it turns grey", "strong"], [19, 24, "Holiday is picked in a menu", "good"], [24, 30, "the week shows Closed for holiday", "strong"]], say: [[1, "Say you are closing for a week in July."], [12.2, "Drag across the days."], [19.4, "Pick holiday."], [24.5, "And nobody can book you that week."]] },
  ] },
  { id: "food", expect: ["food", "process"], niche: "bakery", asked: "cinnamon rolls, make people want one", shots: [
    { name: "roll.mov", sec: 11, shows: "hands rolling dough covered in cinnamon sugar", where: "a bakery table", does: "rolls the sheet up tight", moments: [[2, 9, "the sheet rolls up", "strong"]] },
    { name: "cut.mov", sec: 8, shows: "a thread cutting a dough log into rolls", where: "a bakery table", does: "a thread pulls through and a roll falls open", moments: [[1, 3, "thread pulls through", "strong"], [4, 7, "the spiral falls open", "strong"]] },
    { name: "icing.mov", sec: 10, shows: "warm cinnamon rolls in a tray", where: "a bakery counter", does: "icing is poured over and runs down the sides", moments: [[1, 8, "icing runs down the sides", "strong"]] },
    { name: "pull.mov", sec: 7, shows: "a hand and a cinnamon roll", where: "a bakery counter", does: "pulls one roll out, strands of icing stretch", people: "one", moments: [[1, 6, "the roll pulls apart", "strong"]] },
    { name: "oven.mov", sec: 14, shows: "a closed oven door", where: "a bakery", does: "nothing moves behind the glass", moments: [[0, 14, "the oven door", "weak"]] },
  ] },
  { id: "change", expect: ["before_after"], niche: "driveway cleaning", asked: "before and after of this driveway", shots: [
    { name: "before.mov", sec: 8, shows: "a black, mossy driveway", where: "in front of a house, from the gate", does: "slow pan over the dirt", moments: [[1, 7, "the whole driveway, black with moss", "strong"]] },
    { name: "wash.mov", sec: 42, shows: "a pressure washer on concrete", where: "the same driveway", does: "clean stripes appear one after another", moments: [[3, 12, "the first clean stripe beside the black", "strong"], [20, 34, "stripe after stripe", "good"]] },
    { name: "after.mov", sec: 9, shows: "the same driveway, pale and clean", where: "in front of the house, from the gate", does: "slow pan", moments: [[1, 8, "the whole driveway, clean", "strong"]] },
  ] },
  { id: "review", expect: ["review"], niche: "dog groomer", asked: "Post this customer review", shots: [
    { name: "customer.mov", sec: 27, shows: "a customer holding a small white dog", where: "outside a grooming shop", does: "talking to someone beside the camera", people: "one", moments: [[8, 16, "the fear and what changed", "strong"], [18, 26, "the dog licks their chin", "strong"]], say: [[0.6, "Is it on? Okay."], [2.6, "So Biscuit was attacked at the last place we went."], [6.8, "Since then I could not even get a brush near him."], [11.2, "They sat on the floor with him for an hour before they touched him."], [16.6, "An hour."], [19.0, "Look at him now he fell asleep in the bath."]] },
    { name: "bath.mov", sec: 10, shows: "a small white dog in a bath", where: "a grooming shop", does: "its eyes close while a hand rinses it", moments: [[2, 9, "the dog falls asleep in the bath", "strong"]] },
  ] },
  { id: "day", expect: ["day"], niche: "florist", asked: "day in the life at the flower shop, saturday wedding day", shots: [
    { name: "dark.mov", sec: 7, shows: "a van being opened in the dark", where: "a street at 4 am", does: "the doors open on buckets of roses", people: "one", moments: [[1, 5, "the van opens on the roses", "good"]] },
    { name: "strip.mov", sec: 15, shows: "hands stripping thorns", where: "a workshop", does: "strips stem after stem", moments: [[2, 12, "thorns fly off", "good"]] },
    { name: "coffee.mov", sec: 6, shows: "a florist asleep against a wall with a coffee", where: "a workshop", does: "wakes up and laughs", people: "one", moments: [[1, 5, "asleep, then laughing", "strong"]] },
    { name: "arch.mov", sec: 13, shows: "a flower arch being built", where: "a garden", does: "roses go in until it is full", people: "several", moments: [[1, 11, "the arch fills up", "strong"]] },
    { name: "couple.mov", sec: 9, shows: "a couple walking under a flower arch", where: "a garden at a wedding", does: "they walk under it, guests clap", people: "several", moments: [[2, 8, "they walk under the arch", "strong"]] },
  ] },
  { id: "mood", expect: ["mood", "place"], niche: "cabin rental", asked: "calm video of the cabin in the rain, no talking", shots: [
    { name: "window.mov", sec: 18, shows: "rain running down a window, trees behind", where: "inside a cabin", does: "drops run down the glass", moments: [[2, 16, "rain on the glass", "strong"]] },
    { name: "fire.mov", sec: 12, shows: "a small fire in a stove", where: "a cabin", does: "flames move", moments: [[1, 11, "the fire", "good"]] },
    { name: "outside.mov", sec: 15, shows: "a lit cabin among wet trees at dusk", where: "a forest", does: "a slow push toward the light in the window", moments: [[1, 14, "the lit cabin in the rain", "strong"]] },
    { name: "tea.mov", sec: 8, shows: "hands around a cup of tea", where: "a cabin", does: "steam rises", people: "one", moments: [[1, 7, "steam off the cup", "good"]] },
  ] },
];
