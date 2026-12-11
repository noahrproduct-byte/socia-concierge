"use client";

// Settings sub-navigation: anchor links with scroll-position highlighting.

import { useEffect, useState } from "react";
import {
  UserRound,
  Briefcase,
  Users,
  Share2,
  Sparkle,
  Radar,
  Sparkles,
  Bell,
  CreditCard,
  Gift,
  Lock,
  Bot,
  Target,
  MapPin,
  Globe,
  Eye,
  Palette,
  Scissors,
  SunMoon,
  type LucideIcon,
  Repeat2,
} from "lucide-react";

type Item = { id: string; label: string; Icon: LucideIcon };
type Group = { label: string; items: Item[] };

const GROUPS: Group[] = [
  {
    label: "Workspace",
    items: [
      { id: "about", label: "About your account", Icon: Eye },
      { id: "video-style", label: "Your video style", Icon: Palette },
      { id: "editing-style", label: "My editing style", Icon: Scissors },
      { id: "brand", label: "Profile & Brand", Icon: UserRound },
      { id: "offer", label: "What you offer", Icon: Globe },
      { id: "place", label: "Your place", Icon: MapPin },
      { id: "growth", label: "Growth Profile", Icon: Target },
      { id: "reposting", label: "Reposting", Icon: Repeat2 },
      { id: "workspaces", label: "Brand Workspaces", Icon: Briefcase },
      { id: "team", label: "Team", Icon: Users },
      { id: "accounts", label: "Connected Accounts", Icon: Share2 },
      { id: "intel", label: "SOCIA Intelligence", Icon: Sparkle },
      { id: "market", label: "Competitors & Market", Icon: Radar },
      { id: "strategist", label: "AI Strategist", Icon: Sparkles },
    ],
  },
  {
    label: "Preferences",
    items: [
      { id: "appearance", label: "Appearance", Icon: SunMoon },
      { id: "notifications", label: "Notifications & Reports", Icon: Bell },
    ],
  },
  {
    label: "Integrations",
    items: [
      { id: "ai-assistants", label: "AI Assistants", Icon: Bot },
    ],
  },
  {
    label: "Account",
    items: [
      { id: "plan", label: "Plan & Billing", Icon: CreditCard },
      { id: "invite", label: "Invite a friend", Icon: Gift },
      { id: "security", label: "Security & Privacy", Icon: Lock },
    ],
  },
];

/** `hidden`: sections this page didn't render (workspaces or team not set up), so their links are left out. */
export default function SettingsNav({ hidden = [] }: { hidden?: string[] }) {
  const [active, setActive] = useState("about");
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !hidden.includes(i.id)) }));

  useEffect(() => {
    const ids = GROUPS.flatMap((g) => g.items.map((i) => i.id));
    const sections = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!sections.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        // Highlight the topmost visible section.
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-15% 0px -65% 0px" }
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  return (
    <nav className="st3-nav" aria-label="Settings sections">
      {groups.map((g) => (
        <div key={g.label}>
          <small className="st3-nav-group">{g.label}</small>
          {g.items.map(({ id, label, Icon }) => (
            <a key={id} href={`#${id}`} className={`st3-nav-link${active === id ? " on" : ""}`}>
              <Icon size={14} /> {label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}
