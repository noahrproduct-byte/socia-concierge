import { describe, expect, it } from "vitest";
import { cardLabel, framingOf, moveOf, noteParts, shotPlanText, splitOnScreen, timeMarks } from "./shotDetail";
import type { PlanBeat } from "./schema";

// The Salvo's Pizza post the redesign was drawn from (2026-12-05), as the plan holds it.
const beats: PlanBeat[] = [
  { label: "The question", from: 0, to: 3, show: "Cutter rolling through the Double Crust in close-up, text 'DOUBLE or REGULAR?'" },
  { label: "Version one", from: 3, to: 8, show: "Double Crust cut and a slice lifted, text 'DOUBLE CRUST: loaded, crispy'." },
  { label: "Version two", from: 8, to: 13, show: "Camera slides right to the regular pie being cut and lifted, text 'REGULAR'." },
  { label: "The verdict ask", from: 13, to: 18, show: "Both slices held side by side toward the lens, text 'Pick one in the comments 👇'." },
];
const direction =
  "Shot 1: stand at your cut table with the phone at chest height, close on the Double Crust. The first frame is the cutter already rolling through it, and the camera follows the blade. Shot 2: slide the phone right, no cut, to the regular pie and film the same cut. Shot 3: pull back slightly as both hands lift one slice from each pie toward the lens, side by side.";

describe("A text storyboard from the plan's own words", () => {
  it("puts each 'Shot N:' direction on the shot it describes, even when the numbers don't line up", () => {
    const t = shotPlanText(beats, { direction });
    expect(t.shots[0].camera[0]).toMatch(/^Stand at your cut table/);
    expect(t.shots[1].camera).toEqual([]);
    expect(t.shots[2].camera[0]).toMatch(/^Slide the phone right/);
    expect(t.shots[3].camera[0]).toMatch(/^Pull back slightly/);
    expect(t.filming).toEqual([]);
  });

  it("separates the words on screen from what to film, and names only the framing and moves the words name", () => {
    const t = shotPlanText(beats, { direction });
    expect(t.shots[0]).toMatchObject({ film: "Cutter rolling through the Double Crust in close-up.", onScreen: "DOUBLE or REGULAR?", framing: "Close-up, chest height" });
    expect(t.shots[1]).toMatchObject({ film: "Double Crust cut and a slice lifted.", onScreen: "DOUBLE CRUST: loaded, crispy", move: null, framing: null });
    expect(t.shots[2].move).toBe("Slide right");
    // "Pull back slightly as both hands lift ... toward the lens": the lens is what the hands move toward, so no tag;
    // the direction still shows in full under Camera.
    expect(t.shots[3].move).toBeNull();
    expect(t.shots[3].camera[0]).toMatch(/^Pull back slightly/);
    expect(t.shots[3].onScreen).toBe("Pick one in the comments 👇");
    expect(cardLabel(t.shots[1])).toBeNull();
  });

  it("keeps notes that fit no one shot for the whole video, and never invents a section", () => {
    const t = shotPlanText(beats, { direction: "Film by the front window in daylight.", editing: "Cut on every slice lift. Keep the shop's own sound, no music." });
    expect(t.filming.map((n) => n.text)).toEqual(["Film by the front window in daylight."]);
    expect(t.editing.map((n) => n.text)).toEqual(["Cut on every slice lift.", "Keep the shop's own sound, no music."]);
    expect(t.shots.every((s) => s.camera.length === 0 && s.editing.length === 0 && s.audio.length === 0 && s.words === null)).toBe(true);
  });

  it("puts a shot's sound note under audio", () => {
    const t = shotPlanText(beats, { editing: "Shot 1: let the cutter's crunch play loud, no music. Shot 4: hold the last frame for the comments ask." });
    expect(t.shots[0].audio[0]).toMatch(/crunch/);
    expect(t.shots[3].editing[0]).toMatch(/^Hold the last frame/);
  });

  it("reads the parts of a note", () => {
    expect(noteParts("Intro. Shot 1: a. Shot 2: b")).toEqual([{ text: "Intro.", shot: null }, { text: "A.", shot: 1 }, { text: "B.", shot: 2 }]);
    // A shot named inside a sentence is not a new part; a range is one part for each shot in it.
    expect(noteParts("Shot 3: repeat the move from shot 1, then lift the cup.")).toEqual([{ text: "Repeat the move from shot 1, then lift the cup.", shot: 3 }]);
    expect(noteParts("Shots 1-3: handheld at eye level.")).toEqual([{ text: "Handheld at eye level.", shot: 1, last: 3 }]);
    expect(noteParts("One. Two!")).toEqual([{ text: "One.", shot: null }, { text: "Two!", shot: null }]);
    expect(noteParts("")).toEqual([]);
    expect(splitOnScreen("A plate on the counter")).toEqual({ film: "A plate on the counter", onScreen: null });
    expect(splitOnScreen("Owner at the oven, caption \"Don't skip this\".")).toEqual({ film: "Owner at the oven.", onScreen: "Don't skip this" });
    expect(framingOf("top-down shot of the board, then the phone from eye level")).toBe("Top-down, eye height");
    expect(framingOf("the owner smiles")).toBeNull();
  });
});

