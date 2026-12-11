import type { Status } from "@/lib/types";

const STATUS_STYLES: Record<Status, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  CONFIRMED: "bg-purple-100 text-purple-800 border-purple-200",
  LISTED: "bg-blue-100 text-blue-800 border-blue-200",
  FUNDED: "bg-amber-100 text-amber-800 border-amber-200",
  REPAID: "bg-emerald-100 text-emerald-800 border-emerald-200",
  CLOSED: "bg-teal-100 text-teal-800 border-teal-200",
  REJECTED: "bg-red-100 text-red-800 border-red-200",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${
        STATUS_STYLES[status] ?? STATUS_STYLES.DRAFT
      }`}
    >
      {status}
    </span>
  );
}
