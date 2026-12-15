"use client";

// The floating dock: the brand, the five daily destinations and More,
// then search (the command menu), Ask SOCIA, the bell and the account, in one
// frosted-glass object centred above the page that stays put while pages
// change beneath it. It wears the page's tokens, like its portalled popups.
// On phones the five move to the bottom tab bar (TabBar, rendered by the
// shell) and More is the menu button here.

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu as MenuIcon } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { AskHost } from "@/components/AskSocia";
import { AlertsBell, type AlertItem } from "@/components/AlertsBell";
import { CommandMenu, type SearchItem } from "@/components/CommandMenu";
import MobileSheet from "@/components/MobileSheet";
import { HeadNav, OPEN_SEARCH, TabBar } from "@/components/SideNav";
import { IconButton } from "@/components/system";
import { activeNavLabel } from "@/lib/nav";
import type { Activity } from "@/lib/overview";

export type { AlertItem, SearchItem };

export default function TopBar({
  index,
  activity,
  alerts = [],
  unread = 0,
  account,
  workspace,
  workspaceId = null,
  sheet,
}: {
  index: SearchItem[];
  activity: Activity[];
  alerts?: AlertItem[];
  unread?: number;
  account: ReactNode;
  /** The headbar's workspace switcher (hidden on phones, where the panel has it). */
  workspace?: ReactNode;
  /** The active Brand Workspace's id: Ask SOCIA keeps a separate thread for each. */
  workspaceId?: string | null;
  sheet: ReactNode;
}) {
  const [cmd, setCmd] = useState(false);
  const [menu, setMenu] = useState(false);
  const title = activeNavLabel(usePathname());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmd((v) => !v);
      }
    };
    // Search is a row in the account menu and the phone sheet (and ⌘K); the sheet closes so the palette isn't behind it.
    const onSearch = () => {
      setMenu(false);
      setCmd(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH, onSearch);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH, onSearch);
    };
  }, []);

  return (
    <>
      <header className="s-headbar">
        <Link href="/dashboard" className="s-brand" aria-label="SOCIA, go to Home">
          <BrandMark size={24} />
          <span>SOCIA</span>
        </Link>
        <span className="s-headbar-title">{title}</span>
        <HeadNav />
        <div className="s-headbar-tools">
          {workspace}
          <AskHost workspaceId={workspaceId} />
          <AlertsBell alerts={alerts} unread={unread} activity={activity} />
          <div className="s-headbar-account">{account}</div>
          <IconButton label="Account and brands" className="s-headbar-menu" onClick={() => setMenu(true)} aria-haspopup="dialog" aria-expanded={menu}>
            <MenuIcon />
          </IconButton>
        </div>
        <CommandMenu open={cmd} onOpenChange={setCmd} index={index} />
        <MobileSheet open={menu} onOpenChange={setMenu}>
          {sheet}
        </MobileSheet>
      </header>
      <TabBar />
    </>
  );
}
