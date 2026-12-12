import {
  Bell, Building2, CalendarClock, CalendarDays, CalendarRange, Captions, ChartColumn, CheckCheck, ClipboardCheck,
  Clapperboard, Clock, Code, Compass, Contact, FileText, Fingerprint, FolderOpen, Inbox, Layers, ListChecks,
  MessageCircleQuestion, Plug, Radio, ScanSearch, Scissors, Shapes, Sun, Target, TrendingUp, Users,
  type LucideIcon,
} from "lucide-react";
import type { IconName } from "@/lib/marketing/features";

// One line-icon family (lucide, 1.5 stroke) for every feature, in the menu,
// the directory and the feature pages.

const ICONS: Record<IconName, LucideIcon> = {
  compass: Compass,
  "calendar-range": CalendarRange,
  users: Users,
  "trending-up": TrendingUp,
  "clipboard-check": ClipboardCheck,
  "message-question": MessageCircleQuestion,
  clapperboard: Clapperboard,
  "list-checks": ListChecks,
  "scan-search": ScanSearch,
  shapes: Shapes,
  captions: Captions,
  fingerprint: Fingerprint,
  layers: Layers,
  scissors: Scissors,
  "calendar-clock": CalendarClock,
  "calendar-days": CalendarDays,
  inbox: Inbox,
  "chart-column": ChartColumn,
  target: Target,
  "folder-open": FolderOpen,
  "check-check": CheckCheck,
  contact: Contact,
  "file-text": FileText,
  plug: Plug,
  radio: Radio,
  bell: Bell,
  clock: Clock,
  sun: Sun,
  building: Building2,
  code: Code,
};

export default function FeatureIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  const I = ICONS[name];
  return <I aria-hidden width={size} height={size} strokeWidth={1.5} className="mk-icon" />;
}
