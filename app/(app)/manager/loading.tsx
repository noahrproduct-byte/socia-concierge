import { Skeleton } from "@/components/system";
import "@/components/manager/manager.css";

// While the manager is read: the room, empty. The sphere arrives with the page.
export default function Loading() {
  return (
    <div className="mg mg--home">
      <div className="mg-field">
        <div className="mg-presence">
          <div className="mg-orb" />
          <div className="mg-voice"><Skeleton variant="meta" width={180} /><Skeleton variant="title" width={320} /></div>
        </div>
        <div className="mg-dock"><Skeleton variant="block" width="100%" /></div>
      </div>
    </div>
  );
}
