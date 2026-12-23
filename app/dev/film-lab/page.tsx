import { notFound } from "next/navigation";
import FilmLab from "@/components/dashboard/FilmLab";

export const metadata = { title: "Filming lab", robots: { index: false, follow: false } };

/** The filming page on fixture shots (components/dashboard/FilmLab.tsx). Development and preview builds only: production answers 404. */
export default function FilmLabPage() {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  return <FilmLab />;
}
