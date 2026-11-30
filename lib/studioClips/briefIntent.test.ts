import { describe, expect, it } from "vitest";
import { briefCase, briefIntent, briefNoText, keepBriefWords } from "./briefIntent";
import { askedOf } from "./briefParts";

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

describe("briefCase: only an explicit request that is not refused", () => {
  it("reads an explicit request", () => {
    for (const b of ["all caps", "ALL CAPS please", "Put it in uppercase.", "in capitals", "use capital letters", "all-caps", "upper case"]) expect(briefCase(b), b).toBe("upper");
    for (const b of ["lowercase", "all lowercase", "keep it lowercase", "Lower case, please."]) expect(briefCase(b), b).toBe("lower");
    expect(briefCase("sentence case")).toBe("sentence");
  });
  it("does nothing for a refusal", () => {
    for (const b of ["no uppercase please", "don't use all caps", "Don’t use all caps.", "not in capitals", "never caps", "without capitals", "no caps", "do not write it in capital letters", "no lowercase"]) {
      expect(briefCase(b), b).toBeNull();
    }
  });
  it("lets a request win over a refusal only when it is a different case", () => {
    expect(briefCase("all lowercase, no uppercase")).toBe("lower");
    expect(briefCase("keep it lowercase, not all caps")).toBe("lower");
    expect(briefCase("no lowercase, all caps")).toBe("upper");
    expect(briefCase("no uppercase, all caps")).toBeNull();
  });
  it("does nothing when it is not certain", () => {
    for (const b of ["caps lock off", "add captions", "", "make it pop", "all caps or lowercase, you pick", "a capital idea", "no text and caps"]) expect(briefCase(b), b).toBeNull();
    // A refusal in one clause does not reach a request in the next.
    expect(briefCase("no text and all caps")).toBe("upper");
    // Words inside quotes are a line, not an instruction.
    expect(briefCase('Put "ALL CAPS SALE" on screen')).toBeNull();
  });
});

describe("keepBriefWords: only the lines the person quoted", () => {
  const one = (text: string, brief: string | null) => keepBriefWords([{ text }], brief)[0].text;
  it("leaves a line SOCIA wrote exactly as it is", () => {
    expect(one("fresh pizza", "Make a video about FRESH PIZZA at our shop")).toBe("fresh pizza");
    expect(one("fresh pizza", "Make a video about fresh pizza, all caps")).toBe("fresh pizza");
    expect(one("Fresh pizza", 'Put "day 1 of 30" on screen in capitals.')).toBe("Fresh pizza");
  });
  it("restores a quoted line verbatim, never adding, removing or cutting a word", () => {
    expect(one("Day 1 Of 30", 'Put "day 1 of 30" on screen')).toBe("day 1 of 30");
    expect(one("DAY 1\nOF 30", 'Put "day 1 of 30" on screen')).toBe("day 1 of 30");
    expect(one("Day 1!", 'Put "day 1 of 30" on screen')).toBe("day 1!");
  });
  it("sets a quoted line in the case asked for, and only when asked", () => {
    expect(one("Day 1 of 30", 'Put "Day 1 of 30" on screen in capitals.')).toBe("DAY 1 OF 30");
    expect(one("DAY 1 OF 30", 'Put "Day 1 of 30" on screen, no uppercase please')).toBe("Day 1 of 30");
    expect(one("Day 1 of 30", 'Put "Day 1 of 30" on screen, no uppercase please')).toBe("Day 1 of 30");
    expect(one("DAY 1 OF 30", 'Put "DAY 1 OF 30" on screen, all lowercase, no uppercase')).toBe("day 1 of 30");
    // Sentence case puts a capital at each sentence start and keeps every other letter as the person typed it.
    expect(one("day 1 of 30", 'Put "day 1 of 30. let\'s go" on screen in sentence case')).toBe("Day 1 of 30");
    expect(one("day 1 of 30. let's go", 'Put "day 1 of 30. let\'s go" on screen in sentence case')).toBe("Day 1 of 30. Let's go");
    expect(one("day 1 of 30. let's go", 'Put "DAY 1 OF 30. LET\'S GO" on screen in sentence case')).toBe("DAY 1 OF 30. LET'S GO");
    // A name is never lowered: SOCIA can't tell it from a word.
    expect(one("best pizza in nashville", 'Put "BEST PIZZA IN NASHVILLE" on screen in sentence case')).toBe("BEST PIZZA IN NASHVILLE");
    expect(one("best pizza in Nashville", 'Put "best pizza in Nashville" on screen in sentence case')).toBe("Best pizza in Nashville");
    expect(one("we love iPhone. so do you", 'Put "we love iPhone. so do you" on screen, sentence case')).toBe("We love iPhone. So do you");
  });
  it("reads only the person's request: the same words from SOCIA's version, guidance or a chosen style do nothing", () => {
    const prompt = 'Put "Day 1 of 30" on screen';
    for (const more of [{ expanded: "Set the line in capitals." }, { guide: "All caps for every line." }, { chosenStyle: "Type: uppercase, all caps." }]) {
      const brief = askedOf({ prompt, ...more });
      expect(one("Day 1 of 30", brief), JSON.stringify(more)).toBe("Day 1 of 30");
      expect(one("fresh pizza", askedOf({ prompt: "about fresh pizza", ...more }))).toBe("fresh pizza");
    }
    // A setting the person chose is theirs.
    expect(one("Day 1 of 30", askedOf({ prompt, chosen: "in capitals" }))).toBe("DAY 1 OF 30");
  });
});
