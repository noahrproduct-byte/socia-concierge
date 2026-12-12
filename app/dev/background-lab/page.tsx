import { notFound } from "next/navigation";
import BackgroundLab from "@/components/backgroundAi/BackgroundLab";

export const metadata = { title: "Automatic AI lab", robots: { index: false, follow: false } };

/** The screens the active-brand rule changes, on fixture data (components/backgroundAi/BackgroundLab.tsx). Development and preview builds only: production answers 404. */
export default function BackgroundLabPage() {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  return <BackgroundLab />;
}
