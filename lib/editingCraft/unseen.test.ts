// What people type about things that must not be seen: only a plain ask hides anything (unseen.ts). The phrases in the
// second and fourth lists each hid the thing they ask for until 2026-12-18.
import { describe, expect, it } from "vitest";
import { hideRead } from "./read";
import { askedToHide, hidesAfter, hidingAfter } from "./unseen";

describe("what must not be seen", () => {
  it("is read in the ways people ask, on a phone or over two lines", () => {
    for (const p of ["don\u2019t show the dough", "Make it shorter\ndon't show the dough\nadd music", "leave out the dough", "leave the dough out please", "no shots of the dough please", "don't use the dough clip", "make it quick, without the dough",
      "dont show the dough", "I don't want to see the dough", "hide the dough and make it faster", "never show the dough again", "don't show the dough, add music", "show the shop but not the dough", "don't show the baker's dough", "don't show the bakers' dough", "keep the dough out of the video", "leave the dough out of it", "dont use the clips of the dough", "don't show the dough because it's messy"])
      expect([p, askedToHide(p)]).toEqual([p, ["dough"]]);
    expect(askedToHide("The camera points at my notebook, so don't show that part, use graphics instead")).toEqual(["notebook"]);
  });
  it("never hides what they ask to keep, to get to, or to see less of", () => {
    for (const p of ["Don't cut out the dough", "never leave out the dough", "skip straight to the dough", "Skip the part before the dough comes out", "don't show the dough for too long", "without words over the dough",
      "don't skip the dough", "don't take the dough out", "use less of the dough", "don't show the dough when I'm talking", "don't show too much dough", "The camera points at the dough, I love it", "don't show the dough first", "don't use the dough clip first", "take the dough out to the farm", "don't show the dough until the end", "don't just show the dough"])
      expect([p, askedToHide(p)]).toEqual([p, []]);
  });
  it("takes every thing in a list", () => {
    expect(askedToHide("leave out the kitchen and the bathroom")).toEqual(["kitchen", "bathroom"]);
    expect(askedToHide("Don't show the kitchen, the staff or the bathroom")).toEqual(["kitchen", "staff", "bathroom"]);
    expect(askedToHide("don't show the kitchen, staff or bathroom. Show the food")).toEqual(["kitchen", "staff", "bathroom"]);
    expect(askedToHide("don't show the red truck")).toEqual(["truck"]);
  });
  it("is not a change to the edit", () => {
    for (const p of ["cut out the ums and pauses", "skip the silences", "without captions", "no text, without music or effects", "cut out every pause longer than a second", "take out the boring parts", "don't use filler words", "use every clip",
      "make it shorter without changing the order", "without making it too long", "without losing the story", "skip to the good part", "skip the part where I mess up", "cut out where I look away", "remove the background noise",
      "don't use the same clip twice", "cut out the first three seconds", "without a hook", "never use slow motion", "don't use black and white", "without any fancy edits", "take out the shaky clips", "don't include a call to action", "take out the wind noise", "remove the shaky part"])
      expect([p, askedToHide(p)]).toEqual([p, []]);
  });
  it("stays hidden until they plainly ask to see it", () => {
    for (const p of ["make it faster", "still don't show the dough", "Show the shop but not the dough", "faster, and use less of the dough", "include everyone except the dough", "keep the dough hidden", "don't show the dough yet"]) expect([p, hidesAfter(["dough"], p)]).toEqual([p, ["dough"]]);
    for (const p of ["show the dough again", "ok, show the dough", "bring back the dough", "don't cut out the dough", "you can show the shop and the dough now"]) expect([p, hidesAfter(["dough", "desk"], p)]).toEqual([p, ["desk"]]);
  });
  it("takes what the model read too, but never over a plain ask to see it", () => {
    expect(hidesAfter([], "keep my notes private", ["notebook"])).toEqual(["notebook"]);
    expect(hidesAfter(["dough"], "show the dough again", ["dough", "oven"])).toEqual(["oven"]);
    // They speak of it and the model, told it was hidden, no longer names it; what they don't speak of stays.
    expect(hidesAfter(["dough", "desk"], "it's fine if the dough is in it", [])).toEqual(["desk"]);
    expect(hidesAfter(["dough"], "make the dough part faster", ["pizza dough"])).toEqual(["dough", "pizza dough"]);
    expect(hidesAfter(["dough"], "it's fine if the dough is in it")).toEqual(["dough"]);
    expect(hideRead({ hide: ["The Notebook", "a (wall) clock", "x", 4, "one two three four", "notebook"] })).toEqual(["notebook", "wall clock"]);
    expect(hideRead({ hide: "notebook" })).toEqual([]);
  });
  it("never takes a step in what is being made, or a question, for something to hide", () => {
    for (const p of ["Show how I knead the dough, take out the bread and slice it", "mix the batter, cut out the cookies, bake them", "Renovation reel. We remove the tiles and paint the wall", "Show me remove the old tire and fit the new one",
      "Show how to take the engine out", "Film me as I remove the mask", "Tutorial: remove the screws, open the laptop, show the battery", "why did you hide the dough?", "why did you hide the notebook?", "I hide the eggs, the kids find them", "we hide the eggs and they look"])
      for (const change of [false, true]) expect([p, change, askedToHide(p, change)]).toEqual([p, change, []]);
    // In the request a video is made from, these are steps; typed to change a video, they are asks.
    for (const p of ["hide the dough", "Make it faster. Leave out the dough", "can you hide the dough"]) expect([p, askedToHide(p, false), askedToHide(p)]).toEqual([p, [], ["dough"]]);
  });
  it("hears the common ways of asking for something back", () => {
    for (const p of ["I want to see the dough again", "put the dough back in", "let people see the dough", "stop hiding the dough", "the dough can be in it", "the dough is fine", "unhide the dough", "why did you hide the dough? show it, bring the dough back"]) expect([p, hidesAfter(["dough", "desk"], p)]).toEqual([p, ["desk"]]);
  });
  it("keeps what they asked to see since, when the first request is read again", () => {
    const back = hidingAfter({ hides: ["notebook"], shows: [] }, "show the notebook again", []);
    expect(back).toEqual({ hides: [], shows: ["notebook"] });
    expect(hidingAfter(back, "faster", ["notebook"])).toEqual(back);
    expect(hidingAfter(back, "hide the notebook", ["notebook"])).toEqual({ hides: ["notebook"], shows: [] });
  });
  it("names a thing the way a label would", () => {
    expect(hideRead({ hide: ["John's notebook", "my mother\u2019s face"] })).toEqual(["john notebook", "mother face"]);
  });
});
