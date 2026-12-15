import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { HUBS } from "@/lib/nav";
import { HUB_ICONS } from "./SideNav";

// The menu crashed once (React #130) when an entry was added without an icon.
describe("nav icons", () => {
  it("gives every destination a real icon of its own", () => {
    for (const h of HUBS) expect(HUB_ICONS[h.key], h.key).toBeTruthy();
    expect(new Set(Object.values(HUB_ICONS)).size).toBe(HUBS.length);
  });
});
