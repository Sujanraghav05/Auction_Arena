import { STATUS_LABEL } from "../lib/format.js";

const COLORS = {
  SOLD: "bg-emerald-600 text-white",
  UNSOLD: "bg-red-600 text-white",
  IN_AUCTION: "bg-kpl-gold text-kpl-navy animate-pulse",
  UNSOLD_POOL: "bg-white/15 text-white/80",
};

export default function StatusBadge({ status }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${COLORS[status] || COLORS.UNSOLD_POOL}`}>
      {STATUS_LABEL[status] || status}
    </span>
  );
}
