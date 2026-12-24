import { notFound } from "next/navigation";
import GoalsLab from "@/components/dashboard/GoalsLab";

export const metadata = { title: "Goals lab", robots: { index: false, follow: false } };

/** The Goals and platforms page on made-up data (components/dashboard/GoalsLab.tsx). Development and preview builds only. */
export default function GoalsLabPage() {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  return <GoalsLab />;
}
