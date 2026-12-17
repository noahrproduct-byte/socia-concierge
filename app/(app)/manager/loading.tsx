import { Skeleton, SkeletonStack } from "@/components/system";
import "@/components/manager/manager.css";

// While the briefing is read: the same layout, empty.
export default function Loading() {
  return (
    <div className="mg mg--briefing">
      <header className="mg-hello">
        <Skeleton variant="meta" width={180} />
        <Skeleton variant="title" width={260} />
      </header>
      <div className="mg-composer"><Skeleton variant="block" width="100%" /></div>
      <div className="mg-briefing"><SkeletonStack rows={4} /><SkeletonStack rows={3} /></div>
    </div>
  );
}
