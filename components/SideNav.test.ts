import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { LayoutGrid } from "lucide-react";
import { NAV } from "@/lib/nav";
import { navIcon } from "./SideNav";

// The More panel crashed (React #130) when /autopilot was added to lib/nav.ts without an icon.
describe("nav icons", () => {
  it("gives every nav entry a real icon", () => {
    for (const n of NAV) {
      expect(navIcon(n.key), n.key).toBeTruthy();
      expect(navIcon(n.key), `${n.key} has no icon of its own in SideNav ICONS`).not.toBe(LayoutGrid);
    }
  });
});
