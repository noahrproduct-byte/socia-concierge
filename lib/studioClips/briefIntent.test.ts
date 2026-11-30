import { describe, expect, it } from "vitest";
import { briefIntent, briefNoText } from "./briefIntent";

describe("briefIntent", () => {
  it("keeps the whole video when the prompt only asks to finish it", () => {
    for (const p of ["add captions", "Add captions please", "put subtitles on this video", "add captions and music", "make it vertical with captions", "remove the background noise", "add some music", "captions", "add captions to what he says", "make it 9:16"]) {
      expect(briefIntent(p).keepWhole, p).toBe(true);
    }
  });
  it("makes a cut when the prompt asks for anything more", () => {
    for (const p of ["make a 30 second reel with captions", "cut the best parts and add captions", "show the double crust being made", "add captions and make it funny", "shorten it and add music", "add captions, start with the hook", "", "make it look good"]) {
      expect(briefIntent(p).keepWhole, p).toBe(false);
    }
  });
  it("keeps the whole talk and only tightens it when the prompt asks for the pauses or mistakes to go", () => {
    for (const p of ["remove the ums", "add captions and cut the pauses", "take out the mistakes and the long pauses", "tighten it up"]) {
      expect(briefIntent(p), p).toMatchObject({ keepWhole: true, tighten: true });
    }
    expect(briefIntent("add captions")).toMatchObject({ keepWhole: true, tighten: false });
    expect(briefIntent("cut the best parts out")).toMatchObject({ keepWhole: false });
  });
  it("always cuts when there's a reference to copy", () => {
    expect(briefIntent("add captions", true).keepWhole).toBe(false);
  });
  it("knows whether music or captions were asked for", () => {
    expect(briefIntent("add captions")).toMatchObject({ music: false, captions: true });
    expect(briefIntent("add captions and music")).toMatchObject({ music: true, captions: true });
  });
});

describe("briefNoText: only an explicit, unqualified, whole-video request", () => {
  const no = (b: string) => briefNoText(b);
  it("reads the lines half", () => {
    for (const b of ["no text", "No text.", "no text please", "no text at all", "no on-screen text", "No on screen text.", "without any text", "Without text, just the footage.", "no words on screen", "No words on the screen please", "don't add any text", "text-free", "no text, no music", "Cut it fast. No text."]) {
      expect(no(b).text, b).toBe(true);
      expect(no(b).captions, b).toBe(false);
    }
  });
  it("reads the captions half", () => {
    for (const b of ["no captions", "No subtitles.", "no captions please", "without captions", "Keep it short, no subtitles at all."]) {
      expect(no(b).captions, b).toBe(true);
      expect(no(b).text, b).toBe(false);
    }
    expect(no("no captions or text, just the footage")).toEqual({ text: true, captions: true });
    expect(no("No text and no captions.")).toEqual({ text: true, captions: true });
  });
  it("does nothing when a qualifier or an object follows", () => {
    for (const b of [
      "no text box", "no text background", "no text shadow", "no text on the first clip", "no titles at the end", "no words wasted",
      "no overlays on the food shots", "no captions in the intro", "no subtitles on the b-roll", "no textures", "no text-heavy slides",
      "No text box, white letters.", "no text at the start", "no titles", "no words", "no text on screen except the logo",
      "add text", "keep the captions", "no music", "", "put the text 'day 1' on",
    ]) expect(no(b), b).toEqual({ text: false, captions: false });
  });
  it("never removes a line the person quoted", () => {
    expect(no('Put "Day 1 of 30" on screen, white, no text box.')).toEqual({ text: false, captions: false });
    expect(no('Put "Day 1 of 30" on screen. No text otherwise.').text).toBe(false);
    expect(no('Open on "Best pizza in town". No text.').text).toBe(false);
    expect(no('Open on "Best pizza in town". No captions.')).toEqual({ text: false, captions: true });
    // Words inside quotes are a line, not an instruction.
    expect(no('Put "no text needed" on screen.')).toEqual({ text: false, captions: false });
  });
});
