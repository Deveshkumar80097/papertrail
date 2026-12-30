import type { OrderStage, RiskStatus } from "@/lib/dates";
import { STAGE_LABELS } from "@/lib/workflow";

const STAGE_STYLES: Record<OrderStage, string> = {
  RECEIVED: "bg-slate-100 text-slate-700 ring-slate-200",
  DOCS_CHECKED: "bg-sky-50 text-sky-700 ring-sky-200",
  SUBMITTED: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  ISSUED: "bg-teal-50 text-teal-700 ring-teal-200",
  DELIVERED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  ON_HOLD: "bg-amber-50 text-amber-800 ring-amber-300",
};

const RISK_STYLES: Record<RiskStatus, string> = {
  LATE: "bg-red-50 text-red-700 ring-red-200",
  AT_RISK: "bg-amber-50 text-amber-800 ring-amber-200",
  ON_TRACK: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  COMPLETED: "bg-slate-100 text-slate-600 ring-slate-200",
};

const RISK_LABELS: Record<RiskStatus, string> = {
  LATE: "Late",
  AT_RISK: "At Risk",
  ON_TRACK: "On Track",
  COMPLETED: "Completed",
};

export function StageBadge({ stage }: { stage: OrderStage }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STAGE_STYLES[stage]}`}
    >
      {STAGE_LABELS[stage]}
    </span>
  );
}

export function RiskBadge({ risk }: { risk: RiskStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${RISK_STYLES[risk]}`}
    >
      {RISK_LABELS[risk]}
    </span>
  );
}

export function DuplicateBadge({ duplicateOf }: { duplicateOf: string[] }) {
  const title =
    duplicateOf.length > 0
      ? `Possible duplicate of ${duplicateOf.join(", ")}`
      : "Possible duplicate order";

  return (
    <span
      title={title}
      className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800 ring-1 ring-inset ring-orange-200"
    >
      Possible duplicate
    </span>
  );
}
