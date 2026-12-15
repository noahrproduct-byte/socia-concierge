"use client";

// The phone's account sheet: the workspace switcher, search, Settings, Help
// and the account row, opened from the menu button in the top bar. The five
// destinations are in the tab bar, not here.
// It closes itself when the route changes.

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { IconButton } from "@/components/system";

export default function MobileSheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const pathname = usePathname();
  useEffect(() => {
    onOpenChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="s-sheet-backdrop" />
        <DialogPrimitive.Popup className="s-sheet s-scroll" aria-label="Account and brands">
          <div className="s-sheet-head">
            <Link href="/dashboard" className="s-brand" onClick={() => onOpenChange(false)}>
              <BrandMark size={22} />
              SOCIA
            </Link>
            <DialogPrimitive.Close render={<IconButton label="Close" />}>
              <X />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