describe("The filmed mark", () => {
  it("survives the server's cleaning of a saved plan, and only as true", async () => {
    const { sanitizePlanItems } = await import("./planItems");
    const [item] = sanitizePlanItems([{ day: "Tuesday", concept: "Two pies", hook: "Double or regular?", format: "Reel", beats: [{ ...beats[0], filmed: true }, { ...beats[1], filmed: "yes" }, beats[2]] }]);
    expect(item.beats?.map((b) => b.filmed)).toEqual([true, undefined, undefined]);
  });
});

// Sentinel's cases, 2026-12-05: labels only from words that name the camera, numbers taken at their word.
describe("Never more than the plan says", () => {
  const cafe: PlanBeat[] = [
    { label: "Coffee", from: 0, to: 3, show: "The coffee cup on the counter." },
    { label: "Pastry", from: 3, to: 6, show: "A croissant plate." },
    { label: "Owner", from: 6, to: 9, show: "The owner waves." },
  ];
  it("keeps a note numbered for every shot on the shot it names", () => {
    const t = shotPlanText(cafe, { direction: "Shot 1: pan from the croissant plate to the coffee cup on the counter. Shot 2: hold. Shot 3: wave." });
    expect(t.shots.map((x) => x.camera)).toEqual([["Pan from the croissant plate to the coffee cup on the counter."], ["Hold."], ["Wave."]]);
    // "Pan from the plate" names no camera, so no label: the direction itself shows under Camera.
    expect(t.shots[0].move).toBeNull();
    expect(moveOf("Pan the camera from the croissant plate to the cup.")).toBe("Pan");
  });
  it("gives a range to each shot in it, and keeps a number it can't place as written", () => {
    const t = shotPlanText(cafe, { direction: "Shots 1-2: handheld at eye level." });
    expect(t.shots.map((x) => x.camera.length)).toEqual([1, 1, 0]);
    const loose = shotPlanText(beats, { direction: "Shot 1: start tight. Shot 2: hold." });
    expect(loose.filming).toEqual([{ text: "Start tight.", shot: 1, last: null }, { text: "Hold.", shot: 2, last: null }]);
  });
  it("reads no camera move or framing into words about the subject", () => {
    expect(moveOf("The pizza slides off the peel to the right of the oven.")).toBeNull();
    expect(moveOf("Hands follow the recipe card.")).toBeNull();
    expect(moveOf("Hands knead dough, no zoom, do not push in.")).toBeNull();
    expect(moveOf("Eggs sizzle in the pan.")).toBeNull();
    expect(framingOf("Owner with a wide smile under the overhead lights.")).toBeNull();
    expect(framingOf("Shirt with vertical stripes.")).toBeNull();
    expect(moveOf("Slide the phone left along the counter.")).toBe("Slide left");
    expect(moveOf("Push in slowly on the crust.")).toBeNull();
    expect(moveOf("Push the phone in slowly on the crust.")).toBeNull();
    expect(moveOf("Camera pushes in slowly on the crust.")).toBe("Push in");
    expect(moveOf("Slow zoom in on the crust.")).toBe("Push in");
  });
  it("files timing to the beat under editing, and only sound under audio", () => {
    const t = shotPlanText(cafe, { editing: "Shot 1: speed ramp the pour to the beat. Shot 2: let the plate's clink be the only sound. Shot 3: cut on the wave." });
    expect(t.shots[0].editing).toHaveLength(1);
    expect(t.shots[0].audio).toHaveLength(0);
    expect(t.shots[1].audio).toHaveLength(1);
  });
  it("doesn't take words on a sign for words on screen", () => {
    expect(splitOnScreen("A sign with the words 'Open late' by the door.").onScreen).toBeNull();
  });
});

