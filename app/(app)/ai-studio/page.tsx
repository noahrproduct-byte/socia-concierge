import { redirect } from "next/navigation";

// AI Studio was removed (Noah, 2026-12-10). Old links land on Content Studio's Video editor; past AI Studio videos and
// images stay in the media library (app/api/media/library).
export default function AiStudioRemoved() {
  redirect("/studio?mode=make");
}
