import { expect, it } from "vitest";
import { buildAccountSample } from "./accountSample";
import { revealHero } from "../readReveal";

const now = new Date("2027-01-01T12:00:00Z");
const ig = (posts: { views?: number; likes?: number; caption?: string }[]) =>
  buildAccountSample({ now, fb: null, yt: null, tt: null, ig: { username: "a", name: null, biography: null, followers: 50, media: posts.map((p, i) => ({
    id: `${i}`, caption: p.caption ?? "A post", media_type: "VIDEO", media_product_type: "REELS", timestamp: "2026-12-20T12:00:00Z", like_count: p.likes ?? 0, comments_count: 0,
    ...(p.views != null ? { insights: { views: p.views } } : {}),
  })) as never } }).facts[0];
const hero = (f: ReturnType<typeof ig>) => revealHero(f, "Instagram").value;

it("never compares a post's views with another post's likes", () => {
  const f = ig([{ views: 1000 }, { views: 1000 }, { likes: 10 }, { likes: 10 }, { likes: 10 }]);
  expect(f.standouts).toEqual([]);
  expect(hero(f)).toBe("50");
});

it("does not round 1.95x up to 2x, or 6.46x up to 6.5x", () => {
  const four = Array.from({ length: 4 }, () => ({ views: 100 }));
  expect(hero(ig([...four, { views: 195 }]))).toBe("50");
  expect(hero(ig([...four, { views: 200 }]))).toBe("2x");
  expect(hero(ig([...four, { views: 646 }]))).toBe("6.4x");
});

it("shows a cut caption as cut", () => {
  const four = Array.from({ length: 4 }, () => ({ views: 100 }));
  const text = ig([...four, { views: 900, caption: "word ".repeat(40) }]).standouts[0].text;
  expect(text.endsWith("\u2026")).toBe(true);
  expect(text.length).toBeLessThanOrEqual(80);
});
