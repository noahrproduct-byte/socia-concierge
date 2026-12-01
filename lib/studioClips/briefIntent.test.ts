import { describe, expect, it } from "vitest";
import { briefIntent, keepBriefWords } from "./briefIntent";
import { askedOf, joinText } from "./briefParts";
import { styleLines, styleName } from "./styleTemplates";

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
    expect(one("Day 1 of 30!", 'Put "day 1 of 30" on screen')).toBe("day 1 of 30!");
  });
  it("restores only a whole quoted line: a word or a part of one in a SOCIA line is never re-cased", () => {
    const brief = 'Put "Fresh pizza daily" on screen';
    expect(one("fresh", brief)).toBe("fresh");
    expect(one("fresh pizza", brief)).toBe("fresh pizza");
    expect(one("Our fresh pizza daily", brief)).toBe("Our fresh pizza daily");
    expect(one("Day 1!", 'Put "day 1 of 30" on screen')).toBe("Day 1!");
    // The other way: the whole quoted line, re-cased by a later step, comes back in the person's letters.
    expect(one("FRESH PIZZA DAILY", brief)).toBe("Fresh pizza daily");
    expect(one("fresh pizza\ndaily", brief)).toBe("Fresh pizza daily");
  });
  it("keeps the person's own letters: no case is read from the brief", () => {
    expect(one("DAY 1 OF 30", 'Put "Day 1 of 30" on screen in capitals.')).toBe("Day 1 of 30");
    expect(one("Day 1 of 30", 'Put "Day 1 of 30" on screen in capitals.')).toBe("Day 1 of 30");
    expect(one("day 1 of 30", 'Put "DAY 1 OF 30" on screen, all lowercase')).toBe("DAY 1 OF 30");
    expect(one("Day 1 of 30. Let's go", 'Put "day 1 of 30. let\'s go" on screen in sentence case')).toBe("day 1 of 30. let's go");
    expect(one("best pizza in nashville", 'Put "BEST PIZZA IN NASHVILLE" on screen')).toBe("BEST PIZZA IN NASHVILLE");
  });
  it("reads only the person's request: the same words from SOCIA's version, guidance or a chosen style do nothing", () => {
    const prompt = 'Put "Day 1 of 30" on screen';
    for (const more of [{ expanded: "Set the line in capitals." }, { guide: "All caps for every line." }, { chosen: joinText("About 15 seconds.", styleLines({ direction: {}, notes: ['Type: uppercase, all caps, "FRESH PIZZA".'] }, { name: styleName(null, true), hasDirection: true })) }]) {
      const brief = askedOf({ prompt, ...more });
      expect(one("Day 1 of 30", brief), JSON.stringify(more)).toBe("Day 1 of 30");
      expect(one("fresh pizza", askedOf({ prompt: "about fresh pizza", ...more }))).toBe("fresh pizza");
    }
    // A setting the person chose is read for quoted lines too, and still changes no case.
    expect(one("DAY 1 OF 30", askedOf({ prompt, chosen: "in capitals" }))).toBe("Day 1 of 30");
  });
});
