import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { HUBS, MANAGER, NAV, activeHub, activeNavKey, activeNavLabel, hubHref, hubPages, navIndex } from "./nav";
import { resultsHref } from "./resultsLink";

const APP = join(process.cwd(), "app/(app)");
/** Every signed-in page's address, read from the route files. */
function routes(dir = APP, at = ""): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return routes(p, `${at}/${n}`);
    return n === "page.tsx" ? [at] : [];
  });
}

describe("the five destinations", () => {
  it("are Home, Create, Plan, Inbox and Grow, in that order", () => {
    expect(HUBS.map((h) => h.label)).toEqual(["Home", "Create", "Plan", "Inbox", "Grow"]);
  });

  it("open on these pages, each once", () => {
    const pages = Object.fromEntries(HUBS.map((h) => [h.label, hubPages(h.key).map((p) => p.label)]));
    expect(pages).toEqual({
      Home: ["Overview", "Analytics", "Weekly roundup", "Reports"],
      Create: ["Content Studio", "Create post"],
      Plan: ["Planner", "Calendar", "Autopilot"],
      Inbox: ["Comments", "Contacts"],
      Grow: ["Discover", "Strategy"],
    });
    expect(new Set(NAV.map((n) => n.path)).size).toBe(NAV.length);
    expect(new Set(NAV.map((n) => n.label)).size).toBe(NAV.length);
  });

  it("link to pages that exist", () => {
    for (const n of NAV) expect(existsSync(join(APP, n.path, "page.tsx")), n.path).toBe(true);
    expect(hubHref("home")).toBe("/dashboard");
    expect(hubHref("create")).toBe("/studio?mode=make");
  });

  it("leave no signed-in page without a way in: every route is in a destination, or is Settings, an admin page or SOCIA Manager (the top bar's button)", () => {
    for (const r of routes()) {
      if (r.startsWith("/admin") || r.startsWith("/settings") || r === MANAGER.href) expect(activeHub(r), r).toBeNull();
      else expect(activeHub(r), r).not.toBeNull();
    }
  });
});

describe("what is current", () => {
  it("names the page a path belongs to, including nested paths, and the longest match wins", () => {
    for (const n of NAV) expect(activeNavKey(n.path)).toBe(n.key);
    expect(activeNavKey("/create/draft/123")).toBe("create");
    expect(activeNavKey("/plan/calendar")).toBe("calendar");
    expect(activeNavKey("/clipper")).toBe("studio");
  });

  it("does not match a page that merely shares a prefix, or one off the menu", () => {
    expect(activeNavKey("/toolbox")).toBeNull();
    expect(activeNavKey("/dashboards")).toBeNull();
    expect(activeNavKey("/pricing")).toBeNull();
    expect(activeNavKey(null)).toBeNull();
  });

  it("lights one destination", () => {
    expect(activeHub("/analytics")).toBe("home");
    expect(activeHub("/plan/calendar")).toBe("plan");
    expect(activeHub("/plan/strategy")).toBe("grow");
    expect(activeHub("/autopilot")).toBe("plan");
    expect(activeHub("/clipper")).toBe("create");
    expect(activeHub("/settings")).toBeNull();
  });

  it("names the destination on a phone, and the page outside the five", () => {
    expect(activeNavLabel("/reports")).toBe("Home");
    expect(activeNavLabel("/settings/editing-style")).toBe("Settings");
    expect(activeNavLabel("/pricing")).toBe("SOCIA");
    expect(activeNavLabel("/manager")).toBe("SOCIA Manager");
  });

  it("orders pages the way the menu lists them", () => {
    expect(navIndex("/dashboard")).toBe(0);
    expect(navIndex("/discover")).toBeGreaterThan(navIndex("/plan"));
    expect(navIndex("/pricing")).toBe(-1);
  });
});

describe("a published post's results", () => {
  it("open the post's breakdown on Home for Instagram, and the platform's posts in Analytics otherwise", () => {
    expect(resultsHref({ mediaId: "178" })).toBe("/dashboard?post=178");
    expect(resultsHref({ platform: "youtube", mediaId: "abc" })).toBe("/analytics?platform=youtube#content");
    expect(resultsHref({})).toBe("/analytics#content");
  });
});
