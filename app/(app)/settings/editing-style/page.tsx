import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Empty, ErrorBlock, PageTitle } from "@/components/system";
import EditingStyle from "@/components/editingStyle/EditingStyle";
import { editingStylePage } from "@/lib/editingDna/page";
import { rangeThings } from "@/lib/editingDna/ownRange";
import { PATTERN_CONFIDENCE } from "@/lib/editingDna/patterns";
import { patternName, unitOf } from "@/lib/editingDna/words";
import "@/components/editingStyle/editing-style.css";

export const metadata = { title: "My editing style | SOCIA" };

// My editing style (Personal Editing DNA): what SOCIA found in a brand's own
// videos, its editing preferences and the videos studied. Who may open it is
// decided exactly as for the routes it calls (lib/editingDna/page.ts on
// routeGate.ts): while the feature is not switched on for the brand's account
// the page does not exist, whoever asks; switched on, it is the owner's and
// Admins'.
export default async function EditingStylePage() {
  const page = await editingStylePage();
  if (page.show === "sign_in") redirect("/login");
  if (page.show === "not_found") notFound();
  if (page.show === "member") {
    return (
      <div className="es">
        <PageTitle title="My editing style" />
        <Empty full action={<Link href="/settings" className="s-btn s-btn--secondary">Back to settings</Link>}>
          Only the workspace owner or an admin can see and change this brand&apos;s editing style.
        </Empty>
      </div>
    );
  }
  if (page.show === "not_loaded") {
    return (
      <div className="es">
        <PageTitle title="My editing style" />
        <ErrorBlock what="this brand's editing style" />
        <p className="es-note">Nothing was changed. <Link href="/settings/editing-style">Load the page again</Link> in a minute.</p>
      </div>
    );
  }
  if (page.show === "too_many") {
    return (
      <div className="es">
        <PageTitle title="My editing style" />
        <Empty full action={<Link href="/settings" className="s-btn s-btn--secondary">Back to settings</Link>}>
          This brand&apos;s editing profile holds more videos than SOCIA can show at once, so it is not shown in part. Nothing was changed.
        </Empty>
      </div>
    );
  }
  // What a range can be set for by hand, with the numbers the style schema keeps for each, worked out on the server.
  const things = rangeThings().map((t) => ({ ...t, name: patternName(t), unit: unitOf(t.path) }));
  return <EditingStyle initial={page.view} rules={PATTERN_CONFIDENCE} timeZone={page.timeZone} things={things} />;
}
