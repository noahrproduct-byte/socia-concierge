import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SIGNUPS_OPEN } from "@/lib/signups";

// The page itself is a client component, so its tab title lives here.
export const metadata: Metadata = { title: "Sign up | SOCIA" };

export default function Layout({ children }: { children: React.ReactNode }) {
  // Sign-ups are closed for now (lib/signups.ts): the waitlist instead.
  if (!SIGNUPS_OPEN) redirect("/waitlist");
  return children;
}