// Noah's rule after sentinel's second round, 2026-12-05: a camera label only where the words name the camera.
describe("A camera label only where the camera is named", () => {
  it("reads nothing from what people, food or hands do", () => {
    for (const t of ["Customers walk in the door.", "A dog runs into frame.", "Hands pull back the foil to reveal the lasagna.", "Move the pan to the stove.", "Slide the pan over the flame.", "Flip the pan over.", "Customers move closer to the counter.", "The chef pushes in the tray.", "Kids circle around the cake."]) {
      expect(moveOf(t), t).toBeNull();
    }
    for (const t of ["Couple takes a selfie with the pizza.", "Sauce drizzled from above.", "Close on Sunday, open Monday.", "Hold the tray at chest height."]) {
      expect(framingOf(t), t).toBeNull();
    }
  });
  it("reads the camera's own moves and framing", () => {
    expect(moveOf("Walk toward the camera and stop.")).toBe("Walk in");
    expect(moveOf("The camera follows the waiter.")).toBe("Follow");
    expect(moveOf("Handheld, no tripod.")).toBe("Handheld");
    expect(framingOf("Phone propped at eye level, close-up on the dough.")).toBe("Close-up, eye height");
    expect(framingOf("Shoot it from above with the phone flat.")).toBe("Top-down");
  });
  it("gives a list to the shots it names and nothing between", () => {
    const t = shotPlanText(beats, { direction: "Shots 1 and 3: handheld. Shots 2 & 4: on a tripod." });
    expect(t.shots.map((x) => x.camera)).toEqual([["Handheld."], ["On a tripod."], ["Handheld."], ["On a tripod."]]);
    expect(noteParts("Shot 1 - stand at the bench. Shot 2 - lean in.")).toEqual([{ text: "Stand at the bench.", shot: 1 }, { text: "Lean in.", shot: 2 }]);
  });
  it("files an edit about the music under editing", () => {
    const t = shotPlanText(beats, { editing: "Shot 1: cut on the music drop. Shot 2: trim when it sounds right. Shot 3: the slicer's sound only, no music. Shot 4: hold." });
    expect(t.shots.map((x) => [x.editing.length, x.audio.length])).toEqual([[1, 0], [1, 0], [0, 1], [1, 0]]);
  });
});

// Sentinel's third round, 2026-12-05: a phone someone holds or uses in the shot is not the camera.
describe("The filming device, not a phone in the shot", () => {
  it("reads nothing when the phone is a prop", () => {
    for (const t of [
      "Owner walks in holding her phone.", "Phone rings as customers walk in.",
      "Phone on the counter as the bartender moves the glass right.", "Hand moves the phone right to show the next screen.",
      "Customer pulls back the chair and grabs her phone.", "Chef follows the recipe on his phone.",
      "Phone at eye level while the dough is still warm.", "Customer holds a camera and circles around the table.",
    ]) expect(moveOf(t), t).toBeNull();
    expect(framingOf("Customer takes a selfie on her phone.")).toBeNull();
  });
  it("still reads the device that films", () => {
    expect(moveOf("Slide the phone right, no cut, to the regular pie.")).toBe("Slide right");
    expect(moveOf("The first frame is the cutter rolling, and the camera follows the blade.")).toBe("Follow");
    expect(moveOf("Keep the phone static on the counter.")).toBe("Static");
    expect(framingOf("Stand at your cut table with the phone at chest height.")).toBe("Chest height");
    expect(framingOf("Selfie with the front camera.")).toBe("Selfie");
  });
});

