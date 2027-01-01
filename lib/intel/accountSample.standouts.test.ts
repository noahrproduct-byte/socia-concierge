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

it("never calls a few posts without views the account's usual", () => {
  const f = ig([...Array.from({ length: 15 }, () => ({ views: 1000, likes: 500 })), ...[10, 10, 10, 10, 50].map((likes) => ({ likes }))]);
  expect(f.standouts).toEqual([]);
  expect(hero(f)).toBe("50");
});

it("still finds the best post when no post has views", () => {
  expect(hero(ig([10, 10, 10, 10, 50].map((likes) => ({ likes }))))).toBe("5x");
});

it("shows a cut caption as cut, and saves it without the mark", () => {
  const f = ig([...Array.from({ length: 4 }, () => ({ views: 100 })), { views: 900, caption: "word ".repeat(40) }]);
  expect(f.standouts[0].text).not.toContain("\u2026");
  expect(revealHero(f, "Instagram").detail).toMatch(/\u2026\u201d$/);
});
