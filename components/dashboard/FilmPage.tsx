"use client";

// The filming page's client (app/(app)/dashboard/film): the plan post's shots through GuidedShots' page view, saved
// through the same plan save as Home and the Planner (components/plan/usePlanPostSave.ts).
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import GuidedShots from "@/components/plan/GuidedShots";
import { usePlanPostSave, type PlanItem } from "@/components/plan/usePlanPostSave";
import { isPhotoPost } from "@/lib/contentStatus";
import { lengthOf, metaOf } from "@/lib/todayView";
import { mayBuildVideo, mayFilmShot, type FootageAccess } from "@/lib/planPermissions";
import "./home.css";

export default function FilmPage({ found }: { found: { planId: string; weeklyPlan: PlanItem[]; index: number; access: FootageAccess | null } | null }) {
  const plans = found ? [{ id: found.planId, weeklyPlan: found.weeklyPlan }] : [];
  const { itemOf, save } = usePlanPostSave(plans);
  const ref = found ? { planId: found.planId, id: found.weeklyPlan[found.index]?.id ?? null, index: found.index } : null;
  const item = ref ? itemOf(ref) : undefined;
  const beats = item?.beats ?? [];
  const title = (item?.title ?? item?.hook ?? item?.concept ?? "").trim() || "Your video";

  if (!ref || !item || !beats.length || isPhotoPost(item.format) || item.animated) {
    return (
      <div className="s-hm s-film">
        <Link href="/dashboard" className="s-film-back"><ArrowLeft aria-hidden /> Home</Link>
        <div className="s-hm-card s-film-missing">
          <h1>{!ref || !item ? "This video isn't in your plan any more." : "This post has no shots to film."}</h1>
          <p>{!ref || !item ? "It may have been remade or removed. Open the Planner to see this week's videos." : "Open it in the Planner to make it."}</p>
          <Link href="/plan" className="s-link">Open the Planner</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="s-hm">
      <GuidedShots
        view="page"
        back={{ href: "/dashboard", label: "Home" }}
        meta={metaOf({ platform: item.platform ?? null, format: item.format, seconds: lengthOf(beats), shots: beats.length })}
        beats={beats}
        footage={item.footage}
        built={item.built}
        resumeKey={item.id}
        planIds={{ planId: ref.planId, postId: item.id ?? null }}
        idea={item.words ?? ""}
        title={title}
        direction={item.direction}
        editing={item.editing}
        onSave={save(ref)}
        filmable={found!.access && !found!.access.open ? (k) => mayFilmShot(found!.access, item.id, k) : undefined}
        canBuildVideo={mayBuildVideo(found!.access, item.id)}
      />
    </div>
  );
}