describe("Markers and marks", () => {
  it("reads a full stop or a tight dash after the number, and a list of three", () => {
    expect(noteParts("Shot 1. Stand at the bench. Shot 2- lean in.")).toEqual([{ text: "Stand at the bench.", shot: 1 }, { text: "Lean in.", shot: 2 }]);
    expect(noteParts("Shots 1, 2 and 4: handheld.")).toEqual([{ text: "Handheld.", shot: 1, list: [1, 2, 4] }]);
    expect(noteParts("Same as shot 1. Then wave.")).toEqual([{ text: "Same as shot 1.", shot: null }, { text: "Then wave.", shot: null }]);
  });
  it("leaves out a timeline mark that would sit on another", () => {
    const b = (from: number, to: number) => ({ label: "x", from, to, show: "x" });
    expect(timeMarks([b(0, 1), b(1, 30), b(30, 58), b(58, 60)], 60)).toEqual([0, 30]);
  });
});

// Sentinel's review of #480, 2026-12-05.
describe("Still, and words that only start with a device", () => {
  it("reads keeping the phone still as static", () => {
    for (const t of ["Keep the phone still.", "Hold the phone still on the counter.", "Keep the camera perfectly still."]) expect(moveOf(t), t).toBe("Static");
    expect(moveOf("Phone at eye level while the dough is still warm.")).toBeNull();
  });
  it("doesn't take a phone notification, a lens cap or a camera store for the camera", () => {
    for (const t of ["Phone notification slides in from the right.", "The lens cap slides off to the right.", "The camera store owner walks in."]) expect(moveOf(t), t).toBeNull();
    expect(moveOf("Phone on a stand, slide the phone right along the menu.")).toBe("Slide right");
  });
});

// Sentinel's review of #481, 2026-12-05.
describe("More phone props and ways to say still", () => {
  it("doesn't take app screens or a phone someone else is near for the camera", () => {
    for (const t of ["The phone popup slides in from the right.", "Phone widget slides left.", "Phone propped as kids walk in.", "Phone alarm goes off at eye level."]) {
      expect(moveOf(t) ?? framingOf(t), t).toBeNull();
    }
  });
  it("reads more ways of keeping the phone still", () => {
    for (const t of ["Keep the phone steady and still.", "Keep the phone in your hand still.", "Keep my phone still."]) expect(moveOf(t), t).toBe("Static");
    expect(moveOf("Keep the phone still ringing in the shot.")).toBeNull();
  });
  it("keeps real directions", () => {
    expect(moveOf("Walk in with the phone at eye level.")).toBe("Walk in");
    expect(moveOf("Hold the camera low and follow the waiter.")).toBe("Follow");
    expect(framingOf("Stand at your cut table with the phone at chest height.")).toBe("Chest height");
  });
});

// Sentinel's should-fix on #482: the person the camera is on is its target.
describe("A camera kept on someone", () => {
  it("keeps the move when the person is who the camera is on", () => {
    expect(moveOf("Hold the phone on her and push in.")).toBe("Push in");
    expect(moveOf("Phone on the chef and push in.")).toBe("Push in");
    expect(moveOf("The phone stays on the waiter and follows him.")).toBe("Follow");
  });
  it("never reads the person's own action as the camera's", () => {
    for (const t of ["Camera on the chef pulling back the foil.", "Phone on the chef sliding the pizza right.", "Phone on the customers moving left.", "Phone on the waiter following the guest.", "Phone on the chef who walks in.", "Phone on the kids walking in.", "Phone with the owner walking toward the oven."]) {
      expect(moveOf(t), t).toBeNull();
    }
  });
  it("still drops someone else acting near the phone", () => {
    for (const t of ["Phone propped as kids walk in.", "Phone at the counter as the chef walks in.", "Phone on the tripod as the barista walks in."]) expect(moveOf(t), t).toBeNull();
  });
});

describe("How to film (plan phase 3)", () => {
  const beats: PlanBeat[] = [
    { label: "Prep", from: 0, to: 5, show: "Flour going into the mixer.", how: "Phone upright at bench height, an arm's length away; hold still; window light from the side; keep the sink out of frame." },
    { label: "Done", from: 5, to: 10, show: "The loaf on the counter." },
  ];
  it("puts the shot's own sentence first, before direction written for it, and reads its move", () => {
    const t = shotPlanText(beats, { direction: "Shot 1: slide in slowly. Shot 2: hold." });
    expect(t.shots[0].camera[0]).toMatch(/^Phone upright at bench height/);
    expect(t.shots[0].camera.some((c) => /slide in slowly/i.test(c))).toBe(true);
  });
  it("keeps an older plan's shot without one as it was", () => {
    expect(shotPlanText(beats, {}).shots[1].camera).toEqual([]);
  });
});
