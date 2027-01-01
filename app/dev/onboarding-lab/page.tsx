import { notFound } from "next/navigation";
import OnboardingLab from "@/components/onboarding/OnboardingLab";

export const metadata = { title: "Onboarding lab", robots: { index: false, follow: false } };

/** The read reveal and the connect step on a made-up account. Development only: production answers 404. */
export default async function OnboardingLabPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return <OnboardingLab show={(await searchParams).show ?? "reveal"} />;
}
