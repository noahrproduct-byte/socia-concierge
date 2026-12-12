import type { LucideIcon } from "lucide-react";
import { BASIS_LABEL, type MetricBasis } from "@/lib/analyticsSections";

/** A platform-general KPI tile (the sibling of KpiCard, which is bound to the
 *  Instagram Kpi type). Same ov-kpi visual language; "—" with the reason for
 *  unavailable data, never a zero. */
export default function StatTile({
  Icon,
  tone,
  label,
  value,
  note,
  status = "ok",
  delta = null,
  positive = null,
  basis,
}: {
  Icon: LucideIcon;
  tone: string;
  label: string;
  value: string;
  note: string;
  status?: "ok" | "unavailable" | "collecting";
  delta?: string | null;
  positive?: boolean | null;
  /** Where the number comes from (lib/analyticsSections.ts). */
  basis?: MetricBasis;
}) {
  return (
    <div className="ov-kpi icon-left" title={note}>
      <span className={`ov-kpi-ico ${tone}`}>
        <Icon size={16} />
      </span>
      <div className="ov-kpi-body">
        <span className="ov-kpi-label">{label}</span>
        <span className="ov-kpi-row">
          <b className={`ov-kpi-value${status === "unavailable" ? " dim" : ""}`}>{value}</b>
          {delta && <em className={`ov-kpi-delta ${positive === false ? "down" : "up"}`}>{delta}</em>}
        </span>
        <small className="ov-kpi-note">{note}</small>
        {basis && <small className={`ov-kpi-basis ${basis}`}>{BASIS_LABEL[basis]}</small>}
      </div>
    </div>
  );
}
