// What must not be seen: a model says what the person's words ask for, and these rules apply it (unseen.ts). Only "don't
// show the dough", said plainly, is read without one. Every sentence here once hid, or showed, the wrong thing.
import { describe, expect, it } from "vitest";
import { hideRead, toldOf } from "./read";
import { askedToHide, hidingAfter } from "./unseen";

const now = (hides: string[], shows: string[] = []) => ({ hides, shows });
const told = (hide: string[] = [], show: string[] = []) => ({ hide, show });

describe("what must not be seen", () => {
  it("is never lost when they say it plainly", () => {
    for (const p of ["don\u2019t show the dough", "Make it shorter\ndon't show the dough\nadd music", "no shots of the dough please", "dont show the dough", "I don't want to see the dough", "never show the dough again", "don't show the dough, add music", "don't show the baker's dough", "don't show the dough because it's messy", "without showing the dough"])
      expect([p, askedToHide(p)]).toEqual([p, ["dough"]]);
    expect(askedToHide("Don't show the kitchen, the staff or the bathroom")).toEqual(["kitchen", "staff", "bathroom"]);
    expect(askedToHide("Don't show the kitchen, staff or bathroom. Show the food")).toEqual(["kitchen", "staff", "bathroom"]);
    for (const p of ["Don't show the kitchen, my kids love pizza", "Don't show the kitchen, the chef cooks outside"]) expect([p, askedToHide(p)]).toEqual([p, ["kitchen"]]);
  });
  it("is never guessed at from anything less plain: that is the model's to read", () => {
    for (const p of ["Don't cut out the dough", "skip straight to the dough", "don't show the dough for too long", "don't show the dough when I'm talking", "don't show the dough first", "don't just show the dough", "don't use the same clip twice", "no text, without music or effects",
      "Show how I knead the dough, take out the bread and slice it", "Renovation reel. We remove the tiles and paint the wall", "Show me remove the old tire and fit the new one", "Show how I make pizza without the oven. Make it faster", "Hide the eggs, then the kids find them. Make it faster", "show me opening the box, but not the lid",
      "Cut the cake, hide the knife, serve it", "why did you hide the dough?", "how come you never show the dough?", "Don't show the dough. Ok, show the dough again", "don't show the red truck", "Don't show the cake half finished", "never show the food cold", "don't show the customers eating"]) expect([p, askedToHide(p)]).toEqual([p, []]);
  });
  it("takes what the model read, and changes only what it names", () => {
    expect(hidingAfter(now(["desk"]), "leave the dough out of it", told(["dough"]))).toEqual(now(["desk", "dough"]));
    expect(hidingAfter(now(["dough", "desk"]), "people can see the dough now", told([], ["dough"]))).toEqual(now(["desk"], ["dough"]));
    expect(hidingAfter(now(["dough"]), "make the dough part faster", told())).toEqual(now(["dough"]));
    expect(hidingAfter(now(["dough"]), "why did you hide the dough?", told())).toEqual(now(["dough"]));
  });
  it("never uncovers a thing that only shares a word with what they ask to see", () => {
    expect(hidingAfter(now(["mother face"]), "show my mother kneading", told(["mother face"])).hides).toEqual(["mother face"]);
    expect(hidingAfter(now(["mother face"]), "show my mother kneading").hides).toEqual(["mother face"]);
    expect(hidingAfter(now(["pizza dough", "pizza box"]), "show the pizza dough again", told([], ["pizza dough"]))).toEqual(now(["pizza box"], ["pizza dough"]));
    expect(hidingAfter(now(["license plate"]), "show the dinner plate").hides).toEqual(["license plate"]);
  });
  it("without a model's answer, hears only its own name asked for, and the last word on it", () => {
    for (const p of ["show the dough again", "ok, show the dough", "bring back the dough", "Don't show the dough. Ok, show the dough again"]) expect([p, hidingAfter(now(["dough", "desk"]), p)]).toEqual([p, now(["desk"], ["dough"])]);
    for (const p of ["make it faster", "still don't show the dough", "don't show the dough yet", "why did you not show the dough", "show the dough. Actually, don't show the dough"]) expect([p, hidingAfter(now(["dough"]), p).hides]).toEqual([p, ["dough"]]);
  });
  it("keeps what they asked to see since when the model reads the first request again, until they speak of it", () => {
    const back = now([], ["notebook"]);
    expect(hidingAfter(back, null, told(["notebook"]), true)).toEqual(back);
    expect(hidingAfter(back, null, told(["red notebook"]), true).hides).toEqual([]);
    // Hidden once more when the new words ask for it: the model marks it, or they say its name. A bare repeat of the first request is neither.
    for (const p of ["no, hide it again", "my notes are private, don't let anyone see them"]) expect([p, hidingAfter(back, p, told(["again notebook"]), true)]).toEqual([p, now(["notebook"])]);
    expect(hidingAfter(back, "hide the notebook", told(["notebook"]), true)).toEqual(now(["notebook"]));
    expect(hidingAfter(back, "faster", told(["notebook"]), true)).toEqual(back);
    expect(toldOf({ hide: ["again my notebook", "again the red notebook", " The  desk"] }).hide).toEqual(["again notebook", "again red notebook", "desk"]);
    // The words on the make screen are all there is: what they say there now is what counts.
    expect(hidingAfter(back, "keep my notes private", told(["notebook"]))).toEqual(now(["notebook"]));
  });
  it("adds nothing to what the model answered, and says a thing once", () => {
    expect(hidingAfter(now([]), "don't show the notebook", told(["red notebook"])).hides).toEqual(["red notebook"]);
    expect(hidingAfter(now(["notebook"]), "never show the notebook", told(["notebook"])).hides).toEqual(["notebook"]);
    expect(hidingAfter(now([]), "Don't show the kitchen, only the garden", told()).hides).toEqual([]);
    expect(hidingAfter(now([]), "Show the new kitchen. Don't show the old kitchen", told(["old cabinets"])).hides).toEqual(["old cabinets"]);
  });
  it("takes a model's names as plain words only", () => {
    expect(hideRead({ hide: ["The Notebook", "a (wall) clock", "x", 4, "one two three four", "notebook"] })).toEqual(["notebook", "wall clock"]);
    expect(hideRead({ hide: ["my ID", "TV", "it", "Cr\u00e8me br\u00fbl\u00e9e"] })).toEqual(["id", "tv", "cr\u00e8me br\u00fbl\u00e9e"]);
    expect([askedToHide("don't show my ID"), askedToHide("don't show us")]).toEqual([["id"], []]);
    expect(hideRead({ hide: ["John's notebook", "my mother\u2019s face"] })).toEqual(["john notebook", "mother face"]);
    expect(toldOf({ hide: "notebook", show: ["Dough"] })).toEqual(told([], ["dough"]));
    expect(toldOf(null)).toEqual(told());
  });
});
