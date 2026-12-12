// "Music in this video" says one true thing: when the cut's stored music was not served, that is what it says,
// instead of "is in this video", and cannot_verify offers "Try again" wherever a reload can be done.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CutMusicCard from "./CutMusicCard";

const draw = (props: Parameters<typeof CutMusicCard>[0]) => renderToStaticMarkup(createElement(CutMusicCard, props));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("CutMusicCard", () => {
  it("cannot_verify: the couldn't-be-loaded line and a Try again button, and not \"is in this video\"", () => {
    const html = draw({ name: "Sunset drive", unserved: "cannot_verify", onRetry: () => {} });
    expect(text(html)).toBe("Music in this video This video's music couldn't be loaded just now. Nothing was removed. Try again");
    expect(html).toMatch(/<button[^>]*>.*Try again<\/button>/);
    expect(html).not.toContain("is in this video");
  });

  it("cannot_verify with no way to reload: the line only, no dead control", () => {
    const html = draw({ name: "Sunset drive", unserved: "cannot_verify", onRetry: null });
    expect(html).not.toContain("<button");
    expect(text(html)).toContain("couldn't be loaded just now. Nothing was removed.");
  });

  it("not_available: the not-available line only", () => {
    const html = draw({ name: "Sunset drive", unserved: "not_available" });
    expect(text(html)).toBe("Music in this video This video's music isn't available to this account any more. Your video is unchanged. Pick another sound to replace it.");
    expect(html).not.toContain("<button");
  });

  it("not_available for someone who can't edit: no pointer at a control they don't have", () => {
    const html = draw({ name: "Sunset drive", unserved: "not_available", canEdit: false });
    expect(text(html)).toBe("Music in this video This video's music isn't available to this account any more. Your video is unchanged.");
  });

  it("served music and no music, for someone who can't edit: no pointer at controls", () => {
    expect(text(draw({ name: "Sunset drive", unserved: null, canEdit: false }))).toBe("Music in this video “Sunset drive” is in this video.");
    expect(text(draw({ name: null, unserved: null, canEdit: false }))).toBe("Music in this video No sound in this video yet.");
  });

  it("served music and no music read as before", () => {
    expect(text(draw({ name: "Sunset drive", unserved: null }))).toBe("Music in this video “Sunset drive” is in this video. Change the levels below, pick another sound from your playlist, or take it out.");
    expect(text(draw({ name: null, unserved: null }))).toBe("Music in this video No sound in this video yet. Drop one below, or pick one from your playlist.");
  });
});
