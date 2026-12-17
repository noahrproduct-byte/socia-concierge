// The app's five destinations (Noah, 2026-12-15): Home, Create, Plan, Inbox
// and Grow. SOCIA is one product, not a list of tools, so the top bar and the
// phone tab bar link only these five, and each one's pages are tabs inside it
// (components/HubTabs.tsx). Every page keeps its own address. Settings and
// Help are in the account menu. SOCIA Manager (/manager) is the button at the
// right of the top bar, not a sixth destination (Noah's brief, 2026-12-16).
//
// The order is the loop: see how it's going (Home), make something (Create),
// line it up (Plan), answer people (Inbox), find the next idea (Grow).
export type HubKey = "home" | "create" | "plan" | "inbox" | "grow";
/** `path` decides which page is open; `href` is where the link goes, when that needs a query. */
export type NavEntry = { path: string; href: string; label: string; key: string; hub: HubKey | null };

export const HUBS: { key: HubKey; label: string }[] = [
  { key: "home", label: "Home" },
  { key: "create", label: "Create" },
  { key: "plan", label: "Plan" },
  { key: "inbox", label: "Inbox" },
  { key: "grow", label: "Grow" },
];

const page = (key: string, hub: HubKey | null, label: string, path: string, href = path): NavEntry => ({ key, hub, label, path, href });

/** Every page in the menu order. A hub opens on its first page. */
export const NAV: NavEntry[] = [
  page("dashboard", "home", "Overview", "/dashboard"),
  page("analytics", "home", "Analytics", "/analytics"),
  page("roundup", "home", "Weekly roundup", "/roundup"),
  page("reports", "home", "Reports", "/reports"),
  // Content Studio opens on "animate or edit"; rating and the AI Clipper are tiles inside it (components/studio/StudioMode.tsx).
  page("studio", "create", "Content Studio", "/studio", "/studio?mode=make"),
  page("create", "create", "Create post", "/create"),
  page("plan", "plan", "Planner", "/plan"),
  page("calendar", "plan", "Calendar", "/plan/calendar"),
  page("autopilot", "plan", "Autopilot", "/autopilot"),
  page("comments", "inbox", "Comments", "/comments"),
  page("contacts", "inbox", "Contacts", "/contacts"),
  page("discover", "grow", "Discover", "/discover"),
  // The strategy and the growth opportunities it is built from. Its address stays under /plan.
  page("strategy", "grow", "Strategy", "/plan/strategy"),
  page("settings", null, "Settings", "/settings"),
];

/** Pages that belong to another page's tab: the AI Clipper is one of Content Studio's tools. */
const PART_OF: Record<string, string> = { "/clipper": "studio", "/ai-studio": "studio" };

/** SOCIA Manager: the top bar's button, outside the five. */
export const MANAGER = { href: "/manager", label: "SOCIA Manager" } as const;

/** Help is in the account menu: it opens the FAQ on the public site. */
export const HELP = { href: "/#faq", label: "Help" } as const;

const under = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/** Which page a path belongs to ("/analytics/x" → "analytics"). The longest match wins, so "/plan/calendar" is the Calendar. */
export function activeNavKey(pathname: string | null): string | null {
  if (!pathname) return null;
  const part = Object.keys(PART_OF).find((p) => under(pathname, p));
  if (part) return PART_OF[part];
  const hits = NAV.filter((n) => under(pathname, n.path));
  return hits.sort((a, b) => b.path.length - a.path.length)[0]?.key ?? null;
}

/** Which of the five a path belongs to, or null (Settings, admin pages). */
export function activeHub(pathname: string | null): HubKey | null {
  const key = activeNavKey(pathname);
  return NAV.find((n) => n.key === key)?.hub ?? null;
}

/** A hub's pages, in tab order. */
export const hubPages = (hub: HubKey): NavEntry[] => NAV.filter((n) => n.hub === hub);

/** Where a hub's link goes: its first page. */
export const hubHref = (hub: HubKey): string => hubPages(hub)[0].href;

/** A page's place in the menu order (-1 off the menu), so page transitions know which way to move. */
export function navIndex(pathname: string | null): number {
  const key = activeNavKey(pathname);
  return NAV.findIndex((n) => n.key === key);
}

/** The name the phone's top bar shows: the destination, or the page when it is outside the five. */
export function activeNavLabel(pathname: string | null): string {
  const hub = activeHub(pathname);
  if (pathname && under(pathname, MANAGER.href)) return MANAGER.label;
  return HUBS.find((h) => h.key === hub)?.label ?? NAV.find((n) => n.key === activeNavKey(pathname))?.label ?? "SOCIA";
}
