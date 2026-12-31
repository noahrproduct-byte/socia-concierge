import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SIGNUPS_OPEN } from "@/lib/signups";
import { launchLeft } from "@/lib/launch";
import { OfferPeriod } from "@/components/pricing/visitOfferClock";

// The page itself is a client component, so its tab title lives here.
export const metadata: Metadata = { title: "Sign up | SOCIA" };

// Drawn for each visit, never kept from the build: it carries the time the launch offer has left.
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: React.ReactNode }) {
  // Sign-ups are closed for now (lib/signups.ts): the waitlist instead.
  if (!SIGNUPS_OPEN) redirect("/waitlist");
  // Which offer runs is the server's word here too: the form tells the server of a new account only after the launch offer.
  return <OfferPeriod launchLeftMs={launchLeft()}>{children}</OfferPeriod>;
}
