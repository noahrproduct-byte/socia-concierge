// "Kind of video" (./KindOfVideo.tsx): drawn only where kinds are offered, "Not saying" first and chosen by default,
// labelled and described for assistive tech, the server's names shown as text, and nothing kept from a malformed answer.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import KindOfVideo, { KIND_HINT, KIND_LABEL, KIND_NOT_SAYING, kindChoices } from "./KindOfVideo";

const draw = (kinds: { name: string; key: string }[], value = "") => renderToStaticMarkup(createElement(KindOfVideo, { kinds, value, onChange: () => {} }));

describe("Kind of video", () => {
  it("draws nothing at all without kinds", () => {
    expect(draw([])).toBe("");
  });

  it("with kinds: a labelled select, Not saying first and chosen, one option per kind by its shown name and its key, and the helper text", () => {
    const html = draw([{ name: "TEST Recipes", key: "test recipes" }, { name: "TEST <Vlogs> & \"more\"", key: "test <vlogs> & \"more\"" }]);
    const id = /<select id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<label class="s-label" for="${id}"><span class="cbr-ref-label">${KIND_LABEL}</span></label>`);
    expect(html).toMatch(new RegExp(`<select id="${id}" aria-describedby="${id}-hint" class="s-select">`));
    expect(html).toContain(`<div id="${id}-hint" class="s-hint">${KIND_HINT.replace(/'/g, "&#x27;")}</div>`);
    const options = Array.from(html.matchAll(/<option value="([^"]*)"( selected="")?>([^<]*)<\/option>/g)).map((m) => [m[1], Boolean(m[2]), m[3]]);
    expect(options).toEqual([["", true, KIND_NOT_SAYING], ["test recipes", false, "TEST Recipes"], ["test &lt;vlogs&gt; &amp; &quot;more&quot;", false, "TEST &lt;Vlogs&gt; &amp; &quot;more&quot;"]]);
    // A chosen kind is the one selected.
    expect(draw([{ name: "TEST Recipes", key: "test recipes" }], "test recipes")).toContain('<option value="test recipes" selected="">TEST Recipes</option>');
  });

  it("the words, in sentence case, with no dash", () => {
    expect([KIND_LABEL, KIND_NOT_SAYING, KIND_HINT]).toEqual(["Kind of video", "Not saying", "Your editing style has preferences for these kinds of video. Choose one and SOCIA also reads that kind's preferences when it makes this video. With Not saying, it reads your brand's preferences only. SOCIA never guesses the kind."]);
    for (const s of [KIND_LABEL, KIND_NOT_SAYING, KIND_HINT]) expect(s).not.toMatch(/[—–]/);
  });

  it("keeps only well-formed kinds from the style route's answer; anything else is no kinds", () => {
    for (const raw of [undefined, null, "test recipes", {}, 3]) expect(kindChoices(raw)).toEqual([]);
    expect(kindChoices([{ name: "TEST Recipes", key: "test recipes" }, { name: "x" }, { key: "" , name: "y" }, null, "z", { name: 1, key: "k" }])).toEqual([{ name: "TEST Recipes", key: "test recipes" }]);
  });
});
