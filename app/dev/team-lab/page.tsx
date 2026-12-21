import { notFound } from "next/navigation";
import TeamLab from "@/components/plan/TeamLab";

export const metadata = { title: "Team tasks lab", robots: { index: false, follow: false } };

/** Filming tasks on made-up data (components/plan/TeamLab.tsx). Development only: production answers 404. */
export default function TeamLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TeamLab />;
}
